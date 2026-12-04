'use strict';
/* Rapport PDF d'état des lieux et planches d'étiquettes QR. Utilise jsPDF + autoTable. */

const PDFC = {
  BR: [11, 85, 99], INK: [20, 38, 58], MUT: [98, 112, 126], LINE: [213, 221, 227], SOFT: [244, 247, 248],
  OK: [21, 122, 82], OKS: [219, 241, 230], WARN: [160, 95, 0], WARNS: [251, 236, 208], BAD: [179, 38, 30], BADS: [249, 222, 220]
};
function pdfReady() { return !!(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable); }
/* La police standard du PDF ne connaît que le latin : on remplace ce qu'elle ne sait pas dessiner. */
function pdfText(v) {
  return String(v == null ? '' : v)
    .replace(/[   ]/g, ' ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-').replace(/…/g, '...').replace(/œ/g, 'oe').replace(/Œ/g, 'OE')
    .replace(/[^\x09\x0A\x20-\x7E¡-ÿ]/g, '?');
}
const slug = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'formation';

/* Rassemble tout ce que le rapport affiche : lignes, écarts, anomalies, répartitions par étape et par catégorie. */
function reportData(s, scope) {
  // Rapport de début : on s'arrête à l'état des lieux de début. Sinon, toutes les étapes de la formation.
  const every = phasesOf(s), phs = scope === 'debut' ? every.slice(0, every.indexOf('debut') + 1) : every;
  const first = phs[0], last = phs[phs.length - 1];
  const only = phs.length === 1; // une seule étape : on compare ce qui était prévu à ce qui a été constaté
  /* Quantité constatée en dernier avant qu'un matériel quitte la formation. */
  const leftQty = l => { let q = 0; for (const ph of phs) { const p = s.phases[ph], c = p.checks[l.itemId]; if (p.status === 'done' && p.doneAt < l.removedAt && c && c.qty != null) q = c.qty; } return q; };
  const rows = s.lines.map(l => {
    const info = lineInfo(l), it = S.items.find(i => i.id === l.itemId), ck = {}, exp = {};
    for (const ph of phs) { ck[ph] = s.phases[ph].checks[l.itemId] || null; exp[ph] = expectedQty(s, ph, l); }
    const qOut = only ? l.qty : (ck[first] && ck[first].qty != null ? ck[first].qty : l.qty);
    const qIn = ck[last] && ck[last].qty != null ? ck[last].qty : null;
    // Les pièces remises à un collègue en cours de formation ne sont pas un écart : elles sont comptées à part.
    let given = phs.reduce((t, ph) => t + givenInfo(s, ph, l.itemId).n, 0);
    if (l.removedAt) given += leftQty(l); // retiré de la formation : la dernière quantité constatée avant son départ
    return { l, info, cat: CATS[info.cat] ? info.cat : 'autre', notes: it ? (it.notes || '') : '', ck, exp, qOut, qIn, given, ecart: qIn == null ? null : qIn + given - qOut };
  });
  const anomalies = [];
  for (const r of rows) {
    const seen = new Map();
    const push = (key, label, sev, phase, note) => {
      if (seen.has(key)) { const a = seen.get(key); if (!a.phases.includes(phase)) a.phases.push(phase); if (sev === 'Bloquant') a.sev = sev; if (note && !a.note.includes(note)) a.note = [a.note, note].filter(Boolean).join(' / '); }
      else { const a = { item: r.info.name, code: r.info.code, cat: r.cat, label, sev, phases: [phase], note: note || '' }; seen.set(key, a); anomalies.push(a); }
    };
    phs.forEach((ph, i) => {
      const c = r.ck[ph]; if (!c || c.van) return; // resté dans le camion : rien n'a été constaté
      if (c.state) {
        const sev = c.state === 'hs' || c.state === 'manquant' ? 'Bloquant' : 'À corriger';
        if (c.state === 'manquant') push('manquant', 'Matériel manquant', sev, ph, c.note);
        else if (c.state === 'defaut' || c.state === 'hs') {
          if (c.defects.length) c.defects.forEach(df => push('d:' + df, (c.state === 'hs' ? 'Hors service : ' : '') + df, sev, ph, c.note));
          else push('note', (c.state === 'hs' ? 'Hors service' : 'Défaut') + ' (voir commentaire)', sev, ph, c.note);
        }
      }
      if (c.state !== 'manquant' && c.qty != null && c.qty !== r.exp[ph]) {
        const where = phDef(s, ph).label.toLowerCase(), d = c.qty - r.exp[ph];
        if (i === 0) push('q:' + ph, `Quantité différente du prévu (${where}) : ${c.qty} au lieu de ${r.exp[ph]}`, 'À corriger', ph, '');
        else push('q:' + ph, d < 0 ? `Quantité manquante (${where}) : ${c.qty} sur ${r.exp[ph]}` : `Quantité en surplus (${where}) : ${c.qty} pour ${r.exp[ph]} attendus`, d < 0 ? 'Bloquant' : 'À corriger', ph, '');
      }
    });
  }
  for (const a of anomalies) {
    const names = a.phases.map(ph => phDef(s, ph).short).join(', ');
    a.when = a.phases.length === phs.length ? (phs.length === 2 ? 'Début et fin' : 'À toutes les étapes')
      : a.phases.length === 1 && a.phases[0] === first ? names + ' uniquement'
      : names + (a.phases[0] !== first ? ' (apparu en cours)' : '');
  }
  // Les anomalies bloquantes d'abord : c'est ce que le responsable doit traiter en premier.
  anomalies.sort((a, b) => (a.sev === 'Bloquant' ? 0 : 1) - (b.sev === 'Bloquant' ? 0 : 1));
  const states = {};
  for (const ph of phs) {
    const o = { ok: 0, defaut: 0, hs: 0, manquant: 0, none: 0, given: 0, van: 0 };
    for (const r of rows) { const c = r.ck[ph]; o[c && (c.given || c.removed) ? 'given' : c && c.van ? 'van' : c && c.state ? c.state : 'none']++; }
    states[ph] = o;
  }
  const cats = Object.keys(CATS).map(k => {
    const rs = rows.filter(r => r.cat === k); if (!rs.length) return null;
    const back = rs.some(r => r.qIn != null);
    return { label: CATS[k].label, refs: rs.length, out: rs.reduce((t, r) => t + r.qOut, 0), inn: back ? rs.reduce((t, r) => t + (r.qIn || 0), 0) : null, given: rs.reduce((t, r) => t + r.given, 0), anomalies: anomalies.filter(a => a.cat === k).length };
  }).filter(Boolean);
  const pending = phs.find(ph => s.phases[ph].status !== 'done');
  const allDone = !pending;
  const sumOut = rows.reduce((t, r) => t + r.qOut, 0);
  const sumIn = rows.some(r => r.qIn != null) ? rows.reduce((t, r) => t + (r.qIn || 0), 0) : null;
  const blocking = anomalies.filter(a => a.sev === 'Bloquant').length;
  const sumGiven = rows.reduce((t, r) => t + r.given, 0);
  // Les remises à un collègue faites pendant cette formation, pour les lister dans le rapport.
  const t0 = s.phases[first].doneAt, t1 = s.phases[last].status === 'done' ? s.phases[last].doneAt : Infinity;
  const mine = new Set(s.lines.map(l => l.itemId)), gifts = [];
  if (t0) for (const t of S.transfers) if (t.status === 'done' && t.dir === 'out' && t.doneAt > t0 && t.doneAt <= t1)
    for (const l of t.lines) if (mine.has(l.itemId)) gifts.push({ name: lineInfo(l).name, qty: l.qty, to: 'Remis à ' + (t.person || 'un collègue'), at: t.doneAt, state: l.state, ref: trRef(t) });
  for (const l of s.lines) if (l.removedAt) gifts.push({ name: lineInfo(l).name, qty: leftQty(l), to: l.removedWhy === 'box' ? (l.ext ? 'Rendu au centre' : 'Rendu au dépôt') : 'Gardé par le formateur, hors formation', at: l.removedAt, state: null, ref: '-' });
  gifts.sort((a, b) => a.at - b.at);
  const added = s.lines.filter(l => l.addedAt).map(l => ({ name: lineInfo(l).name, qty: l.qty, at: l.addedAt })).sort((a, b) => a.at - b.at);
  // Les changements de la formation notés jusqu'à l'étape que couvre ce rapport.
  const changes = (s.changes || []).filter(c => c.at <= t1).sort((a, b) => a.at - b.at);
  // Le matériel du centre utilisé pendant cette formation (option) : résumé dans le rapport de la formation.
  const centre = centreOf(s).filter(c => c.lines.length);
  // Les incidents signalés pour cette formation (jusqu'au début seulement, pour le rapport de début).
  const incidents = (S.incidents || []).filter(i => i.sessionId === s.id && (scope !== 'debut' || i.at <= t1)).sort((a, b) => a.at - b.at);
  let verdict, tone;
  if (!allDone) { verdict = `Rapport intermédiaire : l'étape « ${phDef(s, pending).label} » n'est pas encore validée.`; tone = 'WARN'; }
  else if (!anomalies.length) { verdict = isCentre(s) ? (scope === 'debut' ? 'Matériel du centre complet et conforme à la prise.' : 'Matériel du centre rendu complet et conforme.') : scope === 'debut' ? 'Matériel complet et conforme au début de la formation.' : 'Matériel complet et conforme au retour.'; tone = 'OK'; }
  else { verdict = `${anomalies.length} anomalie(s) à traiter` + (blocking ? `, dont ${blocking} bloquante(s).` : '.'); tone = blocking ? 'BAD' : 'WARN'; }
  const lastPh = phs[phs.length - 1], nVanEnd = rows.filter(r => r.ck[lastPh] && r.ck[lastPh].van).length;
  if (allDone && nVanEnd) verdict += ` ${nVanEnd} resté${nVanEnd > 1 ? 's' : ''} dans le camion.`;
  return { scope: scope || '', only, phs, rows, anomalies, states, cats, allDone, sumOut, sumIn, sumGiven, gifts, added, changes, incidents, centre, blocking, verdict, tone };
}

async function buildReport(s, scope) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = 210, H = 297, M = 14, CW = W - 2 * M, C = PDFC, T = pdfText;
  const D = reportData(s, scope), org = S.settings.org || 'Organisme de formation';
  const phs = D.phs, nP = phs.length, now = Date.now();
  let y = 0;

  const txt = (str, x, yy, o = {}) => {
    doc.setFont('helvetica', o.style || 'normal'); doc.setFontSize(o.size || 10); doc.setTextColor(...(o.color || C.INK));
    doc.text(T(str), x, yy, { align: o.align || 'left', maxWidth: o.maxWidth });
  };
  const fit = (str, maxW, size, style) => {
    doc.setFont('helvetica', style || 'normal'); doc.setFontSize(size);
    let t = T(str); if (doc.getTextWidth(t) <= maxW) return t;
    while (t.length > 1 && doc.getTextWidth(t + '...') > maxW) t = t.slice(0, -1);
    return t + '...';
  };
  const ensure = h => { if (y + h > H - 18) { doc.addPage(); y = 22; } };
  const section = (t, sub) => {
    ensure(26); y += 3;
    doc.setFillColor(...C.BR); doc.roundedRect(M, y - 4.4, 2.4, 6, 1, 1, 'F');
    txt(t, M + 5.5, y, { size: 12.5, style: 'bold' });
    if (sub) { txt(sub, W - M, y, { size: 8, color: C.MUT, align: 'right' }); }
    y += 6;
  };
  const tbl = o => {
    doc.autoTable(Object.assign({
      startY: y, margin: { left: M, right: M, top: 22, bottom: 18 }, theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.9, textColor: C.INK, lineColor: C.LINE, lineWidth: 0.15, overflow: 'linebreak', valign: 'middle' },
      headStyles: { fillColor: C.BR, textColor: 255, fontStyle: 'bold', lineColor: C.BR },
      alternateRowStyles: { fillColor: C.SOFT }
    }, o, { head: o.head.map(r => r.map(T)), body: o.body.map(r => r.map(T)) }));
    y = doc.lastAutoTable.finalY + 7;
  };
  const stateColor = { Conforme: C.OK, 'Défaut': C.WARN, 'Hors service': C.BAD, Manquant: C.BAD };
  const stateTone = { ok: 'OK', defaut: 'WARN', hs: 'BAD', manquant: 'BAD' };
  /* Colore une cellule d'après l'état qu'elle contient (« Conforme », « 2 - Défaut »…). */
  const colorStates = cols => data => {
    if (data.section !== 'body' || !cols.includes(data.column.index)) return;
    const raw = String(data.cell.raw || ''), k = Object.keys(stateColor).find(n => raw === T(n) || raw.endsWith(' ' + T(n)));
    if (k) { data.cell.styles.textColor = stateColor[k]; data.cell.styles.fontStyle = 'bold'; }
  };
  const stLabel = c => c && c.van ? 'Non sorti du camion' : c && c.state ? STATES[c.state].label : '-';
  const fmtDur = ms => {
    if (!(ms > 0)) return '-';
    const m = Math.max(1, Math.round(ms / 60000)); if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60); return h < 24 ? `${h} h ${pad2(m % 60)}` : `${Math.floor(h / 24)} j ${h % 24} h`;
  };
  const signed = n => (n > 0 ? '+' : '') + n;
  const pill = (label, tone, xRight, yy) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5);
    const w = doc.getTextWidth(T(label)) + 5.5;
    doc.setFillColor(...C[tone + 'S']); doc.roundedRect(xRight - w, yy - 3.5, w, 5.2, 2.6, 2.6, 'F');
    txt(label, xRight - w / 2, yy + 0.2, { size: 7.5, style: 'bold', color: C[tone], align: 'center' });
  };
  /* Grille de photos, 3 par ligne, chacune avec sa légende, sa date et sa position. */
  const cw = (CW - 8) / 3;
  const photoGrid = async shots => {
    // Les photos prises au téléphone sont souvent en hauteur : la case s'adapte pour qu'elles restent lisibles.
    const recs = []; let tall = false;
    for (const sh of shots) {
      const rec = await DB.get('photos', sh.id).catch(() => null); recs.push(rec);
      try { const pr = doc.getImageProperties(rec.data); if (pr.height > pr.width * 1.1) tall = true; } catch (e) { /* photo illisible */ }
    }
    const ch = cw * (tall ? 1.3 : 0.75);
    let col = 0;
    for (const [i, sh] of shots.entries()) {
      const rec = recs[i];
      if (col === 0) ensure(ch + 12);
      const x = M + col * (cw + 4);
      doc.setFillColor(...C.SOFT); doc.rect(x, y, cw, ch, 'F');
      let ok = false;
      if (rec && rec.data) {
        try {
          const pr = doc.getImageProperties(rec.data), k = Math.min(cw / pr.width, ch / pr.height), iw = pr.width * k, ih = pr.height * k;
          doc.addImage(rec.data, 'JPEG', x + (cw - iw) / 2, y + (ch - ih) / 2, iw, ih, undefined, 'FAST'); ok = true;
        } catch (e) { ok = false; }
      }
      if (!ok) txt('Photo illisible', x + cw / 2, y + ch / 2, { size: 8, color: C.MUT, align: 'center' });
      doc.setDrawColor(...C.LINE); doc.setLineWidth(0.15); doc.rect(x, y, cw, ch, 'S');
      txt(fit(`${sh.cap} - ${rec ? fmtDTs(rec.at) : ''}${rec && rec.src === 'import' ? ' (importée)' : ''}`, cw, 7, 'bold'), x, y + ch + 3.4, { size: 7, style: 'bold' });
      txt(fit(rec && rec.geo ? 'GPS ' + fmtGeo(rec.geo) : 'GPS indisponible', cw, 6.6), x, y + ch + 6.6, { size: 6.6, color: C.MUT });
      col++; if (col === 3) { col = 0; y += ch + 11; }
    }
    if (col) y += ch + 11;
  };
  const nPhotos = ph => { const p = s.phases[ph]; return Object.values(p.checks).reduce((t, c) => t + c.photos.length, 0) + Object.values(p.shots || {}).reduce((t, a) => t + a.length, 0); };

  /* --- En-tête --- */
  doc.setFillColor(...C.BR); doc.rect(0, 0, W, 38, 'F');
  doc.setFillColor(42, 167, 184); doc.rect(0, 38, W, 1.2, 'F');
  txt(fit(org.toUpperCase(), CW - 60, 8.5, 'bold'), M, 11, { size: 8.5, style: 'bold', color: [196, 226, 231] });
  txt('Édité le ' + fmtDT(now), W - M, 11, { size: 8.5, color: [196, 226, 231], align: 'right' });
  const docTitle = isCentre(s) ? (D.scope === 'debut' ? 'Matériel du centre : état des lieux à la prise' : D.allDone ? 'Matériel du centre : état des lieux à la fin' : 'Matériel du centre : rapport d\'état des lieux')
    : D.scope === 'debut' ? 'État des lieux de début de formation' : D.allDone ? 'État des lieux de fin de formation' : 'Rapport d\'état des lieux du matériel';
  txt(docTitle, M, 21.5, { size: 19, style: 'bold', color: [255, 255, 255] });
  txt(fit(baseTitle(s), CW, 12), M, 30, { size: 12, color: [255, 255, 255] });
  y = 48;

  /* --- Bloc d'informations --- */
  const totalPhotos = phs.reduce((t, ph) => t + nPhotos(ph), 0);
  const infos = [['Formation', baseTitle(s)], ['Lieu de la formation', placeOf(s) || '-'], ['Période', periodOf(s) || '-'], ['Formateur', s.trainer || '-'],
    ['Responsable destinataire', [s.manager, s.managerEmail].filter(Boolean).join(' - ') || '-'],
    ['Matériel suivi', `${D.rows.length} référence(s), ${D.sumOut} pièce(s), ${totalPhotos} photo(s)`]];
  if (s.subject || s.brand || s.client) infos.push(['Matière', [s.subject, s.brand ? 'automates ' + s.brand : ''].filter(Boolean).join(' - ') || '-'], ['Client', s.client || '-']);
  const boxUse = s.prise && s.depose ? 'Prise et dépose au box' : s.prise ? 'Prise au box, matériel conservé ensuite (pas de dépose)' : s.depose ? 'Dépose au box, matériel déjà sorti (pas de prise)' : 'Sans passage au box';
  if (usesBox(s) || s.vehicle || s.depot) infos.push(['Stock et dépôt', [s.depot ? 'Stock ' + s.depot : '', usesBox(s) ? s.boxPlace : ''].filter(Boolean).join(' - ') || '-'], ['Véhicule', s.vehicle || '-']);
  if (isCentre(s)) infos.push(['Matériel externe à la société', 'Centre ou organisme de formation'], ['Propriétaire du matériel', s.owner || '-']);
  else infos.push(['Passage au box', boxUse]);
  if (D.centre.length) infos.push(['Matériel du centre utilisé', `${D.centre.reduce((a, c) => a + c.lines.length, 0)} matériel(s) : voir le détail plus bas`]);
  if (D.sumGiven || D.added.length) infos.push(['Matériel modifié en cours de route', `${D.sumGiven} pièce(s) sortie(s), ${D.added.length} matériel(s) ajouté(s)`]);
  const nVan = D.rows.filter(r => phs.some(ph => r.ck[ph] && r.ck[ph].van)).length;
  if (nVan) infos.push(['Resté dans le camion', `${nVan} matériel(s) non sorti(s) : sans photo ni état`]);
  if (D.changes.length) infos.push(['Formation modifiée en cours de route', `${D.changes.length} changement(s) : voir le détail plus bas`]);
  if (D.incidents.length) infos.push(['Incidents signalés', `${D.incidents.length} incident(s), dont ${D.incidents.filter(i => i.status !== 'closed').length} à traiter`]);
  infos.forEach((it, i) => {
    const x = M + (i % 2) * (CW / 2), yy = y + Math.floor(i / 2) * 11;
    txt(it[0].toUpperCase(), x, yy, { size: 7, color: C.MUT, style: 'bold' });
    txt(fit(it[1], CW / 2 - 6, 10.5), x, yy + 4.8, { size: 10.5 });
  });
  y += Math.ceil(infos.length / 2) * 11 + 2;

  /* --- Verdict --- */
  doc.setFillColor(...C[D.tone + 'S']); doc.roundedRect(M, y, CW, 12, 2, 2, 'F');
  doc.setFillColor(...C[D.tone]); doc.roundedRect(M, y, 2.4, 12, 1, 1, 'F');
  txt(fit(D.verdict, CW - 12, 11, 'bold'), M + 6, y + 7.6, { size: 11, style: 'bold', color: C[D.tone] });
  y += 17;

  /* --- Chiffres clés --- */
  const gap = D.sumIn == null ? null : D.sumIn + D.sumGiven - D.sumOut;
  const tiles = [['Références', D.rows.length, C.INK], [D.only ? 'Pièces prévues' : s.prise ? 'Pièces prises au box' : 'Pièces sorties', D.sumOut, C.INK],
    [D.only ? 'Pièces sorties' : D.scope === 'debut' ? 'Pièces en formation' : s.depose ? 'Pièces déposées' : isCentre(s) ? 'Pièces rendues' : 'Pièces rentrées', D.sumIn == null ? '-' : D.sumIn, C.INK],
    ['Écart', gap == null ? '-' : signed(gap), gap ? C.BAD : C.INK], ['Anomalies', D.anomalies.length, D.anomalies.length ? (D.blocking ? C.BAD : C.WARN) : C.OK]];
  const tw = (CW - 4 * 3) / 5;
  tiles.forEach((t, i) => {
    const x = M + i * (tw + 3);
    doc.setFillColor(...C.SOFT); doc.roundedRect(x, y, tw, 19, 1.5, 1.5, 'F');
    doc.setFillColor(...t[2]); doc.rect(x, y + 3, 1, 13, 'F');
    txt(String(t[1]), x + 4, y + 9.8, { size: 17, style: 'bold', color: t[2] });
    txt(t[0], x + 4, y + 15.6, { size: 7.5, color: C.MUT });
  });
  y += 26;

  /* --- Déroulé des contrôles --- */
  section('Déroulé des contrôles', `${nP} étape(s)`);
  tbl({
    head: [['Étape', 'Lieu', 'Contrôle commencé', 'Validé le', 'Durée', 'Position GPS à la validation', 'Signataire', 'Photos']],
    body: phs.map((ph, i) => { const p = s.phases[ph]; return [`${i + 1}. ${phDef(s, ph).label}`, phasePlace(s, ph) || '-', p.startedAt ? fmtDT(p.startedAt) : 'Non commencé', p.doneAt ? fmtDT(p.doneAt) : 'Non validé',
      p.doneAt && p.startedAt ? fmtDur(p.doneAt - p.startedAt) : '-', p.doneAt ? fmtGeo(p.geo) : '-', p.signer || '-', String(nPhotos(ph))]; }),
    styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 1.7, textColor: C.INK, lineColor: C.LINE, lineWidth: 0.15, overflow: 'linebreak', valign: 'middle' },
    columnStyles: { 0: { cellWidth: 30, fontStyle: 'bold' }, 4: { cellWidth: 15, halign: 'center' }, 7: { halign: 'center', cellWidth: 13 } },
    didParseCell: data => { if (data.section === 'body' && /^Non /.test(String(data.cell.raw))) data.cell.styles.textColor = C.WARN; }
  });
  y -= 3;
  for (const ph of phs) {
    const g = s.phases[ph].geo; if (!g) continue;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...C.BR);
    doc.textWithLink(T(`Voir sur une carte la position de validation : ${phDef(s, ph).label.toLowerCase()}`), M, y, { url: `https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lon}#map=18/${g.lat}/${g.lon}` });
    y += 4.3;
  }
  y += 3;

  /* --- États constatés à chaque étape --- */
  section('États constatés à chaque étape');
  const BAR = [['ok', C.OK], ['defaut', [217, 138, 0]], ['hs', C.BAD], ['manquant', [110, 20, 16]], ['van', [120, 160, 175]], ['none', C.LINE]];
  const hasVan = phs.some(ph => D.states[ph].van), barCol = hasVan ? 7 : 6;
  tbl({
    head: [['Étape', 'Conforme', 'Défaut', 'Hors service', 'Manquant', 'Non contrôlé', ...(hasVan ? ['Dans le camion'] : []), 'Répartition']],
    body: phs.map(ph => { const o = D.states[ph]; return [phDef(s, ph).label, String(o.ok), String(o.defaut), String(o.hs), String(o.manquant), String(o.none), ...(hasVan ? [String(o.van)] : []), '']; }),
    columnStyles: { 0: { cellWidth: 36, fontStyle: 'bold' }, 1: { halign: 'center' }, 2: { halign: 'center' }, 3: { halign: 'center' }, 4: { halign: 'center' }, 5: { halign: 'center' }, 6: { halign: 'center' }, [barCol]: { cellWidth: 46, halign: 'left' } },
    didParseCell: data => {
      if (data.section !== 'body' || data.column.index < 1 || data.column.index >= barCol) return;
      const zero = data.cell.raw === '0', col = [null, C.OK, C.WARN, C.BAD, C.BAD, C.MUT, C.BR][data.column.index];
      data.cell.styles.textColor = zero ? C.MUT : col; if (!zero) data.cell.styles.fontStyle = 'bold';
    },
    didDrawCell: data => {
      if (data.section !== 'body' || data.column.index !== barCol) return;
      const o = D.states[phs[data.row.index]], tot = D.rows.length || 1, w = data.cell.width - 4;
      let x = data.cell.x + 2; const yy = data.cell.y + data.cell.height / 2 - 1.7;
      for (const [k, col] of BAR) { const ww = w * o[k] / tot; if (ww <= 0) continue; doc.setFillColor(...col); doc.rect(x, yy, ww, 3.4, 'F'); x += ww; }
    }
  });

  /* --- Synthèse par catégorie --- */
  section('Synthèse par catégorie');
  tbl({
    head: [['Catégorie', 'Références', D.only ? 'Pièces prévues' : s.prise ? 'Pièces prises' : 'Pièces sorties', D.only ? 'Pièces sorties' : D.scope === 'debut' ? 'En formation' : s.depose ? 'Pièces déposées' : isCentre(s) ? 'Pièces rendues' : 'Pièces rentrées', 'Écart', 'Anomalies']],
    body: [...D.cats.map(c => [c.label, String(c.refs), String(c.out), c.inn == null ? '-' : String(c.inn), c.inn == null ? '-' : signed(c.inn + c.given - c.out), String(c.anomalies)]),
      ['Total', String(D.rows.length), String(D.sumOut), D.sumIn == null ? '-' : String(D.sumIn), gap == null ? '-' : signed(gap), String(D.anomalies.length)]],
    columnStyles: { 0: { fontStyle: 'bold' }, 1: { halign: 'center' }, 2: { halign: 'center' }, 3: { halign: 'center' }, 4: { halign: 'center' }, 5: { halign: 'center' } },
    didParseCell: data => {
      if (data.section !== 'body') return;
      if (data.row.index === D.cats.length) { data.cell.styles.fontStyle = 'bold'; data.cell.styles.fillColor = [226, 236, 238]; }
      const raw = String(data.cell.raw);
      if (data.column.index === 4 && /^[-+]\d/.test(raw)) { data.cell.styles.textColor = C.BAD; data.cell.styles.fontStyle = 'bold'; }
      if (data.column.index === 5 && raw !== '0') { data.cell.styles.textColor = C.WARN; data.cell.styles.fontStyle = 'bold'; }
    }
  });

  /* --- Synthèse du matériel : une colonne par étape --- */
  section('Synthèse du matériel', 'quantité - état constatés à chaque étape');
  const phCell = c => c && c.given ? 'Remis à ' + c.given : c && c.removed ? c.removed : c && c.van ? `${c.qty != null ? c.qty : '?'} - dans le camion` : !c || (c.qty == null && !c.state) ? '-' : `${c.qty != null ? c.qty : '?'} - ${c.state ? STATES[c.state].label : 'à préciser'}`;
  const phCols = phs.map((_, i) => i + (nP > 2 ? 3 : 4)), ecCol = phCols[phCols.length - 1] + 1;
  tbl({
    head: [['N°', 'Désignation', ...(nP > 2 ? [] : ['Catégorie']), 'Code / N° série', ...phs.map(ph => nP > 2 ? phDef(s, ph).short : phDef(s, ph).label), 'Écart']],
    body: D.rows.map((r, i) => [String(i + 1), r.info.name, ...(nP > 2 ? [] : [CATS[r.cat].label]),
      [r.info.code, r.info.serial && r.info.serial !== r.info.code ? r.info.serial : ''].filter(Boolean).join('\n'),
      ...phs.map(ph => phCell(r.ck[ph])), r.ecart == null ? '-' : signed(r.ecart)]),
    styles: { font: 'helvetica', fontSize: nP > 2 ? 7.8 : 8.5, cellPadding: 1.8, textColor: C.INK, lineColor: C.LINE, lineWidth: 0.15, overflow: 'linebreak', valign: 'middle' },
    columnStyles: { 0: { cellWidth: 8, halign: 'center', textColor: C.MUT }, 1: { cellWidth: nP > 2 ? 42 : 46, fontStyle: 'bold' }, [ecCol]: { halign: 'center', cellWidth: 13 } },
    didParseCell: data => {
      colorStates(phCols)(data);
      if (data.section === 'body' && data.column.index === ecCol && /^[-+]\d/.test(String(data.cell.raw))) { data.cell.styles.textColor = C.BAD; data.cell.styles.fontStyle = 'bold'; }
    }
  });

  /* --- Check-list des anomalies --- */
  section('Check-list des anomalies à traiter', D.anomalies.length ? `${D.blocking} bloquante(s), ${D.anomalies.length - D.blocking} à corriger` : '');
  if (!D.anomalies.length) { txt('Aucune anomalie relevée sur le matériel contrôlé.', M, y + 1, { size: 10, color: C.OK, style: 'bold' }); y += 9; }
  else {
    tbl({
      head: [['Traité', 'N°', 'Matériel', 'Anomalie', 'Gravité', 'Constaté', 'Commentaire']],
      body: D.anomalies.map((a, i) => ['', String(i + 1), a.item + (a.code ? '\n' + a.code : ''), a.label, a.sev, a.when, a.note]),
      columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 8, halign: 'center', textColor: C.MUT }, 2: { cellWidth: 34, fontStyle: 'bold' }, 3: { cellWidth: 50 }, 4: { cellWidth: 19 }, 5: { cellWidth: 24 } },
      didParseCell: data => { if (data.section === 'body' && data.column.index === 4) { data.cell.styles.textColor = data.cell.raw === 'Bloquant' ? C.BAD : C.WARN; data.cell.styles.fontStyle = 'bold'; } },
      didDrawCell: data => {
        if (data.section !== 'body' || data.column.index !== 0) return;
        doc.setDrawColor(...C.INK); doc.setLineWidth(0.3);
        doc.rect(data.cell.x + data.cell.width / 2 - 2, data.cell.y + data.cell.height / 2 - 2, 4, 4, 'S');
      }
    });
  }

  /* --- Remarques du formateur --- */
  /* --- Ce qui a changé dans la formation elle-même : matière, automates, client, lieu, dates --- */
  if (D.changes.length) {
    section('Changements de la formation en cours de route', `${D.changes.length} changement(s)`);
    tbl({
      head: [['Le', 'Ce qui a changé', 'Prévu', 'Finalement', 'Explication du formateur']],
      body: D.changes.map(c => [fmtDT(c.at), c.label, (c.field === 'dateStart' || c.field === 'dateEnd' ? fmtDay(c.from) : c.from) || '-', (c.field === 'dateStart' || c.field === 'dateEnd' ? fmtDay(c.to) : c.to) || '-', c.note || '-']),
      columnStyles: { 0: { cellWidth: 27 }, 1: { cellWidth: 26, fontStyle: 'bold' }, 2: { cellWidth: 36 }, 3: { cellWidth: 36, fontStyle: 'bold' } }
    });
  }

  /* --- Incidents notés pendant la formation (onglet Incidents) --- */
  if (D.incidents.length) {
    const sevL = { low: 'Mineur', mid: 'Gênant', high: 'Grave' };
    section('Incidents signalés pendant la formation', `${D.incidents.length} incident(s)`);
    tbl({
      head: [['Le', 'Type', 'Gravité', 'Ce qui s\'est passé', 'Mesure prise et suite', 'État']],
      body: D.incidents.map(i => [fmtDT(i.at), i.type, sevL[i.sev] || 'Gênant',
        i.desc + ((i.items || []).length ? '\nMatériel : ' + i.items.map(x => x.name).join(', ') : ''),
        [i.action, i.status === 'closed' ? 'Réglé : ' + (i.closeNote || '') : ''].filter(Boolean).join('\n') || '-',
        i.status === 'closed' ? 'Clôturé' : 'À traiter']),
      columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 30, fontStyle: 'bold' }, 2: { cellWidth: 17 }, 4: { cellWidth: 42 }, 5: { cellWidth: 18, fontStyle: 'bold' } }
    });
  }

  /* --- Matériel du centre utilisé pendant la formation (option) : résumé de ses deux états des lieux --- */
  for (const c of D.centre) {
    const cd = c.phases.debut, cf = c.phases.fin;
    const cell = (p, l) => { const k = p.checks[l.itemId]; return !k || !k.state ? (p === cf && l.removedAt ? 'Rendu avant la fin' : '-') : `${STATES[k.state].label} (${k.qty != null ? k.qty : '?'})` + ((k.defects || []).length ? '\n' + k.defects.join(' ; ') : '') + (k.note ? '\n' + k.note : ''); };
    section('Matériel du centre utilisé (externe à la société)', `${c.owner ? c.owner + ' - ' : ''}à partir du ${fmtDay(c.dateStart)}`);
    tbl({
      head: [['Désignation', 'Repère ou n°', 'Qté', 'État des lieux à la prise', 'État des lieux à la fin']],
      body: c.lines.map(l => { const info = lineInfo(l); return [info.name, info.serial || info.code || '-', String(l.qty), cell(cd, l), cell(cf, l)]; }),
      columnStyles: { 0: { cellWidth: 56, fontStyle: 'bold' }, 1: { cellWidth: 28 }, 2: { cellWidth: 11, halign: 'center' } }
    });
    y -= 3;
    txt(`Prise : ${cd.status === 'done' ? 'validée le ' + fmtDT(cd.doneAt) : 'non validée'}. Fin : ${cf.status === 'done' ? 'validée le ' + fmtDT(cf.doneAt) : 'non validée'}.`, M, y, { size: 8, color: C.MUT });
    y += 4;
    txt('Matériel du centre ou de l\'organisme de formation. Photos et détail dans le rapport « Matériel du centre ».', M, y, { size: 8, color: C.MUT });
    y += 7;
  }

  /* --- Matériel remis à un collègue pendant la formation --- */
  if (D.gifts.length) {
    section('Matériel sorti de la formation en cours de route', `${D.sumGiven} pièce(s)`);
    tbl({
      head: [['Matériel', 'Qté', 'Destination', 'Le', 'État à la remise', 'Bon de dépose']],
      body: D.gifts.map(g => [g.name, String(g.qty), g.to, fmtDT(g.at), g.state ? STATES[g.state].label : '-', g.ref]),
      columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold' }, 1: { cellWidth: 11, halign: 'center' } },
      didParseCell: colorStates([4])
    });
    y -= 3;
    txt('Ce matériel a quitté la formation à la date indiquée : il n\'est plus attendu aux étapes suivantes et n\'est pas compté comme un écart.', M, y, { size: 8, color: C.MUT });
    y += 7;
  }

  if (D.added.length) {
    section('Matériel ajouté en cours de formation', `${D.added.length} matériel(s)`);
    tbl({
      head: [['Matériel', 'Qté', 'Ajouté le']],
      body: D.added.map(a => [a.name, String(a.qty), fmtDT(a.at)]),
      columnStyles: { 0: { fontStyle: 'bold' }, 1: { cellWidth: 14, halign: 'center' }, 2: { cellWidth: 40 } }
    });
  }

  if (s.notes) {
    section('Remarques du formateur');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(T(s.notes), CW);
    for (const ln of lines) { ensure(6); txt(ln, M, y + 1, { size: 9.5 }); y += 4.6; }
    y += 5;
  }

  /* --- Transport et dépôt : rangement dans la caisse du véhicule, box --- */
  const capOf = (ph, key) => { const pf = (ph === 'fin' ? PROOF_KEPT : PROOFS[ph] || []).find(x => x.key === key); return pf ? pf.short : phDef(s, ph).short; };
  const tShots = [];
  for (const ph of phs) for (const [key, ids] of Object.entries(s.phases[ph].shots || {})) for (const id of ids) tShots.push({ id, cap: capOf(ph, key) });
  // Les étapes où l'on a regardé la caisse du véhicule : prise, dépose, ou fin de formation si le matériel est conservé.
  const rgCols = phs.filter(ph => ph !== 'debut' && (proofsOf(s, ph).some(x => x.key === 'vehicule') || shotsOf(s.phases[ph], 'vehicule').length));
  if (usesBox(s) || tShots.length) {
    section('Transport et dépôt');
    const pr = s.phases.prise, dp = s.phases.depose;
    tbl({
      head: [['Dépôt', 'Véhicule', 'Sortie du box', 'Retour au box']],
      body: [[usesBox(s) ? (s.boxPlace || '-') : '-', s.vehicle || '-',
        !s.prise ? 'Pas de prise : matériel déjà sorti' : pr.doneAt ? 'Validée le ' + fmtDT(pr.doneAt) : 'Non validée',
        D.scope === 'debut' ? 'À venir' : !s.depose ? 'Pas de dépose : matériel conservé' : dp.doneAt ? 'Validé le ' + fmtDT(dp.doneAt) : 'Non validé']],
      didParseCell: data => { if (data.section === 'body' && /^(Non |Pas de )/.test(String(data.cell.raw))) data.cell.styles.textColor = C.WARN; }
    });
    if (rgCols.length) {
      const tick = (p, t) => (p.rangement && p.rangement.checks.includes(t)) ? 'Vérifié' : 'Non coché';
      const rgNote = p => (p.rangement && p.rangement.note) || '-';
      const rgHead = { prise: 'Au départ du box', fin: 'En fin de formation', depose: 'Au retour' };
      y -= 2;
      txt('Rangement du matériel dans la caisse du véhicule', M, y + 1, { size: 9.5, style: 'bold' }); y += 4.5;
      tbl({
        head: [['Point de rangement', ...rgCols.map(ph => rgHead[ph])]],
        body: [...RANGEMENT.map(t => [t, ...rgCols.map(ph => tick(s.phases[ph], t))]), ['Remarque sur le chargement', ...rgCols.map(ph => rgNote(s.phases[ph]))]],
        columnStyles: { 0: { cellWidth: 92 } },
        didParseCell: data => {
          if (data.section !== 'body' || data.column.index === 0 || data.row.index >= RANGEMENT.length) return;
          const ok = data.cell.raw === T('Vérifié'); data.cell.styles.textColor = ok ? C.OK : C.MUT; if (ok) data.cell.styles.fontStyle = 'bold';
        }
      });
    }
    if (tShots.length) await photoGrid(tShots);
    else { txt('Aucune photo du véhicule ni du box.', M, y + 1, { size: 8.5, color: C.MUT }); y += 7; }
  }

  /* --- Détail par matériel, avec photos --- */
  doc.addPage(); y = 22;
  section('Détail par matériel', `${D.rows.length} fiche(s)`);
  y += 3;
  const w0 = nP > 2 ? 24 : 32, cell = (c, fn) => c ? fn(c) : '-';
  for (const [idx, r] of D.rows.entries()) {
    ensure(62);
    const lastSt = [...phs].reverse().map(ph => r.ck[ph] && r.ck[ph].state).find(Boolean);
    const tone = lastSt ? stateTone[lastSt] : null;
    doc.setFillColor(...C.SOFT); doc.roundedRect(M, y - 4.6, CW, 13.5, 1.5, 1.5, 'F');
    doc.setFillColor(...(tone ? C[tone] : C.MUT)); doc.rect(M, y - 4.6, 1.6, 13.5, 'F');
    txt(fit(`${idx + 1}. ${r.info.name}`, CW - 44, 11, 'bold'), M + 4.5, y + 0.8, { size: 11, style: 'bold' });
    if (tone) pill(STATES[lastSt].label, tone, W - M - 3, y + 0.4);
    if (r.ecart) pill('Écart ' + signed(r.ecart), 'BAD', W - M - 3, y + 6.2);
    txt(fit([CATS[r.cat].label, r.info.code, r.info.serial && r.info.serial !== r.info.code ? 'N° ' + r.info.serial : '', r.info.location ? 'Rangement : ' + r.info.location : ''].filter(Boolean).join('  -  '), CW - 8, 8), M + 4.5, y + 6, { size: 8, color: C.MUT });
    y += 13;
    const seq = phs.filter(ph => r.ck[ph] && r.ck[ph].state && !r.ck[ph].van);
    if (seq.length) {
      txt(fit('Évolution : ' + seq.map(ph => `${phDef(s, ph).short} ${STATES[r.ck[ph].state].label.toLowerCase()} (${r.ck[ph].qty != null ? r.ck[ph].qty : '?'})`).join('  >  '), CW, 8.3), M, y, { size: 8.3 });
      y += 4.4;
    }
    if (r.notes) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
      for (const ln of doc.splitTextToSize(T('Fiche matériel : ' + r.notes), CW).slice(0, 2)) { txt(ln, M, y, { size: 8, color: C.MUT }); y += 3.8; }
    }
    y += 1;
    const list = c => c.defects.length ? c.defects.map(x => '- ' + x).join('\n') : 'Aucun';
    tbl({
      head: [['', ...phs.map(ph => phDef(s, ph).label)]],
      body: [
        ['Quantité', ...phs.map((ph, i) => cell(r.ck[ph], c => c.given ? 'Remis à ' + c.given : c.removed ? c.removed : c.van ? `${c.qty != null ? c.qty : '?'} (resté dans le camion)` : c.qty != null ? `${c.qty} (${i ? 'attendu' : 'prévu'} : ${r.exp[ph]})` : '-'))],
        ['État', ...phs.map(ph => stLabel(r.ck[ph]))],
        ['Défauts', ...phs.map(ph => cell(r.ck[ph], c => c.van ? '-' : list(c)))],
        ['Commentaire', ...phs.map(ph => cell(r.ck[ph], c => c.note || '-'))],
        ['Étiquette', ...phs.map(ph => cell(r.ck[ph], c => c.scannedAt ? 'Scannée à ' + fmtTime(c.scannedAt) : c.van ? '-' : 'Non scannée'))],
        ['Contrôlé le', ...phs.map(ph => cell(r.ck[ph], c => c.outAt ? 'Sorti du camion le ' + fmtDT(c.outAt) : fmtDT(c.at) || '-'))],
        ['Photos', ...phs.map(ph => cell(r.ck[ph], c => String(c.photos.length)))],
        // Ligne présente seulement si une analyse automatique a été faite sur ce matériel.
        ...(phs.some(ph => r.ck[ph] && r.ck[ph].ai) ? [['Analyse photo (IA)', ...phs.map(ph => cell(r.ck[ph], c => c.ai
          ? `${c.ai.accepted.length} défaut(s) validé(s) par le formateur sur ${c.ai.proposed.length} proposé(s)` : '-'))]] : [])
      ],
      columnStyles: Object.assign({ 0: { cellWidth: w0, fontStyle: 'bold', textColor: C.MUT } }, ...phs.map((_, i) => ({ [i + 1]: { cellWidth: (CW - w0) / nP } }))),
      styles: { font: 'helvetica', fontSize: nP > 2 ? 7.6 : 8.3, cellPadding: 1.6, textColor: C.INK, lineColor: C.LINE, lineWidth: 0.15, overflow: 'linebreak', valign: 'top' },
      didParseCell: colorStates(phs.map((_, i) => i + 1))
    });
    y -= 3;
    const shots = [];
    for (const ph of phs) { const c = r.ck[ph]; if (c) for (const id of c.photos) shots.push({ id, cap: phDef(s, ph).short }); }
    if (shots.length) await photoGrid(shots);
    else { txt(phs.every(ph => r.ck[ph] && r.ck[ph].van) ? 'Resté dans le camion : pas de photo ni d\'état à relever.' : 'Aucune photo pour ce matériel.', M, y + 1, { size: 8, color: C.MUT }); y += 6; }
    y += 5;
  }

  /* --- Signatures --- */
  const bw = (CW - 10) / 3, bh = 40;
  const boxes = [...phs.map(ph => ['Formateur - ' + phDef(s, ph).label.toLowerCase(), s.phases[ph]]), ['Visa du responsable', null]];
  const nRows = Math.ceil(boxes.length / 3);
  ensure(nRows * (bh + 5) + 22);
  section('Signatures');
  boxes.forEach((b, i) => {
    const x = M + (i % 3) * (bw + 5), yy = y + Math.floor(i / 3) * (bh + 5), p = b[1];
    doc.setDrawColor(...C.LINE); doc.setLineWidth(0.25); doc.roundedRect(x, yy, bw, bh, 1.5, 1.5, 'S');
    txt(b[0].toUpperCase(), x + 3, yy + 5, { size: 6.8, style: 'bold', color: C.MUT });
    if (p && p.signature) {
      try { doc.addImage(p.signature, 'JPEG', x + 3, yy + 7.5, bw - 6, 20, undefined, 'FAST'); } catch (e) { /* signature illisible */ }
      txt(fit(p.signer, bw - 6, 8.5, 'bold'), x + 3, yy + 32, { size: 8.5, style: 'bold' });
      txt(fmtDT(p.doneAt), x + 3, yy + 36.5, { size: 7.5, color: C.MUT });
    } else if (p) txt('Non validé', x + 3, yy + 20, { size: 9, color: C.MUT });
    else { txt(fit(s.manager || 'Nom :', bw - 6, 8.5), x + 3, yy + 32, { size: 8.5 }); txt('Date :', x + 3, yy + 36.5, { size: 7.5, color: C.MUT }); }
  });
  y += nRows * (bh + 5) + 1;
  txt('Les photos portent la date, l\'heure et la position relevées par le téléphone au moment de la prise de vue.', M, y, { size: 7.5, color: C.MUT });

  /* --- En-tête courant et pied de page --- */
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    if (i > 1) {
      txt(fit(`${docTitle} - ${s.title}`, CW - 40, 7.5), M, 10, { size: 7.5, color: C.MUT });
      txt(fit(periodOf(s), 38, 7.5), W - M, 10, { size: 7.5, color: C.MUT, align: 'right' });
      doc.setDrawColor(...C.BR); doc.setLineWidth(0.4); doc.line(M, 12.5, W - M, 12.5);
    }
    doc.setDrawColor(...C.LINE); doc.setLineWidth(0.2); doc.line(M, H - 12, W - M, H - 12);
    txt(fit(`${org} - ${s.title}`, CW - 30, 7.5), M, H - 7.5, { size: 7.5, color: C.MUT });
    txt(`Page ${i} / ${n}`, W - M, H - 7.5, { size: 7.5, color: C.MUT, align: 'right' });
  }
  return { doc, name: `${isCentre(s) ? 'Materiel-du-centre' : 'Etat-des-lieux'}${D.scope === 'debut' ? (isCentre(s) ? '-PRISE' : '-DEBUT') : D.allDone ? '-FIN' : ''}_${slug(baseTitle(s))}_${today()}.pdf`, data: D, pages: n, title: docTitle };
}

async function makeReport(s, scope) {
  if (!pdfReady()) return toast('Le module PDF n\'est pas encore chargé. Connectez le téléphone à Internet une première fois, puis rouvrez l\'application.', 6000);
  toast('Préparation du rapport…', 60000);
  let out;
  try { out = await buildReport(s, scope); } catch (e) { console.error(e); return toast('Le rapport n\'a pas pu être généré.'); }
  hideToast();
  const blob = out.doc.output('blob');
  const file = new File([blob], out.name, { type: 'application/pdf' });
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  const subject = `${out.title} - ${s.title}`;
  const body = `Bonjour,\n\nVeuillez trouver ci-joint ${out.data.scope === 'debut' ? "l'état des lieux de début" : out.data.allDone ? "l'état des lieux de fin" : "le rapport d'état des lieux"} du matériel${isCentre(s) ? ' du centre utilisé' : ''} pour la formation « ${baseTitle(s)} » (${placeOf(s)}, ${periodOf(s)}).\n\n${out.data.verdict}\n\nCordialement,\n${s.trainer || ''}`;
  const tone = out.data.tone === 'OK' ? 'ok' : out.data.tone === 'BAD' ? 'warn' : 'info';
  const sh = openSheet(`<div class="pad stack">
    <h2>${out.data.scope === 'debut' ? (isCentre(s) ? 'PDF de la prise prêt' : 'PDF de début prêt') : out.data.allDone ? 'PDF de fin prêt' : 'Rapport intermédiaire prêt'}</h2>
    <div class="banner ${tone}">${esc(out.data.verdict)}</div>
    <p class="muted small">${out.pages} page(s), ${(blob.size / 1048576).toFixed(1)} Mo. ${s.managerEmail ? 'Destinataire : ' + esc(s.managerEmail) : 'Aucun e-mail de responsable renseigné sur cette formation.'}</p>
    <button class="btn primary big block" data-r="send">Envoyer au responsable</button>
    ${canShare ? '' : '<p class="muted small">Sur cet appareil, le PDF est d\'abord téléchargé puis votre messagerie s\'ouvre : joignez-y le fichier.</p>'}
    <button class="btn block" data-r="save">Télécharger le PDF</button>
    <button class="btn block" data-r="view">Aperçu</button>
    <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Fermer</button></div>
  </div>`);
  sh.addEventListener('click', async e => {
    const b = e.target.closest('[data-r]'); if (!b) return;
    if (b.dataset.r === 'save') { downloadBlob(blob, out.name); toast('PDF téléchargé.'); }
    if (b.dataset.r === 'view') window.open(URL.createObjectURL(blob), '_blank');
    if (b.dataset.r === 'send') {
      if (canShare) {
        try { await navigator.share({ files: [file], title: subject, text: body }); }
        catch (err) { if (err && err.name !== 'AbortError') toast('Partage impossible. Téléchargez le PDF puis envoyez-le.'); }
      } else {
        downloadBlob(blob, out.name);
        location.href = `mailto:${encodeURIComponent(s.managerEmail || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      }
    }
  });
}

/* Planche d'étiquettes A4, 3 colonnes x 7 lignes (format 63,5 x 38,1 mm), un QR code par appareil. */
function makeLabels(items) {
  if (!pdfReady() || !window.qrcode) return toast('Le module d\'étiquettes n\'est pas encore chargé. Connectez le téléphone à Internet une première fois.', 6000);
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const LW = 63.5, LH = 38.1, X0 = 7.2, Y0 = 15.1, GX = 2.5, PER = 21, C = PDFC, T = pdfText;
  items.forEach((it, idx) => {
    if (idx && idx % PER === 0) doc.addPage();
    const k = idx % PER, x = X0 + (k % 3) * (LW + GX), y = Y0 + Math.floor(k / 3) * LH;
    doc.setDrawColor(...C.LINE); doc.setLineWidth(0.15); doc.setLineDashPattern([1, 1], 0); doc.roundedRect(x, y, LW, LH, 2, 2, 'S'); doc.setLineDashPattern([], 0);
    const q = window.qrcode(0, 'M'); q.addData(String(it.code)); q.make();
    const n = q.getModuleCount(), size = 27, cell = size / n, qx = x + 4, qy = y + (LH - size) / 2;
    doc.setFillColor(0, 0, 0);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) doc.rect(qx + c * cell, qy + r * cell, cell + 0.03, cell + 0.03, 'F');
    const tx = qx + size + 3.5, tw = LW - (size + 4 + 3.5) - 3;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...C.INK);
    const lines = doc.splitTextToSize(T(it.name), tw).slice(0, 3);
    doc.text(lines, tx, y + 9.5);
    let ty = y + 9.5 + lines.length * 3.9 + 1.5;
    doc.setFont('courier', 'bold'); doc.setFontSize(9); doc.text(doc.splitTextToSize(T(it.code), tw).slice(0, 1), tx, ty); ty += 4.3;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...C.MUT);
    doc.text(doc.splitTextToSize(T(CATS[it.cat] ? CATS[it.cat].label : ''), tw).slice(0, 1), tx, ty); ty += 3.4;
    if (it.serial && it.serial !== it.code) doc.text(doc.splitTextToSize(T('N° ' + it.serial), tw).slice(0, 1), tx, ty);
  });
  const name = items.length === 1 ? `Etiquette_${slug(items[0].name)}.pdf` : `Etiquettes-QR_${today()}.pdf`;
  downloadBlob(doc.output('blob'), name);
  toast(`${items.length} étiquette(s) dans le PDF téléchargé.`);
}
