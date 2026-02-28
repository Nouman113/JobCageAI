const path = require('path');

const config = {
  port: process.env.PORT ? Number(process.env.PORT) : 4000,
  dataDir: path.join(__dirname, '..', 'data'),
  digestCron: process.env.DIGEST_CRON || '0 9 * * *',
  slackWebhook: process.env.SLACK_WEBHOOK_URL || '',
  digestDefaultFrequency: process.env.DIGEST_DEFAULT_FREQUENCY || 'daily',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    fromEmail: process.env.FROM_EMAIL || 'no-reply@jobcageai.local'
  },
  jwt: {
    secret: process.env.JWT_SECRET || '',
    user: process.env.AUTH_USER || '',
    pass: process.env.AUTH_PASS || '',
    passHash: process.env.AUTH_PASS_HASH || ''
  }
};

module.exports = config;