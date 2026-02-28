let fetchFn;
try {
  fetchFn = require('node-fetch');
} catch (_) {
  fetchFn = global.fetch;
}

async function sendSlack({ webhook, text, blocks }) {
  if (!webhook) throw new Error('missing_webhook');
  const payload = blocks ? { blocks } : { text };
  const resp = await fetchFn(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return { ok: resp && resp.ok };
}

module.exports = { sendSlack };