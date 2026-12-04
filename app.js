'use strict';

/* =========================================================
   Vista pública · Nadal Zombie
   ========================================================= */

const state = {
  entries: [],
  stats: { total: 0, published: 0, pending: 0 },
  updatedAt: null,
  query: '',
  filter: 'all',
};

const els = {
  cards: document.getElementById('cards'),
  empty: document.getElementById('empty-state'),
  emptyText: document.getElementById('empty-text'),
  search: document.getElementById('search-input'),
  refresh: document.getElementById('refresh-btn'),
  statTotal: document.getElementById('stat-total'),
  statPublished: document.getElementById('stat-published'),
  statPending: document.getElementById('stat-pending'),
  updatedAt: document.getElementById('updated-at'),
  dialog: document.getElementById('preview-dialog'),
  dialogTitle: document.getElementById('dialog-title'),
  dialogOpen: document.getElementById('dialog-open'),
  dialogClose: document.getElementById('dialog-close'),
  dialogFrame: document.getElementById('dialog-frame'),
};

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ------------------------------ Utilitats ------------------------------ */

function stripAccents(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function initials(name) {
  const words = String(name)
    .replace(/,/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return '☣';
  const first = words[0][0] || '';
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toUpperCase();
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (error) {
    return url;
  }
}

/**
 * Només acceptem http(s). Així, si algú edita el JSON a mà, una URL
 * perillosa (javascript:, data:…) es tracta com a pendent.
 */
function safeUrl(raw) {
  const value = String(raw == null ? '' : raw).trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.href;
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

function animateNumber(element, target) {
  const finalValue = Number(target) || 0;
  if (prefersReducedMotion.matches) {
    element.textContent = String(finalValue);
    return;
  }
  const start = Number(element.textContent) || 0;
  const duration = 600;
  const startedAt = performance.now();

  function tick(now) {
    const progress = Math.min((now - startedAt) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    element.textContent = String(Math.round(start + (finalValue - start) * eased));
    if (progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

/* ------------------------------ Render ------------------------------ */

function matchesFilter(entry) {
  if (state.filter === 'published' && entry.state !== 'published') return false;
  if (state.filter === 'pending' && entry.state !== 'pending') return false;
  if (!state.query) return true;
  return stripAccents(entry.name).includes(stripAccents(state.query));
}

function createBadge(entry) {
  const badge = document.createElement('span');
  if (entry.state === 'published') {
    badge.className = 'badge badge--live';
    badge.textContent = 'En línia';
  } else {
    badge.className = 'badge badge--pending';
    badge.textContent = 'Pendent';
  }
  return badge;
}

function createPublishedCard(entry) {
  const article = document.createElement('article');
  article.className = 'card';

  const preview = document.createElement('div');
  preview.className = 'card__preview';

  const frame = document.createElement('iframe');
  frame.src = entry.url;
  frame.loading = 'lazy';
  frame.title = `Vista prèvia de la web de ${entry.name}`;
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.setAttribute('scrolling', 'no');
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');

  const veil = document.createElement('div');
  veil.className = 'card__preview-veil';
  const veilText = document.createElement('span');
  veilText.textContent = 'Ampliar vista prèvia';
  veil.append(veilText);

  preview.append(frame, veil, createBadge(entry));

  const openPreview = () => openDialog(entry);
  preview.addEventListener('click', openPreview);

  const body = document.createElement('div');
  body.className = 'card__body';

  const name = document.createElement('h2');
  name.className = 'card__name';
  name.textContent = entry.name;

  const domain = document.createElement('p');
  domain.className = 'card__domain';
  domain.textContent = domainOf(entry.url);

  const actions = document.createElement('div');
  actions.className = 'card__actions';

  const previewButton = document.createElement('button');
  previewButton.type = 'button';
  previewButton.className = 'btn btn--primary';
  previewButton.textContent = '👁 Ampliar';
  previewButton.addEventListener('click', openPreview);

  const openLink = document.createElement('a');
  openLink.className = 'btn btn--ghost';
  openLink.href = entry.url;
  openLink.target = '_blank';
  openLink.rel = 'noopener noreferrer';
  openLink.textContent = 'Obrir web ↗';

  actions.append(previewButton, openLink);
  body.append(name, domain, actions);
  article.append(preview, body);
  return article;
}

function createPendingCard(entry) {
  const article = document.createElement('article');
  article.className = 'card card--pending';

  const preview = document.createElement('div');
  preview.className = 'card__preview';

  const visual = document.createElement('div');
  visual.className = 'card__pending-visual';

  const hazard = document.createElement('span');
  hazard.className = 'card__biohazard';
  hazard.setAttribute('aria-hidden', 'true');
  hazard.textContent = '☣';

  const letters = document.createElement('span');
  letters.className = 'card__pending-initials';
  letters.setAttribute('aria-hidden', 'true');
  letters.textContent = initials(entry.name);

  visual.append(hazard, letters);
  preview.append(visual, createBadge(entry));

  const body = document.createElement('div');
  body.className = 'card__body';

  const name = document.createElement('h2');
  name.className = 'card__name';
  name.textContent = entry.name;

  const note = document.createElement('p');
  note.className = 'card__note';
  note.textContent = 'Encara no ha publicat la web. Potser és allà fora, rosegant codi…';

  const actions = document.createElement('div');
  actions.className = 'card__actions';

  const disabled = document.createElement('button');
  disabled.type = 'button';
  disabled.className = 'btn btn--ghost';
  disabled.disabled = true;
  disabled.textContent = 'Sense enllaç';

  actions.append(disabled);
  body.append(name, note, actions);
  article.append(preview, body);
  return article;
}

function renderCards() {
  const visible = state.entries.filter(matchesFilter);
  els.cards.replaceChildren();

  const fragment = document.createDocumentFragment();
  visible.forEach((entry, index) => {
    const card = entry.state === 'published' ? createPublishedCard(entry) : createPendingCard(entry);
    card.style.animationDelay = `${Math.min(index * 35, 350)}ms`;
    fragment.append(card);
  });
  els.cards.append(fragment);

  if (!visible.length) {
    els.empty.hidden = false;
    if (!state.entries.length) {
      els.emptyText.textContent =
        'Encara no s\'ha publicat cap llistat. Cal actualitzar el fitxer data/submissions.json des del panell d\'administració.';
    } else if (state.query) {
      els.emptyText.textContent = `Cap ànima anomenada «${state.query}» ronda per aquest cementiri.`;
    } else if (state.filter === 'pending') {
      els.emptyText.textContent = 'Tothom ha lliurat la web. El brot és, per una vegada, una bona notícia.';
    } else {
      els.emptyText.textContent = 'No hi ha cap web publicada en aquest moment.';
    }
  } else {
    els.empty.hidden = true;
  }
}

function renderStats() {
  animateNumber(els.statTotal, state.stats.total);
  animateNumber(els.statPublished, state.stats.published);
  animateNumber(els.statPending, state.stats.pending);
  els.updatedAt.textContent = formatDate(state.updatedAt);
}

/* ------------------------------ Diàleg ------------------------------ */

let lastFocused = null;

function openDialog(entry) {
  if (!entry.url) return;
  lastFocused = document.activeElement;
  els.dialogTitle.textContent = entry.name;
  els.dialogOpen.href = entry.url;
  els.dialogFrame.src = entry.url;
  els.dialogFrame.title = `Vista prèvia de la web de ${entry.name}`;
  if (typeof els.dialog.showModal === 'function') {
    els.dialog.showModal();
  } else {
    els.dialog.setAttribute('open', '');
  }
  els.dialogClose.focus();
}

function closeDialog() {
  if (els.dialog.open) {
    els.dialog.close();
  } else {
    els.dialog.removeAttribute('open');
  }
}

els.dialogClose.addEventListener('click', closeDialog);

els.dialog.addEventListener('close', () => {
  els.dialogFrame.removeAttribute('src');
  if (lastFocused && typeof lastFocused.focus === 'function') {
    lastFocused.focus();
  }
});

els.dialog.addEventListener('click', (event) => {
  if (event.target === els.dialog) closeDialog();
});

/* ------------------------------ Càrrega ------------------------------ */

async function loadEntries() {
  els.refresh.disabled = true;
  try {
    const response = await fetch('./data/submissions.json', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();

    const rawEntries = Array.isArray(data.entries) ? data.entries : [];
    state.entries = rawEntries
      .filter((entry) => entry && typeof entry.name === 'string' && entry.name.trim())
      .map((entry, index) => {
        const url = safeUrl(entry.url);
        return {
          id: entry.id || `alumne-${index + 1}`,
          name: entry.name,
          url,
          state: url ? 'published' : 'pending',
        };
      });

    const total = state.entries.length;
    const published = state.entries.filter((entry) => entry.state === 'published').length;
    state.stats = { total, published, pending: total - published };
    state.updatedAt = data.updatedAt || null;

    renderStats();
    renderCards();
  } catch (error) {
    els.empty.hidden = false;
    els.emptyText.textContent =
      'No s\'ha pogut carregar el llistat. Comprova que existeixi el fitxer data/submissions.json.';
    els.cards.replaceChildren();
  } finally {
    els.refresh.disabled = false;
  }
}

/* ------------------------------ Esdeveniments ------------------------------ */

els.search.addEventListener('input', (event) => {
  state.query = event.target.value.trim();
  renderCards();
});

els.refresh.addEventListener('click', loadEntries);

document.querySelectorAll('[data-filter]').forEach((button) => {
  button.addEventListener('click', () => {
    state.filter = button.dataset.filter || 'all';
    document.querySelectorAll('[data-filter]').forEach((other) => {
      other.setAttribute('aria-pressed', String(other === button));
    });
    renderCards();
  });
});

/* ------------------------------ Neu / cendra ------------------------------ */

function startSnow() {
  if (prefersReducedMotion.matches) return;
  const canvas = document.getElementById('snow');
  if (!canvas) return;
  const context = canvas.getContext('2d');
  if (!context) return;

  let width = 0;
  let height = 0;
  let particles = [];
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    context.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = Math.max(24, Math.min(80, Math.floor(width / 20)));
    particles = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: 0.7 + Math.random() * 2.1,
      speed: 0.18 + Math.random() * 0.55,
      drift: (Math.random() - 0.5) * 0.35,
      sway: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.55,
      toxic: Math.random() < 0.22,
    }));
  }

  function frame() {
    context.clearRect(0, 0, width, height);
    for (const particle of particles) {
      particle.y += particle.speed;
      particle.sway += 0.01;
      particle.x += particle.drift + Math.sin(particle.sway) * 0.22;

      if (particle.y > height + 6) {
        particle.y = -6;
        particle.x = Math.random() * width;
      }
      if (particle.x < -10) particle.x = width + 10;
      if (particle.x > width + 10) particle.x = -10;

      context.beginPath();
      context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      context.fillStyle = particle.toxic
        ? `rgba(125, 255, 122, ${particle.alpha * 0.55})`
        : `rgba(232, 233, 216, ${particle.alpha * 0.5})`;
      context.fill();
    }
    requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });
  requestAnimationFrame(frame);
}

/* ------------------------------ Inicialització ------------------------------ */

function duplicateTicker() {
  const track = document.getElementById('ticker-track');
  if (track) track.innerHTML += track.innerHTML;
}

duplicateTicker();
loadEntries();
startSnow();
