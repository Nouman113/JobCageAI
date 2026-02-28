const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '..', 'data');
const auditPath = path.join(dataDir, 'audit.json');

function ensure() {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(auditPath)) fs.writeFileSync(auditPath, JSON.stringify({ events: [] }, null, 2));
}

function readAudit() {
  ensure();
  try {
    return JSON.parse(fs.readFileSync(auditPath, 'utf8'));
  } catch {
    return { events: [] };
  }
}

function writeAudit(obj) {
  ensure();
  fs.writeFileSync(auditPath, JSON.stringify(obj, null, 2));
}

function logAction(action, { user, ip, route, payload, meta }) {
  const current = readAudit();
  const event = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    time: new Date().toISOString(),
    action,
    route,
    user: user || null,
    ip: ip || null,
    payloadSummary: payload ? summarize(payload) : null,
    meta: meta || null
  };
  current.events.push(event);
  writeAudit(current);
  return event;
}

function summarize(obj) {
  try {
    if (typeof obj === 'string') return obj.slice(0, 256);
    const json = JSON.stringify(obj);
    return json.length > 256 ? json.slice(0, 256) + '…' : json;
  } catch {
    return null;
  }
}

module.exports = {
  logAction,
  readAudit
};