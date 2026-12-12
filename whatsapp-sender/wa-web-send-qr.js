// Envia QR do kit (imagem) + legenda para pagantes que não receberam WhatsApp.
// Uso: node wa-web-send-qr.js
// Lê pagos_sem_zap.json e pula quem já está em qr-sent.json.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const LIST_FILE = 'pagos_sem_zap.json';
const SENT_FILE = 'qr-sent.json';
const QR_DIR = 'qr-kits';
const DELAY_MS = 15000;

const caption = (name, code) => `Olá, ${name}! 👋

Seu pagamento no Mercado Solidário Run está CONFIRMADO — sua inscrição está garantida! ✅

🏃 CORRIDA: domingo, 13/12 — concentração 6h30, largada 7h
🎽 RETIRADA DO KIT: sábado, 12/12, das 09h às 15h, na Rua
Bernardo de Vasconcellos, 604 (MEVAM)

📲 Segue seu QR code de retirada (também no seu e-mail). Na retirada,
apresente o QR code + documento com foto.
Link de backup: https://msolidario.com.br/run/verificar/${code}

Equipe Mercado Solidário`;

async function sendOne(page, person) {
  const png = path.join(QR_DIR, `${person.id}.png`);
  await page.goto(`https://web.whatsapp.com/send?phone=${person.d}`, { waitUntil: 'domcontentloaded' });
  const box = page.locator('footer div[contenteditable="true"]').first();
  await box.waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(1200);

  // 1) Imagem do QR
  await page.locator('input[type="file"]').first().setInputFiles(png);
  const sendBtn = page.locator('div[aria-label*="Enviar"]').first();
  await sendBtn.waitFor({ state: 'visible', timeout: 15000 });
  await sendBtn.click();
  await page.waitForTimeout(2500);

  // 2) Legenda como mensagem de texto
  await box.click();
  await page.keyboard.insertText(caption(person.name, person.code));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2000);
}

async function main() {
  const people = JSON.parse(fs.readFileSync(LIST_FILE, 'utf8'));
  const done = new Set(JSON.parse(fs.existsSync(SENT_FILE) ? fs.readFileSync(SENT_FILE, 'utf8') : '[]'));
  const todo = people.filter((p) => !done.has(String(p.id)));
  console.log(`Fila: ${todo.length} envios (de ${people.length}).`);
  if (!todo.length) return;

  let browser = null;
  let page = null;
  const launch = async () => {
    browser = await chromium.launchPersistentContext('./wa-web-profile', {
      channel: 'msedge',
      headless: false,
      viewport: { width: 1280, height: 900 },
      args: ['--disable-blink-features=AutomationControlled'],
    });
    page = browser.pages()[0] || (await browser.newPage());
    await page.goto('https://web.whatsapp.com', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('footer div[contenteditable="true"], #pane-side', { timeout: 300000 });
    console.log('✅ WhatsApp Web conectado.');
    await page.waitForTimeout(3000);
  };
  await launch();

  const failed = [];
  for (const person of todo) {
    try {
      await sendOne(page, person);
      done.add(String(person.id));
      fs.writeFileSync(SENT_FILE, JSON.stringify([...done]));
      console.log(`✅ #${person.id} ${person.name}`);
    } catch (e) {
      const msg = String(e && e.message || e);
      if (/Target page, context or browser has been closed|browser has been closed/i.test(msg)) {
        console.log('⚠️ navegador fechou — reabrindo em 10s...');
        try { await browser.close(); } catch (_) {}
        await new Promise((r) => setTimeout(r, 10000));
        await launch();
        continue; // tenta a mesma pessoa de novo
      }
      failed.push(person.id);
      console.log(`⚠️ #${person.id} ${person.name}: ${msg.split('\n')[0]}`);
      await page.waitForTimeout(4000);
    }
    const wait = DELAY_MS + Math.floor(Math.random() * 8000);
    await page.waitForTimeout(wait);
  }

  console.log(`Fim. Falhas: ${failed.join(', ') || 'nenhuma'}`);
  try { await browser.close(); } catch (_) {}
}

main().catch((e) => { console.error('ERRO FATAL:', e); process.exit(1); });
