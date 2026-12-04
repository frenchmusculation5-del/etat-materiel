'use strict';
/* Incidents : garder une trace datée de tout ce qui sort de l'ordinaire
   (panne, casse, vol, accident, imprévu chez le client…), avec photos, suivi et fiche PDF. */

ICON.alert = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l9.5 16h-19zM12 10v4.5M12 17.5h.01"/></svg>';

const INC_TYPES = ['Panne ou casse de matériel', 'Matériel manquant ou oublié', 'Vol ou perte', 'Accident ou blessure', 'Véhicule', 'Salle ou site du client', 'Retard ou annulation'];
const INC_SEV = {
  low: { label: 'Mineur', cls: 'info', hint: 'sans conséquence sur la formation' },
  mid: { label: 'Gênant', cls: 'warn', hint: 'la formation a été perturbée' },
  high: { label: 'Grave', cls: 'bad', hint: 'formation arrêtée, blessure, vol ou gros dégât' }
};
const INC_FIXES = ['Réparé sur place', 'Matériel remplacé', 'Pris en charge par le responsable', 'Envoyé en réparation', 'Sans suite'];

const incRef = i => 'INC-' + new Date(i.createdAt).toISOString().slice(0, 10).replace(/-/g, '') + '-' + i.id.slice(-4).toUpperCase();
const incSev = i => INC_SEV[i.sev] || INC_SEV.mid;
const incOpen = i => i.status !== 'closed';
const incSession = i => (i.sessionId && S.sessions.find(s => s.id === i.sessionId)) || null;
const incTitle = i => { const s = incSession(i); return s ? s.title : (i.sessionTitle || ''); };
const incOf = s => S.incidents.filter(i => i.sessionId === s.id).sort((a, b) => b.at - a.at);
const incItemNames = i => (i.items || []).map(x => x.name + (x.code ? ' (' + x.code + ')' : ''));
const toLocalInput = t => { const d = new Date(t); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
/* La formation de la semaine : celle dont les dates encadrent aujourd'hui. */
function incCurrentSession() {
  const d = today();
  return S.sessions.filter(s => !s.parentId && s.dateStart && s.dateStart <= d && (s.dateEnd || s.dateStart) >= d).sort((a, b) => b.createdAt - a.createdAt)[0] || null;
}
const incSnap = it => ({ itemId: it.id, name: it.name, code: it.code || '', serial: it.serial || '', cat: it.cat || 'autre' });

/* ================= Liste ================= */
let incTab = 'open';
function incCard(i) {
  const sev = incSev(i), open = incOpen(i);
  return `<a class="card sess stack tight inc ${open ? i.sev || 'mid' : 'closed'}" href="#/i/${i.id}">
    <div class="row between"><div class="card-title grow">${esc(i.type)}</div><span class="chip ${open ? sev.cls : 'ok'}">${open ? sev.label : 'Clôturé'}</span></div>
    <div class="muted small">${esc([fmtDT(i.at), incTitle(i) || i.place].filter(Boolean).join(' · '))}</div>
    <div class="small clamp">${esc(i.desc)}</div>
    <div class="dots"><span class="dot ${open ? 'open' : 'done'}"><i></i>${open ? 'À traiter' : 'Clôturé le ' + fmtDT(i.closedAt)}</span>
      <span class="dots-end muted num">${[i.photos.length ? i.photos.length + ' photo(s)' : '', i.log.length ? i.log.length + ' suivi(s)' : ''].filter(Boolean).join(' · ')}</span></div>
  </a>`;
}
function viewIncidents() {
  const all = [...S.incidents].sort((a, b) => b.at - a.at);
  if (!all.length) {
    return `<div class="card empty">
      <div class="empty-ico">${ICON.alert}</div>
      <h2>Aucun incident noté</h2>
      <p class="muted">Panne, casse, vol, accident, salle fermée, retard… Notez-le ici sur le moment : la date, l'heure, le lieu et les photos sont gardés, et la fiche PDF part au responsable.</p>
      <button class="btn primary big block" data-act="inc-new">Signaler un incident</button>
    </div>`;
  }
  const open = all.filter(incOpen), closed = all.filter(i => !incOpen(i));
  const list = incTab === 'open' ? open : incTab === 'closed' ? closed : all;
  const tab = (k, label, n) => `<button class="${incTab === k ? 'on' : ''}" data-act="inc-tab" data-t="${k}">${label} <span class="num">${n}</span></button>`;
  return `<div class="stack">
    <div class="subtabs">${tab('open', 'À traiter', open.length)}${tab('closed', 'Clôturés', closed.length)}${tab('all', 'Tous', all.length)}</div>
    ${list.length ? list.map(incCard).join('') : `<div class="card empty-s muted">${incTab === 'open' ? 'Aucun incident à traiter. Tout est réglé.' : 'Aucun incident clôturé pour l\'instant.'}</div>`}
    <button class="btn block" data-act="inc-journal">${ICON.pdf} Journal PDF de tous les incidents</button>
    <div class="geo" data-geo hidden></div>
  </div>
  <button class="fab" data-act="inc-new">+ Signaler un incident</button>`;
}

/* Carte affichée dans une formation : ses incidents, et le bouton pour en signaler un. */
function incSessionCard(s) {
  const list = incOf(s);
  return `<div class="card stack tight">
    <h3>Incidents${list.length ? ` (${list.length})` : ''}</h3>
    ${list.length ? `<ul class="hist">${list.map(i => `<li><a href="#/i/${i.id}"><span class="muted num">${fmtDT(i.at)}</span> · <span class="chip ${incOpen(i) ? incSev(i).cls : 'ok'}">${incOpen(i) ? incSev(i).label : 'Clôturé'}</span><br><strong>${esc(i.type)}</strong><br><span class="small clamp">${esc(i.desc)}</span></a></li>`).join('')}</ul>`
      : '<p class="muted small">Rien à signaler pour l\'instant. Panne, casse, vol, imprévu chez le client : notez-le sur le moment, il sera repris dans le rapport.</p>'}
    <button class="btn block" data-act="inc-new" data-s="${s.id}">${ICON.alert} Signaler un incident</button>
  </div>`;
}

/* ================= Une fiche d'incident ================= */
function viewIncident(i) {
  const open = incOpen(i), sev = incSev(i), title = incTitle(i), names = incItemNames(i);
  const events = [{ at: i.createdAt, text: 'Incident noté dans l\'application' }, ...i.log].sort((a, b) => b.at - a.at);
  return `<div class="stack">
    <div class="card hero stack tight inc-hero ${open ? i.sev || 'mid' : 'closed'}">
      <div class="row between"><h2 class="grow">${esc(i.type)}</h2><span class="chip ${open ? 'warn' : 'ok'}">${open ? 'À traiter' : 'Clôturé'}</span></div>
      <div class="row"><span class="chip ${sev.cls}">${sev.label}</span><span class="muted small">${esc(sev.hint)}</span></div>
      <dl class="info">
        <dt>Référence</dt><dd>${incRef(i)}</dd>
        <dt>Date</dt><dd>${fmtDT(i.at)}</dd>
        <dt>Formation</dt><dd>${title ? esc(title) : 'Hors formation'}</dd>
        <dt>Lieu</dt><dd>${esc(i.place) || '—'}</dd>
        ${names.length ? `<dt>Matériel</dt><dd>${names.map(esc).join('<br>')}</dd>` : ''}
        ${i.people ? `<dt>Personnes</dt><dd>${esc(i.people)}</dd>` : ''}
        <dt>Position</dt><dd>${i.geo ? esc(fmtGeo(i.geo)) : 'non relevée'}</dd>
      </dl>
      ${open ? '<div class="row"><button class="btn" data-act="inc-edit">Modifier</button></div>' : ''}
    </div>
    ${open && !i.geo ? '<div class="card stack tight"><div class="geo" data-geo><i></i><span>Recherche de la position…</span></div></div>' : ''}

    <div class="card stack tight"><h3>Ce qui s'est passé</h3><p class="pre">${esc(i.desc)}</p>
      ${i.action ? `<h3>Ce que j'ai fait sur le moment</h3><p class="pre">${esc(i.action)}</p>` : ''}
      ${!open && i.closeNote ? `<h3>Comment ça s'est réglé</h3><p class="pre">${esc(i.closeNote)}</p>` : ''}
    </div>

    <div class="card stack tight"><h3>Photos${i.photos.length ? ` (${i.photos.length})` : ''}</h3>
      ${i.photos.length ? `<div class="thumbs">${i.photos.map(id => `<button data-act="inc-photo-view" data-id="${id}" aria-label="Voir la photo"><img data-photo="${id}" alt="Photo de l'incident"></button>`).join('')}</div>` : '<p class="muted small">Une photo vaut mieux qu\'une longue explication : elle porte la date, l\'heure et la position.</p>'}
      <button class="btn ${i.photos.length ? '' : 'primary'} block" data-act="inc-photo">${ICON.cam} Ajouter une photo</button>
    </div>

    <div class="card stack tight"><h3>Suivi</h3>
      <ul class="hist">${events.map(e => `<li><span class="muted num">${fmtDT(e.at)}</span><br><span class="pre">${esc(e.text)}</span></li>`).join('')}</ul>
      <button class="btn block" data-act="inc-note">Ajouter une note de suivi</button>
    </div>

    <button class="btn primary big block" data-act="inc-pdf">${ICON.pdf} Fiche PDF à envoyer au responsable</button>
    ${open ? `<button class="btn block" data-act="inc-close">${ICON.check} Clôturer : l'incident est réglé</button>` : '<button class="btn ghost block" data-act="inc-reopen">Rouvrir cet incident</button>'}
    <button class="btn danger block" data-act="inc-del">Supprimer cet incident</button>
  </div>`;
}

/* ================= Formulaire ================= */
function incidentForm(i, preset = {}) {
  const cur = i ? null : (S.sessions.find(s => s.id === preset.sessionId) || incCurrentSession());
  const v = i || { type: '', sev: 'mid', at: Date.now(), sessionId: cur ? cur.id : '', place: cur ? placeOf(cur) : '', desc: '', action: '', people: '', items: [] };
  const sel = new Map((v.items || []).map(x => [x.itemId, x]));
  const sessions = S.sessions.filter(s => !s.parentId).sort((a, b) => (b.dateStart || '').localeCompare(a.dateStart || '') || b.createdAt - a.createdAt);
  const sh = openSheet(`<form class="pad stack" data-form="incident" data-id="${i ? i.id : ''}">
    <h2>${i ? 'Modifier l\'incident' : 'Signaler un incident'}</h2>
    <div class="stack tight"><span class="label">Que s'est-il passé ?</span>
      <input type="hidden" id="f-inctype" name="type" value="${esc(v.type)}">
      <div class="tags pick" data-chips="f-inctype">${INC_TYPES.map(o => `<button type="button" data-act="f-chip" data-v="${esc(o)}" class="${o === v.type ? 'on' : ''}">${esc(o)}</button>`).join('')}</div>
      <input class="input" data-chip-other="f-inctype" value="${INC_TYPES.includes(v.type) ? '' : esc(v.type)}" placeholder="Autre type d'incident" autocomplete="off">
    </div>
    <div class="banner warn small" id="inc-hurt" hidden>En cas de blessure, prévenez d'abord les secours (15 ou 112) et votre responsable. Cette fiche garde une trace, elle ne remplace pas la déclaration d'accident du travail.</div>
    <div class="stack tight"><span class="label">Gravité</span>
      <input type="hidden" name="sev" value="${v.sev || 'mid'}">
      <div class="seg three-opt" id="inc-sev">${Object.entries(INC_SEV).map(([k, x]) => `<button type="button" data-sev="${k}" class="${x.cls} ${k === (v.sev || 'mid') ? 'on' : ''}">${x.label}</button>`).join('')}</div>
      <span class="muted small" id="inc-sev-hint"></span>
    </div>
    ${field('Décrivez ce qui s\'est passé', 'desc', v.desc, { type: 'textarea', placeholder: 'Ex. le vérin 3 de la maquette fuit, impossible de faire le TP 4' })}
    ${field('Ce que vous avez fait sur le moment', 'action', v.action, { type: 'textarea', placeholder: 'Ex. maquette mise de côté, TP fait sur la maquette n° 12' })}
    <label class="field"><span>Date et heure de l'incident</span><input type="datetime-local" name="at" value="${toLocalInput(v.at)}"></label>
    <label class="field"><span>Formation concernée</span><select id="f-incsession" name="sessionId"><option value="">Hors formation</option>${sessions.map(s => `<option value="${s.id}" ${s.id === v.sessionId ? 'selected' : ''}>${esc(s.title)}${s.dateStart ? ' · ' + fmtDay(s.dateStart) : ''}</option>`).join('')}${i && i.sessionId && !incSession(i) ? `<option value="${esc(i.sessionId)}" selected>${esc(i.sessionTitle || 'Formation supprimée')}</option>` : ''}</select></label>
    ${field('Lieu', 'place', v.place, { placeholder: 'Ex. site du client, parking, dépôt' })}
    <div class="stack tight"><span class="label">Matériel concerné (facultatif)</span>
      <div class="tags pick" id="inc-items"></div>
      <div class="row"><input class="input grow" id="inc-item-q" placeholder="Chercher un matériel" autocomplete="off"><button type="button" class="btn" data-i="scan" aria-label="Scanner une étiquette">${ICON.scan}</button></div>
      <div class="tags pick" id="inc-item-res"></div>
    </div>
    ${field('Personnes concernées ou témoins', 'people', v.people, { placeholder: 'Ex. stagiaire, contact chez le client' })}
    <div class="sheet-foot"><button type="button" class="btn ghost" data-act="sheet-close">Annuler</button><button class="btn primary">Enregistrer</button></div>
  </form>`);
  const form = $('form', sh); form._items = sel;
  const chip = (x, on) => `<button type="button" data-it="${esc(x.itemId)}" class="${on ? 'on' : ''}">${esc(x.name)}</button>`;
  /* Matériel proposé : celui de la formation choisie, plus ce qui est déjà coché. */
  function candidates() {
    const s = S.sessions.find(x => x.id === $('#f-incsession', sh).value), map = new Map();
    if (s) for (const l of [s, ...centreOf(s)].flatMap(x => x.lines)) if (!l.removedAt) { const it = S.items.find(x => x.id === l.itemId); map.set(l.itemId, it ? incSnap(it) : { itemId: l.itemId, name: l.name, code: l.code || '', serial: l.serial || '', cat: l.cat || 'autre' }); }
    for (const [id, x] of sel) if (!map.has(id)) map.set(id, x);
    return map;
  }
  let cand = new Map();
  function drawItems() {
    cand = candidates();
    $('#inc-items', sh).innerHTML = [...cand.values()].map(x => chip(x, sel.has(x.itemId))).join('') || '<span class="muted small">Cherchez ou scannez le matériel concerné.</span>';
  }
  function drawSearch() {
    const q = norm($('#inc-item-q', sh).value);
    const res = q.length < 2 ? [] : S.items.filter(it => !cand.has(it.id) && [it.name, it.code, it.serial].some(x => norm(x).includes(q))).slice(0, 6);
    $('#inc-item-res', sh).innerHTML = res.map(it => chip(incSnap(it), false)).join('') || (q.length >= 2 ? '<span class="muted small">Aucun matériel trouvé.</span>' : '');
  }
  function drawSev() {
    const k = form.elements.sev.value;
    $$('#inc-sev button', sh).forEach(b => b.classList.toggle('on', b.dataset.sev === k));
    $('#inc-sev-hint', sh).textContent = INC_SEV[k] ? INC_SEV[k].label + ' : ' + INC_SEV[k].hint + '.' : '';
    $('#inc-hurt', sh).hidden = !/accident|bless/i.test(form.elements.type.value);
  }
  let lastPlace = v.place;
  sh.addEventListener('click', async e => {
    const sv = e.target.closest('[data-sev]'); if (sv) { form.elements.sev.value = sv.dataset.sev; drawSev(); return; }
    const it = e.target.closest('[data-it]');
    if (it) {
      const id = it.dataset.it;
      if (sel.has(id)) sel.delete(id);
      else { const item = S.items.find(x => x.id === id); sel.set(id, item ? incSnap(item) : cand.get(id)); }
      $('#inc-item-q', sh).value = ''; drawItems(); drawSearch(); return;
    }
    if (e.target.closest('[data-i="scan"]')) {
      const code = await openScanner('Scannez l\'étiquette du matériel concerné');
      if (!code) return;
      const item = findByCode(code);
      if (!item) return toast('Étiquette inconnue : cherchez le matériel par son nom.');
      sel.set(item.id, incSnap(item)); drawItems(); toast(`${item.name} ajouté.`);
      return;
    }
    if (e.target.closest('[data-act="f-chip"]')) setTimeout(drawSev, 0); // l'alerte « blessure » suit le type choisi
  });
  sh.addEventListener('input', e => {
    if (e.target.id === 'inc-item-q') drawSearch();
    if (e.target.dataset && e.target.dataset.chipOther) setTimeout(drawSev, 0);
  });
  sh.addEventListener('change', e => {
    if (e.target.id !== 'f-incsession') return;
    // Le lieu suit la formation tant qu'on ne l'a pas écrit soi-même.
    const s = S.sessions.find(x => x.id === e.target.value), place = $('#f-place', sh);
    if (!place.value.trim() || place.value.trim() === lastPlace) { place.value = s ? placeOf(s) : ''; lastPlace = place.value; }
    drawItems(); drawSearch();
  });
  drawItems(); drawSev();
}
FORMS.incident = (fd, form) => {
  const data = {};
  for (const k of ['type', 'sev', 'desc', 'action', 'sessionId', 'place', 'people']) data[k] = String(fd.get(k) || '').trim();
  if (!data.type) return toast('Indiquez le type d\'incident : touchez une pastille ou écrivez-le.');
  if (!data.desc) return toast('Décrivez en quelques mots ce qui s\'est passé.');
  if (!INC_SEV[data.sev]) data.sev = 'mid';
  const at = new Date(String(fd.get('at') || '')).getTime();
  data.at = isNaN(at) ? Date.now() : at;
  if (data.at > Date.now() + 300000) return toast('La date de l\'incident est dans le futur : corrigez-la.');
  const s = S.sessions.find(x => x.id === data.sessionId);
  data.items = [...(form._items || new Map()).values()];
  let i = S.incidents.find(x => x.id === form.dataset.id);
  // Le nom de la formation est gardé dans la fiche : la trace reste lisible même si la formation est supprimée plus tard.
  data.sessionTitle = s ? s.title : (i && i.sessionId === data.sessionId ? i.sessionTitle || '' : '');
  if (i) Object.assign(i, data, { editedAt: Date.now() });
  else {
    i = Object.assign({ id: uid(), createdAt: Date.now(), status: 'open', closedAt: null, closeNote: '', photos: [], log: [], geo: Geo.snapshot() }, data);
    S.incidents.push(i);
    if (!i.geo) incWaitGeo(i);
  }
  save(); buzz(20); closeSheet(null, true);
  if (location.hash === '#/i/' + i.id) render(); else location.hash = '#/i/' + i.id;
};
/* La position n'est pas toujours connue à la seconde où l'on enregistre : on la complète dès qu'elle arrive. */
function incWaitGeo(i) {
  const t0 = Date.now();
  const iv = setInterval(() => {
    if (i.geo || !S.incidents.includes(i) || Date.now() - t0 > 90000) return clearInterval(iv);
    if (!Geo.last) return;
    i.geo = Geo.snapshot(); save(); clearInterval(iv);
    if (R.name === 'incident' && R.inc === i && !sheets.length) render();
  }, 2000);
}

/* Petite question à réponse écrite, avec des réponses toutes prêtes. Renvoie le texte, ou null si on annule. */
function incAskText(o) {
  return new Promise(res => {
    let done = false;
    const sh = openSheet(`<div class="pad stack">
      <h2>${esc(o.title)}</h2>
      ${o.intro ? `<p class="muted small">${esc(o.intro)}</p>` : ''}
      ${o.chips ? `<div class="tags pick">${o.chips.map(c => `<button type="button" data-r="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      <textarea class="input" id="inc-text" rows="4" placeholder="${esc(o.placeholder || '')}"></textarea>
      <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Annuler</button><button class="btn primary" data-ok>${esc(o.okLabel)}</button></div>
    </div>`, { onClose: () => { if (!done) res(null); } });
    const ta = $('#inc-text', sh);
    sh.addEventListener('click', e => {
      const r = e.target.closest('[data-r]');
      if (r) { ta.value = (ta.value.trim() ? ta.value.trim() + ' ' : '') + r.dataset.r + '.'; ta.focus(); return; }
      if (!e.target.closest('[data-ok]')) return;
      const t = ta.value.trim();
      if (!t) return toast(o.empty || 'Écrivez quelques mots.');
      done = true; closeSheet(sh, true); res(t);
    });
  });
}

/* ================= PDF ================= */
async function buildIncident(i) {
  const k = pdfKit(), { doc, M, C, T } = k;
  const s = incSession(i), org = S.settings.org || 'Organisme de formation', me = (s && s.trainer) || S.settings.trainer || 'Le formateur';
  const sev = incSev(i), open = incOpen(i), title = incTitle(i);
  k.header(org, 'Fiche d\'incident', `${i.type} - ${incRef(i)}`);
  k.infos([['Type d\'incident', i.type], ['Gravité', sev.label],
    ['Date et heure de l\'incident', fmtDT(i.at)], ['Noté dans l\'application le', fmtDT(i.createdAt)],
    ['Déclaré par', me], ['Lieu', i.place || '-'],
    ['Formation', title || 'Hors formation'], ['Client', (s && s.client) || '-'],
    ['Position GPS au signalement', i.geo ? fmtGeo(i.geo) : 'Non relevée'], ['Personnes concernées ou témoins', i.people || '-']]);
  if (open) k.banner(`Incident ${sev.label.toLowerCase()} à traiter.`, i.sev === 'high' ? 'BAD' : 'WARN');
  else k.banner(`Incident clôturé le ${fmtDT(i.closedAt)}.`, 'OK');
  if (i.geo) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...C.BR);
    doc.textWithLink(T('Voir sur une carte le lieu du signalement'), M, k.y - 1, { url: `https://www.openstreetmap.org/?mlat=${i.geo.lat}&mlon=${i.geo.lon}#map=18/${i.geo.lat}/${i.geo.lon}` });
    k.y += 5;
  }
  k.section('Ce qui s\'est passé'); k.para(i.desc);
  k.section('Mesure prise sur le moment'); k.para(i.action || 'Aucune mesure indiquée.');
  if ((i.items || []).length) {
    k.section('Matériel concerné', `${i.items.length} matériel(s)`);
    k.tbl({
      head: [['N°', 'Désignation', 'Catégorie', 'Code', 'N° de série']],
      body: i.items.map((x, n) => [String(n + 1), x.name, CATS[x.cat] ? CATS[x.cat].label : '', x.code || '-', x.serial && x.serial !== x.code ? x.serial : '-']),
      columnStyles: { 0: { cellWidth: 9, halign: 'center', textColor: C.MUT }, 1: { fontStyle: 'bold' }, 2: { cellWidth: 30 }, 3: { cellWidth: 34 }, 4: { cellWidth: 34 } }
    });
  }
  if (!open) { k.section('Comment l\'incident a été réglé'); k.para(i.closeNote || 'Non précisé.'); }
  k.section('Suivi de l\'incident', `${i.log.length + 1} ligne(s)`);
  k.tbl({
    head: [['Le', 'Événement']],
    body: [{ at: i.createdAt, text: 'Incident noté dans l\'application' }, ...i.log].sort((a, b) => a.at - b.at).map(e => [fmtDT(e.at), e.text]),
    columnStyles: { 0: { cellWidth: 34 } }
  });
  if (i.photos.length) { k.ensure(95); k.section('Photos', `${i.photos.length} photo(s)`); await k.photoGrid(i.photos.map(id => ({ id, cap: 'Incident' }))); }
  k.signatures([[`Déclaré par ${me}`, null, ' ', ''], ['Visa du responsable', null, ' ', '']]);
  k.txt('Les photos portent la date, l\'heure et la position relevées par le téléphone au moment de la prise de vue.', M, k.y, { size: 7.5, color: C.MUT });
  const pages = k.finish(`Fiche d'incident ${incRef(i)} - ${i.type}`, `${org} - ${incRef(i)}`);
  return { doc, pages, name: `Incident_${slug(i.type)}_${toLocalInput(i.at).slice(0, 10)}.pdf`, me };
}
function incMessage(i) {
  const s = incSession(i), sev = incSev(i), title = incTitle(i), names = incItemNames(i);
  const mgr = (s && s.manager) || S.settings.manager, me = (s && s.trainer) || S.settings.trainer || '';
  return [`Bonjour${mgr ? ' ' + mgr : ''},`,
    `Je vous signale un incident survenu le ${fmtDT(i.at)}${i.place ? ' (' + i.place + ')' : ''}${title ? ', pendant la formation « ' + title + ' »' : ''}.`,
    `Type : ${i.type}\nGravité : ${sev.label.toLowerCase()} (${sev.hint})`,
    `Ce qui s'est passé : ${i.desc}`,
    i.action ? `Ce que j'ai fait sur le moment : ${i.action}` : '',
    names.length ? `Matériel concerné : ${names.join(', ')}` : '',
    incOpen(i) ? 'L\'incident n\'est pas encore réglé : je vous tiens au courant de la suite.' : `L'incident est réglé depuis le ${fmtDT(i.closedAt)} : ${i.closeNote}`,
    `Vous trouverez la fiche complète${i.photos.length ? ' avec les photos' : ''} en pièce jointe.`,
    `Cordialement,\n${me}`].filter(Boolean).join('\n\n');
}
async function makeIncidentPdf(i) {
  if (!pdfReady()) return toast('Le module PDF n\'est pas encore chargé. Connectez le téléphone à Internet une première fois, puis rouvrez l\'application.', 6000);
  toast('Préparation de la fiche…', 60000);
  let out;
  try { out = await buildIncident(i); } catch (e) { console.error(e); return toast('La fiche n\'a pas pu être générée.'); }
  hideToast();
  const s = incSession(i), open = incOpen(i);
  sharePdfSheet(out, {
    title: 'Fiche d\'incident prête', tone: open ? 'warn' : 'ok',
    verdict: open ? `Incident ${incSev(i).label.toLowerCase()} à traiter.` : 'Incident clôturé.',
    email: (s && s.managerEmail) || S.settings.managerEmail || '', sendLabel: 'Envoyer au responsable',
    subject: `Incident du ${fmtDT(i.at)} - ${i.type}`, body: incMessage(i)
  });
}

/* Journal : tous les incidents sur une seule liste, du plus ancien au plus récent. */
async function buildIncidentJournal() {
  const k = pdfKit(), { doc, C, T } = k;
  const list = [...S.incidents].sort((a, b) => a.at - b.at), org = S.settings.org || 'Organisme de formation';
  const open = list.filter(incOpen).length, grave = list.filter(i => i.sev === 'high').length;
  k.header(org, 'Journal des incidents', `${list.length} incident(s), du ${fmtDT(list[0].at).slice(0, 10)} au ${fmtDT(list[list.length - 1].at).slice(0, 10)}`);
  k.infos([['Formateur', S.settings.trainer || '-'], ['Incidents notés', String(list.length)], ['À traiter', String(open)], ['Clôturés', String(list.length - open)],
    ['Dont graves', String(grave)], ['Photos', String(list.reduce((a, i) => a + i.photos.length, 0))]]);
  if (open) k.banner(`${open} incident(s) encore à traiter.`, list.some(i => incOpen(i) && i.sev === 'high') ? 'BAD' : 'WARN');
  else k.banner('Tous les incidents sont clôturés.', 'OK');
  k.section('Liste des incidents', 'du plus ancien au plus récent');
  const col = { [T('À traiter')]: C.WARN, [T('Clôturé')]: C.OK }, sevCol = { [T('Grave')]: C.BAD, [T('Gênant')]: C.WARN };
  k.tbl({
    head: [['Date', 'Type', 'Gravité', 'Formation et lieu', 'Ce qui s\'est passé', 'Mesure prise et suite', 'État']],
    body: list.map(i => [fmtDT(i.at), i.type, incSev(i).label, [incTitle(i) || 'Hors formation', i.place].filter(Boolean).join('\n'),
      i.desc + (incItemNames(i).length ? '\nMatériel : ' + incItemNames(i).join(', ') : ''),
      [i.action, ...i.log.map(e => fmtDT(e.at) + ' : ' + e.text)].filter(Boolean).join('\n') || '-', incOpen(i) ? 'À traiter' : 'Clôturé']),
    styles: { font: 'helvetica', fontSize: 7.6, cellPadding: 1.6, textColor: C.INK, lineColor: C.LINE, lineWidth: 0.15, overflow: 'linebreak', valign: 'top' },
    columnStyles: { 0: { cellWidth: 19 }, 1: { cellWidth: 25, fontStyle: 'bold' }, 2: { cellWidth: 15 }, 3: { cellWidth: 28 }, 5: { cellWidth: 40 }, 6: { cellWidth: 16 } },
    didParseCell: d => {
      if (d.section !== 'body') return;
      const c = d.column.index === 6 ? col[d.cell.raw] : d.column.index === 2 ? sevCol[d.cell.raw] : null;
      if (c) { d.cell.styles.textColor = c; d.cell.styles.fontStyle = 'bold'; }
    }
  });
  const pages = k.finish('Journal des incidents', `${org} - Journal des incidents`);
  return { doc, pages, name: `Journal-des-incidents_${today()}.pdf`, open };
}
async function makeIncidentJournal() {
  if (!S.incidents.length) return toast('Aucun incident à mettre dans le journal.');
  if (!pdfReady()) return toast('Le module PDF n\'est pas encore chargé. Connectez le téléphone à Internet une première fois, puis rouvrez l\'application.', 6000);
  toast('Préparation du journal…', 60000);
  let out;
  try { out = await buildIncidentJournal(); } catch (e) { console.error(e); return toast('Le journal n\'a pas pu être généré.'); }
  hideToast();
  const n = S.incidents.length;
  sharePdfSheet(out, {
    title: 'Journal des incidents prêt', tone: out.open ? 'warn' : 'ok',
    verdict: out.open ? `${n} incident(s), dont ${out.open} à traiter.` : `${n} incident(s), tous clôturés.`,
    email: S.settings.managerEmail || '', sendLabel: 'Envoyer au responsable', subject: 'Journal des incidents',
    body: `Bonjour${S.settings.manager ? ' ' + S.settings.manager : ''},\n\nVeuillez trouver ci-joint le journal des incidents que j'ai notés : ${n} incident(s)${out.open ? `, dont ${out.open} encore à traiter` : ', tous clôturés'}.\n\nCordialement,\n${S.settings.trainer || ''}`
  });
}

/* ================= Actions ================= */
Object.assign(ACT, {
  'inc-tab'(el) { incTab = el.dataset.t; render(); },
  'inc-new'(el) { incidentForm(null, { sessionId: el.dataset.s || '' }); },
  'inc-edit'() { incidentForm(R.inc); },
  async 'inc-photo'() {
    const i = R.inc;
    const shot = await openCamera((at, geo, kind) => [fmtDTs(at) + (kind === 'import' ? ' (photo importée)' : ''), geo ? 'GPS ' + fmtGeo(geo) : 'GPS indisponible', i.place || 'Lieu non renseigné', `Incident - ${i.type}`]);
    if (!shot) return;
    const id = uid();
    try { await DB.put('photos', id, Object.assign({ id, iid: i.id }, shot)); } catch (e) { return toast('Photo non enregistrée : le stockage du téléphone est plein.'); }
    i.photos.push(id); if (!i.geo && shot.geo) i.geo = shot.geo;
    save(); render();
  },
  'inc-photo-view'(el) {
    const i = R.inc, id = el.dataset.id;
    openPhoto(id, () => { i.photos = i.photos.filter(x => x !== id); save(); render(); });
  },
  async 'inc-note'() {
    const i = R.inc;
    const t = await incAskText({ title: 'Note de suivi', intro: 'Ce qui s\'est passé depuis : appel au responsable, réparation, réponse du client… La note est datée automatiquement.', placeholder: 'Ex. responsable prévenu par téléphone, pièce commandée', okLabel: 'Ajouter la note', empty: 'Écrivez la note de suivi.' });
    if (!t) return;
    i.log.push({ at: Date.now(), text: t }); save(); render(); toast('Note de suivi ajoutée.');
  },
  async 'inc-close'() {
    const i = R.inc;
    const t = await incAskText({ title: 'Clôturer l\'incident', intro: 'Comment l\'incident a-t-il été réglé ? Touchez une réponse ou écrivez la vôtre.', chips: INC_FIXES, placeholder: 'Ex. joint du vérin 3 remplacé', okLabel: 'Clôturer', empty: 'Indiquez comment l\'incident a été réglé.' });
    if (!t) return;
    Object.assign(i, { status: 'closed', closedAt: Date.now(), closeNote: t });
    i.log.push({ at: i.closedAt, text: 'Incident clôturé : ' + t });
    save(); buzz(40); render(); toast('Incident clôturé. Il reste dans le journal.');
  },
  async 'inc-reopen'() {
    const i = R.inc;
    if (!(await confirmBox('Rouvrir cet incident ? Il repassera dans la liste « À traiter ».', 'Rouvrir'))) return;
    Object.assign(i, { status: 'open', closedAt: null });
    i.log.push({ at: Date.now(), text: 'Incident rouvert' }); save(); render();
  },
  async 'inc-del'() {
    const i = R.inc;
    if (!(await confirmBox('Supprimer cet incident, son suivi et ses photos ? Il n\'en restera aucune trace. Pour le garder, clôturez-le plutôt.', 'Supprimer', true))) return;
    for (const id of i.photos) { await DB.del('photos', id).catch(() => {}); photoCache.delete(id); }
    S.incidents = S.incidents.filter(x => x.id !== i.id); save(); location.hash = '#/incidents';
  },
  'inc-pdf'() { makeIncidentPdf(R.inc); },
  'inc-journal'() { makeIncidentJournal(); }
});
