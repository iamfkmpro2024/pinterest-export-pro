// Pinterest Export Pro — hook API (MAIN world, document_start)
// Relaie les réponses JSON de Pinterest au content script : c'est là que se
// trouvent les vraies URL des vidéos (le lecteur n'expose qu'une URL blob:).
(function () {
  if (window.__PEXPORT_HOOK__) return;
  window.__PEXPORT_HOOK__ = true;

  const recent = []; // tampon rejoué quand le content script le demande
  const MAX_RECENT = 60;

  const postData = (data) => {
    if (!data || typeof data !== 'object') return;
    recent.push(data);
    if (recent.length > MAX_RECENT) recent.shift();
    try { window.postMessage({ type: 'PEXPORT_API_DATA', payload: data }, location.origin); } catch (e) {}
  };
  const wanted = (url) => /\/resource\/|\/graphql|BoardFeed|BoardSection|SearchResource|PinResource|RelatedPins|UserPins/i.test(String(url || ''));

  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const p = originalFetch.apply(this, args);
    try {
      const a = args[0];
      const url = typeof a === 'string' ? a : (a && (a.url || a.href)) || '';
      if (wanted(url)) {
        p.then((response) => {
          try { response.clone().json().then(postData).catch(() => {}); } catch (e) {}
        }).catch(() => {});
      }
    } catch (e) {}
    return p;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this._pexport_url = url;
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (wanted(this._pexport_url)) {
      this.addEventListener('load', function () {
        try {
          if (this.responseType === 'json') postData(this.response);
          else if (this.responseType === '' || this.responseType === 'text') postData(JSON.parse(this.responseText));
        } catch (e) {}
      });
    }
    return origSend.apply(this, arguments);
  };

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.type !== 'PEXPORT_DUMP') return;
    for (const data of recent) {
      try { window.postMessage({ type: 'PEXPORT_API_DATA', payload: data }, location.origin); } catch (err) {}
    }
  });
})();
