// Envia e-mail de confirmação + lembrete de retirada de kit para todos os PAGA.
// Uso: node send-kit-emails.js  (lê pagos_email.json, pula quem está em email-sent.json)
const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');

const LIST = 'pagos_email.json';
const SENT = 'email-sent.json';
const QR_DIR = 'qr-email';
const FROM = 'mevammercadosolidario@gmail.com';

const subject = 'Seu kit do Mercado Solidário Run — retirada amanhã (12/12)';
const htmlFor = (p) => `
<p>Olá, <strong>${p.full_name}</strong>!</p>
<p>Seu pagamento no <strong>Mercado Solidário Run</strong> está confirmado — sua inscrição está garantida. ✅</p>
<p><strong>🏃 CORRIDA:</strong> domingo, 13/12 — concentração 6h30, largada 7h<br/>
<strong>🎽 RETIRADA DO KIT: AMANHÃ, sábado 12/12, das 09h às 15h</strong><br/>
📍 Rua Bernardo de Vasconcellos, 604 (MEVAM)</p>
<p>Segue em anexo o seu <strong>QR code de retirada</strong>. Na retirada, apresente:
<ul>
<li>o QR code (pelo celular ou impresso)</li>
<li>um documento de identificação com foto</li>
</ul></p>
<p>⚠️ Sem o QR + documento, a equipe não consegue validar sua inscrição — e a retirada do kit <strong>é</strong> a validação para correr.</p>
<p>Qualquer dúvida, fala com a gente!</p>
<p>Equipe Mercado Solidário</p>`;

async function main() {
  const people = JSON.parse(fs.readFileSync(LIST, 'utf8'));
  const done = new Set(JSON.parse(fs.existsSync(SENT) ? fs.readFileSync(SENT, 'utf8') : '[]'));
  const todo = people.filter((p) => p.email && !done.has(String(p.id)));
  console.log(`Fila: ${todo.length} e-mails (de ${people.length}).`);
  if (!todo.length) return;

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: FROM, pass: process.env.MAIL_PASSWORD },
  });
  await transporter.verify();
  console.log('SMTP ok.');

  const failed = [];
  for (const p of todo) {
    const qrPath = path.join(QR_DIR, `${p.id}.png`);
    try {
      await transporter.sendMail({
        from: `"Mercado Solidário" <${FROM}>`,
        to: p.email,
        subject,
        html: htmlFor(p),
        attachments: fs.existsSync(qrPath) ? [{ filename: `qr-kit-${p.id}.png`, path: qrPath }] : [],
      });
      done.add(String(p.id));
      fs.writeFileSync(SENT, JSON.stringify([...done]));
      console.log(`✅ #${p.id} ${p.full_name} → ${p.email}`);
    } catch (e) {
      failed.push(p.id);
      console.log(`⚠️ #${p.id} ${p.email}: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 700)); // respiro p/ limite do Gmail
  }
  console.log(`Fim. Falhas: ${failed.join(', ') || 'nenhuma'}`);
}

main().catch((e) => { console.error('ERRO FATAL:', e); process.exit(1); });
