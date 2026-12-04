'use strict';
/* Matériel du centre : une option que l'on active à tout moment dans une formation, quand on utilise
   le matériel du centre. Elle a ses deux états des lieux (à la prise, à la fin) et ses PDF.
   En interne c'est une « formation fille » (kind: 'centre', parentId) : elle reprend toute la mécanique
   des contrôles, des photos, des signatures et du stock. */

/* Carte affichée dans la formation : les utilisations en cours, et le bouton pour en ajouter une. */
function centreCard(s) {
  const list = centreOf(s);
  return `<div class="card stack tight centre">
    <h3>Matériel du centre${list.length ? ` (${list.length})` : ''}</h3>
    ${list.length ? list.map(c => {
      const st = sessStatus(c), n = c.lines.filter(l => !l.removedAt).length;
      const dots = phasesOf(c).map(ph => { const p = c.phases[ph], pr = phaseProgress(c, ph); return `<span class="dot ${p.status}"><i></i>${phDef(c, ph).short}${p.status === 'open' ? ` ${pr.done}/${pr.total}` : ''}</span>`; }).join('');
      return `<a class="subcard stack tight" href="#/f/${c.id}">
        <div class="row between"><strong class="grow">Utilisation du ${fmtDay(c.dateStart)}</strong><span class="chip ${st.cls}">${st.label}</span></div>
        <div class="dots">${dots}<span class="dots-end muted num">${n} matériel(s)</span></div>
      </a>`;
    }).join('')
      : '<p class="muted small">Option à activer à tout moment, même en pleine formation : si vous utilisez du matériel du centre, vous faites un état des lieux à la prise et un autre à la fin.</p>'}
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
    const hint = p.status === 'done' ? `Validé le ${fmtDT(p.doneAt)} par ${esc(p.signer)}.` : locked ? (ph === 'fin' ? 'Disponible quand l\'état des lieux à la prise est validé.' : 'Disponible quand le matériel est choisi.') : esc(def.hint);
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
      <dl class="info">
        <dt>Formation</dt><dd>${par ? `<a href="#/f/${par.id}">${esc(par.title)}</a>` : esc(s.title)}</dd>
        <dt>Lieu</dt><dd>${esc(placeOf(s)) || '—'}</dd>
        <dt>Depuis le</dt><dd>${fmtDay(s.dateStart) || '—'}</dd>
        ${s.depot ? `<dt>Stock</dt><dd>${esc(s.depot)}</dd>` : ''}
        <dt>Formateur</dt><dd>${esc(s.trainer) || '—'}</dd>
      </dl>
    </div>
    <div class="card steps">
      ${step(1, has ? 'done' : 'current', 'Matériel du centre utilisé',
        has ? `${act.length} référence(s), ${total} pièce(s).` : 'Choisissez le matériel du centre que vous utilisez.',
        allDone ? '<p class="muted small">Utilisation terminée : la liste ne change plus.</p>'
          : `<button class="btn ${has ? '' : 'primary'} block" data-act="pick">${!has ? 'Choisir le matériel' : d.status === 'done' ? 'Ajouter ou retirer du matériel' : 'Modifier la liste'}</button>`)}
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

Object.assign(ACT, {
  'centre-new'() {
    const p = R.s; if (!p || isCentre(p)) return;
    const dep = depotList().find(x => /centre/i.test(x)) || '';
    const c = fixSession({
      id: uid(), createdAt: Date.now(), kind: 'centre', parentId: p.id, title: 'Matériel du centre - ' + p.title,
      subject: p.subject || '', brand: p.brand || '', client: p.client || '', place: p.place || '', room: p.room || '',
      dateStart: today(), dateEnd: p.dateEnd && p.dateEnd >= today() ? p.dateEnd : today(),
      trainer: p.trainer || '', manager: p.manager || '', managerEmail: p.managerEmail || '', notes: '',
      prise: false, depose: false, boxPlace: '', vehicle: '', depot: dep, lines: [], phases: {}
    });
    S.sessions.push(c); save();
    location.hash = '#/f/' + c.id;
    setTimeout(() => { if (R.name === 'session' && R.s === c) openPicker(c); }, 350); // on enchaîne sur le choix du matériel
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
