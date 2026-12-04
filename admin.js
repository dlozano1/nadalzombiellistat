'use strict';

/* =========================================================
   Panell d'administració · versió estàtica (GitHub Pages)
   El login és només una barrera visual: no hi ha servidor.
   ========================================================= */

const ADMIN_USER = 'David';
// SHA-256 de la contrasenya. Serveix per no deixar-la en text pla al codi,
// però qualsevol pot saltar-se el login: no és seguretat real.
const ADMIN_PASS_SHA256 =
  '7d1442cb4ee470a0865a05b51a8b8637245285aec96a0796713ecf7844027ec8';

const SESSION_KEY = 'nz_admin_session';
const DRAFT_KEY = 'nz_draft_v1';
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

const state = {
  entries: [],
  sourceFile: null,
  updatedAt: null,
  dirty: false,
  initialized: false,
};

const els = {
  loginView: document.getElementById('login-view'),
  panelView: document.getElementById('panel-view'),
  loginForm: document.getElementById('login-form'),
  loginBtn: document.getElementById('login-btn'),
  loginError: document.getElementById('login-error'),
  username: document.getElementById('username'),
  password: document.getElementById('password'),
  logout: document.getElementById('logout-btn'),
  dropzone: document.getElementById('dropzone'),
  fileInput: document.getElementById('file-input'),
  uploadStatus: document.getElementById('upload-status'),
  rows: document.getElementById('rows'),
  count: document.getElementById('panel-count'),
  dirtyBadge: document.getElementById('dirty-badge'),
  miniTotal: document.getElementById('mini-total'),
  miniPublished: document.getElementById('mini-published'),
  miniPending: document.getElementById('mini-pending'),
  adminUpdated: document.getElementById('admin-updated'),
  downloadBtn: document.getElementById('download-btn'),
  copyBtn: document.getElementById('copy-btn'),
  restoreBtn: document.getElementById('restore-btn'),
  clearBtn: document.getElementById('clear-btn'),
  toast: document.getElementById('toast'),
};

/* ------------------------------ Utilitats ------------------------------ */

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
    .slice(0, maxLength || 500);
}

function slugify(value) {
  return (
    stripAccents(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'alumne'
  );
}

/**
 * Valida i normalitza una URL. Retorna '' si no és http(s).
 * Accepta dominis sense esquema i hi afegeix https://.
 */
function normalizeUrl(raw) {
  let value = cleanText(raw, 500);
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

function formatDate(value) {
  if (!value) return 'mai';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'mai';
  return new Intl.DateTimeFormat('ca-ES', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

async function sha256Hex(text) {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error(
      'Aquest navegador no permet validar el login fora d\'HTTPS o localhost.',
    );
  }
  const digest = await window.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

let toastTimer = null;

function showToast(title, message, isError = false) {
  els.toast.replaceChildren();
  const strong = document.createElement('strong');
  strong.textContent = title;
  els.toast.append(strong);
  if (message) {
    const span = document.createElement('span');
    span.textContent = message;
    els.toast.append(span);
  }
  els.toast.classList.toggle('is-error', Boolean(isError));
  els.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.remove('is-visible');
  }, 5600);
}

function setUploadStatus(message, kind) {
  els.uploadStatus.textContent = message || '';
  els.uploadStatus.classList.toggle('is-error', kind === 'error');
  els.uploadStatus.classList.toggle('is-ok', kind === 'ok');
}

/* ------------------------------ Esborrany ------------------------------ */

let draftTimer = null;

function setDirty(value) {
  state.dirty = Boolean(value);
  els.dirtyBadge.hidden = !state.dirty;
}

function persistDraftNow() {
  try {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        savedAt: new Date().toISOString(),
        sourceFile: state.sourceFile,
        entries: state.entries,
      }),
    );
  } catch (error) {
    showToast('No s\'ha pogut desar l\'esborrany', 'El navegador bloqueja localStorage.', true);
  }
}

function scheduleDraftSave() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(persistDraftNow, 400);
}

function readDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.entries)) return null;
    return parsed;
  } catch (error) {
    return null;
  }
}

function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch (error) {
    /* sense problema */
  }
}

/* ------------------------------ Normalització ------------------------------ */

function normalizeEntries(rawEntries) {
  const seen = new Map();
  const entries = [];

  for (const raw of rawEntries) {
    if (!raw || typeof raw.name !== 'string') continue;
    const name = cleanText(raw.name, 120);
    if (!name) continue;
    if (raw.name.toLowerCase().includes('nom i cognoms')) continue;

    const base = slugify(name);
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);

    entries.push({
      id: count === 1 ? base : `${base}-${count}`,
      name,
      url: cleanText(raw.url, 500),
    });
  }

  return entries;
}

function buildPayload() {
  return {
    updatedAt: new Date().toISOString(),
    sourceFile: state.sourceFile || 'submissions.json',
    entries: state.entries.map((entry) => ({
      id: entry.id,
      name: cleanText(entry.name, 120),
      url: normalizeUrl(entry.url),
    })),
  };
}

function buildJson() {
  return JSON.stringify(buildPayload(), null, 2) + '\n';
}

function countInvalidUrls() {
  return state.entries.filter((entry) => entry.url.trim() && !normalizeUrl(entry.url)).length;
}

function comparableEntries(entries) {
  return entries
    .map((entry) => `${cleanText(entry.name, 120)}|${normalizeUrl(entry.url)}`)
    .join('\n');
}

/* ------------------------------ Vistes ------------------------------ */

function showLogin(message) {
  els.panelView.hidden = true;
  els.loginView.hidden = false;
  els.logout.hidden = true;
  els.loginError.textContent = message || '';
  els.password.value = '';
  els.username.focus();
}

function showPanel() {
  els.loginView.hidden = true;
  els.panelView.hidden = false;
  els.logout.hidden = false;
  els.loginError.textContent = '';
  els.username.value = '';
  els.password.value = '';
}

/* ------------------------------ Render ------------------------------ */

function statusFor(entry) {
  const raw = entry.url.trim();
  if (!raw) {
    return { className: 'status-pill--pending', label: 'Pendent' };
  }
  if (!normalizeUrl(raw)) {
    return { className: 'status-pill--error', label: 'URL no vàlida' };
  }
  return { className: 'status-pill--ok', label: 'En línia' };
}

function updateStats() {
  const total = state.entries.length;
  const published = state.entries.filter((entry) => normalizeUrl(entry.url)).length;
  els.count.textContent = `(${total})`;
  els.miniTotal.textContent = String(total);
  els.miniPublished.textContent = String(published);
  els.miniPending.textContent = String(total - published);
  els.adminUpdated.textContent = formatDate(state.updatedAt);
}

function createVisitLink(entry) {
  const visit = document.createElement('a');
  visit.className = 'btn btn--ghost btn--sm';
  visit.textContent = 'Visita ↗';
  visit.target = '_blank';
  visit.rel = 'noopener noreferrer';
  updateVisitLink(visit, entry);
  return visit;
}

function updateVisitLink(link, entry) {
  const safeUrl = normalizeUrl(entry.url);
  if (safeUrl) {
    link.href = safeUrl;
    link.removeAttribute('aria-disabled');
    link.style.opacity = '';
    link.style.pointerEvents = '';
    link.tabIndex = 0;
  } else {
    link.removeAttribute('href');
    link.setAttribute('aria-disabled', 'true');
    link.style.opacity = '0.4';
    link.style.pointerEvents = 'none';
    link.tabIndex = -1;
  }
}

function renderRows() {
  els.rows.replaceChildren();

  if (!state.entries.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.className = 'table-empty';
    td.textContent =
      'El cementiri és buit. Puja un fitxer Excel o restaura el llistat publicat.';
    tr.append(td);
    els.rows.append(tr);
    updateStats();
    setDirty(state.dirty);
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const entry of state.entries) {
    const tr = document.createElement('tr');
    tr.dataset.id = entry.id;

    const nameTd = document.createElement('td');
    nameTd.className = 'cell-name';
    nameTd.textContent = entry.name;

    const urlTd = document.createElement('td');
    urlTd.className = 'cell-url';
    const input = document.createElement('input');
    input.className = 'url-input';
    input.type = 'text';
    input.inputMode = 'url';
    input.value = entry.url;
    input.placeholder = 'Encara no hi ha URL…';
    input.setAttribute('aria-label', `URL de la web de ${entry.name}`);
    input.spellcheck = false;
    urlTd.append(input);

    const statusTd = document.createElement('td');
    const status = statusFor(entry);
    const pill = document.createElement('span');
    pill.className = `status-pill ${status.className}`;
    pill.textContent = status.label;
    statusTd.append(pill);

    const actionsTd = document.createElement('td');
    actionsTd.className = 'cell-actions';
    const actions = document.createElement('div');
    actions.className = 'row-actions';

    const visit = createVisitLink(entry);

    const clearRow = document.createElement('button');
    clearRow.type = 'button';
    clearRow.className = 'btn btn--ghost btn--sm';
    clearRow.textContent = 'Buida';
    clearRow.title = 'Esborra la URL d\'aquest alumne';
    clearRow.disabled = !entry.url;
    clearRow.addEventListener('click', () => {
      entry.url = '';
      input.value = '';
      const nextStatus = statusFor(entry);
      pill.className = `status-pill ${nextStatus.className}`;
      pill.textContent = nextStatus.label;
      updateVisitLink(visit, entry);
      clearRow.disabled = true;
      updateStats();
      setDirty(true);
      scheduleDraftSave();
    });

    input.addEventListener('input', () => {
      entry.url = input.value;
      const nextStatus = statusFor(entry);
      pill.className = `status-pill ${nextStatus.className}`;
      pill.textContent = nextStatus.label;
      updateVisitLink(visit, entry);
      clearRow.disabled = !entry.url;
      updateStats();
      setDirty(true);
      scheduleDraftSave();
    });

    input.addEventListener('blur', () => {
      const clean = normalizeUrl(input.value);
      if (clean && clean !== input.value) {
        entry.url = clean;
        input.value = clean;
        updateVisitLink(visit, entry);
      }
    });

    actions.append(visit, clearRow);
    actionsTd.append(actions);

    tr.append(nameTd, urlTd, statusTd, actionsTd);
    fragment.append(tr);
  }

  els.rows.append(fragment);
  updateStats();
  setDirty(state.dirty);
}

/* ------------------------------ Càrrega ------------------------------ */

async function fetchPublished() {
  const response = await fetch('./data/submissions.json', { cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  return {
    entries: normalizeEntries(Array.isArray(data.entries) ? data.entries : []),
    sourceFile: typeof data.sourceFile === 'string' ? data.sourceFile : null,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
  };
}

async function initializePanel() {
  if (state.initialized) return;
  state.initialized = true;

  try {
    const published = await fetchPublished();
    state.entries = published.entries;
    state.sourceFile = published.sourceFile;
    state.updatedAt = published.updatedAt;
    setDirty(false);

    const draft = readDraft();
    if (draft) {
      const draftEntries = normalizeEntries(draft.entries);
      if (comparableEntries(draftEntries) === comparableEntries(state.entries)) {
        // L'esborrany ja coincideix amb el JSON publicat: no cal mantenir-lo.
        clearDraft();
        setDirty(false);
      } else {
        state.entries = draftEntries;
        state.sourceFile = draft.sourceFile || state.sourceFile;
        setDirty(true);
        setUploadStatus(
          `S'ha recuperat un esborrany local del ${formatDate(draft.savedAt)}. Encara no s'ha publicat.`,
          'ok',
        );
      }
    }
  } catch (error) {
    state.entries = [];
    setUploadStatus(
      'No s\'ha pogut llegir data/submissions.json. Comprova que existeixi al repositori.',
      'error',
    );
  }

  renderRows();
}

/* ------------------------------ Login ------------------------------ */

els.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const username = els.username.value.trim();
  const password = els.password.value;

  if (!username || !password) {
    els.loginError.textContent = 'Cal omplir l\'usuari i la contrasenya.';
    return;
  }

  els.loginBtn.disabled = true;
  els.loginBtn.textContent = 'Obrint el cau…';
  els.loginError.textContent = '';

  try {
    const hash = await sha256Hex(password);
    if (username !== ADMIN_USER || hash !== ADMIN_PASS_SHA256) {
      els.loginError.textContent = 'Usuari o contrasenya incorrectes.';
      return;
    }

    sessionStorage.setItem(SESSION_KEY, '1');
    showPanel();
    await initializePanel();
    showToast('Benvingut/da', 'Sessió iniciada. Recorda publicar el JSON al repositori.');
  } catch (error) {
    els.loginError.textContent = error.message || 'No s\'ha pogut iniciar sessió.';
  } finally {
    els.loginBtn.disabled = false;
    els.loginBtn.textContent = 'Entrar al cau';
  }
});

els.logout.addEventListener('click', () => {
  sessionStorage.removeItem(SESSION_KEY);
  clearTimeout(draftTimer);
  showLogin('Sessió tancada. Fins al proper brot.');
});

/* ------------------------------ Pujada d'Excel ------------------------------ */

function cellText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function findHeader(rows) {
  const maxRows = Math.min(rows.length, 60);
  for (let rowIndex = 0; rowIndex < maxRows; rowIndex += 1) {
    const row = rows[rowIndex] || [];
    let nameCol = -1;
    let urlCol = -1;

    for (let col = 0; col < Math.min(row.length, 15); col += 1) {
      const normalized = normalizeHeader(cellText(row[col]));
      if (!normalized) continue;
      const looksLikeHeader =
        normalized.length <= 48 && !/https?:|exemple|escriu|comproveu/.test(normalized);
      if (!looksLikeHeader) continue;

      if (nameCol < 0 && (normalized.includes('nom') || normalized.includes('cognom'))) {
        nameCol = col;
      } else if (urlCol < 0 && (normalized.includes('url') || normalized.includes('enllac'))) {
        urlCol = col;
      }
    }

    if (nameCol >= 0 && urlCol >= 0 && nameCol !== urlCol) {
      return { headerRow: rowIndex, nameCol, urlCol };
    }
  }
  return null;
}

function parseWorkbook(buffer, fileName) {
  if (typeof XLSX === 'undefined') {
    throw new Error('No s\'ha pogut carregar el lector d\'Excel. Recarrega la pàgina.');
  }

  const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error('El fitxer no conté cap full de càlcul.');
  const sheet = workbook.Sheets[sheetName];

  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    raw: false,
    blankrows: false,
  });

  const header = findHeader(rows);
  if (!header) {
    throw new Error(
      'No s\'ha trobat la capçalera. Cal una columna "Nom i cognoms" i una columna "URL de la web publicada".',
    );
  }

  const entries = [];
  const warnings = [];
  const seen = new Map();

  for (let rowIndex = header.headerRow + 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] || [];
    const name = cleanText(cellText(row[header.nameCol]), 120);
    if (!name) continue;

    const rawUrl = cleanText(cellText(row[header.urlCol]), 550);
    if (rawUrl && !normalizeUrl(rawUrl)) {
      warnings.push(`Fila ${rowIndex + 1}: URL no vàlida («${rawUrl.slice(0, 70)}»).`);
    }

    const base = slugify(name);
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);

    entries.push({
      id: count === 1 ? base : `${base}-${count}`,
      name,
      url: rawUrl,
    });
  }

  if (!entries.length) {
    throw new Error('No s\'ha trobat cap alumne a sota de la capçalera.');
  }

  return { entries, warnings, sourceFile: cleanText(fileName, 160) || 'lliuraments.xlsx' };
}

async function uploadFile(file) {
  if (!file) return;

  if (!/\.xlsx$/i.test(file.name)) {
    setUploadStatus('Cal un fitxer .xlsx (Excel 2007 o posterior).', 'error');
    showToast('Fitxer no vàlid', 'Selecciona un Excel amb extensió .xlsx.', true);
    return;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    setUploadStatus('El fitxer supera el màxim de 8 MB.', 'error');
    return;
  }

  setUploadStatus(`Llegint «${file.name}»…`);
  els.dropzone.classList.add('is-dragover');

  try {
    const buffer = await file.arrayBuffer();
    const parsed = parseWorkbook(buffer, file.name);

    state.entries = parsed.entries;
    state.sourceFile = parsed.sourceFile;
    setDirty(true);
    persistDraftNow();
    renderRows();

    if (parsed.warnings.length) {
      setUploadStatus(
        `Importats ${parsed.entries.length} alumnes. Avisos: ${parsed.warnings.join(' ')}`,
        'ok',
      );
      showToast(
        'Importació amb avisos',
        `${parsed.entries.length} alumnes carregats. ${parsed.warnings.length} fila(es) amb URL no vàlida.`,
      );
    } else {
      setUploadStatus(
        `Importats ${parsed.entries.length} alumnes. Recorda descarregar el JSON i publicar-lo.`,
        'ok',
      );
      showToast(
        'Excel llegit',
        `${parsed.entries.length} alumnes a l'esborrany. Encara no és públic fins que facis commit.`,
      );
    }
  } catch (error) {
    setUploadStatus(error.message, 'error');
    showToast('No s\'ha pogut llegir l\'Excel', error.message, true);
  } finally {
    els.dropzone.classList.remove('is-dragover');
    els.fileInput.value = '';
  }
}

els.fileInput.addEventListener('change', () => {
  const file = els.fileInput.files && els.fileInput.files[0];
  if (file) uploadFile(file);
});

['dragenter', 'dragover'].forEach((type) => {
  els.dropzone.addEventListener(type, (event) => {
    event.preventDefault();
    els.dropzone.classList.add('is-dragover');
  });
});

['dragleave', 'dragend'].forEach((type) => {
  els.dropzone.addEventListener(type, () => {
    els.dropzone.classList.remove('is-dragover');
  });
});

els.dropzone.addEventListener('drop', (event) => {
  event.preventDefault();
  els.dropzone.classList.remove('is-dragover');
  const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
  if (file) uploadFile(file);
});

/* ------------------------------ Exportar ------------------------------ */

function downloadJson() {
  if (!state.entries.length) {
    showToast('Res a publicar', 'El llistat és buit. Puja un Excel primer.', true);
    return;
  }

  const invalid = countInvalidUrls();
  const json = buildJson();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'submissions.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);

  if (invalid) {
    setUploadStatus(
      `JSON generat amb ${invalid} URL(s) no vàlides convertides en pendents. Substitueix data/submissions.json i fes commit.`,
      'ok',
    );
    showToast(
      'JSON descarregat',
      `Atenció: ${invalid} URL(s) no vàlides s'han deixat buides. Ara substitueix data/submissions.json i fes commit.`,
      true,
    );
  } else {
    setUploadStatus(
      'JSON generat. Substitueix data/submissions.json al repositori i fes commit.',
      'ok',
    );
    showToast(
      'JSON descarregat',
      'Substitueix data/submissions.json i fes commit per publicar els canvis.',
    );
  }
}

async function copyJson() {
  if (!state.entries.length) {
    showToast('Res a copiar', 'El llistat és buit.', true);
    return;
  }
  const json = buildJson();
  try {
    await navigator.clipboard.writeText(json);
    showToast('JSON copiat', 'Enganxa\'l a data/submissions.json i fes commit.');
  } catch (error) {
    const area = document.createElement('textarea');
    area.value = json;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (ok) {
      showToast('JSON copiat', 'Enganxa\'l a data/submissions.json i fes commit.');
    } else {
      showToast('No s\'ha pogut copiar', 'Fes servir el botó de descarregar.', true);
    }
  }
}

async function restorePublished() {
  if (state.dirty) {
    const confirmed = window.confirm(
      'Es descartaran els canvis no publicats d\'aquest navegador. Vols continuar?',
    );
    if (!confirmed) return;
  }

  try {
    const published = await fetchPublished();
    state.entries = published.entries;
    state.sourceFile = published.sourceFile;
    state.updatedAt = published.updatedAt;
    setDirty(false);
    clearDraft();
    renderRows();
    setUploadStatus('S\'ha restaurat el llistat publicat.', 'ok');
    showToast('Llistat restaurat', 'S\'han descartat els canvis locals.');
  } catch (error) {
    showToast('No s\'ha pogut restaurar', error.message, true);
  }
}

function clearAll() {
  if (!state.entries.length) {
    showToast('Ja és buit', 'No hi ha cap alumne al llistat.', true);
    return;
  }
  const confirmed = window.confirm(
    'Segur que vols buidar tot el llistat de l\'esborrany? La vista pública no canviarà fins que publiquis el JSON.',
  );
  if (!confirmed) return;

  state.entries = [];
  state.sourceFile = null;
  setDirty(true);
  persistDraftNow();
  renderRows();
  setUploadStatus('Esborrany buidat. Descarrega el JSON si vols publicar el buit.', 'ok');
  showToast('Esborrany buidat', 'Recorda publicar el JSON per aplicar-ho a la vista pública.');
}

/* ------------------------------ Esdeveniments ------------------------------ */

els.downloadBtn.addEventListener('click', downloadJson);
els.copyBtn.addEventListener('click', copyJson);
els.restoreBtn.addEventListener('click', restorePublished);
els.clearBtn.addEventListener('click', clearAll);

/* ------------------------------ Inicialització ------------------------------ */

(async function boot() {
  if (sessionStorage.getItem(SESSION_KEY) === '1') {
    showPanel();
    await initializePanel();
  } else {
    showLogin();
  }
})();
