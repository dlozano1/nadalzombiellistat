'use strict';

/**
 * Nadal Zombie · Llistat de lliuraments
 * Servidor Express: vista pública + panell d'administració amb importació d'Excel.
 */

const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const express = require('express');
const multer = require('multer');
const ExcelJS = require('exceljs');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

const ADMIN_USER = process.env.ADMIN_USER || 'David';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'q1W"e3R$';

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'submissions.json');
const SECRET_DIR = path.join(ROOT, '.secrets');
const SECRET_FILE = path.join(SECRET_DIR, 'session.key');

const SESSION_COOKIE = 'nz_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hores
const MAX_NAME_LENGTH = 120;
const MAX_URL_LENGTH = 500;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/* ------------------------------------------------------------------ */
/* Utilitats generals                                                  */
/* ------------------------------------------------------------------ */

function stripAccents(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalizeHeader(value) {
  return stripAccents(value).toLowerCase().replace(/\s+/g, ' ').trim();
}

function cleanText(value, maxLength) {
  return String(value == null ? '' : value)
    .replace(/\u0000/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function slugify(value) {
  return stripAccents(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'alumne';
}

/**
 * Valida i normalitza una URL. Retorna '' si no és una URL http(s) vàlida.
 * Accepta dominis sense esquema (ex. "usuari.github.io/web") i hi afegeix https://.
 */
function normalizeUrl(raw) {
  let value = cleanText(raw, MAX_URL_LENGTH);
  if (!value) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    if (!/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(value)) return '';
    value = 'https://' + value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (!parsed.hostname) return '';
    return parsed.toString();
  } catch (error) {
    return '';
  }
}

function cellToText(cell) {
  if (!cell) return '';
  const value = cell.value;
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || '').join('');
    }
    if (typeof value.text === 'string') return value.text;
    if (typeof value.hyperlink === 'string') return value.hyperlink;
    if (value.result != null) return String(value.result);
  }
  return String(value);
}

/* ------------------------------------------------------------------ */
/* Emmagatzematge                                                      */
/* ------------------------------------------------------------------ */

let store = {
  updatedAt: null,
  sourceFile: null,
  entries: [],
};

let linkStatus = new Map();

function buildEntry(name, url, index) {
  return {
    id: `${slugify(name)}-${index + 1}`,
    name,
    url,
  };
}

function publicEntry(entry) {
  const check = linkStatus.get(entry.id);
  return {
    id: entry.id,
    name: entry.name,
    url: entry.url,
    state: entry.url ? 'published' : 'pending',
    check: check || null,
  };
}

function storeSnapshot() {
  const entries = store.entries.map(publicEntry);
  const total = entries.length;
  const published = entries.filter((entry) => entry.state === 'published').length;
  return {
    updatedAt: store.updatedAt,
    sourceFile: store.sourceFile,
    stats: {
      total,
      published,
      pending: total - published,
    },
    entries,
  };
}

async function ensureDataFile() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  try {
    await fsp.access(DATA_FILE);
  } catch (error) {
    await saveStore({ updatedAt: new Date().toISOString(), sourceFile: null, entries: [] });
  }
}

async function loadStore() {
  try {
    const raw = await fsp.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    store = {
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      sourceFile: typeof parsed.sourceFile === 'string' ? parsed.sourceFile : null,
      entries: entries
        .filter((entry) => entry && typeof entry.name === 'string')
        .map((entry, index) => ({
          id: typeof entry.id === 'string' && entry.id ? entry.id : `${slugify(entry.name)}-${index + 1}`,
          name: cleanText(entry.name, MAX_NAME_LENGTH),
          url: normalizeUrl(entry.url),
        }))
        .filter((entry) => entry.name),
    };
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('[store] No s\'ha pogut llegir submissions.json:', error.message);
    }
    store = { updatedAt: null, sourceFile: null, entries: [] };
  }
}

async function saveStore(nextStore) {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  const payload = JSON.stringify(nextStore, null, 2) + '\n';
  await fsp.writeFile(tmp, payload, 'utf8');
  await fsp.rename(tmp, DATA_FILE);
}

/* ------------------------------------------------------------------ */
/* Sessió d'administració                                              */
/* ------------------------------------------------------------------ */

function loadSessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  try {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch (error) {
    /* el crearem tot seguit */
  }
  const secret = crypto.randomBytes(48).toString('hex');
  fs.mkdirSync(SECRET_DIR, { recursive: true });
  fs.writeFileSync(SECRET_FILE, secret + '\n', { mode: 0o600 });
  return secret;
}

const SESSION_SECRET = loadSessionSecret();

function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('base64url');
}

function createSessionToken() {
  const payload = Buffer.from(
    JSON.stringify({ u: ADMIN_USER, exp: Date.now() + SESSION_TTL_MS }),
  ).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function verifySessionToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, signature] = token.split('.');
  const expected = sign(payload);
  if (
    signature.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  ) {
    return false;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.u === ADMIN_USER && typeof data.exp === 'number' && data.exp > Date.now();
  } catch (error) {
    return false;
  }
}

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(value);
    } catch (error) {
      cookies[key] = value;
    }
  }
  return cookies;
}

function isAuthenticated(req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  return verifySessionToken(token);
}

function requireAdmin(req, res, next) {
  if (!isAuthenticated(req)) {
    res.status(401).json({ ok: false, error: 'Cal iniciar sessió.' });
    return;
  }
  next();
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function setSessionCookie(res) {
  const token = createSessionToken();
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`,
  );
}

function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  );
}

/* ------------------------------------------------------------------ */
/* Parser d'Excel                                                      */
/* ------------------------------------------------------------------ */

async function parseWorkbook(buffer, originalName) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error('El fitxer no conté cap full de càlcul.');

  const maxScanRow = Math.min(sheet.rowCount || 0, 60);
  let headerRow = 0;
  let nameCol = 0;
  let urlCol = 0;

  for (let rowNumber = 1; rowNumber <= maxScanRow && !headerRow; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    for (let col = 1; col <= Math.min(row.cellCount || 0, 15); col += 1) {
      const normalized = normalizeHeader(cellToText(row.getCell(col)));
      if (!normalized) continue;

      // Les files d'instruccions també contenen les paraules "nom" i "URL":
      // només acceptem capçaleres curtes que no semblin una frase ni un exemple.
      const looksLikeHeader = normalized.length <= 48 && !/https?:|exemple|escriu|comproveu/.test(normalized);

      if (!looksLikeHeader) continue;
      if (!nameCol && (/nom/.test(normalized) || /cognom/.test(normalized))) {
        nameCol = col;
      } else if (!urlCol && (/url/.test(normalized) || /enllac/.test(normalized))) {
        urlCol = col;
      }
    }
    if (nameCol && urlCol) {
      headerRow = rowNumber;
    } else {
      nameCol = 0;
      urlCol = 0;
    }
  }

  if (!headerRow) {
    throw new Error(
      'No s\'ha trobat la capçalera. Cal una columna "Nom i cognoms" i una columna "URL de la web publicada".',
    );
  }

  const entries = [];
  const warnings = [];
  const seen = new Map();

  for (let rowNumber = headerRow + 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const name = cleanText(cellToText(row.getCell(nameCol)), MAX_NAME_LENGTH);
    if (!name) continue;

    const rawUrl = cleanText(cellToText(row.getCell(urlCol)), MAX_URL_LENGTH + 50);
    const url = normalizeUrl(rawUrl);
    if (rawUrl && !url) {
      warnings.push(`Fila ${rowNumber}: URL no vàlida ("${rawUrl.slice(0, 80)}"), s'ha deixat com a pendent.`);
    }

    const baseId = slugify(name);
    const count = (seen.get(baseId) || 0) + 1;
    seen.set(baseId, count);

    entries.push({
      id: count === 1 ? baseId : `${baseId}-${count}`,
      name,
      url,
    });
  }

  if (!entries.length) {
    throw new Error('No s\'ha trobat cap alumne a sota de la capçalera.');
  }

  return {
    entries,
    warnings,
    sourceFile: cleanText(originalName, 160) || 'fitxer.xlsx',
  };
}

/* ------------------------------------------------------------------ */
/* Comprovació d'enllaços                                              */
/* ------------------------------------------------------------------ */

async function checkOne(entry) {
  if (!entry.url) {
    return { id: entry.id, status: 'pending', label: 'Sense URL', ok: null };
  }
  try {
    const response = await fetch(entry.url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(12000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NadalZombieBot/1.0; +https://github.com/)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    const ok = response.status >= 200 && response.status < 400;
    return {
      id: entry.id,
      status: ok ? 'ok' : 'error',
      httpStatus: response.status,
      label: ok ? 'En línia' : `HTTP ${response.status}`,
      ok,
    };
  } catch (error) {
    return {
      id: entry.id,
      status: 'error',
      label: error.name === 'TimeoutError' ? 'Temps esgotat' : 'No respon',
      ok: false,
    };
  }
}

async function checkAll(entries) {
  const results = [];
  const chunkSize = 5;
  for (let i = 0; i < entries.length; i += chunkSize) {
    const chunk = entries.slice(i, i + chunkSize);
    const settled = await Promise.all(chunk.map((entry) => checkOne(entry)));
    results.push(...settled);
  }
  return results;
}

/* ------------------------------------------------------------------ */
/* Aplicació Express                                                   */
/* ------------------------------------------------------------------ */

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

app.use(
  '/api',
  (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  },
);

// Protecció bàsica contra CSRF en operacions d'escriptura.
app.use('/api/admin', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.host) {
        res.status(403).json({ ok: false, error: 'Origen no permès.' });
        return;
      }
    } catch (error) {
      res.status(403).json({ ok: false, error: 'Origen no vàlid.' });
      return;
    }
  }
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter(req, file, callback) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext !== '.xlsx') {
      callback(new Error('Cal un fitxer .xlsx (Excel 2007 o posterior).'));
      return;
    }
    callback(null, true);
  },
});

/* ---------------------------- API pública ------------------------- */

app.get('/api/public/entries', (req, res) => {
  res.json({ ok: true, ...storeSnapshot() });
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: process.uptime() });
});

/* ---------------------------- Autenticació ------------------------ */

const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

function loginBlocked(ip) {
  const record = loginAttempts.get(ip);
  if (!record) return false;
  if (Date.now() > record.resetAt) {
    loginAttempts.delete(ip);
    return false;
  }
  return record.count >= LOGIN_MAX_ATTEMPTS;
}

function registerFailedLogin(ip) {
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record || now > record.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return;
  }
  record.count += 1;
}

app.post('/api/admin/login', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (loginBlocked(ip)) {
    res.status(429).json({ ok: false, error: 'Massa intents. Torna-ho a provar d\'aquí a una estona.' });
    return;
  }

  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const userOk = safeEqual(username, ADMIN_USER);
  const passwordOk = safeEqual(password, ADMIN_PASSWORD);

  if (!userOk || !passwordOk) {
    registerFailedLogin(ip);
    res.status(401).json({ ok: false, error: 'Usuari o contrasenya incorrectes.' });
    return;
  }

  loginAttempts.delete(ip);
  setSessionCookie(res);
  res.json({ ok: true, user: ADMIN_USER });
});

app.post('/api/admin/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/admin/me', (req, res) => {
  if (!isAuthenticated(req)) {
    res.status(401).json({ ok: false });
    return;
  }
  res.json({ ok: true, user: ADMIN_USER });
});

/* ---------------------------- Administració ----------------------- */

app.get('/api/admin/entries', requireAdmin, (req, res) => {
  res.json({ ok: true, ...storeSnapshot() });
});

app.post('/api/admin/upload', requireAdmin, (req, res) => {
  upload.single('file')(req, res, async (uploadError) => {
    if (uploadError) {
      const message =
        uploadError.code === 'LIMIT_FILE_SIZE'
          ? 'El fitxer és massa gran (màxim 8 MB).'
          : uploadError.message || 'No s\'ha pogut llegir el fitxer.';
      res.status(400).json({ ok: false, error: message });
      return;
    }
    if (!req.file || !req.file.buffer?.length) {
      res.status(400).json({ ok: false, error: 'No has adjuntat cap fitxer .xlsx.' });
      return;
    }

    try {
      const parsed = await parseWorkbook(req.file.buffer, req.file.originalname);
      const nextStore = {
        updatedAt: new Date().toISOString(),
        sourceFile: parsed.sourceFile,
        entries: parsed.entries,
      };
      await saveStore(nextStore);
      store = nextStore;
      linkStatus = new Map();
      res.json({
        ok: true,
        imported: parsed.entries.length,
        warnings: parsed.warnings,
        ...storeSnapshot(),
      });
    } catch (error) {
      res.status(400).json({
        ok: false,
        error: error.message || 'El fitxer no té el format esperat.',
      });
    }
  });
});

app.patch('/api/admin/entries/:id', requireAdmin, async (req, res) => {
  const entry = store.entries.find((item) => item.id === req.params.id);
  if (!entry) {
    res.status(404).json({ ok: false, error: 'Alumne no trobat.' });
    return;
  }
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
  const trimmed = rawUrl.trim();
  if (trimmed && !normalizeUrl(trimmed)) {
    res.status(400).json({ ok: false, error: 'La URL no és vàlida. Ha de començar per http:// o https://.' });
    return;
  }
  const nextStore = {
    ...store,
    updatedAt: new Date().toISOString(),
    entries: store.entries.map((item) =>
      item.id === entry.id ? { ...item, url: normalizeUrl(trimmed) } : item,
    ),
  };
  try {
    await saveStore(nextStore);
    store = nextStore;
    linkStatus.delete(entry.id);
    res.json({ ok: true, ...storeSnapshot() });
  } catch (error) {
    res.status(500).json({ ok: false, error: 'No s\'ha pogut desar el canvi.' });
  }
});

app.delete('/api/admin/entries', requireAdmin, async (req, res) => {
  const nextStore = {
    updatedAt: new Date().toISOString(),
    sourceFile: null,
    entries: [],
  };
  try {
    await saveStore(nextStore);
    store = nextStore;
    linkStatus = new Map();
    res.json({ ok: true, ...storeSnapshot() });
  } catch (error) {
    res.status(500).json({ ok: false, error: 'No s\'ha pogut buidar el llistat.' });
  }
});

app.post('/api/admin/check-links', requireAdmin, async (req, res) => {
  try {
    const results = await checkAll(store.entries);
    linkStatus = new Map(results.map((result) => [result.id, result]));
    res.json({ ok: true, checkedAt: new Date().toISOString(), results });
  } catch (error) {
    res.status(500).json({ ok: false, error: 'No s\'han pogut comprovar els enllaços.' });
  }
});

/* ---------------------------- Estàtics ---------------------------- */

app.get('/', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});

app.use(express.static(PUBLIC_DIR, { extensions: ['html'], maxAge: 0 }));

app.use('/api', (req, res) => {
  res.status(404).json({ ok: false, error: 'Ruta d\'API no trobada.' });
});

app.use((req, res) => {
  res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
});

app.use((error, req, res, next) => {
  console.error('[error]', error.message);
  if (res.headersSent) {
    next(error);
    return;
  }
  if (req.path.startsWith('/api')) {
    const message =
      error.type === 'entity.parse.failed'
        ? 'El cos de la petició no és JSON vàlid.'
        : 'Error intern del servidor.';
    res.status(error.status || 500).json({ ok: false, error: message });
    return;
  }
  res.status(500).type('text/plain').send('Error intern del servidor.');
});

/* ---------------------------- Arrencada --------------------------- */

async function start() {
  await ensureDataFile();
  await loadStore();
  app.listen(PORT, HOST, () => {
    console.log(`\n  ☣  Nadal Zombie · Llistat de lliuraments`);
    console.log(`     Públic:  http://localhost:${PORT}/`);
    console.log(`     Admin:   http://localhost:${PORT}/admin`);
    console.log(`     Alumnes: ${store.entries.length}\n`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error('No s\'ha pogut arrencar el servidor:', error);
    process.exit(1);
  });
}

module.exports = { app, parseWorkbook, normalizeUrl };
