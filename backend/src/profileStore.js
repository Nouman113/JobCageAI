const fs = require('fs');
const path = require('path');
const config = require('./config');

const profilePath = path.join(config.dataDir, 'profile.json');

function ensureProfileFile() {
  if (!fs.existsSync(config.dataDir)) fs.mkdirSync(config.dataDir, { recursive: true });
  if (!fs.existsSync(profilePath)) {
    const defaultProfile = {
      name: 'Demo User',
      email: 'demo@example.com',
      roles: ['software engineer'],
      skills: ['node', 'react', 'typescript'],
      locationPreferences: ['remote'],
      remotePreferred: true,
      salaryMin: null,
      salaryMax: null,
      resumePath: null,
      summary: 'Full-stack engineer interested in backend APIs and distributed systems.'
    };
    const wrapped = { default: defaultProfile, users: {} };
    fs.writeFileSync(profilePath, JSON.stringify(wrapped, null, 2));
  }
}

function readProfileFile() {
  ensureProfileFile();
  try {
    return JSON.parse(fs.readFileSync(profilePath, 'utf-8'));
  } catch (e) {
    return {};
  }
}

function normaliseRoot(raw) {
  if (!raw || typeof raw !== 'object') {
    return { default: {}, users: {} };
  }
  if (Object.prototype.hasOwnProperty.call(raw, 'default') && Object.prototype.hasOwnProperty.call(raw, 'users')) {
    return { default: raw.default || {}, users: raw.users || {} };
  }
  const { default: _ignoredDefault, users: _ignoredUsers, ...legacy } = raw;
  return { default: legacy, users: {} };
}

function getProfile(userKey) {
  const raw = normaliseRoot(readProfileFile());
  if (userKey && raw.users && raw.users[userKey]) {
    return raw.users[userKey];
  }
  if (raw.default && Object.keys(raw.default).length > 0) {
    return raw.default;
  }
  return {};
}

function saveProfile(profile, userKey) {
  const raw = normaliseRoot(readProfileFile());
  if (userKey) {
    const existing = raw.users[userKey] || raw.default || {};
    const merged = { ...existing, ...profile };
    raw.users[userKey] = merged;
    fs.writeFileSync(profilePath, JSON.stringify(raw, null, 2));
    return merged;
  }
  const existing = raw.default || {};
  const merged = { ...existing, ...profile };
  raw.default = merged;
  fs.writeFileSync(profilePath, JSON.stringify(raw, null, 2));
  return merged;
}

module.exports = { getProfile, saveProfile };
