// Pinterest Export Pro v1.0 — page Réglages

const $ = (id) => document.getElementById(id);

const DEFAULTS = {
  showHoverButton: true,
  includeDescription: false,
  filenameTemplate: 'pinterest-{index}',
  concurrency: 3,
  delay: 300,
  downloadFormat: 'orig'
};

function load() {
  chrome.storage.sync.get(DEFAULTS, (s) => {
    $('sw-hover').className = 'switch' + (s.showHoverButton ? ' on' : '');
    $('sw-desc').className = 'switch' + (s.includeDescription ? ' on' : '');
    $('tmpl').value = s.filenameTemplate || 'pinterest-{index}';
    $('concurrency').value = s.concurrency || 3;
    $('delay').value = s.delay || 300;
    $('format').value = s.downloadFormat || 'orig';
  });
}

$('sw-hover').addEventListener('click', () => $('sw-hover').classList.toggle('on'));
$('sw-desc').addEventListener('click', () => $('sw-desc').classList.toggle('on'));

$('save').addEventListener('click', () => {
  const data = {
    showHoverButton: $('sw-hover').classList.contains('on'),
    includeDescription: $('sw-desc').classList.contains('on'),
    filenameTemplate: $('tmpl').value || 'pinterest-{index}',
    concurrency: parseInt($('concurrency').value, 10) || 3,
    delay: parseInt($('delay').value, 10) || 300,
    downloadFormat: $('format').value
  };
  chrome.storage.sync.set(data, () => {
    $('status').textContent = '✅ Réglages enregistrés — appliqués tout de suite aux onglets Pinterest ouverts.';
    setTimeout(() => { $('status').textContent = ''; }, 2500);
  });
});

document.addEventListener('DOMContentLoaded', load);
$('ver').textContent = 'v' + chrome.runtime.getManifest().version;
window.__optionsReady = true;
