const { Pool } = require('pg');
const ExcelJS = require('exceljs');
const { chromium } = require('playwright-core');

const pool = new Pool({
  connectionString: 'postgresql://postgres.ioovegbgpaoqtcrbygfi:Rumoaos500.@aws-1-us-west-2.pooler.supabase.com:6543/postgres',
  ssl: { rejectUnauthorized: false }
});

async function generateReport() {
  const client = await pool.connect();
  try {
    const result = await client.query(`
      SELECT 
        r.id,
        r.full_name,
        r.email,
        r.phone,
        r.modality,
        r.shirt_size,
        r.birth_date,
        r.amount,
        r.extra_donation,
        r.net_amount,
        r.payment_method,
        r.payment_ref,
        r.status,
        r.paid_at,
        r.created_at,
        r.kit_delivered_at,
        r.bib_number,
        CASE 
          WHEN r.bib_number IS NOT NULL THEN r.bib_number
          WHEN r.status = 'PAGA' THEN ROW_NUMBER() OVER (ORDER BY r.paid_at NULLS LAST, r.id)
          ELSE NULL
        END as bib_calc
      FROM run_registrations r
      ORDER BY r.id
    `);

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Inscritos Run');

    worksheet.columns = [
      { header: 'ID', key: 'id', width: 8 },
      { header: 'Nome', key: 'full_name', width: 35 },
      { header: 'E-mail', key: 'email', width: 35 },
      { header: 'Telefone', key: 'phone', width: 18 },
      { header: 'Modalidade', key: 'modality', width: 12 },
      { header: 'Camisa', key: 'shirt_size', width: 8 },
      { header: 'Nascimento', key: 'birth_date', width: 12 },
      { header: 'Valor', key: 'amount', width: 10 },
      { header: 'Doação Extra', key: 'extra_donation', width: 12 },
      { header: 'Líquido', key: 'net_amount', width: 10 },
      { header: 'Pagamento', key: 'payment_method', width: 10 },
      { header: 'Status', key: 'status', width: 10 },
      { header: 'Pago em', key: 'paid_at', width: 20 },
      { header: 'Kit Retirado', key: 'kit_delivered_at', width: 20 },
      { header: 'Nº Peito', key: 'bib_number', width: 10 },
      { header: 'Nº Calculado', key: 'bib_calc', width: 12 },
    ];

    result.rows.forEach(row => {
      worksheet.addRow({
        id: row.id,
        full_name: row.full_name,
        email: row.email || '',
        phone: row.phone || '',
        modality: row.modality,
        shirt_size: row.shirt_size || '',
        birth_date: row.birth_date ? new Date(row.birth_date).toLocaleDateString('pt-BR') : '',
        amount: row.amount ? parseFloat(row.amount).toFixed(2) : '0.00',
        extra_donation: row.extra_donation ? parseFloat(row.extra_donation).toFixed(2) : '0.00',
        net_amount: row.net_amount ? parseFloat(row.net_amount).toFixed(2) : '',
        payment_method: row.payment_method || '',
        status: row.status,
        paid_at: row.paid_at ? new Date(row.paid_at).toLocaleString('pt-BR') : '',
        kit_delivered_at: row.kit_delivered_at ? new Date(row.kit_delivered_at).toLocaleString('pt-BR') : '',
        bib_number: row.bib_number || '',
        bib_calc: row.bib_calc || '',
      });
    });

    // Style header
    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E0E0' } };

    await workbook.xlsx.writeFile('relatorio-inscritos-run.xlsx');
    console.log('✅ Relatório gerado: relatorio-inscritos-run.xlsx');
    console.log(`Total de inscrições: ${result.rows.length}`);
    
    const paid = result.rows.filter(r => r.status === 'PAGA').length;
    const pending = result.rows.filter(r => r.status === 'PENDENTE').length;
    const cancelled = result.rows.filter(r => r.status === 'CANCELADA').length;
    const delivered = result.rows.filter(r => r.kit_delivered_at).length;
    
    console.log(`Pagas: ${paid} | Pendentes: ${pending} | Canceladas: ${cancelled} | Kits entregues: ${delivered}`);

  } finally {
    client.release();
    await pool.end();
  }
}

async function sendWhatsApp(filePath, phone, caption) {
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

  const num = phone.replace(/\D/g, '');
  const finalNum = num.startsWith('55') ? num : '55' + num;
  
  console.log(`Enviando para ${finalNum}...`);
  await page.goto(`https://web.whatsapp.com/send?phone=${finalNum}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  
  // Attach file
  const attachButton = page.locator('span[data-icon="clip"]').first();
  await attachButton.click();
  await page.waitForTimeout(1000);
  
  const fileInput = page.locator('input[type="file"]').first();
  await fileInput.setInputFiles(filePath);
  await page.waitForTimeout(2000);
  
  // Add caption if provided
  if (caption) {
    const captionBox = page.locator('div[contenteditable="true"][data-tab="10"]').first();
    if (await captionBox.isVisible().catch(() => false)) {
      await captionBox.click();
      await page.keyboard.insertText(caption);
    }
  }
  
  await page.waitForTimeout(1000);
  
  // Send
  const sendButton = page.locator('span[data-icon="send"]').first();
  await sendButton.click();
  await page.waitForTimeout(3000);
  
  console.log('✅ Arquivo enviado!');
  await browser.close();
}

(async () => {
  try {
    await generateReport();
    
    // Send via WhatsApp
    const caption = '📊 Relatório completo dos inscritos do Mercado Solidário Run 2026\n\nInclui: nome, contato, modalidade, pagamento, status do kit e número de peito.';
    await sendWhatsApp('./relatorio-inscritos-run.xlsx', '24988195434', caption);
    
  } catch (error) {
    console.error('❌ Erro:', error.message);
    process.exit(1);
  }
})();
