const crypto = require('crypto');

const REQUIRED = ['JSONBIN_BIN_ID', 'JSONBIN_MASTER_KEY', 'ADMIN_USERNAME', 'ADMIN_PASSWORD', 'ADMIN_NAME', 'SESSION_SECRET'];

function env(name, fallback = '') {
  return process.env[name] || fallback;
}

function checkEnv() {
  const missing = REQUIRED.filter((key) => !process.env[key]);
  if (missing.length) {
    const e = new Error(`Variabili Vercel mancanti: ${missing.join(', ')}`);
    e.statusCode = 500;
    throw e;
  }
}

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function error(res, err) {
  const status = err.statusCode || err.status || 500;
  send(res, status, { ok: false, error: err.message || 'Errore interno' });
}

async function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2_000_000) {
        reject(new Error('Body troppo grande'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (_) { reject(new Error('JSON non valido')); }
    });
    req.on('error', reject);
  });
}

function base64url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function sign(data) {
  return crypto.createHmac('sha256', env('SESSION_SECRET')).update(data).digest('base64url');
}

function createToken(payload) {
  const now = Math.floor(Date.now() / 1000);
  const full = { ...payload, iat: now, exp: now + 60 * 60 * 24 * 30 };
  const body = base64url(JSON.stringify(full));
  return `${body}.${sign(body)}`;
}

function verifyToken(req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token || !token.includes('.')) {
    const e = new Error('Sessione mancante');
    e.statusCode = 401;
    throw e;
  }
  const [body, signature] = token.split('.');
  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    const e = new Error('Sessione non valida');
    e.statusCode = 401;
    throw e;
  }
  let payload;
  try { payload = JSON.parse(Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')); }
  catch (_) {
    const e = new Error('Sessione corrotta');
    e.statusCode = 401;
    throw e;
  }
  if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
    const e = new Error('Sessione scaduta');
    e.statusCode = 401;
    throw e;
  }
  return payload;
}

function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(String(password || ''), salt, 120000, 32, 'sha256').toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, hash) {
  if (!salt || !hash) return false;
  const current = crypto.pbkdf2Sync(String(password || ''), salt, 120000, 32, 'sha256').toString('hex');
  const a = Buffer.from(current, 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sanitizeData(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  data.app = data.app || 'Investor Tracker';
  data.version = data.version || 1;
  data.settings = data.settings || { currency: 'EUR' };
  data.investors = Array.isArray(data.investors) ? data.investors : [];
  data.projects = Array.isArray(data.projects) ? data.projects : [];
  data.movements = Array.isArray(data.movements) ? data.movements : [];
  data.logs = Array.isArray(data.logs) ? data.logs : [];
  return data;
}

async function jsonbinFetch(path, options = {}) {
  checkEnv();
  const res = await fetch(`https://api.jsonbin.io/v3/b/${env('JSONBIN_BIN_ID')}${path}`, {
    ...options,
    headers: {
      'X-Master-Key': env('JSONBIN_MASTER_KEY'),
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    cache: 'no-store'
  });
  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch (_) {}
  if (!res.ok) {
    const e = new Error(`${res.status} ${json.message || json.error || text || res.statusText}`);
    e.statusCode = 502;
    throw e;
  }
  return json;
}

async function readBin() {
  const json = await jsonbinFetch(`/latest?_=${Date.now()}`, { method: 'GET' });
  return sanitizeData(json.record || json);
}

async function writeBin(data) {
  const clean = sanitizeData(data);
  clean.updatedAt = new Date().toISOString();
  await jsonbinFetch('', { method: 'PUT', body: JSON.stringify(clean) });
  return clean;
}

function publicInvestor(inv) {
  if (!inv) return null;
  return {
    id: inv.id,
    name: inv.name,
    username: inv.username,
    active: inv.active !== false,
    notes: inv.notes || '',
    createdAt: inv.createdAt || '',
    updatedAt: inv.updatedAt || ''
  };
}

function filterForUser(data, user) {
  const clean = sanitizeData(JSON.parse(JSON.stringify(data)));
  if (user.role === 'admin') {
    clean.investors = clean.investors.map(publicInvestor);
    return clean;
  }
  const investorId = user.sub;
  clean.investors = clean.investors.filter((i) => i.id === investorId).map(publicInvestor);
  clean.projects = clean.projects
    .filter((p) => Array.isArray(p.participants) && p.participants.some((x) => x.investorId === investorId))
    .map((p) => ({
      ...p,
      participants: p.participants.filter((x) => x.investorId === investorId).map((x) => ({ investorId: x.investorId, amount: Number(x.amount) || 0 }))
    }));
  clean.movements = clean.movements.filter((m) => m.investorId === investorId);
  clean.logs = [];
  return clean;
}

function requireAdmin(user) {
  if (!user || user.role !== 'admin') {
    const e = new Error('Permessi admin richiesti');
    e.statusCode = 403;
    throw e;
  }
}

function addLog(data, user, message) {
  data.logs.unshift({ id: newId('log'), at: new Date().toISOString(), by: user.name || user.username || 'Admin', message });
  data.logs = data.logs.slice(0, 300);
}

module.exports = {
  env, checkEnv, send, error, readBody, createToken, verifyToken, newId,
  hashPassword, verifyPassword, sanitizeData, readBin, writeBin, publicInvestor,
  filterForUser, requireAdmin, addLog
};
