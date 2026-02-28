const { getProfile } = require('./profileStore');
let cheerio;
try {
  cheerio = require('cheerio');
} catch (_) {
  cheerio = null;
}

function extractRequirements(text) {
  const t = String(text || '');
  const lower = t.toLowerCase();
  const tokens = new Set();
  const bullets = [];
  // Try cheerio to parse HTML lists if possible
  if (cheerio) {
    try {
      const $ = cheerio.load(t);
      $('li').each((_, el) => bullets.push($(el).text()));
    } catch (_) {}
  }
  if (bullets.length === 0) {
    bullets.push(...t.split(/\n|\r/).filter(l => l.trim().startsWith('-') || l.trim().startsWith('*')));
  }
  const keys = ['requirements', 'qualifications', 'responsibilities', 'what you will do'];
  keys.forEach(k => {
    const idx = lower.indexOf(k);
    if (idx !== -1) bullets.push(lower.slice(idx, idx + 800));
  });
  function addTokens(s) {
    s.replace(/[\(\)\,\.\;\:]/g, ' ')
      .split(/\s+/)
      .filter(x => x.length > 2)
      .forEach(x => tokens.add(x.toLowerCase()));
  }
  bullets.forEach(addTokens);
  return Array.from(tokens);
}

function parseYears(text) {
  const years = [];
  const re = /(\d+)\+?\s*(?:years?|yrs)/gi;
  let m;
  while ((m = re.exec(text)) !== null) years.push(Number(m[1]));
  return years;
}

function atsScore(job, profileOverride = null) {
  const profile = profileOverride || getProfile();
  const reqs = extractRequirements(job.description || job.title || '');
  const skills = (profile.skills || []).map(s => String(s).toLowerCase());
  const matched = [];
  const missing = [];
  reqs.forEach(r => { (skills.includes(r) ? matched : missing).push(r); });
  const coverage = reqs.length ? matched.length / reqs.length : 0;
  const yearsMentioned = parseYears(job.description || '');
  const score = Math.round(coverage * 100) / 100; // 0-1
  return {
    score,
    components: { coverage, requiredCount: reqs.length, matchedCount: matched.length, years: yearsMentioned },
    requirements: reqs,
    details: { matched, missing }
  };
}

module.exports = { atsScore, extractRequirements };