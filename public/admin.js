'use strict';

/* =========================================================
   Panell d'administració · Nadal Zombie
   ========================================================= */

const state = {
  entries: [],
  stats: { total: 0, published: 0, pending: 0 },
  updatedAt: null,
  checks: new Map(),
  busy: false,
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
  miniTotal: document.getElementById('mini-total'),
  miniPublished: document.getElementById('mini-published'),
  miniPending: document.getElementById('mini-pending'),
  adminUpdated: document.getElementById('admin-updated'),
  checkBtn: document.getElementById('check-btn'),
  clearBtn: document.getElementById('clear-btn'),
  toast: document.getElementById('toast'),
};

/* ------------------------------ Utilitats ------------------------------ */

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
  }, 5200);
}

function setUploadStatus(message, kind) {
  els.uploadStatus.textContent = message || '';
  els.uploadStatus.classList.toggle('is-error', kind === 'error');
  els.uploadStatus.classList.toggle('is-ok', kind === 'ok');
}

async function api(path, options = {}) {
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(path, {
    ...options,
    headers,
    cache: 'no-store',
  });

  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }

  if (response.status === 401 && path !== '/api/admin/login') {
    showLogin('La sessió ha caducat. Torna a entrar.');
    throw new Error('Cal iniciar sessió.');
  }

  if (!response.ok) {
    throw new Error((data && data.error) || `Error ${response.status}`);
  }

  return data;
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
  if (!entry.url) {
    return { className: 'status-pill--pending', label: 'Pendent' };
  }
  const check = state.checks.get(entry.id);
  if (!check) {
    return { className: 'status-pill--unknown', label: 'Sense comprovar' };
  }
  if (check.status === 'ok') {
    return { className: 'status-pill--ok', label: check.httpStatus ? `En línia · ${check.httpStatus}` : 'En línia' };
  }
  return {
    className: 'status-pill--error',
    label: check.label || 'No respon',
  };
}

function renderStats() {
  const total = state.stats.total || state.entries.length;
  const published = state.stats.published || 0;
  const pending = state.stats.pending || 0;
  els.count.textContent = `(${total})`;
  els.miniTotal.textContent = String(total);
  els.miniPublished.textContent = String(published);
  els.miniPending.textContent = String(pending);
  els.adminUpdated.textContent = formatDate(state.updatedAt);
}

function renderRows() {
  els.rows.replaceChildren();

  if (!state.entries.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.className = 'table-empty';
    td.textContent =
      'El cementiri és buit. Puja un fitxer Excel per importar els lliuraments.';
    tr.append(td);
    els.rows.append(tr);
    renderStats();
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
    input.type = 'url';
    input.value = entry.url || '';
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

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn--primary btn--sm';
    saveBtn.textContent = 'Desa';
    saveBtn.disabled = true;

    const visit = document.createElement('a');
    visit.className = 'btn btn--ghost btn--sm';
    visit.textContent = 'Visita ↗';
    visit.target = '_blank';
    visit.rel = 'noopener noreferrer';
    if (entry.url) {
      visit.href = entry.url;
    } else {
      visit.setAttribute('aria-disabled', 'true');
      visit.style.opacity = '0.4';
      visit.style.pointerEvents = 'none';
      visit.tabIndex = -1;
    }

    input.addEventListener('input', () => {
      saveBtn.disabled = input.value.trim() === (entry.url || '');
    });

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !saveBtn.disabled) {
        event.preventDefault();
        saveBtn.click();
      }
    });

    saveBtn.addEventListener('click', async () => {
      const nextUrl = input.value.trim();
      saveBtn.disabled = true;
      saveBtn.textContent = '…';
      try {
        const data = await api(`/api/admin/entries/${encodeURIComponent(entry.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ url: nextUrl }),
        });
        applySnapshot(data);
        state.checks.delete(entry.id);
        renderRows();
        showToast('Canvi desat', `${entry.name} s'ha actualitzat.`);
      } catch (error) {
        showToast('No s\'ha pogut desar', error.message, true);
        saveBtn.disabled = false;
        saveBtn.textContent = 'Desa';
      }
    });

    actions.append(saveBtn, visit);
    actionsTd.append(actions);

    tr.append(nameTd, urlTd, statusTd, actionsTd);
    fragment.append(tr);
  }

  els.rows.append(fragment);
  renderStats();
}

function applySnapshot(data) {
  if (!data) return;
  if (Array.isArray(data.entries)) {
    state.entries = data.entries;
  }
  if (data.stats) {
    state.stats = data.stats;
  }
  if (data.updatedAt !== undefined) {
    state.updatedAt = data.updatedAt;
  }
}

/* ------------------------------ Càrrega ------------------------------ */

async function loadEntries() {
  try {
    const data = await api('/api/admin/entries');
    applySnapshot(data);
    renderRows();
  } catch (error) {
    showToast('Error en carregar', error.message, true);
  }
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
    await api('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    showPanel();
    await loadEntries();
    showToast('Benvingut/da', 'Sessió iniciada. El brot et reconeix.');
  } catch (error) {
    els.loginError.textContent = error.message || 'No s\'ha pogut iniciar sessió.';
  } finally {
    els.loginBtn.disabled = false;
    els.loginBtn.textContent = 'Entrar al cau';
  }
});

els.logout.addEventListener('click', async () => {
  try {
    await api('/api/admin/logout', { method: 'POST' });
  } catch (error) {
    /* tanquem igualment la vista */
  }
  state.checks.clear();
  showLogin('Sessió tancada. Fins al proper brot.');
});

/* ------------------------------ Pujada d'Excel ------------------------------ */

function isExcelFile(file) {
  return Boolean(file) && /\.xlsx$/i.test(file.name);
}

async function uploadFile(file) {
  if (!file) return;
  if (!isExcelFile(file)) {
    setUploadStatus('Cal un fitxer .xlsx (Excel 2007 o posterior).', 'error');
    showToast('Fitxer no vàlid', 'Selecciona un Excel amb extensió .xlsx.', true);
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    setUploadStatus('El fitxer supera el màxim de 8 MB.', 'error');
    return;
  }

  const formData = new FormData();
  formData.append('file', file);

  setUploadStatus(`Pujant «${file.name}» i llegint els lliuraments…`);
  els.dropzone.classList.add('is-dragover');

  try {
    const data = await api('/api/admin/upload', {
      method: 'POST',
      body: formData,
    });
    applySnapshot(data);
    state.checks.clear();
    renderRows();

    const warnings = Array.isArray(data.warnings) ? data.warnings : [];
    if (warnings.length) {
      setUploadStatus(
        `Importats ${data.imported} alumnes. Avisos: ${warnings.join(' ')}`,
        'ok',
      );
      showToast(
        'Importació amb avisos',
        `${data.imported} alumnes carregats. ${warnings.length} fila(es) amb la URL no vàlida.`,
      );
    } else {
      setUploadStatus(`Importats ${data.imported} alumnes correctament.`, 'ok');
      showToast(
        'Excel importat',
        `${data.imported} alumnes al llistat. La vista pública ja s'ha actualitzat.`,
      );
    }
  } catch (error) {
    setUploadStatus(error.message, 'error');
    showToast('No s\'ha pogut importar', error.message, true);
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

/* ------------------------------ Comprovació d'enllaços ------------------------------ */

els.checkBtn.addEventListener('click', async () => {
  if (state.busy) return;
  if (!state.entries.length) {
    showToast('Res a comprovar', 'Primer has d\'importar un llistat.', true);
    return;
  }

  state.busy = true;
  els.checkBtn.disabled = true;
  els.checkBtn.textContent = '⏳ Comprovant…';

  try {
    const data = await api('/api/admin/check-links', { method: 'POST' });
    state.checks = new Map((data.results || []).map((result) => [result.id, result]));
    renderRows();

    const results = data.results || [];
    const ok = results.filter((result) => result.status === 'ok').length;
    const failed = results.filter((result) => result.status === 'error').length;
    showToast(
      'Comprovació acabada',
      `${ok} webs en línia · ${failed} amb problemes · ${results.length - ok - failed} pendents.`,
    );
  } catch (error) {
    showToast('Error en la comprovació', error.message, true);
  } finally {
    state.busy = false;
    els.checkBtn.disabled = false;
    els.checkBtn.textContent = '⚡ Comprova enllaços';
  }
});

/* ------------------------------ Buidar el llistat ------------------------------ */

els.clearBtn.addEventListener('click', async () => {
  if (!state.entries.length) {
    showToast('Ja és buit', 'No hi ha cap alumne al llistat.', true);
    return;
  }
  const confirmed = window.confirm(
    'Segur que vols buidar tot el llistat? La vista pública quedarà sense cap web fins que tornis a pujar un Excel.',
  );
  if (!confirmed) return;

  try {
    const data = await api('/api/admin/entries', { method: 'DELETE' });
    applySnapshot(data);
    state.checks.clear();
    renderRows();
    setUploadStatus('Llistat buidat.', 'ok');
    showToast('Llistat buidat', 'La vista pública ja no mostra cap alumne.');
  } catch (error) {
    showToast('No s\'ha pogut buidar', error.message, true);
  }
});

/* ------------------------------ Inicialització ------------------------------ */

(async function boot() {
  try {
    await api('/api/admin/me');
    showPanel();
    await loadEntries();
  } catch (error) {
    /* api() ja mostra el formulari si cal */
  }
})();
