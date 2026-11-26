'use strict';

/* ================= Référentiels ================= */
const CATS = {
  pc: { label: 'PC / Poste', defects: [
    'Ne démarre pas', 'Licence logiciel expirée ou absente', 'Logiciel manquant ou pas à jour',
    'Session ou mot de passe inaccessible', 'Écran défectueux', 'Clavier ou souris défectueux / manquant',
    'Chargeur manquant', 'Batterie HS', 'Port USB ou Ethernet HS', 'Pas de réseau / Wi-Fi',
    'Lenteur anormale', 'Mise à jour Windows bloquante', 'Dommage physique'] },
  automate: { label: 'Automate', defects: [
    'Ne s\'allume pas / alimentation HS', 'CPU en défaut (LED erreur)', 'Module d\'entrées / sorties HS',
    'Communication impossible (Ethernet / Profinet)', 'Carte mémoire absente ou HS', 'Programme absent ou corrompu',
    'Firmware incompatible', 'Pile de sauvegarde à remplacer', 'Bornier ou connecteur endommagé',
    'Câble de programmation manquant'] },
  maquette: { label: 'Maquette', defects: [
    'Capteur HS', 'Actionneur ou moteur HS', 'Câblage débranché ou endommagé', 'Fuite pneumatique',
    'Arrêt d\'urgence défectueux', 'Voyant ou bouton HS', 'Alimentation HS',
    'Pièce mécanique cassée ou manquante', 'Fusible ou disjoncteur déclenché', 'Élément manquant'] },
  ihm: { label: 'IHM / Écran', defects: [
    'Écran tactile ne répond pas', 'Écran cassé ou rayé', 'Pas de communication avec l\'automate',
    'Projet absent', 'Alimentation HS'] },
  reseau: { label: 'Réseau', defects: [
    'Ne s\'allume pas', 'Port HS', 'Alimentation manquante', 'Configuration perdue'] },
  cable: { label: 'Câble / Connectique', defects: [
    'Câble manquant', 'Connecteur endommagé', 'Câble coupé ou dénudé', 'Mauvais type de câble', 'Adaptateur manquant'] },
  autre: { label: 'Autre', defects: ['Élément manquant', 'Endommagé', 'Ne fonctionne pas', 'Incomplet'] }
};
const STATES = {
  ok: { label: 'Conforme', cls: 'ok' },
  defaut: { label: 'Défaut', cls: 'warn' },
  hs: { label: 'Hors service', cls: 'bad' },
  manquant: { label: 'Manquant', cls: 'bad' }
};
const PHASES = {
  debut: { label: 'Début de formation', short: 'Début' },
  fin: { label: 'Fin de formation', short: 'Fin' }
};
const PHOTO_MAX = 1100; // plus grand côté des photos, en pixels
const DEFAULT_SETTINGS = { org: '', trainer: '', manager: '', managerEmail: '', photoDebut: true, photoFin: true, seq: 1, catalogueStamp: '' };

const ICON = {
  scan: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16"/></svg>',
  cam: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  pdf: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h6"/></svg>'
};

/* ================= Utilitaires ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const norm = s => String(s || '').trim().toLowerCase();
const pad2 = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const fmtDay = s => s ? s.split('-').reverse().join('/') : '';
const fmtDT = t => t ? new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const fmtDTs = t => t ? new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
const fmtTime = t => t ? new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
const fmtGeo = g => g ? `${g.lat.toFixed(5)}, ${g.lon.toFixed(5)} (±${g.acc} m)` : 'Position GPS indisponible';
const placeOf = s => [s.place, s.room].filter(Boolean).join(' - ');
const periodOf = s => !s.dateStart ? '' : (s.dateEnd && s.dateEnd !== s.dateStart ? `du ${fmtDay(s.dateStart)} au ${fmtDay(s.dateEnd)}` : `le ${fmtDay(s.dateStart)}`);

let toastTimer = null;
function toast(msg, ms = 3200) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
function hideToast() { clearTimeout(toastTimer); $('#toast').hidden = true; }

/* ================= Stockage (IndexedDB) ================= */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('etat-materiel', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('photos'); };
      r.onsuccess = () => { DB.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      if (!DB.db) return rej(new Error('Stockage indisponible'));
      const t = DB.db.transaction(store, mode); const rq = fn(t.objectStore(store));
      t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
  get: (s, k) => DB.tx(s, 'readonly', o => o.get(k)),
  put: (s, k, v) => DB.tx(s, 'readwrite', o => o.put(v, k)),
  del: (s, k) => DB.tx(s, 'readwrite', o => o.delete(k)),
  all: s => DB.tx(s, 'readonly', o => o.getAll()),
  clear: s => DB.tx(s, 'readwrite', o => o.clear())
};

let S = { items: [], sessions: [], settings: {} };
let R = { name: 'home' };
let lastRouteKey = '';
function save() {
  return DB.put('kv', 'state', S).catch(() => toast('Enregistrement impossible : le stockage du téléphone est plein ou bloqué.'));
}

/* ================= Modèle ================= */
const newPhase = () => ({ status: 'todo', startedAt: null, doneAt: null, geo: null, signature: null, signer: '', checks: {} });
/* Un matériel se retrouve par le code de son étiquette, ou à défaut par son numéro de série / de maquette. */
const findByCode = code => { const c = norm(code); return c ? (S.items.find(i => norm(i.code) === c) || S.items.find(i => norm(i.serial) === c)) : null; };
const makeLine = (it, qty) => ({ itemId: it.id, qty, name: it.name, cat: it.cat, serial: it.serial, code: it.code });
function nextCode() {
  let c;
  do { c = 'MAT-' + String(S.settings.seq++).padStart(4, '0'); } while (findByCode(c));
  return c;
}
function lineInfo(l) {
  const it = S.items.find(i => i.id === l.itemId);
  return it ? { name: it.name, cat: it.cat, serial: it.serial, code: it.code, location: it.location || '', photo: it.photo || '' }
            : { name: l.name, cat: l.cat, serial: l.serial, code: l.code, location: '', photo: '' };
}
/* Photo de référence d'un matériel : une image du dossier photos/ fournie par le catalogue. */
const safePhoto = p => /^photos\/[\w.-]+\.(jpe?g|png|webp)$/i.test(String(p || '')) ? String(p) : '';
const refPhoto = (p, cls = 'ref-photo') => safePhoto(p) ? `<img class="${cls}" src="${esc(p)}" alt="Photo de référence" onerror="this.hidden=true">` : '';
function expectedQty(s, ph, l) {
  if (ph === 'debut') return l.qty;
  const d = s.phases.debut.checks[l.itemId];
  return d && d.qty != null ? d.qty : l.qty;
}
function getCheck(s, ph, itemId, create) {
  const p = s.phases[ph];
  if (!p.checks[itemId] && create) {
    const l = s.lines.find(x => x.itemId === itemId);
    p.checks[itemId] = { qty: ph === 'debut' && l ? l.qty : null, state: null, defects: [], note: '', photos: [], scannedAt: null, at: null };
  }
  return p.checks[itemId];
}
function checkStatus(s, ph, l) {
  const c = s.phases[ph].checks[l.itemId];
  if (!c || (!c.state && !c.photos.length && !c.at)) return { kind: 'todo', issues: [], c };
  const issues = [];
  if (c.qty == null) issues.push('quantité');
  if (!c.state) issues.push('état');
  if ((c.state === 'defaut' || c.state === 'hs') && !c.defects.length && !c.note.trim()) issues.push('défaut à préciser');
  const needPhoto = ph === 'debut' ? S.settings.photoDebut : S.settings.photoFin;
  if (needPhoto && c.state !== 'manquant' && !c.photos.length) issues.push('photo');
  return { kind: issues.length ? 'incomplete' : 'done', issues, c };
}
function phaseProgress(s, ph) {
  return { done: s.lines.filter(l => checkStatus(s, ph, l).kind === 'done').length, total: s.lines.length };
}
function sessStatus(s) {
  if (s.phases.fin.status === 'done') return { label: 'Clôturée', cls: 'ok' };
  if (s.phases.debut.status === 'done') return { label: 'En cours', cls: 'info' };
  if (s.phases.debut.status === 'open') return { label: 'Début en cours', cls: 'warn' };
  return { label: 'À démarrer', cls: 'todo' };
}
function sessionPhotoIds(s) {
  const ids = [];
  for (const ph of ['debut', 'fin']) for (const c of Object.values(s.phases[ph].checks)) ids.push(...c.photos);
  return ids;
}

/* ================= Géolocalisation ================= */
const Geo = {
  last: null, err: null, watchId: null,
  start() {
    if (this.watchId != null) return;
    if (!navigator.geolocation) { this.err = 'indisponible sur cet appareil'; updateGeo(); return; }
    this.watchId = navigator.geolocation.watchPosition(p => {
      this.last = { lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.round(p.coords.accuracy), at: Date.now() };
      this.err = null; updateGeo();
    }, e => {
      this.err = e.code === 1 ? 'refusée (autorisez la localisation pour ce site)' : 'introuvable pour le moment';
      updateGeo();
    }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 25000 });
  },
  stop() {
    if (this.watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
  },
  snapshot() { return this.last ? { lat: this.last.lat, lon: this.last.lon, acc: this.last.acc } : null; }
};
function updateGeo() {
  $$('[data-geo]').forEach(el => {
    let cls = '', txt = 'Recherche de la position…';
    if (Geo.last) { cls = 'ok'; txt = 'Position : ' + fmtGeo(Geo.last); }
    else if (Geo.err) { cls = 'bad'; txt = `Position ${Geo.err}. Les photos seront marquées « GPS indisponible ».`; }
    el.className = 'geo ' + cls;
    el.innerHTML = '<i></i><span>' + esc(txt) + '</span>';
  });
}

/* ================= Volets ================= */
const sheets = [];
function openSheet(html, opts = {}) {
  const el = document.createElement('div');
  el.className = 'sheet-wrap' + (opts.full ? ' full' : '');
  el.innerHTML = `<div class="sheet-back" data-act="sheet-close"></div><div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  el._opts = opts;
  $('#sheet-root').appendChild(el);
  sheets.push(el);
  document.body.classList.add('has-sheet');
  return el;
}
function closeSheet(el, silent) {
  el = el || sheets[sheets.length - 1];
  const i = sheets.indexOf(el);
  if (i < 0) return;
  sheets.splice(i, 1);
  el.remove();
  if (!sheets.length) document.body.classList.remove('has-sheet');
  if (!silent && el._opts.onClose) el._opts.onClose();
}
function confirmBox(msg, okLabel = 'Confirmer', danger = false) {
  return new Promise(res => {
    let answered = false;
    const sh = openSheet(`<div class="pad stack"><p>${esc(msg)}</p><div class="sheet-foot"><button class="btn ghost" data-c="no">Annuler</button><button class="btn ${danger ? 'danger' : 'primary'}" data-c="yes">${esc(okLabel)}</button></div></div>`,
      { onClose: () => { if (!answered) res(false); } });
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      answered = true; closeSheet(sh, true); res(b.dataset.c === 'yes');
    });
  });
}

/* ================= Caméra, scanner, signature ================= */
function getStream() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('caméra indisponible'));
  return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
}
function stamp(ctx, w, h, lines) {
  const fs = Math.max(13, Math.round(Math.min(w, h) / 30));
  const pad = Math.round(fs * 0.6), lh = Math.round(fs * 1.32);
  const bh = pad * 2 + lh * lines.length;
  ctx.fillStyle = 'rgba(8,20,28,.64)';
  ctx.fillRect(0, h - bh, w, bh);
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'top';
  lines.forEach((l, i) => {
    ctx.font = (i === 0 ? '700 ' : '400 ') + fs + 'px system-ui, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(l, pad, h - bh + pad + i * lh, w - 2 * pad);
  });
}
/* Ouvre la caméra et renvoie une photo déjà marquée (date, heure, GPS, lieu). */
function openCamera(makeLines) {
  return new Promise(resolve => {
    let stream = null, ended = false;
    const sh = openSheet(`<div class="cam">
      <div class="cam-view"><video playsinline autoplay muted></video></div>
      <p class="cam-msg">Ouverture de la caméra…</p>
      <div class="cam-bar">
        <button class="btn" data-c="cancel">Annuler</button>
        <button class="shutter" data-c="shoot" aria-label="Prendre la photo"></button>
        <label class="btn">Fichier<input type="file" accept="image/*" hidden></label>
      </div></div>`, { full: true, onClose: () => finish(null) });
    const video = $('video', sh), msg = $('.cam-msg', sh);
    function finish(r) {
      if (ended) return; ended = true;
      if (stream) stream.getTracks().forEach(t => t.stop());
      closeSheet(sh, true); resolve(r);
    }
    function shot(src, w, h, kind) {
      const at = Date.now(), geo = Geo.snapshot();
      const k = Math.min(1, PHOTO_MAX / Math.max(w, h));
      const cv = document.createElement('canvas');
      cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      const ctx = cv.getContext('2d');
      ctx.drawImage(src, 0, 0, cv.width, cv.height);
      stamp(ctx, cv.width, cv.height, makeLines(at, geo, kind));
      finish({ data: cv.toDataURL('image/jpeg', 0.7), at, geo, src: kind });
    }
    getStream().then(st => {
      if (ended) { st.getTracks().forEach(t => t.stop()); return; }
      stream = st; video.srcObject = st;
      msg.textContent = 'Cadrez le matériel puis appuyez sur le déclencheur.';
    }).catch(() => {
      msg.textContent = 'Caméra inaccessible. Touchez « Fichier » pour prendre ou choisir une photo.';
      $('[data-c="shoot"]', sh).disabled = true;
    });
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      if (b.dataset.c === 'cancel') finish(null);
      else if (video.videoWidth) shot(video, video.videoWidth, video.videoHeight, 'camera');
    });
    $('input[type=file]', sh).addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      const img = new Image(), u = URL.createObjectURL(f);
      img.onload = () => { shot(img, img.naturalWidth, img.naturalHeight, 'import'); URL.revokeObjectURL(u); };
      img.onerror = () => { msg.textContent = 'Image illisible, essayez-en une autre.'; };
      img.src = u;
    });
  });
}
/* Ouvre le scanner et renvoie le texte du QR code ou code-barres (ou la saisie manuelle). */
function openScanner(title) {
  return new Promise(resolve => {
    let stream = null, ended = false, timer = null, detector = null;
    const sh = openSheet(`<div class="cam">
      <div class="cam-view"><video playsinline autoplay muted></video><div class="cam-frame"></div></div>
      <p class="cam-msg">${esc(title || 'Placez le code dans le cadre.')}</p>
      <form class="scan-manual"><input id="scan-code" placeholder="Ou saisir le code / n° de série" autocomplete="off" autocapitalize="characters"><button class="btn" type="submit">OK</button></form>
      <div class="cam-bar"><button class="btn" data-c="cancel">Annuler</button></div></div>`, { full: true, onClose: () => finish(null) });
    const video = $('video', sh), msg = $('.cam-msg', sh);
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
    function finish(r) {
      if (ended) return; ended = true;
      clearTimeout(timer);
      if (stream) stream.getTracks().forEach(t => t.stop());
      if (r && navigator.vibrate) navigator.vibrate(60);
      closeSheet(sh, true); resolve(r);
    }
    async function tick() {
      if (ended) return;
      try {
        if (video.readyState >= 2 && video.videoWidth) {
          if (detector) {
            const found = await detector.detect(video);
            if (found.length && found[0].rawValue) return finish(found[0].rawValue.trim());
          } else if (window.jsQR) {
            const k = Math.min(1, 720 / video.videoWidth);
            cv.width = Math.round(video.videoWidth * k); cv.height = Math.round(video.videoHeight * k);
            ctx.drawImage(video, 0, 0, cv.width, cv.height);
            const d = ctx.getImageData(0, 0, cv.width, cv.height);
            const r = window.jsQR(d.data, d.width, d.height, { inversionAttempts: 'dontInvert' });
            if (r && r.data) return finish(r.data.trim());
          }
        }
      } catch (e) { /* image pas encore prête */ }
      timer = setTimeout(tick, 160);
    }
    (async () => {
      try {
        if ('BarcodeDetector' in window) {
          const fmts = await window.BarcodeDetector.getSupportedFormats();
          if (fmts.length) detector = new window.BarcodeDetector({ formats: fmts });
        }
      } catch (e) { detector = null; }
      try {
        const st = await getStream();
        if (ended) { st.getTracks().forEach(t => t.stop()); return; }
        stream = st; video.srcObject = st;
        if (!detector && !window.jsQR) msg.textContent = 'Lecture automatique indisponible : saisissez le code à la main.';
        else tick();
      } catch (e) {
        msg.textContent = 'Caméra inaccessible : saisissez le code à la main.';
      }
    })();
    sh.addEventListener('click', e => { if (e.target.closest('[data-c="cancel"]')) finish(null); });
    $('form', sh).addEventListener('submit', e => {
      e.preventDefault();
      const v = $('#scan-code', sh).value.trim();
      if (v) finish(v);
    });
  });
}
function openSignature(title, introHTML, defName) {
  return new Promise(res => {
    let answered = false, drawn = false, down = false;
    const sh = openSheet(`<div class="pad stack"><h2>${esc(title)}</h2>${introHTML || ''}
      <label class="field"><span>Nom du signataire</span><input id="sig-name" value="${esc(defName || '')}" autocomplete="name"></label>
      <div class="stack tight"><span class="label">Signature</span><canvas class="sig" id="sig-pad"></canvas></div>
      <div class="sheet-foot"><button class="btn ghost" data-s="clear">Effacer</button><button class="btn primary" data-s="ok">Signer et valider</button></div></div>`,
      { onClose: () => { if (!answered) res(null); } });
    const cv = $('#sig-pad', sh), ctx = cv.getContext('2d');
    const reset = () => {
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, r.width, r.height);
      ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#101c28';
      drawn = false;
    };
    reset();
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', e => { down = true; try { cv.setPointerCapture(e.pointerId); } catch (x) {} const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); e.preventDefault(); });
    cv.addEventListener('pointermove', e => { if (!down) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); drawn = true; });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => cv.addEventListener(t, () => { down = false; }));
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-s]'); if (!b) return;
      if (b.dataset.s === 'clear') return reset();
      const name = $('#sig-name', sh).value.trim();
      if (!name) return toast('Indiquez le nom du signataire.');
      if (!drawn) return toast('Signez dans le cadre avec le doigt.');
      answered = true;
      const data = cv.toDataURL('image/jpeg', 0.85);
      closeSheet(sh, true); res({ name, data });
    });
  });
}

/* ================= Photos ================= */
const photoCache = new Map();
async function photoData(id) {
  if (photoCache.has(id)) return photoCache.get(id);
  const p = await DB.get('photos', id).catch(() => null);
  const d = p ? p.data : '';
  if (d) { if (photoCache.size > 60) photoCache.clear(); photoCache.set(id, d); }
  return d;
}
async function hydratePhotos(root) {
  for (const img of $$('img[data-photo]', root)) {
    const d = await photoData(img.dataset.photo);
    if (d) img.src = d;
  }
}
function qrSvg(text) {
  if (!window.qrcode || !text) return '';
  const q = window.qrcode(0, 'M'); q.addData(String(text)); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 2},${r + 2}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 4} ${n + 4}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="QR code ${esc(text)}"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

/* ================= Vues ================= */
function field(label, name, value, o = {}) {
  const attrs = `id="f-${name}" name="${name}" ${o.required ? 'required' : ''} ${o.placeholder ? `placeholder="${esc(o.placeholder)}"` : ''} ${o.inputmode ? `inputmode="${o.inputmode}"` : ''} ${o.min != null ? `min="${o.min}"` : ''}`;
  const ctl = o.type === 'textarea'
    ? `<textarea ${attrs}>${esc(value)}</textarea>`
    : `<input type="${o.type || 'text'}" ${attrs} value="${esc(value)}">`;
  return `<label class="field"><span>${esc(label)}</span>${ctl}</label>`;
}

function viewHome() {
  const list = [...S.sessions].sort((a, b) => (b.dateStart || '').localeCompare(a.dateStart || '') || b.createdAt - a.createdAt);
  if (!list.length) {
    return `<div class="card empty">
      <h2>Aucune formation pour l'instant</h2>
      <p class="muted">Créez une formation, choisissez le matériel qui sort, puis faites l'état des lieux au début et à la fin. Le rapport PDF se construit tout seul.</p>
      <button class="btn primary big block" data-act="session-new">Créer une formation</button>
      ${S.items.length ? '' : '<button class="btn ghost block" data-act="demo">Charger un exemple pour essayer</button>'}
    </div>`;
  }
  return `<div class="stack">${list.map(s => {
    const st = sessStatus(s), pd = phaseProgress(s, 'debut'), pf = phaseProgress(s, 'fin');
    return `<a class="card stack tight" href="#/f/${s.id}">
      <div class="row between"><div class="card-title grow">${esc(s.title)}</div><span class="chip ${st.cls}">${st.label}</span></div>
      <div class="muted small">${esc([placeOf(s), periodOf(s)].filter(Boolean).join(' · '))}</div>
      <div class="row small muted num"><span>${s.lines.length} matériel(s)</span><span>Début ${pd.done}/${pd.total}</span><span>Fin ${pf.done}/${pf.total}</span></div>
    </a>`;
  }).join('')}</div>
  <button class="fab" data-act="session-new">+ Nouvelle formation</button>`;
}

function viewSession(s) {
  const d = s.phases.debut, f = s.phases.fin;
  const pd = phaseProgress(s, 'debut'), pf = phaseProgress(s, 'fin');
  const total = s.lines.reduce((a, l) => a + l.qty, 0);
  const has = s.lines.length > 0;
  const phaseBtn = (ph, p, pr, locked) => {
    if (locked) return '';
    const label = p.status === 'done' ? 'Consulter' : p.status === 'open' ? `Continuer (${pr.done}/${pr.total})` : 'Commencer';
    return `<a class="btn ${p.status === 'done' ? '' : 'primary'} block" href="#/f/${s.id}/${ph}">${label}</a>`;
  };
  const lockDebut = !has, lockFin = d.status !== 'done';
  return `<div class="stack">
    <div class="card stack tight">
      <div class="row between"><h2 class="grow">${esc(s.title)}</h2><span class="chip ${sessStatus(s).cls}">${sessStatus(s).label}</span></div>
      <dl class="info">
        <dt>Lieu</dt><dd>${esc(placeOf(s)) || '—'}</dd>
        <dt>Dates</dt><dd>${esc(periodOf(s)) || '—'}</dd>
        <dt>Formateur</dt><dd>${esc(s.trainer) || '—'}</dd>
        <dt>Responsable</dt><dd>${esc([s.manager, s.managerEmail].filter(Boolean).join(' · ')) || '—'}</dd>
      </dl>
      <div class="row"><button class="btn" data-act="session-edit">Modifier</button></div>
    </div>

    <div class="card stack">
      <div class="step ${has ? 'done' : ''}"><div class="step-n">1</div><div class="grow stack tight">
        <h3>Matériel sorti</h3>
        <p class="muted small">${has ? `${s.lines.length} référence(s), ${total} pièce(s) au total.` : 'Choisissez ce qui part en formation.'}</p>
        ${d.status === 'done' ? '<p class="muted small">Liste verrouillée : le début de formation est validé.</p>' : `<button class="btn ${has ? '' : 'primary'} block" data-act="pick">${has ? 'Modifier la liste' : 'Choisir le matériel'}</button>`}
      </div></div>

      <div class="step ${d.status === 'done' ? 'done' : ''} ${lockDebut ? 'locked' : ''}"><div class="step-n">2</div><div class="grow stack tight">
        <h3>État des lieux de début</h3>
        <p class="muted small">${d.status === 'done' ? `Validé le ${fmtDT(d.doneAt)} par ${esc(d.signer)}.` : 'Quantité, état et photo de chaque matériel à la sortie.'}</p>
        ${phaseBtn('debut', d, pd, lockDebut)}
      </div></div>

      <div class="step ${f.status === 'done' ? 'done' : ''} ${lockFin ? 'locked' : ''}"><div class="step-n">3</div><div class="grow stack tight">
        <h3>État des lieux de fin</h3>
        <p class="muted small">${f.status === 'done' ? `Validé le ${fmtDT(f.doneAt)} par ${esc(f.signer)}.` : lockFin ? 'Disponible quand le début est validé.' : 'Recomptez et photographiez tout ce qui a été sorti au début.'}</p>
        ${phaseBtn('fin', f, pf, lockFin)}
      </div></div>

      <div class="step ${lockFin ? 'locked' : ''}"><div class="step-n">4</div><div class="grow stack tight">
        <h3>Rapport PDF</h3>
        <p class="muted small">${f.status === 'done' ? 'Rapport complet, prêt à envoyer au responsable.' : lockFin ? 'Disponible après le début de formation.' : 'Rapport intermédiaire possible. Il sera complet après la fin.'}</p>
        ${lockFin ? '' : `<button class="btn ${f.status === 'done' ? 'primary' : ''} block" data-act="report">${ICON.pdf} Générer le rapport PDF</button>`}
      </div></div>
    </div>

    <button class="btn danger block" data-act="session-del">Supprimer cette formation</button>
  </div>`;
}

function viewPhase(s, ph) {
  const p = s.phases[ph], ro = p.status === 'done', pr = phaseProgress(s, ph);
  const pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0;
  const rows = s.lines.map(l => {
    const info = lineInfo(l), st = checkStatus(s, ph, l), c = st.c, exp = expectedQty(s, ph, l);
    let chips = '';
    if (st.kind === 'todo') chips = '<span class="chip todo">À faire</span>';
    else {
      if (c.state) chips += `<span class="chip ${STATES[c.state].cls}">${STATES[c.state].label}</span>`;
      if (st.kind === 'incomplete') chips += `<span class="chip warn wrap">Manque : ${esc(st.issues.join(', '))}</span>`;
      if (ph === 'fin' && c.qty != null && c.qty !== exp) chips += `<span class="chip bad num">Écart ${c.qty - exp > 0 ? '+' : ''}${c.qty - exp}</span>`;
    }
    const sub = [CATS[info.cat] ? CATS[info.cat].label : '', info.code, c && c.photos.length ? `${c.photos.length} photo(s)` : '', c && c.scannedAt ? 'scanné' : ''].filter(Boolean).join(' · ');
    return `<button class="item" data-act="check" data-id="${l.itemId}">
      <span class="qty-badge">${c && c.qty != null ? c.qty : '–'}/${exp}</span>
      <span class="item-main"><span class="item-name">${esc(info.name)}</span><br><span class="item-sub">${esc(sub)}</span></span>
      <span class="item-side">${chips}</span>
    </button>`;
  }).join('');
  return `<div class="stack">
    ${ro
      ? `<div class="banner ok">Validé le ${fmtDT(p.doneAt)} par ${esc(p.signer)}.<br>${esc(fmtGeo(p.geo))}</div>`
      : `<div class="card stack tight"><div class="geo" data-geo><i></i><span>Recherche de la position…</span></div>
         <p class="muted small">Chaque photo est marquée avec la date, l'heure, la position et le lieu de la formation.</p></div>`}
    <div class="card stack tight">
      <div class="row between"><strong class="num">${pr.done} / ${pr.total} contrôlés</strong><span class="muted small">${esc(placeOf(s))}</span></div>
      <div class="progress"><i style="width:${pct}%"></i></div>
    </div>
    ${ro ? '' : `<button class="btn primary big block" data-act="phase-scan">${ICON.scan} Scanner un matériel</button>`}
    <div class="list">${rows}</div>
    ${ro
      ? '<button class="btn ghost block" data-act="phase-reopen">Rouvrir pour corriger</button>'
      : `<button class="btn primary big block" data-act="phase-validate">Valider ${ph === 'debut' ? 'le début' : 'la fin'} de formation</button>`}
  </div>`;
}

let invFilter = 'all', invQ = '';
function invListHTML() {
  const q = norm(invQ);
  const list = S.items.filter(i => (invFilter === 'all' || i.cat === invFilter) &&
    (!q || [i.name, i.code, i.serial, i.location].some(v => norm(v).includes(q))));
  if (!S.items.length) {
    return `<div class="card empty"><h2>Aucun matériel enregistré</h2>
      <p class="muted">Ajoutez vos PC, automates, maquettes et câbles. Chaque appareil reçoit un QR code à imprimer et à coller dessus.</p>
      <button class="btn primary block" data-act="item-new">Ajouter du matériel</button>
      <button class="btn ghost block" data-act="demo">Charger un exemple pour essayer</button></div>`;
  }
  if (!list.length) return '<p class="muted" style="text-align:center;padding:20px">Aucun matériel ne correspond.</p>';
  return Object.keys(CATS).map(cat => {
    const sub = list.filter(i => i.cat === cat).sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
    if (!sub.length) return '';
    return `<div class="stack tight"><div class="group-title">${CATS[cat].label} (${sub.length})</div><div class="list">${sub.map(i =>
      `<button class="item" data-act="item-edit" data-id="${i.id}">
        ${refPhoto(i.photo, 'thumb')}
        <span class="item-main"><span class="item-name">${esc(i.name)}</span><br><span class="item-sub">${esc([i.code, i.serial ? 'N° ' + i.serial : '', i.location].filter(Boolean).join(' · '))}</span></span>
        <span class="qty-badge">${i.qty}</span>
      </button>`).join('')}</div></div>`;
  }).join('');
}
function viewInventory() {
  return `<div class="stack">
    <div class="row">
      <input class="input grow" id="inv-q" type="search" placeholder="Rechercher un nom, un code, un n° de série" value="${esc(invQ)}">
    </div>
    <div class="filters">${[['all', 'Tout'], ...Object.entries(CATS).map(([k, v]) => [k, v.label])].map(([k, l]) =>
      `<button data-act="inv-filter" data-cat="${k}" class="${invFilter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="tools">
      <button class="btn" data-act="inv-scan">Scanner</button>
      <button class="btn" data-act="labels">Étiquettes</button>
      <button class="btn" data-act="sync">Synchro</button>
    </div>
    <div class="stack" id="inv-list">${invListHTML()}</div>
  </div>
  ${S.items.length ? '<button class="fab" data-act="item-new">+ Ajouter</button>' : ''}`;
}

function viewSettings() {
  const st = S.settings;
  const setField = (label, key, type = 'text', ph = '') =>
    `<label class="field"><span>${label}</span><input id="set-${key}" data-set="${key}" type="${type}" value="${esc(st[key])}" placeholder="${esc(ph)}"></label>`;
  return `<div class="stack">
    <div class="card stack">
      <h3>Informations du rapport</h3>
      ${setField('Organisme (en-tête du PDF)', 'org', 'text', 'Ex. Centre de formation Automatismes')}
      ${setField('Formateur par défaut', 'trainer')}
      ${setField('Responsable destinataire', 'manager')}
      ${setField('E-mail du responsable', 'managerEmail', 'email', 'responsable@exemple.fr')}
    </div>
    <div class="card stack">
      <h3>Règles de validation</h3>
      <label class="check"><input id="set-photoDebut" type="checkbox" data-set="photoDebut" ${st.photoDebut ? 'checked' : ''}><span>Photo obligatoire pour chaque matériel au <strong>début</strong> de formation</span></label>
      <label class="check"><input id="set-photoFin" type="checkbox" data-set="photoFin" ${st.photoFin ? 'checked' : ''}><span>Photo obligatoire pour chaque matériel à la <strong>fin</strong> de formation</span></label>
      <p class="muted small">La quantité et l'état sont toujours obligatoires. Un matériel déclaré manquant n'a pas besoin de photo.</p>
    </div>
    <div class="card stack">
      <h3>Données</h3>
      <p class="muted small">Tout est enregistré sur ce téléphone, même sans réseau. Faites une sauvegarde de temps en temps.</p>
      <button class="btn block" data-act="backup">Exporter une sauvegarde</button>
      <label class="btn block">Restaurer une sauvegarde<input id="import-file" type="file" accept="application/json,.json" hidden></label>
      <button class="btn block" data-act="install" id="install-btn" ${deferredInstall ? '' : 'hidden'}>Installer sur l'écran d'accueil</button>
      <button class="btn danger block" data-act="wipe">Tout effacer</button>
    </div>
  </div>`;
}

/* ================= Rendu et navigation ================= */
function parseRoute() {
  const p = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (p[0] === 'f' && p[1]) {
    const s = S.sessions.find(x => x.id === p[1]);
    if (s) {
      if ((p[2] === 'debut' && s.lines.length) || (p[2] === 'fin' && s.phases.debut.status === 'done')) return { name: 'phase', s, ph: p[2] };
      return { name: 'session', s };
    }
  }
  if (p[0] === 'materiel') return { name: 'materiel' };
  if (p[0] === 'reglages') return { name: 'reglages' };
  return { name: 'home' };
}
function render() {
  R = parseRoute();
  let html, title = 'État Matériel', back = null, tab = 'home';
  if (R.name === 'session') { html = viewSession(R.s); title = 'Formation'; back = '#/'; }
  else if (R.name === 'phase') {
    const p = R.s.phases[R.ph];
    if (p.status === 'todo') { p.status = 'open'; p.startedAt = Date.now(); save(); }
    html = viewPhase(R.s, R.ph); title = PHASES[R.ph].label; back = '#/f/' + R.s.id;
  }
  else if (R.name === 'materiel') { html = viewInventory(); title = 'Matériel'; tab = 'materiel'; }
  else if (R.name === 'reglages') { html = viewSettings(); title = 'Réglages'; tab = 'reglages'; }
  else html = viewHome();

  $('#view').innerHTML = html;
  $('#bar-title').textContent = title;
  const b = $('#bar-back'); b.hidden = !back; if (back) b.setAttribute('href', back);
  $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  const key = location.hash;
  if (key !== lastRouteKey) { window.scrollTo(0, 0); lastRouteKey = key; }
  if (R.name === 'phase' && R.s.phases[R.ph].status !== 'done') { Geo.start(); updateGeo(); } else Geo.stop();
}

/* ================= Formulaires ================= */
function sessionForm(s) {
  const st = S.settings;
  const v = s || { title: '', place: '', room: '', dateStart: today(), dateEnd: today(), trainer: st.trainer, manager: st.manager, managerEmail: st.managerEmail, notes: '' };
  openSheet(`<form class="pad stack" data-form="session" data-id="${s ? s.id : ''}">
    <h2>${s ? 'Modifier la formation' : 'Nouvelle formation'}</h2>
    ${field('Intitulé de la formation', 'title', v.title, { required: true, placeholder: 'Ex. Automatisme niveau 1' })}
    ${field('Lieu (site, client, adresse)', 'place', v.place, { required: true, placeholder: 'Ex. Site de Lyon' })}
    ${field('Salle', 'room', v.room, { placeholder: 'Ex. Salle 2' })}
    <div class="two">${field('Premier jour', 'dateStart', v.dateStart, { type: 'date' })}${field('Dernier jour', 'dateEnd', v.dateEnd, { type: 'date' })}</div>
    ${field('Formateur', 'trainer', v.trainer)}
    ${field('Responsable destinataire du rapport', 'manager', v.manager)}
    ${field('E-mail du responsable', 'managerEmail', v.managerEmail, { type: 'email' })}
    ${field('Remarques', 'notes', v.notes, { type: 'textarea' })}
    <div class="sheet-foot"><button type="button" class="btn ghost" data-act="sheet-close">Annuler</button><button class="btn primary">Enregistrer</button></div>
  </form>`);
}

function itemForm(it, preset = {}) {
  const v = it || { name: '', cat: 'pc', code: preset.code || '', serial: '', qty: 1, location: '', notes: '' };
  const qr = it ? qrSvg(it.code) : '';
  openSheet(`<form class="pad stack" data-form="item" data-id="${it ? it.id : ''}">
    <h2>${it ? 'Fiche matériel' : 'Nouveau matériel'}</h2>
    ${it ? refPhoto(it.photo) : ''}
    ${field('Désignation', 'name', v.name, { required: true, placeholder: 'Ex. PC portable TIA Portal' })}
    <label class="field"><span>Catégorie</span><select id="f-cat" name="cat">${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${v.cat === k ? 'selected' : ''}>${c.label}</option>`).join('')}</select></label>
    <div class="two">${field('Quantité', 'qty', v.qty, { type: 'number', inputmode: 'numeric', min: 1 })}${field('N° de série', 'serial', v.serial)}</div>
    ${it ? '' : `<label class="check"><input id="f-split" type="checkbox" name="split" checked><span>Un QR code par appareil : si la quantité dépasse 1, créer une fiche numérotée pour chacun (01, 02, 03…)</span></label>`}
    <div class="stack tight">
      ${field('Code de l\'étiquette (QR ou code-barres)', 'code', v.code, { placeholder: 'Vide = n° de série, sinon code automatique' })}
      <button type="button" class="btn" data-act="item-scan-code">${ICON.scan} Scanner un code existant</button>
    </div>
    ${field('Lieu de rangement', 'location', v.location, { placeholder: 'Ex. Armoire B, étagère 2' })}
    ${field('Remarques', 'notes', v.notes, { type: 'textarea' })}
    ${qr ? `<div class="stack tight"><span class="label">QR code de cet appareil</span><div class="qr-box">${qr}</div><p class="muted small" style="text-align:center">${esc(it.code)}</p>
      <button type="button" class="btn block" data-act="label-one" data-id="${it.id}">Imprimer son étiquette (PDF)</button></div>` : ''}
    <div class="sheet-foot">
      ${it ? `<button type="button" class="btn danger" data-act="item-del" data-id="${it.id}">Supprimer</button>` : '<button type="button" class="btn ghost" data-act="sheet-close">Annuler</button>'}
      <button class="btn primary">Enregistrer</button>
    </div>
  </form>`);
}

const FORMS = {
  session(fd, form) {
    const data = {};
    for (const k of ['title', 'place', 'room', 'dateStart', 'dateEnd', 'trainer', 'manager', 'managerEmail', 'notes']) data[k] = String(fd.get(k) || '').trim();
    if (data.dateEnd && data.dateStart && data.dateEnd < data.dateStart) data.dateEnd = data.dateStart;
    let s = S.sessions.find(x => x.id === form.dataset.id);
    if (s) Object.assign(s, data);
    else { s = Object.assign({ id: uid(), createdAt: Date.now(), lines: [], phases: { debut: newPhase(), fin: newPhase() } }, data); S.sessions.push(s); }
    save(); closeSheet(null, true);
    if (location.hash === '#/f/' + s.id) render(); else location.hash = '#/f/' + s.id;
  },
  item(fd, form) {
    const name = String(fd.get('name') || '').trim();
    if (!name) return toast('Indiquez la désignation.');
    const qty = Math.max(1, parseInt(fd.get('qty'), 10) || 1);
    const code = String(fd.get('code') || '').trim();
    const data = { name, cat: fd.get('cat'), serial: String(fd.get('serial') || '').trim(), location: String(fd.get('location') || '').trim(), notes: String(fd.get('notes') || '').trim() };
    const it = S.items.find(x => x.id === form.dataset.id);
    const clash = code ? findByCode(code) : null;
    if (it) {
      if (clash && clash.id !== it.id) return toast(`Ce code est déjà utilisé par « ${clash.name} ».`);
      Object.assign(it, data, { qty, code: code || it.code || nextCode() });
    } else if (fd.get('split') && qty > 1) {
      for (let i = 1; i <= qty; i++) S.items.push(Object.assign({ id: uid(), qty: 1, code: nextCode() }, data, { name: `${name} ${pad2(i)}` }));
      toast(`${qty} fiches créées, chacune avec son QR code.`);
    } else {
      if (clash) return toast(`Ce code est déjà utilisé par « ${clash.name} ».`);
      if (!code && data.serial && findByCode(data.serial)) return toast(`Ce numéro est déjà utilisé par « ${findByCode(data.serial).name} ».`);
      // Sans étiquette, le numéro de série ou de maquette sert de code.
      S.items.push(Object.assign({ id: uid(), qty, code: code || data.serial || nextCode() }, data));
    }
    save(); closeSheet(null, true); render();
  }
};

/* ================= Sélection du matériel d'une formation ================= */
function openPicker(s) {
  const draft = new Map(s.lines.map(l => [l.itemId, l.qty]));
  let q = '';
  const sh = openSheet(`<div class="pad stack">
    <h2>Matériel sorti</h2>
    <p class="muted small">Touchez un matériel pour l'ajouter, puis réglez la quantité emportée.</p>
    <div class="row"><input class="input grow" id="pick-q" type="search" placeholder="Rechercher"><button class="btn" data-p="scan">${ICON.scan} Scanner</button></div>
    <div class="stack tight" id="pick-list"></div>
    <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Annuler</button><button class="btn primary" data-p="save"></button></div>
  </div>`);
  const draw = () => {
    const nq = norm(q);
    const items = S.items.filter(i => !nq || [i.name, i.code, i.serial].some(v => norm(v).includes(nq)))
      .sort((a, b) => a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name, 'fr', { numeric: true }));
    $('#pick-list', sh).innerHTML = S.items.length ? (items.map(i => {
      const on = draft.has(i.id);
      return `<div class="pick ${on ? 'on' : ''}">
        <button class="pick-main" data-p="toggle" data-id="${i.id}"><span class="item-name">${esc(i.name)}</span><br><span class="item-sub">${esc(CATS[i.cat].label)} · ${esc(i.code)} · stock ${i.qty}</span></button>
        ${on ? `<span class="stepper sm"><button data-p="minus" data-id="${i.id}" aria-label="Moins">−</button><span>${draft.get(i.id)}</span><button data-p="plus" data-id="${i.id}" aria-label="Plus">+</button></span>` : ''}
      </div>`;
    }).join('') || '<p class="muted">Aucun résultat.</p>')
      : '<p class="banner info">Aucun matériel enregistré. Ajoutez-en d\'abord dans l\'onglet Matériel.</p>';
    $('[data-p="save"]', sh).textContent = `Enregistrer (${draft.size})`;
  };
  $('#pick-q', sh).addEventListener('input', e => { q = e.target.value; draw(); });
  sh.addEventListener('click', async e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    const id = b.dataset.id, it = S.items.find(i => i.id === id);
    switch (b.dataset.p) {
      case 'toggle': if (draft.has(id)) draft.delete(id); else draft.set(id, it.qty); break;
      case 'minus': draft.get(id) <= 1 ? draft.delete(id) : draft.set(id, draft.get(id) - 1); break;
      case 'plus': draft.set(id, draft.get(id) + 1); break;
      case 'scan': {
        const code = await openScanner('Scannez le matériel à ajouter');
        if (!code) return;
        const f = findByCode(code);
        if (!f) return toast(`Code inconnu : ${code}`);
        if (!draft.has(f.id)) draft.set(f.id, f.qty);
        toast(`Ajouté : ${f.name}`);
        break;
      }
      case 'save':
        s.lines = [...draft.entries()].map(([itemId, qty]) => {
          const old = s.lines.find(l => l.itemId === itemId), item = S.items.find(i => i.id === itemId);
          return item ? makeLine(item, qty) : Object.assign({}, old, { qty });
        });
        // Les quantités prévues ont pu changer : on réaligne les contrôles de début non encore saisis.
        for (const l of s.lines) { const c = s.phases.debut.checks[l.itemId]; if (c && !c.at) c.qty = l.qty; }
        save(); closeSheet(sh, true); render(); return;
    }
    draw();
  });
  draw();
}

/* ================= Fiche de contrôle d'un matériel ================= */
function openCheck(s, ph, itemId) {
  const l = s.lines.find(x => x.itemId === itemId); if (!l) return;
  const p = s.phases[ph], ro = p.status === 'done';
  const c = getCheck(s, ph, itemId, !ro) || { qty: null, state: null, defects: [], note: '', photos: [], scannedAt: null };
  const info = lineInfo(l), exp = expectedQty(s, ph, l);
  const before = ph === 'fin' ? s.phases.debut.checks[itemId] : null;
  const sh = openSheet('<div class="pad stack" id="check-body"></div>', { onClose: render });
  const body = $('#check-body', sh), scroller = body.parentElement;
  const touch = () => { c.at = Date.now(); save(); };
  const dis = ro ? 'disabled' : '';
  const draw = () => {
    const top = scroller.scrollTop;
    const known = CATS[info.cat] ? CATS[info.cat].defects : CATS.autre.defects;
    const tags = [...known, ...c.defects.filter(d => !known.includes(d))];
    const showDefects = c.state === 'defaut' || c.state === 'hs';
    body.innerHTML = `
      <div class="stack tight">
        <h2>${esc(info.name)}</h2>
        <p class="muted small">${esc([CATS[info.cat] ? CATS[info.cat].label : '', info.code, info.serial ? 'N° ' + info.serial : ''].filter(Boolean).join(' · '))}</p>
        <div class="row"><span class="chip info">${PHASES[ph].label}</span>
          ${c.scannedAt ? `<span class="chip ok">Étiquette scannée à ${fmtTime(c.scannedAt)}</span>` : (ro ? '' : `<button class="btn" data-k="scan">${ICON.scan} Scanner l'étiquette</button>`)}
        </div>
      </div>
      ${refPhoto(info.photo)}
      ${before ? `<div class="banner info"><strong>Constaté au début :</strong> ${before.state ? STATES[before.state].label : 'non renseigné'}, quantité ${before.qty != null ? before.qty : '–'}${before.defects.length ? '<br>' + esc(before.defects.join(' ; ')) : ''}${before.note ? '<br>« ' + esc(before.note) + ' »' : ''}</div>` : ''}

      <div class="stack tight">
        <span class="label">${ph === 'debut' ? 'Quantité sortie' : 'Quantité de retour'} <span class="num">(${ph === 'debut' ? 'prévu' : 'sorti au début'} : ${exp})</span></span>
        <div class="row">
          <span class="stepper"><button data-k="minus" ${dis} aria-label="Moins">−</button><input id="ck-qty" type="number" inputmode="numeric" min="0" value="${c.qty != null ? c.qty : ''}" placeholder="–" ${dis} aria-label="Quantité"><button data-k="plus" ${dis} aria-label="Plus">+</button></span>
          ${!ro && c.qty !== exp ? `<button class="btn" data-k="all">Tout est là (${exp})</button>` : ''}
        </div>
        ${c.qty != null && c.qty !== exp ? `<span class="chip bad num">Écart de ${c.qty - exp > 0 ? '+' : ''}${c.qty - exp} par rapport à ${ph === 'debut' ? 'ce qui était prévu' : 'la sortie'}</span>` : ''}
      </div>

      <div class="stack tight">
        <span class="label">État</span>
        <div class="seg">${Object.entries(STATES).map(([k, v]) => `<button data-k="state" data-v="${k}" class="${v.cls} ${c.state === k ? 'on' : ''}" ${dis}>${v.label}</button>`).join('')}</div>
      </div>

      ${showDefects ? `<div class="stack tight">
        <span class="label">Défauts constatés</span>
        <div class="tags">${tags.map(d => `<button data-k="defect" data-v="${esc(d)}" class="${c.defects.includes(d) ? 'on' : ''}" ${dis}>${esc(d)}</button>`).join('')}</div>
        ${ro ? '' : `<div class="row"><input class="input grow" id="ck-other" placeholder="Autre défaut"><button class="btn" data-k="add-defect">Ajouter</button></div>
        ${before && before.defects.length ? '<button class="btn" data-k="copy">Reprendre les défauts du début</button>' : ''}`}
      </div>` : ''}

      <label class="field"><span>Commentaire</span><textarea id="ck-note" placeholder="Précisions utiles pour le responsable" ${dis}>${esc(c.note)}</textarea></label>

      <div class="stack tight">
        <span class="label">Photos (${c.photos.length})</span>
        ${c.photos.length ? `<div class="thumbs">${c.photos.map(id => `<button data-k="view" data-v="${id}" aria-label="Voir la photo"><img data-photo="${id}" alt="Photo du matériel"></button>`).join('')}</div>` : ''}
        ${ro ? '' : `<button class="btn primary block" data-k="photo">${ICON.cam} Prendre une photo</button>`}
      </div>

      <div class="sheet-foot"><button class="btn primary" data-k="done">Terminé</button></div>`;
    scroller.scrollTop = top;
    hydratePhotos(body);
  };
  body.addEventListener('input', e => {
    if (ro) return;
    if (e.target.id === 'ck-note') { c.note = e.target.value; touch(); }
    if (e.target.id === 'ck-qty') { const n = parseInt(e.target.value, 10); c.qty = Number.isFinite(n) && n >= 0 ? n : null; touch(); }
  });
  body.addEventListener('change', e => { if (e.target.id === 'ck-qty') draw(); });
  body.addEventListener('click', async e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k, v = b.dataset.v;
    if (k === 'done') { closeSheet(sh); return; }
    if (k === 'view') { openPhoto(v, ro ? null : () => { c.photos = c.photos.filter(x => x !== v); touch(); draw(); }); return; }
    if (ro) return;
    switch (k) {
      case 'minus': c.qty = Math.max(0, (c.qty == null ? exp : c.qty) - 1); break;
      case 'plus': c.qty = (c.qty == null ? 0 : c.qty) + 1; break;
      case 'all': c.qty = exp; break;
      case 'state':
        c.state = v;
        if (v === 'ok' || v === 'manquant') c.defects = [];
        if (v === 'manquant') c.qty = 0;
        break;
      case 'defect': c.defects = c.defects.includes(v) ? c.defects.filter(d => d !== v) : [...c.defects, v]; break;
      case 'add-defect': {
        const t = $('#ck-other', body).value.trim(); if (!t) return;
        if (!c.defects.includes(t)) c.defects.push(t);
        break;
      }
      case 'copy': for (const d of before.defects) if (!c.defects.includes(d)) c.defects.push(d); break;
      case 'scan': {
        const code = await openScanner('Scannez l\'étiquette de ce matériel');
        if (!code) return;
        if (norm(code) !== norm(info.code) && norm(code) !== norm(info.serial)) { const o = findByCode(code); return toast(o ? `Ce code est celui de « ${o.name} », pas de ce matériel.` : `Ce code (${code}) ne correspond pas à ce matériel.`); }
        c.scannedAt = Date.now(); break;
      }
      case 'photo': {
        const shot = await openCamera((at, geo, kind) => [
          fmtDTs(at) + (kind === 'import' ? ' (photo importée)' : ''),
          geo ? 'GPS ' + fmtGeo(geo) : 'GPS indisponible',
          placeOf(s) || 'Lieu non renseigné',
          `${info.name} - ${PHASES[ph].short} - ${s.title}`
        ]);
        if (!shot) return;
        const id = uid();
        try { await DB.put('photos', id, Object.assign({ id, sid: s.id, ph, itemId }, shot)); }
        catch (err) { return toast('Photo non enregistrée : le stockage du téléphone est plein.'); }
        c.photos.push(id);
        break;
      }
      default: return;
    }
    touch(); draw();
  });
  draw();
}
function openPhoto(id, onDelete) {
  const sh = openSheet(`<div class="pad stack viewer"><img data-photo="${id}" alt="Photo du matériel">
    <div class="sheet-foot">${onDelete ? '<button class="btn danger" data-v="del">Supprimer la photo</button>' : ''}<button class="btn" data-act="sheet-close">Fermer</button></div></div>`);
  hydratePhotos(sh);
  sh.addEventListener('click', async e => {
    if (!e.target.closest('[data-v="del"]')) return;
    if (!(await confirmBox('Supprimer cette photo ?', 'Supprimer', true))) return;
    await DB.del('photos', id).catch(() => {}); photoCache.delete(id);
    closeSheet(sh, true); onDelete();
  });
}

/* ================= Catalogue en ligne, sauvegarde, exemple ================= */
function hashText(t) { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return h + ':' + t.length; }
/* catalogue.json est rempli depuis Claude Code : chaque entrée est ajoutée ou mise à jour d'après son code. */
async function syncCatalogue(manual) {
  try {
    const res = await fetch('catalogue.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('http');
    const txt = await res.text(), stampNow = hashText(txt);
    if (!manual && stampNow === S.settings.catalogueStamp) return;
    const data = JSON.parse(txt);
    const list = Array.isArray(data) ? data : (data.items || []);
    let add = 0, upd = 0;
    for (const r of list) {
      if (!r || !r.name) continue;
      const f = { name: String(r.name).trim(), cat: CATS[r.cat] ? r.cat : 'autre', serial: String(r.serial || '').trim(), qty: Math.max(1, parseInt(r.qty, 10) || 1), location: String(r.location || '').trim(), notes: String(r.notes || '').trim(), photo: safePhoto(r.photo) };
      if (f.photo) fetch(f.photo).catch(() => {}); // met la photo en réserve pour le hors ligne
      const ex = r.code ? findByCode(r.code) : S.items.find(i => i.name === f.name && (i.serial || '') === f.serial);
      if (ex) {
        if (Object.keys(f).some(k => (ex[k] || '') !== (f[k] || ''))) { Object.assign(ex, f); upd++; }
      } else { S.items.push(Object.assign({ id: uid(), code: r.code ? String(r.code).trim() : (f.serial && !findByCode(f.serial) ? f.serial : nextCode()) }, f)); add++; }
    }
    S.settings.catalogueStamp = stampNow; save();
    if (manual) toast(add || upd ? `Catalogue synchronisé : ${add} ajouté(s), ${upd} mis à jour.` : 'Catalogue déjà à jour.');
    else if (add || upd) toast(`Catalogue mis à jour : ${add} ajouté(s), ${upd} modifié(s).`);
    if (add || upd) render();
  } catch (e) {
    if (manual) toast('Catalogue inaccessible. Vérifiez la connexion Internet.');
  }
}
function downloadBlob(blob, name) {
  const a = document.createElement('a'), u = URL.createObjectURL(blob);
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
}
async function exportBackup() {
  const photos = await DB.all('photos').catch(() => []);
  downloadBlob(new Blob([JSON.stringify({ app: 'etat-materiel', v: 1, at: Date.now(), state: S, photos })], { type: 'application/json' }), `sauvegarde-etat-materiel-${today()}.json`);
  toast('Sauvegarde exportée.');
}
async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { return toast('Fichier illisible.'); }
  if (!data || data.app !== 'etat-materiel' || !data.state) return toast('Ce fichier n\'est pas une sauvegarde de l\'application.');
  if (!(await confirmBox('Restaurer cette sauvegarde ? Les données actuelles de ce téléphone seront remplacées.', 'Restaurer', true))) return;
  S = data.state; S.settings = Object.assign({}, DEFAULT_SETTINGS, S.settings);
  await DB.clear('photos').catch(() => {}); photoCache.clear();
  for (const p of data.photos || []) await DB.put('photos', p.id, p).catch(() => {});
  await save(); toast('Sauvegarde restaurée.'); location.hash = '#/'; render();
}
function loadDemo() {
  const mk = (name, cat, qty, serial, location) => ({ id: uid(), name, cat, qty, serial, location, notes: '', code: nextCode() });
  const items = [];
  for (let i = 1; i <= 4; i++) items.push(mk(`PC portable TIA Portal ${pad2(i)}`, 'pc', 1, 'PC-2024-0' + i, 'Armoire A'));
  for (let i = 1; i <= 3; i++) items.push(mk(`Automate S7-1200 ${pad2(i)}`, 'automate', 1, 'S7-12-00' + i, 'Armoire B'));
  items.push(mk('Maquette convoyeur', 'maquette', 1, 'MQ-CONV-01', 'Local maquettes'));
  items.push(mk('Maquette tri pneumatique', 'maquette', 1, 'MQ-TRI-01', 'Local maquettes'));
  items.push(mk('Pupitre IHM 7 pouces', 'ihm', 2, '', 'Armoire B'));
  items.push(mk('Switch Ethernet 8 ports', 'reseau', 1, '', 'Armoire A'));
  items.push(mk('Câble Ethernet RJ45 2 m', 'cable', 10, '', 'Bac câbles'));
  items.push(mk('Chargeur PC', 'cable', 4, '', 'Armoire A'));
  S.items.push(...items);
  const s = {
    id: uid(), createdAt: Date.now(), title: 'Automatisme niveau 1 (exemple)', place: 'Site de Lyon', room: 'Salle 2',
    dateStart: today(), dateEnd: today(), trainer: S.settings.trainer, manager: S.settings.manager, managerEmail: S.settings.managerEmail, notes: '',
    lines: [items[0], items[1], items[4], items[5], items[7], items[11], items[12]].map(i => makeLine(i, i.cat === 'cable' && i.qty > 4 ? 6 : i.qty)),
    phases: { debut: newPhase(), fin: newPhase() }
  };
  S.sessions.push(s);
  save(); render(); toast('Exemple chargé : 13 matériels et une formation.');
}

/* ================= Actions ================= */
let deferredInstall = null;
const ACT = {
  'sheet-close'(el) { closeSheet(el.closest('.sheet-wrap')); },
  'session-new'() { sessionForm(null); },
  'session-edit'() { sessionForm(R.s); },
  async 'session-del'() {
    const s = R.s;
    if (!(await confirmBox(`Supprimer « ${s.title} » avec ses contrôles et ses photos ? Cette action est définitive.`, 'Supprimer', true))) return;
    for (const id of sessionPhotoIds(s)) await DB.del('photos', id).catch(() => {});
    S.sessions = S.sessions.filter(x => x.id !== s.id); save(); location.hash = '#/';
  },
  pick() { openPicker(R.s); },
  check(el) { openCheck(R.s, R.ph, el.dataset.id); },
  async 'phase-scan'() {
    const s = R.s, ph = R.ph;
    const code = await openScanner('Scannez l\'étiquette du matériel');
    if (!code) return;
    const it = findByCode(code);
    const line = (it && s.lines.find(l => l.itemId === it.id)) || s.lines.find(l => norm(l.code) === norm(code) || (l.serial && norm(l.serial) === norm(code)));
    if (line) { getCheck(s, ph, line.itemId, true).scannedAt = Date.now(); save(); render(); openCheck(s, ph, line.itemId); return; }
    if (it && ph === 'debut') {
      if (!(await confirmBox(`« ${it.name} » n'est pas dans la liste de cette formation. L'ajouter ?`, 'Ajouter'))) return;
      s.lines.push(makeLine(it, it.qty));
      getCheck(s, ph, it.id, true).scannedAt = Date.now(); save(); render(); openCheck(s, ph, it.id); return;
    }
    toast(it ? `« ${it.name} » n'a pas été sorti au début de cette formation.` : `Code inconnu : ${code}`, 4500);
  },
  async 'phase-validate'() {
    const s = R.s, ph = R.ph, p = s.phases[ph];
    const todo = s.lines.filter(l => checkStatus(s, ph, l).kind !== 'done');
    if (todo.length) return toast(`${todo.length} matériel(s) à compléter avant de valider.`, 4000);
    const cs = s.lines.map(l => ({ c: p.checks[l.itemId], exp: expectedQty(s, ph, l) }));
    const nDef = cs.filter(x => x.c.state !== 'ok').length, nGap = cs.filter(x => x.c.qty !== x.exp).length;
    const intro = `<div class="banner ${nDef || nGap ? 'warn' : 'ok'}">${s.lines.length} matériel(s) contrôlé(s) : ${nDef} avec anomalie, ${nGap} écart(s) de quantité.<br>${esc(Geo.last ? 'Position : ' + fmtGeo(Geo.last) : 'Position GPS indisponible : elle sera notée comme telle dans le rapport.')}</div>`;
    const sig = await openSignature(`Valider ${ph === 'debut' ? 'le début' : 'la fin'} de formation`, intro, s.trainer);
    if (!sig) return;
    Object.assign(p, { status: 'done', doneAt: Date.now(), geo: Geo.snapshot(), signature: sig.data, signer: sig.name });
    save();
    toast(ph === 'fin' ? 'Fin de formation validée. Le rapport PDF est prêt à générer.' : 'Début de formation validé.', 4000);
    location.hash = '#/f/' + s.id;
  },
  async 'phase-reopen'() {
    const s = R.s, ph = R.ph;
    if (ph === 'debut' && s.phases.fin.status !== 'todo') return toast('Impossible : l\'état des lieux de fin a déjà commencé.');
    if (!(await confirmBox('Rouvrir cet état des lieux ? La signature sera effacée et il faudra valider à nouveau.', 'Rouvrir'))) return;
    Object.assign(s.phases[ph], { status: 'open', doneAt: null, signature: null, geo: null });
    save(); render();
  },
  report() { if (typeof makeReport === 'function') makeReport(R.s); },
  'item-new'() { itemForm(null); },
  'item-edit'(el) { itemForm(S.items.find(i => i.id === el.dataset.id)); },
  async 'item-del'(el) {
    const it = S.items.find(i => i.id === el.dataset.id); if (!it) return;
    if (!(await confirmBox(`Supprimer « ${it.name} » de l'inventaire ? Les rapports déjà faits le conservent.`, 'Supprimer', true))) return;
    S.items = S.items.filter(i => i.id !== it.id); save(); closeSheet(null, true); render();
  },
  async 'item-scan-code'() {
    const code = await openScanner('Scannez le code à associer');
    if (code) $('#f-code').value = code;
  },
  async 'inv-scan'() {
    const code = await openScanner('Scannez un matériel');
    if (!code) return;
    const it = findByCode(code);
    if (it) itemForm(it); else { toast('Code inconnu : créez la fiche de ce matériel.'); itemForm(null, { code }); }
  },
  'inv-filter'(el) { invFilter = el.dataset.cat; render(); },
  labels() {
    const q = norm(invQ);
    const list = S.items.filter(i => (invFilter === 'all' || i.cat === invFilter) && (!q || [i.name, i.code, i.serial, i.location].some(v => norm(v).includes(q))));
    if (!list.length) return toast('Aucun matériel à étiqueter.');
    if (typeof makeLabels === 'function') makeLabels(list);
  },
  'label-one'(el) { const it = S.items.find(i => i.id === el.dataset.id); if (it && typeof makeLabels === 'function') makeLabels([it]); },
  sync() { syncCatalogue(true); },
  demo() { loadDemo(); },
  backup() { exportBackup(); },
  async wipe() {
    if (!(await confirmBox('Effacer tout le matériel, toutes les formations et toutes les photos de ce téléphone ? Cette action est définitive.', 'Tout effacer', true))) return;
    S = { items: [], sessions: [], settings: Object.assign({}, S.settings, { seq: 1, catalogueStamp: '' }) };
    await DB.clear('photos').catch(() => {}); photoCache.clear(); await save();
    toast('Données effacées.'); location.hash = '#/'; render();
  },
  async install() {
    if (!deferredInstall) return;
    deferredInstall.prompt(); await deferredInstall.userChoice.catch(() => {});
    deferredInstall = null; render();
  }
};

/* ================= Démarrage ================= */
function updateNet() { $('#net').hidden = navigator.onLine; }
async function init() {
  try {
    await DB.open();
    const st = await DB.get('kv', 'state');
    if (st) S = st;
  } catch (e) {
    toast('Stockage indisponible : les données ne seront pas conservées (navigation privée ?).', 7000);
  }
  S.items = S.items || []; S.sessions = S.sessions || [];
  S.settings = Object.assign({}, DEFAULT_SETTINGS, S.settings);

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const fn = ACT[el.dataset.act]; if (fn) fn(el, e);
  });
  document.addEventListener('submit', e => {
    const f = e.target.closest('form[data-form]'); if (!f) return;
    e.preventDefault(); FORMS[f.dataset.form](new FormData(f), f);
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'inv-q') { invQ = e.target.value; $('#inv-list').innerHTML = invListHTML(); }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset && t.dataset.set) { S.settings[t.dataset.set] = t.type === 'checkbox' ? t.checked : t.value.trim(); save(); }
    if (t.id === 'import-file' && t.files[0]) { importBackup(t.files[0]); t.value = ''; }
  });
  window.addEventListener('hashchange', () => { while (sheets.length) closeSheet(sheets[sheets.length - 1], true); render(); });
  window.addEventListener('online', () => { updateNet(); syncCatalogue(false); });
  window.addEventListener('offline', updateNet);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (R.name === 'reglages') render(); });

  updateNet(); render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (/^https?:$/.test(location.protocol)) syncCatalogue(false);
}
init();
