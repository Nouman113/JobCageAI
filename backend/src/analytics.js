const store = require('./store');

function computeFunnel() {
  const apps = store.getApplications();
  const byStatus = {};
  const bySource = {};
  apps.forEach(a => {
    const st = (a.status || 'applied').toLowerCase();
    byStatus[st] = (byStatus[st] || 0) + 1;
    const job = (store.getJobs({})).find(j => j.id === a.jobId);
    const src = job ? (job.source || 'unknown') : 'unknown';
    if (!bySource[src]) bySource[src] = { total: 0, interviews: 0, offers: 0 };
    bySource[src].total += 1;
    if (st.includes('interview')) bySource[src].interviews += 1;
    if (st.includes('offer')) bySource[src].offers += 1;
  });
  return { byStatus, bySource };
}

function computeRoi() {
  const apps = store.getApplications();
  const perKeyword = {};
  apps.forEach(a => {
    const notes = (a.notes || []).join(' ').toLowerCase();
    const kw = extractKeywords(notes);
    kw.forEach(k => {
      if (!perKeyword[k]) perKeyword[k] = { applied: 0, interviews: 0, offers: 0 };
      perKeyword[k].applied += 1;
      if ((a.status || '').toLowerCase().includes('interview')) perKeyword[k].interviews += 1;
      if ((a.status || '').toLowerCase().includes('offer')) perKeyword[k].offers += 1;
    });
  });
  return { perKeyword };
}

function extractKeywords(text) {
  const out = new Set();
  String(text || '')
    .split(/\W+/)
    .filter(x => x && x.length > 2)
    .forEach(x => out.add(x));
  return Array.from(out).slice(0, 20);
}

module.exports = { computeFunnel, computeRoi };