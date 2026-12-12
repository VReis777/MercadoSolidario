// Envia uma mensagem avulsa via WhatsApp Web.
// Uso: node wa-send-once.js "55DDDNUMERO" "texto da mensagem"
const { chromium } = require('playwright-core');

const [, , phone, ...msgParts] = process.argv;
const message = msgParts.join(' ');
if (!phone || !message) {
  console.error('Uso: node wa-send-once.js <telefone_com_ddi> "<mensagem>"');
  process.exit(1);
}

function digits(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = d.slice(1);
  if (!d.startsWith('55')) d = '55' + d;
  return d;
}

async function main() {
  const browser = await chromium.launchPersistentContext('./wa-web-profile', {
    channel: 'msedge',
    headless: false,
    viewport: { width: 1280, height: 900 },
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const page = browser.pages()[0] || (await browser.newPage());
  await page.goto('https://web.whatsapp.com', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('footer div[contenteditable="true"], #pane-side', { timeout: 120000 });
  await page.waitForTimeout(3000);

  const num = digits(phone);
  console.log(`Enviando para ${num}...`);
  await page.goto(`https://web.whatsapp.com/send?phone=${num}`, { waitUntil: 'domcontentloaded' });
  const box = page.locator('footer div[contenteditable="true"]').first();
  await box.waitFor({ state: 'visible', timeout: 25000 });
  await page.waitForTimeout(1200);
  await box.click();
  await page.keyboard.insertText(message);
  await page.waitForTimeout(600);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2500);
  console.log('✅ Enviado.');
  await browser.close();
}

main().catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
