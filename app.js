'use strict';

/* ================= Référentiels ================= */
const CATS = {
  pc: { label: 'PC / Poste', defects: [
    'Ne démarre pas', 'Licence logiciel expirée ou absente', 'Logiciel manquant ou pas à jour',
    'Session ou mot de passe inaccessible', 'Écran défectueux', 'Clavier ou souris défectueux / manquant',
    'Chargeur manquant', 'Sacoche manquante ou abîmée', 'Batterie HS', 'Port USB ou Ethernet HS', 'Pas de réseau / Wi-Fi',
    'Lenteur anormale', 'Mise à jour Windows bloquante', 'Dommage physique'] },
  automate: { label: 'Automate', shots: ["l'étiquette du bac", "l'intérieur du bac"], defects: [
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
  air: { label: 'Air comprimé', defects: [
    'Ne démarre pas', 'Ne monte pas en pression', 'Fuite d\'air', 'Tuyau ou raccord manquant', 'Raccord rapide endommagé',
    'Manomètre HS', 'Régulateur de pression HS', 'Cuve à purger', 'Niveau d\'huile bas ou fuite d\'huile','Câble d\'alimentation endommagé', 'Bruit ou vibration anormale'] },
  autre: { label: 'Autre', defects: ['Élément manquant', 'Endommagé', 'Ne fonctionne pas', 'Incomplet'] }
};
const STATES = {
  ok: { label: 'Conforme', cls: 'ok' },
  defaut: { label: 'Défaut', cls: 'warn' },
  hs: { label: 'Hors service', cls: 'bad' },
  manquant: { label: 'Manquant', cls: 'bad' }
};
/* Les étapes d'une formation. Avec passage par le box : prise, début, fin, dépose. Sinon : début, fin. */
const PHASES = {
  prise: { label: 'Prise au box', short: 'Prise', title: 'Prise au box', act: 'la prise au box', qty: 'Quantité prise au box', photoSet: 'photoPrise',
    hint: 'Pointez ce qui sort du box, puis photographiez le rangement dans la caisse du véhicule.' },
  debut: { label: 'Début de formation', short: 'Début', title: 'État des lieux de début', act: 'le début de formation', qty: 'Quantité sortie', photoSet: 'photoDebut',
    hint: 'Quantité, état et photo de chaque matériel au début de la formation.' },
  fin: { label: 'Fin de formation', short: 'Fin', title: 'État des lieux de fin', act: 'la fin de formation', qty: 'Quantité de retour', photoSet: 'photoFin',
    hint: 'Recomptez et photographiez tout ce qui a été sorti au début.' },
  depose: { label: 'Dépose au box', short: 'Dépose', title: 'Dépose au box', act: 'la dépose au box', qty: 'Quantité déposée au box', photoSet: 'photoDepose',
    hint: 'Photographiez le rangement dans la caisse au retour, puis pointez ce qui rentre au box.' }
};
/* Matériel du centre utilisé pendant une formation (option) : deux états des lieux, à la prise et à la fin. */
const CENTRE_PHASES = {
  debut: { label: 'Prise du matériel du centre', short: 'Prise', title: 'État des lieux à la prise', act: 'la prise du matériel du centre', qty: 'Quantité prise', photoSet: 'photoDebut',
    hint: 'Quantité, état et photo de chaque matériel du centre au moment où vous le prenez.' },
  fin: { label: 'Fin d\'utilisation du matériel du centre', short: 'Fin', title: 'État des lieux à la fin', act: 'la fin d\'utilisation', qty: 'Quantité rendue au centre', photoSet: 'photoFin',
    hint: 'Recomptez et photographiez le matériel du centre au moment où vous le rendez.' }
};
const isCentre = s => !!s && s.kind === 'centre';
const phDef = (s, ph) => (isCentre(s) && CENTRE_PHASES[ph]) || PHASES[ph];
const centreOf = s => S.sessions.filter(x => x.parentId === s.id).sort((a, b) => a.createdAt - b.createdAt);
const parentOf = s => (s && s.parentId && S.sessions.find(x => x.id === s.parentId)) || null;
const baseTitle = s => (parentOf(s) || s).title;
/* Photos d'ensemble demandées à une étape, en plus des photos de chaque matériel. */
const PROOFS = {
  prise: [{ key: 'vehicule', pos: 'after', req: 'photoVehicule', label: 'Rangement dans la caisse du véhicule', short: 'Caisse au départ',
    hint: 'Portes ouvertes, tout le chargement visible : on doit voir comment le matériel est rangé et calé.' }],
  depose: [
    { key: 'vehicule', pos: 'before', req: 'photoVehicule', label: 'Rangement dans la caisse au retour', short: 'Caisse au retour',
      hint: 'À faire avant de quitter le lieu de formation, une fois le véhicule rechargé.' },
    { key: 'box', pos: 'after', req: '', label: 'Matériel rangé dans le box', short: 'Box après dépose',
      hint: 'Une fois tout remis à sa place.' }]
};
const RANGEMENT = [
  'Matériel calé, rien ne peut glisser ni basculer',
  'Charges lourdes en bas, matériel fragile au-dessus',
  'PC et écrans protégés (housse ou mallette)',
  'Câbles et petits accessoires regroupés dans leur bac',
  'Portes fermées à clé, rien de visible depuis l\'extérieur'
];
const PHOTO_MAX = 1100; // plus grand côté des photos, en pixels
const DEFAULT_SETTINGS = { org: '', trainer: '', manager: '', managerEmail: '', photoDebut: true, photoFin: true, photoPrise: false, photoDepose: false, photoVehicule: true, defPrise: true, defDepose: true,
  boxPlace: '', vehicle: '', depots: 'Ouest, Centre', seq: 1, catalogueStamp: '',
  subjects: 'Automatisme niveau 1, Automatisme niveau 2, Vue globale, Mécanique, Pneumatique, Hydraulique', brands: 'Siemens, Schneider' };
/* Les stocks (dépôts) entre lesquels le matériel est réparti. La liste se règle dans Réglages. */
const depotList = () => [...new Set(String(S.settings.depots || '').split(',').map(x => x.trim()).filter(Boolean))];
const depotSelect = (name, value, emptyLabel) => `<select id="f-${name}" name="${name}"><option value="">${emptyLabel}</option>${[...new Set([...depotList(), value].filter(Boolean))].map(d => `<option value="${esc(d)}" ${d === value ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>`;

const ICON = {
  scan: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16"/></svg>',
  cam: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  pdf: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h6"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  box: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/></svg>',
  van: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 7h11v9H2zM13 10h4l4 3v3h-8z"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l11 7-11 7z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>'
};
const PHASE_ICON = { prise: 'box', debut: 'play', fin: 'flag', depose: 'box' };
const buzz = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* pas de vibreur */ } };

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

let S = { items: [], sessions: [], transfers: [], moves: [], incidents: [], trash: [], settings: {} };
/* Remet d'aplomb un état chargé (ancienne version, sauvegarde) : listes présentes, réglages complétés. */
function fixState() {
  S.items = S.items || []; S.sessions = (S.sessions || []).map(fixSession);
  S.transfers = S.transfers || []; S.moves = S.moves || []; S.trash = (S.trash || []).filter(x => x && x.item && x.item.id);
  S.incidents = (S.incidents || []).map(i => Object.assign({ status: 'open', photos: [], log: [], items: [] }, i));
  S.settings = Object.assign({}, DEFAULT_SETTINGS, S.settings);
}
let R = { name: 'home' };
let lastRouteKey = '';
function save() {
  return DB.put('kv', 'state', S).catch(() => toast('Enregistrement impossible : le stockage du téléphone est plein ou bloqué.'));
}

/* ================= Modèle ================= */
const newPhase = () => ({ status: 'todo', startedAt: null, doneAt: null, geo: null, signature: null, signer: '', checks: {}, shots: {}, rangement: { checks: [], note: '' } });
const ALL_PHASES = ['prise', 'debut', 'fin', 'depose'];
/* La prise et la dépose au box sont deux options indépendantes : on peut garder le matériel d'une semaine sur l'autre. */
const phasesOf = s => ALL_PHASES.filter(ph => ph === 'prise' ? s.prise : ph === 'depose' ? s.depose : true);
/* Une option se change tant que son étape n'a pas commencé (et, pour la prise, tant que le début non plus). */
/* Une étape est « vide » tant que rien n'y a été saisi : ni état, ni photo. L'avoir simplement ouverte ne compte pas. */
const phaseEmpty = p => !Object.values(p.checks || {}).some(c => c.state || c.at || (c.photos && c.photos.length)) && !Object.values(p.shots || {}).some(a => a.length);
const canToggle = (s, ph) => s.phases[ph].status !== 'done' && phaseEmpty(s.phases[ph])
  && (ph !== 'prise' || (s.phases.debut.status !== 'done' && phaseEmpty(s.phases.debut)));
const usesBox = s => !!(s.prise || s.depose);
const prevPhase = (s, ph) => { const a = phasesOf(s), i = a.indexOf(ph); return i > 0 ? a[i - 1] : null; };
const nextPhase = (s, ph) => { const a = phasesOf(s), i = a.indexOf(ph); return i >= 0 && i < a.length - 1 ? a[i + 1] : null; };
const phaseLocked = (s, ph) => { const pv = prevPhase(s, ph); return pv ? s.phases[pv].status !== 'done' : !s.lines.length; };
const phasePlace = (s, ph) => (ph === 'prise' || ph === 'depose') ? (s.boxPlace || 'Box') : placeOf(s);
/* Complète une formation enregistrée par une ancienne version : étapes et champs ajoutés depuis. */
function fixSession(s) {
  s.phases = s.phases || {}; s.lines = s.lines || [];
  if (s.prise === undefined) s.prise = !!s.box;
  if (s.depose === undefined) s.depose = !!s.box;
  delete s.box;
  for (const ph of ALL_PHASES) {
    const p = s.phases[ph] = s.phases[ph] || newPhase();
    p.checks = p.checks || {}; p.shots = p.shots || {}; p.rangement = p.rangement || { checks: [], note: '' };
  }
  return s;
}
const shotsOf = (p, key) => (p.shots && p.shots[key]) || [];
/* Sans dépose, le matériel reste souvent dans le véhicule : on propose alors (sans l'imposer) la photo de la caisse en fin de formation. */
const PROOF_KEPT = [{ key: 'vehicule', pos: 'after', req: '', label: 'Matériel conservé : rangement dans la caisse du véhicule', short: 'Caisse en fin de formation',
  hint: 'Si le matériel reste dans le véhicule jusqu\'à la prochaine formation.' }];
const proofsOf = (s, ph) => phasesOf(s).includes(ph) && PROOFS[ph] ? PROOFS[ph]
  : ph === 'fin' && !s.depose && (s.prise || String(s.vehicle || '').trim()) ? PROOF_KEPT : [];
const proofRequired = pf => !!(pf.req && S.settings[pf.req]);
function proofIssues(s, ph) {
  const out = [], p = s.phases[ph];
  for (const pf of proofsOf(s, ph)) {
    if (!proofRequired(pf)) continue;
    if (pf.key === 'vehicule' && !String(s.vehicle || '').trim()) out.push('le véhicule utilisé');
    if (!shotsOf(p, pf.key).length) out.push(`la photo « ${pf.label} »`);
  }
  return out;
}
const vehicles = () => [...new Set([S.settings.vehicle, ...S.sessions.map(x => x.vehicle)].map(v => String(v || '').trim()).filter(Boolean))];
/* Un matériel se retrouve par le code de son étiquette, ou à défaut par son numéro de série / de maquette. */
const findByCode = code => { const c = norm(code); return c ? (S.items.find(i => norm(i.code) === c) || S.items.find(i => norm(i.serial) === c) || S.items.find(i => (i.alt || []).some(a => norm(a) === c))) : null; };
/* Dernière liste lue dans catalogue.json : sert à retrouver une fiche supprimée par erreur. */
let CAT_LIST = null;
const catFields = r => {
  const f = { name: String(r.name).trim(), cat: CATS[r.cat] ? r.cat : 'autre', serial: String(r.serial || '').trim(), qty: Math.max(1, parseInt(r.qty, 10) || 1), location: String(r.location || '').trim(), notes: String(r.notes || '').trim(), photo: safePhoto(r.photo) };
  if (r.depot) f.depot = String(r.depot).trim();
  return f;
};
/* Les lignes de formations et de déposes dont la fiche n'existe plus (hors matériel du centre, qui n'a pas de fiche). */
function orphanLines() {
  const have = new Set(S.items.map(i => i.id));
  return [...S.sessions.flatMap(s => s.lines), ...S.transfers.flatMap(x => x.lines)].filter(l => !l.ext && !have.has(l.itemId));
}
/* L'ancien identifiant d'une fiche supprimée, d'après son code : la remettre avec lui retrouve son stock et son historique. */
const orphanId = code => { const c = norm(code), l = c ? orphanLines().find(x => norm(x.code) === c) : null; return l ? l.itemId : null; };
/* Tout ce qui a été supprimé de l'inventaire et peut y revenir : la corbeille, puis ce que le catalogue
   ou d'anciennes formations connaissent encore. */
function lostItems() {
  const ids = new Set(S.items.map(i => i.id)), codes = new Set(S.items.map(i => norm(i.code)).filter(Boolean)), out = [];
  const push = (item, src, at) => {
    const c = norm(item.code);
    if (ids.has(item.id) || (c && codes.has(c))) return;
    ids.add(item.id); if (c) codes.add(c);
    out.push({ item, src, at: at || 0 });
  };
  for (const x of S.trash || []) push(x.item, 'trash', x.at);
  for (const r of CAT_LIST || []) if (r && r.name && r.code) push(Object.assign({ id: orphanId(r.code) || uid(), code: String(r.code).trim() }, catFields(r)), 'cat');
  for (const l of orphanLines()) push({ id: l.itemId, code: l.code || '', name: l.name || 'Matériel sans nom', cat: CATS[l.cat] ? l.cat : 'autre', serial: l.serial || '', qty: Math.max(1, l.qty || 1), location: '', notes: '', photo: '' }, 'line');
  return out;
}
function restoreItem(x) {
  if (S.items.some(i => i.id === x.item.id)) return;
  S.items.push(x.item);
  S.trash = (S.trash || []).filter(a => a.item.id !== x.item.id);
}
function openTrash() {
  const sh = openSheet('<div class="pad stack" id="trash-body"></div>', { onClose: render });
  const body = $('#trash-body', sh);
  const SRC = { trash: x => 'Supprimé le ' + fmtDT(x.at), cat: () => 'Supprimé, encore au catalogue', line: () => 'Supprimé, utilisé dans une formation ou une dépose' };
  const draw = () => {
    const list = lostItems();
    body.innerHTML = `<h2>Matériel supprimé</h2>
      <p class="muted small">Touchez « Remettre » pour le faire revenir dans l'inventaire. Il retrouve sa place dans le stock et son historique.</p>
      ${list.length ? `<div class="list">${list.map(x => `<div class="item"><span class="item-main"><span class="item-name">${esc(x.item.name)}</span><br><span class="item-sub">${esc([x.item.code, SRC[x.src](x)].filter(Boolean).join(' · '))}</span></span>
        <span class="item-side"><button class="btn primary" data-r="${esc(x.item.id)}">Remettre</button></span></div>`).join('')}</div>
        ${list.length > 1 ? `<button class="btn block" data-r="*">Tout remettre (${list.length})</button>` : ''}` : '<div class="banner ok">Rien à remettre : tout votre matériel est dans l\'inventaire.</div>'}
      <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Fermer</button></div>`;
  };
  body.addEventListener('click', e => {
    const b = e.target.closest('[data-r]'); if (!b) return;
    const list = lostItems(), pick = b.dataset.r === '*' ? list : list.filter(x => x.item.id === b.dataset.r);
    if (!pick.length) return;
    pick.forEach(restoreItem); save(); buzz(20);
    toast(pick.length > 1 ? `${pick.length} matériels remis dans l'inventaire.` : `Remis dans l'inventaire : ${pick[0].item.name}.`);
    draw();
  });
  draw();
}
/* Étiquette déjà collée par la société (QR ou code-barres) : on la retient comme code secondaire de la fiche. */
function linkCode(it, code) {
  const c = String(code).trim(); it.alt = it.alt || [];
  if (c && !it.alt.some(a => norm(a) === norm(c))) it.alt.push(c);
  save();
}
/* Fait choisir le matériel auquel rattacher une étiquette inconnue. Renvoie la fiche, 'new' ou null. */
function pickItemFor(code, items, intro, allowNew) {
  return new Promise(resolve => {
    let done = false, q = '';
    const sh = openSheet(`<div class="pad stack"><h2>Étiquette pas encore connue</h2>
      <p class="muted small">${intro}</p><p class="small code-line">${esc(code)}</p>
      <input class="input" id="lk-q" type="search" placeholder="Rechercher un matériel">
      <div class="stack tight" id="lk-list"></div>
      <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Annuler</button>${allowNew ? '<button class="btn" data-l="new">Créer une nouvelle fiche</button>' : ''}</div></div>`,
      { onClose: () => { if (!done) resolve(null); } });
    const draw = () => {
      const nq = norm(q), rows = items.filter(i => !nq || [i.name, i.code, i.serial].some(v => norm(v).includes(nq)))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true })).slice(0, 80);
      $('#lk-list', sh).innerHTML = rows.map(i => `<div class="pick"><button class="pick-main" data-l="${i.id}"><span class="item-name">${esc(i.name)}</span><br><span class="item-sub">${esc([CATS[i.cat] ? CATS[i.cat].label : '', i.code, i.serial ? 'N° ' + i.serial : ''].filter(Boolean).join(' · '))}</span></button></div>`).join('') || '<p class="muted">Aucun résultat.</p>';
    };
    $('#lk-q', sh).addEventListener('input', e => { q = e.target.value; draw(); });
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-l]'); if (!b) return;
      done = true; closeSheet(sh, true);
      resolve(b.dataset.l === 'new' ? 'new' : items.find(i => i.id === b.dataset.l) || null);
    });
    draw();
  });
}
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
/* Quantité attendue à une étape : celle constatée à l'étape précédente, à défaut celle prévue. */
/* Un matériel retiré de la formation ne concerne plus les étapes validées après son retrait. */
const lineGone = (s, ph, l) => !!l.removedAt && (s.phases[ph].status !== 'done' || s.phases[ph].doneAt > l.removedAt);
const goneLabel = l => (l.removedWhy === 'box' ? (l.ext ? 'Rendu au centre' : 'Rendu au dépôt') : 'Retiré de la formation');
function expectedQty(s, ph, l) {
  if (lineGone(s, ph, l)) return 0;
  const a = phasesOf(s); let base = l.qty;
  for (let i = a.indexOf(ph) - 1; i >= 0; i--) { const c = s.phases[a[i]].checks[l.itemId]; if (c && c.qty != null) { base = c.qty; break; } }
  return Math.max(0, base - givenInfo(s, ph, l.itemId).n);
}
/* Ce qui a été remis à un collègue (moins ce qu'il a rendu) entre l'étape précédente et celle-ci :
   ces pièces ont quitté la formation, on ne les attend plus. Renvoie le nombre et le nom des collègues. */
function givenInfo(s, ph, itemId) {
  const a = phasesOf(s), i = a.indexOf(ph), out = { n: 0, who: '' };
  if (i <= 0) return out;
  const from = s.phases[a[i - 1]].doneAt; if (!from) return out;
  const p = s.phases[ph], to = p.status === 'done' && p.doneAt ? p.doneAt : Infinity, names = new Set();
  for (const t of S.transfers) {
    if (t.status !== 'done' || !(t.doneAt > from && t.doneAt <= to)) continue;
    for (const l of t.lines) if (l.itemId === itemId) { out.n += t.dir === 'out' ? l.qty : -l.qty; if (t.dir === 'out') names.add(t.person || 'un collègue'); }
  }
  out.n = Math.max(0, out.n); out.who = [...names].join(', ');
  return out;
}
/* Les formations en cours (commencées, pas terminées) qui contiennent ce matériel. */
const liveSessionsWith = itemIds => S.sessions.filter(s => {
  const a = phasesOf(s);
  return s.phases[a[0]].status === 'done' && s.phases[a[a.length - 1]].status !== 'done' && s.lines.some(l => !l.removedAt && itemIds.includes(l.itemId));
});
function getCheck(s, ph, itemId, create) {
  const p = s.phases[ph];
  if (!p.checks[itemId] && create) {
    const l = s.lines.find(x => x.itemId === itemId);
    // À l'aller la quantité attendue est proposée d'office ; au retour il faut recompter.
    p.checks[itemId] = { qty: (ph === 'prise' || ph === 'debut') && l ? expectedQty(s, ph, l) : null, state: null, defects: [], note: '', photos: [], scannedAt: null, at: null };
  }
  return p.checks[itemId];
}
/* Les photos attendues pour un matériel : une seule en général, plusieurs pour certaines catégories. */
const photosNeeded = cat => (CATS[cat] && CATS[cat].shots) || ['le matériel'];
/* Nombre de fiches (formations et déposes) qui utilisent une photo : une photo de groupe sert à plusieurs matériels. */
function photoRefs(id) {
  let n = 0;
  for (const s of S.sessions) for (const ph of ALL_PHASES) {
    const p = s.phases[ph]; if (!p) continue;
    for (const c of Object.values(p.checks || {})) if ((c.photos || []).includes(id)) n++;
    for (const a of Object.values(p.shots || {})) if (a.includes(id)) n++;
  }
  for (const t of S.transfers) { if ((t.shots || []).includes(id)) n++; for (const l of t.lines) if ((l.photos || []).includes(id)) n++; }
  for (const i of S.incidents) if ((i.photos || []).includes(id)) n++;
  return n;
}
/* Resté dans le camion à cette étape : pas sorti en salle, donc ni photo ni état à relever.
   Se note au début ; à la fin, ce qui n'est jamais sorti reste « dans le camion » sauf indication contraire. */
function vanAt(s, ph, l) {
  if (isCentre(s) || (ph !== 'debut' && ph !== 'fin')) return false;
  const c = s.phases[ph].checks[l.itemId];
  if (c && c.van != null) return !!c.van;
  if (ph === 'fin') { const d = s.phases.debut.checks[l.itemId]; return !!(d && d.van); }
  return false;
}
/* Le matériel encore dans le camion, pour le sortir en cours de formation. */
const vanLines = s => s.lines.filter(l => !l.removedAt && vanAt(s, 'debut', l));
function checkStatus(s, ph, l) {
  const c = s.phases[ph].checks[l.itemId], ps = s.phases[ph];
  if (lineGone(s, ph, l) && (!c || !c.state)) return { kind: 'done', issues: [], c, given: { n: 0, who: '', label: goneLabel(l) } };
  // Ajouté après la validation de cette étape : rien à y contrôler.
  if (l.addedAt && ps.status === 'done' && ps.doneAt < l.addedAt && !c) return { kind: 'done', issues: [], c, late: true };
  // Tout a été remis à un collègue : il n'y a plus rien à contrôler pour ce matériel à cette étape.
  const g = givenInfo(s, ph, l.itemId), pv = prevPhase(s, ph), pc = pv ? s.phases[pv].checks[l.itemId] : null;
  const gone = g.n > 0 ? g : pc && pc.given ? { n: 0, who: pc.given } : null; // remis à cette étape, ou déjà à la précédente
  if (gone && (!c || !c.state) && expectedQty(s, ph, l) === 0) return { kind: 'done', issues: [], c, given: gone };
  if (vanAt(s, ph, l)) return { kind: 'done', issues: [], c, van: true };
  if (!c || (!c.state && !c.photos.length && !c.at)) return { kind: 'todo', issues: [], c };
  const issues = [];
  if (c.qty == null) issues.push('quantité');
  if (!c.state) issues.push('état');
  if ((c.state === 'defaut' || c.state === 'hs') && !c.defects.length && !c.note.trim()) issues.push('défaut à préciser');
  const needPhoto = !!S.settings[PHASES[ph].photoSet];
  const want = photosNeeded(lineInfo(l).cat).length;
  if (needPhoto && c.state !== 'manquant' && c.photos.length < want) issues.push(want > 1 ? `photo ${c.photos.length}/${want}` : 'photo');
  return { kind: issues.length ? 'incomplete' : 'done', issues, c };
}
function phaseProgress(s, ph) {
  return { done: s.lines.filter(l => checkStatus(s, ph, l).kind === 'done').length, total: s.lines.length };
}
function sessStatus(s) {
  const phs = phasesOf(s), i = phs.findIndex(ph => s.phases[ph].status !== 'done');
  if (i < 0) return { label: 'Clôturée', cls: 'ok' };
  if (s.phases[phs[i]].status === 'open') return { label: PHASES[phs[i]].short + ' en cours', cls: 'warn' };
  return i === 0 ? { label: 'À démarrer', cls: 'todo' } : { label: 'En cours', cls: 'info' };
}
/* Avancement global d'une formation, de 0 à 100 : chaque étape pèse autant. */
function sessPercent(s) {
  const phs = phasesOf(s);
  const sum = phs.reduce((t, ph) => { const p = s.phases[ph], pr = phaseProgress(s, ph); return t + (p.status === 'done' ? 1 : pr.total ? pr.done / pr.total * 0.9 : 0); }, 0);
  return Math.round(sum / phs.length * 100);
}
function sessionPhotoIds(s) {
  const ids = [];
  for (const ph of ALL_PHASES) {
    const p = s.phases[ph]; if (!p) continue;
    for (const c of Object.values(p.checks || {})) ids.push(...c.photos);
    for (const a of Object.values(p.shots || {})) ids.push(...a);
  }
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
function openScanner(title, opts) {
  return new Promise(resolve => {
    let stream = null, ended = false, timer = null, detector = null;
    const sh = openSheet(`<div class="cam">
      <div class="cam-view"><video playsinline autoplay muted></video><div class="cam-frame"></div></div>
      <p class="cam-msg">${esc(title || 'Placez le code dans le cadre.')}</p>
      <form class="scan-manual"><input id="scan-code" placeholder="Ou saisir le code / n° de série" autocomplete="off" autocapitalize="characters"><button class="btn" type="submit">OK</button></form>
      <div class="cam-bar"><button class="btn" data-c="cancel">${opts && opts.onCode ? 'Terminé' : 'Annuler'}</button></div></div>`, { full: true, onClose: () => finish(null) });
    const video = $('video', sh), msg = $('.cam-msg', sh);
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
    function finish(r) {
      if (ended) return; ended = true;
      clearTimeout(timer);
      if (stream) stream.getTracks().forEach(t => t.stop());
      if (r && navigator.vibrate) navigator.vibrate(60);
      closeSheet(sh, true); resolve(r);
    }
    /* Un code lu : en mode simple on ferme ; à la chaîne on le traite, on affiche le résultat et on continue. */
    let lastCode = '', lastAt = 0;
    async function hit(v) {
      if (!(opts && opts.onCode)) { finish(v); return true; }
      if (v === lastCode && Date.now() - lastAt < 4000) return false; // la même étiquette est encore dans le cadre
      lastCode = v; lastAt = Date.now();
      if (navigator.vibrate) navigator.vibrate(60);
      const m = await opts.onCode(v);
      if (m && !ended) msg.textContent = m;
      lastAt = Date.now();
      return false;
    }
    async function tick() {
      if (ended) return;
      try {
        if (video.readyState >= 2 && video.videoWidth) {
          if (detector) {
            const found = await detector.detect(video);
            if (found.length && found[0].rawValue && await hit(found[0].rawValue.trim())) return;
          } else if (window.jsQR) {
            const k = Math.min(1, 720 / video.videoWidth);
            cv.width = Math.round(video.videoWidth * k); cv.height = Math.round(video.videoHeight * k);
            ctx.drawImage(video, 0, 0, cv.width, cv.height);
            const d = ctx.getImageData(0, 0, cv.width, cv.height);
            const r = window.jsQR(d.data, d.width, d.height, { inversionAttempts: 'dontInvert' });
            if (r && r.data && await hit(r.data.trim())) return;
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
      if (v) { hit(v); if (opts && opts.onCode) $('#scan-code', sh).value = ''; }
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
  const list = S.sessions.filter(s => !s.parentId).sort((a, b) => (b.dateStart || '').localeCompare(a.dateStart || '') || b.createdAt - a.createdAt);
  if (!list.length) {
    return `<div class="card empty">
      <div class="empty-ico">${ICON.list}</div>
      <h2>Aucune formation pour l'instant</h2>
      <p class="muted">Créez une formation, choisissez le matériel qui sort du box, puis suivez les étapes : prise au box, début, fin et dépose. Le rapport PDF se construit tout seul.</p>
      <button class="btn primary big block" data-act="session-new">Créer une formation</button>
      ${S.items.length ? '' : '<button class="btn ghost block" data-act="demo">Charger un exemple pour essayer</button>'}
    </div>`;
  }
  return `<div class="stack">${list.map(s => {
    const st = sessStatus(s), pct = sessPercent(s);
    const dots = phasesOf(s).map(ph => {
      const p = s.phases[ph], pr = phaseProgress(s, ph);
      return `<span class="dot ${p.status}"><i></i>${phDef(s, ph).short}${p.status === 'open' ? ` ${pr.done}/${pr.total}` : ''}</span>`;
    }).join('');
    return `<a class="card sess stack tight" href="#/f/${s.id}">
      <div class="row between"><div class="card-title grow">${esc(s.title)}</div><span class="chip ${st.cls}">${st.label}</span></div>
      <div class="muted small">${esc([s.subject && s.subject !== s.title ? s.subject : '', s.brand, s.client && !s.title.includes(s.client) ? s.client : '', centreOf(s).length ? 'matériel du centre (externe)' : ''].filter(Boolean).join(' · '))}</div>
      <div class="muted small">${esc([placeOf(s), periodOf(s)].filter(Boolean).join(' · '))}</div>
      <div class="progress slim"><i style="width:${pct}%"></i></div>
      <div class="dots">${dots}<span class="dots-end muted num">${s.lines.length} matériel(s)</span></div>
    </a>`;
  }).join('')}</div>
  <button class="fab" data-act="session-new">+ Nouvelle formation</button>`;
}

function viewSession(s) {
  if (isCentre(s) && typeof viewCentre === 'function') return viewCentre(s);
  const phs = phasesOf(s), first = s.phases[phs[0]], last = s.phases[phs[phs.length - 1]];
  const act = s.lines.filter(l => !l.removedAt), total = act.reduce((a, l) => a + l.qty, 0), has = s.lines.length > 0;
  const noReport = first.status !== 'done', allDone = last.status === 'done';
  const cur = phs.find(ph => s.phases[ph].status !== 'done');
  const st = sessStatus(s), pct = sessPercent(s);
  const step = (n, cls, title, hint, action) => `<div class="step ${cls}"><div class="step-n">${/\bdone\b/.test(cls) ? ICON.check : /\blocked\b/.test(cls) ? ICON.lock : n}</div><div class="grow stack tight">
      <h3>${title}</h3><p class="muted small">${hint}</p>${action || ''}</div></div>`;
  const steps = phs.map((ph, i) => {
    const p = s.phases[ph], pr = phaseProgress(s, ph), locked = phaseLocked(s, ph), pv = prevPhase(s, ph);
    const isCur = ph === cur && !locked;
    const hint = p.status === 'done' ? `Validé le ${fmtDT(p.doneAt)} par ${esc(p.signer)}.`
      : locked && pv ? `Disponible quand l'étape « ${phDef(s, pv).short} » est validée.` : esc(phDef(s, ph).hint);
    const label = p.status === 'done' ? 'Consulter' : p.status === 'open' ? `Continuer (${pr.done}/${pr.total})` : 'Commencer';
    const bar = p.status === 'open' && pr.total ? `<div class="progress slim"><i style="width:${Math.round(pr.done / pr.total * 100)}%"></i></div>` : '';
    // La prise et la dépose se retirent d'un geste tant qu'elles n'ont pas commencé.
    const started = ph === 'depose' && p.status !== 'done' && !canToggle(s, ph); // dépose entamée : annulable en cas d'imprévu
    const skip = (ph === 'prise' || ph === 'depose') && (canToggle(s, ph) || started)
      ? `<button class="btn ghost small block" data-act="phase-skip" data-ph="${ph}">${ph === 'prise' ? 'J\'ai déjà le matériel : pas de prise au box' : started ? 'Changement de planning : annuler cette dépose, je garde le matériel' : 'Je garde le matériel : pas de dépose au box'}</button>` : '';
    return step(i + 2, `${p.status === 'done' ? 'done' : ''} ${locked ? 'locked' : ''} ${isCur ? 'current' : ''}`, phDef(s, ph).title, hint,
      (locked ? '' : bar + `<a class="btn ${isCur ? 'primary' : ''} block" href="#/f/${s.id}/${ph}">${label}</a>`)
        + (ph === 'debut' && p.status === 'done' ? `<button class="btn block" data-act="report" data-scope="debut">${ICON.pdf} PDF de début à envoyer</button>` : '')
        + (ph === 'debut' && p.status === 'done' && s.phases.fin.status === 'todo' && vanLines(s).length ? `<button class="btn block" data-act="van-out">${ICON.van} Sortir du matériel du camion (${vanLines(s).length})</button>` : '') + skip);
  }).join('');
  const addBack = ['prise', 'depose'].filter(ph => !s[ph] && canToggle(s, ph))
    .map(ph => `<button class="btn ghost small" data-act="phase-add" data-ph="${ph}">+ ${ph === 'prise' ? 'Ajouter une prise au box' : 'Ajouter une dépose au box'}</button>`).join('');
  return `<div class="stack">
    <div class="card hero stack tight">
      <div class="row between"><h2 class="grow">${esc(s.title)}</h2><span class="chip ${st.cls}">${st.label}</span></div>
      <div class="progress slim"><i style="width:${pct}%"></i></div>
      <dl class="info">
        ${s.subject ? `<dt>Matière</dt><dd>${esc(s.subject)}</dd>` : ''}
        ${s.brand ? `<dt>Automates</dt><dd>${esc(s.brand)}</dd>` : ''}
        ${s.client ? `<dt>Client</dt><dd>${esc(s.client)}</dd>` : ''}
        <dt>Lieu</dt><dd>${esc(placeOf(s)) || '—'}</dd>
        <dt>Dates</dt><dd>${esc(periodOf(s)) || '—'}</dd>
        ${s.depot ? `<dt>Stock</dt><dd>${esc(s.depot)}</dd>` : ''}
        ${usesBox(s) ? `<dt>Dépôt</dt><dd>${esc(s.boxPlace) || '—'}</dd>` : ''}
        ${usesBox(s) || s.vehicle ? `<dt>Véhicule</dt><dd>${esc(s.vehicle) || '—'}</dd>` : ''}
        <dt>Box</dt><dd>${s.prise && s.depose ? 'Prise et dépose' : s.prise ? 'Prise seule, matériel conservé ensuite' : s.depose ? 'Dépose seule, matériel déjà sorti' : 'Sans passage au box'}</dd>
        <dt>Formateur</dt><dd>${esc(s.trainer) || '—'}</dd>
        <dt>Responsable</dt><dd>${esc([s.manager, s.managerEmail].filter(Boolean).join(' · ')) || '—'}</dd>
      </dl>
      <div class="row"><button class="btn" data-act="session-edit">${s.lines.length ? 'Modifier ou signaler un changement' : 'Modifier'}</button></div>
    </div>
    ${(s.changes || []).length ? `<div class="card stack tight"><h3>Changements en cours de formation</h3>
      <ul class="hist">${[...s.changes].sort((a, b) => b.at - a.at).map(c => `<li><span class="muted num">${fmtDT(c.at)}</span><br><strong>${esc(c.label)} :</strong> ${esc(showVal(c.field, c.from))} → <strong>${esc(showVal(c.field, c.to))}</strong><br><span class="small">« ${esc(c.note)} »</span></li>`).join('')}</ul></div>` : ''}

    <div class="card steps">
      ${step(1, has ? 'done' : 'current', 'Matériel sorti',
        has ? `${act.length} référence(s), ${total} pièce(s) au total.${s.lines.length > act.length ? ` ${s.lines.length - act.length} sortie(s) en cours de route.` : ''}` : 'Choisissez ce qui part en formation.',
        allDone ? '<p class="muted small">Formation terminée : la liste ne change plus.</p>'
          : first.status === 'done' ? '<p class="muted small">La formation a commencé : vous pouvez encore ajouter du matériel ou en retirer.</p><button class="btn block" data-act="pick">Ajouter ou retirer du matériel</button>'
          : `<button class="btn ${has ? '' : 'primary'} block" data-act="pick">${has ? 'Modifier la liste' : 'Choisir le matériel'}</button>`)}
      ${steps}
      ${step(phs.length + 2, `${noReport ? 'locked' : ''} ${allDone ? 'current' : ''}`, 'PDF de fin de formation',
        allDone ? 'Rapport complet (début, fin, écarts, photos), prêt à envoyer au responsable.' : noReport ? 'Disponible après la première étape.' : 'Le rapport complet sera prêt après la dernière étape. Un point intermédiaire est possible.',
        noReport ? '' : `<button class="btn ${allDone ? 'primary' : ''} block" data-act="report">${ICON.pdf} ${allDone ? 'PDF de fin à envoyer' : 'Rapport intermédiaire'}</button>`)}
    </div>
    ${addBack ? `<div class="row center-row">${addBack}</div>` : ''}

    ${typeof centreCard === 'function' ? centreCard(s) : ''}
    ${typeof incSessionCard === 'function' ? incSessionCard(s) : ''}

    <button class="btn danger block" data-act="session-del">Supprimer cette formation</button>
  </div>`;
}

/* Carte des photos d'ensemble d'une étape : rangement dans la caisse du véhicule, box après dépose. */
function proofsHTML(s, ph, pos, ro) {
  const list = proofsOf(s, ph).filter(x => x.pos === pos);
  if (!list.length) return '';
  const p = s.phases[ph];
  return list.map(pf => {
    const ids = shotsOf(p, pf.key), need = proofRequired(pf), isVeh = pf.key === 'vehicule';
    const veh = !isVeh ? '' : ro ? `<p class="small"><span class="muted">Véhicule :</span> <strong>${esc(s.vehicle) || 'non renseigné'}</strong></p>`
      : `<label class="field"><span>Véhicule utilisé</span><input id="veh" list="veh-list" value="${esc(s.vehicle || '')}" placeholder="Ex. Citan AB-123-CD" autocomplete="off" autocapitalize="characters"></label>
         <datalist id="veh-list">${vehicles().map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist>`;
    const rg = p.rangement || { checks: [], note: '' };
    const checklist = !isVeh ? '' : `<div class="stack tight"><span class="label">Rangement vérifié</span>
        ${RANGEMENT.map((t, i) => `<label class="check"><input type="checkbox" data-rang="${i}" ${rg.checks.includes(t) ? 'checked' : ''} ${ro ? 'disabled' : ''}><span>${esc(t)}</span></label>`).join('')}
        ${ro ? (rg.note ? `<p class="muted small">« ${esc(rg.note)} »</p>` : '') : `<input class="input" id="rang-note" value="${esc(rg.note)}" placeholder="Remarque sur le chargement (facultatif)">`}
      </div>`;
    return `<div class="card proof stack">
      <div class="row between"><h3 class="grow row">${isVeh ? ICON.van : ICON.box}<span>${esc(pf.label)}</span></h3><span class="chip ${ids.length ? 'ok' : need ? 'warn' : 'todo'}">${ids.length ? ids.length + ' photo(s)' : need ? 'Photo obligatoire' : 'Facultatif'}</span></div>
      <p class="muted small">${esc(pf.hint)}</p>
      ${veh}
      ${ids.length ? `<div class="thumbs">${ids.map(id => `<button data-act="proof-view" data-key="${pf.key}" data-id="${id}" aria-label="Voir la photo"><img data-photo="${id}" alt="${esc(pf.label)}"></button>`).join('')}</div>` : ''}
      ${ro ? '' : `<button class="btn ${ids.length ? '' : 'primary'} block" data-act="proof-photo" data-key="${pf.key}">${ICON.cam} ${ids.length ? 'Ajouter une photo' : 'Photographier'}</button>`}
      ${checklist}
    </div>`;
  }).join('');
}

let phaseFilter = 'all';
function viewPhase(s, ph) {
  const p = s.phases[ph], ro = p.status === 'done', pr = phaseProgress(s, ph);
  const pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0;
  const data = s.lines.map(l => {
    const st = checkStatus(s, ph, l), exp = expectedQty(s, ph, l), c = st.c;
    return { l, st, exp, bad: !st.van && !!(c && ((c.state && c.state !== 'ok') || (c.qty != null && c.qty !== exp))) };
  });
  const nTodo = data.filter(d => d.st.kind !== 'done').length, nBad = data.filter(d => d.bad).length;
  const f = (phaseFilter === 'todo' && !nTodo) || (phaseFilter === 'bad' && !nBad) ? 'all' : phaseFilter;
  const shown = data.filter(d => f === 'all' || (f === 'todo' ? d.st.kind !== 'done' : d.bad));
  const rows = shown.map(({ l, st, exp, bad }) => {
    const info = lineInfo(l), c = st.c;
    let chips = '';
    const g = st.given || givenInfo(s, ph, l.itemId);
    if (st.given) chips = `<span class="chip info wrap">${esc(g.label || 'Remis à ' + g.who)}</span>`;
    else if (st.van) chips = '<span class="chip info wrap">Resté dans le camion</span>';
    else if (st.late) chips = '<span class="chip todo wrap">Ajouté ensuite</span>';
    else if (st.kind === 'todo') chips = '<span class="chip todo">À faire</span>';
    else {
      if (c.state) chips += `<span class="chip ${STATES[c.state].cls}">${STATES[c.state].label}</span>`;
      if (st.kind === 'incomplete') chips += `<span class="chip warn wrap">Manque : ${esc(st.issues.join(', '))}</span>`;
      if (c.qty != null && c.qty !== exp) chips += `<span class="chip bad num">Écart ${c.qty - exp > 0 ? '+' : ''}${c.qty - exp}</span>`;
    }
    const sub = [CATS[info.cat] ? CATS[info.cat].label : '', info.code, c && c.photos.length ? `${c.photos.length} photo(s)` : '', c && c.scannedAt ? 'scanné' : '', g.n && !st.given ? `${g.n} remis à ${g.who}` : ''].filter(Boolean).join(' · ');
    return `<button class="item ${st.given || st.late || st.van ? 'is-given' : st.kind === 'done' ? (bad ? 'is-bad' : 'is-ok') : st.kind === 'incomplete' ? 'is-part' : ''}" data-act="check" data-id="${l.itemId}">
      <span class="qty-badge">${c && c.qty != null ? c.qty : '–'}/${exp}</span>
      <span class="item-main"><span class="item-name">${esc(info.name)}</span><br><span class="item-sub">${esc(sub)}</span></span>
      <span class="item-side">${chips}</span>
    </button>`;
  }).join('');
  const missing = [nTodo ? `${nTodo} matériel(s) à contrôler` : '', ...proofIssues(s, ph)].filter(Boolean);
  const canBulk = !ro && !S.settings[PHASES[ph].photoSet] && data.some(d => d.st.kind === 'todo');
  const filterBtn = (k, label) => `<button data-act="phase-filter" data-f="${k}" class="${f === k ? 'on' : ''}">${label}</button>`;
  return `<div class="stack">
    ${ro
      ? `<div class="banner ok">Validé le ${fmtDT(p.doneAt)} par ${esc(p.signer)}.<br>${esc(fmtGeo(p.geo))}</div>`
      : `<div class="card stack tight"><div class="geo" data-geo><i></i><span>Recherche de la position…</span></div>
         <p class="muted small">Chaque photo est marquée avec la date, l'heure, la position et le lieu.</p></div>`}
    <div class="card stack tight">
      <div class="row between"><strong class="num">${pr.done} / ${pr.total} contrôlés</strong><span class="muted small">${esc(phasePlace(s, ph))}</span></div>
      <div class="progress"><i style="width:${pct}%"></i></div>
    </div>
    ${proofsHTML(s, ph, 'before', ro)}
    ${s.lines.length > 4 ? `<div class="filters">${filterBtn('all', `Tout (${data.length})`)}${nTodo ? filterBtn('todo', `Reste à faire (${nTodo})`) : ''}${nBad ? filterBtn('bad', `Anomalies (${nBad})`) : ''}</div>` : ''}
    <div class="list">${rows || '<p class="muted pad-s">Rien à afficher avec ce filtre.</p>'}</div>
    ${canBulk ? '<button class="btn block" data-act="phase-bulk">Tout le reste est conforme et complet</button>' : ''}
    ${!ro && ph === 'debut' && !isCentre(s) && nTodo ? `<button class="btn block" data-act="phase-van-rest">${ICON.van} Le reste est resté dans le camion (${nTodo})</button>` : ''}
    ${proofsHTML(s, ph, 'after', ro)}
    ${ro
      ? '<button class="btn ghost block" data-act="phase-reopen">Rouvrir pour corriger</button>'
      : `${missing.length ? `<p class="muted small center">Reste avant de valider : ${esc(missing.join(', '))}.</p>` : '<div class="banner ok center">Tout est contrôlé : vous pouvez valider.</div>'}
         <button class="btn ${missing.length ? '' : 'primary'} big block" data-act="phase-validate">Valider ${phDef(s, ph).act}</button>`}
  </div>
  ${ro || isCentre(s) ? '' : `<button class="fab" data-act="phase-scan">${ICON.scan} Scanner</button>`}`;
}

let invFilter = 'all', invQ = '', invDepot = 'all';
/* Onglet de stock choisi dans l'écran Matériel : 'all' = tous, '' = non classé, sinon le nom du stock. */
const invInDepot = i => invDepot === 'all' || (i.depot || '') === invDepot;
function invListHTML() {
  const q = norm(invQ), stock = typeof stockState === 'function' ? stockState() : null;
  /* Où se trouve le matériel, quand tout n'est pas au box. */
  const where = i => { const x = stock && stock.get(i.id); return !x ? '' : [x.moi ? 'avec moi : ' + x.moi : '', x.lentTotal ? 'transmis : ' + x.lentTotal : '', x.manquant ? 'manquant : ' + x.manquant : ''].filter(Boolean).join(', '); };
  const list = S.items.filter(i => invInDepot(i) && (invFilter === 'all' || i.cat === invFilter) &&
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
        <span class="item-main"><span class="item-name">${esc(i.name)}</span><br><span class="item-sub">${esc([i.code, i.serial ? 'N° ' + i.serial : '', i.depot ? 'Stock ' + i.depot : '', i.location, where(i)].filter(Boolean).join(' · '))}</span></span>
        <span class="qty-badge">${i.qty}</span>
      </button>`).join('')}</div></div>`;
  }).join('');
}
function viewInventory() {
  const depots = depotList(), loose = S.items.some(i => !i.depot);
  if (invDepot !== 'all' && invDepot !== '' && !depots.includes(invDepot)) invDepot = 'all';
  if (invDepot === '' && !loose) invDepot = 'all';
  const tabBtn = (k, label) => `<button data-act="inv-depot" data-d="${esc(k)}" class="${invDepot === k ? 'on' : ''}">${esc(label)} <span class="num">(${S.items.filter(i => k === 'all' || (i.depot || '') === k).length})</span></button>`;
  return `<div class="stack">
    ${depots.length && S.items.length ? `<div class="subtabs">${tabBtn('all', 'Tous')}${depots.map(d => tabBtn(d, d)).join('')}${loose ? tabBtn('', 'Non classé') : ''}</div>` : ''}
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
    ${lostItems().length ? `<button class="btn block" data-act="trash-open">Matériel supprimé (${lostItems().length}) : voir et remettre</button>` : ''}
    <div class="stack" id="inv-list">${invListHTML()}</div>
  </div>
  ${S.items.length ? '<button class="fab" data-act="item-new">+ Ajouter</button>' : ''}`;
}

function viewSettings() {
  const st = S.settings;
  const setField = (label, key, type = 'text', ph = '') =>
    `<label class="field"><span>${label}</span><input id="set-${key}" data-set="${key}" type="${type}" value="${esc(st[key])}" placeholder="${esc(ph)}"></label>`;
  const installed = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  return `<div class="stack">
    <div class="card stack tight">
      <h3>Raccourci sur le téléphone</h3>
      ${installed ? '<p class="small"><span class="chip ok">Installée</span> <span class="muted">l\'application s\'ouvre depuis son icône, comme une application normale.</span></p>'
        : deferredInstall ? '<p class="muted small">Ajoute l\'icône « État Matériel » sur l\'écran d\'accueil : l\'application s\'ouvre alors en plein écran, même sans réseau.</p><button class="btn primary block" data-act="install" id="install-btn">Installer sur l\'écran d\'accueil</button>'
        : ios ? '<p class="muted small">Sur iPhone, ouvrez cette page dans <strong>Safari</strong>, touchez le bouton <strong>Partager</strong> (carré avec une flèche), puis <strong>Sur l\'écran d\'accueil</strong>.</p>'
        : '<p class="muted small">Dans <strong>Chrome</strong>, ouvrez le menu <strong>⋮</strong> en haut à droite, puis touchez <strong>Ajouter à l\'écran d\'accueil</strong> ou <strong>Installer l\'application</strong>.</p>'}
    </div>
    <div class="card stack">
      <h3>Informations du rapport</h3>
      ${setField('Organisme (en-tête du PDF)', 'org', 'text', 'Ex. Centre de formation Automatismes')}
      ${setField('Formateur par défaut', 'trainer')}
      ${setField('Responsable destinataire', 'manager')}
      ${setField('E-mail du responsable', 'managerEmail', 'email', 'responsable@exemple.fr')}
    </div>
    <div class="card stack">
      <h3>Dépôt et véhicule</h3>
      ${setField('Vos stocks, séparés par une virgule', 'depots', 'text', 'Ex. Ouest, Centre')}
      ${setField('Matières proposées, séparées par une virgule', 'subjects', 'text', 'Ex. Automatisme niveau 1, Pneumatique')}
      ${setField('Marques d\'automates proposées, séparées par une virgule', 'brands', 'text', 'Ex. Siemens, Schneider')}
      ${setField('Adresse du dépôt (box) proposée par défaut', 'boxPlace', 'text', 'Ex. nom du box, ville')}
      ${setField('Véhicule proposé par défaut', 'vehicle', 'text', 'Ex. Citan AB-123-CD')}
    </div>
    <div class="card stack">
      <h3>Règles de validation</h3>
      <label class="check"><input id="set-photoVehicule" type="checkbox" data-set="photoVehicule" ${st.photoVehicule ? 'checked' : ''}><span>Photo obligatoire du <strong>rangement dans la caisse du véhicule</strong>, au départ et au retour</span></label>
      <label class="check"><input id="set-photoPrise" type="checkbox" data-set="photoPrise" ${st.photoPrise ? 'checked' : ''}><span>Photo obligatoire pour chaque matériel à la <strong>prise au box</strong></span></label>
      <label class="check"><input id="set-photoDebut" type="checkbox" data-set="photoDebut" ${st.photoDebut ? 'checked' : ''}><span>Photo obligatoire pour chaque matériel au <strong>début</strong> de formation</span></label>
      <label class="check"><input id="set-photoFin" type="checkbox" data-set="photoFin" ${st.photoFin ? 'checked' : ''}><span>Photo obligatoire pour chaque matériel à la <strong>fin</strong> de formation</span></label>
      <label class="check"><input id="set-photoDepose" type="checkbox" data-set="photoDepose" ${st.photoDepose ? 'checked' : ''}><span>Photo obligatoire pour chaque matériel à la <strong>dépose au box</strong></span></label>
      <p class="muted small">La quantité et l'état sont toujours obligatoires. Un matériel déclaré manquant n'a pas besoin de photo.</p>
    </div>
    ${typeof aiSettingsHTML === 'function' ? aiSettingsHTML() : ''}
    <div class="card stack">
      <h3>Données</h3>
      <p class="muted small">Tout est enregistré sur ce téléphone, même sans réseau. Faites une sauvegarde de temps en temps.</p>
      <button class="btn block" data-act="backup">Exporter une sauvegarde</button>
      <label class="btn block">Restaurer une sauvegarde<input id="import-file" type="file" accept="application/json,.json" hidden></label>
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
      if (phasesOf(s).includes(p[2]) && !phaseLocked(s, p[2])) return { name: 'phase', s, ph: p[2] };
      return { name: 'session', s };
    }
  }
  if (p[0] === 't' && p[1]) { const t = S.transfers.find(x => x.id === p[1]); return t ? { name: 'transfer', t } : { name: 'depose' }; }
  if (p[0] === 'i' && p[1]) { const inc = S.incidents.find(x => x.id === p[1]); return inc ? { name: 'incident', inc } : { name: 'incidents' }; }
  if (p[0] === 'incidents') return { name: 'incidents' };
  if (p[0] === 'depose') return { name: 'depose' };
  if (p[0] === 'stock') return { name: 'stock' };
  if (p[0] === 'trajets') return { name: 'trajets' };
  if (p[0] === 'materiel') return { name: 'materiel' };
  if (p[0] === 'reglages') return { name: 'reglages' };
  return { name: 'home' };
}
function render() {
  R = parseRoute();
  let html, title = 'État Matériel', back = null, tab = 'home';
  if (R.name === 'session') { html = viewSession(R.s); title = isCentre(R.s) ? 'Matériel du centre' : 'Formation'; back = isCentre(R.s) && R.s.parentId ? '#/f/' + R.s.parentId : '#/'; }
  else if (R.name === 'phase') {
    const p = R.s.phases[R.ph];
    if (p.status === 'todo') { p.status = 'open'; p.startedAt = Date.now(); save(); }
    html = viewPhase(R.s, R.ph); title = phDef(R.s, R.ph).label; back = '#/f/' + R.s.id;
  }
  else if (R.name === 'stock') { html = viewStock(); title = 'Mon stock'; tab = 'stock'; }
  else if (R.name === 'trajets') { html = viewTrajets(); title = 'Trajets'; tab = 'trajets'; }
  else if (R.name === 'depose') { html = viewDepose(); title = 'Dépose à un collègue'; tab = 'depose'; }
  else if (R.name === 'transfer') { html = viewTransfer(R.t); title = R.t.dir === 'out' ? 'Dépose à un collègue' : 'Réception'; back = '#/depose'; tab = 'depose'; }
  else if (R.name === 'incidents') { html = viewIncidents(); title = 'Incidents'; tab = 'incidents'; }
  else if (R.name === 'incident') { html = viewIncident(R.inc); title = 'Incident'; back = '#/incidents'; tab = 'incidents'; }
  else if (R.name === 'materiel') { html = viewInventory(); title = 'Matériel'; tab = 'materiel'; }
  else if (R.name === 'reglages') { html = viewSettings(); title = 'Réglages'; tab = 'reglages'; back = '#/'; }
  else html = viewHome();

  $('#view').innerHTML = html;
  $('#bar-title').textContent = title;
  const b = $('#bar-back'); b.hidden = !back; if (back) b.setAttribute('href', back);
  $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  // Pastille rouge sur l'onglet Incidents : ce qui reste à traiter.
  const incTabEl = $('#tabs a[data-tab="incidents"]'), incTodo = S.incidents.filter(i => i.status !== 'closed').length;
  if (incTabEl) { if (incTodo) incTabEl.dataset.n = incTodo; else delete incTabEl.dataset.n; }
  $('#bar-set').hidden = R.name === 'reglages';
  const key = location.hash;
  if (key !== lastRouteKey) {
    window.scrollTo(0, 0); lastRouteKey = key; phaseFilter = 'all';
    // Petit fondu à chaque changement d'écran.
    const v = $('#view'); v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter');
  }
  if (R.name === 'phase' || R.name === 'transfer' || R.name === 'incident') hydratePhotos($('#view'));
  if (R.name === 'reglages' && typeof aiRefreshStatus === 'function') aiRefreshStatus();
  // La position est suivie tant qu'un contrôle ou une transmission est en cours de saisie.
  const live = (R.name === 'phase' && R.s.phases[R.ph].status !== 'done') || (R.name === 'transfer' && R.t.status !== 'done')
    || R.name === 'incidents' || (R.name === 'incident' && R.inc.status !== 'closed');
  if (live) { Geo.start(); updateGeo(); } else Geo.stop();
}

/* ================= Formulaires ================= */
/* Ce qu'on suit d'une formation : si l'un de ces points change une fois le matériel sorti, on le note avec un commentaire. */
const TRACKED = [['subject', 'Matière'], ['brand', 'Automates'], ['client', 'Client'], ['title', 'Intitulé'], ['place', 'Lieu'], ['room', 'Salle'], ['dateStart', 'Premier jour'], ['dateEnd', 'Dernier jour']];
const listOf = v => [...new Set(String(v || '').split(',').map(x => x.trim()).filter(Boolean))];
const autoTitle = (subject, client) => [subject, client].filter(Boolean).join(' - ');
const showVal = (k, v) => (k === 'dateStart' || k === 'dateEnd' ? fmtDay(v) : v) || '(vide)';
/* Demande pourquoi la formation change. Renvoie le commentaire, ou null si on annule. */
function askChangeNote(diffs) {
  return new Promise(res => {
    let done = false;
    const sh = openSheet(`<div class="pad stack">
      <h2>Changement en cours de formation</h2>
      <div class="banner info stack tight">${diffs.map(d => `<div><strong>${esc(d.label)} :</strong> ${esc(showVal(d.field, d.from))} → <strong>${esc(showVal(d.field, d.to))}</strong></div>`).join('')}</div>
      <div class="stack tight"><span class="label">Pourquoi ce changement ?</span>
        <div class="tags pick">${['Demande du client', 'Changement de planning', 'Niveau des stagiaires', 'Matériel du client différent', 'Erreur sur la commande'].map(r => `<button type="button" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
        <textarea class="input" id="chg-note" placeholder="Ex. prévu en niveau 1, le client a finalement demandé du niveau 2" style="min-height:96px"></textarea>
      </div>
      <p class="muted small">Ce changement sera noté avec la date et votre commentaire, et repris dans le rapport PDF.</p>
      <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Annuler</button><button class="btn primary" data-ok="1">Enregistrer le changement</button></div>
    </div>`, { onClose: () => { if (!done) res(null); } });
    sh.addEventListener('click', e => {
      const r = e.target.closest('[data-r]'), ok = e.target.closest('[data-ok]'), ta = $('#chg-note', sh);
      if (r) { ta.value = ta.value.trim() ? ta.value.trim() + ' ' + r.dataset.r + '.' : r.dataset.r + '.'; return; }
      if (!ok) return;
      const note = ta.value.trim();
      if (!note) return toast('Écrivez un mot d\'explication, ou touchez une des raisons proposées.');
      done = true; closeSheet(sh, true); res(note);
    });
  });
}
function sessionForm(s) {
  const st = S.settings;
  const v = s || { title: '', subject: '', brand: '', client: '', place: '', room: '', dateStart: today(), dateEnd: today(), trainer: st.trainer, manager: st.manager, managerEmail: st.managerEmail, notes: '', prise: st.defPrise, depose: st.defDepose, boxPlace: st.boxPlace, vehicle: st.vehicle, depot: st.lastDepot || '' };
  const boxCheck = (ph, title, hint) => {
    const fixed = !!s && !canToggle(s, ph);
    return `<label class="check"><input id="f-${ph}" type="checkbox" name="${ph}" ${v[ph] ? 'checked' : ''} ${fixed ? 'disabled' : ''}><span><strong>${title}</strong><br><span class="muted small">${fixed ? 'Non modifiable : cette étape a déjà commencé.' : hint}</span></span></label>`;
  };
  /* Un choix par pastilles, avec une case libre pour « autre ». */
  const chips = (name, label, value, options, other) => `<div class="stack tight"><span class="label">${label}</span>
      <input type="hidden" id="f-${name}" name="${name}" value="${esc(value || '')}">
      <div class="tags pick" data-chips="f-${name}">${options.map(o => `<button type="button" data-act="f-chip" data-v="${esc(o)}" class="${o === value ? 'on' : ''}">${esc(o)}</button>`).join('')}</div>
      <input class="input" data-chip-other="f-${name}" value="${options.includes(value) ? '' : esc(value || '')}" placeholder="${esc(other)}" autocomplete="off">
    </div>`;
  const out = !!s && s.lines.length > 0;
  openSheet(`<form class="pad stack" data-form="session" data-id="${s ? s.id : ''}">
    <h2>${s ? (out ? 'Modifier ou signaler un changement' : 'Modifier la formation') : 'Nouvelle formation'}</h2>
    ${out ? '<div class="banner info small">Le matériel est déjà sorti : si la matière, les automates, le client, le lieu ou les dates changent, l\'appli vous demandera pourquoi et le notera dans le rapport.</div>' : ''}
    ${chips('subject', 'Matière', v.subject || '', listOf(st.subjects), 'Autre matière')}
    ${chips('brand', 'Automates utilisés', v.brand || '', [...listOf(st.brands), 'Siemens et Schneider'], 'Autre marque, ou sans automate')}
    ${field('Client', 'client', v.client || '', { placeholder: 'Ex. nom de l\'entreprise ou du centre' })}
    ${field('Intitulé (facultatif)', 'title', v.title, { placeholder: 'Vide = matière et client' })}
    ${field('Lieu (site, adresse)', 'place', v.place, { required: true, placeholder: 'Ex. Site de Lyon' })}
    ${field('Salle', 'room', v.room, { placeholder: 'Ex. Salle 2' })}
    <div class="two">${field('Premier jour', 'dateStart', v.dateStart, { type: 'date' })}${field('Dernier jour', 'dateEnd', v.dateEnd, { type: 'date' })}</div>
    <div class="subcard stack">
      ${boxCheck('prise', 'Prise au box au départ', 'Pointage de ce qui sort du box et photo du rangement dans la caisse du véhicule. Décochez si vous avez déjà le matériel.')}
      ${boxCheck('depose', 'Dépose au box au retour', 'Photo de la caisse au retour et pointage de ce qui rentre au box. Décochez si vous gardez le matériel pour la semaine suivante.')}
      <label class="field"><span>Stock d'où part le matériel</span>${depotSelect('depot', v.depot || '', 'Tous les stocks')}</label>
      ${field('Adresse du dépôt (box)', 'boxPlace', v.boxPlace || st.boxPlace, { placeholder: 'Ex. nom du box, ville' })}
      <label class="field"><span>Véhicule</span><input id="f-vehicle" name="vehicle" list="f-veh-list" value="${esc(v.vehicle || '')}" placeholder="Ex. Citan AB-123-CD" autocomplete="off"></label>
      <datalist id="f-veh-list">${vehicles().map(x => `<option value="${esc(x)}"></option>`).join('')}</datalist>
    </div>
    ${field('Formateur', 'trainer', v.trainer)}
    ${field('Responsable destinataire du rapport', 'manager', v.manager)}
    ${field('E-mail du responsable', 'managerEmail', v.managerEmail, { type: 'email' })}
    ${field('Remarques', 'notes', v.notes, { type: 'textarea' })}
    <div class="sheet-foot"><button type="button" class="btn ghost" data-act="sheet-close">Annuler</button><button class="btn primary">Enregistrer</button></div>
  </form>`);
}

function itemForm(it, preset = {}) {
  const v = it || { name: '', cat: 'pc', code: preset.code || '', serial: '', qty: 1, location: '', notes: '', depot: invDepot !== 'all' ? invDepot : '' };
  const qr = it ? qrSvg(it.code) : '';
  openSheet(`<form class="pad stack" data-form="item" data-id="${it ? it.id : ''}">
    <h2>${it ? 'Fiche matériel' : 'Nouveau matériel'}</h2>
    ${it ? refPhoto(it.photo) : ''}
    ${field('Désignation', 'name', v.name, { required: true, placeholder: 'Ex. PC portable TIA Portal' })}
    <label class="field"><span>Catégorie</span><select id="f-cat" name="cat">${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${v.cat === k ? 'selected' : ''}>${c.label}</option>`).join('')}</select></label>
    <label class="field"><span>Stock (dépôt) auquel il appartient</span>${depotSelect('depot', v.depot || '', 'Non classé')}</label>
    <div class="two">${field('Quantité', 'qty', v.qty, { type: 'number', inputmode: 'numeric', min: 1 })}${field('N° de série', 'serial', v.serial)}</div>
    ${it ? '' : `<label class="check"><input id="f-split" type="checkbox" name="split" checked><span>Un QR code par appareil : si la quantité dépasse 1, créer une fiche numérotée pour chacun (01, 02, 03…)</span></label>`}
    <div class="stack tight">
      ${field('Code de l\'étiquette (QR ou code-barres)', 'code', v.code, { placeholder: 'Vide = n° de série, sinon code automatique' })}
      <button type="button" class="btn" data-act="item-scan-code">${ICON.scan} Scanner un code existant</button>
    </div>
    ${it && it.alt && it.alt.length ? `<div class="stack tight"><span class="label">Étiquettes de la société associées</span>
      ${it.alt.map((a, i) => `<div class="where"><span class="small code-line">${esc(a)}</span><button type="button" class="btn small" data-act="alt-del" data-id="${it.id}" data-i="${i}">Dissocier</button></div>`).join('')}</div>` : ''}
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
  async session(fd, form) {
    const data = {};
    for (const k of ['title', 'subject', 'brand', 'client', 'place', 'room', 'dateStart', 'dateEnd', 'trainer', 'manager', 'managerEmail', 'notes', 'boxPlace', 'vehicle', 'depot']) data[k] = String(fd.get(k) || '').trim();
    if (data.dateEnd && data.dateStart && data.dateEnd < data.dateStart) data.dateEnd = data.dateStart;
    let s = S.sessions.find(x => x.id === form.dataset.id);
    // L'intitulé suit la matière et le client tant qu'on ne l'a pas écrit soi-même.
    const wasAuto = !s || !s.title || s.title === autoTitle(s.subject, s.client);
    if (!data.title || (s && data.title === s.title && wasAuto)) data.title = autoTitle(data.subject, data.client) || data.title || 'Formation';
    // Une étape déjà commencée ne peut plus être retirée ni ajoutée (case grisée, donc absente du formulaire).
    for (const ph of ['prise', 'depose']) data[ph] = s && !canToggle(s, ph) ? !!s[ph] : !!fd.get(ph);
    // Matériel déjà sorti : un changement de matière, d'automates, de client, de lieu ou de dates est noté avec son explication.
    if (s && s.lines.length) {
      const diffs = TRACKED.filter(([k]) => (s[k] || '') !== (data[k] || '')).map(([k, label]) => ({ field: k, label, from: s[k] || '', to: data[k] || '' }));
      const real = diffs.filter(d => d.field !== 'title' || diffs.length === 1); // l'intitulé seul compte ; sinon il suit le reste
      if (real.length) {
        const note = await askChangeNote(real);
        if (note == null) return;
        const at = Date.now();
        s.changes = s.changes || [];
        for (const d of real) s.changes.push(Object.assign({ at, note }, d));
      }
    }
    if (data.boxPlace && !S.settings.boxPlace) S.settings.boxPlace = data.boxPlace;
    if (data.vehicle && !S.settings.vehicle) S.settings.vehicle = data.vehicle;
    if (data.depot) S.settings.lastDepot = data.depot;
    if (!s) { S.settings.defPrise = data.prise; S.settings.defDepose = data.depose; } // proposé d'office la prochaine fois
    if (s) {
      Object.assign(s, data);
      for (const c of centreOf(s)) Object.assign(c, { title: 'Matériel du centre - ' + data.title, subject: data.subject, brand: data.brand, client: data.client, place: data.place, room: data.room, trainer: data.trainer, manager: data.manager, managerEmail: data.managerEmail });
    }
    else { s = fixSession(Object.assign({ id: uid(), createdAt: Date.now(), lines: [], phases: {} }, data)); S.sessions.push(s); }
    save(); closeSheet(form.closest('.sheet-wrap'), true);
    if (location.hash === '#/f/' + s.id) render(); else location.hash = '#/f/' + s.id;
  },
  item(fd, form) {
    const name = String(fd.get('name') || '').trim();
    if (!name) return toast('Indiquez la désignation.');
    const qty = Math.max(1, parseInt(fd.get('qty'), 10) || 1);
    const code = String(fd.get('code') || '').trim();
    const data = { name, cat: fd.get('cat'), depot: String(fd.get('depot') || '').trim(), serial: String(fd.get('serial') || '').trim(), location: String(fd.get('location') || '').trim(), notes: String(fd.get('notes') || '').trim() };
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
/* Après la fin de formation : le matériel repart au box, ou reste avec le formateur pour la suite. */
function askAfterFin(s) {
  hideToast();
  const sh = openSheet(`<div class="pad stack">
    <h2>Fin de formation validée</h2>
    <p class="muted small">Que devient le matériel ? Vous pourrez encore changer d'avis tant que la dépose n'est pas commencée.</p>
    <button class="btn primary block" data-k="drop">Je le dépose au box</button>
    <button class="btn block" data-k="keep">Je le garde pour la semaine suivante</button>
    <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Je ne sais pas encore</button></div>
  </div>`);
  sh.addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    closeSheet(sh, true);
    if (b.dataset.k === 'keep' && canToggle(s, 'depose')) {
      s.depose = false; Object.assign(s.phases.depose, { status: 'todo', startedAt: null }); save(); render();
      toast('Formation clôturée sans dépose : le matériel reste avec vous. En cas de changement, « Ajouter une dépose au box » la remet.', 6000);
      setTimeout(() => { if (typeof makeReport === 'function' && R.name === 'session' && R.s === s) makeReport(s, ''); }, 700);
    } else toast('L\'étape « Dépose au box » vous attend sur cette formation.', 4000);
  });
}

/* Où va le matériel qu'on retire d'une formation déjà commencée. Renvoie 'box', 'keep' ou '' (annulé). */
function askRemoval(n) {
  return new Promise(res => {
    let done = false;
    const sh = openSheet(`<div class="pad stack"><h2>${n} matériel(s) quittent la formation</h2>
      <p class="muted small">Où vont-ils ? Le stock sera mis à jour, et le rapport gardera la trace de ce qui a déjà été contrôlé.</p>
      <button class="btn primary block" data-w="box">Rendus au dépôt</button>
      <button class="btn block" data-w="keep">Je les garde avec moi (autre formation)</button>
      <p class="muted small">Pour du matériel laissé à un collègue, annulez et passez par l'onglet Dépose : il sera retiré d'ici tout seul.</p>
      <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Annuler</button></div></div>`, { onClose: () => { if (!done) res(''); } });
    sh.addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (!b) return; done = true; closeSheet(sh, true); res(b.dataset.w); });
  });
}
function openPicker(s) {
  // Formation déjà commencée : on ajoute ou on retire, sans toucher à ce qui a été contrôlé.
  const live = s.phases[phasesOf(s)[0]].status === 'done';
  const active = s.lines.filter(l => !l.removedAt);
  const draft = new Map(active.map(l => [l.itemId, l.qty]));
  const fixed = new Set(live ? active.map(l => l.itemId) : []);
  // Le matériel gardé d'une semaine sur l'autre : proposé d'un geste pour la formation suivante.
  // C'est aussi le premier onglet proposé : on reprend ce qu'on a sous la main plutôt que de le rechercher dans tout le stock.
  const withMe = new Map(!isCentre(s) && typeof stockState === 'function' ? [...stockState().values()].filter(x => x.moi > 0).map(x => [x.item.id, x.moi]) : []);
  const mineLeft = () => S.items.filter(i => withMe.has(i.id) && !draft.has(i.id));
  // L'étape qui recevra les photos prises ici : la première pas encore validée (début, ou prise au box).
  const phTarget = phasesOf(s).find(ph => s.phases[ph].status !== 'done') || null;
  const depots = depotList();
  let q = '', cat = 'all', dep = !live && withMe.size ? 'moi' : depots.includes(s.depot) ? s.depot : depots.includes(S.settings.lastDepot) ? S.settings.lastDepot : 'all';
  const photos = [];     // photos de groupe prises ici : { id, data, items:Set }
  let cur = null;        // photo en cours d'attribution à la main
  let saved = false;
  const sh = openSheet(`<div class="pad stack">
    <h2>${isCentre(s) ? 'Matériel du centre utilisé' : live ? 'Matériel en cours de formation' : 'Matériel sorti'}</h2>
    <p class="muted small">${live ? 'Cochez ce que vous ajoutez, décochez ce qui quitte la formation. Ce qui a déjà été contrôlé reste dans le rapport.' : (withMe.size ? 'L\'onglet « Avec moi » montre ce que vous avez déjà : reprenez-le d\'abord. ' : '') + 'Choisissez le stock, puis cochez le matériel, scannez-le ou photographiez ses étiquettes.'}</p>
    <div class="subtabs" id="pick-dep"></div>
    <div class="actions">
      <button class="btn" data-p="scan">${ICON.scan} Scanner à la chaîne</button>
      <button class="btn" data-p="photo">${ICON.cam} Photo du matériel</button>
    </div>
    <div id="pick-photo"></div>
    <input class="input" id="pick-q" type="search" placeholder="Rechercher un nom, un code, un numéro">
    <div class="filters" id="pick-cat"></div>
    <div id="pick-mine"></div>
    <div class="stack tight" id="pick-list"></div>
    <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Annuler</button><button class="btn primary" data-p="save"></button></div>
  </div>`, { onClose: () => { if (!saved) cleanup(); } });
  Geo.start(); // les photos prises ici sont marquées comme les autres : date, heure, position
  /* Abandon : les photos prises pendant ce choix ne servent plus à rien. */
  async function cleanup() {
    for (const p of photos) await DB.del('photos', p.id).catch(() => {});
    render();
  }
  const inDep = i => dep === 'all' || (dep === 'sel' ? draft.has(i.id) : dep === 'moi' ? withMe.has(i.id) : (i.depot || '') === dep);
  const anyDep = () => dep === 'all' || dep === 'sel' || dep === 'moi';
  const add = (item, qty) => { if (!draft.has(item.id)) draft.set(item.id, qty == null ? item.qty : qty); if (cur) cur.items.add(item.id); };
  const draw = () => {
    const nq = norm(q), pool = S.items.filter(inDep);
    const cats = Object.keys(CATS).filter(k => pool.some(i => i.cat === k));
    if (cat !== 'all' && !cats.includes(cat)) cat = 'all';
    const tab = (k, label, n) => `<button data-p="dep" data-d="${esc(k)}" class="${dep === k ? 'on' : ''}">${esc(label)} <span class="num">(${n})</span></button>`;
    const left = mineLeft().length;
    $('#pick-mine', sh).innerHTML = left ? `<button class="btn ${dep === 'moi' ? 'primary' : ''} block" data-p="mine">Prendre tout ce que j'ai avec moi (${left})</button>` : '';
    $('#pick-dep', sh).innerHTML = (withMe.size ? tab('moi', 'Avec moi', withMe.size) : '') + tab('all', 'Tous', S.items.length) + depots.map(d => tab(d, d, S.items.filter(i => i.depot === d).length)).join('') + tab('sel', 'Choisis', draft.size);
    $('#pick-cat', sh).innerHTML = cats.length > 1 ? [['all', 'Tout'], ...cats.map(k => [k, CATS[k].label])].map(([k, l]) => `<button data-p="cat" data-c="${k}" class="${cat === k ? 'on' : ''}">${l}</button>`).join('') : '';
    $('#pick-photo', sh).innerHTML = cur ? `<div class="banner info stack tight"><div class="row"><img class="thumb" src="${cur.data}" alt="Photo prise"><span class="grow small"><strong>Photo prise.</strong> Cochez les matériels visibles dessus : ${cur.items.size} coché(s). Elle servira de photo de ${phTarget ? phDef(s, phTarget).short.toLowerCase() : 'référence'} pour chacun.</span></div>
        <button class="btn block" data-p="photo-end">J'ai coché tout ce qui est sur la photo</button></div>`
      : photos.length ? `<p class="muted small">${photos.length} photo(s) prise(s), rattachée(s) à ${new Set(photos.flatMap(p => [...p.items])).size} matériel(s).</p>` : '';
    const items = pool.filter(i => (cat === 'all' || i.cat === cat) && (!nq || [i.name, i.code, i.serial].some(v => norm(v).includes(nq))))
      .sort((a, b) => (fixed.has(b.id) - fixed.has(a.id)) || (withMe.has(b.id) - withMe.has(a.id)) || a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name, 'fr', { numeric: true }));
    $('#pick-list', sh).innerHTML = S.items.length ? (items.map(i => {
      const on = draft.has(i.id), kept = fixed.has(i.id), shot = photos.some(p => p.items.has(i.id));
      const side = !on ? (kept ? '<span class="chip warn">Sera retiré</span>' : '')
        : kept ? '<span class="chip ok">Dans la formation</span>'
        : `<span class="stepper sm"><button data-p="minus" data-id="${i.id}" aria-label="Moins">−</button><span>${draft.get(i.id)}</span><button data-p="plus" data-id="${i.id}" aria-label="Plus">+</button></span>`;
      return `<div class="pick ${on ? 'on' : ''}">
        <button class="pick-main" data-p="toggle" data-id="${i.id}"><span class="item-name">${esc(i.name)}</span><br><span class="item-sub">${withMe.has(i.id) ? '<strong>Avec moi</strong> · ' : ''}${esc([CATS[i.cat].label, i.code, i.depot ? 'Stock ' + i.depot : '', shot ? 'photo prise' : ''].filter(Boolean).join(' · '))}</span></button>
        ${side}
      </div>`;
    }).join('') || `<p class="muted pad-s">${dep === 'sel' ? 'Rien de choisi pour l\'instant.' : dep === 'moi' ? 'Rien d\'autre avec vous ne correspond.' : 'Aucun matériel ici.'}</p>`)
      : '<p class="banner info">Aucun matériel enregistré. Ajoutez-en d\'abord dans l\'onglet Matériel.</p>';
    $('[data-p="save"]', sh).textContent = `Enregistrer (${draft.size})`;
  };
  $('#pick-q', sh).addEventListener('input', e => { q = e.target.value; draw(); });
  sh.addEventListener('click', async e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    const id = b.dataset.id, it = S.items.find(i => i.id === id);
    switch (b.dataset.p) {
      case 'dep': dep = b.dataset.d; if (!anyDep()) { S.settings.lastDepot = dep; save(); } break;
      case 'cat': cat = b.dataset.c; break;
      case 'toggle': {
        const old = active.find(l => l.itemId === id);
        if (draft.has(id)) { draft.delete(id); photos.forEach(p => p.items.delete(id)); } else add(it, old ? old.qty : withMe.get(id) || it.qty);
        break;
      }
      case 'minus': draft.get(id) <= 1 ? draft.delete(id) : draft.set(id, draft.get(id) - 1); break;
      case 'plus': draft.set(id, draft.get(id) + 1); break;
      case 'mine':
        { const list = mineLeft(); for (const i of list) add(i, withMe.get(i.id)); toast(`${list.length} matériel(s) repris de ce que vous avez avec vous.`); }
        break;
      case 'scan': {
        // Scan à la chaîne : chaque étiquette lue ajoute son matériel, le scanner reste ouvert.
        let n = 0;
        await openScanner('Passez les étiquettes une à une devant la caméra.', { onCode: async code => {
          let f = findByCode(code);
          if (!f) {
            const pick = await pickItemFor(code, S.items.filter(i => anyDep() || (i.depot || '') === dep), 'Touchez le matériel sur lequel cette étiquette est collée : elle sera reconnue toute seule ensuite.');
            if (!pick) return 'Étiquette ignorée. Passez la suivante.';
            linkCode(pick, code); f = pick;
          }
          const was = draft.has(f.id); add(f); if (!was) n++;
          draw();
          return `${was ? 'Déjà dans la liste' : 'Ajouté'} : ${f.name} (${draft.size} au total)`;
        } });
        if (n) toast(`${n} matériel(s) ajouté(s) au scan.`);
        break;
      }
      case 'photo': {
        const shot = await openCamera((at, geo, kind) => [
          fmtDTs(at) + (kind === 'import' ? ' (photo importée)' : ''),
          geo ? 'GPS ' + fmtGeo(geo) : 'GPS indisponible',
          (phTarget ? phasePlace(s, phTarget) : placeOf(s)) || 'Lieu non renseigné',
          `Matériel sorti - ${s.title}`
        ]);
        if (!shot) return;
        const pid = uid(), p = { id: pid, data: shot.data, items: new Set() };
        try { await DB.put('photos', pid, Object.assign({ id: pid, sid: s.id, ph: phTarget || '', group: true }, shot)); }
        catch (err) { return toast('Photo non enregistrée : le stockage du téléphone est plein.'); }
        photos.push(p);
        // Avec la clé d'analyse, l'IA lit les étiquettes et propose les matériels ; sinon on les coche à la main.
        const pool = S.items.filter(i => anyDep() || (i.depot || '') === dep);
        const res = typeof aiIdentify === 'function' ? await aiIdentify(shot.data, pool) : 'manual';
        if (res === 'manual') { cur = p; toast('Cochez maintenant les matériels visibles sur la photo.', 4500); }
        else if (res && res.length) { for (const iid of res) { const item = S.items.find(i => i.id === iid); if (item) { add(item); p.items.add(iid); } } toast(`${res.length} matériel(s) ajouté(s) depuis la photo.`); }
        else { cur = p; } // rien de validé : on peut encore cocher à la main
        break;
      }
      case 'photo-end':
        if (cur && !cur.items.size) { await DB.del('photos', cur.id).catch(() => {}); photos.splice(photos.indexOf(cur), 1); }
        cur = null; break;
      case 'save': {
        const now = Date.now(), leaving = active.filter(l => !draft.has(l.itemId));
        let why = '';
        if (live && leaving.length) { why = await askRemoval(leaving.length); if (!why) return; }
        const next = [];
        for (const l of s.lines) {
          if (l.removedAt) {            // déjà sorti : on le remet seulement s'il a été recoché
            if (draft.has(l.itemId)) { delete l.removedAt; delete l.removedWhy; l.addedAt = now; l.qty = draft.get(l.itemId); }
            next.push(l);
          } else if (draft.has(l.itemId)) {
            if (!fixed.has(l.itemId)) l.qty = draft.get(l.itemId);
            next.push(l);
          } else if (live) { l.removedAt = now; l.removedWhy = why; next.push(l); } // garde la trace de ce qui a été contrôlé
        }
        for (const [itemId, qty] of draft) {
          if (s.lines.some(l => l.itemId === itemId)) continue;
          const item = S.items.find(i => i.id === itemId);
          if (item) next.push(Object.assign(makeLine(item, qty), { at: now }, live ? { addedAt: now } : {}));
        }
        s.lines = next;
        if (!s.depot && depots.includes(dep)) s.depot = dep;
        // Les quantités prévues ont pu changer : on réaligne les contrôles de départ non encore saisis.
        for (const ph of ['prise', 'debut']) for (const l of s.lines) { const c = s.phases[ph].checks[l.itemId]; if (c && !c.at) c.qty = expectedQty(s, ph, l); }
        // D'une pierre deux coups : la photo de groupe devient la photo de l'étape pour chaque matériel qu'elle montre.
        let linked = 0;
        for (const p of photos) {
          const ids = phTarget ? [...p.items].filter(iid => draft.has(iid)) : [];
          if (!ids.length) { await DB.del('photos', p.id).catch(() => {}); continue; }
          for (const iid of ids) { const c = getCheck(s, phTarget, iid, true); if (!c.photos.includes(p.id)) { c.photos.push(p.id); linked++; } }
        }
        saved = true; save(); closeSheet(sh, true); render();
        if (linked) toast(`Liste enregistrée. La photo sert déjà de photo de ${phDef(s, phTarget).short.toLowerCase()} pour ${linked} matériel(s).`, 5000);
        else if (live) toast('Liste mise à jour : le stock et les étapes suivantes en tiennent compte.', 4000);
        else toast(`${draft.size} matériel(s) sorti(s) : ils sont dès maintenant dans votre stock « Avec moi ».`, 4500);
        return;
      }
    }
    draw();
  });
  draw();
}

/* ================= Fiche de contrôle d'un matériel ================= */
function openCheck(s, ph, startId, opts = {}) {
  // opts.late : matériel sorti du camion après la validation du début, on fait alors son état des lieux à part.
  const p = s.phases[ph], ro = p.status === 'done' && !opts.late, pv = prevPhase(s, ph);
  const blank = { qty: null, state: null, defects: [], note: '', photos: [], scannedAt: null };
  let itemId, l, c, info, exp, before;
  const load = id => {
    const line = s.lines.find(x => x.itemId === id); if (!line) return false;
    itemId = id; l = line;
    c = getCheck(s, ph, id, !ro) || blank;
    info = lineInfo(l); exp = expectedQty(s, ph, l);
    before = pv ? (s.phases[pv].checks[id] || null) : null;
    return true;
  };
  if (!load(startId)) return;
  const sh = openSheet('<div class="pad stack" id="check-body"></div>', { onClose: () => {
    // Sorti du camion mais fiche laissée incomplète : il reste noté « dans le camion », on reprendra plus tard.
    if (opts.late && c && c.van === false && checkStatus(s, ph, l).kind !== 'done') { c.van = true; delete c.outAt; save(); toast('Fiche incomplète : ce matériel reste noté « dans le camion ». Reprenez quand vous voulez.', 5000); }
    render();
  } });
  const body = $('#check-body', sh), scroller = body.parentElement;
  const touch = () => { c.at = Date.now(); save(); };
  const dis = ro ? 'disabled' : '';
  /* Le matériel suivant : en consultation celui d'après, sinon le prochain qui reste à contrôler. */
  const nextId = () => {
    if (opts.late) return null;
    const i = s.lines.findIndex(x => x.itemId === itemId);
    const n = ro ? s.lines[i + 1] : [...s.lines.slice(i + 1), ...s.lines.slice(0, i)].find(x => checkStatus(s, ph, x).kind !== 'done');
    return n ? n.itemId : null;
  };
  const draw = keepScroll => {
    const top = keepScroll === false ? 0 : scroller.scrollTop;
    const known = CATS[info.cat] ? CATS[info.cat].defects : CATS.autre.defects;
    const tags = [...known, ...c.defects.filter(d => !known.includes(d))];
    const showDefects = c.state === 'defaut' || c.state === 'hs';
    const st = checkStatus(s, ph, l), nxt = nextId(), g = givenInfo(s, ph, itemId), want = photosNeeded(info.cat);
    const pos = s.lines.findIndex(x => x.itemId === itemId) + 1;
    const expWord = pv ? phDef(s, pv).short.toLowerCase() : 'prévu';
    body.innerHTML = `
      <div class="stack tight">
        <div class="row between"><span class="chip info">${phDef(s, ph).label}</span><span class="muted small num">${pos} / ${s.lines.length}</span></div>
        <h2>${esc(info.name)}</h2>
        <p class="muted small">${esc([CATS[info.cat] ? CATS[info.cat].label : '', info.code, info.serial ? 'N° ' + info.serial : ''].filter(Boolean).join(' · '))}</p>
        <div class="row">
          ${c.scannedAt ? `<span class="chip ok">Étiquette scannée à ${fmtTime(c.scannedAt)}</span>` : (ro || st.van ? '' : `<button class="btn" data-k="scan">${ICON.scan} Scanner l'étiquette</button>`)}
        </div>
      </div>
      ${refPhoto(info.photo)}
      ${st.given && st.given.label ? `<div class="banner info"><strong>${esc(st.given.label)}</strong> le ${fmtDT(l.removedAt)} : ce matériel a quitté la formation, il n'y a plus rien à contrôler ici.</div>` : ''}
      ${g.n ? `<div class="banner info"><strong>${g.n} pièce(s) remise(s) à ${esc(g.who)}</strong> depuis l'étape précédente. ${exp ? `Il en reste ${exp} à contrôler.` : `Il n'y a plus rien à contrôler ici : ce matériel a quitté la formation.`}</div>` : ''}
      ${st.van ? `<div class="banner info stack tight" id="ck-van"><div><strong>Resté dans le camion.</strong> Pas sorti en salle : ni photo ni état à relever à cette étape.</div>
        ${ro ? '' : `<button class="btn block" data-k="van-off">${opts.late ? 'Je le sors du camion maintenant' : 'Finalement il est sorti : faire son état des lieux'}</button>`}</div>`
        : opts.late ? `<div class="banner info small">Sorti du camion en cours de formation${c.outAt ? ', le ' + fmtDT(c.outAt) : ''} : faites son état des lieux maintenant.</div>`
        : !ro && !isCentre(s) && (ph === 'debut' || (ph === 'fin' && (s.phases.debut.checks[itemId] || {}).van)) ? `<button class="btn block" data-k="van-on">${ICON.van} Resté dans le camion (pas sorti)</button>` : ''}
      ${before ? `<div class="banner info stack tight"><div><strong>Constaté à l'étape « ${phDef(s, pv).short} » :</strong> ${before.van ? 'resté dans le camion' : before.state ? STATES[before.state].label : 'non renseigné'}, quantité ${before.qty != null ? before.qty : '–'}${before.defects.length ? '<br>' + esc(before.defects.join(' ; ')) : ''}${before.note ? '<br>« ' + esc(before.note) + ' »' : ''}</div>
        ${!ro && before.state && !before.van ? '<button class="btn block" data-k="same">Rien n\'a changé : même état, même quantité</button>' : ''}</div>` : ''}

      <div class="stack tight">
        <span class="label">${ph === 'debut' && s.prise ? 'Quantité arrivée en formation' : phDef(s, ph).qty} <span class="num">(${expWord} : ${exp})</span></span>
        <div class="row">
          <span class="stepper"><button data-k="minus" ${dis} aria-label="Moins">−</button><input id="ck-qty" type="number" inputmode="numeric" min="0" value="${c.qty != null ? c.qty : ''}" placeholder="–" ${dis} aria-label="Quantité"><button data-k="plus" ${dis} aria-label="Plus">+</button></span>
          ${!ro && c.qty !== exp ? `<button class="btn" data-k="all">Tout est là (${exp})</button>` : ''}
        </div>
        ${c.qty != null && c.qty !== exp ? `<span class="chip bad num">Écart de ${c.qty - exp > 0 ? '+' : ''}${c.qty - exp} par rapport à ${pv ? `l'étape « ${phDef(s, pv).short} »` : 'ce qui était prévu'}</span>` : ''}
      </div>

      <div class="stack tight">
        <span class="label">État</span>
        <div class="seg">${Object.entries(STATES).map(([k, v]) => `<button data-k="state" data-v="${k}" class="${v.cls} ${c.state === k ? 'on' : ''}" ${dis}>${v.label}</button>`).join('')}</div>
      </div>

      ${showDefects ? `<div class="stack tight">
        <span class="label">Défauts constatés</span>
        <div class="tags">${tags.map(d => `<button data-k="defect" data-v="${esc(d)}" class="${c.defects.includes(d) ? 'on' : ''}" ${dis}>${esc(d)}</button>`).join('')}</div>
        ${ro ? '' : `<div class="row"><input class="input grow" id="ck-other" placeholder="Autre défaut"><button class="btn" data-k="add-defect">Ajouter</button></div>
        ${before && before.defects.length ? '<button class="btn" data-k="copy">Reprendre les défauts déjà constatés</button>' : ''}`}
      </div>` : ''}

      <label class="field"><span>Commentaire</span><textarea id="ck-note" placeholder="Précisions utiles pour le responsable" ${dis}>${esc(c.note)}</textarea></label>

      <div class="stack tight">
        <span class="label">Photos (${c.photos.length}${want.length > 1 ? ' / ' + want.length : ''})</span>
        ${want.length > 1 ? `<p class="muted small">${want.length} photos demandées : ${esc(want.join(', puis '))}.</p>` : ''}
        ${c.photos.length ? `<div class="thumbs">${c.photos.map(id => `<button data-k="view" data-v="${id}" aria-label="Voir la photo"><img data-photo="${id}" alt="Photo du matériel"></button>`).join('')}</div>` : ''}
        ${ro ? '' : `<button class="btn ${c.photos.length < want.length && S.settings[PHASES[ph].photoSet] && c.state !== 'manquant' ? 'primary' : ''} block" data-k="photo">${ICON.cam} ${c.photos.length < want.length ? esc('Photographier ' + want[c.photos.length]) : 'Ajouter une photo'}</button>`}
        ${ro ? '' : `<button class="btn ai block" data-k="ai">${ICON.eye} Détecter les défauts visibles</button>
          <p class="muted small center">${c.photos.length ? 'L\'IA examine les photos de cette fiche et propose les défauts ; vous validez.' : 'Photographiez le matériel en entier : l\'IA propose les défauts visibles, vous validez.'}</p>`}
        ${c.ai ? `<p class="small muted center">Analyse du ${fmtDT(c.ai.at)} : ${c.ai.accepted.length} défaut(s) validé(s) sur ${c.ai.proposed.length} proposé(s).</p>` : ''}
      </div>

      ${ro ? '' : st.kind === 'done' ? '<div class="banner ok center">Fiche complète.</div>'
        : st.kind === 'incomplete' ? `<div class="banner warn center">Il manque : ${esc(st.issues.join(', '))}.</div>` : ''}
      <div class="sheet-foot">
        ${nxt ? `<button class="btn ghost" data-k="done">Fermer</button><button class="btn primary" data-k="next">Suivant ›</button>`
              : '<button class="btn primary" data-k="done">Terminé</button>'}
      </div>`;
    // Resté dans le camion : rien à saisir, on ne garde que l'en-tête, le bandeau et les boutons du bas.
    if (st.van) [...body.children].forEach((el, i) => { if (i && el.id !== 'ck-van' && !el.classList.contains('sheet-foot')) el.remove(); });
    scroller.scrollTop = top;
    hydratePhotos(body);
  };
  /* Prend une photo marquée (date, GPS, lieu) et la range sur la fiche en cours. */
  const takePhoto = async () => {
    const forId = itemId, forCheck = c, forName = info.name, part = photosNeeded(info.cat).length > 1 ? photosNeeded(info.cat)[c.photos.length] : '';
    const shot = await openCamera((at, geo, kind) => [
      fmtDTs(at) + (kind === 'import' ? ' (photo importée)' : ''),
      geo ? 'GPS ' + fmtGeo(geo) : 'GPS indisponible',
      phasePlace(s, ph) || 'Lieu non renseigné',
      `${forName}${part ? ' (' + part + ')' : ''} - ${phDef(s, ph).short} - ${s.title}`
    ]);
    if (!shot) return false;
    const id = uid();
    try { await DB.put('photos', id, Object.assign({ id, sid: s.id, ph, itemId: forId }, shot)); }
    catch (err) { toast('Photo non enregistrée : le stockage du téléphone est plein.'); return false; }
    forCheck.photos.push(id);
    return true;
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
    if (k === 'next') { const n = nextId(); if (n && load(n)) draw(false); else closeSheet(sh); return; }
    if (k === 'view') { openPhoto(v, ro ? null : () => { c.photos = c.photos.filter(x => x !== v); touch(); draw(); }); return; }
    if (ro) return;
    if (k === 'van-on') {
      c.van = true; if (c.qty == null) c.qty = exp; delete c.outAt; touch(); buzz(12);
      const n = nextId(); if (n && load(n)) draw(false); else closeSheet(sh);
      return;
    }
    if (k === 'van-off') { c.van = false; if (opts.late) c.outAt = Date.now(); touch(); draw(); return; }
    switch (k) {
      case 'minus': c.qty = Math.max(0, (c.qty == null ? exp : c.qty) - 1); break;
      case 'plus': c.qty = (c.qty == null ? 0 : c.qty) + 1; break;
      case 'all': c.qty = exp; break;
      case 'state':
        c.state = v; buzz(12);
        if (v === 'ok' || v === 'manquant') c.defects = [];
        if (v === 'manquant') c.qty = 0;
        // Un appareil unique déclaré conforme est forcément présent : inutile de saisir « 1 ».
        if (v === 'ok' && c.qty == null && exp === 1) c.qty = 1;
        break;
      case 'same':
        c.state = before.state; c.defects = [...before.defects];
        if (!c.note.trim()) c.note = before.note || '';
        c.qty = before.state === 'manquant' ? 0 : exp; buzz(12);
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
        const o = findByCode(code);
        if (!(norm(code) === norm(info.code) || norm(code) === norm(info.serial) || (o && o.id === itemId))) {
          if (o) return toast(`Ce code est celui de « ${o.name} », pas de ce matériel.`);
          const item = S.items.find(i => i.id === itemId);
          if (!item || !(await confirmBox(`Cette étiquette n'est pas encore connue. L'associer à « ${info.name} » ? Elle sera reconnue les prochaines fois.`, 'Associer'))) return;
          linkCode(item, code);
        }
        c.scannedAt = Date.now(); break;
      }
      case 'photo': if (!(await takePhoto())) return; break;
      case 'ai': {
        // L'IA regarde les photos de la fiche : s'il n'y en a pas, on commence par en prendre une.
        if (typeof aiInspect !== 'function') return toast('Module d\'analyse non chargé. Rechargez l\'application avec du réseau.');
        if (!c.photos.length) { if (!(await takePhoto())) return; touch(); draw(); }
        if (!(await aiInspect({ s, ph, c, info, before }))) return;
        break;
      }
      default: return;
    }
    touch(); draw();
  });
  draw(false);
}
function openPhoto(id, onDelete) {
  const sh = openSheet(`<div class="pad stack viewer"><img data-photo="${id}" alt="Photo du matériel">
    <div class="sheet-foot">${onDelete ? '<button class="btn danger" data-v="del">Supprimer la photo</button>' : ''}<button class="btn" data-act="sheet-close">Fermer</button></div></div>`);
  hydratePhotos(sh);
  sh.addEventListener('click', async e => {
    if (!e.target.closest('[data-v="del"]')) return;
    if (!(await confirmBox('Supprimer cette photo ?', 'Supprimer', true))) return;
    if (photoRefs(id) <= 1) { await DB.del('photos', id).catch(() => {}); photoCache.delete(id); }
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
    const data = JSON.parse(txt);
    const list = Array.isArray(data) ? data : (data.items || []);
    const known = !!CAT_LIST; CAT_LIST = list;
    if (!manual && stampNow === S.settings.catalogueStamp) { if (!known && R.name === 'materiel' && lostItems().length) render(); return; }
    let add = 0, upd = 0;
    for (const r of list) {
      if (!r || !r.name) continue;
      const f = catFields(r);
      if (f.photo) fetch(f.photo).catch(() => {}); // met la photo en réserve pour le hors ligne
      const ex = r.code ? findByCode(r.code) : S.items.find(i => i.name === f.name && (i.serial || '') === f.serial);
      if (ex) {
        if (Object.keys(f).some(k => (ex[k] || '') !== (f[k] || ''))) { Object.assign(ex, f); upd++; }
      } else if (r.code && (S.trash || []).some(x => norm(x.item.code) === norm(r.code))) { continue; // supprimé exprès : il attend dans « Matériel supprimé »
      } else { S.items.push(Object.assign({ id: (r.code && orphanId(r.code)) || uid(), code: r.code ? String(r.code).trim() : (f.serial && !findByCode(f.serial) ? f.serial : nextCode()) }, f)); add++; }
    }
    let del = 0;
    for (const code of (Array.isArray(data.retirer) ? data.retirer : [])) {
      const i = S.items.findIndex(x => norm(x.code) === norm(code)); if (i < 0) continue;
      const id = S.items[i].id;
      // Une fiche déjà utilisée dans une formation ou une dépose est conservée : ses rapports en dépendent.
      if (S.sessions.some(s => s.lines.some(l => l.itemId === id)) || S.transfers.some(x => x.lines.some(l => l.itemId === id))) continue;
      S.items.splice(i, 1); del++;
    }
    S.settings.catalogueStamp = stampNow; save();
    const what = `${add} ajouté(s), ${upd} mis à jour${del ? `, ${del} retiré(s)` : ''}`;
    if (manual) toast(add || upd || del ? `Catalogue synchronisé : ${what}.` : 'Catalogue déjà à jour.');
    else if (add || upd || del) toast(`Catalogue mis à jour : ${what}.`);
    if (add || upd || del) render();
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
  S = data.state; fixState();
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
  const s = fixSession({
    id: uid(), createdAt: Date.now(), title: 'Automatisme niveau 1 (exemple)', place: 'Site de Lyon', room: 'Salle 2',
    dateStart: today(), dateEnd: today(), trainer: S.settings.trainer, manager: S.settings.manager, managerEmail: S.settings.managerEmail, notes: '',
    prise: true, depose: true, boxPlace: S.settings.boxPlace, vehicle: S.settings.vehicle || 'Citan (exemple)',
    lines: [items[0], items[1], items[4], items[5], items[7], items[11], items[12]].map(i => makeLine(i, i.cat === 'cable' && i.qty > 4 ? 6 : i.qty)),
    phases: {}
  });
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
    if (!(await confirmBox(`Supprimer « ${s.title} » avec ses contrôles et ses photos ? Le stock sera recalculé sans elle. Cette action est définitive.`, 'Supprimer', true))) return;
    for (const x of [s, ...centreOf(s)]) for (const id of sessionPhotoIds(x)) await DB.del('photos', id).catch(() => {});
    S.sessions = S.sessions.filter(x => x.id !== s.id && x.parentId !== s.id); save(); location.hash = '#/';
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
    if (it && !prevPhase(s, ph)) {
      if (!(await confirmBox(`« ${it.name} » n'est pas dans la liste de cette formation. L'ajouter ?`, 'Ajouter'))) return;
      s.lines.push(makeLine(it, it.qty));
      getCheck(s, ph, it.id, true).scannedAt = Date.now(); save(); render(); openCheck(s, ph, it.id); return;
    }
    if (it) return toast(`« ${it.name} » ne fait pas partie du matériel sorti pour cette formation.`, 4500);
    // Étiquette de la société jamais vue : on demande une fois sur quel matériel elle est collée.
    const known = s.lines.map(l => S.items.find(i => i.id === l.itemId)).filter(Boolean);
    const pick = await pickItemFor(code, known, 'Touchez le matériel de cette formation sur lequel cette étiquette est collée. Elle sera reconnue toute seule les prochaines fois.');
    if (!pick) return;
    linkCode(pick, code); getCheck(s, ph, pick.id, true).scannedAt = Date.now(); save(); render(); openCheck(s, ph, pick.id);
  },
  'phase-filter'(el) { phaseFilter = el.dataset.f; render(); },
  /* Pastille de choix dans un formulaire : une seule à la fois, un second appui la retire. */
  'f-chip'(el) {
    const box = el.closest('[data-chips]'), input = document.getElementById(box.dataset.chips), was = el.classList.contains('on');
    $$('button', box).forEach(b => b.classList.remove('on'));
    if (!was) el.classList.add('on');
    input.value = was ? '' : el.dataset.v;
    const other = document.querySelector(`[data-chip-other="${box.dataset.chips}"]`); if (other) other.value = '';
  },
  async 'phase-skip'(el) {
    const s = R.s, ph = el.dataset.ph, p = s.phases[ph];
    if (p.status === 'done') return;
    if (!canToggle(s, ph)) {
      // Dépose déjà commencée, puis changement de planning : on peut l'annuler, en effaçant ce qui y a été saisi.
      if (ph !== 'depose') return;
      if (!(await confirmBox('Annuler la dépose commencée ? Les contrôles et les photos déjà saisis pour cette dépose seront effacés. Vous pourrez la refaire plus tard.', 'Annuler la dépose', true))) return;
      for (const c of Object.values(p.checks)) for (const id of c.photos || []) await DB.del('photos', id).catch(() => {});
      for (const a of Object.values(p.shots || {})) for (const id of a) await DB.del('photos', id).catch(() => {});
      s.phases[ph] = newPhase();
    }
    s[ph] = false; Object.assign(s.phases[ph], { status: 'todo', startedAt: null }); save(); render();
    toast(ph === 'prise' ? 'Prise au box retirée. Vous pouvez la remettre avec « Ajouter une prise au box ».' : 'Dépose retirée : matériel conservé. Vous pouvez la remettre avec « Ajouter une dépose au box ».', 5000);
  },
  'phase-add'(el) {
    const s = R.s, ph = el.dataset.ph; if (!canToggle(s, ph)) return;
    s[ph] = true; if (!s.boxPlace) s.boxPlace = S.settings.boxPlace; save(); render();
  },
  /* Ce qui n'a pas encore été contrôlé n'est pas sorti du camion : rien à photographier pour ces matériels. */
  async 'phase-van-rest'() {
    const s = R.s, ph = R.ph;
    const todo = s.lines.filter(l => checkStatus(s, ph, l).kind !== 'done');
    if (!todo.length) return;
    if (!(await confirmBox(`${todo.length} matériel(s) pas encore contrôlé(s) : les noter « restés dans le camion » ? Pas de photo ni d'état pour eux. Vous pourrez les sortir plus tard, ou corriger chaque fiche.`, 'Restés dans le camion'))) return;
    for (const l of todo) { const c = getCheck(s, ph, l.itemId, true); c.van = true; if (c.qty == null) c.qty = expectedQty(s, ph, l); c.at = Date.now(); }
    buzz(20); save(); render();
  },
  /* Après le début : on sort du camion un matériel qui y était resté, et on fait son état des lieux à ce moment-là. */
  'van-out'() {
    const s = R.s, list = vanLines(s);
    if (!list.length) return;
    const sh = openSheet(`<div class="pad stack">
      <h2>Sortir du matériel du camion</h2>
      <p class="muted small">Touchez le matériel que vous sortez maintenant : vous faites son état des lieux et ses photos, et il sera recontrôlé à la fin comme le reste.</p>
      <div class="list">${list.map(l => `<button class="item" data-id="${l.itemId}"><span class="qty-badge">${l.qty}</span><span class="item-main"><span class="item-name">${esc(lineInfo(l).name)}</span><br><span class="item-sub">${esc(lineInfo(l).code || '')}</span></span><span class="item-side"><span class="chip info">Dans le camion</span></span></button>`).join('')}</div>
      <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Fermer</button></div>
    </div>`);
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-id]'); if (!b) return;
      closeSheet(sh, true); Geo.start(); updateGeo();
      openCheck(s, 'debut', b.dataset.id, { late: true });
    });
  },
  /* Marque d'un coup comme conformes et complets tous les matériels pas encore contrôlés. */
  async 'phase-bulk'() {
    const s = R.s, ph = R.ph;
    const todo = s.lines.filter(l => checkStatus(s, ph, l).kind === 'todo');
    if (!todo.length) return;
    if (!(await confirmBox(`Déclarer conformes et complets les ${todo.length} matériel(s) pas encore contrôlés ? Vous pourrez corriger chaque fiche ensuite.`, 'Tout conforme'))) return;
    for (const l of todo) { const c = getCheck(s, ph, l.itemId, true); c.state = 'ok'; c.defects = []; c.qty = expectedQty(s, ph, l); c.at = Date.now(); }
    buzz(20); save(); render();
  },
  async 'proof-photo'(el) {
    const s = R.s, ph = R.ph, p = s.phases[ph], pf = proofsOf(s, ph).find(x => x.key === el.dataset.key);
    if (!pf || p.status === 'done') return;
    const shot = await openCamera((at, geo, kind) => [
      fmtDTs(at) + (kind === 'import' ? ' (photo importée)' : ''),
      geo ? 'GPS ' + fmtGeo(geo) : 'GPS indisponible',
      pf.key === 'vehicule' ? 'Véhicule : ' + (s.vehicle || 'non renseigné') : (s.boxPlace || 'Box'),
      `${pf.label} - ${s.title}`
    ]);
    if (!shot) return;
    const id = uid();
    try { await DB.put('photos', id, Object.assign({ id, sid: s.id, ph, proof: pf.key }, shot)); }
    catch (err) { return toast('Photo non enregistrée : le stockage du téléphone est plein.'); }
    p.shots = p.shots || {}; (p.shots[pf.key] = p.shots[pf.key] || []).push(id);
    save(); render();
  },
  'proof-view'(el) {
    const p = R.s.phases[R.ph], key = el.dataset.key, id = el.dataset.id;
    openPhoto(id, p.status === 'done' ? null : () => { p.shots[key] = shotsOf(p, key).filter(x => x !== id); save(); render(); });
  },
  async 'phase-validate'() {
    const s = R.s, ph = R.ph, p = s.phases[ph];
    const todo = s.lines.filter(l => checkStatus(s, ph, l).kind !== 'done');
    if (todo.length) {
      toast(`${todo.length} matériel(s) à compléter avant de valider.`, 4000);
      if (phaseFilter !== 'todo' && s.lines.length > 4) { phaseFilter = 'todo'; render(); }
      return;
    }
    const miss = proofIssues(s, ph);
    if (miss.length) return toast(`Il manque encore ${miss.join(' et ')}.`, 5000);
    // Le matériel entièrement remis à un collègue est noté comme tel : quantité 0, sans état à saisir.
    for (const l of s.lines) { const st = checkStatus(s, ph, l); if (st.given) Object.assign(getCheck(s, ph, l.itemId, true), st.given.label ? { qty: 0, removed: st.given.label, at: Date.now() } : { qty: 0, given: st.given.who, at: Date.now() }); }
    // Le matériel resté dans le camion est noté comme tel : quantité inchangée, ni état ni photo.
    for (const l of s.lines) { if (!checkStatus(s, ph, l).van) continue; const k = getCheck(s, ph, l.itemId, true); k.van = true; if (k.qty == null) k.qty = expectedQty(s, ph, l); if (!k.at) k.at = Date.now(); }
    const cs = s.lines.map(l => ({ c: p.checks[l.itemId], exp: expectedQty(s, ph, l) }));
    const nGiven = cs.filter(x => x.c.given || x.c.removed).length, nVan = cs.filter(x => x.c.van).length;
    const nDef = cs.filter(x => !x.c.given && !x.c.removed && !x.c.van && x.c.state !== 'ok').length, nGap = cs.filter(x => x.c.qty !== x.exp).length;
    const intro = `<div class="banner ${nDef || nGap ? 'warn' : 'ok'}">${s.lines.length - nGiven - nVan} matériel(s) contrôlé(s) : ${nDef} avec anomalie, ${nGap} écart(s) de quantité.${nVan ? ` ${nVan} resté(s) dans le camion, sans photo ni état.` : ''}${nGiven ? ` ${nGiven} sorti(s) de la formation en cours de route.` : ''}<br>${esc(Geo.last ? 'Position : ' + fmtGeo(Geo.last) : 'Position GPS indisponible : elle sera notée comme telle dans le rapport.')}</div>`;
    const sig = await openSignature(`Valider ${phDef(s, ph).act}`, intro, s.trainer);
    if (!sig) return;
    Object.assign(p, { status: 'done', doneAt: Date.now(), geo: Geo.snapshot(), signature: sig.data, signer: sig.name });
    save(); buzz(40);
    const nx = nextPhase(s, ph);
    toast(nx ? `${phDef(s, ph).label} : validé. Étape suivante : ${phDef(s, nx).label.toLowerCase()}.` : 'Dernière étape validée. Le rapport PDF est prêt à générer.', 4500);
    location.hash = '#/f/' + s.id;
    // Fin de formation validée : c'est souvent là qu'on sait enfin si le matériel repart au box ou reste avec soi.
    if (ph === 'fin' && s.depose && canToggle(s, 'depose')) setTimeout(() => { if (R.name === 'session' && R.s === s) askAfterFin(s); }, 500);
    else if (typeof makeReport === 'function' && (ph === 'debut' || !nx)) setTimeout(() => { if (R.name === 'session' && R.s === s) makeReport(s, nx ? 'debut' : ''); }, 600);
  },
  async 'phase-reopen'() {
    const s = R.s, ph = R.ph, nx = nextPhase(s, ph);
    if (nx && s.phases[nx].status !== 'todo') return toast(`Impossible : l'étape « ${phDef(s, nx).short} » a déjà commencé.`);
    if (!(await confirmBox('Rouvrir cette étape ? La signature sera effacée et il faudra valider à nouveau.', 'Rouvrir'))) return;
    Object.assign(s.phases[ph], { status: 'open', doneAt: null, signature: null, geo: null });
    save(); render();
  },
  report(el) { if (typeof makeReport === 'function') makeReport(R.s, (el && el.dataset.scope) || ''); },
  'item-new'() { itemForm(null); },
  'trash-open'() { openTrash(); },
  'item-edit'(el) { itemForm(S.items.find(i => i.id === el.dataset.id)); },
  async 'item-del'(el) {
    const it = S.items.find(i => i.id === el.dataset.id); if (!it) return;
    if (!(await confirmBox(`Supprimer « ${it.name} » de l'inventaire ? Vous pourrez le remettre depuis « Matériel supprimé », dans l'onglet Matériel.`, 'Supprimer', true))) return;
    S.items = S.items.filter(i => i.id !== it.id);
    S.trash = [...(S.trash || []).filter(x => x.item.id !== it.id), { item: it, at: Date.now() }];
    save(); closeSheet(null, true); render();
    toast('Supprimé. Pour le remettre : bouton « Matériel supprimé », en haut de l\'onglet Matériel.', 5000);
  },
  async 'item-scan-code'() {
    const code = await openScanner('Scannez le code à associer');
    if (code) $('#f-code').value = code;
  },
  async 'inv-scan'() {
    const code = await openScanner('Scannez un matériel');
    if (!code) return;
    const it = findByCode(code);
    if (it) return itemForm(it);
    const pick = await pickItemFor(code, S.items, 'Touchez le matériel sur lequel cette étiquette est collée pour l\'y associer, ou créez une nouvelle fiche.', true);
    if (pick === 'new') itemForm(null, { code });
    else if (pick) { linkCode(pick, code); toast(`Étiquette associée à « ${pick.name} ».`); itemForm(pick); }
  },
  'alt-del'(el) {
    const it = S.items.find(i => i.id === el.dataset.id); if (!it || !it.alt) return;
    it.alt.splice(+el.dataset.i, 1); save(); closeSheet(null, true); itemForm(it);
  },
  'inv-filter'(el) { invFilter = el.dataset.cat; render(); },
  'inv-depot'(el) { invDepot = el.dataset.d; render(); },
  labels() {
    const q = norm(invQ);
    const list = S.items.filter(i => invInDepot(i) && (invFilter === 'all' || i.cat === invFilter) && (!q || [i.name, i.code, i.serial, i.location].some(v => norm(v).includes(q))));
    if (!list.length) return toast('Aucun matériel à étiqueter.');
    if (typeof makeLabels === 'function') makeLabels(list);
  },
  'label-one'(el) { const it = S.items.find(i => i.id === el.dataset.id); if (it && typeof makeLabels === 'function') makeLabels([it]); },
  sync() { syncCatalogue(true); },
  demo() { loadDemo(); },
  backup() { exportBackup(); },
  async wipe() {
    if (!(await confirmBox('Effacer tout le matériel, toutes les formations, les transmissions, les incidents et toutes les photos de ce téléphone ? Cette action est définitive.', 'Tout effacer', true))) return;
    S = { items: [], sessions: [], transfers: [], moves: [], incidents: [], trash: [], settings: Object.assign({}, S.settings, { seq: 1, catalogueStamp: '' }) };
    await DB.clear('photos').catch(() => {}); photoCache.clear(); await save();
    await DB.del('kv', 'aiKey').catch(() => {}); // la clé d'analyse part avec le reste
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
  fixState();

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
    // Case « autre » d'un choix par pastilles : ce qu'on y écrit remplace la pastille choisie.
    if (e.target.dataset && e.target.dataset.chipOther) {
      const id = e.target.dataset.chipOther, input = document.getElementById(id), box = document.querySelector(`[data-chips="${id}"]`);
      if (input) input.value = e.target.value.trim();
      if (box && e.target.value.trim()) $$('button', box).forEach(b => b.classList.remove('on'));
    }
    // Saisies de la carte « rangement dans la caisse » : enregistrées au fil de la frappe.
    if (R.name === 'phase' && R.s.phases[R.ph].status !== 'done') {
      if (e.target.id === 'veh') { R.s.vehicle = e.target.value.trim(); save(); }
      if (e.target.id === 'rang-note') { R.s.phases[R.ph].rangement.note = e.target.value; save(); }
    }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset && t.dataset.rang != null && R.name === 'phase' && R.s.phases[R.ph].status !== 'done') {
      const rg = R.s.phases[R.ph].rangement, label = RANGEMENT[+t.dataset.rang];
      rg.checks = t.checked ? [...new Set([...rg.checks, label])] : rg.checks.filter(x => x !== label);
      save(); buzz(10);
    }
    if (t.id === 'veh' && R.name === 'phase') render(); // met à jour le rappel « reste avant de valider »
    if (t.dataset && t.dataset.set) { S.settings[t.dataset.set] = t.type === 'checkbox' ? t.checked : t.value.trim(); save(); }
    if (t.id === 'import-file' && t.files[0]) { importBackup(t.files[0]); t.value = ''; }
  });
  // Changer d'écran ferme les volets ouverts, caméra comprise (elle doit s'éteindre).
  window.addEventListener('hashchange', () => { let n = 20; while (sheets.length && n--) closeSheet(sheets[sheets.length - 1]); render(); });
  window.addEventListener('online', () => { updateNet(); syncCatalogue(false); });
  window.addEventListener('offline', updateNet);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (R.name === 'reglages') render(); });

  updateNet(); render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (/^https?:$/.test(location.protocol)) syncCatalogue(false);
}
/* On démarre seulement quand tous les modules (stock, PDF, analyse) sont chargés :
   sinon un écran peut s'afficher avant que son module existe. */
if (document.readyState === 'complete') init(); else document.addEventListener('DOMContentLoaded', init);
