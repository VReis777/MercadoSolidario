// Sender WhatsApp 24/7 — sessão e fila persistidas no Postgres (Render free).
// Env: DATABASE_URL (obrigatória), PORT (Render injeta), WA_PAIR_PHONE (opcional, para pareamento por código).
const { default: makeWASocket, DisconnectReason, fetchLatestBaileysVersion, initAuthCreds } = require('@whiskeysockets/baileys');
const { Pool } = require('pg');
const http = require('http');

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) { console.error('DATABASE_URL não definida'); process.exit(1); }
const PORT = process.env.PORT || 3000;
const TICK_MS = 12000;          // intervalo entre envios (~12s + tempo do envio)
const MAX_ATTEMPTS = 3;

const pool = new Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 });

// Push do QR para a página /conecta do site (mesmo fluxo do pair-push.js)
const LINK_API = process.env.WHATSAPP_LINK_API || 'https://mercadosolidario-api.onrender.com';
const LINK_KEY = process.env.WHATSAPP_LINK_KEY || '';
async function pushLink(payload) {
  if (!LINK_KEY) return;
  try {
    await fetch(`${LINK_API}/api/public/whatsapp-link/qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: LINK_KEY, ...payload }),
    });
  } catch (e) {
    console.log('push /conecta falhou:', e.message);
  }
}

// ---------- Auth state no Postgres ----------
async function usePgAuthState() {
  const getJson = async (key) => {
    const r = await pool.query('SELECT value FROM wa_auth WHERE key = $1', [key]);
    return r.rows[0] ? r.rows[0].value : null;
  };
  const setJson = async (key, value) =>
    pool.query(
      'INSERT INTO wa_auth(key, value, updated_at) VALUES ($1, $2, now()) ON CONFLICT(key) DO UPDATE SET value = $2, updated_at = now()',
      [key, JSON.stringify(value)]
    );
  const del = async (key) => pool.query('DELETE FROM wa_auth WHERE key = $1', [key]);

  const credsRow = await getJson('creds');
  const state = {
    creds: credsRow || initAuthCreds(),
    keys: {
      get: async (type, ids) => {
        const keys = ids.map((id) => `${type}|${id}`);
        const r = await pool.query('SELECT key, value FROM wa_auth WHERE key = ANY($1::text[])', [keys]);
        const out = {};
        for (const row of r.rows) out[row.key.slice(type.length + 1)] = row.value;
        return out;
      },
      set: async (data) => {
        const ops = [];
        for (const type of Object.keys(data || {})) {
          for (const id of Object.keys(data[type])) {
            const value = data[type][id];
            const k = `${type}|${id}`;
            ops.push(value ? setJson(k, value) : del(k));
          }
        }
        await Promise.all(ops);
      },
    },
  };
  return {
    state,
    saveCreds: async () => setJson('creds', state.creds),
  };
}

// ---------- Socket ----------
let sock = null;
let connected = false;
let pairingCode = null;
let pairingPhone = (process.env.WA_PAIR_PHONE || '').replace(/\D/g, '');
let reconnectTimer = null;
let tickTimer = null;
let stopping = false;
let openedThisProcess = false;
let closeFails = 0;
let loadedSession = false;

function jid(phone) {
  let d = String(phone).replace(/\D/g, '');
  if (d.startsWith('0')) d = d.slice(1);
  if (!d.startsWith('55')) d = '55' + d;
  return d + '@s.whatsapp.net';
}

async function startSocket() {
  const { state, saveCreds } = await usePgAuthState();
  const registered = !!(await pool.query("SELECT 1 FROM wa_auth WHERE key='creds'")).rows.length
    && state.creds.me;
  // Sessão vinda do banco (vs. pareamento novo neste socket): só sessão
  // carregada pode ser "corrompida" — pareamento novo nunca é apagado.
  loadedSession = !!registered;

  const { version } = await fetchLatestBaileysVersion();
  sock = makeWASocket({
    version,
    auth: state,
    printQRInTerminal: false,
    browser: ['Mercado Solidario', 'Chrome', '1.0'],
    markOnlineOnConnect: false,
  });
  sock.ev.on('creds.update', saveCreds);

  // Modo pareamento por código quando ainda não há sessão registrada
  if (!registered && pairingPhone) {
    setTimeout(async () => {
      try {
        pairingCode = await sock.requestPairingCode(pairingPhone);
        console.log('Código de pareamento gerado:', pairingCode);
      } catch (e) {
        console.log('requestPairingCode falhou:', e.message);
      }
    }, 1500);
  }

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      console.log('Novo QR — enviando para /conecta.');
      await pushLink({ qr });
    }
    if (connection === 'open') {
      connected = true;
      openedThisProcess = true;
      closeFails = 0;
      pairingCode = null;
      console.log('✅ WhatsApp conectado:', sock.user && sock.user.id);
      await pushLink({ status: 'CONNECTED' });
    }
    if (connection === 'close') {
      connected = false;
      const code = lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
        ? lastDisconnect.error.output.statusCode : null;
      const errMsg = (lastDisconnect && lastDisconnect.error && lastDisconnect.error.message) || '';
      // Ainda não pareado (sem creds.me): qualquer fechamento pode deixar
      // chaves parciais que quebram a próxima tentativa ("private key length").
      // Limpa e recomeça o ciclo de QR do zero.
      const hasSession = !!(sock && sock.authState && sock.authState.creds && sock.authState.creds.me);
      // Após parear, o Baileys fecha com 515/408 ("restart required") e as
      // credenciais são salvas no banco com alguns ms de atraso — qualquer
      // limpeza aqui corre o risco de apagar uma sessão recém-criada.
      // Credenciais realmente corrompidas são detectadas pelo erro
      // "private key" (ou falhas repetidas) e limpas pelo branch 'corrupt'.
      // Credenciais corrompidas nunca chegam ao 'open': depois de 2 falhas
      // seguidas sem abrir, descarta o estado e recomeça o pareamento.
      const corrupt = /private key/i.test(errMsg) || (loadedSession && !openedThisProcess && hasSession && ++closeFails >= 2);
      if (code === DisconnectReason.loggedOut || corrupt) {
        if (code === DisconnectReason.loggedOut) {
          console.log('Sessão invalidada (loggedOut) — limpando credenciais para re-parear.');
        } else {
          console.log('Pareamento incompleto — limpando estado parcial e gerando novo QR.');
        }
        await pool.query('DELETE FROM wa_auth').catch(() => {});
        setTimeout(() => { if (!stopping) startSocket().catch(console.error); }, 3000);
        return;
      }
      console.log('Conexão fechada (code=' + code + ') — reconectando em 15s.');
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => { if (!stopping) startSocket().catch(console.error); }, 15000);
    }
  });
}

// ---------- Worker da fila ----------
async function tick() {
  if (!connected || !sock) return;
  try {
    const { rows } = await pool.query(
      `SELECT id, phone, jid, message, media, attempts FROM wa_outbox
       WHERE status = 'PENDING' AND scheduled_for <= now()
       ORDER BY id LIMIT 1`
    );
    if (!rows.length) return;
    const job = rows[0];
    try {
      if (job.media) {
        // media = PNG em base64 (ex.: QR Code de beneficiado) — vai como legenda
        await sock.sendMessage(job.jid, {
          image: Buffer.from(job.media, 'base64'),
          caption: job.message,
        });
      } else {
        await sock.sendMessage(job.jid, { text: job.message });
      }
      await pool.query(
        `UPDATE wa_outbox SET status='SENT', sent_at=now(), attempts=attempts+1, last_error=NULL WHERE id=$1`,
        [job.id]
      );
      console.log(`✉️  enviado #${job.id} → ${job.phone}`);
    } catch (e) {
      const attempts = job.attempts + 1;
      const failed = attempts >= MAX_ATTEMPTS;
      await pool.query(
        `UPDATE wa_outbox SET status=$2, attempts=$3, last_error=$4,
           scheduled_for = CASE WHEN $2='PENDING' THEN now() + interval '3 minutes' ELSE scheduled_for END
         WHERE id=$1`,
        [job.id, failed ? 'FAILED' : 'PENDING', attempts, String(e && e.message || e).slice(0, 300)]
      );
      console.log(`⚠️  falhou #${job.id} (${attempts}/${MAX_ATTEMPTS}): ${e && e.message}`);
    }
  } catch (e) {
    console.log('tick erro:', e.message);
  }
}

// ---------- HTTP ----------
const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  const json = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  try {
    if (url === '/health') return json(200, { ok: true, connected, ts: Date.now() });
    if (url === '/status') {
      const { rows } = await pool.query(
        `SELECT status, count(*)::int AS n FROM wa_outbox GROUP BY status`
      );
      return json(200, { connected, me: sock && sock.user ? sock.user.id : null, outbox: rows });
    }
    if (url === '/pair/code' && req.method === 'POST') {
      if (!sock) return json(503, { error: 'socket não inicializado' });
      const phone = pairingPhone || (process.env.WA_PAIR_PHONE || '').replace(/\D/g, '');
      if (!phone) return json(400, { error: 'defina WA_PAIR_PHONE no serviço' });
      try {
        pairingCode = await sock.requestPairingCode(phone);
        return json(200, { code: pairingCode });
      } catch (e) {
        return json(500, { error: e.message });
      }
    }
    if (url === '/pair/code') {
      return json(200, { code: pairingCode, phone: pairingPhone || null });
    }
    return json(404, { error: 'not found' });
  } catch (e) {
    return json(500, { error: e.message });
  }
});

// ---------- Boot ----------
(async () => {
  await pool.query('SELECT 1');
  console.log('Postgres conectado.');
  await startSocket();
  tickTimer = setInterval(tick, TICK_MS);
  server.listen(PORT, () => console.log(`HTTP na porta ${PORT}`));
})();

process.on('SIGTERM', () => { stopping = true; clearInterval(tickTimer); clearTimeout(reconnectTimer); server.close(); process.exit(0); });
