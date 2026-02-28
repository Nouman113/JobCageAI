const fs = require('fs');
const path = require('path');
const config = require('./config');
const store = require('./store');
const { getProfile } = require('./profileStore');
const { sendApplyEmail } = require('./emailer');
let fetchFn;
try {
  fetchFn = require('node-fetch');
} catch (_) {
  fetchFn = global.fetch;
}

const savedPath = path.join(config.dataDir, 'savedSearches.json');

function ensureSavedFile() {
  if (!fs.existsSync(config.dataDir)) fs.mkdirSync(config.dataDir, { recursive: true });
  if (!fs.existsSync(savedPath)) fs.writeFileSync(savedPath, JSON.stringify({ searches: [] }, null, 2));
}

function readSaved() {
  ensureSavedFile();
  return JSON.parse(fs.readFileSync(savedPath, 'utf-8'));
}

function writeSaved(obj) {
  fs.writeFileSync(savedPath, JSON.stringify(obj, null, 2));
}

function getSavedSearches() {
  return readSaved().searches || [];
}

function addSavedSearch(search) {
  const current = readSaved();
  current.searches = current.searches || [];
  const id = String(Date.now());
  const item = {
    id,
    name: search.name || 'Saved',
    keywords: search.keywords || search.q || '',
    location: search.location || '',
    source: search.source || '',
    frequency: search.frequency || config.digestDefaultFrequency || 'daily',
    slackEnabled: Boolean(search.slackEnabled),
    slackWebhook: search.slackWebhook || config.slackWebhook || '',
    createdAt: new Date().toISOString()
  };
  current.searches.push(item);
  writeSaved(current);
  return item;
}

function deleteSavedSearch(id) {
  const current = readSaved();
  const before = current.searches.length;
  current.searches = (current.searches || []).filter(s => s.id !== id);
  writeSaved(current);
  return current.searches.length < before;
}

function shouldSendToday(s) {
  if ((s.frequency || 'daily') === 'daily') return true;
  if ((s.frequency || '').startsWith('weekly')) {
    // optional weekday like 'weekly:1' (Mon=1)
    const parts = String(s.frequency).split(':');
    const weekday = parts[1] ? Number(parts[1]) : null;
    const today = new Date().getDay(); // 0-6 (Sun=0)
    if (weekday === null) return today === 1; // default Monday
    return today === weekday;
  }
  return false;
}

async function runDigest(limitPerSearch = 10) {
  const profile = getProfile();
  const searches = getSavedSearches();
  if (!searches || searches.length === 0) return { sent: false, reason: 'no_saved_searches' };
  // refresh jobs before digest
  const { refreshAll } = require('./aggregator');
  await refreshAll({});
  const lines = [];
  const sentSlack = [];
  for (const s of searches) {
    if (!shouldSendToday(s)) continue;
    const jobs = store.getJobs({ q: s.keywords, location: s.location, source: s.source });
    // filter out snoozed jobs
    const now = new Date().toISOString();
    const filtered = jobs.filter(j => {
      const tri = store.getTriage(j.id);
      return !tri.snoozeUntil || tri.snoozeUntil <= now;
    });
    const top = filtered.slice(0, limitPerSearch);
    lines.push(`Saved Search: ${s.name} (q="${s.keywords}", loc="${s.location}"${s.source ? `, source="${s.source}"` : ''})\n`);
    top.forEach(j => {
      lines.push(`- ${j.title} @ ${j.company} (${j.location})\n${j.url}\n`);
    });
    lines.push('\n');
    // Slack notifications per search
    if (s.slackEnabled && s.slackWebhook) {
      const text = `*${s.name}* — Top ${top.length} jobs\n` + top.map(j => `• *${j.title}* @ ${j.company} — ${j.location}\n${j.url}`).join('\n');
      try {
        const resp = await fetchFn(s.slackWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text })
        });
        sentSlack.push({ id: s.id, ok: resp && resp.ok });
      } catch (_) {
        sentSlack.push({ id: s.id, ok: false });
      }
    }
  }
  const text = lines.join('');
  const to = profile.email || config.smtp.fromEmail;
  const out = await sendApplyEmail({ to, subject: 'JobCageAI Saved Searches Digest', text });
  return { sent: true, status: out.status, slack: sentSlack };
}

module.exports = { getSavedSearches, addSavedSearch, deleteSavedSearch, runDigest };