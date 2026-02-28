const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const config = require('./config');
const { query, initSchema } = require('./db');

function issueToken(username) {
  if (!config.jwt.secret) return null;
  return jwt.sign({ sub: username }, config.jwt.secret, { expiresIn: '7d' });
}

function issueRefreshToken(username) {
  if (!config.jwt.secret) return null;
  return jwt.sign({ sub: username, type: 'refresh' }, config.jwt.secret, { expiresIn: '30d' });
}

function requireAuth(req, res, next) {
  if (!config.jwt.secret) return next();
  try {
    const h = req.headers['authorization'] || '';
    const [, token] = h.split(' ');
    if (!token) return res.status(401).json({ error: 'unauthorized' });
    const payload = jwt.verify(token, config.jwt.secret);
    req.user = payload || {};
    return next();
  } catch (e) {
    return res.status(401).json({ error: 'unauthorized' });
  }
}

function canLogin(user, pass) {
  if (!config.jwt.user) return false;
  if (user !== config.jwt.user) return false;
  if (config.jwt.passHash) {
    try {
      return bcrypt.compareSync(pass || '', config.jwt.passHash);
    } catch (_) {
      return false;
    }
  }
  return pass === config.jwt.pass;
}

async function createUser(email, password, name) {
  await initSchema();
  const rows = await query('SELECT id FROM users WHERE email = ?', [email]);
  if (rows && rows.length) {
    return null;
  }
  const hash = bcrypt.hashSync(password, 10);
  const res = await query('INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?)', [
    email,
    hash,
    name || null
  ]);
  const id = res.insertId || null;
  return { id, email, name };
}

async function verifyUser(email, password) {
  await initSchema();
  const rows = await query('SELECT id, email, password_hash, name FROM users WHERE email = ?', [email]);
  if (!rows || !rows.length) return null;
  const user = rows[0];
  const ok = bcrypt.compareSync(password || '', user.password_hash);
  if (!ok) return null;
  return { id: user.id, email: user.email, name: user.name };
}
function refreshToken(oldToken) {
  try {
    const payload = jwt.verify(oldToken, config.jwt.secret);
    if (payload && payload.sub) {
      return issueToken(payload.sub);
    }
    return null;
  } catch (_) {
    return null;
  }
}

module.exports = { issueToken, issueRefreshToken, refreshToken, requireAuth, canLogin, createUser, verifyUser };
