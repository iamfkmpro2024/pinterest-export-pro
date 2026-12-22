// Pinterest Export Pro v1.0 — script de contenu : scan des pins, bouton au survol,
// galerie (touche G), téléchargements unitaires, lots et ZIP.
(() => {
  if (window.__PEXPORT_LOADED__) return;
  window.__PEXPORT_LOADED__ = true;
  const VERSION = '1.0.1';
  const LOG = (...a)=>console.log('%c[Pinterest Export Pro]','color:#e60023;font-weight:bold',...a);
  LOG('v'+VERSION+' chargé sur', location.href);
  const sleep = (ms)=>new Promise(r=>setTimeout(r, Math.max(0, +ms||0)));
  function escapeHtml(s){ return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

  let SETTINGS = { showHoverButton:true, includeDescription:false, concurrency:3, delay:300, filenameTemplate:'pinterest-{index}', downloadFormat:'orig' };
  chrome.storage.sync.get(SETTINGS, (s)=>{ SETTINGS = {...SETTINGS, ...s}; if(SETTINGS.showHoverButton) injectStyles(); });

  chrome.storage.onChanged.addListener((changes)=>{
    for(const k in changes){ SETTINGS[k]=changes[k].newValue; }
    if(changes.showHoverButton){
      if(SETTINGS.showHoverButton) injectStyles(); else removeHoverButtons();
    }
  });


  let collected = new Map(); // key -> pinData
  // Messages vers le popup (silencieux s'il est fermé).
  function notify(type, extra){
    try{ const p=chrome.runtime.sendMessage({type, ...(extra||{})}); if(p && p.catch) p.catch(()=>{}); }catch(e){}
  }
  let hoveredPinKey = null;
  let autoScrollActive = false;

  function sanitizeFilename(name){
    return name.replace(/[\\/:*?"<>|]+/g,'-').replace(/\s+/g,' ').trim().slice(0,120);
  }

  function toOriginalUrl(url){
    if(!url) return url;
    try{
      const clean=String(url).split('?')[0].split(' ')[0];
      if(clean.includes('i.pinimg.com')){
        // https://i.pinimg.com/736x/ab/cd/file.jpg -> https://i.pinimg.com/originals/ab/cd/file.jpg
        return clean.replace(/^(https:\/\/i\.pinimg\.com)\/\d+x(?:\d+)?(?:_RS)?\//, '$1/originals/');
      }
      return clean;
    }catch(e){}
    return url;
  }

  // ── VIDÉOS ──
  // Le lecteur Pinterest utilise une URL blob: (HLS). Les vraies adresses sont
  // dans les données de l'app : on les collecte, puis on teste les variantes MP4.
  const pinsById=new Map();
  const knownOriginals=new Set();
  const VIDEO_RE=/^https:\/\/v\d*\.pinimg\.com\/videos\/[^"'\s]+\.(?:mp4|m3u8)(?:\?[^"'\s]*)?$/i;
  function findVideoUrls(root){
    const out=new Set(); const stack=[root]; let guard=0;
    while(stack.length && guard++<20000){
      const o=stack.pop();
      if(typeof o==='string'){ if(o.length<400 && VIDEO_RE.test(o)) out.add(o); continue; }
      if(!o || typeof o!=='object') continue;
      if(Array.isArray(o)){ for(const x of o) stack.push(x); continue; }
      for(const k in o) stack.push(o[k]);
    }
    return [...out];
  }
  // Épingle « idée » ou carrousel : une entrée par page (image ou clip), dans l'ordre. null si une seule page.
  function partsFromApi(obj){
    const st=obj.story_pin_data || obj.storyPinData, car=obj.carousel_data || obj.carouselData;
    const pages=(st && st.pages) || (car && (car.carousel_slots || car.carouselSlots));
    if(!Array.isArray(pages) || pages.length<2) return null;
    const out=[];
    for(const pg of pages){
      if(!pg || typeof pg!=='object') continue;
      const videoSrcs=findVideoUrls(pg);
      if(videoSrcs.length){ out.push({type:'video', videoSrcs}); continue; }
      const img=pageImage(pg);
      if(img) out.push({type:/\.gif(\?|$)/i.test(img.url)?'gif':'image', src:img.small||img.url, original:toOriginalUrl(img.url)});
    }
    return out.length>1 ? out : null;
  }
  // Meilleure image d'une page : { images: { originals | orig | 736x… : { url, width } } }.
  function pageImage(pg){
    const sets=[pg.image && pg.image.images, pg.images, ...(Array.isArray(pg.blocks)?pg.blocks:[]).map(b=>b && b.image && b.image.images)];
    for(const set of sets){
      if(!set || typeof set!=='object') continue;
      const orig=set.originals || set.orig;
      const sizes=Object.values(set).filter(v=>v && v.url && v!==orig).sort((a,b)=>(b.width||0)-(a.width||0));
      const best=orig || sizes[0];
      if(best && /^https:\/\/i\.pinimg\.com\//i.test(best.url||'')) return {url:best.url, small:sizes[0] && sizes[0].url};
    }
    return null;
  }
  // Fichiers d'une épingle : elle-même, ou une « sous-épingle » par page.
  function filesOf(pin){
    if(!pin.parts) return [pin];
    if(!pin.partPins) pin.partPins=pin.parts.map((x,i)=>({
      key:pin.key, id:null, part:i+1, dedupKey:pin.dedupKey+'#'+(i+1), type:x.type, desc:pin.desc, link:pin.link,
      src:x.src||pin.src, original:x.original||'', fromApi:false, videoSrcs:(x.videoSrcs||[]).slice(), element:null
    }));
    return pin.partPins;
  }
  const allFiles=()=>[...collected.values()].flatMap(filesOf);
  function counts(){ const l=allFiles(), videos=l.filter(f=>f.type==='video').length; return {images:l.length-videos, videos, total:l.length}; }
  function rankMp4(u){ const m=u.match(/\/(\d{3,4})p\//)||u.match(/_(\d{3,4})w\./); return m?parseInt(m[1],10):1; }
  // Liste ordonnée d'URL MP4 à essayer à partir des URL brutes (mp4 / m3u8).
  function videoCandidates(urls){
    const out=[];
    const add=(u)=>{ if(u && !out.includes(u)) out.push(u); };
    urls.filter(u=>/\.mp4(\?|$)/i.test(u)).sort((a,b)=>rankMp4(b)-rankMp4(a)).forEach(add);
    for(const h of urls.filter(u=>/\.m3u8(\?|$)/i.test(u))){
      const m=h.match(/^(https:\/\/v\d*\.pinimg\.com\/videos\/[a-z0-9]+\/)[^/]+\/(.+?)(?:_[^/_.]+)?\.m3u8/i);
      if(!m) continue;
      add(m[1]+'720p/'+m[2]+'.mp4');
      add(m[1]+'expMp4/'+m[2]+'_720w.mp4');
      add(m[1]+'1080p/'+m[2]+'.mp4');
      add(m[1]+'480p/'+m[2]+'.mp4');
    }
    return out;
  }
  // Vérifie (via le service worker) qu'une adresse existe : kind = 'video' | 'image'.
  function probe(url, kind){
    return new Promise(r=>{
      try{ chrome.runtime.sendMessage({type:'PROBE_URL', url, kind:kind||'video'}, x=>{ if(chrome.runtime.lastError) r(false); else r(!!(x&&x.ok)); }); }catch(e){ r(false); }
    });
  }
  // Image en pleine taille. Une adresse « originals » déduite d'une miniature peut
  // ne pas exister (fichier d'origine en PNG, par exemple) : on la vérifie, sinon
  // on essaie .png puis la plus grande miniature. Les adresses de l'API sont sûres.
  async function resolveImageUrl(pin){
    if(pin.imgUrl) return pin.imgUrl;
    if(pin.fromApi && pin.original){ pin.imgUrl=pin.original; return pin.imgUrl; }
    const cands=[];
    const add=(u)=>{ if(u && !cands.includes(u)) cands.push(u); };
    add(pin.original);
    if(pin.original && /\/originals\/.+\.jpe?g$/i.test(pin.original)) add(pin.original.replace(/\.jpe?g$/i,'.png'));
    if(pin.original && /\/originals\//.test(pin.original)) add(pin.original.replace('/originals/','/1200x/'));
    add(pin.src);
    for(const u of cands){ if(await probe(u,'image')){ pin.imgUrl=u; return u; } }
    return pin.src||pin.original||'';
  }
  // Adresse annoncée par Pinterest mais refusée : on repart sur les adresses vérifiées une par une.
  function distrust(pin){ if(!pin.fromApi) return false; pin.fromApi=false; pin.imgUrl=null; return true; }
  // Enregistre l'image d'origine, sans conversion ; en cas de refus, la meilleure version réellement disponible.
  async function saveOriginal(pin, index){
    let url=await resolveImageUrl(pin);
    if(!url) return {ok:false, error:'image introuvable'};
    let res=await bgDownload(url, getFilename(pin, index, extFromUrl(url)));
    if(!res.ok && distrust(pin)){
      const other=await resolveImageUrl(pin);
      if(other && other!==url){ url=other; res=await bgDownload(url, getFilename(pin, index, extFromUrl(url))); }
    }
    return res;
  }
  // Image en mémoire (ZIP, conversions), avec le même repli.
  async function imageBlob(pin){
    try{ return await fetchBlob(await resolveImageUrl(pin)); }
    catch(e){ if(!distrust(pin)) throw e; return await fetchBlob(await resolveImageUrl(pin)); }
  }
  async function fetchPinDetail(id){
    const data=encodeURIComponent(JSON.stringify({options:{id:String(id), field_set_key:'detailed'}, context:{}}));
    const res=await fetch('/resource/PinResource/get/?source_url='+encodeURIComponent('/pin/'+id+'/')+'&data='+data+'&_='+Date.now(), {
      credentials:'include',
      headers:{'Accept':'application/json, text/javascript, */*, q=0.01','X-Requested-With':'XMLHttpRequest','X-Pinterest-AppState':'active','X-Pinterest-PWS-Handler':'www/pin/[id].js'}
    });
    if(!res.ok) return null;
    const json=await res.json();
    return (json && json.resource_response && json.resource_response.data) || null;
  }
  // Épingle vue seulement dans la page : on lit sa fiche une fois, pour connaître toutes ses pages.
  async function ensureDetail(pin){
    if(pin.seen || !pin.id) return;
    pin.seen=true;
    try{ const d=await fetchPinDetail(pin.id); if(d) for(const p of extractPinsFromApiResponse(d)) if(p.id===pin.id) mergePin(p); }catch(e){ LOG('PinResource', e); }
  }
  // HLS « simple » (segments .ts) → un seul fichier .ts lisible partout (VLC, etc.).
  async function hlsToBlob(m3u8){
    const abs=(u,base)=>new URL(u,base).href;
    let url=m3u8; let txt=await (await fetch(url)).text();
    if(/#EXT-X-STREAM-INF/.test(txt)){
      if(/#EXT-X-MEDIA:[^\n]*TYPE=AUDIO[^\n]*URI=/.test(txt)) throw new Error('flux audio séparé');
      const lines=txt.split('\n').map(l=>l.trim()); let best=null, bw=-1;
      for(let i=0;i<lines.length;i++){
        if(!lines[i].startsWith('#EXT-X-STREAM-INF')) continue;
        const b=parseInt((lines[i].match(/BANDWIDTH=(\d+)/)||[])[1]||'0',10);
        let j=i+1; while(j<lines.length && (!lines[j] || lines[j].startsWith('#'))) j++;
        if(lines[j] && b>bw){ bw=b; best=lines[j]; }
      }
      if(!best) throw new Error('playlist vide');
      url=abs(best,url); txt=await (await fetch(url)).text();
    }
    if(/#EXT-X-MAP|#EXT-X-KEY/.test(txt)) throw new Error('format HLS non pris en charge');
    const segs=txt.split('\n').map(l=>l.trim()).filter(l=>l && !l.startsWith('#')).map(l=>abs(l,url));
    if(!segs.length || segs.length>800) throw new Error('playlist invalide');
    const parts=[];
    for(const seg of segs){ const r=await fetch(seg); if(!r.ok) throw new Error('segment '+r.status); parts.push(await r.arrayBuffer()); }
    return new Blob(parts,{type:'video/mp2t'});
  }
  // Renvoie {url} (MP4 direct), {blob, ext} (repli HLS) ou null.
  async function resolveVideo(pin){
    if(pin.videoUrl && pin.videoOk) return {url:pin.videoUrl};
    const tried=new Set();
    const tryList=async(urls)=>{
      for(const c of videoCandidates(urls)){
        if(tried.has(c)) continue; tried.add(c);
        if(await probe(c)){ pin.videoUrl=c; pin.videoOk=true; pin.type='video'; return c; }
      }
      return null;
    };
    pin.videoSrcs=pin.videoSrcs||[];
    let hit=await tryList(pin.videoSrcs);
    if(!hit && !pin.part){ // le clip d'une épingle en plusieurs pages a déjà sa propre adresse
      const id=pin.id || ((location.pathname.match(/\/pin\/(\d+)/)||[])[1] && !pin.element?.closest?.('[data-test-pin-id],[data-test-id="pin"]') ? (location.pathname.match(/\/pin\/(\d+)/)||[])[1] : null);
      if(id){
        try{
          const more=findVideoUrls(await fetchPinDetail(id));
          for(const u of more) if(!pin.videoSrcs.includes(u)) pin.videoSrcs.push(u);
          hit=await tryList(pin.videoSrcs);
        }catch(e){ LOG('PinResource', e); }
      }
    }
    if(hit) return {url:hit};
    const hls=pin.videoSrcs.find(u=>/\.m3u8/i.test(u));
    if(hls){
      try{ const blob=await hlsToBlob(hls); if(blob.size>10000) return {blob, ext:'ts'}; }catch(e){ LOG('HLS', e); }
    }
    return null;
  }
  async function saveVideo(pin, index){
    const v=await resolveVideo(pin);
    if(!v) throw new Error('vidéo introuvable');
    if(v.url){
      const res=await bgDownload(v.url, getFilename(pin, index, 'mp4'));
      if(!res || !res.ok) throw new Error(res && res.error ? res.error : 'échec');
    }else{
      triggerBlobDownload(v.blob, getFilename(pin, index, v.ext));
    }
    return v;
  }
  // Vignettes de pins. Pinterest renomme souvent ses « data-test-id » : on s'appuie d'abord sur
  // l'attribut qui porte le numéro du pin, puis sur les anciens noms.
  function pinTiles(){
    const outer=(l,sel)=>l.filter(e=>!(e.parentElement && e.parentElement.closest(sel)));
    const byId=outer([...document.querySelectorAll('[data-test-pin-id]')], '[data-test-pin-id]');
    if(byId.length) return byId;
    for(const sel of ['[data-test-id="pin"]','[data-test-id="pinWrapper"]','div[data-grid-item="true"]','div[role="listitem"]']){
      const l=outer([...document.querySelectorAll(sel)], sel).filter(e=>e.querySelector('a[href*="/pin/"]'));
      if(l.length) return l;
    }
    return [];
  }
  function pinIdOf(el){
    try{
      const own=el.getAttribute('data-test-pin-id')||'';
      if(/^\d+$/.test(own)) return own;
      const inner=el.querySelector('[data-test-pin-id]');
      if(inner && /^\d+$/.test(inner.getAttribute('data-test-pin-id')||'')) return inner.getAttribute('data-test-pin-id');
      const a=(el.matches && el.matches('a[href*="/pin/"]')) ? el : (el.querySelector('a[href*="/pin/"]') || el.closest('a[href*="/pin/"]'));
      const m=a && (a.getAttribute('href')||'').match(/\/pin\/(\d+)/);
      return m ? m[1] : null;
    }catch(e){ return null; }
  }
  // Ajoute ou fusionne un pin (le DOM et l'API décrivent souvent le même).
  function mergePin(p){
    const ex=collected.get(p.dedupKey) || (p.id && pinsById.get(p.id));
    if(!ex){
      collected.set(p.dedupKey, p);
      if(p.id) pinsById.set(p.id, p);
      if(p.original) knownOriginals.add(p.original);
      return {pin:p, added:true};
    }
    if(p.id && !ex.id){ ex.id=p.id; pinsById.set(p.id, ex); }
    if(p.videoSrcs && p.videoSrcs.length){
      ex.videoSrcs=ex.videoSrcs||[];
      for(const u of p.videoSrcs) if(!ex.videoSrcs.includes(u)) ex.videoSrcs.push(u);
    }
    if(p.type==='video') ex.type='video';
    if(p.seen) ex.seen=true;
    if(p.parts && (!ex.parts || p.parts.length>ex.parts.length)){ ex.parts=p.parts; ex.partPins=null; }
    if(p.desc && (!ex.desc || ex.desc==='video')) ex.desc=p.desc;
    // Une adresse venue de l'API n'est jamais remplacée par une adresse déduite du DOM.
    if(p.original && (p.fromApi || (!ex.fromApi && (!ex.original || /\/originals\//.test(p.original))))){
      ex.original=p.original; knownOriginals.add(p.original);
      if(p.fromApi){ ex.fromApi=true; ex.imgUrl=null; }
    }
    if(p.src && !ex.src) ex.src=p.src;
    if(p.element && !ex.element) ex.element=p.element;
    if(p.link && (!ex.link || ex.link===location.href)) ex.link=p.link;
    return {pin:ex, added:false};
  }

  function getHighestResFromSrcSet(srcset){
    if(!srcset) return null;
    try{
      const candidates = srcset.split(',').map(s=>s.trim().split(' ')[0]);
      // last is highest usually
      return candidates[candidates.length-1];
    }catch(e){ return null; }
  }

  function extractPinDataFromElement(pinEl){
    try{
      // Try to find img inside pin
      let imgEl = pinEl.querySelector('img[src*="pinimg"], img[data-src*="pinimg"], img[srcset*="pinimg"]');
      if(!imgEl){
        // maybe pinEl itself is img wrapper
        imgEl = pinEl.querySelector('img');
      }
      if(!imgEl) return null;
      let src = imgEl.currentSrc || imgEl.src || imgEl.getAttribute('data-src') || '';
      const srcset = imgEl.srcset || imgEl.getAttribute('data-srcset') || '';
      if(srcset){
        const high = getHighestResFromSrcSet(srcset);
        if(high) src = high;
      }
      if(!src || !src.includes('pinimg.com')) {
        // try background
        const style = window.getComputedStyle(pinEl);
        // check children for background
        return null;
      }
      if(src.includes('60x60') || src.includes('avatar') || src.includes('profile')) return null;

      const original = toOriginalUrl(src);
      const id = pinIdOf(pinEl);
      const key = id || original.split('/').pop().split('?')[0] || original;

      // description
      let desc = imgEl.alt || '';
      // Try to get pin description from nearby
      const descEl = pinEl.querySelector('[data-test-id="pin-description"], [data-test-id="desc"], span[data-test-id="pinTitle"]');
      if(descEl && descEl.textContent) desc = descEl.textContent.trim();
      if(!desc){
        // try aria-label
        const link = pinEl.querySelector('a[aria-label]');
        if(link) desc = link.getAttribute('aria-label')||'';
      }

      // video
      const videoEl = pinEl.querySelector('video');
      const videoSrcs = [];
      if(videoEl){
        [videoEl.currentSrc, videoEl.src, ...[...videoEl.querySelectorAll('source')].map(x=>x.src)].forEach(u=>{ if(u && VIDEO_RE.test(u) && !videoSrcs.includes(u)) videoSrcs.push(u); });
      }
      const known = id && pinsById.get(id);
      const isVideo = !!videoEl || !!(known && known.type==='video');

      const linkEl = pinEl.closest('a') || pinEl.querySelector('a[href*="/pin/"]');
      const link = linkEl?.href || location.href;

      const type = isVideo ? 'video' : (original.toLowerCase().endsWith('.gif') ? 'gif' : 'image');

      return {
        key,
        id,
        dedupKey: id ? 'pin:'+id : original,
        src,
        original,
        videoUrl: null,
        videoSrcs,
        desc: desc.slice(0,200),
        link,
        type,
        element: pinEl,
        width: imgEl.naturalWidth || 0,
        height: imgEl.naturalHeight || 0
      };
    }catch(e){ return null; }
  }

  function scanDOM(){
    let pins = pinTiles();
    const tiles = new Set(pins);
    const inTile = (el)=>{ for(let n=el; n; n=n.parentElement) if(tiles.has(n)) return true; return false; };
    // Page d'un pin : le grand visuel est rattaché au numéro de l'adresse.
    const pageId = (location.pathname.match(/\/pin\/(\d+)/)||[])[1];
    if(pins.length===0 && !pageId){
      // Repli : toutes les images de Pinterest assez grandes.
      pins = [...document.querySelectorAll('img[src*="pinimg.com"]')].filter(i=>i.offsetWidth>=120).map(img=>img.closest('div')||img.parentElement).filter(Boolean);
    }

    let newCount=0;
    for(const el of pins){
      const data = extractPinDataFromElement(el);
      if(!data) continue;
      const r = mergePin(data);
      if(r.added) newCount++;
      if(!r.pin.element || !r.pin.element.isConnected) r.pin.element = el;
      if(SETTINGS.showHoverButton) injectHoverButton(el, r.pin);
    }

    // Images hors vignettes (grand visuel d'un pin, par exemple)
    let closeup=null, closeupArea=0;
    for(const img of document.querySelectorAll('img[src*="pinimg.com"]')){
      const src = img.currentSrc || img.src;
      if(!src.includes('pinimg.com') || src.includes('60x60') || /\/(75x75|140x140|30x30|280x280)(_RS)?\//.test(src)) continue;
      if(inTile(img)) continue;
      if((img.naturalWidth||img.width||0) < 200) continue;
      if(pageId){
        const r = img.getBoundingClientRect();
        if(r.width>=200 && r.width*r.height>closeupArea){ closeupArea=r.width*r.height; closeup=img; }
        continue;
      }
      const original = toOriginalUrl(src);
      if(!collected.has(original) && !knownOriginals.has(original)){
        knownOriginals.add(original);
        collected.set(original, {
          key: original,
          dedupKey: original,
          src, original,
          videoUrl: null,
          desc: img.alt||document.title||'pinterest',
          link: location.href,
          type: original.includes('.gif')?'gif':'image',
          element: img,
          width: img.naturalWidth,
          height: img.naturalHeight
        });
        newCount++;
      }
    }

    if(pageId){
      const title=(document.title||'pin').replace(/\s*[|-]\s*Pinterest.*$/i,'').slice(0,200);
      const v = [...document.querySelectorAll('video')].find(x=>!inTile(x) && x.getBoundingClientRect().width>=200);
      let r=null;
      if(v){
        const srcs = [v.currentSrc, v.src, ...[...v.querySelectorAll('source')].map(x=>x.src)].filter(u=>u && VIDEO_RE.test(u));
        const poster = v.poster || '';
        r = mergePin({
          key: pageId, id: pageId, dedupKey: 'pin:'+pageId,
          src: poster, original: poster ? toOriginalUrl(poster) : '',
          videoUrl: null, videoSrcs: srcs, desc: title,
          link: location.href, type: 'video', element: v,
          width: v.videoWidth, height: v.videoHeight
        });
      } else if(closeup){
        const src = getHighestResFromSrcSet(closeup.srcset) || closeup.currentSrc || closeup.src;
        r = mergePin({
          key: pageId, id: pageId, dedupKey: 'pin:'+pageId,
          src, original: toOriginalUrl(src), videoUrl: null, videoSrcs: [],
          desc: (closeup.alt||title).slice(0,200), link: location.href,
          type: /\.gif(\?|$)/i.test(src) ? 'gif' : 'image', element: closeup,
          width: closeup.naturalWidth, height: closeup.naturalHeight
        });
      }
      if(r){
        if(r.added) newCount++;
        r.pin.element = v||closeup;
        const host = mediaHost(v||closeup);
        if(host && SETTINGS.showHoverButton) injectHoverButton(host, r.pin, true);
      }
    }

    return {total: collected.size, added: newCount};
  }

  // Plus grand conteneur de même taille que le média : au-dessus des calques de Pinterest,
  // le bouton reste cliquable.
  function mediaHost(el){
    const r=el.getBoundingClientRect(); if(r.width<150||r.height<100) return null;
    let host=null, n=el.parentElement;
    for(let i=0;i<16 && n && n!==document.body;i++,n=n.parentElement){
      const q=n.getBoundingClientRect();
      if(q.width>r.width*1.1||q.height>r.height*1.1) break;
      if(q.width>=r.width*0.95 && q.height>=r.height*0.95) host=n;
    }
    return host;
  }

  function injectStyles(){
    if(document.getElementById('pexport-style')) return;
    const style = document.createElement('style');
    style.id='pexport-style';
    style.textContent=`
      .pexport-host{isolation:isolate}
      .pexport-hover-btn{
        position:absolute; top:64px; right:8px; z-index:500; /* sous le bouton « Enregistrer » de Pinterest */
        background: rgba(15,15,15,0.85); backdrop-filter: blur(8px);
        color:#fff; border:1px solid rgba(255,255,255,0.15);
        border-radius:10px; padding:7px 9px; font-size:12px; font-weight:700;
        cursor:pointer; display:flex; align-items:center; gap:6px;
        opacity:0; pointer-events:none; transform: translateY(-4px);
        transition: opacity .18s ease, transform .18s ease, background-color .18s ease; /* pas « top » : dodge() mesure la position */
        font-family: Inter, -apple-system, sans-serif;
        box-shadow: 0 4px 18px rgba(0,0,0,0.4);
      }
      .pexport-host.pexport-closeup > .pexport-hover-btn{top:12px; right:12px}
      .pexport-host:hover > .pexport-hover-btn, .pexport-hover-btn:focus-visible{
        opacity:1; pointer-events:auto; transform: translateY(0);
      }
      .pexport-hover-btn:hover{
        background:#e60023; border-color:#e60023; transform:scale(1.05);
      }
      .pexport-hover-btn svg{width:16px;height:16px}
    `;
    (document.head||document.documentElement).appendChild(style);
  }

  // Si un bouton de Pinterest occupe déjà ce coin (« Enregistrer », « Taguer des produits »…), le nôtre passe dessous.
  function dodge(btn){
    btn.style.top='';
    for(let i=0;i<3;i++){
      const r=btn.getBoundingClientRect(); if(!r.width) return;
      const hit=[...document.querySelectorAll('button,[role="button"]')].find(b=>{
        if(b===btn||b.contains(btn)) return false;
        const q=b.getBoundingClientRect();
        return q.width>0 && q.width<=200 && q.height<=80 && q.left<r.right && q.right>r.left && q.top<r.bottom+4 && q.bottom>r.top-4;
      });
      if(!hit) return;
      btn.style.top = Math.round(btn.offsetTop + hit.getBoundingClientRect().bottom - r.top + 12)+'px';
    }
  }

  // Pinterest pose parfois un calque sur le média (bandeau « musique », commandes de lecture) : renvoie le plus
  // petit bloc qui contient à la fois le bouton et ce calque, ou null si rien ne le couvre. Jamais beaucoup plus
  // grand que le média (host) : le bouton ne doit pas partir dans la colonne d'à côté.
  function coveredBlock(btn, box, host){
    const r=btn.getBoundingClientRect(), m=host.getBoundingClientRect();
    const top=r.width ? document.elementFromPoint(r.left+r.width/2, r.top+r.height/2) : null;
    if(!top || box.contains(top)) return null;
    let n=box.parentElement; while(n && !n.contains(top)) n=n.parentElement;
    if(!n || n===document.body) return null;
    const q=n.getBoundingClientRect();
    return q.width<=m.width*2.5 && q.height<=m.height*1.3 ? n : null;
  }

  function injectHoverButton(pinEl, pinData, closeup=false){
    try{
      // Un bloc de la grille est placé en absolu par Pinterest : on travaille dans son contenu.
      const host = pinEl.matches('[data-grid-item="true"],[role="listitem"]') ? (pinEl.firstElementChild||pinEl) : pinEl;
      if(host.querySelector(':scope > .pexport-hover-btn') || (closeup && host.closest('.pexport-closeup'))) return;

      // Pinterest réutilise ses blocs en défilant : le pin est relu au moment du clic ou du survol.
      const current = ()=>{
        if(closeup) return pinsById.get((location.pathname.match(/\/pin\/(\d+)/)||[])[1]) || pinData;
        const id=pinIdOf(host);
        if(id && id!==pinData.id){ const fresh=extractPinDataFromElement(host); if(fresh) return mergePin(fresh).pin; }
        return (id && pinsById.get(id)) || pinData;
      };

      const btn = document.createElement('button');
      btn.type='button';
      btn.className='pexport-hover-btn';
      btn.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 3v12m0 0l-4-4m4 4l4-4M3 17v2a2 2 0 002 2h14a2 2 0 002-2v-2"/></svg> <span></span>`;
      // Le bouton dit ce qu'il enregistre (mis à jour au survol : l'API peut révéler une vidéo plus tard).
      const label = (p)=>{
        if(btn.dataset.busy) return;
        const n = p.parts ? p.parts.length : 1;
        btn.lastElementChild.textContent = n>1 ? n+' fichiers' : p.type==='video' ? 'MP4' : p.type==='gif' ? 'GIF' : 'HD';
        btn.title = n>1 ? `Télécharger les ${n} pages de cette épingle` : p.type==='video' ? 'Télécharger la vidéo (MP4)' : p.type==='gif' ? 'Télécharger le GIF animé' : 'Télécharger l\'image en HD';
      };
      label(pinData);
      btn.addEventListener('click', async (e)=>{
        e.preventDefault(); e.stopPropagation();
        if(btn.dataset.busy) return;
        btn.dataset.busy='1'; const p=current();
        await downloadSingle(p, {step:(i,n)=>{ btn.lastElementChild.textContent=i+' / '+n; }});
        delete btn.dataset.busy; label(p);
      });

      const attach = (box)=>{
        if(getComputedStyle(box).position==='static') box.style.position='relative';
        box.classList.add('pexport-host');
        box.classList.toggle('pexport-closeup', closeup);
        box.appendChild(btn);
        const place = ()=>{
          if(btn.parentElement!==box) return;
          const wider = closeup && coveredBlock(btn, box, host);
          if(wider){ box.classList.remove('pexport-host','pexport-closeup'); attach(wider); return; }
          dodge(btn);
        };
        box.addEventListener('mouseenter', ()=>{
          if(btn.parentElement!==box) return;
          const p=current();
          hoveredPinKey = p.dedupKey;
          label(p); place();
          setTimeout(place, 300); // Pinterest ajoute ses propres boutons et calques pendant le survol
        });
        if(closeup) place();
      };
      attach(host);
    }catch(e){}
  }

  function removeHoverButtons(){
    document.querySelectorAll('.pexport-hover-btn').forEach(el=>el.remove());
    const s = document.getElementById('pexport-style'); if(s) s.remove();
  }

  // API data handling
  window.addEventListener('message', (event)=>{
    if(event.source!==window) return;
    if(event.data?.type==='PEXPORT_API_DATA'){
      try{
        const pins = extractPinsFromApiResponse(event.data.payload);
        for(const p of pins) mergePin(p);
      }catch(e){}
    }
  });

  function extractPinsFromApiResponse(json){
    const results=[];
    const stack=[json]; let guard=0;
    while(stack.length && guard++<300000){
      const obj=stack.pop();
      if(!obj || typeof obj!=='object') continue;
      if(Array.isArray(obj)){ for(const item of obj) if(item && typeof item==='object') stack.push(item); continue; }
      const rawId=obj.id || obj.entityId;
      const id=(rawId!=null && /^\d{5,}$/.test(String(rawId))) ? String(rawId) : null;
      if(id && (obj.images || obj.videos || obj.story_pin_data || obj.storyPinData || obj.imageSpec_orig || obj.imageSpec_736x)){
        const imgs=(obj.images && !Array.isArray(obj.images)) ? obj.images : {};
        const origUrl=(imgs.orig && imgs.orig.url) || (obj.imageSpec_orig && obj.imageSpec_orig.url) || (imgs['736x'] && imgs['736x'].url) || (obj.imageSpec_736x && obj.imageSpec_736x.url) || '';
        const videoSrcs=findVideoUrls({v:obj.videos, s:obj.story_pin_data, s2:obj.storyPinData, c:obj.carousel_data});
        if(typeof origUrl==='string' && (origUrl || videoSrcs.length)){
          const original=toOriginalUrl(origUrl);
          const desc=obj.grid_title || obj.gridTitle || obj.title || obj.description || '';
          results.push({
            key: id, id,
            dedupKey: 'pin:'+id,
            src: (imgs['736x'] && imgs['736x'].url) || (imgs['474x'] && imgs['474x'].url) || (obj.imageSpec_736x && obj.imageSpec_736x.url) || original,
            original,
            videoUrl: null,
            videoSrcs,
            desc: String(desc||'').slice(0,200),
            link: 'https://www.pinterest.com/pin/'+id+'/',
            // Seule l'adresse « orig » fournie par l'API est sûre (736x → originals est une déduction).
            fromApi: !!((imgs.orig && imgs.orig.url) || (obj.imageSpec_orig && obj.imageSpec_orig.url)),
            type: videoSrcs.length ? 'video' : (original.toLowerCase().endsWith('.gif') ? 'gif' : 'image'),
            parts: partsFromApi(obj),
            seen: true,
            element: null,
            width: (imgs.orig && imgs.orig.width)||0,
            height: (imgs.orig && imgs.orig.height)||0
          });
          continue;
        }
      }
      for(const k in obj){ const v=obj[k]; if(v && typeof v==='object') stack.push(v); }
    }
    return results;
  }
  // Données embarquées dans la page au premier chargement.
  function scanInlineData(){
    document.querySelectorAll('script[type="application/json"]').forEach(sc=>{
      if(sc.dataset.pexportRead) return;
      sc.dataset.pexportRead='1';
      const t=sc.textContent||'';
      if(t.length<200 || t.indexOf('pinimg')<0) return;
      try{ for(const p of extractPinsFromApiResponse(JSON.parse(t))) mergePin(p); }catch(e){}
    });
  }

  // Download logic
  function getFilename(pinData, index, ext){
    const tpl = SETTINGS.filenameTemplate || 'pinterest-{index}';
    let base = tpl.replace('{index}', String(index).padStart(3,'0')).replace('{id}', String(pinData.key).slice(0,24));
    if(pinData.part && !tpl.includes('{index}')) base += '-'+pinData.part; // une page = un fichier distinct
    let name = base;
    if(SETTINGS.includeDescription && pinData.desc){
      const safe = sanitizeFilename(pinData.desc);
      if(safe) name = safe.slice(0,80) + '_' + base;
    }
    if(!name.toLowerCase().endsWith('.'+ext.toLowerCase())) name += '.'+ext;
    return sanitizeFilename(name);
  }

  async function fetchBlob(url){
    const res = await fetch(url, {mode:'cors', credentials:'omit'});
    if(!res.ok) throw new Error('Fetch '+res.status);
    return await res.blob();
  }

  async function convertImageBlob(blob, format, quality){
    return new Promise((resolve,reject)=>{
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.crossOrigin='anonymous';
      img.onload=()=>{
        const canvas=document.createElement('canvas');
        canvas.width=img.naturalWidth||img.width;
        canvas.height=img.naturalHeight||img.height;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(img,0,0);
        const mime = format==='jpg'?'image/jpeg':format==='png'?'image/png':'image/webp';
        canvas.toBlob(b=>{
          URL.revokeObjectURL(url);
          if(b) resolve(b); else reject(new Error('toBlob failed'));
        }, mime, quality);
      };
      img.onerror=()=>{ URL.revokeObjectURL(url); reject(new Error('img load')); };
      img.src=url;
    });
  }

  function bgDownload(url, filename){
    return new Promise(resolve=>{
      chrome.runtime.sendMessage({type:'DOWNLOAD_URL', url, filename}, r=>{
        if(chrome.runtime.lastError){ resolve({ok:false, error:chrome.runtime.lastError.message}); return; }
        resolve(r || {ok:false, error:'pas de réponse du service worker'});
      });
    });
  }

  function extFromUrl(url){
    const m=String(url||'').split('?')[0].match(/\.(jpe?g|png|gif|webp)$/i);
    return m ? m[1].toLowerCase().replace('jpeg','jpg') : 'jpg';
  }

  // Enregistre un fichier ; renvoie 'ts' si la vidéo n'existe qu'en flux.
  async function saveOne(f, index){
    if(f.type==='video'){ const v=await saveVideo(f, index); return v.url ? 'mp4' : 'ts'; }
    const wanted = String(SETTINGS.downloadFormat || 'orig').toLowerCase();
    if(f.type==='gif' || wanted==='orig'){
      // On garde l'extension réelle du fichier (un PNG n'est pas un JPG).
      const res = await saveOriginal(f, index);
      if(!res.ok) throw new Error(res.error || 'échec');
    } else {
      // Conversion locale vers JPG / PNG / WebP
      const outBlob = await convertImageBlob(await imageBlob(f), wanted, 0.92);
      triggerBlobDownload(outBlob, getFilename(f, index, wanted));
    }
    return 'image';
  }

  async function downloadSingle(pinData, opts){
    const quiet=!!(opts && opts.quiet), step=(opts && opts.step)||(()=>{});
    try{
      notify('PROGRESS', {percent:10, text:'Téléchargement '+ (pinData.desc||'pin')+'...'});
      if(!quiet && pinData.type==='video') showToast('⏳ Recherche de la vidéo HD…');
      await ensureDetail(pinData);
      const files=filesOf(pinData), done=[]; let error=null;
      for(let i=0;i<files.length;i++){
        if(files.length>1){ step(i+1, files.length); if(!quiet) showToast(`⬇ ${i+1} sur ${files.length}…`); }
        try{ done.push(await saveOne(files[i], files[i].part||1)); }catch(e){ error=e; LOG('saveOne', e); }
      }
      if(!done.length) throw error || new Error('échec');
      if(!quiet){
        const ts=done.includes('ts') ? ' (.ts — lisible avec VLC)' : '', ko=files.length-done.length;
        showToast(files.length>1 ? `✅ ${done.length} fichiers téléchargés${ts}${ko?` — ${ko} échec${ko>1?'s':''}`:''}`
          : done[0]==='image' ? '✅ Image téléchargée' : ts ? '✅ Vidéo téléchargée'+ts : '✅ Vidéo MP4 téléchargée');
      }
      notify('DONE', {text:'✅ Téléchargé !'});
      return true;
    }catch(e){
      LOG('downloadSingle error', e);
      if(!quiet) showToast('❌ '+(e && e.message ? e.message : 'échec')+(pinData.type==='video' ? ' — ouvre le pin puis réessaie' : ''), true);
      notify('DONE', {text:'❌ Échec : '+(e && e.message ? e.message : 'erreur')});
      return false;
    }
  }

  function triggerBlobDownload(blob, filename){
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href=url; a.download=filename; document.body.appendChild(a); a.click();
    setTimeout(()=>{ a.remove(); URL.revokeObjectURL(url); }, 1500);
  }

  // Exécute un lot avec le parallélisme et le délai des Réglages ; affiche la
  // progression dans la page (et dans la popup si elle est ouverte).
  let batchRunning=false;
  async function runBatch(items, label, worker){
    const n=Math.max(1, Math.min(10, parseInt(SETTINGS.concurrency,10)||1));
    let next=0, done=0, ok=0;
    await Promise.all(Array.from({length:Math.min(n, items.length)}, async ()=>{
      while(next<items.length){
        const i=next++;
        try{ if(await worker(items[i], i)) ok++; }catch(e){ LOG(label, e); }
        done++;
        const pct=Math.round(done/items.length*100);
        notify('PROGRESS', {percent:pct, text:`${label} ${done}/${items.length}…`});
        showToast(`⬇ ${label} ${done}/${items.length}…`);
        if(SETTINGS.delay) await sleep(SETTINGS.delay);
      }
    }));
    return ok;
  }
  async function guarded(fn){
    if(batchRunning){ showToast('⏳ Un téléchargement par lot est déjà en cours…', true); return; }
    batchRunning=true;
    try{ await fn(); } finally { batchRunning=false; }
  }

  function downloadAllAs(format){
    return guarded(async ()=>{
      const pins = allFiles().filter(p=>p.type!=='video');
      if(!pins.length){ showToast('Aucune image trouvée — scrolle la page ou lance le scan profond', true); notify('DONE', {text:'Aucune image trouvée.'}); return; }
      const label = format==='orig' ? 'Images' : 'Conversion '+format.toUpperCase();
      const ok = await runBatch(pins, label, async (pin, i)=>{
        // Aucune conversion : le service worker enregistre le fichier d'origine.
        if(format==='orig') return (await saveOriginal(pin, i+1)).ok;
        const outBlob = await convertImageBlob(await imageBlob(pin), format, 0.92);
        triggerBlobDownload(outBlob, getFilename(pin, i+1, format));
        return true;
      });
      showToast(`✅ ${ok}/${pins.length} images téléchargées${format==='orig'?'':' en '+format.toUpperCase()}`, ok===0);
      notify('DONE', {text:`${ok}/${pins.length} images exportées${format==='orig'?'':' en '+format.toUpperCase()}`});
    });
  }

  function downloadVideos(){
    return guarded(async ()=>{
      const vids = allFiles().filter(p=>p.type==='video');
      if(!vids.length){ showToast('Aucune vidéo trouvée — scrolle la page', true); notify('DONE', {text:'Aucune vidéo trouvée.'}); return; }
      const ok = await runBatch(vids, 'Vidéos', async (v, i)=>{ await saveVideo(v, i+1); return true; });
      showToast(`✅ ${ok}/${vids.length} vidéos téléchargées`, ok===0);
      notify('DONE', {text:`${ok}/${vids.length} vidéos exportées`});
    });
  }

  // ZIP builder with UTF-8 flag
  const GPBF_UTF8 = 0x0800;
  function buildCrcTable(){ const t=new Uint32Array(256); for(let i=0;i<256;i++){ let c=i; for(let k=0;k<8;k++){ c=(c&1)?0xEDB88320 ^ (c>>>1):c>>>1; } t[i]=c; } return t; }
  function calcCrc(buf, table){ let crc=0 ^ (-1); for(let i=0;i<buf.length;i++){ crc=(crc>>>8) ^ table[(crc ^ buf[i]) & 0xFF]; } return (crc ^ (-1))>>>0; }
  async function buildZip(files){
    const fileDatas=[]; const used=new Set();
    for(const f of files){
      // Noms uniques dans l'archive (un modèle sans {index} donnerait des doublons).
      let name=f.name, k=2; const dot=name.lastIndexOf('.');
      while(used.has(name.toLowerCase())) name=(dot>0?f.name.slice(0,dot):f.name)+` (${k++})`+(dot>0?f.name.slice(dot):'');
      used.add(name.toLowerCase());
      fileDatas.push({name, data:new Uint8Array(await f.blob.arrayBuffer())});
    }
    let offset=0; const localParts=[]; const table=buildCrcTable();
    // Date/heure DOS des entrées (sinon les outils affichent 1980-00-00).
    const now=new Date();
    const dosTime=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
    const dosDate=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
    for(const fd of fileDatas){
      const nameBytes=new TextEncoder().encode(fd.name);
      const crc=calcCrc(fd.data, table);
      const header=new DataView(new ArrayBuffer(30)); // en-tête fixe : le nom est ajouté juste après
      let p=0; header.setUint32(p,0x04034b50,true);p+=4; header.setUint16(p,20,true);p+=2;
      header.setUint16(p,GPBF_UTF8,true);p+=2; header.setUint16(p,0,true);p+=2; header.setUint16(p,dosTime,true);p+=2; header.setUint16(p,dosDate,true);p+=2;
      header.setUint32(p,crc,true);p+=4; header.setUint32(p,fd.data.length,true);p+=4; header.setUint32(p,fd.data.length,true);p+=4; header.setUint16(p,nameBytes.length,true);p+=2; header.setUint16(p,0,true);p+=2;
      const hb=new Uint8Array(header.buffer); const full=new Uint8Array(hb.length+nameBytes.length+fd.data.length); full.set(hb,0); full.set(nameBytes,hb.length); full.set(fd.data,hb.length+nameBytes.length);
      localParts.push({data:full,crc,nameBytes,offset,size:fd.data.length}); offset+=full.length;
    }
    let centralOffset=offset; const centralBufs=[];
    for(const lp of localParts){
      const ch=new DataView(new ArrayBuffer(46)); let p=0; ch.setUint32(p,0x02014b50,true);p+=4; ch.setUint16(p,20,true);p+=2; ch.setUint16(p,20,true);p+=2;
      ch.setUint16(p,GPBF_UTF8,true);p+=2; ch.setUint16(p,0,true);p+=2; ch.setUint16(p,dosTime,true);p+=2; ch.setUint16(p,dosDate,true);p+=2;
      ch.setUint32(p,lp.crc,true);p+=4; ch.setUint32(p,lp.size,true);p+=4; ch.setUint32(p,lp.size,true);p+=4; ch.setUint16(p,lp.nameBytes.length,true);p+=2; ch.setUint16(p,0,true);p+=2; ch.setUint16(p,0,true);p+=2; ch.setUint16(p,0,true);p+=2; ch.setUint16(p,0,true);p+=2; ch.setUint32(p,0,true);p+=4; ch.setUint32(p,lp.offset,true);p+=4;
      const cb=new Uint8Array(ch.buffer); const fullC=new Uint8Array(cb.length+lp.nameBytes.length); fullC.set(cb,0); fullC.set(lp.nameBytes,cb.length); centralBufs.push(fullC); offset+=fullC.length;
    }
    const centralSize=centralBufs.reduce((s,b)=>s+b.length,0);
    const endRec=new DataView(new ArrayBuffer(22)); let p=0; endRec.setUint32(p,0x06054b50,true);p+=4; endRec.setUint16(p,0,true);p+=2; endRec.setUint16(p,0,true);p+=2; endRec.setUint16(p,localParts.length,true);p+=2; endRec.setUint16(p,localParts.length,true);p+=2; endRec.setUint32(p,centralSize,true);p+=4; endRec.setUint32(p,centralOffset,true);p+=4; endRec.setUint16(p,0,true);p+=2;
    const total=localParts.reduce((s,x)=>s+x.data.length,0)+centralSize+22; const out=new Uint8Array(total); let off=0; for(const lp of localParts){ out.set(lp.data,off); off+=lp.data.length; } for(const cb of centralBufs){ out.set(cb,off); off+=cb.length; } out.set(new Uint8Array(endRec.buffer),off);
    return new Blob([out],{type:'application/zip'});
  }

  function zipImages(format){
    return guarded(async ()=>{
      const pins=allFiles().filter(p=>p.type!=='video');
      if(!pins.length){ showToast('Aucune image trouvée', true); notify('DONE', {text:'Aucune image.'}); return; }
      const files=[];
      await runBatch(pins, format==='orig'?'Collecte':'Conversion '+format.toUpperCase(), async (pin, i)=>{
        const origBlob=await imageBlob(pin);
        const outBlob = format==='orig' ? origBlob : await convertImageBlob(origBlob, format, 0.92);
        files.push({i, name:getFilename(pin, i+1, format==='orig' ? extFromUrl(pin.imgUrl||pin.src) : format), blob:outBlob});
        return true;
      });
      if(!files.length){ showToast('Aucune image récupérée pour le ZIP', true); notify('DONE', {text:'Aucune image récupérée.'}); return; }
      files.sort((a,b)=>a.i-b.i);
      notify('PROGRESS', {percent:95, text:'Création du ZIP…'});
      showToast(`📦 Création du ZIP (${files.length} images)…`);
      const zipBlob=await buildZip(files);
      triggerBlobDownload(zipBlob, `pinterest-${format==='orig'?'originaux':format}-${files.length}images.zip`);
      showToast(`✅ ZIP créé : ${files.length} images`);
      notify('DONE', {text:`ZIP ${format.toUpperCase()} créé : ${files.length} images`});
    });
  }

  function zipVideos(){
    return guarded(async ()=>{
      const vids=allFiles().filter(p=>p.type==='video');
      if(!vids.length){ showToast('Aucune vidéo trouvée', true); notify('DONE', {text:'Aucune vidéo.'}); return; }
      const files=[];
      await runBatch(vids, 'Vidéos', async (vid, i)=>{
        const v=await resolveVideo(vid);
        if(!v) return false;
        const b=v.url ? await fetchBlob(v.url) : v.blob;
        files.push({i, name:getFilename(vid,i+1,v.url?'mp4':v.ext), blob:b});
        return true;
      });
      if(!files.length){ showToast('Aucune vidéo récupérable', true); notify('DONE', {text:'Aucune vidéo récupérable.'}); return; }
      files.sort((a,b)=>a.i-b.i);
      const zipBlob=await buildZip(files);
      triggerBlobDownload(zipBlob, `pinterest-videos-${files.length}.zip`);
      showToast(`✅ ZIP créé : ${files.length} vidéos`);
      notify('DONE', {text:`ZIP vidéos : ${files.length}/${vids.length}`});
    });
  }

  async function autoScrollAndCollect(){
    if(autoScrollActive) return;
    autoScrollActive=true;
    let lastHeight=0; let sameCount=0;
    for(let i=0;i<60;i++){
      scanInlineData(); scanDOM();
      window.scrollTo(0, document.documentElement.scrollHeight);
      notify('PROGRESS', {percent: Math.min(90, i*2), text:`Scan profond ${i+1}/60 — ${collected.size} pins collectés…`});
      showToast(`🔍 Scan profond — ${collected.size} pins collectés…`);
      await sleep(1200);
      const h=document.documentElement.scrollHeight;
      if(h===lastHeight) sameCount++; else sameCount=0;
      lastHeight=h;
      if(sameCount>3) break;
    }
    scanDOM();
    window.scrollTo(0,0);
    autoScrollActive=false;
    showToast(`✅ Scan profond terminé : ${collected.size} pins`);
    notify('DONE', {text:`Scan profond terminé : ${collected.size} pins trouvés`});
    notify('COUNT_UPDATE', {...counts(), list:plainList()});
  }

  function plainList(max){
    return [...collected.values()].slice(0, max||600).map(p=>({dedupKey:p.dedupKey, id:p.id||null, src:p.src||p.original||'', original:p.original||'', type:p.type, desc:p.desc||'', link:p.link||''}));
  }
  // Message listener
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse)=>{
    (async()=>{
      try{
        if(msg.type==='SCAN'){
          const r=scanDOM();
          sendResponse({...counts(), list:plainList(), added:r.added});
        }else if(msg.type==='GET_PINS'){
          // Lecture seule : le popup interroge toutes les 3 s, il ne doit pas rescanner la page.
          sendResponse({...counts(), list:plainList()});
        }else if(msg.type==='DEEP_SCAN'){
          // msg.then : action à lancer une fois le scan terminé (ex. « tout le board en ZIP »).
          const then=msg.then;
          sendResponse({ok:true});
          await autoScrollAndCollect();
          if(then==='ZIP-ORIG') await zipImages('orig');
          else if(then==='ZIP-JPG') await zipImages('jpg');
          else if(then==='EXPORT-ORIG') await downloadAllAs('orig');
        }else if(msg.type==='PING'){ sendResponse({pong:true, version:VERSION, total:collected.size}); }
        else if(msg.type==='EXPORT-JPG'){ await downloadAllAs('jpg'); sendResponse({ok:true}); }
        else if(msg.type==='EXPORT-PNG'){ await downloadAllAs('png'); sendResponse({ok:true}); }
        else if(msg.type==='EXPORT-WEBP'){ await downloadAllAs('webp'); sendResponse({ok:true}); }
        else if(msg.type==='EXPORT-ORIG'){ await downloadAllAs('orig'); sendResponse({ok:true}); }
        else if(msg.type==='EXPORT-MP4'){ await downloadVideos(); sendResponse({ok:true}); }
        else if(msg.type==='ZIP-JPG'){ await zipImages('jpg'); sendResponse({ok:true}); }
        else if(msg.type==='ZIP-PNG'){ await zipImages('png'); sendResponse({ok:true}); }
        else if(msg.type==='ZIP-WEBP'){ await zipImages('webp'); sendResponse({ok:true}); }
        else if(msg.type==='ZIP-ORIG'){ await zipImages('orig'); sendResponse({ok:true}); }
        else if(msg.type==='ZIP-MP4'){ await zipVideos(); sendResponse({ok:true}); }
        else if(msg.type==='DOWNLOAD_SINGLE'){ const pin=collected.get(msg.dedupKey); const ok=pin ? await downloadSingle(pin, {quiet:!!msg.quiet}) : false; sendResponse({ok}); }
        else if(msg.type==='DOWNLOAD_HOVERED'){ if(hoveredPinKey && collected.has(hoveredPinKey)) await downloadSingle(collected.get(hoveredPinKey)); else showToast('Survole un pin puis Alt+Shift+X', true); sendResponse({ok:true}); }
        else if(msg.type==='OPEN_GALLERY'){ openGallery(); sendResponse({ok:true}); }
        else if(msg.type==='EXPORT_TXT'){
          const urls=[...new Set(allFiles().map(p=>(p.type==='video' && (p.videoUrl || p.link)) || p.original || p.link).filter(Boolean))].join('\n');
          const blob=new Blob([urls],{type:'text/plain'}); triggerBlobDownload(blob,'pinterest-urls.txt'); sendResponse({ok:true});
        }
      }catch(e){ sendResponse({error:e.message}); }
    })();
    return true;
  });

  // Initial scan + observer (throttlé : Pinterest mute le DOM en continu)
  try{ window.postMessage({type:'PEXPORT_DUMP'}, location.origin); }catch(e){}
  document.addEventListener('DOMContentLoaded', ()=>{ scanInlineData(); scanDOM(); }, {once:true});
  window.addEventListener('load', ()=>{ scanInlineData(); try{ window.postMessage({type:'PEXPORT_DUMP'}, location.origin); }catch(e){} }, {once:true});
  scanInlineData();
  scanDOM();
  let scanTimer=null;
  const scheduleScan=()=>{ if(scanTimer) return; scanTimer=setTimeout(()=>{ scanTimer=null; scanInlineData(); scanDOM(); },500); };
  const observer=new MutationObserver(scheduleScan);
  const startObserver=()=>{
    const target=document.body||document.documentElement;
    if(!target) return false;
    try{ observer.observe(target,{childList:true,subtree:true}); return true; }catch(e){ return false; }
  };
  // Le script tourne à document_start : <body> peut ne pas exister encore.
  if(!startObserver()) document.addEventListener('DOMContentLoaded', startObserver, {once:true});
  setInterval(scanDOM, 5000);

  // Notify popup
  setInterval(()=>{
    try{ notify('COUNT_UPDATE', counts()); }catch(e){}
  },1500);

  // ═══════════════════════════════════════
  // GALERIE VISUELLE (touche G)
  // ═══════════════════════════════════════
  function openGallery(){
    document.querySelectorAll('.pexport-gallery-host').forEach(el=>el.remove());
    const host=document.createElement('div');
    host.className='pexport-gallery-host';
    host.style.cssText='position:fixed;inset:0;z-index:2147483646;pointer-events:none;';
    const shadow=host.attachShadow({mode:'open'});

    const pins=[...collected.values()];
    if(!pins.length){ scanDOM(); }
    const all=[...collected.values()];
    if(!all.length){ showToast('Aucun pin — scrolle d\'abord'); return; }

    let selectedG=new Set();
    // Les descriptions viennent des utilisateurs de Pinterest : toujours échappées.
    const cssUrl=(u)=>escapeHtml(String(u||'').replace(/['"()\\\s]/g, c=>'%'+c.charCodeAt(0).toString(16).toUpperCase().padStart(2,'0')));
    let cardsHtml=all.slice(0,400).map((p,i)=>`
      <div class="card" data-idx="${i}">
        <div class="card-img" style="background-image:url('${cssUrl(p.src||p.original)}')">
          <div class="card-badge">${p.type==='video'?'🎬':p.type==='gif'?'🎞️':'🖼️'}</div>
          <div class="card-check">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
        </div>
        <div class="card-meta">${escapeHtml((p.desc||'pin').slice(0,40))}</div>
      </div>
    `).join('');

    shadow.innerHTML=`
      <style>
        *{box-sizing:border-box;margin:0;padding:0}
        .overlay{position:fixed;inset:0;background:rgba(0,0,0,.92);backdrop-filter:blur(12px);pointer-events:auto;display:flex;flex-direction:column;animation:gal-in .25s;font-family:Inter,-apple-system,sans-serif}
        @keyframes gal-in{from{opacity:0}to{opacity:1}}
        .topbar{display:flex;align-items:center;justify-content:space-between;padding:14px 20px;background:rgba(255,255,255,.06);border-bottom:1px solid rgba(255,255,255,.08);flex-shrink:0}
        .brand{display:flex;align-items:center;gap:8px;font-weight:700;font-size:14px;color:#fff}
        .count{font-size:12px;color:#a1a1aa}
        .btn-glass{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:10px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.15);color:#fff;font-size:12.5px;font-weight:600;cursor:pointer;transition:.15s;white-space:nowrap}
        .btn-glass:hover{background:rgba(255,255,255,.18)}
        .btn-glass.primary{background:#e60023;border-color:#e60023}
        .btn-glass.primary:hover{background:#cc001f}
        .btn-glass.danger{background:transparent;color:#a1a1aa}
        .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));grid-auto-rows:max-content;align-content:start;gap:10px;padding:16px;overflow-y:auto;flex:1}
        .card{border-radius:14px;overflow:hidden;cursor:pointer;transition:.15s;position:relative;background:rgba(255,255,255,.05);border:2px solid transparent}
        .card:hover{border-color:rgba(255,255,255,.2)}
        .card.sel{border-color:#e60023;box-shadow:0 0 0 3px rgba(230,0,35,.3)}
        .card-img{width:100%;aspect-ratio:3/4;background-size:cover;background-position:center;position:relative;background-color:rgba(255,255,255,.04)}
        .card-badge{position:absolute;top:6px;left:6px;font-size:14px;background:rgba(0,0,0,.5);border-radius:6px;padding:2px 6px}
        .card-check{position:absolute;top:8px;right:8px;width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,.5);display:grid;place-items:center;background:rgba(0,0,0,.4)}
        .card-check.checked{background:#e60023;border-color:#e60023}
        .card-check svg{display:none}
        .card-check.checked svg{display:block}
        .card-meta{padding:8px 10px;font-size:11px;color:#a1a1aa;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .footer{display:flex;align-items:center;justify-content:space-between;padding:12px 20px;background:rgba(255,255,255,.04);border-top:1px solid rgba(255,255,255,.06);flex-shrink:0}
        .shortcut{font-size:10px;color:#52525b}
        .shortcut kbd{background:rgba(255,255,255,.08);padding:2px 6px;border-radius:4px;color:#a1a1aa;border:1px solid rgba(255,255,255,.1);font-size:10px}
        @media(max-width:600px){.grid{grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}}
      </style>
      <div class="overlay">
        <div class="topbar">
          <div class="brand">📌 Pinterest Gallery <span class="count">• ${all.length} pins</span></div>
          <div style="display:flex;gap:8px">
            <button class="btn-glass" id="selAll">☐ Tout</button>
            <button class="btn-glass primary" id="dlSel" disabled>⬇ Télécharger <span id="dlCount">0</span></button>
            <button class="btn-glass danger" id="closeGal">✕</button>
          </div>
        </div>
        <div class="grid" id="grid">${cardsHtml}</div>
        <div class="footer">
          <div class="shortcut"><kbd>G</kbd> ou <kbd>Échap</kbd> fermer • <kbd>Espace</kbd> tout sélectionner • <kbd>Alt+Shift+X</kbd> pin survolé</div>
          <div style="font-size:10px;color:#52525b">v${VERSION}</div>
        </div>
      </div>
    `;
    document.body.appendChild(host);

    let allSel=false;
    function updateUI(){
      let n=selectedG.size;
      shadow.getElementById('dlCount').textContent=n;
      shadow.getElementById('dlSel').disabled=n===0;
      shadow.getElementById('selAll').textContent=allSel?'☑ Tout':'☐ Tout';
      shadow.querySelectorAll('.card').forEach(c=>{
        let i=parseInt(c.dataset.idx);
        c.classList.toggle('sel',selectedG.has(i));
        c.querySelector('.card-check').classList.toggle('checked',selectedG.has(i));
      });
    }

    shadow.getElementById('grid').addEventListener('click',e=>{
      let card=e.target.closest('.card');
      if(!card) return;
      let i=parseInt(card.dataset.idx);
      if(selectedG.has(i)) selectedG.delete(i); else selectedG.add(i);
      updateUI();
    });

    shadow.getElementById('selAll').onclick=()=>{
      if(allSel){ selectedG.clear(); allSel=false; }
      else{ all.forEach((_,i)=>selectedG.add(i)); allSel=true; }
      updateUI();
    };

    // Une seule façon de fermer : retire aussi l'écouteur clavier (sinon Espace
    // resterait bloqué sur la page après la fermeture).
    function gk(e){
      if(e.key==='Escape'){ e.preventDefault(); closeGallery(); }
      else if(e.key===' '){ e.preventDefault(); shadow.getElementById('selAll').click(); }
    }
    function closeGallery(){ host.remove(); document.removeEventListener('keydown', gk, true); }
    host.__close=closeGallery;
    document.addEventListener('keydown', gk, true);

    shadow.getElementById('dlSel').onclick=()=>{
      if(!selectedG.size) return;
      const chosen=[...selectedG].flatMap(i=>filesOf(all[i]));
      closeGallery();
      guarded(async ()=>{
        const ok=await runBatch(chosen, 'Galerie', async (p, i)=>{
          if(p.type==='video'){ await saveVideo(p, i+1); return true; }
          return (await saveOriginal(p, i+1)).ok;
        });
        showToast(`✅ ${ok}/${chosen.length} fichiers téléchargés`, ok===0);
        notify('DONE', {text:`✅ ${ok} fichiers depuis la galerie`});
      });
    };

    shadow.getElementById('closeGal').onclick=closeGallery;
  }
  function toggleGallery(){
    const open=document.querySelector('.pexport-gallery-host');
    if(open){ if(open.__close) open.__close(); else open.remove(); }
    else openGallery();
  }

  // Toast dans la page
  function showToast(msg, isError){
    try{
      let t=document.getElementById('pexport-toast');
      if(!t){
        t=document.createElement('div'); t.id='pexport-toast';
        t.style.cssText='position:fixed;left:50%;bottom:28px;transform:translateX(-50%) translateY(12px);z-index:2147483647;padding:12px 18px;border-radius:14px;font:600 13px/1.3 -apple-system,Segoe UI,Roboto,sans-serif;color:#fff;box-shadow:0 12px 40px rgba(0,0,0,.35);opacity:0;transition:opacity .2s,transform .2s;pointer-events:none;max-width:80vw;border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(10px)';
        (document.body||document.documentElement).appendChild(t);
      }
      t.textContent=msg;
      t.style.background=isError?'rgba(185,28,28,.96)':'rgba(17,17,17,.94)';
      t.style.opacity='1'; t.style.transform='translateX(-50%) translateY(0)';
      clearTimeout(t._timer);
      t._timer=setTimeout(()=>{ t.style.opacity='0'; t.style.transform='translateX(-50%) translateY(12px)'; }, 3600);
    }catch(e){}
  }

  // Raccourcis dans la page : G = galerie, Shift+D = toutes les images
  // (dans le format choisi dans les Réglages ; Alt+D est un raccourci global).
  document.addEventListener('keydown', (e)=>{
    const t=e.target;
    if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable)) return;
    if(e.ctrlKey||e.altKey||e.metaKey||!e.key) return;
    const k=e.key.toLowerCase();
    if(k==='g' && !e.shiftKey){ e.preventDefault(); toggleGallery(); }
    else if(k==='d' && e.shiftKey){
      e.preventDefault();
      scanDOM();
      downloadAllAs(String(SETTINGS.downloadFormat||'orig').toLowerCase());
    }
  });

  LOG('prêt : bouton au survol, galerie (G), scan profond');
})();
