// Só conecta o WhatsApp Web (para escanear o QR) e fecha — não envia nada.
// Uso: node wa-connect.js
const { chromium } = require('playwright-core');

async function main() {
  const browser = await chromium.launchPersistentContext('./wa-web-profile', {
    channel: 'msedge',
    headless: false,
    viewport: { width: 1280, height: 900 },
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const page = browser.pages()[0] || (await browser.newPage());
  await page.goto('https://web.whatsapp.com', { waitUntil: 'domcontentloaded' });
  console.log('WhatsApp Web aberto — escaneie o QR se aparecer (até 5 min).');
  await page.waitForSelector('footer div[contenteditable="true"], #pane-side', { timeout: 300000 });
  console.log('✅ Conectado! Sessão salva. Fechando navegador em 5s...');
  await page.waitForTimeout(5000);
  await browser.close();
}

main().catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
