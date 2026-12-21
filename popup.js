// Pinterest Export Pro v1.0 — popup
const $ = (s) => document.getElementById(s);
const VERSION = chrome.runtime.getManifest().version;
const PIN_HOST = /^https:\/\/([a-z0-9-]+\.)*pinterest\.(com|fr|de|co\.uk|ca|jp|it|es|pt|ch|at|se|dk|ie|nz|com\.au|com\.mx|cl|ph|co\.kr|co)\//i;
let pins = [];
let selected = new Set();
let lastSignature = '';

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

// Onglet ouvert avant l'installation : on injecte les scripts à la demande.
async function ensureInjected(tab) {
  if (!tab || !PIN_HOST.test(tab.url || '')) return false;
  try {
    const r = await chrome.tabs.sendMessage(tab.id, { type: 'PING' });
    if (r && r.pong) return true;
  } catch (e) {}
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['injected.js'], world: 'MAIN' });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    return true;
  } catch (e) { return false; }
}

async function sendToContent(type, extra = {}) {
  const tab = await getActiveTab();
  if (!tab || !PIN_HOST.test(tab.url || '')) return { error: 'not-pinterest' };
  const send = () => new Promise((res) => {
    chrome.tabs.sendMessage(tab.id, { type, ...extra }, (r) => {
      if (chrome.runtime.lastError) { res({ error: chrome.runtime.lastError.message }); return; }
      res(r || {});
    });
  });
  let r = await send();
  if (r && r.error && r.error !== 'not-pinterest' && await ensureInjected(tab)) r = await send();
  return r;
}

function renderPins(list) {
  const grid = $('pin-grid');
  const empty = $('empty');
  if (!list || list.length === 0) {
    grid.replaceChildren(); empty.style.display = 'block'; lastSignature = ''; return;
  }
  empty.style.display = 'none';
  pins = list;
  // Ne reconstruit la grille que si la liste a changé (pas de clignotement toutes les 3 s).
  const shown = list.slice(0, 100);
  const sig = shown.map((p) => p.dedupKey + ':' + p.type).join('|');
  if (sig === lastSignature) return;
  lastSignature = sig;
  grid.replaceChildren();
  for (const p of shown) {
    const isVideo = p.type === 'video';
    const card = document.createElement('div');
    card.className = 'pin-card';
    card.dataset.key = p.dedupKey;
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.dataset.key = p.dedupKey; cb.checked = selected.has(p.dedupKey);
    cb.title = 'Sélectionner';
    const img = document.createElement('img');
    img.loading = 'lazy'; img.alt = p.desc || ''; img.src = p.src || p.original || '';
    img.addEventListener('error', () => { img.style.opacity = 0.2; });
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:4px;align-items:center';
    const dl = document.createElement('button');
    dl.className = 'btn btn-primary'; dl.dataset.dl = p.dedupKey;
    dl.textContent = '⬇️ ' + (isVideo ? 'MP4' : 'HD');
    const kind = document.createElement('span');
    kind.className = 'kind';
    kind.textContent = (isVideo ? '🎬 ' : p.type === 'gif' ? '🎞️ ' : '🖼️ ') + String(p.type || 'image').toUpperCase();
    row.append(dl, kind);
    overlay.append(row);
    card.append(cb, img, overlay);
    grid.appendChild(card);
  }
}

async function refresh(force) {
  const res = await sendToContent(force ? 'SCAN' : 'GET_PINS');
  if (res && !res.error) {
    $('count-img').textContent = res.images || 0;
    $('count-vid').textContent = res.videos || 0;
    $('count-total').textContent = res.total || 0;
    if (res.list) renderPins(res.list);
    if (!$('progress').style.display || $('progress').style.display === 'none') {
      $('status').textContent = `${res.total || 0} pins détectés • Survole un pin sur Pinterest pour le télécharger`;
    }
  } else {
    $('status').textContent = res && res.error === 'not-pinterest'
      ? 'Ouvre une page Pinterest (accueil, pin, board, recherche).'
      : 'Recharge la page Pinterest (F5) puis rouvre cette fenêtre.';
  }
}

function setProgress(p, text) {
  const prog = $('progress'), bar = $('bar');
  if (p == null) { prog.style.display = 'none'; return; }
  prog.style.display = 'block';
  bar.style.width = p + '%';
  if (text) $('status').textContent = text;
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'PROGRESS') { setProgress(msg.percent, msg.text); }
  if (msg.type === 'DONE') { setProgress(100, msg.text); setTimeout(() => setProgress(null), 1500); }
  if (msg.type === 'COUNT_UPDATE') {
    $('count-img').textContent = msg.images;
    $('count-vid').textContent = msg.videos;
    $('count-total').textContent = msg.total || (msg.images + msg.videos);
    if (msg.list) renderPins(msg.list);
  }
});

// Onglets
document.querySelectorAll('.tab').forEach((t) => {
  const open = () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
    t.classList.add('active');
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.getElementById('view-' + t.dataset.tab).classList.add('active');
  };
  t.addEventListener('click', open);
  t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
});

// Actions
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (btn) {
    btn.style.opacity = '.6';
    setProgress(2, 'Préparation…');
    const res = await sendToContent(btn.dataset.action);
    if (res && res.error) $('status').textContent = res.error === 'not-pinterest' ? 'Ouvre d\'abord une page Pinterest.' : 'Erreur : ' + res.error;
    btn.style.opacity = '1';
    return;
  }
  const dl = e.target.closest('[data-dl]');
  if (dl) await sendToContent('DOWNLOAD_SINGLE', { dedupKey: dl.dataset.dl });
});

function updateSelCount() { $('sel-count').textContent = selected.size; }

$('btn-rescan').addEventListener('click', () => { lastSignature = ''; refresh(true); });
$('btn-deep').addEventListener('click', async () => {
  setProgress(5, 'Scan profond en cours… (défilement automatique)');
  await sendToContent('DEEP_SCAN');
});
$('btn-board-all').addEventListener('click', async () => {
  setProgress(5, 'Scan du board puis création du ZIP… (la progression s\'affiche aussi sur la page)');
  await sendToContent('DEEP_SCAN', { then: 'ZIP-ORIG' });
});
$('btn-select-all').addEventListener('click', () => {
  const boxes = [...document.querySelectorAll('#pin-grid input[type=checkbox]')];
  const allChecked = boxes.length && boxes.every((cb) => cb.checked);
  boxes.forEach((cb) => {
    cb.checked = !allChecked;
    if (cb.checked) selected.add(cb.dataset.key); else selected.delete(cb.dataset.key);
  });
  $('btn-select-all').textContent = allChecked ? '✓ Tout sélectionner' : '✕ Tout désélectionner';
  updateSelCount();
});
$('btn-dl-selected').addEventListener('click', async () => {
  if (!selected.size) { $('status').textContent = 'Coche d\'abord un ou plusieurs pins.'; return; }
  const keys = [...selected];
  let ok = 0;
  for (let i = 0; i < keys.length; i++) {
    setProgress(Math.round(i / keys.length * 100), 'Téléchargement ' + (i + 1) + '/' + keys.length + '…');
    const r = await sendToContent('DOWNLOAD_SINGLE', { dedupKey: keys[i], quiet: true });
    if (r && r.ok) ok++;
    await new Promise((r2) => setTimeout(r2, 250));
  }
  setProgress(100, `✅ ${ok}/${keys.length} pins téléchargés`);
  setTimeout(() => setProgress(null), 1600);
});
$('btn-settings').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('link-options').addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); });
$('link-folder').addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.sendMessage({ type: 'OPEN_FOLDER' }); });
$('btn-help').addEventListener('click', () => chrome.tabs.create({ url: 'https://github.com/iamfkmpro2024/pinterest-export-pro#readme' }));

$('pin-grid').addEventListener('change', (e) => {
  if (e.target.type === 'checkbox') {
    const k = e.target.dataset.key;
    if (e.target.checked) selected.add(k); else selected.delete(k);
    updateSelCount();
  }
});

$('ver').textContent = 'v' + VERSION.replace(/\.0$/, '');
$('link-site').textContent = 'Pinterest.com • v' + VERSION;
refresh(true);
setInterval(() => refresh(false), 3000);
