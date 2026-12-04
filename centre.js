'use strict';
/* Matériel du centre : le matériel EXTERNE, celui du centre ou de l'organisme de formation où l'on intervient
   (il n'est pas à notre société, il n'est pas dans notre catalogue et n'entre pas dans notre stock).
   C'est une option que l'on active à tout moment dans une formation. Elle a ses deux états des lieux
   (à la prise, à la fin) et ses PDF.
   En interne c'est une « formation fille » (kind: 'centre', parentId) : elle reprend toute la mécanique
   des contrôles, des photos et des signatures. Ses lignes sont saisies à la main (ext: true). */

const CENTRE_IDEAS = ['Poste automate', 'PC', 'Écran', 'Maquette', 'Armoire électrique', 'Banc pneumatique', 'Banc hydraulique', 'Vidéoprojecteur', 'Salle de formation'];

/* Carte affichée dans la formation : les utilisations en cours, et le bouton pour en ajouter une. */
function centreCard(s) {
  const list = centreOf(s);
  return `<div class="card stack tight centre">
    <h3>Matériel du centre ou de l'organisme${list.length ? ` (${list.length})` : ''}</h3>
    ${list.length ? list.map(c => {
      const st = sessStatus(c), n = c.lines.filter(l => !l.removedAt).length;
      const dots = phasesOf(c).map(ph => { const p = c.phases[ph], pr = phaseProgress(c, ph); return `<span class="dot ${p.status}"><i></i>${phDef(c, ph).short}${p.status === 'open' ? ` ${pr.done}/${pr.total}` : ''}</span>`; }).join('');
      return `<a class="subcard stack tight" href="#/f/${c.id}">
        <div class="row between"><strong class="grow">${esc(c.owner || 'Utilisation')} · ${fmtDay(c.dateStart)}</strong><span class="chip ${st.cls}">${st.label}</span></div>
        <div class="dots">${dots}<span class="dots-end muted num">${n} matériel(s)</span></div>
      </a>`;
    }).join('')
      : '<p class="muted small">Option à activer à tout moment, même en pleine formation : si vous utilisez du matériel qui n\'est pas à nous (celui du centre ou de l\'organisme de formation), vous faites un état des lieux à la prise et un autre à la fin.</p>'}
    <button class="btn block" data-act="centre-new">${list.length ? '+ Autre utilisation du matériel du centre' : 'Utiliser du matériel du centre'}</button>
  </div>`;
}

/* L'écran d'une utilisation : matériel, état des lieux à la prise, état des lieux à la fin, PDF. */
function viewCentre(s) {
  const par = parentOf(s), d = s.phases.debut, f = s.phases.fin;
  const act = s.lines.filter(l => !l.removedAt), total = act.reduce((a, l) => a + l.qty, 0), has = s.lines.length > 0;
  const st = sessStatus(s), pct = sessPercent(s), allDone = f.status === 'done';
  const step = (n, cls, title, hint, action) => `<div class="step ${cls}"><div class="step-n">${/\bdone\b/.test(cls) ? ICON.check : /\blocked\b/.test(cls) ? ICON.lock : n}</div><div class="grow stack tight">
      <h3>${title}</h3><p class="muted small">${hint}</p>${action || ''}</div></div>`;
  const cur = !has ? 'pick' : d.status !== 'done' ? 'debut' : !allDone ? 'fin' : 'pdf';
  const phStep = (n, ph) => {
    const p = s.phases[ph], pr = phaseProgress(s, ph), locked = phaseLocked(s, ph), def = phDef(s, ph);
    const hint = p.status === 'done' ? `Validé le ${fmtDT(p.doneAt)} par ${esc(p.signer)}.` : locked ? (ph === 'fin' ? 'Disponible quand l\'état des lieux à la prise est validé.' : 'Disponible quand le matériel est noté.') : esc(def.hint);
    const label = p.status === 'done' ? 'Consulter' : p.status === 'open' ? `Continuer (${pr.done}/${pr.total})` : 'Commencer';
    const bar = p.status === 'open' && pr.total ? `<div class="progress slim"><i style="width:${Math.round(pr.done / pr.total * 100)}%"></i></div>` : '';
    return step(n, `${p.status === 'done' ? 'done' : ''} ${locked ? 'locked' : ''} ${cur === ph ? 'current' : ''}`, def.title, hint,
      (locked ? '' : bar + `<a class="btn ${cur === ph ? 'primary' : ''} block" href="#/f/${s.id}/${ph}">${label}</a>`)
        + (ph === 'debut' && p.status === 'done' ? `<button class="btn block" data-act="report" data-scope="debut">${ICON.pdf} PDF de la prise à envoyer</button>` : ''));
  };
  const empty = !has && phaseEmpty(d) && phaseEmpty(f);
  return `<div class="stack">
    <div class="card hero stack tight">
      <div class="row between"><h2 class="grow">Matériel du centre</h2><span class="chip ${st.cls}">${st.label}</span></div>
      <div class="progress slim"><i style="width:${pct}%"></i></div>
      <p class="muted small">Matériel externe : il appartient au centre ou à l'organisme de formation, pas à notre société. Il n'entre pas dans votre stock.</p>
      <dl class="info">
        <dt>Propriétaire</dt><dd>${esc(s.owner) || '—'}</dd>
        <dt>Formation</dt><dd>${par ? `<a href="#/f/${par.id}">${esc(par.title)}</a>` : esc(s.title)}</dd>
        <dt>Lieu</dt><dd>${esc(placeOf(s)) || '—'}</dd>
        <dt>Depuis le</dt><dd>${fmtDay(s.dateStart) || '—'}</dd>
        <dt>Formateur</dt><dd>${esc(s.trainer) || '—'}</dd>
      </dl>
    </div>
    <div class="card steps">
      ${step(1, has ? 'done' : 'current', 'Matériel du centre utilisé',
        has ? `${act.length} matériel(s), ${total} pièce(s).` : 'Notez le matériel du centre ou de l\'organisme que vous utilisez.',
        allDone ? '<p class="muted small">Utilisation terminée : la liste ne change plus.</p>'
          : `<button class="btn ${has ? '' : 'primary'} block" data-act="pick">${!has ? 'Noter le matériel' : d.status === 'done' ? 'Retirer du matériel déjà rendu' : 'Modifier la liste'}</button>`)}
      ${phStep(2, 'debut')}
      ${phStep(3, 'fin')}
      ${step(4, `${d.status !== 'done' ? 'locked' : ''} ${allDone ? 'current' : ''}`, 'PDF de fin d\'utilisation',
        allDone ? 'Rapport complet (prise, fin, écarts, photos), prêt à envoyer au responsable.' : d.status !== 'done' ? 'Disponible après l\'état des lieux à la prise.' : 'Le rapport complet sera prêt après l\'état des lieux à la fin.',
        d.status !== 'done' ? '' : `<button class="btn ${allDone ? 'primary' : ''} block" data-act="report">${ICON.pdf} ${allDone ? 'PDF de fin à envoyer' : 'Rapport intermédiaire'}</button>`)}
    </div>
    ${par ? `<a class="btn ghost block" href="#/f/${par.id}">Retour à la formation</a>` : ''}
    <button class="btn ${empty ? 'ghost' : 'danger'} block" data-act="centre-del">${empty ? 'Finalement, je n\'utilise pas le matériel du centre' : 'Supprimer cette utilisation du matériel du centre'}</button>
  </div>`;
}

/* La liste du matériel du centre se saisit à la main : ce matériel n'est pas dans notre catalogue. */
function openCentreList(s) {
  const live = s.phases.debut.status === 'done'; // prise déjà validée : on ne peut plus qu'indiquer ce qui a été rendu
  const draft = s.lines.map(l => ({ itemId: l.itemId, name: lineInfo(l).name, qty: l.qty, cat: lineInfo(l).cat, serial: lineInfo(l).serial || '', gone: !!l.removedAt, was: !!l.removedAt }));
  const ideas = [...new Set([...S.sessions.filter(isCentre).flatMap(x => x.lines.filter(l => l.ext).map(l => l.name)), ...CENTRE_IDEAS])];
  const owners = [...new Set(S.sessions.filter(isCentre).map(x => String(x.owner || '').trim()).filter(Boolean))];
  const par = parentOf(s);
  const sh = openSheet(`<div class="pad stack">
    <h2>Matériel du centre utilisé</h2>
    <p class="muted small">Matériel qui n'est pas à nous : celui du centre ou de l'organisme de formation. Il n'est pas dans votre catalogue et n'entre pas dans votre stock.</p>
    <label class="field"><span>Centre ou organisme propriétaire</span><input id="ce-owner" list="ce-owners" value="${esc(s.owner || '')}" placeholder="${esc(par && par.client ? 'Ex. ' + par.client : 'Ex. nom du centre de formation')}" autocomplete="off"></label>
    <datalist id="ce-owners">${owners.map(o => `<option value="${esc(o)}"></option>`).join('')}</datalist>
    ${live ? '<div class="banner info small">L\'état des lieux à la prise est validé : vous pouvez seulement indiquer ce qui a déjà été rendu. Pour du matériel pris plus tard, ouvrez une autre utilisation depuis la formation : il aura son propre état des lieux à la prise.</div>'
      : `<div class="subcard stack tight">
      <label class="field"><span>Matériel à ajouter</span><input id="ce-name" list="ce-ideas" placeholder="Ex. Poste automate n° 3" autocomplete="off"></label>
      <datalist id="ce-ideas">${ideas.map(o => `<option value="${esc(o)}"></option>`).join('')}</datalist>
      <div class="two">
        <label class="field"><span>Quantité</span><input id="ce-qty" type="number" inputmode="numeric" min="1" value="1"></label>
        <label class="field"><span>Repère ou n° (facultatif)</span><input id="ce-serial" placeholder="Ex. n° du centre" autocomplete="off"></label>
      </div>
      <button type="button" class="btn block" data-c="add">+ Ajouter à la liste</button>
    </div>`}
    <div class="list" id="ce-list"></div>
    <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Annuler</button><button class="btn primary" data-c="save"></button></div>
  </div>`);
  function draw() {
    const act = draft.filter(x => !x.gone);
    $('#ce-list', sh).innerHTML = draft.map((x, i) => `<div class="item ${x.gone ? 'is-given' : ''}">
        <span class="qty-badge">${x.qty}</span>
        <span class="item-main"><span class="item-name">${esc(x.name)}</span><br><span class="item-sub">${esc([x.serial, x.gone ? (live || x.was ? 'rendu au centre' : 'retiré de la liste') : ''].filter(Boolean).join(' · '))}</span></span>
        <span class="item-side">${x.was ? '' : `<button type="button" class="btn small" data-c="${x.gone ? 'back' : 'rm'}" data-i="${i}">${x.gone ? 'Remettre' : live ? 'Rendu' : 'Retirer'}</button>`}</span>
      </div>`).join('') || '<p class="muted pad-s">Aucun matériel noté pour l\'instant.</p>';
    $('[data-c="save"]', sh).textContent = `Enregistrer (${act.length})`;
  }
  function addFromForm(silent) {
    const name = $('#ce-name', sh).value.trim();
    if (!name) { if (!silent) toast('Écrivez le nom du matériel à ajouter.'); return false; }
    draft.push({ itemId: 'ext-' + uid(), name, qty: Math.max(1, parseInt($('#ce-qty', sh).value, 10) || 1), cat: 'autre', serial: $('#ce-serial', sh).value.trim(), gone: false, was: false, isNew: true });
    $('#ce-name', sh).value = ''; $('#ce-serial', sh).value = ''; $('#ce-qty', sh).value = 1;
    return true;
  }
  sh.addEventListener('click', async e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const k = b.dataset.c, x = draft[+b.dataset.i];
    if (k === 'add') { if (addFromForm()) { buzz(10); draw(); $('#ce-name', sh).focus(); } return; }
    if (k === 'rm') { if (live || !x.isNew) x.gone = true; else draft.splice(+b.dataset.i, 1); return draw(); }
    if (k === 'back') { x.gone = false; return draw(); }
    if (k !== 'save') return;
    if (!live) addFromForm(true); // ce qui est encore écrit dans la case compte aussi
    const now = Date.now(), next = [];
    for (const l of s.lines) {
      const x2 = draft.find(z => z.itemId === l.itemId);
      if (l.removedAt || (x2 && !x2.gone)) { next.push(l); continue; }
      if (live) { l.removedAt = now; l.removedWhy = 'box'; next.push(l); continue; } // rendu au centre : la trace de la prise reste
      // Retiré avant la prise : ses contrôles et ses photos partent avec lui.
      for (const ph of ['debut', 'fin']) { const c = s.phases[ph].checks[l.itemId]; if (!c) continue; for (const id of c.photos || []) if (photoRefs(id) <= 1) { await DB.del('photos', id).catch(() => {}); photoCache.delete(id); } delete s.phases[ph].checks[l.itemId]; }
    }
    for (const z of draft) if (z.isNew && !z.gone) next.push({ itemId: z.itemId, qty: z.qty, name: z.name, cat: z.cat, serial: z.serial, code: '', ext: true, at: now });
    s.lines = next; s.owner = $('#ce-owner', sh).value.trim();
    save(); closeSheet(sh, true); render();
    toast(live ? 'Liste mise à jour.' : `${next.length} matériel(s) du centre noté(s). Faites maintenant l'état des lieux à la prise.`, 4500);
  });
  draw();
}

Object.assign(ACT, {
  /* Le matériel d'une formation se choisit dans notre catalogue ; celui du centre se saisit à la main. */
  pick() { if (isCentre(R.s)) openCentreList(R.s); else openPicker(R.s); },
  'centre-new'() {
    const p = R.s; if (!p || isCentre(p)) return;
    const c = fixSession({
      id: uid(), createdAt: Date.now(), kind: 'centre', parentId: p.id, title: 'Matériel du centre - ' + p.title, owner: '',
      subject: p.subject || '', brand: p.brand || '', client: p.client || '', place: p.place || '', room: p.room || '',
      dateStart: today(), dateEnd: p.dateEnd && p.dateEnd >= today() ? p.dateEnd : today(),
      trainer: p.trainer || '', manager: p.manager || '', managerEmail: p.managerEmail || '', notes: '',
      prise: false, depose: false, boxPlace: '', vehicle: '', depot: '', lines: [], phases: {}
    });
    S.sessions.push(c); save();
    location.hash = '#/f/' + c.id;
    setTimeout(() => { if (R.name === 'session' && R.s === c) openCentreList(c); }, 350); // on enchaîne sur la liste du matériel
  },
  async 'centre-del'() {
    const c = R.s; if (!c || !isCentre(c)) return;
    const empty = !c.lines.length && phaseEmpty(c.phases.debut) && phaseEmpty(c.phases.fin);
    if (!empty && !(await confirmBox('Supprimer cette utilisation du matériel du centre, avec ses états des lieux et ses photos ? Cette action est définitive.', 'Supprimer', true))) return;
    for (const id of sessionPhotoIds(c)) { await DB.del('photos', id).catch(() => {}); photoCache.delete(id); }
    S.sessions = S.sessions.filter(x => x.id !== c.id); save();
    location.hash = c.parentId ? '#/f/' + c.parentId : '#/';
    toast(empty ? 'Option retirée : pas de matériel du centre.' : 'Utilisation du matériel du centre supprimée.');
  }
});
