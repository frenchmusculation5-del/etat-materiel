'use strict';
/* Stock, transmissions et trajets.
   Le stock n'est jamais saisi à la main : il est recalculé à partir de ce qui a été validé
   (prises et déposes au box, états des lieux, transmissions), plus d'éventuelles corrections. */

Object.assign(ICON, {
  give: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h14M13 6l6 6-6 6"/></svg>',
  take: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H6M11 6l-6 6 6 6"/></svg>',
  msg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12.5h5"/></svg>',
  route: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7"/></svg>',
  user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.6-3.6 3.3-5.5 7-5.5s6.4 1.9 7 5.5"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16zM13 7l4 4"/></svg>'
});

/* ================= Calcul du stock ================= */
/* Rejoue dans l'ordre tout ce qui a été validé et renvoie, pour chaque matériel :
   ce que j'ai avec moi, ce qui est chez un collègue, ce qui manque, ce qui est au box, et son dernier état connu. */
/* Retire n pièces de chez les collègues (sauf `keep`), en commençant par celui qui en a le plus. Renvoie les noms concernés. */
function lentTake(x, n, keep) {
  const from = [];
  for (const [w, q] of [...x.lent.entries()].filter(e => e[0] !== keep).sort((a, b) => b[1] - a[1])) {
    if (n <= 0) break;
    const c = Math.min(q, n); n -= c;
    if (c < q) x.lent.set(w, q - c); else x.lent.delete(w);
    from.push(w);
  }
  return from;
}
const lentSum = x => [...x.lent.values()].reduce((a, b) => a + b, 0);
function stockState() {
  const st = new Map(S.items.map(i => [i.id, { item: i, moi: 0, manquant: 0, lent: new Map(), last: null, log: [] }]));
  const ev = [];
  for (const s of S.sessions) for (const ph of phasesOf(s)) { const p = s.phases[ph]; if (p.status === 'done') ev.push({ at: p.doneAt || 0, type: 'phase', s, ph }); }
  for (const s of S.sessions) for (const l of s.lines) if (l.removedAt) ev.push({ at: l.removedAt, type: 'leave', s, l });
  // Dès qu'un matériel est mis dans la liste d'une formation, il est considéré comme sorti : il est avec moi.
  for (const s of S.sessions) for (const l of s.lines) ev.push({ at: l.at || l.addedAt || s.createdAt || 0, type: 'pick', s, l });
  for (const t of S.transfers) if (t.status === 'done') ev.push({ at: t.doneAt || 0, type: 'transfer', t });
  for (const m of S.moves) ev.push({ at: m.at || 0, type: 'adjust', m });
  ev.sort((a, b) => a.at - b.at);
  const seen = new Map(); // dernière quantité constatée, par formation et par matériel
  const cut = new Map();  // ce qu'une remise à un collègue a retiré de ce suivi
  for (const e of ev) {
    if (e.type === 'phase') {
      const { s, ph } = e;
      for (const l of s.lines) {
        const c = s.phases[ph].checks[l.itemId], x = st.get(l.itemId); if (!c || !x) continue;
        const q = c.qty == null ? 0 : c.qty, k = s.id + ':' + l.itemId, prev = seen.get(k);
        if (prev == null) x.moi = Math.max(x.moi, q);
        else if (ph === phasesOf(s)[0]) x.moi = Math.max(0, x.moi + (q - prev)); // première étape : on ajuste à ce qui a vraiment été pris
        else if (q < prev) { x.moi = Math.max(0, x.moi - (prev - q)); x.manquant += prev - q; } // il en manque
        else if (q > prev) { x.manquant -= Math.min(x.manquant, q - prev); x.moi += q - prev; } // retrouvé
        seen.set(k, q);
        if (ph === 'depose' || (ph === 'fin' && isCentre(s))) { x.moi = Math.max(0, x.moi - q); seen.set(k, 0); } // rendu au box, ou au centre
        if (c.state && !c.van) x.last = { state: c.state, defects: c.defects || [], note: c.note || '', at: e.at, where: `${phDef(s, ph).label} · ${s.title}` };
        x.log.push({ at: e.at, text: `${phDef(s, ph).label} (${s.title}) : ${q}${c.van ? ', resté dans le camion' : c.state ? ', ' + STATES[c.state].label.toLowerCase() : ''}` });
      }
    } else if (e.type === 'pick') {
      const x = st.get(e.l.itemId); if (!x) continue;
      x.moi = Math.max(x.moi, e.l.qty); seen.set(e.s.id + ':' + e.l.itemId, e.l.qty);
      x.log.push({ at: e.at, text: `Sorti pour la formation « ${e.s.title} » : ${e.l.qty}` });
    } else if (e.type === 'leave') {
      // Matériel retiré d'une formation en cours : rendu au dépôt, ou gardé avec moi pour autre chose.
      const x = st.get(e.l.itemId), k = e.s.id + ':' + e.l.itemId, v = seen.get(k) || 0; if (!x) continue;
      if (e.l.removedWhy === 'box') x.moi = Math.max(0, x.moi - v);
      seen.set(k, 0);
      x.log.push({ at: e.at, text: `${e.l.removedWhy === 'box' ? 'Rendu au dépôt' : 'Retiré de la formation, gardé avec moi'} (${e.s.title})` });
    } else if (e.type === 'transfer') {
      const t = e.t, who = t.person || 'Personne non précisée';
      for (const l of t.lines) {
        const x = st.get(l.itemId); if (!x) continue;
        let via = [];
        if (t.dir === 'out') {
          // Ce que je dépose vient de ce que j'ai, sinon du dépôt ; à défaut, il était noté chez un autre collègue.
          const free = Math.max(0, x.item.qty - lentSum(x) - x.manquant);
          x.moi = Math.max(0, x.moi - l.qty);
          lentTake(x, l.qty - free, who);
          x.lent.set(who, (x.lent.get(who) || 0) + l.qty);
        } else {
          // Ce que je reçois vient d'abord de ce que cette personne détenait, puis de ce qui était noté chez d'autres collègues
          // (matériel rendu par un intermédiaire) : il ne doit jamais rester compté deux fois.
          const own = Math.min(x.lent.get(who) || 0, l.qty), left = (x.lent.get(who) || 0) - own;
          if (left > 0) x.lent.set(who, left); else x.lent.delete(who);
          via = lentTake(x, l.qty - own, who);
          x.moi += l.qty;
        }
        // Jamais plus de pièces que l'inventaire : on résorbe d'abord le manquant, puis le surplus.
        let over = x.moi + lentSum(x) + x.manquant - x.item.qty;
        if (over > 0) { const c = Math.min(x.manquant, over); x.manquant -= c; over -= c; }
        if (over > 0 && t.dir === 'in') x.moi = Math.max(0, x.moi - over);
        else if (over > 0) { const q = (x.lent.get(who) || 0) - over; if (q > 0) x.lent.set(who, q); else x.lent.delete(who); }
        for (const [k, v] of seen) {
          if (!k.endsWith(':' + l.itemId)) continue;
          if (t.dir === 'out') { const c = Math.min(v, l.qty); seen.set(k, v - c); cut.set(k, (cut.get(k) || 0) + c); }
          else { const back = Math.min(cut.get(k) || 0, l.qty); seen.set(k, v + back); cut.set(k, (cut.get(k) || 0) - back); }
        }
        if (l.state) x.last = { state: l.state, defects: l.defects || [], note: l.note || '', at: e.at, where: `${trVerb(t)} ${who}` };
        x.log.push({ at: e.at, text: `${t.dir === 'out' ? 'Déposé chez' : 'Reçu de'} ${who} : ${l.qty}${via.length ? ' (était noté chez ' + via.join(', ') + ')' : ''}` });
      }
    } else {
      const x = st.get(e.m.itemId); if (!x) continue;
      x.moi = Math.max(0, e.m.moi | 0); x.manquant = Math.max(0, e.m.manquant | 0);
      if (e.m.lent) x.lent = new Map(Object.entries(e.m.lent).filter(p => p[1] > 0));
      x.log.push({ at: e.at, text: `Correction manuelle : ${x.moi} avec moi${x.manquant ? ', ' + x.manquant + ' manquant' : ''}${e.m.lent ? ', ' + (Object.entries(e.m.lent).map(p => `chez ${p[0]} : ${p[1]}`).join(', ') || 'rien chez un collègue') : ''}${e.m.note ? ' (' + e.m.note + ')' : ''}` });
    }
  }
  for (const x of st.values()) {
    x.lentTotal = lentSum(x);
    x.box = Math.max(0, x.item.qty - x.moi - x.lentTotal - x.manquant);
  }
  return st;
}

/* ================= Journal des trajets ================= */
function kmBetween(a, b) {
  if (!a || !b) return null;
  const r = x => x * Math.PI / 180, dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
function journal() {
  const out = [];
  for (const s of S.sessions) {
    const phs = phasesOf(s), veh = s.vehicle ? ' ' + s.vehicle : '';
    phs.forEach((ph, i) => {
      const p = s.phases[ph]; if (p.status !== 'done') return;
      const n = s.lines.reduce((t, l) => { const c = p.checks[l.itemId]; return t + (c && c.qty ? c.qty : 0); }, 0);
      const prev = i > 0 ? s.phases[phs[i - 1]] : null;
      // Un déplacement a lieu avant le début (box → formation) et avant la dépose (formation → box).
      const km = (ph === 'debut' || ph === 'depose') && prev && prev.status === 'done' ? kmBetween(prev.geo, p.geo) : null;
      const route = isCentre(s) ? `${ph === 'debut' ? 'Matériel pris au centre' : 'Matériel rendu au centre'} : ${placeOf(s) || 'centre'}` : ph === 'prise' ? `${s.boxPlace || 'Box'} → véhicule${veh}`
        : ph === 'debut' ? `Arrivée : ${placeOf(s) || 'lieu de formation'}`
        : ph === 'fin' ? `Fin sur place : ${placeOf(s) || 'lieu de formation'}`
        : `Véhicule${veh} → ${s.boxPlace || 'Box'}`;
      out.push({ at: p.doneAt, icon: PHASE_ICON[ph], title: phDef(s, ph).label, sub: s.title, route, geo: p.geo, n, km, href: '#/f/' + s.id, cls: ph, kind: 'phase', id: s.id, ph });
    });
  }
  for (const t of S.transfers) if (t.status === 'done') {
    out.push({ at: t.doneAt, icon: t.dir === 'out' ? 'give' : 'take', title: `${trVerb(t)} ${t.person || '?'}`, sub: trRef(t),
      route: t.place || '', geo: t.geo, n: t.lines.reduce((a, l) => a + l.qty, 0), km: null, href: '#/t/' + t.id, cls: 'tr', kind: 'tr', id: t.id });
  }
  for (const m of S.moves) {
    const it = S.items.find(i => i.id === m.itemId);
    out.push({ at: m.at, icon: 'edit', title: 'Correction du stock', sub: it ? it.name : 'Matériel supprimé', route: m.note || '', geo: null, n: null, km: null, href: '#/stock', cls: 'adj', kind: 'adj', id: m.id || String(m.at) });
  }
  return out.sort((a, b) => b.at - a.at);
}

/* ================= Transmissions : modèle ================= */
const personList = () => [...new Set(S.transfers.map(t => String(t.person || '').trim()).filter(Boolean))];
const trRef = t => 'TR-' + new Date(t.createdAt).toISOString().slice(0, 10).replace(/-/g, '') + '-' + t.id.slice(-4).toUpperCase();
const trVerb = t => (t.dir === 'out' ? 'Dépose à' : 'Réception de');
function trIssues(l) {
  const out = [];
  if (!(l.qty > 0)) out.push('quantité');
  if (!l.state) out.push('état');
  if ((l.state === 'defaut' || l.state === 'hs') && !l.defects.length && !l.note.trim()) out.push('défaut à préciser');
  return out;
}
const trPhotoIds = t => [...(t.shots || []), ...t.lines.flatMap(l => l.photos || [])];
const trLine = (it, qty) => Object.assign(makeLine(it, qty), { state: null, defects: [], note: '', photos: [] });

/* ================= Écran Stock ================= */
let stockTab = 'moi', stockQ = '', stockDepot = 'all';
/* Limite une liste au stock choisi en haut de l'écran ('all' = tous, '' = non classé). */
const inDepot = x => stockDepot === 'all' || (x.item.depot || '') === stockDepot;
function stockRow(x, q, extra) {
  const it = x.item, st = x.last ? STATES[x.last.state] : null;
  return `<button class="item" data-act="stock-item" data-id="${it.id}">
    <span class="qty-badge">${q}</span>
    <span class="item-main"><span class="item-name">${esc(it.name)}</span><br><span class="item-sub">${esc([CATS[it.cat] ? CATS[it.cat].label : '', it.code, extra || ''].filter(Boolean).join(' · '))}</span></span>
    <span class="item-side">${st ? `<span class="chip ${st.cls}">${st.label}</span>` : '<span class="chip todo">État non relevé</span>'}</span>
  </button>`;
}
function stockListHTML(all) {
  const q = norm(stockQ), hit = x => !q || [x.item.name, x.item.code, x.item.serial].some(v => norm(v).includes(q));
  const byCat = (rows, qOf) => Object.keys(CATS).map(cat => {
    const sub = rows.filter(x => x.item.cat === cat).sort((a, b) => a.item.name.localeCompare(b.item.name, 'fr', { numeric: true }));
    return sub.length ? `<div class="stack tight"><div class="group-title">${CATS[cat].label} (${sub.reduce((t, x) => t + qOf(x), 0)})</div><div class="list">${sub.map(x => stockRow(x, qOf(x), x.last ? 'vu le ' + fmtDT(x.last.at).slice(0, 10) : '')).join('')}</div></div>` : '';
  }).join('');
  const empty = t => `<div class="card empty-s"><p class="muted">${t}</p></div>`;
  // Une recherche regarde partout (avec moi, chez un collègue, au dépôt, manquant) et dit où se trouve chaque matériel.
  if (q) {
    const rows = all.filter(hit).sort((a, b) => a.item.name.localeCompare(b.item.name, 'fr', { numeric: true }));
    const where = x => [x.moi ? 'avec moi : ' + x.moi : '', ...[...x.lent].map(p => `chez ${p[0]} : ${p[1]}`), x.manquant ? 'manquant : ' + x.manquant : '', x.box ? 'au dépôt : ' + x.box : ''].filter(Boolean).join(', ');
    return rows.length ? `<div class="stack tight"><div class="group-title">Trouvé dans tout le stock (${rows.length})</div><div class="list">${rows.map(x => stockRow(x, x.item.qty, where(x))).join('')}</div></div>` : empty('Aucun matériel ne correspond à cette recherche.');
  }
  if (stockTab === 'moi') { const rows = all.filter(x => x.moi > 0 && hit(x)); return rows.length ? byCat(rows, x => x.moi) : empty('Vous n\'avez aucun matériel avec vous pour le moment. Il arrive ici dès qu\'une prise au box ou un début de formation est validé.'); }
  if (stockTab === 'box') { const rows = all.filter(x => x.box > 0 && hit(x)); return rows.length ? byCat(rows, x => x.box) : empty('Rien au dépôt pour ce stock.'); }
  if (stockTab === 'manquant') { const rows = all.filter(x => x.manquant > 0 && hit(x)); return rows.length ? byCat(rows, x => x.manquant) : empty('Aucun matériel manquant.'); }
  const people = new Map();
  for (const x of all) if (hit(x)) for (const [who, n] of x.lent) { if (!people.has(who)) people.set(who, []); people.get(who).push({ x, n }); }
  if (!people.size) return empty('Aucun matériel chez un collègue.');
  return [...people.entries()].map(([who, rows]) => `<div class="stack tight"><div class="group-title">Chez ${esc(who)} (${rows.reduce((t, r) => t + r.n, 0)})</div><div class="list">${rows.map(r => stockRow(r.x, r.n)).join('')}</div></div>`).join('');
}
function viewStock() {
  const every = [...stockState().values()], depots = depotList(), loose = every.some(x => !x.item.depot);
  if (stockDepot !== 'all' && stockDepot !== '' && !depots.includes(stockDepot)) stockDepot = 'all';
  const all = every.filter(inDepot), sum = f => all.reduce((t, x) => t + f(x), 0);
  const chip = (k, label) => `<button data-act="stock-depot" data-d="${esc(k)}" class="${stockDepot === k ? 'on' : ''}">${esc(label)} <span class="num">(${every.filter(x => k === 'all' || (x.item.depot || '') === k).reduce((t, x) => t + x.item.qty, 0)})</span></button>`;
  const n = { moi: sum(x => x.moi), lent: sum(x => x.lentTotal), box: sum(x => x.box), manquant: sum(x => x.manquant) };
  if (stockTab === 'manquant' && !n.manquant) stockTab = 'moi';
  const drafts = S.transfers.filter(t => t.status !== 'done');
  const tile = (k, label, cls) => `<button class="tile ${cls} ${stockTab === k ? 'on' : ''}" data-act="stock-tab" data-t="${k}"><strong class="num">${n[k]}</strong><span>${label}</span></button>`;
  if (!S.items.length) {
    return `<div class="card empty"><div class="empty-ico">${ICON.box}</div><h2>Pas encore de matériel</h2>
      <p class="muted">Ajoutez votre matériel dans l'onglet Matériel : le stock se met ensuite à jour tout seul à chaque étape validée.</p>
      <a class="btn primary block" href="#/materiel">Ouvrir le matériel</a></div>`;
  }
  return `<div class="stack">
    ${depots.length ? `<div class="subtabs">${chip('all', 'Tous')}${depots.map(d => chip(d, d)).join('')}${loose ? chip('', 'Non classé') : ''}</div>` : ''}
    <div class="tiles">${tile('moi', 'Avec moi', 'brand')}${tile('lent', 'Chez un collègue', 'info')}${tile('box', 'Au dépôt', 'soft')}${n.manquant ? tile('manquant', 'Manquant', 'bad') : ''}</div>
    <div class="actions">
      <button class="btn primary" data-act="tr-new" data-dir="out">${ICON.give} Déposer</button>
      <button class="btn" data-act="tr-new" data-dir="in">${ICON.take} Recevoir</button>
      <button class="btn wide" data-act="stock-msg">${ICON.msg} Message de situation</button>
    </div>
    ${drafts.map(t => `<a class="card draft stack tight" href="#/t/${t.id}">
      <div class="row between"><div class="card-title grow">${trVerb(t)} ${esc(t.person || '…')}</div><span class="chip warn">À terminer</span></div>
      <div class="muted small">${t.lines.length} matériel(s) · commencé le ${fmtDT(t.createdAt)}</div></a>`).join('')}
    <input class="input" id="stock-q" type="search" placeholder="Rechercher dans le stock" value="${esc(stockQ)}">
    <div class="stack" id="stock-list">${stockListHTML(all)}</div>
  </div>`;
}

/* Fiche de situation d'un matériel : où il est, son dernier état, son historique, et une correction possible. */
function openStockItem(id) {
  const x = stockState().get(id); if (!x) return;
  const it = x.item; let moi = x.moi, manquant = x.manquant;
  const lent = new Map(x.lent), lentNow = () => [...lent.values()].reduce((a, b) => a + b, 0);
  const lentChanged = () => [...lent].some(p => p[1] !== (x.lent.get(p[0]) || 0));
  const sh = openSheet('<div class="pad stack" id="si-body"></div>');
  const body = $('#si-body', sh);
  const draw = () => {
    const box = Math.max(0, it.qty - moi - lentNow() - manquant), changed = moi !== x.moi || manquant !== x.manquant || lentChanged();
    const mine = S.moves.filter(m => m.itemId === it.id).sort((a, b) => a.at - b.at);
    const step = (k, v) => `<span class="stepper sm"><button data-s="${k}-" aria-label="Moins">−</button><span>${v}</span><button data-s="${k}+" aria-label="Plus">+</button></span>`;
    body.innerHTML = `
      <div class="stack tight"><h2>${esc(it.name)}</h2>
        <p class="muted small">${esc([CATS[it.cat] ? CATS[it.cat].label : '', it.code, it.serial ? 'N° ' + it.serial : ''].filter(Boolean).join(' · '))}</p></div>
      ${refPhoto(it.photo)}
      ${x.last ? `<div class="banner ${x.last.state === 'ok' ? 'ok' : 'warn'}"><strong>${STATES[x.last.state].label}</strong>, constaté le ${fmtDT(x.last.at)}<br><span class="small">${esc(x.last.where)}</span>${x.last.defects.length ? '<br>' + esc(x.last.defects.join(' ; ')) : ''}${x.last.note ? '<br>« ' + esc(x.last.note) + ' »' : ''}</div>`
        : '<div class="banner info">Aucun état relevé pour ce matériel.</div>'}
      <div class="stack tight"><span class="label">Où il se trouve (${it.qty} à l'inventaire)</span>
        <div class="where"><span>Avec moi</span>${step('moi', moi)}</div>
        ${[...lent.entries()].map(([who, q], i) => `<div class="where"><span>Chez ${esc(who)}</span><span class="stepper sm"><button data-s="l-" data-i="${i}" aria-label="Moins">−</button><span>${q}</span><button data-s="l+" data-i="${i}" aria-label="Plus">+</button></span></div>`).join('')}
        ${changed ? '' : [...lent.entries()].map(([who, q], i) => q > 0 ? `<button class="btn primary block" data-s="back" data-i="${i}">${ICON.take} Je l'ai récupéré de ${esc(who)}</button>` : '').join('')}
        ${!changed && !lentNow() && moi < it.qty ? `<button class="btn primary block" data-s="mine">${ICON.take} ${it.qty === 1 ? 'Je l\'ai avec moi' : 'J\'ai les ' + it.qty + ' avec moi'}</button>` : ''}
        <div class="where"><span>Manquant</span>${step('mq', manquant)}</div>
        <div class="where"><span>Au dépôt${it.depot ? ' (stock ' + esc(it.depot) + ')' : ''}</span><strong class="num">${box}</strong></div>
        <p class="muted small">Le stock suit ce que vous validez. Corrigez ici seulement si la réalité est différente${lent.size ? ' : par exemple, baissez « Chez … » si le matériel n\'y est plus' : ''}.</p>
      </div>
      ${x.log.length ? `<div class="stack tight"><span class="label">Historique</span><ul class="hist">${x.log.slice(-6).reverse().map(l => `<li><span class="muted num">${fmtDT(l.at)}</span><br>${esc(l.text)}</li>`).join('')}</ul></div>` : ''}
      ${mine.length && !changed ? `<button class="btn block" data-s="undo">Annuler ma dernière correction (${fmtDT(mine[mine.length - 1].at)})</button>` : ''}
      <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Fermer</button>${changed ? '<button class="btn primary" data-s="save">Enregistrer la correction</button>' : ''}</div>`;
  };
  body.addEventListener('click', e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    const room = it.qty - lentNow(), who = b.dataset.i != null ? [...lent.keys()][+b.dataset.i] : null;
    switch (b.dataset.s) {
      case 'back': {
        // Récupéré sans bon de réception : il quitte le collègue et revient avec moi, en un geste.
        // S'il était aussi noté manquant, il ne l'est plus : je l'ai entre les mains.
        const q = lent.get(who); lent.set(who, 0);
        const room = it.qty - lentNow() - moi; manquant = Math.max(0, Math.min(manquant, room - q)); moi = Math.min(it.qty - manquant - lentNow(), moi + q);
        S.moves.push({ id: uid(), at: Date.now(), itemId: it.id, moi, manquant, note: 'récupéré de ' + who, lent: Object.fromEntries(lent) });
        save(); buzz(20); closeSheet(sh, true); toast(`Remis dans votre stock : ${it.name}.`, 4000); render(); return;
      }
      case 'mine':
        // Au dépôt ou noté manquant alors que je l'ai : il passe avec moi en un geste.
        moi = it.qty; manquant = 0;
        S.moves.push({ id: uid(), at: Date.now(), itemId: it.id, moi, manquant, note: 'je l\'ai avec moi' });
        save(); buzz(20); closeSheet(sh, true); toast(`Remis dans votre stock : ${it.name}.`, 4000); render(); return;
      case 'l-': lent.set(who, Math.max(0, lent.get(who) - 1)); break;
      case 'l+': if (moi + manquant < room) lent.set(who, lent.get(who) + 1); else return toast('Tout l\'inventaire est déjà réparti.');
        break;
      case 'undo':
        // Une correction faite par erreur s'annule : le stock est recalculé comme si elle n'avait pas eu lieu.
        confirmBox('Annuler votre dernière correction sur ce matériel ? Le stock revient à ce qu\'il était avant.', 'Annuler la correction').then(ok => {
          if (!ok) return;
          const last = S.moves.filter(m => m.itemId === it.id).sort((a, b) => a.at - b.at).pop();
          S.moves = S.moves.filter(m => m !== last);
          save(); closeSheet(sh, true); render(); toast('Correction annulée.'); openStockItem(id);
        });
        return;
      case 'moi-': moi = Math.max(0, moi - 1); break;
      case 'moi+': if (moi + manquant < room) moi++; else return toast('Tout l\'inventaire est déjà réparti.');
        break;
      case 'mq-': manquant = Math.max(0, manquant - 1); break;
      case 'mq+': if (moi + manquant < room) manquant++; else if (moi > 0) { moi--; manquant++; } else return;
        break;
      case 'save':
        S.moves.push(Object.assign({ id: uid(), at: Date.now(), itemId: it.id, moi, manquant, note: '' }, lentChanged() ? { lent: Object.fromEntries(lent) } : {}));
        save(); closeSheet(sh, true); toast('Stock corrigé.'); render(); return;
    }
    draw();
  });
  draw();
}

/* ================= Message de situation ================= */
function stockMessage(o) {
  const all = [...stockState().values()], now = Date.now(), L = [];
  const mine = all.filter(x => x.moi > 0), miss = all.filter(x => x.manquant > 0), atBox = all.filter(x => x.box > 0);
  const lentRows = all.filter(x => x.lentTotal > 0);
  const pcs = (rows, f) => rows.reduce((t, x) => t + f(x), 0);
  // Le code n'est pas répété quand il figure déjà dans le nom (cas des PC).
  const ref = it => {
    const bits = [it.code && !it.name.includes(it.code) ? it.code : '', it.serial && it.serial !== it.code ? 'n° ' + it.serial : ''].filter(Boolean);
    return `${it.name}${it.depot ? ' [stock ' + it.depot + ']' : ''}${bits.length ? ' (' + bits.join(', ') + ')' : ''}`;
  };
  const stateText = x => {
    if (!x.last) return 'état non relevé';
    const d = [STATES[x.last.state].label.toLowerCase()];
    if (x.last.defects.length) d.push(x.last.defects.join(', ').toLowerCase());
    if (x.last.note) d.push('« ' + x.last.note + ' »');
    return d.join(' - ') + ', vu le ' + fmtDT(x.last.at).slice(0, 10);
  };
  const byCat = (rows, qOf, line) => Object.keys(CATS).forEach(cat => {
    const sub = rows.filter(x => x.item.cat === cat).sort((a, b) => a.item.name.localeCompare(b.item.name, 'fr', { numeric: true }));
    if (!sub.length) return;
    if (o.detail === 'full') { L.push(CATS[cat].label + ' :'); sub.forEach(x => L.push('- ' + line(x))); }
    else L.push(`- ${CATS[cat].label} : ${pcs(sub, qOf)} pièce(s)`);
  });
  L.push(`Bonjour${o.name ? ' ' + o.name : ''},`, '');
  if (!mine.length && !lentRows.length && !miss.length) {
    L.push(`À ce jour (${fmtDT(now)}), je n'ai aucun matériel de formation avec moi : tout est au dépôt.`);
  } else {
    L.push(o.to === 'resp' ? `Voici le point sur le matériel de formation que j'ai en ma possession au ${fmtDT(now)}.`
      : `Voici le matériel de formation que j'ai avec moi en ce moment (${fmtDT(now)}).`, '');
    if (mine.length) {
      L.push(`MATÉRIEL AVEC MOI : ${pcs(mine, x => x.moi)} pièce(s), ${mine.length} référence(s)`);
      byCat(mine, x => x.moi, x => `${x.moi} x ${ref(x.item)} : ${stateText(x)}`);
      L.push('');
    }
    if (lentRows.length) {
      L.push(`MATÉRIEL DÉPOSÉ CHEZ UN COLLÈGUE : ${pcs(lentRows, x => x.lentTotal)} pièce(s)`);
      const people = new Map();
      for (const x of lentRows) for (const [who, q] of x.lent) { if (!people.has(who)) people.set(who, []); people.get(who).push(`${q} x ${o.detail === 'full' ? ref(x.item) : x.item.name}`); }
      for (const [who, rows] of people) L.push(`- Chez ${who} : ${rows.join(' ; ')}`);
      L.push('');
    }
    if (miss.length) {
      L.push(`MATÉRIEL MANQUANT : ${pcs(miss, x => x.manquant)} pièce(s)`);
      miss.forEach(x => L.push(`- ${x.manquant} x ${ref(x.item)}`));
      L.push('');
    }
    const bad = mine.filter(x => x.last && x.last.state !== 'ok');
    if (bad.length) {
      L.push(`POINTS D'ATTENTION : ${bad.length} matériel(s)`);
      bad.forEach(x => L.push(`- ${x.item.name} : ${stateText(x)}`));
      L.push('');
    } else if (mine.length) L.push('Aucun défaut à signaler sur le matériel que j\'ai avec moi.', '');
  }
  if (o.withBox && atBox.length) {
    const groups = [...depotList().map(d => [d, atBox.filter(x => x.item.depot === d)]), ['', atBox.filter(x => !depotList().includes(x.item.depot || ''))]];
    for (const [d, rows] of groups) {
      if (!rows.length) continue;
      L.push(`${d ? 'AU DÉPÔT, STOCK ' + d.toUpperCase() : 'AU DÉPÔT, NON CLASSÉ'} : ${pcs(rows, x => x.box)} pièce(s), ${rows.length} référence(s)`);
      byCat(rows, x => x.box, x => `${x.box} x ${ref(x.item)}`);
      L.push('');
    }
  }
  if (L[L.length - 1] !== '') L.push('');
  L.push(o.to === 'resp' ? 'Je reste à votre disposition pour toute précision.' : 'N\'hésite pas si tu as besoin de l\'un de ces matériels.', '');
  L.push(o.to === 'resp' ? 'Cordialement,' : 'Bonne journée,', S.settings.trainer || '');
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
function openStockMessage() {
  const o = { to: 'resp', name: S.settings.manager || '', detail: 'full', withBox: false };
  const sh = openSheet('<div class="pad stack" id="msg-body"></div>');
  const body = $('#msg-body', sh);
  const seg = (k, opts) => `<div class="seg two-opt">${opts.map(([v, l]) => `<button data-m="${k}" data-v="${v}" class="ok ${o[k] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const draw = () => {
    body.innerHTML = `<h2>Message de situation</h2>
      <p class="muted small">Un message prêt à envoyer qui détaille le matériel que vous avez. Vous pouvez le retoucher avant l'envoi.</p>
      <div class="stack tight"><span class="label">Pour qui ?</span>${seg('to', [['resp', 'Mon responsable'], ['coll', 'Un collègue']])}</div>
      <label class="field"><span>Prénom ou nom du destinataire</span><input id="msg-name" list="msg-people" value="${esc(o.name)}" autocomplete="off"></label>
      <datalist id="msg-people">${personList().map(p => `<option value="${esc(p)}"></option>`).join('')}</datalist>
      <div class="stack tight"><span class="label">Niveau de détail</span>${seg('detail', [['full', 'Détaillé'], ['short', 'Résumé']])}</div>
      <label class="check"><input type="checkbox" id="msg-box" ${o.withBox ? 'checked' : ''}><span>Ajouter ce qui est resté au dépôt</span></label>
      <label class="field"><span>Message</span><textarea id="msg-text" class="msg-text" spellcheck="true">${esc(stockMessage(o))}</textarea></label>
      <div class="actions">
        <button class="btn primary" data-m="share">Partager</button>
        <button class="btn" data-m="copy">Copier</button>
        <button class="btn wide" data-m="mail">Envoyer par e-mail</button>
      </div>
      <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Fermer</button></div>`;
  };
  body.addEventListener('change', e => {
    if (e.target.id === 'msg-name') { o.name = e.target.value.trim(); draw(); }
    if (e.target.id === 'msg-box') { o.withBox = e.target.checked; draw(); }
  });
  body.addEventListener('click', async e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const k = b.dataset.m, text = $('#msg-text', body).value, subject = 'Point sur le matériel de formation';
    if (k === 'to') { o.to = b.dataset.v; o.name = o.to === 'resp' ? (S.settings.manager || '') : ''; return draw(); }
    if (k === 'detail') { o.detail = b.dataset.v; return draw(); }
    if (k === 'copy') {
      try { await navigator.clipboard.writeText(text); } catch (err) { const ta = $('#msg-text', body); ta.select(); document.execCommand('copy'); }
      return toast('Message copié.');
    }
    if (k === 'share') {
      if (!navigator.share) return toast('Le partage n\'est pas disponible ici : utilisez Copier.');
      try { await navigator.share({ title: subject, text }); } catch (err) { /* partage annulé */ }
      return;
    }
    if (k === 'mail') location.href = `mailto:${encodeURIComponent(o.to === 'resp' ? (S.settings.managerEmail || '') : '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
  });
  draw();
}

/* ================= Écran Trajets ================= */
function viewTrajets() {
  const ev = journal();
  if (!ev.length) {
    return `<div class="card empty"><div class="empty-ico">${ICON.route}</div><h2>Aucun trajet pour l'instant</h2>
      <p class="muted">Chaque étape validée (prise au box, début, fin, dépose) et chaque transmission apparaît ici, avec l'heure, le lieu et la position.</p></div>`;
  }
  const since = Date.now() - 30 * 86400000, recent = ev.filter(e => e.at >= since);
  const km = recent.reduce((t, e) => t + (e.km || 0), 0);
  const days = new Map();
  for (const e of ev) { const d = new Date(e.at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); if (!days.has(d)) days.set(d, []); days.get(d).push(e); }
  return `<div class="stack">
    <div class="tiles three">
      <div class="tile soft"><strong class="num">${recent.length}</strong><span>Mouvements sur 30 jours</span></div>
      <div class="tile soft"><strong class="num">${recent.filter(e => e.cls === 'tr').length}</strong><span>Déposes à un collègue</span></div>
      <div class="tile soft"><strong class="num">${km >= 1 ? '≈ ' + Math.round(km) : '–'}</strong><span>km à vol d'oiseau</span></div>
    </div>
    ${[...days.entries()].map(([d, list]) => `<div class="stack tight"><div class="group-title">${esc(d)}</div><div class="card timeline">${list.map(e => `
      <a class="tl ${e.cls}" href="#/trajets" data-act="mv-open" data-kind="${e.kind}" data-id="${esc(e.id)}" data-ph="${e.ph || ''}">
        <span class="tl-ico">${ICON[e.icon] || ICON.route}</span>
        <span class="grow">
          <span class="row between"><strong>${esc(e.title)}</strong><span class="muted small num">${fmtTime(e.at)}</span></span>
          <span class="muted small">${esc(e.sub)}</span>
          ${e.route ? `<br><span class="small">${esc(e.route)}</span>` : ''}
          <br><span class="muted small num">${[e.n != null ? e.n + ' pièce(s)' : '', e.km != null && e.km >= 0.5 ? '≈ ' + Math.round(e.km) + ' km depuis l\'étape précédente' : '', e.geo ? 'GPS ±' + e.geo.acc + ' m' : ''].filter(Boolean).join(' · ')}</span>
        </span>
      </a>`).join('')}</div></div>`).join('')}
    <p class="muted small center">Touchez un mouvement pour voir son détail, le corriger ou l'annuler.</p>
    <p class="muted small center">Les distances sont calculées en ligne droite entre deux positions GPS validées : la route réelle est plus longue.</p>
  </div>`;
}

/* Détail d'un mouvement du journal : ce qui a bougé, et de quoi le corriger ou l'annuler sans chercher ailleurs. */
function openMove(kind, id, ph) {
  const foot = '<div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Fermer</button></div>';
  const chip = st => (st && STATES[st] ? `<span class="chip ${STATES[st].cls}">${STATES[st].label}</span>` : '');
  const row = (name, qty, side) => `<div class="item"><span class="qty-badge">${qty}</span><span class="item-main"><span class="item-name">${esc(name)}</span></span><span class="item-side">${side || ''}</span></div>`;
  const go = (sh, hash) => { closeSheet(sh, true); location.hash = hash; };
  if (kind === 'adj') {
    const m = S.moves.find(x => (x.id || String(x.at)) === id); if (!m) return;
    const it = S.items.find(i => i.id === m.itemId);
    const sh = openSheet(`<div class="pad stack">
      <div class="stack tight"><h2>Correction du stock</h2><p class="muted small">${fmtDT(m.at)}</p></div>
      <dl class="info"><dt>Matériel</dt><dd>${esc(it ? it.name : 'Matériel supprimé')}</dd>
        <dt>Avec moi</dt><dd>${m.moi | 0}</dd>
        ${m.manquant ? `<dt>Manquant</dt><dd>${m.manquant | 0}</dd>` : ''}
        ${m.lent ? Object.entries(m.lent).map(p => `<dt>Chez ${esc(p[0])}</dt><dd>${p[1]}</dd>`).join('') : ''}
        ${m.note ? `<dt>Remarque</dt><dd>${esc(m.note)}</dd>` : ''}</dl>
      <p class="muted small">Si cette correction était une erreur, annulez-la : le stock est recalculé comme si elle n'avait pas eu lieu.</p>
      <button class="btn danger block" data-m="undo">Annuler cette correction</button>
      ${it ? '<button class="btn block" data-m="item">Voir où se trouve ce matériel</button>' : ''}
      ${foot}</div>`);
    sh.addEventListener('click', async e => {
      const b = e.target.closest('[data-m]'); if (!b) return;
      if (b.dataset.m === 'item') { closeSheet(sh, true); openStockItem(it.id); return; }
      if (!(await confirmBox('Annuler cette correction ? Le stock revient à ce qu\'il était sans elle.', 'Annuler la correction', true))) return;
      S.moves = S.moves.filter(x => x !== m); save(); closeSheet(sh, true); render(); toast('Correction annulée : le stock est recalculé.');
    });
    return;
  }
  if (kind === 'tr') {
    const t = S.transfers.find(x => x.id === id); if (!t) return;
    const word = t.dir === 'out' ? 'dépose' : 'réception';
    const sh = openSheet(`<div class="pad stack">
      <div class="stack tight"><h2>${trVerb(t)} ${esc(t.person || '?')}</h2><p class="muted small">${esc([fmtDT(t.doneAt || t.createdAt), t.place, trRef(t)].filter(Boolean).join(' · '))}</p></div>
      <div class="list">${t.lines.map(l => row(lineInfo(l).name, l.qty, chip(l.state))).join('')}</div>
      <p class="muted small">${t.dir === 'out' ? 'Ce matériel a quitté votre stock pour aller chez ce collègue.' : 'Ce matériel est revenu dans votre stock.'} Si c'était une erreur, supprimez ce mouvement : le stock est recalculé sans lui.</p>
      <button class="btn primary block" data-m="open">Ouvrir la ${word} (voir, corriger, PDF)</button>
      <button class="btn danger block" data-m="del">Supprimer ce mouvement</button>
      ${foot}</div>`);
    sh.addEventListener('click', async e => {
      const b = e.target.closest('[data-m]'); if (!b) return;
      if (b.dataset.m === 'open') return go(sh, '#/t/' + t.id);
      if (!(await confirmBox(`Supprimer cette ${word} et ses photos ? Le bon signé sera perdu et le stock recalculé sans elle.`, 'Supprimer', true))) return;
      for (const pid of trPhotoIds(t)) await DB.del('photos', pid).catch(() => {});
      S.transfers = S.transfers.filter(x => x.id !== t.id); save(); closeSheet(sh, true); render(); toast(`${t.dir === 'out' ? 'Dépose supprimée' : 'Réception supprimée'} : le stock est recalculé.`);
    });
    return;
  }
  const s = S.sessions.find(x => x.id === id); if (!s || !s.phases[ph]) return;
  const p = s.phases[ph];
  const rows = s.lines.map(l => {
    const c = p.checks[l.itemId]; if (!c) return '';
    return row(lineInfo(l).name, c.qty == null ? '–' : c.qty, c.van ? '<span class="chip info wrap">Dans le camion</span>' : c.given ? `<span class="chip info wrap">Remis à ${esc(c.given)}</span>` : chip(c.state));
  }).join('');
  const sh = openSheet(`<div class="pad stack">
    <div class="stack tight"><h2>${esc(phDef(s, ph).label)}</h2><p class="muted small">${esc(s.title)}</p></div>
    <dl class="info"><dt>Validé le</dt><dd>${fmtDT(p.doneAt)}</dd>
      ${p.signer ? `<dt>Signataire</dt><dd>${esc(p.signer)}</dd>` : ''}
      <dt>Position</dt><dd>${p.geo ? 'GPS ±' + p.geo.acc + ' m' : 'GPS indisponible'}</dd></dl>
    ${rows ? `<div class="list">${rows}</div>` : ''}
    <p class="muted small">Pour corriger cette étape, ouvrez-la puis touchez « Rouvrir pour corriger ».</p>
    <button class="btn primary block" data-m="step">Ouvrir cette étape (voir ou corriger)</button>
    <button class="btn block" data-m="sess">Ouvrir la formation</button>
    ${foot}</div>`);
  sh.addEventListener('click', e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    go(sh, b.dataset.m === 'step' ? `#/f/${s.id}/${ph}` : '#/f/' + s.id);
  });
}
Object.assign(ACT, { 'mv-open'(el) { openMove(el.dataset.kind, el.dataset.id, el.dataset.ph); } });

/* ================= Onglet Dépose : la liste des déposes à un collègue ================= */
/* Où en est une dépose : collègue renseigné, matériel choisi, états complets, signatures. */
function trSteps(t) {
  const person = !!t.person, items = t.lines.length > 0, checked = items && !t.lines.some(l => trIssues(l).length), signed = t.status === 'done';
  return { person, items, checked, signed, pct: Math.round(([person, items, checked, signed].filter(Boolean).length / 4) * 100) };
}
function viewDepose() {
  const list = [...S.transfers].sort((a, b) => (b.doneAt || b.createdAt) - (a.doneAt || a.createdAt));
  if (!list.length) {
    return `<div class="card empty">
      <div class="empty-ico">${ICON.give}</div>
      <h2>Aucune dépose pour l'instant</h2>
      <p class="muted">Quand vous laissez du matériel à un collègue, créez une dépose : vous choisissez le matériel, vous notez son état, vous signez tous les deux, et le bon PDF part au responsable.</p>
      <button class="btn primary big block" data-act="tr-new" data-dir="out">Déposer du matériel à un collègue</button>
      <button class="btn ghost block" data-act="tr-new" data-dir="in">Recevoir du matériel d'un collègue</button>
    </div>`;
  }
  return `<div class="stack">${list.map(t => {
    const st = trSteps(t), dot = (ok, label) => `<span class="dot ${ok ? 'done' : ''}"><i></i>${label}</span>`;
    return `<a class="card sess stack tight" href="#/t/${t.id}">
      <div class="row between"><div class="card-title grow">${trVerb(t)} ${esc(t.person || '…')}</div><span class="chip ${st.signed ? 'ok' : 'warn'}">${st.signed ? 'Validée' : 'À terminer'}</span></div>
      <div class="muted small">${esc([fmtDT(t.doneAt || t.createdAt), t.place].filter(Boolean).join(' · '))}</div>
      <div class="progress slim"><i style="width:${st.pct}%"></i></div>
      <div class="dots">${dot(st.person, 'Collègue')}${dot(st.items, 'Matériel')}${dot(st.checked, 'État')}${dot(st.signed, 'Signatures')}<span class="dots-end muted num">${t.lines.reduce((a, l) => a + l.qty, 0)} pièce(s)</span></div>
    </a>`;
  }).join('')}
    <button class="btn ghost block" data-act="tr-new" data-dir="in">${ICON.take} Recevoir du matériel d'un collègue</button>
  </div>
  <button class="fab" data-act="tr-new" data-dir="out">+ Nouvelle dépose</button>`;
}

/* ================= Une dépose, étape par étape (comme une formation) ================= */
function viewTransfer(t) {
  const ro = t.status === 'done', out = t.dir === 'out', st = trSteps(t), shots = t.shots || [];
  const bad = t.lines.filter(l => trIssues(l).length).length, pieces = t.lines.reduce((a, l) => a + l.qty, 0);
  const cur = !st.person ? 1 : !st.items ? 2 : !st.checked ? 3 : !st.signed ? 4 : 5;
  const step = (n, done, locked, title, hint, body) => `<div class="step ${done ? 'done' : ''} ${locked ? 'locked' : ''} ${cur === n ? 'current' : ''}"><div class="step-n">${done ? ICON.check : locked ? ICON.lock : n}</div><div class="grow stack tight">
      <h3>${title}</h3><p class="muted small">${hint}</p>${body || ''}</div></div>`;
  const rows = t.lines.map(l => {
    const info = lineInfo(l), is = trIssues(l);
    const chips = (l.state ? `<span class="chip ${STATES[l.state].cls}">${STATES[l.state].label}</span>` : '<span class="chip todo">À faire</span>')
      + (l.state && is.length ? `<span class="chip warn wrap">Manque : ${esc(is.join(', '))}</span>` : '');
    return `<button class="item ${!is.length ? (l.state === 'ok' ? 'is-ok' : 'is-bad') : ''}" data-act="tr-line" data-id="${l.itemId}">
      <span class="qty-badge">${l.qty}</span>
      <span class="item-main"><span class="item-name">${esc(info.name)}</span><br><span class="item-sub">${esc([info.code, l.photos.length ? l.photos.length + ' photo(s)' : ''].filter(Boolean).join(' · '))}</span></span>
      <span class="item-side">${chips}</span></button>`;
  }).join('');
  const mgr = [S.settings.manager, S.settings.managerEmail].filter(Boolean).join(' · ');
  const missing = [!st.person ? 'le nom du collègue' : '', !st.items ? 'le matériel' : '', bad ? `${bad} matériel(s) à compléter` : ''].filter(Boolean);
  return `<div class="stack">
    <div class="card hero stack tight">
      <div class="row between"><h2 class="grow">${trVerb(t)} ${esc(t.person || '…')}</h2><span class="chip ${ro ? 'ok' : 'warn'}">${ro ? 'Validée' : 'En cours'}</span></div>
      <div class="progress slim"><i style="width:${st.pct}%"></i></div>
      <dl class="info">
        <dt>Référence</dt><dd>${trRef(t)}</dd>
        <dt>Lieu</dt><dd>${esc(t.place) || '—'}</dd>
        ${t.note ? `<dt>Remarque</dt><dd>${esc(t.note)}</dd>` : ''}
        <dt>Responsable</dt><dd>${esc(mgr) || 'à renseigner dans les réglages'}</dd>
      </dl>
    </div>
    ${ro ? '' : '<div class="card stack tight"><div class="geo" data-geo><i></i><span>Recherche de la position…</span></div></div>'}

    <div class="card steps">
      ${step(1, st.person, false, out ? 'Collègue qui reçoit' : 'Collègue qui remet',
        esc([t.person, t.contact].filter(Boolean).join(' · ')) || 'Indiquez son nom.',
        ro ? '' : '<button class="btn block" data-act="tr-edit">Modifier</button>')}
      ${step(2, st.items, false, out ? 'Matériel déposé' : 'Matériel reçu',
        st.items ? `${t.lines.length} référence(s), ${pieces} pièce(s).` : (out ? 'Choisissez le matériel que vous laissez à votre collègue.' : 'Choisissez le matériel que vous recevez.'),
        ro ? '' : `<button class="btn ${cur === 2 ? 'primary' : ''} block" data-act="tr-pick">${st.items ? 'Modifier la liste' : 'Choisir le matériel'}</button>`)}
      ${step(3, st.checked, !st.items, 'État du matériel et photos',
        !st.items ? 'Disponible quand le matériel est choisi.' : `${t.lines.length - bad} / ${t.lines.length} contrôlés.${ro ? '' : ' Touchez chaque matériel pour noter son état.'}`,
        st.items ? `<div class="list">${rows}</div>
          ${!ro && t.lines.some(l => !l.state) ? '<button class="btn block" data-act="tr-bulk">Tout le reste est conforme</button>' : ''}
          ${shots.length ? `<div class="thumbs">${shots.map(id => `<button data-act="tr-shot-view" data-id="${id}" aria-label="Voir la photo"><img data-photo="${id}" alt="Photo du lot"></button>`).join('')}</div>` : ''}
          ${ro ? '' : `<button class="btn block" data-act="tr-shot">${ICON.cam} Photo d'ensemble du lot${shots.length ? ' (' + shots.length + ')' : ''}</button>`}` : '')}
      ${step(4, st.signed, !st.checked && !ro, 'Signatures',
        ro ? `Validée le ${fmtDT(t.doneAt)}. ${esc(t.sigMe ? t.sigMe.name : '')}${t.sigOther ? ' et ' + esc(t.sigOther.name) + ' ont signé.' : ' a signé ; votre collègue n\'a pas signé.'}`
          : missing.length ? `Reste avant de signer : ${esc(missing.join(', '))}.` : 'Vous signez, puis votre collègue signe sur ce téléphone.',
        ro ? '' : `<button class="btn ${cur === 4 ? 'primary' : ''} block" data-act="tr-validate">Valider et faire signer</button>`)}
      ${step(5, false, !st.items, 'Bon PDF pour le responsable',
        ro ? 'Bon complet, prêt à envoyer au responsable.' : !st.items ? 'Disponible quand le matériel est choisi.' : 'Brouillon possible dès maintenant. Il sera complet après les signatures.',
        st.items ? `<button class="btn ${ro ? 'primary' : ''} block" data-act="tr-pdf">${ICON.pdf} ${ro ? 'Générer et envoyer le bon' : 'Voir le brouillon du bon'}</button>` : '')}
    </div>

    ${ro ? '<button class="btn ghost block" data-act="tr-reopen">Rouvrir pour corriger</button>' : ''}
    <button class="btn danger block" data-act="tr-del">Supprimer cette ${out ? 'dépose' : 'réception'}</button>
  </div>`;
}

function transferForm(t, dir) {
  const v = t || { dir, person: '', contact: '', place: '', note: '' };
  openSheet(`<form class="pad stack" data-form="transfer" data-id="${t ? t.id : ''}" data-dir="${v.dir}">
    <h2>${v.dir === 'out' ? 'Déposer du matériel à un collègue' : 'Recevoir du matériel d\'un collègue'}</h2>
    <p class="muted small">${v.dir === 'out' ? 'Vous laissez du matériel à un collègue : il signe sur votre téléphone, et le bon PDF part au responsable.' : 'Un collègue vous remet du matériel : il rejoint votre stock, et le bon PDF part au responsable.'}</p>
    <label class="field"><span>${v.dir === 'out' ? 'Personne qui reçoit' : 'Personne qui remet'}</span><input id="f-person" name="person" list="f-people" value="${esc(v.person)}" required autocomplete="off" placeholder="Prénom Nom"></label>
    <datalist id="f-people">${personList().map(p => `<option value="${esc(p)}"></option>`).join('')}</datalist>
    ${field('E-mail ou téléphone (pour lui envoyer le bon)', 'contact', v.contact)}
    ${field('Lieu de la remise', 'place', v.place, { placeholder: 'Ex. parking du site, agence, dépôt' })}
    ${field('Remarque', 'note', v.note, { type: 'textarea' })}
    <div class="sheet-foot"><button type="button" class="btn ghost" data-act="sheet-close">Annuler</button><button class="btn primary">${t ? 'Enregistrer' : 'Continuer'}</button></div>
  </form>`);
}
FORMS.transfer = (fd, form) => {
  const data = {};
  for (const k of ['person', 'contact', 'place', 'note']) data[k] = String(fd.get(k) || '').trim();
  if (!data.person) return toast('Indiquez le nom de la personne.');
  let t = S.transfers.find(x => x.id === form.dataset.id);
  const isNew = !t;
  if (t) Object.assign(t, data);
  else { t = Object.assign({ id: uid(), createdAt: Date.now(), dir: form.dataset.dir === 'in' ? 'in' : 'out', status: 'draft', doneAt: null, geo: null, lines: [], shots: [], sigMe: null, sigOther: null }, data); S.transfers.push(t); }
  save(); closeSheet(null, true);
  if (location.hash === '#/t/' + t.id) render(); else location.hash = '#/t/' + t.id;
  if (isNew) setTimeout(() => { if (R.name === 'transfer' && R.t === t) openTrPicker(t); }, 350); // on enchaîne sur le choix du matériel
};

/* Choix du matériel d'une transmission : d'abord ce que j'ai (ou ce que la personne détient), puis le reste. */
function openTrPicker(t) {
  const st = stockState(), draft = new Map(t.lines.map(l => [l.itemId, l.qty]));
  const avail = x => (t.dir === 'out' ? x.moi : x.lentTotal);
  const held = x => [...x.lent.entries()].map(p => `chez ${p[0]} : ${p[1]}`).join(', ') || 'pas chez un collègue';
  let q = '';
  const sh = openSheet(`<div class="pad stack">
    <h2>${t.dir === 'out' ? 'Matériel déposé' : 'Matériel reçu'}</h2>
    <div class="row"><input class="input grow" id="trp-q" type="search" placeholder="Rechercher"><button class="btn" data-p="scan">${ICON.scan} Scanner</button></div>
    <div class="stack tight" id="trp-list"></div>
    <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Annuler</button><button class="btn primary" data-p="save"></button></div>
  </div>`);
  const draw = () => {
    const nq = norm(q), rows = [...st.values()].filter(x => !nq || [x.item.name, x.item.code, x.item.serial].some(v => norm(v).includes(nq)))
      .sort((a, b) => (avail(b) > 0) - (avail(a) > 0) || a.item.name.localeCompare(b.item.name, 'fr', { numeric: true }));
    const row = x => { const on = draft.has(x.item.id), a = avail(x); return `<div class="pick ${on ? 'on' : ''}">
        <button class="pick-main" data-p="toggle" data-id="${x.item.id}"><span class="item-name">${esc(x.item.name)}</span><br><span class="item-sub">${esc(x.item.code)} · ${t.dir === 'out' ? 'avec moi : ' + a : esc(held(x))}</span></button>
        ${on ? `<span class="stepper sm"><button data-p="minus" data-id="${x.item.id}" aria-label="Moins">−</button><span>${draft.get(x.item.id)}</span><button data-p="plus" data-id="${x.item.id}" aria-label="Plus">+</button></span>` : ''}</div>`; };
    const first = rows.filter(x => avail(x) > 0), rest = rows.filter(x => avail(x) <= 0);
    $('#trp-list', sh).innerHTML = (first.length ? `<div class="group-title">${t.dir === 'out' ? 'Avec moi' : 'Chez un collègue'}</div>${first.map(row).join('')}` : '')
      + (rest.length ? `<div class="group-title">Autre matériel</div>${rest.map(row).join('')}` : '') || '<p class="muted">Aucun résultat.</p>';
    $('[data-p="save"]', sh).textContent = `Enregistrer (${draft.size})`;
  };
  $('#trp-q', sh).addEventListener('input', e => { q = e.target.value; draw(); });
  sh.addEventListener('click', async e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    const id = b.dataset.id, x = id ? st.get(id) : null;
    switch (b.dataset.p) {
      case 'toggle': draft.has(id) ? draft.delete(id) : draft.set(id, Math.max(1, avail(x))); break;
      case 'minus': draft.get(id) <= 1 ? draft.delete(id) : draft.set(id, draft.get(id) - 1); break;
      case 'plus': draft.set(id, draft.get(id) + 1); break;
      case 'scan': {
        const code = await openScanner('Scannez le matériel');
        if (!code) return;
        const it = findByCode(code); if (!it) return toast(`Code inconnu : ${code}`);
        if (!draft.has(it.id)) draft.set(it.id, Math.max(1, avail(st.get(it.id))));
        toast(`Ajouté : ${it.name}`); break;
      }
      case 'save':
        t.lines = [...draft.entries()].map(([itemId, qty]) => {
          const old = t.lines.find(l => l.itemId === itemId), it = S.items.find(i => i.id === itemId);
          return old ? Object.assign(old, { qty }) : trLine(it, qty);
        });
        save(); closeSheet(sh, true); render(); return;
    }
    draw();
  });
  draw();
}

/* Fiche d'un matériel dans une transmission : quantité, état, défauts, photos. */
function openTrLine(t, startId) {
  const ro = t.status === 'done', st = stockState(), dis = ro ? 'disabled' : '';
  let l, info, last;
  const load = id => { const x = t.lines.find(a => a.itemId === id); if (!x) return false; l = x; info = lineInfo(l); last = (st.get(id) || {}).last || null; return true; };
  if (!load(startId)) return;
  const sh = openSheet('<div class="pad stack" id="trl-body"></div>', { onClose: render });
  const body = $('#trl-body', sh), scroller = body.parentElement;
  const nextId = () => { const i = t.lines.indexOf(l), n = ro ? t.lines[i + 1] : [...t.lines.slice(i + 1), ...t.lines.slice(0, i)].find(x => trIssues(x).length); return n ? n.itemId : null; };
  const draw = keep => {
    const top = keep === false ? 0 : scroller.scrollTop, is = trIssues(l), nxt = nextId();
    const known = CATS[info.cat] ? CATS[info.cat].defects : CATS.autre.defects, tags = [...known, ...l.defects.filter(d => !known.includes(d))];
    body.innerHTML = `
      <div class="stack tight"><div class="row between"><span class="chip info">${trVerb(t)} ${esc(t.person)}</span><span class="muted small num">${t.lines.indexOf(l) + 1} / ${t.lines.length}</span></div>
        <h2>${esc(info.name)}</h2><p class="muted small">${esc([CATS[info.cat] ? CATS[info.cat].label : '', info.code, info.serial ? 'N° ' + info.serial : ''].filter(Boolean).join(' · '))}</p></div>
      ${refPhoto(info.photo)}
      ${last ? `<div class="banner info stack tight"><div><strong>Dernier état connu :</strong> ${STATES[last.state].label}, le ${fmtDT(last.at)}${last.defects.length ? '<br>' + esc(last.defects.join(' ; ')) : ''}</div>
        ${ro ? '' : '<button class="btn block" data-k="same">État inchangé : reprendre</button>'}</div>` : ''}
      <div class="stack tight"><span class="label">Quantité ${t.dir === 'out' ? 'déposée' : 'reçue'}</span>
        <span class="stepper"><button data-k="minus" ${dis} aria-label="Moins">−</button><input id="trl-qty" type="number" inputmode="numeric" min="1" value="${l.qty}" ${dis} aria-label="Quantité"><button data-k="plus" ${dis} aria-label="Plus">+</button></span></div>
      <div class="stack tight"><span class="label">État au moment de la remise</span>
        <div class="seg three-opt">${['ok', 'defaut', 'hs'].map(k => `<button data-k="state" data-v="${k}" class="${STATES[k].cls} ${l.state === k ? 'on' : ''}" ${dis}>${STATES[k].label}</button>`).join('')}</div></div>
      ${l.state === 'defaut' || l.state === 'hs' ? `<div class="stack tight"><span class="label">Défauts constatés</span>
        <div class="tags">${tags.map(d => `<button data-k="defect" data-v="${esc(d)}" class="${l.defects.includes(d) ? 'on' : ''}" ${dis}>${esc(d)}</button>`).join('')}</div>
        ${ro ? '' : '<div class="row"><input class="input grow" id="trl-other" placeholder="Autre défaut"><button class="btn" data-k="add-defect">Ajouter</button></div>'}</div>` : ''}
      <label class="field"><span>Commentaire</span><textarea id="trl-note" placeholder="Accessoires remis, réserves, précisions" ${dis}>${esc(l.note)}</textarea></label>
      <div class="stack tight"><span class="label">Photos (${l.photos.length})</span>
        ${l.photos.length ? `<div class="thumbs">${l.photos.map(id => `<button data-k="view" data-v="${id}" aria-label="Voir la photo"><img data-photo="${id}" alt="Photo du matériel"></button>`).join('')}</div>` : ''}
        ${ro ? '' : `<button class="btn block" data-k="photo">${ICON.cam} ${l.photos.length ? 'Ajouter une photo' : 'Prendre une photo'}</button>
          <button class="btn ai block" data-k="ai">${ICON.eye} Détecter les défauts visibles</button>`}</div>
      ${ro ? '' : is.length ? (l.state ? `<div class="banner warn center">Il manque : ${esc(is.join(', '))}.</div>` : '') : '<div class="banner ok center">Fiche complète.</div>'}
      <div class="sheet-foot">${nxt ? '<button class="btn ghost" data-k="done">Fermer</button><button class="btn primary" data-k="next">Suivant ›</button>' : '<button class="btn primary" data-k="done">Terminé</button>'}</div>`;
    scroller.scrollTop = top; hydratePhotos(body);
  };
  const takePhoto = async () => {
    const line = l, name = info.name;
    const shot = await openCamera((at, geo, kind) => [fmtDTs(at) + (kind === 'import' ? ' (photo importée)' : ''), geo ? 'GPS ' + fmtGeo(geo) : 'GPS indisponible', t.place || 'Lieu non renseigné', `${name} - ${trVerb(t)} ${t.person}`]);
    if (!shot) return false;
    const id = uid();
    try { await DB.put('photos', id, Object.assign({ id, tid: t.id, itemId: line.itemId }, shot)); } catch (e) { toast('Photo non enregistrée : le stockage du téléphone est plein.'); return false; }
    line.photos.push(id); return true;
  };
  body.addEventListener('input', e => {
    if (ro) return;
    if (e.target.id === 'trl-note') { l.note = e.target.value; save(); }
    if (e.target.id === 'trl-qty') { const n = parseInt(e.target.value, 10); l.qty = Number.isFinite(n) && n > 0 ? n : 0; save(); }
  });
  body.addEventListener('click', async e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k, v = b.dataset.v;
    if (k === 'done') return closeSheet(sh);
    if (k === 'next') { const n = nextId(); return n && load(n) ? draw(false) : closeSheet(sh); }
    if (k === 'view') return openPhoto(v, ro ? null : () => { l.photos = l.photos.filter(x => x !== v); save(); draw(); });
    if (ro) return;
    switch (k) {
      case 'minus': l.qty = Math.max(1, l.qty - 1); break;
      case 'plus': l.qty += 1; break;
      case 'state': l.state = v; if (v === 'ok') l.defects = []; buzz(12); break;
      case 'same': l.state = last.state === 'manquant' ? null : last.state; l.defects = [...last.defects]; if (!l.note.trim()) l.note = last.note || ''; buzz(12); break;
      case 'defect': l.defects = l.defects.includes(v) ? l.defects.filter(d => d !== v) : [...l.defects, v]; break;
      case 'add-defect': { const x = $('#trl-other', body).value.trim(); if (!x) return; if (!l.defects.includes(x)) l.defects.push(x); break; }
      case 'photo': if (!(await takePhoto())) return; break;
      case 'ai':
        if (typeof aiInspect !== 'function') return toast('Module d\'analyse non chargé.');
        if (!l.photos.length) { if (!(await takePhoto())) return; save(); draw(); }
        if (!(await aiInspect({ s: null, ph: 'transmission', c: l, info, before: last }))) return;
        break;
      default: return;
    }
    save(); draw();
  });
  draw(false);
}

/* ================= Actions ================= */
Object.assign(ACT, {
  'stock-tab'(el) { stockTab = el.dataset.t; render(); },
  'stock-depot'(el) { stockDepot = el.dataset.d; render(); },
  'stock-item'(el) { openStockItem(el.dataset.id); },
  'stock-msg'() { openStockMessage(); },
  'tr-new'(el) { transferForm(null, el.dataset.dir); },
  'tr-edit'() { transferForm(R.t); },
  'tr-pick'() { openTrPicker(R.t); },
  'tr-line'(el) { openTrLine(R.t, el.dataset.id); },
  'tr-bulk'() { for (const l of R.t.lines) if (!l.state) { l.state = 'ok'; l.defects = []; } buzz(20); save(); render(); },
  async 'tr-shot'() {
    const t = R.t;
    const shot = await openCamera((at, geo, kind) => [fmtDTs(at) + (kind === 'import' ? ' (photo importée)' : ''), geo ? 'GPS ' + fmtGeo(geo) : 'GPS indisponible', t.place || 'Lieu non renseigné', `Lot complet - ${trVerb(t)} ${t.person}`]);
    if (!shot) return;
    const id = uid();
    try { await DB.put('photos', id, Object.assign({ id, tid: t.id, lot: true }, shot)); } catch (e) { return toast('Photo non enregistrée : le stockage du téléphone est plein.'); }
    (t.shots = t.shots || []).push(id); save(); render();
  },
  'tr-shot-view'(el) {
    const t = R.t, id = el.dataset.id;
    openPhoto(id, t.status === 'done' ? null : () => { t.shots = t.shots.filter(x => x !== id); save(); render(); });
  },
  async 'tr-validate'() {
    const t = R.t;
    if (!t.person) return toast('Indiquez le nom de la personne (bouton Modifier).');
    if (!t.lines.length) return toast('Choisissez d\'abord le matériel.');
    const bad = t.lines.filter(l => trIssues(l).length);
    if (bad.length) return toast(`${bad.length} matériel(s) à compléter : touchez-les dans la liste.`, 4500);
    const n = t.lines.reduce((a, l) => a + l.qty, 0), res = t.lines.filter(l => l.state !== 'ok').length;
    const liveNow = t.dir === 'out' ? liveSessionsWith(t.lines.map(l => l.itemId)) : [];
    const stNow = stockState();
    const others = t.dir === 'in' ? [...new Set(t.lines.flatMap(l => { const x = stNow.get(l.itemId); return x && (x.lent.get(t.person) || 0) < l.qty ? [...x.lent.keys()].filter(w => w !== t.person) : []; }))] : [];
    const recap = `<div class="banner ${res ? 'warn' : 'ok'}">${t.lines.length} matériel(s), ${n} pièce(s)${res ? `, dont ${res} avec réserve` : ', tout conforme'}.</div>`
      + (others.length ? `<div class="banner info small">Une partie de ce matériel était notée chez ${esc(others.join(', '))} : elle en sera retirée et reviendra dans votre stock.</div>` : '')
      + (liveNow.length ? `<div class="banner info small">Ce matériel sera retiré de votre stock et de la formation en cours « ${esc(liveNow[0].title)} » : il ne vous sera plus demandé à la fin.</div>` : '');
    const me = await openSignature(t.dir === 'out' ? 'Votre signature (vous remettez)' : 'Votre signature (vous recevez)', recap, S.settings.trainer);
    if (!me) return;
    let other = null;
    if (await confirmBox(`${t.person} peut-il signer maintenant sur ce téléphone ? Sinon le bon indiquera qu'il n'a pas été signé par cette personne.`, 'Oui, faire signer')) {
      other = await openSignature(`Signature de ${t.person}`, `${recap}<p class="small">${t.dir === 'out' ? 'En signant, je reconnais avoir reçu ce matériel dans l\'état indiqué.' : 'En signant, je confirme avoir remis ce matériel dans l\'état indiqué.'}</p>`, t.person);
    }
    Object.assign(t, { status: 'done', doneAt: Date.now(), geo: Geo.snapshot(), sigMe: me, sigOther: other });
    save(); buzz(40); render();
    const live = t.dir === 'out' ? liveSessionsWith(t.lines.map(l => l.itemId)) : [];
    toast(live.length ? `Dépose validée : matériel retiré de votre stock et de la formation en cours « ${live[0].title} ».` : `${t.dir === 'out' ? 'Dépose' : 'Réception'} validée : le stock est à jour.`, 5000);
    if (typeof makeTransferPdf === 'function') makeTransferPdf(t);
  },
  async 'tr-reopen'() {
    if (!(await confirmBox('Rouvrir pour corriger ? Les signatures seront effacées et il faudra valider à nouveau.', 'Rouvrir'))) return;
    Object.assign(R.t, { status: 'draft', doneAt: null, sigMe: null, sigOther: null, geo: null }); save(); render();
  },
  async 'tr-del'() {
    const t = R.t;
    if (!(await confirmBox(`Supprimer cette ${t.dir === 'out' ? 'dépose' : 'réception'} et ses photos ? Le stock sera recalculé sans elle.`, 'Supprimer', true))) return;
    for (const id of trPhotoIds(t)) await DB.del('photos', id).catch(() => {});
    S.transfers = S.transfers.filter(x => x.id !== t.id); save(); location.hash = '#/depose';
  },
  'tr-pdf'() { if (typeof makeTransferPdf === 'function') makeTransferPdf(R.t); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'stock-q') { stockQ = e.target.value; const el = $('#stock-list'); if (el) el.innerHTML = stockListHTML([...stockState().values()].filter(inDepot)); }
});
