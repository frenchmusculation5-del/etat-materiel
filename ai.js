'use strict';
/* Détection automatique des défauts visibles sur les photos d'un matériel, avec l'API Claude (Anthropic).
   L'IA propose, le formateur valide : rien n'entre dans l'état des lieux sans avoir été coché.
   La clé d'accès est saisie dans Réglages, rangée à part sur ce téléphone, jamais dans les sauvegardes. */

const AI = {
  SDK_URL: 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.14.0/+esm',
  MODEL: 'claude-opus-5-5',
  MAX_PHOTOS: 4,
  sdk: null,
  getKey: () => DB.get('kv', 'aiKey').then(k => k || '').catch(() => ''),
  setKey: k => (k ? DB.put('kv', 'aiKey', k) : DB.del('kv', 'aiKey')),
  /* Le SDK officiel est chargé à la demande, la première fois qu'on lance une analyse. */
  loadSdk() {
    if (!this.sdk) this.sdk = import(this.SDK_URL).then(m => m.default || m.Anthropic).catch(e => { this.sdk = null; throw e; });
    return this.sdk;
  },
  async client(key) {
    const Anthropic = await this.loadSdk();
    // L'appel part du téléphone avec la clé de l'utilisateur : c'est voulu, d'où l'option explicite.
    return { Anthropic, client: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 120000 }) };
  }
};

/* Ce que l'IA doit renvoyer. */
AI.SCHEMA = {
  type: 'object',
  properties: {
    exploitable: { type: 'boolean', description: 'true si les photos montrent assez bien le matériel pour l\'inspecter' },
    resume: { type: 'string', description: 'Une ou deux phrases en français sur l\'état visible du matériel' },
    etat_suggere: { type: 'string', enum: ['ok', 'defaut', 'hs', 'indetermine'] },
    defauts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          libelle: { type: 'string', description: 'Nom court du défaut ; reprendre mot pour mot un libellé de la liste fournie quand il correspond' },
          detail: { type: 'string', description: 'Ce qui est visible, et où sur le matériel' },
          confiance: { type: 'string', enum: ['elevee', 'moyenne', 'faible'] }
        },
        required: ['libelle', 'detail', 'confiance'],
        additionalProperties: false
      }
    },
    non_verifiable: { type: 'string', description: 'Ce que les photos ne permettent pas de vérifier (peut être vide)' }
  },
  required: ['exploitable', 'resume', 'etat_suggere', 'defauts', 'non_verifiable'],
  additionalProperties: false
};

AI.SYSTEM = `Tu aides un formateur en automatisme industriel à faire l'état des lieux de son matériel de formation (maquettes, automates, PC, pupitres, câbles) avant et après une session.

On te montre une ou plusieurs photos d'un seul matériel. Ton travail : relever les défauts VISIBLES sur ces photos, pour que le formateur les confirme ou les écarte. Il a le matériel sous les yeux, toi seulement les photos : il garde le dernier mot.

Ce qu'il faut chercher : pièce cassée, fissurée, tordue ou manquante ; capot ou cache absent ; câble débranché, coupé, dénudé ou pincé ; connecteur ou bornier abîmé ; écran fêlé ou rayé ; voyant de défaut allumé ou message d'erreur lisible à l'écran ; trace de brûlure, de choc, de fuite ou de corrosion ; fixation desserrée ; élément visiblement hors de sa place.

Règles :
- Ne signale que ce que tu vois réellement. En cas de doute, signale-le avec une confiance « faible » plutôt que de l'affirmer.
- Ce qui ne se voit pas ne se devine pas : licence, logiciel, programme, communication réseau, pile interne. Ne les cite comme défaut que si un message à l'écran le montre ; sinon mentionne-les dans « non_verifiable ».
- Si une photo de référence est fournie, sers-t'en pour repérer ce qui manque ou a changé. Une différence d'angle, de lumière, de rangement des câbles ou d'arrière-plan n'est pas un défaut.
- La poussière, l'usure normale et les étiquettes d'inventaire ne sont pas des défauts.
- Si les photos sont floues, trop sombres, trop lointaines ou ne montrent pas le matériel, mets « exploitable » à false, « etat_suggere » à « indetermine », et explique dans « resume » quelle photo refaire.
- « etat_suggere » : « ok » si rien d'anormal n'est visible, « defaut » si le matériel semble utilisable avec un défaut, « hs » si le défaut visible empêche manifestement de l'utiliser.
- Pour « libelle », reprends mot pour mot un libellé de la liste fournie quand il convient ; sinon écris un libellé court (moins de 8 mots).
- Réponds en français, simplement, sans jargon inutile.`;

const aiConfLabel = { elevee: 'Sûr', moyenne: 'Probable', faible: 'À vérifier' };
const aiConfCls = { elevee: 'bad', moyenne: 'warn', faible: 'todo' };
const aiB64 = dataUrl => { const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(dataUrl || ''); return m ? { media_type: m[1].toLowerCase(), data: m[2] } : null; };

/* La photo de référence du catalogue, ramenée à une taille raisonnable. */
async function aiRefImage(path) {
  if (!safePhoto(path)) return null;
  try {
    const img = new Image(); img.src = path; await img.decode();
    const k = Math.min(1, PHOTO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return aiB64(cv.toDataURL('image/jpeg', 0.8));
  } catch (e) { return null; }
}

/* Message clair pour l'utilisateur selon l'erreur renvoyée par le SDK (du plus précis au plus général). */
function aiErrorText(e, Anthropic) {
  if (Anthropic) {
    if (e instanceof Anthropic.AuthenticationError) return 'La clé d\'accès est refusée. Vérifiez-la dans Réglages.';
    if (e instanceof Anthropic.PermissionDeniedError) return 'Cette clé n\'a pas le droit d\'utiliser ce service.';
    if (e instanceof Anthropic.RateLimitError) return 'Trop de demandes pour le moment. Réessayez dans une minute.';
    if (e instanceof Anthropic.BadRequestError) return 'Demande refusée par le service : ' + String(e.message || '').slice(0, 160);
    if (e instanceof Anthropic.APIConnectionError) return 'Connexion impossible. Vérifiez le réseau et réessayez.';
    if (e instanceof Anthropic.APIError) return `Le service d'analyse est indisponible (${e.status || 'erreur'}). Réessayez plus tard.`;
  }
  return e && e.userText ? e.userText : 'L\'analyse n\'a pas abouti. Réessayez.';
}
const aiFail = text => Object.assign(new Error(text), { userText: text });

/* Envoie les photos et renvoie la proposition de l'IA. */
async function aiAnalyse({ s, ph, c, info, before }, signal) {
  const key = await AI.getKey();
  if (!key) throw aiFail('Ajoutez d\'abord la clé d\'analyse dans Réglages.');
  const shots = [];
  for (const id of c.photos.slice(-AI.MAX_PHOTOS)) {
    const rec = await DB.get('photos', id).catch(() => null), b = rec && aiB64(rec.data);
    if (b) shots.push(b);
  }
  if (!shots.length) throw aiFail('Aucune photo exploitable sur cette fiche.');
  const ref = await aiRefImage(info.photo);
  const known = CATS[info.cat] ? CATS[info.cat].defects : CATS.autre.defects;
  const image = b => ({ type: 'image', source: { type: 'base64', media_type: b.media_type, data: b.data } });
  const content = [];
  if (ref) content.push({ type: 'text', text: 'Photo de référence : le même matériel en bon état.' }, image(ref));
  content.push({ type: 'text', text: `Photo${shots.length > 1 ? 's' : ''} à inspecter, prise${shots.length > 1 ? 's' : ''} à l'instant (${PHASES[ph] ? PHASES[ph].label.toLowerCase() : 'transmission du matériel'}) :` }, ...shots.map(image));
  content.push({ type: 'text', text: [
    `Matériel : ${info.name}`,
    `Catégorie : ${CATS[info.cat] ? CATS[info.cat].label : 'Autre'}`,
    `Libellés de défauts habituels pour cette catégorie : ${known.join(' ; ')}`,
    before && before.defects.length ? `Défauts déjà notés à l'étape précédente : ${before.defects.join(' ; ')}` : '',
    'Relève les défauts visibles sur les photos à inspecter.'
  ].filter(Boolean).join('\n') });

  const { out, model } = await aiRequest(key, AI.SYSTEM, content, AI.SCHEMA, signal);
  out.defauts = Array.isArray(out.defauts) ? out.defauts.filter(d => d && d.libelle) : [];
  // Un libellé qui ne diffère de la liste que par la casse ou la ponctuation est ramené au libellé de la liste.
  const flat = t => norm(t).replace(/[^a-z0-9àâäçéèêëîïôöùûü]+/g, ' ').trim();
  for (const d of out.defauts) { const k = known.find(x => flat(x) === flat(d.libelle)); if (k) d.libelle = k; }
  return { out, model, photos: shots.length, withRef: !!ref };
}

/* Un appel à l'API : envoie la demande, vérifie la réponse et renvoie le JSON demandé. */
async function aiRequest(key, system, content, schema, signal) {
  const { Anthropic, client } = await AI.client(key);
  const params = {
    model: AI.MODEL, max_tokens: 16000, system,
    messages: [{ role: 'user', content }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } }
  };
  let msg;
  try {
    try {
      // Repli côté serveur : si le modèle décline la demande, un autre modèle reprend dans le même appel.
      msg = await client.beta.messages.create(Object.assign({ betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, params), { signal });
    } catch (e) {
      if (!(e instanceof Anthropic.BadRequestError)) throw e;
      msg = await client.messages.create(params, { signal }); // même demande, sans l'option de repli
    }
  } catch (e) {
    if (signal && signal.aborted) throw Object.assign(new Error('annulé'), { aborted: true });
    throw aiFail(aiErrorText(e, Anthropic));
  }
  if (msg.stop_reason === 'refusal') throw aiFail('Le service a refusé d\'analyser cette photo. Reprenez-la en cadrant seulement le matériel.');
  if (msg.stop_reason === 'max_tokens') throw aiFail('Réponse incomplète. Réessayez avec moins de photos.');
  const block = (msg.content || []).find(b => b.type === 'text');
  try { return { out: JSON.parse(block.text), model: msg.model || AI.MODEL }; }
  catch (e) { throw aiFail('Réponse illisible. Réessayez.'); }
}

/* ================= Reconnaître le matériel sur une photo d'étiquettes ================= */
AI.ID_SCHEMA = {
  type: 'object',
  properties: {
    trouves: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Le code de la liste, recopié à l\'identique' },
          lu: { type: 'string', description: 'Le texte lu sur la photo qui justifie ce choix' },
          confiance: { type: 'string', enum: ['elevee', 'moyenne', 'faible'] }
        },
        required: ['code', 'lu', 'confiance'],
        additionalProperties: false
      }
    },
    non_reconnus: { type: 'array', items: { type: 'string' }, description: 'Textes d\'étiquettes lus mais qui ne correspondent à aucun matériel de la liste' }
  },
  required: ['trouves', 'non_reconnus'],
  additionalProperties: false
};
AI.ID_SYSTEM = `Tu aides un formateur en automatisme à préparer le matériel d'une formation. Il photographie des bacs, des mallettes ou des maquettes ; chacun porte une étiquette (nom, numéro de poste, référence de CPU, numéro d'inventaire, numéro de plateau).

On te donne la photo et la liste de son matériel, une ligne par matériel : code | désignation | numéro. Ton travail : dire quels matériels de la liste sont visibles sur la photo, d'après ce qui est écrit dessus.

Règles :
- Lis les étiquettes telles qu'elles sont écrites. Exemple : « API SIEMENS S7-1200 / 1 x CPU 1214C (V3.0) / Poste 2 » correspond à la ligne dont la désignation est le S7-1200 du poste 2.
- Le numéro de poste, le numéro de plateau et le numéro d'inventaire départagent deux matériels du même modèle. Si ce numéro est illisible ou caché, ne choisis pas au hasard : mets le texte lu dans « non_reconnus ».
- Ne renvoie que des codes présents dans la liste, recopiés à l'identique. N'en invente jamais.
- Un même matériel n'apparaît qu'une fois dans « trouves », même si son étiquette est visible deux fois.
- Une étiquette lisible qui ne correspond à rien dans la liste va dans « non_reconnus ».
- Si la photo ne montre aucune étiquette lisible, renvoie deux listes vides.`;

async function aiIdentifyRun(dataUrl, pool, signal) {
  const key = await AI.getKey(), img = aiB64(dataUrl);
  if (!img) throw aiFail('Photo illisible.');
  const list = pool.map(i => `${i.code} | ${i.name} | ${i.serial || '-'}`).join('\n');
  const content = [
    { type: 'image', source: { type: 'base64', media_type: img.media_type, data: img.data } },
    { type: 'text', text: `Liste du matériel (code | désignation | numéro) :\n${list}\n\nQuels matériels de cette liste voit-on sur la photo ?` }
  ];
  const { out } = await aiRequest(key, AI.ID_SYSTEM, content, AI.ID_SCHEMA, signal);
  const seen = new Set(), found = [];
  for (const f of Array.isArray(out.trouves) ? out.trouves : []) {
    const it = pool.find(i => norm(i.code) === norm(f.code));
    if (it && !seen.has(it.id)) { seen.add(it.id); found.push({ item: it, lu: f.lu || '', confiance: f.confiance }); }
  }
  return { found, unknown: Array.isArray(out.non_reconnus) ? out.non_reconnus.filter(Boolean) : [] };
}

/* Photo d'étiquettes -> matériels reconnus, à valider.
   Renvoie la liste des identifiants validés, [] si rien n'est retenu, ou 'manual' quand l'analyse n'est pas possible
   (pas de clé, pas de réseau, erreur) : on coche alors à la main. */
async function aiIdentify(dataUrl, pool) {
  if (!navigator.onLine || !(await AI.getKey())) return 'manual';
  const ctrl = new AbortController();
  let stopped = false;
  const wait = openSheet(`<div class="pad stack center">
    <div class="spinner" aria-hidden="true"></div>
    <h2>Lecture des étiquettes…</h2>
    <p class="muted small">Recherche du matériel visible sur la photo. Comptez 10 à 40 secondes.</p>
    <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Cocher à la main</button></div>
  </div>`, { onClose: () => { stopped = true; ctrl.abort(); } });
  let res;
  try { res = await aiIdentifyRun(dataUrl, pool, ctrl.signal); }
  catch (e) { closeSheet(wait, true); if (!e.aborted && !stopped) toast((e.userText || 'La lecture n\'a pas abouti.') + ' Cochez le matériel à la main.', 6000); return 'manual'; }
  closeSheet(wait, true);
  return new Promise(resolve => {
    const picked = new Set(res.found.filter(f => f.confiance !== 'faible').map(f => f.item.id));
    let answered = false;
    const sh = openSheet('<div class="pad stack" id="aid-body"></div>', { onClose: () => { if (!answered) resolve('manual'); } });
    const body = $('#aid-body', sh);
    const draw = () => {
      body.innerHTML = `
        <div class="row between"><span class="chip info">Proposition de l'IA</span><span class="muted small">à valider</span></div>
        <h2>${res.found.length ? `${res.found.length} matériel(s) reconnu(s)` : 'Aucun matériel reconnu'}</h2>
        <img class="ref-photo" src="${dataUrl}" alt="Photo prise">
        ${res.found.length ? `<div class="stack tight"><span class="label">Cochez ceux qui sont bien sur la photo</span>
          ${res.found.map(f => `<label class="finding ${picked.has(f.item.id) ? 'on' : ''}">
            <input type="checkbox" data-i="${f.item.id}" ${picked.has(f.item.id) ? 'checked' : ''}>
            <span class="grow"><strong>${esc(f.item.name)}</strong><br><span class="muted small">Lu : ${esc(f.lu)}</span></span>
            <span class="chip ${aiConfCls[f.confiance] === 'bad' ? 'ok' : aiConfCls[f.confiance] || 'todo'}">${aiConfLabel[f.confiance] || ''}</span>
          </label>`).join('')}</div>` : '<p class="muted small">Aucune étiquette n\'a pu être rattachée à votre liste. Vous pouvez cocher le matériel à la main.</p>'}
        ${res.unknown.length ? `<div class="banner info small"><strong>Étiquettes lues mais absentes de la liste :</strong> ${esc(res.unknown.join(' ; '))}</div>` : ''}
        <p class="muted small">Cette photo servira aussi de photo d'étape pour chaque matériel validé.</p>
        <div class="sheet-foot"><button class="btn ghost" data-a="manual">Cocher à la main</button>${res.found.length ? `<button class="btn primary" data-a="ok">Valider (${picked.size})</button>` : ''}</div>`;
    };
    body.addEventListener('change', e => { const i = e.target.dataset && e.target.dataset.i; if (!i) return; e.target.checked ? picked.add(i) : picked.delete(i); draw(); });
    body.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      answered = true; closeSheet(sh, true);
      resolve(b.dataset.a === 'ok' && picked.size ? [...picked] : 'manual');
    });
    draw();
  });
}

/* Lance l'analyse depuis la fiche d'un matériel, puis fait valider les défauts proposés.
   Renvoie true si la fiche a été modifiée. */
async function aiInspect(ctx) {
  const { c, info } = ctx;
  if (!navigator.onLine) { toast('L\'analyse automatique a besoin du réseau.'); return false; }
  if (!(await AI.getKey())) {
    const go = await confirmBox('La détection automatique des défauts utilise l\'IA Claude et demande une clé d\'accès, à saisir une seule fois dans Réglages.', 'Ouvrir Réglages');
    if (go) location.hash = '#/reglages';
    return false;
  }
  const ctrl = new AbortController();
  const wait = openSheet(`<div class="pad stack center">
    <div class="spinner" aria-hidden="true"></div>
    <h2>Analyse des photos…</h2>
    <p class="muted small">Recherche des défauts visibles sur « ${esc(info.name)} ». Comptez 10 à 40 secondes.</p>
    <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Annuler</button></div>
  </div>`, { onClose: () => ctrl.abort() });
  let res;
  try { res = await aiAnalyse(ctx, ctrl.signal); }
  catch (e) { closeSheet(wait, true); if (!e.aborted) toast(e.userText || 'L\'analyse n\'a pas abouti.', 6000); return false; }
  closeSheet(wait, true);
  return aiReview(ctx, res);
}

/* Écran de validation : le formateur coche ce qu'il confirme. */
function aiReview({ c }, res) {
  return new Promise(resolve => {
    const { out } = res;
    const picked = new Set(out.defauts.map((d, i) => (d.confiance === 'faible' ? -1 : i)).filter(i => i >= 0));
    let answered = false;
    const stateWord = { ok: 'Conforme', defaut: 'Défaut', hs: 'Hors service' }[out.etat_suggere];
    const sh = openSheet('<div class="pad stack" id="ai-body"></div>', { onClose: () => { if (!answered) resolve(false); } });
    const body = $('#ai-body', sh);
    const draw = () => {
      body.innerHTML = `
        <div class="stack tight">
          <div class="row between"><span class="chip info">Proposition de l'IA</span><span class="muted small">${res.photos} photo(s)${res.withRef ? ' + référence' : ''}</span></div>
          <h2>${out.defauts.length ? `${out.defauts.length} défaut(s) repéré(s)` : out.exploitable ? 'Aucun défaut visible' : 'Photos insuffisantes'}</h2>
          <p>${esc(out.resume)}</p>
          ${stateWord && out.exploitable ? `<p class="small muted">État suggéré : <strong>${stateWord}</strong></p>` : ''}
        </div>
        ${out.defauts.length ? `<div class="stack tight">
          <span class="label">Cochez ce que vous confirmez sur le matériel</span>
          ${out.defauts.map((d, i) => `<label class="finding ${picked.has(i) ? 'on' : ''}">
            <input type="checkbox" data-i="${i}" ${picked.has(i) ? 'checked' : ''}>
            <span class="grow"><strong>${esc(d.libelle)}</strong><br><span class="muted small">${esc(d.detail)}</span></span>
            <span class="chip ${aiConfCls[d.confiance] || 'todo'}">${aiConfLabel[d.confiance] || ''}</span>
          </label>`).join('')}
        </div>` : ''}
        ${out.non_verifiable ? `<div class="banner info small"><strong>Non visible sur les photos :</strong> ${esc(out.non_verifiable)}</div>` : ''}
        <p class="muted small">L'IA ne voit que les photos : elle peut se tromper ou passer à côté d'un défaut. Vous gardez la main sur l'état et les défauts.</p>
        <div class="sheet-foot">
          <button class="btn ghost" data-a="skip">Ignorer</button>
          ${out.defauts.length ? `<button class="btn primary" data-a="apply">Valider (${picked.size})</button>`
            : out.exploitable && !c.state ? '<button class="btn primary" data-a="ok">Déclarer conforme</button>' : ''}
        </div>`;
    };
    body.addEventListener('change', e => {
      const i = e.target.dataset && e.target.dataset.i; if (i == null) return;
      e.target.checked ? picked.add(+i) : picked.delete(+i); draw();
    });
    body.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a, chosen = out.defauts.filter((_, i) => picked.has(i));
      const stamp = { at: Date.now(), model: res.model, proposed: out.defauts.map(d => d.libelle), accepted: [], summary: out.resume };
      answered = true; closeSheet(sh, true);
      if (a === 'skip') { c.ai = stamp; resolve(true); return; } // on garde la trace qu'une analyse a été faite
      if (a === 'ok') { c.state = 'ok'; c.defects = []; c.ai = stamp; resolve(true); return; }
      stamp.accepted = chosen.map(d => d.libelle);
      for (const d of chosen) if (!c.defects.includes(d.libelle)) c.defects.push(d.libelle);
      if (chosen.length && (!c.state || c.state === 'ok')) c.state = out.etat_suggere === 'hs' ? 'hs' : 'defaut';
      const extra = chosen.map(d => d.detail).filter(t => t && !c.note.includes(t)).join(' ');
      if (extra) c.note = [c.note.trim(), extra].filter(Boolean).join(' ');
      c.ai = stamp; resolve(true);
    });
    draw();
  });
}

/* ================= Réglages : clé d'accès ================= */
function aiSettingsHTML() {
  return `<div class="card stack">
    <h3>Détection automatique des défauts</h3>
    <p class="muted small">Sur la fiche d'un matériel, « Détecter les défauts visibles » envoie les photos de ce matériel à l'IA Claude (société Anthropic), qui propose les défauts qu'elle voit. Vous cochez ceux que vous confirmez : rien n'est enregistré sans votre validation.</p>
    <p class="small" id="ai-status">Vérification de la clé…</p>
    <label class="field"><span>Clé d'accès à l'API Claude</span><input id="ai-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…"></label>
    <div class="row"><button class="btn primary grow" data-act="ai-save">Enregistrer et tester</button><button class="btn danger" data-act="ai-del">Supprimer la clé</button></div>
    <p class="muted small">La clé reste sur ce téléphone et n'est jamais mise dans les sauvegardes. Chaque analyse est facturée par Anthropic sur le compte de cette clé. Il faut du réseau au moment de l'analyse.</p>
  </div>`;
}
async function aiRefreshStatus() {
  const el = $('#ai-status'); if (!el) return;
  const k = await AI.getKey();
  el.innerHTML = k ? `<span class="chip ok">Clé enregistrée</span> <span class="muted">se termine par …${esc(k.slice(-4))}</span>` : '<span class="chip todo">Aucune clé</span> <span class="muted">la détection automatique est désactivée</span>';
}
ACT['ai-save'] = async () => {
  const input = $('#ai-key'), k = input ? input.value.trim() : '';
  if (!k) return toast('Collez la clé dans le champ.');
  if (!navigator.onLine) return toast('Il faut du réseau pour tester la clé.');
  toast('Test de la clé…', 30000);
  let Anthropic = null;
  try {
    const made = await AI.client(k); Anthropic = made.Anthropic;
    await made.client.models.retrieve(AI.MODEL); // appel gratuit : il vérifie seulement que la clé est acceptée
  } catch (e) { return toast(Anthropic ? aiErrorText(e, Anthropic) : 'Module d\'analyse inaccessible. Vérifiez le réseau.', 6000); }
  await AI.setKey(k); input.value = '';
  toast('Clé acceptée et enregistrée sur ce téléphone.'); aiRefreshStatus();
};
ACT['ai-del'] = async () => {
  if (!(await AI.getKey())) return toast('Aucune clé enregistrée.');
  if (!(await confirmBox('Supprimer la clé d\'accès de ce téléphone ?', 'Supprimer', true))) return;
  await AI.setKey(''); toast('Clé supprimée.'); aiRefreshStatus();
};
