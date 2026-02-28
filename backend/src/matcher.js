const config = require('./config');
const { getProfile } = require('./profileStore');

let embedder = null;
let embeddingReady = false;
// Default to auto-try embeddings if not explicitly disabled
const useEmbeddings = String(process.env.ENABLE_EMBEDDINGS || 'true').toLowerCase() !== 'false';

async function initEmbedder() {
  if (!useEmbeddings || embedder) return;
  try {
    const { pipeline } = require('@xenova/transformers');
    embedder = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
    embeddingReady = true;
  } catch (e) {
    embeddingReady = false;
  }
}

function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  magA = Math.sqrt(magA);
  magB = Math.sqrt(magB);
  if (!magA || !magB) return 0;
  return dot / (magA * magB);
}

function lexicalScore(jobText, profile) {
  const t = jobText.toLowerCase();
  let score = 0;
  (profile.skills || []).forEach(s => { if (t.includes(String(s).toLowerCase())) score += 2; });
  (profile.roles || []).forEach(r => { if (t.includes(String(r).toLowerCase())) score += 1.5; });
  // location/remote preference
  if (profile.remotePreferred && t.includes('remote')) score += 1;
  (profile.locationPreferences || []).forEach(loc => { if (t.includes(String(loc).toLowerCase())) score += 0.5; });
  return score;
}

async function embeddingScore(jobText, profileText) {
  try {
    await initEmbedder();
    if (!embeddingReady || !embedder) return 0;
    const jobVec = await embedder(jobText, { pooling: 'mean', normalize: true });
    const profVec = await embedder(profileText, { pooling: 'mean', normalize: true });
    return cosine(Array.from(jobVec.data), Array.from(profVec.data));
  } catch (_) {
    return 0;
  }
}

async function scoreJob(job, profileOverride = null) {
  const profile = profileOverride || getProfile();
  const jobText = `${job.title} ${job.company} ${job.description || ''}`;
  const profileText = `${profile.summary || ''} ${(profile.skills || []).join(' ')} ${(profile.roles || []).join(' ')}`;
  const lex = lexicalScore(jobText, profile);
  const emb = await embeddingScore(jobText, profileText);
  // Weighted combine; embeddings scaled to match lexical
  const combined = lex + (emb * 3);
  return { score: combined, components: { lexical: lex, embedding: emb } };
}

async function rankJobs(jobs, profileOverride = null) {
  const scored = [];
  for (const j of jobs) {
    const s = await scoreJob(j, profileOverride);
    scored.push({ ...j, score: Number(s.score.toFixed(4)), components: s.components });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored;
}

function explainJob(job, profileOverride = null, ats = null) {
  const profile = profileOverride || getProfile();
  const explain = {
    matchedSkills: [],
    missingSkills: [],
    roleAlignment: 0,
    locationWeight: 0
  };
  try {
    const skillsLower = (profile.skills || []).map(s => String(s).toLowerCase());
    if (ats && ats.details) {
      explain.matchedSkills = (ats.details.matched || []).filter(Boolean);
      explain.missingSkills = (ats.details.missing || []).filter(Boolean);
    } else {
      const text = `${job.title} ${job.company} ${job.description || ''}`.toLowerCase();
      skillsLower.forEach(s => { if (text.includes(s)) explain.matchedSkills.push(s); else explain.missingSkills.push(s); });
    }
    // role alignment
    const rolesLower = (profile.roles || []).map(r => String(r).toLowerCase());
    let roleScore = 0;
    rolesLower.forEach(r => { if ((job.title || '').toLowerCase().includes(r)) roleScore += 1; });
    explain.roleAlignment = roleScore;
    // location preference weight
    let locWeight = 0;
    const jobText = `${job.location || ''} ${job.description || ''}`.toLowerCase();
    if (profile.remotePreferred && /remote/.test(jobText)) locWeight += 1;
    (profile.locationPreferences || []).forEach(loc => { if (jobText.includes(String(loc).toLowerCase())) locWeight += 0.5; });
    explain.locationWeight = locWeight;
  } catch (_) {}
  return explain;
}

module.exports = { scoreJob, rankJobs, explainJob };