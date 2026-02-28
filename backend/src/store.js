const fs = require('fs');
const path = require('path');
const config = require('./config');

const jobsPath = path.join(config.dataDir, 'jobs.json');
const applicationsPath = path.join(config.dataDir, 'applications.json');
const triagePath = path.join(config.dataDir, 'triage.json');

function ensureDataFiles() {
  if (!fs.existsSync(config.dataDir)) fs.mkdirSync(config.dataDir, { recursive: true });
  if (!fs.existsSync(jobsPath)) fs.writeFileSync(jobsPath, JSON.stringify({ jobs: [], refreshedAt: null }, null, 2));
  if (!fs.existsSync(applicationsPath)) fs.writeFileSync(applicationsPath, JSON.stringify({ applications: [] }, null, 2));
  if (!fs.existsSync(triagePath)) fs.writeFileSync(triagePath, JSON.stringify({ triage: {} }, null, 2));
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (e) {
    return {};
  }
}

function writeJson(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj, null, 2));
}

function getJobs(filters = {}) {
  ensureDataFiles();
  const { jobs } = readJson(jobsPath);
  let filtered = jobs || [];
  const { q, location, remote, source } = filters;
  if (q) {
    const needle = String(q).toLowerCase();
    filtered = filtered.filter(j => (j.title + ' ' + (j.description || '') + ' ' + (j.company || '')).toLowerCase().includes(needle));
  }
  if (location) {
    const loc = String(location).toLowerCase();
    filtered = filtered.filter(j => (j.location || '').toLowerCase().includes(loc));
  }
  if (remote !== undefined) {
    const remoteBool = remote === true || remote === 'true';
    filtered = filtered.filter(j => Boolean(j.remote) === remoteBool);
  }
  if (source) {
    const sources = Array.isArray(source) ? source.map(s => String(s).toLowerCase()) : [String(source).toLowerCase()];
    filtered = filtered.filter(j => sources.includes(String(j.source || '').toLowerCase()));
  }
  return filtered;
}

function saveJobs(jobs) {
  ensureDataFiles();
  writeJson(jobsPath, { jobs, refreshedAt: new Date().toISOString() });
}

function ensureApplicationIds(current) {
  current.applications = current.applications || [];
  let changed = false;
  current.applications.forEach((a, idx) => {
    if (!a.id) {
      a.id = String(Date.now()) + '-' + idx;
      changed = true;
    }
  });
  if (changed) {
    writeJson(applicationsPath, current);
  }
  return current.applications;
}

function addApplication(app) {
  ensureDataFiles();
  const current = readJson(applicationsPath);
  current.applications = current.applications || [];
  const id = String(Date.now()) + '-' + current.applications.length;
  const record = {
    id,
    ...app,
    createdAt: new Date().toISOString(),
    notes: [],
    tasks: [],
    followupPlan: []
  };
  current.applications.push(record);
  writeJson(applicationsPath, current);
  return record;
}

function getApplications() {
  ensureDataFiles();
  const current = readJson(applicationsPath);
  return ensureApplicationIds(current);
}

function findApplicationIndexById(id) {
  ensureDataFiles();
  const current = readJson(applicationsPath);
  const apps = ensureApplicationIds(current);
  const idx = apps.findIndex(a => String(a.id) === String(id));
  return { current, apps, idx };
}

function getApplicationById(id) {
  const { apps, idx } = findApplicationIndexById(id);
  if (idx < 0) return null;
  return apps[idx];
}

// TRIAGE (tags and snooze per jobId)
function readTriage() {
  ensureDataFiles();
  return readJson(triagePath);
}

function writeTriage(obj) {
  ensureDataFiles();
  writeJson(triagePath, obj);
}

function getTriage(jobId) {
  const current = readTriage();
  if (!jobId) return current.triage || {};
  return (current.triage || {})[jobId] || { tags: [], snoozeUntil: null };
}

function setJobTags(jobId, tags) {
  const current = readTriage();
  current.triage = current.triage || {};
  const item = current.triage[jobId] || { tags: [], snoozeUntil: null };
  const incoming = Array.isArray(tags) ? tags : [tags];
  item.tags = Array.from(new Set((item.tags || []).concat(incoming).filter(Boolean)));
  current.triage[jobId] = item;
  writeTriage(current);
  return item;
}

function removeJobTag(jobId, tag) {
  const current = readTriage();
  const item = (current.triage || {})[jobId] || { tags: [], snoozeUntil: null };
  item.tags = (item.tags || []).filter(t => t !== tag);
  current.triage[jobId] = item;
  writeTriage(current);
  return item;
}

function setJobSnooze(jobId, untilIso) {
  const current = readTriage();
  current.triage = current.triage || {};
  const item = current.triage[jobId] || { tags: [], snoozeUntil: null };
  item.snoozeUntil = untilIso || null;
  current.triage[jobId] = item;
  writeTriage(current);
  return item;
}

function updateApplicationStatus(index, status) {
  ensureDataFiles();
  const current = readJson(applicationsPath);
  if (!current.applications || !current.applications[index]) return false;
  current.applications[index].status = status || current.applications[index].status || 'applied';
  current.applications[index].updatedAt = new Date().toISOString();
  writeJson(applicationsPath, current);
  return true;
}

function updateApplicationStatusById(id, status) {
  const { current, apps, idx } = findApplicationIndexById(id);
  if (idx < 0) return false;
  apps[idx].status = status || apps[idx].status || 'applied';
  apps[idx].updatedAt = new Date().toISOString();
  writeJson(applicationsPath, current);
  return true;
}

function addApplicationNote(index, note) {
  ensureDataFiles();
  const current = readJson(applicationsPath);
  if (!current.applications || !current.applications[index]) return false;
  const n = { text: String(note || ''), createdAt: new Date().toISOString() };
  current.applications[index].notes = current.applications[index].notes || [];
  current.applications[index].notes.push(n);
  writeJson(applicationsPath, current);
  return true;
}

function addApplicationNoteById(id, note) {
  const { current, apps, idx } = findApplicationIndexById(id);
  if (idx < 0) return false;
  const n = { text: String(note || ''), createdAt: new Date().toISOString() };
  apps[idx].notes = apps[idx].notes || [];
  apps[idx].notes.push(n);
  writeJson(applicationsPath, current);
  return true;
}

function addApplicationTask(index, task) {
  ensureDataFiles();
  const current = readJson(applicationsPath);
  if (!current.applications || !current.applications[index]) return false;
  const t = { title: String(task.title || 'Follow-up'), dueAt: task.dueAt || null, status: 'todo', createdAt: new Date().toISOString() };
  current.applications[index].tasks = current.applications[index].tasks || [];
  current.applications[index].tasks.push(t);
  writeJson(applicationsPath, current);
  return true;
}

function addApplicationTaskById(id, task) {
  const { current, apps, idx } = findApplicationIndexById(id);
  if (idx < 0) return false;
  const t = {
    title: String(task.title || task || 'Follow-up'),
    dueAt: task.dueAt || null,
    status: 'todo',
    createdAt: new Date().toISOString()
  };
  apps[idx].tasks = apps[idx].tasks || [];
  apps[idx].tasks.push(t);
  writeJson(applicationsPath, current);
  return true;
}

function updateApplicationTaskStatus(index, taskIndex, status) {
  ensureDataFiles();
  const current = readJson(applicationsPath);
  if (!current.applications || !current.applications[index]) return false;
  const tasks = current.applications[index].tasks || [];
  if (!tasks[taskIndex]) return false;
  tasks[taskIndex].status = status || tasks[taskIndex].status;
  tasks[taskIndex].updatedAt = new Date().toISOString();
  writeJson(applicationsPath, current);
  return true;
}

function setFollowupPlan(index, plan) {
  ensureDataFiles();
  const current = readJson(applicationsPath);
  if (!current.applications || !current.applications[index]) return false;
  current.applications[index].followupPlan = Array.isArray(plan) ? plan : [];
  writeJson(applicationsPath, current);
  return true;
}

function setFollowupPlanById(id, plan) {
  const { current, apps, idx } = findApplicationIndexById(id);
  if (idx < 0) return false;
  apps[idx].followupPlan = Array.isArray(plan) ? plan : [];
  writeJson(applicationsPath, current);
  return true;
}

function popDueFollowupsForUser(userId, nowIso) {
  ensureDataFiles();
  const current = readJson(applicationsPath);
  const now = new Date(nowIso || new Date().toISOString()).getTime();
  const due = [];
  (current.applications || []).forEach((a, idx) => {
    if (userId && String(a.userId || '') !== String(userId)) return;
    const plan = (a.followupPlan || []).map(x => new Date(x).getTime());
    const remaining = [];
    plan.forEach(ts => {
      if (ts <= now) {
        due.push({ index: idx, app: a, time: new Date(ts).toISOString() });
      } else {
        remaining.push(new Date(ts).toISOString());
      }
    });
    a.followupPlan = remaining;
  });
  writeJson(applicationsPath, current);
  return due;
}

function popDueFollowups(nowIso) {
  ensureDataFiles();
  const current = readJson(applicationsPath);
  const now = new Date(nowIso || new Date().toISOString()).getTime();
  const due = [];
  (current.applications || []).forEach((a, idx) => {
    const plan = (a.followupPlan || []).map(x => new Date(x).getTime());
    const remaining = [];
    plan.forEach(ts => {
      if (ts <= now) due.push({ index: idx, app: a, time: new Date(ts).toISOString() }); else remaining.push(new Date(ts).toISOString());
    });
    a.followupPlan = remaining;
  });
  writeJson(applicationsPath, current);
  return due;
}

module.exports = {
  getJobs,
  saveJobs,
  addApplication,
  getApplications,
  updateApplicationStatus,
  addApplicationNote,
  addApplicationTask,
  updateApplicationTaskStatus,
  setFollowupPlan,
  setFollowupPlanById,
  popDueFollowups,
  popDueFollowupsForUser,
  getApplicationById,
  updateApplicationStatusById,
  addApplicationNoteById,
  addApplicationTaskById,
  getTriage,
  setJobTags,
  removeJobTag,
  setJobSnooze,
  ensureDataFiles
};
