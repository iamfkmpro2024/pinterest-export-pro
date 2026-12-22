// Pinterest Export Pro v1.0 — service worker
// Téléchargements (dossier « Pinterest »), vérification des adresses, réglages par défaut non destructifs.

const DEFAULTS = {
  showHoverButton: true,
  includeDescription: false,
  concurrency: 3,
  delay: 300,
  filenameTemplate: 'pinterest-{index}'
};

const FOLDER = 'Pinterest';

function sanitizeName(name) {
  return String(name || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || `pinterest-${Date.now()}.jpg`;
}


async function bumpBadge(delta = 1) {
  try {
    const { downloadCount = 0 } = await chrome.storage.session.get('downloadCount');
    const n = downloadCount + delta;
    await chrome.storage.session.set({ downloadCount: n });
    await chrome.action.setBadgeBackgroundColor({ color: '#16a34a' });
    await chrome.action.setBadgeText({ text: n > 99 ? '99+' : String(n) });
  } catch (e) {}
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeText({ text: '' });
  console.log('Pinterest Export Pro v' + chrome.runtime.getManifest().version + ' installé');
  // Ne réécrit jamais les préférences existantes (l'ancienne version les
  // réinitialisait à chaque mise à jour).
  chrome.storage.sync.get(DEFAULTS, (current) => {
    const missing = {};
    for (const key of Object.keys(DEFAULTS)) {
      if (current[key] === undefined) missing[key] = DEFAULTS[key];
    }
    if (Object.keys(missing).length) chrome.storage.sync.set(missing);
  });
});

// chrome.downloads.download répond dès le départ, même si le site refuse ensuite le fichier (403, 404).
// Un refus se voit aussitôt : on regarde l’état du fichier un court instant avant de l’annoncer.
const REFUS = {
  SERVER_FORBIDDEN: 'refusé par le site (403)', SERVER_UNAUTHORIZED: 'refusé par le site (401)', SERVER_BAD_CONTENT: 'introuvable (404)',
  NETWORK_TIMEOUT: 'le site ne répond pas', NETWORK_FAILED: 'connexion interrompue', NETWORK_DISCONNECTED: 'connexion interrompue',
  FILE_NO_SPACE: 'disque plein', FILE_ACCESS_DENIED: 'dossier de téléchargement inaccessible', USER_CANCELED: 'annulé'
};
async function accepted(id, ms = 1200) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const [d] = await chrome.downloads.search({ id });
    if (!d || d.state === 'complete' || d.bytesReceived > 0) return { ok: true, downloadId: id };
    if (d.state === 'interrupted') {
      chrome.downloads.erase({ id }).catch(() => {});
      return { ok: false, error: REFUS[d.error] || 'téléchargement interrompu' };
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  return { ok: true, downloadId: id };
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'download-hovered' && tab && tab.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'DOWNLOAD_HOVERED' }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === 'DOWNLOAD_URL') {
        const { url, filename } = msg;
        if (!url || !/^https?:/i.test(url)) {
          sendResponse({ ok: false, error: 'URL invalide' });
          return;
        }
        const opts = { url, saveAs: false, conflictAction: 'uniquify' };
        if (filename) opts.filename = `${FOLDER}/${sanitizeName(filename)}`;
        try {
          const res = await accepted(await chrome.downloads.download(opts));
          if (res.ok) await bumpBadge(1);
          sendResponse(res);
        } catch (e) {
          // Repli sans dossier/nom imposé.
          sendResponse(await accepted(await chrome.downloads.download({ url, saveAs: false })));
        }
        return;
      }
      if (msg.type === 'PROBE_URL') {
        // Vérifie qu'une adresse existe réellement avant de la télécharger
        // (kind 'video' : variante MP4 déduite ; kind 'image' : « originals » déduit d'une miniature).
        let ok = false;
        try {
          if (/^https:\/\/[a-z0-9.-]*pinimg\.com\//i.test(String(msg.url || ''))) {
            const r = await fetch(msg.url, { headers: { Range: 'bytes=0-1' } });
            const type = r.headers.get('content-type') || '';
            ok = (r.status === 200 || r.status === 206) && (msg.kind === 'image' ? /^image\//i.test(type) : /video|octet-stream/i.test(type));
            try { if (r.body) await r.body.cancel(); } catch (e) {}
          }
        } catch (e) {}
        sendResponse({ ok });
        return;
      }
      if (msg.type === 'OPEN_FOLDER') {
        chrome.downloads.showDefaultFolder();
        sendResponse({ ok: true });
        return;
      }
      if (msg.type === 'GET_SETTINGS') {
        const settings = await chrome.storage.sync.get(DEFAULTS);
        sendResponse({ ok: true, settings });
        return;
      }
    } catch (e) {
      console.error('[PExport BG]', e);
      sendResponse({ ok: false, error: e.message });
    }
  })();
  return true;
});
