const { fetchIndeed } = require('./scrapers/indeed');
const { fetchLinkedIn } = require('./scrapers/linkedin');
const { fetchGov } = require('./scrapers/gov');
const store = require('./store');

function normalizeJob(j) {
  return {
    id: j.id,
    title: j.title || 'Untitled',
    company: j.company || 'Unknown',
    location: j.location || 'Unknown',
    source: j.source || 'unknown',
    url: j.url || '',
    description: j.description || '',
    remote: Boolean(j.remote),
    publishedAt: j.publishedAt || new Date().toISOString()
  };
}

async function fetchAll({ q, location }) {
  const [indeed, linkedin, gov] = await Promise.all([
    fetchIndeed({ q, location }).catch(() => []),
    fetchLinkedIn({ q, location }).catch(() => []),
    fetchGov({ q, location }).catch(() => []),
  ]);
  const combined = [...indeed, ...linkedin, ...gov].map(normalizeJob);
  return combined;
}

function dedupJobs(jobs) {
  const seen = new Set();
  const out = [];
  for (const j of jobs) {
    const key = `${(j.title || '').toLowerCase()}|${(j.company || '').toLowerCase()}|${(j.location || '').toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(j);
  }
  return out;
}

async function refreshAll({ q, location } = {}) {
  const jobs = await fetchAll({ q, location });
  const deduped = dedupJobs(jobs);
  store.saveJobs(deduped);
  return deduped.length;
}

module.exports = { fetchAll, refreshAll };