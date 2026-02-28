const nodemailer = require('nodemailer');
const config = require('./config');

function buildTransport() {
  const { host, port, secure, user, pass } = config.smtp;
  if (!host || !user || !pass) {
    return null; // dry-run mode
  }
  return nodemailer.createTransport({ host, port, secure, auth: { user, pass } });
}

async function sendApplyEmail({ to, subject, text, html, attachments }) {
  const transport = buildTransport();
  if (!transport) {
    return { status: 'dry-run', preview: { to, subject, text, attachments: attachments || [] } };
  }
  const info = await transport.sendMail({ from: config.smtp.fromEmail, to, subject, text, html, attachments });
  return { status: 'sent', messageId: info.messageId };
}

module.exports = { sendApplyEmail };