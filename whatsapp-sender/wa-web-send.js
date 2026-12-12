// Disparo da fila wa_outbox via WhatsApp Web (navegador visível).
// Uso: node wa-web-send.js
// Na primeira vez abre o WhatsApp Web — escanear o QR com o celular.
// A sessão fica salva em ./wa-web-profile (não precisa escanear de novo).
const { chromium } = require('playwright-core');
const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;
const SEND_DELAY_MS = Number(process.env.SEND_DELAY_MS || 15000); // intervalo entre msgs
const MAX_ATTEMPTS = 3;

const pool = new Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });

function digits(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = d.slice(1);
  if (!d.startsWith('55')) d = '55' + d;
  return d;
}

async function main() {
  const browser = await chromium.launchPersistentContext('./wa-web-profile', {
    channel: 'msedge',           // Edge já vem no Windows; se falhar, trocar p/ 'chrome'
    headless: false,
    viewport: { width: 1280, height: 900 },
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const page = browser.pages()[0] || (await browser.newPage());

  console.log('Abrindo WhatsApp Web — escaneie o QR com o celular (Aparelhos conectados → Conectar aparelho).');
  await page.goto('https://web.whatsapp.com', { waitUntil: 'domcontentloaded' });

  // Espera o usuário escanear o QR (até 5 min). A caixa de mensagem só
  // existe depois do login — no QR ela não está na página.
  await page.waitForSelector('footer div[contenteditable="true"], #pane-side', { timeout: 300000 });
  console.log('✅ WhatsApp Web conectado. Iniciando envios em 5s...');
  await page.waitForTimeout(5000);

  const box = page.locator('footer div[contenteditable="true"]').first();

  for (;;) {
    const { rows } = await pool.query(
      `SELECT id, phone, message, attempts FROM wa_outbox
       WHERE status = 'PENDING' AND scheduled_for <= now()
       ORDER BY scheduled_for, id LIMIT 1`
    );
    if (!rows.length) {
      console.log('Fila vazia — todos os envios concluídos.');
      break;
    }
    const job = rows[0];
    const num = digits(job.phone);
    console.log(`#${job.id} → ${num} (${job.message.length} chars)`);

    try {
      await page.goto(`https://web.whatsapp.com/send?phone=${num}`, { waitUntil: 'domcontentloaded' });
      // Espera a caixa de mensagem do chat abrir
      await box.waitFor({ state: 'visible', timeout: 20000 });
      await page.waitForTimeout(1200);
      await box.click();
      await page.keyboard.insertText(job.message);
      await page.waitForTimeout(600);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(2000);
      await pool.query("UPDATE wa_outbox SET status='SENT', sent_at=now(), last_error=NULL WHERE id=$1", [job.id]);
      console.log(`   ✅ enviado`);
    } catch (e) {
      const attempts = job.attempts + 1;
      const failed = attempts >= MAX_ATTEMPTS;
      await pool.query(
        'UPDATE wa_outbox SET status=$2, attempts=$3, last_error=$4 WHERE id=$1',
        [job.id, failed ? 'FAILED' : 'PENDING', attempts, String(e && e.message || e).slice(0, 300)]
      );
      console.log(`   ⚠️ falhou (${attempts}/${MAX_ATTEMPTS}): ${e && e.message}`);
      await page.waitForTimeout(5000);
    }

    // intervalo humanizado entre envios
    const wait = SEND_DELAY_MS + Math.floor(Math.random() * 8000);
    console.log(`   próxima em ${Math.round(wait / 1000)}s...`);
    await page.waitForTimeout(wait);
  }

  await browser.close();
  await pool.end();
}

main().catch(async (e) => { console.error('ERRO FATAL:', e); process.exit(1); });
