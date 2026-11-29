'use strict';
/* Bon de transmission de matériel (PDF). Reprend la charte du rapport d'état des lieux. */

/* Petite boîte à outils de mise en page partagée par les documents de ce fichier. */
function pdfKit() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const k = { doc, W: 210, H: 297, M: 14, CW: 182, C: PDFC, T: pdfText, y: 0 };
  const { W, H, M, CW, C, T } = k;
  k.txt = (str, x, yy, o = {}) => {
    doc.setFont('helvetica', o.style || 'normal'); doc.setFontSize(o.size || 10); doc.setTextColor(...(o.color || C.INK));
    doc.text(T(str), x, yy, { align: o.align || 'left', maxWidth: o.maxWidth });
  };
  k.fit = (str, maxW, size, style) => {
    doc.setFont('helvetica', style || 'normal'); doc.setFontSize(size);
    let t = T(str); if (doc.getTextWidth(t) <= maxW) return t;
    while (t.length > 1 && doc.getTextWidth(t + '...') > maxW) t = t.slice(0, -1);
    return t + '...';
  };
  k.ensure = h => { if (k.y + h > H - 18) { doc.addPage(); k.y = 22; } };
  k.section = (t, sub) => {
    k.ensure(26); k.y += 3;
    doc.setFillColor(...C.BR); doc.roundedRect(M, k.y - 4.4, 2.4, 6, 1, 1, 'F');
    k.txt(t, M + 5.5, k.y, { size: 12.5, style: 'bold' });
    if (sub) k.txt(sub, W - M, k.y, { size: 8, color: C.MUT, align: 'right' });
    k.y += 6;
  };
  k.tbl = o => {
    doc.autoTable(Object.assign({
      startY: k.y, margin: { left: M, right: M, top: 22, bottom: 18 }, theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.9, textColor: C.INK, lineColor: C.LINE, lineWidth: 0.15, overflow: 'linebreak', valign: 'middle' },
      headStyles: { fillColor: C.BR, textColor: 255, fontStyle: 'bold', lineColor: C.BR },
      alternateRowStyles: { fillColor: C.SOFT }
    }, o, { head: o.head.map(r => r.map(T)), body: o.body.map(r => r.map(T)) }));
    k.y = doc.lastAutoTable.finalY + 7;
  };
  k.header = (org, title, sub) => {
    doc.setFillColor(...C.BR); doc.rect(0, 0, W, 38, 'F');
    doc.setFillColor(42, 167, 184); doc.rect(0, 38, W, 1.2, 'F');
    k.txt(k.fit(org.toUpperCase(), CW - 60, 8.5, 'bold'), M, 11, { size: 8.5, style: 'bold', color: [196, 226, 231] });
    k.txt('Édité le ' + fmtDT(Date.now()), W - M, 11, { size: 8.5, color: [196, 226, 231], align: 'right' });
    k.txt(title, M, 21.5, { size: 19, style: 'bold', color: [255, 255, 255] });
    k.txt(k.fit(sub, CW, 12), M, 30, { size: 12, color: [255, 255, 255] });
    k.y = 48;
  };
  k.infos = list => {
    list.forEach((it, i) => {
      const x = M + (i % 2) * (CW / 2), yy = k.y + Math.floor(i / 2) * 11;
      k.txt(it[0].toUpperCase(), x, yy, { size: 7, color: C.MUT, style: 'bold' });
      k.txt(k.fit(it[1], CW / 2 - 6, 10.5), x, yy + 4.8, { size: 10.5 });
    });
    k.y += Math.ceil(list.length / 2) * 11 + 2;
  };
  k.banner = (text, tone) => {
    doc.setFillColor(...C[tone + 'S']); doc.roundedRect(M, k.y, CW, 12, 2, 2, 'F');
    doc.setFillColor(...C[tone]); doc.roundedRect(M, k.y, 2.4, 12, 1, 1, 'F');
    k.txt(k.fit(text, CW - 12, 11, 'bold'), M + 6, k.y + 7.6, { size: 11, style: 'bold', color: C[tone] });
    k.y += 17;
  };
  k.para = (text, size = 9.5, color) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(size);
    for (const ln of doc.splitTextToSize(T(text), CW)) { k.ensure(6); k.txt(ln, M, k.y + 1, { size, color }); k.y += size * 0.48; }
    k.y += 4;
  };
  const cw = (CW - 8) / 3;
  k.photoGrid = async shots => {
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
      if (col === 0) k.ensure(ch + 12);
      const x = M + col * (cw + 4);
      doc.setFillColor(...C.SOFT); doc.rect(x, k.y, cw, ch, 'F');
      let ok = false;
      if (rec && rec.data) {
        try {
          const pr = doc.getImageProperties(rec.data), s = Math.min(cw / pr.width, ch / pr.height), iw = pr.width * s, ih = pr.height * s;
          doc.addImage(rec.data, 'JPEG', x + (cw - iw) / 2, k.y + (ch - ih) / 2, iw, ih, undefined, 'FAST'); ok = true;
        } catch (e) { ok = false; }
      }
      if (!ok) k.txt('Photo illisible', x + cw / 2, k.y + ch / 2, { size: 8, color: C.MUT, align: 'center' });
      doc.setDrawColor(...C.LINE); doc.setLineWidth(0.15); doc.rect(x, k.y, cw, ch, 'S');
      k.txt(k.fit(`${sh.cap} - ${rec ? fmtDTs(rec.at) : ''}${rec && rec.src === 'import' ? ' (importée)' : ''}`, cw, 7, 'bold'), x, k.y + ch + 3.4, { size: 7, style: 'bold' });
      k.txt(k.fit(rec && rec.geo ? 'GPS ' + fmtGeo(rec.geo) : 'GPS indisponible', cw, 6.6), x, k.y + ch + 6.6, { size: 6.6, color: C.MUT });
      col++; if (col === 3) { col = 0; k.y += ch + 11; }
    }
    if (col) k.y += ch + 11;
  };
  /* Cadres de signature : [titre, {name, data} ou null, texte si absent, date]. */
  k.signatures = boxes => {
    const bw = (CW - 5 * (boxes.length - 1)) / boxes.length, bh = 42;
    k.ensure(bh + 24); k.section('Signatures');
    boxes.forEach((b, i) => {
      const x = M + i * (bw + 5), sig = b[1];
      doc.setDrawColor(...C.LINE); doc.setLineWidth(0.25); doc.roundedRect(x, k.y, bw, bh, 1.5, 1.5, 'S');
      k.txt(b[0].toUpperCase(), x + 3, k.y + 5, { size: 6.8, style: 'bold', color: C.MUT });
      if (sig && sig.data) {
        try { doc.addImage(sig.data, 'JPEG', x + 3, k.y + 7.5, Math.min(bw - 6, 58), 21, undefined, 'FAST'); } catch (e) { /* signature illisible */ }
        k.txt(k.fit(sig.name, bw - 6, 8.5, 'bold'), x + 3, k.y + 34, { size: 8.5, style: 'bold' });
        k.txt(b[3] || '', x + 3, k.y + 38.5, { size: 7.5, color: C.MUT });
      } else k.txt(b[2] || 'Non signé', x + 3, k.y + 21, { size: 9, color: C.WARN });
    });
    k.y += bh + 6;
  };
  k.finish = (running, foot) => {
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      if (i > 1) { k.txt(k.fit(running, CW, 7.5), M, 10, { size: 7.5, color: C.MUT }); doc.setDrawColor(...C.BR); doc.setLineWidth(0.4); doc.line(M, 12.5, W - M, 12.5); }
      doc.setDrawColor(...C.LINE); doc.setLineWidth(0.2); doc.line(M, H - 12, W - M, H - 12);
      k.txt(k.fit(foot, CW - 30, 7.5), M, H - 7.5, { size: 7.5, color: C.MUT });
      k.txt(`Page ${i} / ${n}`, W - M, H - 7.5, { size: 7.5, color: C.MUT, align: 'right' });
    }
    return n;
  };
  return k;
}

async function buildTransfer(t) {
  const k = pdfKit(), { doc, M, C, T } = k;
  const org = S.settings.org || 'Organisme de formation', me = (t.sigMe && t.sigMe.name) || S.settings.trainer || 'Le formateur', other = t.person || 'Personne non précisée';
  const out = t.dir === 'out', giver = out ? me : other, receiver = out ? other : me, done = t.status === 'done';
  const pieces = t.lines.reduce((a, l) => a + l.qty, 0), reserves = t.lines.filter(l => l.state && l.state !== 'ok');
  k.header(org, out ? 'Bon de dépose de matériel à un collègue' : 'Bon de réception de matériel', `De ${giver} à ${receiver}`);
  k.infos([['Remis par', giver], ['Reçu par', receiver], ['Date et heure', done ? fmtDT(t.doneAt) : 'Non validé'], ['Référence', trRef(t)],
    ['Lieu de la remise', t.place || '-'], ['Contact', t.contact || '-'],
    ['Position GPS', done ? fmtGeo(t.geo) : '-'], ['Matériel', `${t.lines.length} référence(s), ${pieces} pièce(s)`]]);
  if (!done) k.banner('Brouillon : cette remise n\'est pas encore validée ni signée.', 'WARN');
  else if (!reserves.length) k.banner('Matériel remis complet et conforme.', 'OK');
  else k.banner(`${reserves.length} matériel(s) remis avec réserve : voir le détail.`, reserves.some(l => l.state === 'hs') ? 'BAD' : 'WARN');
  if (done && t.geo) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...C.BR);
    doc.textWithLink(T('Voir sur une carte le lieu de la remise'), M, k.y - 1, { url: `https://www.openstreetmap.org/?mlat=${t.geo.lat}&mlon=${t.geo.lon}#map=18/${t.geo.lat}/${t.geo.lon}` });
    k.y += 5;
  }

  k.section(out ? 'Matériel déposé' : 'Matériel reçu', `${pieces} pièce(s)`);
  const stCol = { Conforme: C.OK, 'Défaut': C.WARN, 'Hors service': C.BAD };
  k.tbl({
    head: [['N°', 'Désignation', 'Catégorie', 'Code / N° série', 'Qté', 'État', 'Défauts et remarques']],
    body: t.lines.map((l, i) => { const info = lineInfo(l); return [String(i + 1), info.name, CATS[info.cat] ? CATS[info.cat].label : '',
      [info.code, info.serial && info.serial !== info.code ? info.serial : ''].filter(Boolean).join('\n'), String(l.qty), l.state ? STATES[l.state].label : '-',
      [l.defects.map(d => '- ' + d).join('\n'), l.note].filter(Boolean).join('\n') || 'Aucun']; }),
    columnStyles: { 0: { cellWidth: 8, halign: 'center', textColor: C.MUT }, 1: { cellWidth: 44, fontStyle: 'bold' }, 2: { cellWidth: 24 }, 3: { cellWidth: 28 }, 4: { cellWidth: 11, halign: 'center' }, 5: { cellWidth: 21 } },
    didParseCell: data => { if (data.section !== 'body' || data.column.index !== 5) return; const c = Object.keys(stCol).find(n => data.cell.raw === T(n)); if (c) { data.cell.styles.textColor = stCol[c]; data.cell.styles.fontStyle = 'bold'; } }
  });
  if (reserves.length) {
    k.section('Réserves à l\'état du matériel', `${reserves.length} matériel(s)`);
    for (const l of reserves) k.para(`- ${lineInfo(l).name} : ${STATES[l.state].label.toLowerCase()}${l.defects.length ? ' (' + l.defects.join(' ; ') + ')' : ''}${l.note ? '. ' + l.note : ''}`, 9);
  }
  if (t.note) { k.section('Remarques'); k.para(t.note); }

  const shots = [...(t.shots || []).map(id => ({ id, cap: 'Lot complet' })), ...t.lines.flatMap(l => (l.photos || []).map(id => ({ id, cap: lineInfo(l).name })))];
  if (shots.length) { k.section('Photos', `${shots.length} photo(s)`); await k.photoGrid(shots); }

  k.ensure(74);
  k.section('Engagement');
  k.para(`${receiver} reconnaît avoir reçu de ${giver} le matériel listé dans ce bon, dans l'état indiqué, et en assure la garde à compter de la date de transmission. Toute anomalie constatée après la remise doit être signalée au responsable.`, 9);
  const when = done ? fmtDT(t.doneAt) : '';
  const mine = [`${out ? 'Remis par' : 'Reçu par'} (formateur)`, t.sigMe, 'Non signé', when];
  const theirs = [out ? 'Reçu par' : 'Remis par', t.sigOther, done ? `${other} : non signé (personne absente)` : 'Non signé', when];
  k.signatures(out ? [mine, theirs, ['Visa du responsable', null, ' ', '']] : [theirs, mine, ['Visa du responsable', null, ' ', '']]);
  k.txt('Les photos portent la date, l\'heure et la position relevées par le téléphone au moment de la prise de vue.', M, k.y, { size: 7.5, color: C.MUT });
  const pages = k.finish(`${out ? 'Bon de dépose' : 'Bon de réception'} ${trRef(t)} - de ${giver} à ${receiver}`, `${org} - ${trRef(t)}`);
  return { doc, pages, name: `${out ? 'Bon-de-depose' : 'Bon-de-reception'}_${slug(other)}_${today()}.pdf`, giver, receiver, reserves: reserves.length, pieces };
}

/* Volet commun « document prêt » : envoyer, télécharger, aperçu. */
function sharePdfSheet(out, o) {
  const blob = out.doc.output('blob'), file = new File([blob], out.name, { type: 'application/pdf' });
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  const sh = openSheet(`<div class="pad stack">
    <h2>${esc(o.title)}</h2>
    <div class="banner ${o.tone}">${esc(o.verdict)}</div>
    <p class="muted small">${out.pages} page(s), ${blob.size < 104858 ? Math.round(blob.size / 1024) + ' Ko' : (blob.size / 1048576).toFixed(1) + ' Mo'}. ${o.email ? 'Destinataire : ' + esc(o.email) : 'Aucun e-mail de responsable : renseignez-le dans les réglages.'}${o.cc ? ' · copie à ' + esc(o.cc) : ''}</p>
    <button class="btn primary big block" data-r="send">${esc(o.sendLabel)}</button>
    ${canShare ? '' : '<p class="muted small">Sur cet appareil, le PDF est d\'abord téléchargé puis votre messagerie s\'ouvre : joignez-y le fichier.</p>'}
    <button class="btn block" data-r="save">Télécharger le PDF</button>
    <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Fermer</button></div>
  </div>`);
  sh.addEventListener('click', async e => {
    const b = e.target.closest('[data-r]'); if (!b) return;
    if (b.dataset.r === 'save') { downloadBlob(blob, out.name); toast('PDF téléchargé.'); }
    if (b.dataset.r === 'send') {
      if (canShare) {
        try { await navigator.share({ files: [file], title: o.subject, text: o.body }); }
        catch (err) { if (err && err.name !== 'AbortError') toast('Partage impossible. Téléchargez le PDF puis envoyez-le.'); }
      } else {
        downloadBlob(blob, out.name);
        location.href = `mailto:${encodeURIComponent(o.email || '')}?${o.cc ? 'cc=' + encodeURIComponent(o.cc) + '&' : ''}subject=${encodeURIComponent(o.subject)}&body=${encodeURIComponent(o.body)}`;
      }
    }
  });
}

async function makeTransferPdf(t) {
  if (!pdfReady()) return toast('Le module PDF n\'est pas encore chargé. Connectez le téléphone à Internet une première fois, puis rouvrez l\'application.', 6000);
  toast('Préparation du bon…', 60000);
  let out;
  try { out = await buildTransfer(t); } catch (e) { console.error(e); return toast('Le bon n\'a pas pu être généré.'); }
  hideToast();
  const out2 = t.dir === 'out', what = out2 ? 'dépose' : 'réception';
  const verdict = t.status !== 'done' ? `Brouillon : ${what} non validée.` : out.reserves ? `${out.reserves} matériel(s) remis avec réserve.` : 'Matériel remis complet et conforme.';
  const cc = /@/.test(t.contact || '') ? t.contact.trim() : '';
  sharePdfSheet(out, {
    title: `Bon de ${what} prêt`, verdict, tone: t.status !== 'done' || out.reserves ? 'warn' : 'ok',
    email: S.settings.managerEmail || '', cc, sendLabel: 'Envoyer au responsable',
    subject: `Bon de ${what} de matériel - ${out.giver} à ${out.receiver}`,
    body: `Bonjour${S.settings.manager ? ' ' + S.settings.manager : ''},\n\nVeuillez trouver ci-joint le bon de ${what} du matériel remis par ${out.giver} à ${out.receiver}${t.doneAt ? ' le ' + fmtDT(t.doneAt) : ''}${t.place ? ' (' + t.place + ')' : ''} : ${t.lines.length} référence(s), ${out.pieces} pièce(s).\n\n${verdict}\n\nCordialement,\n${S.settings.trainer || ''}`
  });
}

