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

/* Rassemble tout ce que le rapport affiche : lignes, écarts, liste des anomalies. */
function reportData(s) {
  const rows = s.lines.map(l => {
    const info = lineInfo(l), d = s.phases.debut.checks[l.itemId] || null, f = s.phases.fin.checks[l.itemId] || null;
    const qOut = d && d.qty != null ? d.qty : l.qty;
    const qIn = f && f.qty != null ? f.qty : null;
    return { l, info, d, f, qOut, qIn, ecart: qIn == null ? null : qIn - qOut };
  });
  const anomalies = [];
  for (const r of rows) {
    const seen = new Map();
    const push = (key, label, sev, phase, note) => {
      if (seen.has(key)) { const a = seen.get(key); if (!a.phases.includes(phase)) a.phases.push(phase); if (sev === 'Bloquant') a.sev = sev; if (note && !a.note.includes(note)) a.note = [a.note, note].filter(Boolean).join(' / '); }
      else { const a = { item: r.info.name, code: r.info.code, label, sev, phases: [phase], note: note || '' }; seen.set(key, a); anomalies.push(a); }
    };
    for (const ph of ['debut', 'fin']) {
      const c = ph === 'debut' ? r.d : r.f; if (!c || !c.state) continue;
      const sev = c.state === 'hs' || c.state === 'manquant' ? 'Bloquant' : 'À corriger';
      if (c.state === 'manquant') push('manquant', 'Matériel manquant', sev, ph, c.note);
      else if (c.state === 'defaut' || c.state === 'hs') {
        if (c.defects.length) c.defects.forEach(df => push('d:' + df, (c.state === 'hs' ? 'Hors service : ' : '') + df, sev, ph, c.note));
        else push('note', (c.state === 'hs' ? 'Hors service' : 'Défaut') + ' (voir commentaire)', sev, ph, c.note);
      }
    }
    if (r.d && r.d.state !== 'manquant' && r.d.qty != null && r.d.qty !== r.l.qty)
      push('qd', `Quantité sortie différente du prévu : ${r.d.qty} au lieu de ${r.l.qty}`, 'À corriger', 'debut', '');
    if (r.ecart != null && r.ecart !== 0 && !(r.f && r.f.state === 'manquant'))
      push('qf', r.ecart < 0 ? `Quantité manquante au retour : ${r.qIn} sur ${r.qOut}` : `Quantité en surplus au retour : ${r.qIn} pour ${r.qOut} sortis`, r.ecart < 0 ? 'Bloquant' : 'À corriger', 'fin', '');
  }
  for (const a of anomalies) a.when = a.phases.length === 2 ? 'Début et fin' : a.phases[0] === 'debut' ? 'Début uniquement' : 'Fin (apparu pendant la formation)';
  const finDone = s.phases.fin.status === 'done';
  const sumOut = rows.reduce((t, r) => t + r.qOut, 0);
  const sumIn = rows.some(r => r.qIn != null) ? rows.reduce((t, r) => t + (r.qIn || 0), 0) : null;
  const blocking = anomalies.filter(a => a.sev === 'Bloquant').length;
  let verdict, tone;
  if (!finDone) { verdict = 'Rapport intermédiaire : l\'état des lieux de fin n\'est pas encore validé.'; tone = 'WARN'; }
  else if (!anomalies.length) { verdict = 'Matériel complet et conforme au retour.'; tone = 'OK'; }
  else { verdict = `${anomalies.length} anomalie(s) à traiter` + (blocking ? `, dont ${blocking} bloquante(s).` : '.'); tone = blocking ? 'BAD' : 'WARN'; }
  return { rows, anomalies, finDone, sumOut, sumIn, blocking, verdict, tone };
}

async function buildReport(s) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = 210, H = 297, M = 14, CW = W - 2 * M, C = PDFC, T = pdfText;
  const D = reportData(s), org = S.settings.org || 'Organisme de formation';
  const now = Date.now();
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
  const ensure = h => { if (y + h > H - 18) { doc.addPage(); y = 20; } };
  const section = t => { ensure(24); y += 3; doc.setFillColor(...C.BR); doc.rect(M, y - 4.2, 2.2, 5.6, 'F'); txt(t, M + 5, y, { size: 12.5, style: 'bold' }); y += 5.5; };
  const tbl = o => {
    doc.autoTable(Object.assign({
      startY: y, margin: { left: M, right: M, top: 20, bottom: 18 }, theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.9, textColor: C.INK, lineColor: C.LINE, lineWidth: 0.15, overflow: 'linebreak', valign: 'middle' },
      headStyles: { fillColor: C.BR, textColor: 255, fontStyle: 'bold', lineColor: C.BR },
      alternateRowStyles: { fillColor: C.SOFT }
    }, o, { head: o.head.map(r => r.map(T)), body: o.body.map(r => r.map(T)) }));
    y = doc.lastAutoTable.finalY + 7;
  };
  const stateColor = { Conforme: C.OK, 'Défaut': C.WARN, 'Hors service': C.BAD, Manquant: C.BAD };
  const colorStates = cols => data => {
    if (data.section !== 'body' || !cols.includes(data.column.index)) return;
    const col = stateColor[data.cell.raw]; if (col) { data.cell.styles.textColor = col; data.cell.styles.fontStyle = 'bold'; }
  };
  const stLabel = c => c && c.state ? STATES[c.state].label : '-';

  /* --- En-tête --- */
  doc.setFillColor(...C.BR); doc.rect(0, 0, W, 38, 'F');
  txt(fit(org.toUpperCase(), CW - 60, 8.5, 'bold'), M, 11, { size: 8.5, style: 'bold', color: [196, 226, 231] });
  txt('Édité le ' + fmtDT(now), W - M, 11, { size: 8.5, color: [196, 226, 231], align: 'right' });
  txt('Rapport d\'état des lieux du matériel', M, 21.5, { size: 19, style: 'bold', color: [255, 255, 255] });
  txt(fit(s.title, CW, 12), M, 30, { size: 12, color: [255, 255, 255] });
  y = 47;

  /* --- Bloc d'informations --- */
  const infos = [['Formation', s.title], ['Lieu', placeOf(s) || '-'], ['Période', periodOf(s) || '-'], ['Formateur', s.trainer || '-'],
    ['Responsable destinataire', [s.manager, s.managerEmail].filter(Boolean).join(' - ') || '-'], ['Matériel suivi', `${D.rows.length} référence(s), ${D.sumOut} pièce(s) sorties`]];
  infos.forEach((it, i) => {
    const x = M + (i % 2) * (CW / 2), yy = y + Math.floor(i / 2) * 11;
    txt(it[0].toUpperCase(), x, yy, { size: 7, color: C.MUT, style: 'bold' });
    txt(fit(it[1], CW / 2 - 6, 10.5), x, yy + 4.8, { size: 10.5 });
  });
  y += 35;

  /* --- Verdict --- */
  doc.setFillColor(...C[D.tone + 'S']); doc.roundedRect(M, y, CW, 12, 2, 2, 'F');
  txt(fit(D.verdict, CW - 10, 11, 'bold'), M + 5, y + 7.6, { size: 11, style: 'bold', color: C[D.tone] });
  y += 17;

  /* --- Chiffres clés --- */
  const gap = D.sumIn == null ? null : D.sumIn - D.sumOut;
  const tiles = [['Références', D.rows.length, C.INK], ['Pièces sorties', D.sumOut, C.INK], ['Pièces rentrées', D.sumIn == null ? '-' : D.sumIn, C.INK],
    ['Écart', gap == null ? '-' : (gap > 0 ? '+' : '') + gap, gap ? C.BAD : C.INK], ['Anomalies', D.anomalies.length, D.anomalies.length ? (D.blocking ? C.BAD : C.WARN) : C.OK]];
  const tw = (CW - 4 * 3) / 5;
  tiles.forEach((t, i) => {
    const x = M + i * (tw + 3);
    doc.setDrawColor(...C.LINE); doc.setLineWidth(0.2); doc.roundedRect(x, y, tw, 19, 1.5, 1.5, 'S');
    txt(String(t[1]), x + 3.5, y + 9.5, { size: 17, style: 'bold', color: t[2] });
    txt(t[0], x + 3.5, y + 15.5, { size: 7.5, color: C.MUT });
  });
  y += 26;

  /* --- Traçabilité --- */
  section('Traçabilité des contrôles');
  const nPhotos = ph => Object.values(s.phases[ph].checks).reduce((t, c) => t + c.photos.length, 0);
  tbl({
    head: [['Étape', 'Validé le', 'Position GPS à la validation', 'Signataire', 'Photos']],
    body: ['debut', 'fin'].map(ph => { const p = s.phases[ph]; return [PHASES[ph].label, p.doneAt ? fmtDT(p.doneAt) : 'Non validé', p.doneAt ? fmtGeo(p.geo) : '-', p.signer || '-', String(nPhotos(ph))]; }),
    columnStyles: { 4: { halign: 'center', cellWidth: 16 } }
  });
  y -= 3;
  for (const ph of ['debut', 'fin']) {
    const g = s.phases[ph].geo; if (!g) continue;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...C.BR);
    doc.textWithLink(T(`Voir sur une carte la position de validation (${PHASES[ph].short.toLowerCase()})`), M, y, { url: `https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lon}#map=18/${g.lat}/${g.lon}` });
    y += 4.5;
  }
  y += 3;

  /* --- Synthèse --- */
  section('Synthèse du matériel');
  tbl({
    head: [['Désignation', 'Catégorie', 'Code / N° série', 'Sortie', 'Retour', 'Écart', 'État début', 'État fin']],
    body: D.rows.map(r => [r.info.name, CATS[r.info.cat] ? CATS[r.info.cat].label : '', [r.info.code, r.info.serial && r.info.serial !== r.info.code ? r.info.serial : ''].filter(Boolean).join('\n'),
      String(r.qOut), r.qIn == null ? '-' : String(r.qIn), r.ecart == null ? '-' : (r.ecart > 0 ? '+' : '') + r.ecart, stLabel(r.d), stLabel(r.f)]),
    columnStyles: { 0: { cellWidth: 46, fontStyle: 'bold' }, 3: { halign: 'center', cellWidth: 14 }, 4: { halign: 'center', cellWidth: 14 }, 5: { halign: 'center', cellWidth: 13 }, 6: { cellWidth: 22 }, 7: { cellWidth: 22 } },
    didParseCell: data => {
      colorStates([6, 7])(data);
      if (data.section === 'body' && data.column.index === 5 && /^[-+]\d/.test(data.cell.raw)) { data.cell.styles.textColor = C.BAD; data.cell.styles.fontStyle = 'bold'; }
    }
  });

  /* --- Check-list des anomalies --- */
  section('Check-list des anomalies à traiter');
  if (!D.anomalies.length) { txt('Aucune anomalie relevée sur le matériel contrôlé.', M, y + 1, { size: 10, color: C.OK, style: 'bold' }); y += 9; }
  else {
    tbl({
      head: [['Traité', 'Matériel', 'Anomalie', 'Gravité', 'Constaté', 'Commentaire']],
      body: D.anomalies.map(a => ['', a.item + (a.code ? '\n' + a.code : ''), a.label, a.sev, a.when, a.note]),
      columnStyles: { 0: { cellWidth: 13 }, 1: { cellWidth: 40, fontStyle: 'bold' }, 3: { cellWidth: 19 }, 4: { cellWidth: 27 } },
      didParseCell: data => { if (data.section === 'body' && data.column.index === 3) { data.cell.styles.textColor = data.cell.raw === 'Bloquant' ? C.BAD : C.WARN; data.cell.styles.fontStyle = 'bold'; } },
      didDrawCell: data => {
        if (data.section !== 'body' || data.column.index !== 0) return;
        doc.setDrawColor(...C.INK); doc.setLineWidth(0.3);
        doc.rect(data.cell.x + data.cell.width / 2 - 2, data.cell.y + data.cell.height / 2 - 2, 4, 4, 'S');
      }
    });
  }

  /* --- Détail par matériel, avec photos --- */
  doc.addPage(); y = 20;
  section('Détail par matériel');
  const cw = (CW - 8) / 3, ch = cw * 0.75;
  for (const r of D.rows) {
    ensure(52);
    txt(fit(r.info.name, CW - 50, 11, 'bold'), M, y + 1, { size: 11, style: 'bold' });
    txt(fit(r.info.code || '', 46, 9), W - M, y + 1, { size: 9, color: C.MUT, align: 'right' });
    txt(fit([CATS[r.info.cat] ? CATS[r.info.cat].label : '', r.info.serial ? 'N° ' + r.info.serial : '', r.info.location].filter(Boolean).join(' - '), CW, 8), M, y + 5.5, { size: 8, color: C.MUT });
    y += 8.5;
    const cell = (c, fn) => c ? fn(c) : '-';
    tbl({
      head: [['', 'Début de formation', 'Fin de formation']],
      body: [
        ['Quantité', cell(r.d, c => c.qty != null ? `${c.qty} (prévu : ${r.l.qty})` : '-'), cell(r.f, c => c.qty != null ? `${c.qty} (sorti : ${r.qOut})` : '-')],
        ['État', stLabel(r.d), stLabel(r.f)],
        ['Défauts', cell(r.d, c => c.defects.length ? c.defects.map(x => '- ' + x).join('\n') : 'Aucun'), cell(r.f, c => c.defects.length ? c.defects.map(x => '- ' + x).join('\n') : 'Aucun')],
        ['Commentaire', cell(r.d, c => c.note || '-'), cell(r.f, c => c.note || '-')],
        ['Étiquette scannée', cell(r.d, c => c.scannedAt ? 'Oui, à ' + fmtTime(c.scannedAt) : 'Non'), cell(r.f, c => c.scannedAt ? 'Oui, à ' + fmtTime(c.scannedAt) : 'Non')],
        ['Contrôlé le', cell(r.d, c => fmtDT(c.at) || '-'), cell(r.f, c => fmtDT(c.at) || '-')]
      ],
      columnStyles: { 0: { cellWidth: 32, fontStyle: 'bold', textColor: C.MUT }, 1: { cellWidth: (CW - 32) / 2 }, 2: { cellWidth: (CW - 32) / 2 } },
      styles: { font: 'helvetica', fontSize: 8.3, cellPadding: 1.6, textColor: C.INK, lineColor: C.LINE, lineWidth: 0.15, overflow: 'linebreak', valign: 'top' },
      didParseCell: colorStates([1, 2])
    });
    y -= 3;
    const shots = [];
    for (const ph of ['debut', 'fin']) { const c = ph === 'debut' ? r.d : r.f; if (c) for (const id of c.photos) shots.push({ ph, id }); }
    let col = 0;
    for (const sh of shots) {
      const rec = await DB.get('photos', sh.id).catch(() => null);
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
      txt(`${PHASES[sh.ph].short} - ${rec ? fmtDTs(rec.at) : ''}${rec && rec.src === 'import' ? ' (importée)' : ''}`, x, y + ch + 3.4, { size: 7, style: 'bold' });
      txt(fit(rec && rec.geo ? 'GPS ' + fmtGeo(rec.geo) : 'GPS indisponible', cw, 6.6), x, y + ch + 6.6, { size: 6.6, color: C.MUT });
      col++; if (col === 3) { col = 0; y += ch + 11; }
    }
    if (col) y += ch + 11;
    if (!shots.length) { txt('Aucune photo pour ce matériel.', M, y + 1, { size: 8, color: C.MUT }); y += 6; }
    y += 4;
  }

  /* --- Signatures --- */
  ensure(62);
  section('Signatures');
  const bw = (CW - 10) / 3, bh = 40;
  const boxes = [['Formateur - début de formation', s.phases.debut], ['Formateur - fin de formation', s.phases.fin], ['Visa du responsable', null]];
  boxes.forEach((b, i) => {
    const x = M + i * (bw + 5), p = b[1];
    doc.setDrawColor(...C.LINE); doc.setLineWidth(0.25); doc.roundedRect(x, y, bw, bh, 1.5, 1.5, 'S');
    txt(b[0].toUpperCase(), x + 3, y + 5, { size: 6.8, style: 'bold', color: C.MUT });
    if (p && p.signature) {
      try { doc.addImage(p.signature, 'JPEG', x + 3, y + 7.5, bw - 6, 20, undefined, 'FAST'); } catch (e) { /* signature illisible */ }
      txt(fit(p.signer, bw - 6, 8.5, 'bold'), x + 3, y + 32, { size: 8.5, style: 'bold' });
      txt(fmtDT(p.doneAt), x + 3, y + 36.5, { size: 7.5, color: C.MUT });
    } else if (p) txt('Non validé', x + 3, y + 20, { size: 9, color: C.MUT });
    else { txt(fit(s.manager || 'Nom :', bw - 6, 8.5), x + 3, y + 32, { size: 8.5 }); txt('Date :', x + 3, y + 36.5, { size: 7.5, color: C.MUT }); }
  });
  y += bh + 6;
  txt('Les photos portent la date, l\'heure et la position relevées par le téléphone au moment de la prise de vue.', M, y, { size: 7.5, color: C.MUT });

  /* --- Pied de page --- */
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(...C.LINE); doc.setLineWidth(0.2); doc.line(M, H - 12, W - M, H - 12);
    txt(fit(`${org} - ${s.title}`, CW - 30, 7.5), M, H - 7.5, { size: 7.5, color: C.MUT });
    txt(`Page ${i} / ${n}`, W - M, H - 7.5, { size: 7.5, color: C.MUT, align: 'right' });
  }
  return { doc, name: `Etat-des-lieux_${slug(s.title)}_${today()}.pdf`, data: D, pages: n };
}

async function makeReport(s) {
  if (!pdfReady()) return toast('Le module PDF n\'est pas encore chargé. Connectez le téléphone à Internet une première fois, puis rouvrez l\'application.', 6000);
  toast('Préparation du rapport…', 60000);
  let out;
  try { out = await buildReport(s); } catch (e) { console.error(e); return toast('Le rapport n\'a pas pu être généré.'); }
  hideToast();
  const blob = out.doc.output('blob');
  const file = new File([blob], out.name, { type: 'application/pdf' });
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  const subject = `État des lieux du matériel - ${s.title}`;
  const body = `Bonjour,\n\nVeuillez trouver ci-joint le rapport d'état des lieux du matériel pour la formation « ${s.title} » (${placeOf(s)}, ${periodOf(s)}).\n\n${out.data.verdict}\n\nCordialement,\n${s.trainer || ''}`;
  const tone = out.data.tone === 'OK' ? 'ok' : out.data.tone === 'BAD' ? 'warn' : 'info';
  const sh = openSheet(`<div class="pad stack">
    <h2>Rapport prêt</h2>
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
