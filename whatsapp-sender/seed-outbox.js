// Semeia a fila wa_outbox a partir de um CSV (telefone;mensagem).
// Uso: DATABASE_URL=... node seed-outbox.js <arquivo.csv> [ISO scheduled_for] [telefone_para_pular]
const fs = require('fs');
const { Pool } = require('pg');

const [, , file, scheduledFor, skipPhone] = process.argv;
if (!file) { console.error('Uso: node seed-outbox.js <csv> [scheduled_for ISO] [skip phone]'); process.exit(1); }

function normJid(raw) {
  let d = String(raw).replace(/\D/g, '');
  if (d.startsWith('0')) d = d.slice(1);
  if (!d.startsWith('55')) d = '55' + d;
  return d + '@s.whatsapp.net';
}

(async () => {
  const raw = fs.readFileSync(file, 'utf-8').split(/\r?\n/);
  const records = [];
  let cur = null;
  for (const line of raw) {
    if (/^\d{10,15};/.test(line)) {
      if (cur !== null) records.push(cur);
      cur = line;
    } else if (cur !== null) cur += '\n' + line;
  }
  if (cur !== null) records.push(cur);

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  let n = 0, skip = 0;
  for (const rec of records) {
    const idx = rec.indexOf(';');
    if (idx < 0) continue;
    const phone = rec.slice(0, idx).trim().replace(/\D/g, '');
    if (skipPhone && phone === skipPhone.replace(/\D/g, '')) { skip++; continue; }
    const msg = rec.slice(idx + 1).replace(/\\n/g, '\n').trim();
    if (!msg) continue;
    await pool.query(
      `INSERT INTO wa_outbox(phone, jid, message, scheduled_for) VALUES ($1,$2,$3, COALESCE($4::timestamptz, now()))`,
      [phone, normJid(phone), msg, scheduledFor || null]
    );
    n++;
  }
  console.log(`Inseridos ${n} na wa_outbox (${skip} pulados).`);
  await pool.end();
})().catch(e => { console.error(e); process.exit(1); });
