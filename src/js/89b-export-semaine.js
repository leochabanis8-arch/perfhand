// ── EXPORT PDF DES SÉANCES D'UNE OU PLUSIEURS SEMAINES ─────────────────────────
// Pour un joueur qui veut faire ses séances à d'autres dates (organisation perso) : un PDF clair,
// jour par jour, avec le contenu complet des séances (exercices, séries, reps, charges en kg calculées
// depuis SON 1RM, repos, consignes) et une case « Fait » à cocher. Muscu + endurance.

function exportSemaineTexte(v) {
  // Polices standard du PDF : on remplace ce qu'elles ne savent pas afficher (flèches, emojis…)
  return String(v == null ? '' : v)
    .replace(/[→⇒➜]/g, '->').replace(/[←]/g, '<-').replace(/≈/g, '~').replace(/[≤]/g, '<=').replace(/[≥]/g, '>=')
    .replace(/[^\u0000-ÿ–—‘’“”•…Œœ€]/g, '')
    .replace(/\s+\n/g, '\n').trim();
}
function exportSemaineSeances(p, debut, nbSemaines) {
  const arr = v => !v ? [] : (Array.isArray(v) ? v : Object.values(v)).filter(Boolean);
  const fin = new Date(debut); fin.setDate(fin.getDate() + nbSemaines * 7 - 1);
  const D = localDateStr(debut), F = localDateStr(fin);
  const dans = s => { const d = String(s.datePrevu || '').slice(0, 10); return d >= D && d <= F; };
  return [
    ...arr(p.muscuSeances).filter(dans).map(s => ({ ...s, _type: 'muscu' })),
    ...arr(p.enduranceSeances).filter(dans).map(s => ({ ...s, _type: 'endurance' })),
  ].sort((a, b) => String(a.datePrevu).localeCompare(String(b.datePrevu)) || (a._type === 'muscu' ? -1 : 1));
}

// ── Médias des exercices : image du coach, image / vidéo de la bibliothèque ──
function idYoutube(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : null;
}
function estImageUrl(url) {
  return /^data:image\//.test(url) || /\.(png|jpe?g|gif|webp|bmp)(\?|#|$)/i.test(String(url || '')) || /googleusercontent|imgur|i\.ytimg|img\.youtube|unsplash|cloudinary|firebasestorage|encrypted-tbn|gstatic\.com\/images|lyfta\.app\/_next\/image|\/api\/image\/|cdn\.shopify/i.test(String(url || ''));
}
// Pour un exercice : { image (URL à intégrer), video (lien), lien (autre lien), biblio (fiche de la bibliothèque) }
function mediasExercice(ex) {
  const res = { image: null, video: null, lien: null, biblio: null };
  let m = null;
  try { m = typeof findBiblioMatch === 'function' ? findBiblioMatch(typeof biblioNomPour === 'function' ? biblioNomPour(ex) : ex.nom) : null; } catch (e) {}
  res.biblio = m;
  const urls = [ex.imageUrl, m && m.imageUrl, m && (m.videoUrl || (m.videoId ? 'https://youtu.be/' + m.videoId : ''))].filter(Boolean);
  urls.forEach(u => {
    const yt = idYoutube(u);
    if (yt) { if (!res.video) res.video = 'https://youtu.be/' + yt; if (!res.image) res.image = 'https://i.ytimg.com/vi/' + yt + '/hqdefault.jpg'; }
    else if (estImageUrl(u)) { if (!res.image) res.image = u; }
    else if (/google\.[a-z.]+\/(url|search)\?/.test(u)) { /* lien de redirection Google : inutilisable */ }
    else if (/^https?:\/\//.test(u)) {
      if (/vimeo|instagram|tiktok|\.mp4|\.mov|drive\.google|facebook|dailymotion|youtube/i.test(u)) { if (!res.video) res.video = u; }
      else if (!res.lien) res.lien = u;
    }
  });
  // Une image explicite du coach passe avant la miniature YouTube
  if (ex.imageUrl && estImageUrl(ex.imageUrl) && !idYoutube(ex.imageUrl)) res.image = ex.imageUrl;
  return res;
}
// Charge une image (avec délai max) et la convertit en JPEG intégrable au PDF. null si impossible
// (site qui refuse le partage d'image : le lien reste dans le PDF).
function chargerImagePDF(url, delai) {
  return new Promise(resolve => {
    if (!url) return resolve(null);
    let fini = false;
    const fin = v => { if (!fini) { fini = true; resolve(v); } };
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const max = 480, r = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(1, Math.round((img.naturalWidth || 320) * r)), h = Math.max(1, Math.round((img.naturalHeight || 180) * r));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
        fin({ data: c.toDataURL('image/jpeg', 0.82), w, h });
      } catch (e) { fin(null); }
    };
    img.onerror = () => fin(null);
    setTimeout(() => fin(null), delai || 7000);
    img.src = url;
  });
}

async function exporterSemainePDF(player, debut, nbSemaines, onEtat) {
  try {
    const J = window.jspdf && window.jspdf.jsPDF;
    if (!J) { alert("La librairie d'export PDF n'a pas pu charger. Vérifie ta connexion et réessaie."); return; }
    const T = exportSemaineTexte;
    const seances = exportSemaineSeances(player, debut, nbSemaines);
    // Médias de tous les exercices, images chargées en parallèle
    const exosDe = s => (Array.isArray(s.exercices) ? s.exercices : Object.values(s.exercices || {})).filter(Boolean);
    const medias = new Map();
    seances.forEach(s => { if (s._type === 'muscu') exosDe(s).forEach(ex => medias.set(ex, mediasExercice(ex))); });
    const urlsImages = Array.from(new Set(Array.from(medias.values()).map(m => m.image).filter(Boolean)));
    if (onEtat) onEtat('Chargement des images (' + urlsImages.length + ')…');
    const images = {};
    await Promise.all(urlsImages.map(async u => {
      let r = await chargerImagePDF(u);
      const yt = u.match(/i\.ytimg\.com\/vi\/([^/]+)\/hqdefault/);
      if (!r && yt) r = await chargerImagePDF('https://i.ytimg.com/vi/' + yt[1] + '/mqdefault.jpg');
      images[u] = r;
    }));
    if (onEtat) onEtat('Création du PDF…');
    const fin = new Date(debut); fin.setDate(fin.getDate() + nbSemaines * 7 - 1);
    const fmtJour = d => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    const fmtCourt = d => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    const doc = new J({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    const M = 32;

    // ── Charte graphique ──
    const NOIR = [17, 19, 24], ORANGE = [255, 140, 0], BLEU = [25, 118, 210], GRIS = [110, 112, 120], CLAIR = [246, 246, 248], TRAIT = [228, 229, 233];
    const CW = W - 2 * M;
    const remplir = c => doc.setFillColor(c[0], c[1], c[2]);
    const encre = c => doc.setTextColor(c[0], c[1], c[2]);
    const trait = c => doc.setDrawColor(c[0], c[1], c[2]);
    const police = (style, taille) => { doc.setFont('helvetica', style); doc.setFontSize(taille); };
    const puce = (x, yy, txt, fond, couleurTxt, taille) => { // petite étiquette arrondie, renvoie sa largeur
      police('bold', taille || 7.6); const w = doc.getTextWidth(T(txt)) + 12;
      remplir(fond); doc.roundedRect(x, yy - 9, w, 13, 6.5, 6.5, 'F'); encre(couleurTxt); doc.text(T(txt), x + 6, yy);
      return w;
    };
    // Bandeau de couverture
    remplir(NOIR); doc.rect(0, 0, W, 96, 'F');
    remplir(ORANGE); doc.rect(0, 96, W, 3, 'F');
    police('bold', 8.5); encre(ORANGE); doc.text(T('PERFHAND  ·  PROGRAMME D\'ENTRAÎNEMENT'), M, 30);
    police('bold', 22); encre([255, 255, 255]); doc.text(T(player.name || 'Joueur'), M, 56);
    police('normal', 10); encre([200, 202, 210]);
    doc.text(T('Du ' + fmtJour(debut) + ' au ' + fmtJour(fin) + '  ·  ' + seances.length + ' séance' + (seances.length > 1 ? 's' : '')), M, 76);
    let y = 124;
    if (!seances.length) { police('normal', 11); encre(GRIS); doc.text(T('Aucune séance programmée sur cette période.'), M, y); }
    // Légende « Comment lire tes séances » (une fois)
    const tousExos = seances.filter(x => x._type === 'muscu').flatMap(x => (Array.isArray(x.exercices) ? x.exercices : Object.values(x.exercices || {})).filter(Boolean));
    const legende = [];
    if (tousExos.some(e => e.groupeType === 'superset')) legende.push([ORANGE, 'SUPERSET', 'Fais les exercices du bloc à la suite (A1 puis A2) SANS repos entre eux. Le repos se prend après le dernier exercice, puis tu recommences : c\'est un tour. Coche une case par tour.']);
    if (tousExos.some(e => e.groupeType === 'dropset')) legende.push([[220, 60, 70], 'DROPSET', 'Enchaîne les séries en baissant la charge à chaque fois, sans repos.']);
    if (tousExos.some(e => !e.emom && !(e.groupeType && e.groupeId))) legende.push([[200, 100, 0], '1, 2, 3…', 'Exercices numérotés : fais toutes les séries du premier (avec son repos), puis passe au suivant. Ce n\'est PAS un superset.']);
    if (tousExos.some(e => e.emom)) legende.push([BLEU, 'EMOM', 'Au début de chaque minute, fais les répétitions, puis récupère jusqu\'à la minute suivante. Coche une case par minute.']);
    if (legende.length) {
      police('normal', 8.3);
      const lg = legende.map(([c, t, d]) => ({ c, t, l: doc.splitTextToSize(T(d), CW - 100) }));
      const hL = 24 + lg.reduce((a, x) => a + Math.max(14, x.l.length * 10) + 4, 0);
      remplir(CLAIR); doc.roundedRect(M, y, CW, hL, 6, 6, 'F');
      police('bold', 8); encre(GRIS); doc.text(T('COMMENT LIRE TES SÉANCES'), M + 12, y + 15);
      let yl = y + 30;
      lg.forEach(x => { puce(M + 12, yl, x.t, x.c, [255, 255, 255], 7.4); police('normal', 8.3); encre([50, 52, 58]); doc.text(x.l, M + 90, yl); yl += Math.max(14, x.l.length * 10) + 4; });
      y += hL + 10;
    }
    police('normal', 7.8); encre(GRIS);
    doc.text(T('Les dates sont indicatives : tu peux décaler une séance, en gardant au moins 24-48 h entre deux séances intenses.'), M, y + 2);
    y += 14;

    seances.forEach((s, idx) => {
      const d = String(s.datePrevu).slice(0, 10);
      // Une séance = une nouvelle page (sauf la première si la place le permet)
      if (idx > 0 || y > H - 260) { doc.addPage(); y = 40; }
      const dt = new Date(d + 'T00:00:00');
      let xp = M;
      xp += puce(xp, y + 4, fmtJour(dt).toUpperCase(), ORANGE, [255, 255, 255], 8.2) + 6;
      puce(xp, y + 4, s._type === 'muscu' ? 'MUSCULATION' : 'ENDURANCE', CLAIR, GRIS, 7.4);
      if (s.dateFaite) puce(W - M - 46, y + 4, 'FAITE', [231, 246, 232], [46, 125, 50], 7.4);
      y += 26;
      police('bold', 15); encre(NOIR);
      const titre = doc.splitTextToSize(T(s.nom || 'Séance'), CW); doc.text(titre, M, y); y += titre.length * 17;
      xp = M;
      [(s.rpeCible || s.rpe) && 'RPE cible ' + (s.rpeCible || s.rpe) + '/10', s.duree && s.duree + ' min', s.methode].filter(Boolean).forEach(t => {
        const w = puce(xp, y, t, CLAIR, [60, 62, 70], 7.6); xp += w + 6;
      });
      y += 12;
      if (s.objectif) { police('italic', 8.8); encre(GRIS); const l = doc.splitTextToSize(T(s.objectif), CW); doc.text(l, M, y + 4); y += l.length * 11 + 4; }
      // Le mot du coach, en haut
      if (s.notes) {
        police('normal', 8.6); const l = doc.splitTextToSize(T(s.notes), CW - 24);
        const h = 22 + l.length * 10.5;
        remplir([255, 246, 232]); doc.roundedRect(M, y + 2, CW, h, 6, 6, 'F'); remplir(ORANGE); doc.rect(M, y + 2, 3, h, 'F');
        police('bold', 7.6); encre([190, 100, 0]); doc.text(T('LE MOT DU COACH'), M + 12, y + 15);
        police('normal', 8.6); encre([60, 50, 40]); doc.text(l, M + 12, y + 27);
        y += h + 12;
      } else y += 6;

      // Encadré « Après la séance » (date, RPE, remarques) — juste sous les exercices, avant les fiches
      const apresSeance = () => {
        if (s.dateFaite) return;
        if (y > H - 70) { doc.addPage(); y = 40; }
        trait(TRAIT); doc.setLineWidth(0.8); doc.setLineDashPattern([3, 2], 0); doc.roundedRect(M, y, CW, 30, 6, 6); doc.setLineDashPattern([], 0);
        police('bold', 7.6); encre(GRIS); doc.text(T('APRÈS LA SÉANCE'), M + 12, y + 12);
        police('normal', 8.6); encre([60, 62, 70]);
        doc.text(T('Faite le ____ / ____      RPE ressenti (1-10) : ____      Remarques : ______________________________'), M + 12, y + 24);
        y += 40;
      };
      if (s._type === 'muscu') {
        const exos = (Array.isArray(s.exercices) ? s.exercices : Object.values(s.exercices || {})).filter(Boolean);
        // ── Structure de la séance : blocs (superset / dropset / EMOM / exercice seul), codes A1, A2… ──
        const blocs = [];
        exos.forEach((ex, i) => {
          const cle = ex.groupeType && ex.groupeId ? ex.groupeType + ':' + ex.groupeId : null;
          const dernier = blocs[blocs.length - 1];
          if (cle && dernier && dernier.cle === cle) dernier.items.push({ ex, i });
          else if (!cle && !ex.emom && dernier && dernier.type === 'simple') dernier.items.push({ ex, i, section: ex.blocNom || '' });
          else blocs.push({ cle, type: cle ? ex.groupeType : (ex.emom ? 'emom' : 'simple'), id: ex.groupeId, items: [{ ex, i }] });
        });
        const codes = {}; let numSeul = 0;
        blocs.forEach(b => b.items.forEach((it, k) => {
          codes[it.i] = b.cle ? String(b.id || '?') + (k + 1) : (b.type === 'emom' ? 'E' : String(++numSeul));
        }));
        const COUL = { superset: ORANGE, dropset: [220, 60, 70], emom: BLEU, simple: ORANGE };
        const teinte = (c, a) => c.map(v => Math.round(255 - (255 - v) * a)); // couleur éclaircie (a = intensité)
        const nbTours = ex => { const dd = (ex.chargeDetails || []).filter(Boolean).length; const n = dd || parseInt(ex.series) || 1; return ex.emom ? (parseInt(ex.emomDuree) || 10) : n; };
        const chargeTxt = ex => {
          const hint = typeof chargeHintRM === 'function' ? chargeHintRM(ex, player) : null;
          return hint && hint.ok ? hint.kg + ' kg' : (ex.charge || '');
        };
        const repsTxt = r => String(r == null ? '' : r).trim().replace(/\s*\/\s*$/, ' / côté').replace(/^(\d+)$/, '$1 reps');
        const XN = M + 50, WN = 222, XP = M + 286, XC = M + 362, CASES_LIGNE = 6;
        blocs.forEach(b => {
          const c = COUL[b.type] || COUL.simple;
          const premier = b.items[0].ex, dernierEx = b.items[b.items.length - 1].ex;
          const tours = Math.max(...b.items.map(it => nbTours(it.ex)));
          const groupe = !!b.cle;
          const nomBloc = String(premier.blocNom || '').replace(/^(superset|dropset)\s*[a-z0-9]*\s*[—-]\s*/i, '').replace(/^finisher\s*/i, '').replace(/^./, m => m.toUpperCase());
          // Mesure des lignes
          b.items[0].sectionVue = premier.blocNom || '';
          const lignes = b.items.map(it => { const { ex, i } = it;
            police('bold', 10); const nom = doc.splitTextToSize(T(ex.nom || ''), WN);
            police('normal', 7.8); const cons = ex.notes ? doc.splitTextToSize(T(ex.notes), WN) : [];
            police('bold', 8.2); const emomReps = ex.emom && ex.reps ? doc.splitTextToSize(T(ex.reps), WN) : [];
            const det = (ex.chargeDetails || []).filter(Boolean);
            // Hauteur de la prescription (« 10 × 10 secondes » peut tenir sur 2 lignes) + ligne « repos »
            const prescTxt = ex.emom ? (ex.emomDuree || 10) + ' min' : (det.length ? det.length + ' séries' : (groupe ? repsTxt(ex.reps) : [ex.series, ex.reps].filter(Boolean).join(' × ').replace(/\/$/, ' / côté')));
            police('bold', 12.5); if (doc.getTextWidth(T(prescTxt)) > XC - XP - 8) police('bold', 10.5);
            const hPresc = 20 + doc.splitTextToSize(T(prescTxt), XC - XP - 6).length * 13 + (!groupe && ex.repos && !ex.emom ? 6 : 0);
            const nCases = ex.emom ? 0 : Math.min(12, groupe ? tours : nbTours(ex));
            const lignesCases = Math.ceil(nCases / CASES_LIGNE);
            const section = b.type === 'simple' && it.section && it.section !== (b.items[b.items.indexOf(it) - 1] || {}).sectionVue ? it.section : '';
            it.sectionVue = it.section || (b.items[b.items.indexOf(it) - 1] || {}).sectionVue || '';
            const hSection = section ? 22 : 0;
            const h = hSection + Math.max(40, hPresc, 14 + nom.length * 12 + emomReps.length * 10 + cons.length * 9.4 + det.length * 10 + 8 + (groupe && nbTours(ex) < tours ? 10 : 0), 16 + lignesCases * 12 + 6);
            return { ex, i, nom, cons, emomReps, det, h, hSection, section, nCases };
          });
          const simple = b.type === 'simple';
          const hHead = simple ? 28 : 34, hFoot = (groupe || b.type === 'emom') ? 24 : 0;
          const total = hHead + lignes.reduce((a, l) => a + l.h, 0) + hFoot;
          if (y + total > H - 36) { doc.addPage(); y = 40; }
          // Carte
          remplir([255, 255, 255]); trait(TRAIT); doc.setLineWidth(0.8); doc.roundedRect(M, y, CW, total, 7, 7, 'FD');
          // En-tête coloré
          remplir(simple ? teinte(ORANGE, 0.12) : c); doc.roundedRect(M, y, CW, hHead, 7, 7, 'F'); doc.rect(M, y + hHead - 8, CW, 8, 'F');
          if (simple) { remplir(ORANGE); doc.rect(M, y + 7, 3, hHead - 7, 'F'); }
          let titre, sous = '';
          const brut = String(premier.blocNom || '');
          if (b.type === 'superset') { titre = (/gainage/i.test(brut) ? 'GAINAGE · ' : '') + (b.items.length >= 3 ? 'CIRCUIT ' : 'SUPERSET ') + (b.id || ''); sous = nomBloc.replace(/^gainage\s*[—-]\s*/i, ''); }
          else if (b.type === 'dropset') { titre = 'DROPSET ' + (b.id || ''); sous = nomBloc; }
          else if (b.type === 'emom') { titre = (/finisher/i.test(brut) ? 'FINISHER  ·  ' : '') + 'EMOM ' + (premier.emomDuree || 10) + ' MIN'; sous = /finisher/i.test(brut) ? brut.replace(/^finisher\s*[—-]?\s*/i, '').replace(/^./, m => m.toUpperCase()) + ' · au top de chaque minute' : (nomBloc || 'Au top de chaque minute'); }
          else { titre = (nomBloc || 'EXERCICES').toUpperCase(); }
          if (groupe) { // pastille avec la lettre du bloc
            remplir([255, 255, 255]); doc.circle(M + 19, y + 17, 10, 'F');
            police('bold', 11); encre(c); doc.text(T(String(b.id || '')), M + 19, y + 21, { align: 'center' });
          }
          const xt = groupe ? M + 36 : M + 14;
          police('bold', simple ? 10 : 11); encre(simple ? [200, 100, 0] : [255, 255, 255]); doc.text(T(titre), xt, sous ? y + 15 : y + (simple ? 18 : 21));
          if (sous) { police('normal', 8); doc.text(T(sous).slice(0, 80), xt, y + 27); }
          if (groupe) { // « 3 TOURS » à droite
            const txt = tours + ' TOURS'; police('bold', 9); const w = doc.getTextWidth(txt) + 16;
            remplir([255, 255, 255]); doc.roundedRect(W - M - w - 10, y + 9, w, 16, 8, 8, 'F');
            encre(c); doc.text(txt, W - M - w - 2, y + 20.5);
          }
          let yr = y + hHead;
          lignes.forEach((l, k) => {
            const ex = l.ex;
            if (l.section) {
              trait(TRAIT); doc.setLineWidth(0.5); doc.line(M + 10, yr, W - M - 10, yr);
              police('bold', 8); encre([200, 100, 0]); const st = T(String(l.section).toUpperCase()); doc.text(st, M + 12, yr + 15); const wSt = doc.getTextWidth(st);
              police('normal', 7); encre(GRIS); doc.text(T('exercices l\'un après l\'autre'), M + 20 + wSt, yr + 15);
              yr += l.hSection;
            } else if (k > 0) { trait(TRAIT); doc.setLineWidth(0.5); doc.line(XN, yr, W - M - 12, yr); }
            // Code (A1, A2…)
            remplir(groupe || b.type === 'emom' ? c : teinte(ORANGE, 0.16)); doc.roundedRect(M + 10, yr + 10, 28, 16, 4, 4, 'F');
            police('bold', 8.6); encre(groupe || b.type === 'emom' ? [255, 255, 255] : [200, 100, 0]); doc.text(T(codes[l.i]), M + 24, yr + 21, { align: 'center' });
            // Liaison « sans repos » vers l'exercice suivant du superset
            if (groupe && k < lignes.length - 1) {
              trait(c); doc.setLineWidth(1.4); doc.line(M + 24, yr + 26, M + 24, yr + l.h + 5);
              remplir(c); doc.triangle(M + 20.5, yr + l.h + 4, M + 27.5, yr + l.h + 4, M + 24, yr + l.h + 9, 'F');
              police('bold', 5.8); encre(c); doc.text(T('SANS'), M + 28, yr + l.h - 6); doc.text(T('REPOS'), M + 28, yr + l.h);
            }
            // Nom, reps EMOM, consigne, détail par série
            let yy = yr + 18;
            police('bold', 10); encre(NOIR); doc.text(l.nom, XN, yy); yy += l.nom.length * 12 - 1;
            if (l.emomReps.length) { police('bold', 8.2); encre(c); doc.text(l.emomReps, XN, yy + 1); yy += l.emomReps.length * 10; }
            if (l.cons.length) { police('normal', 7.8); encre(GRIS); doc.text(l.cons, XN, yy + 1); yy += l.cons.length * 9.4; }
            if (groupe && nbTours(ex) < tours) { police('bold', 7.6); encre([220, 60, 70]); doc.text(T('Seulement ' + nbTours(ex) + ' série(s) sur les ' + tours + ' tours'), XN, yy + 3); yy += 10; }
            l.det.forEach((dd, kk) => {
              const kg = typeof liveChargeDetailText === 'function' ? liveChargeDetailText(ex, dd, player) : (dd.charge || '');
              police('normal', 7.8); encre([60, 62, 70]);
              doc.text(T('Série ' + (kk + 1) + ' : ' + (dd.reps == null ? '' : dd.reps) + '  ·  ' + kg + (dd.pct && !/%/.test(kg) ? ' (' + dd.pct + '%)' : '') + (dd.note ? '  ·  ' + dd.note : '')), XN, yy + 3);
              yy += 10;
            });
            // Prescription
            encre(NOIR);
            const presc = ex.emom ? (ex.emomDuree || 10) + ' min' : (l.det.length ? l.det.length + ' séries' : (groupe ? repsTxt(ex.reps) : [ex.series, ex.reps].filter(Boolean).join(' × ').replace(/\/$/, ' / côté')));
            police('bold', doc.getTextWidth ? 12.5 : 12.5); if (doc.getTextWidth(T(presc)) > XC - XP - 8) police('bold', 10.5);
            const pl = doc.splitTextToSize(T(presc), XC - XP - 6); doc.text(pl, XP, yr + 20);
            if (!groupe && ex.repos && !ex.emom) { police('normal', 7.6); encre(GRIS); doc.text(T('repos ' + ex.repos), XP, yr + 20 + pl.length * 13); }
            // Charge
            const ch = l.det.length ? '' : chargeTxt(ex);
            if (ch) {
              police('bold', 8.2); const lc = doc.splitTextToSize(T(ch), 64);
              const wc = Math.min(78, Math.max(...lc.map(t => doc.getTextWidth(t))) + 14), hc = 8 + lc.length * 10;
              remplir(CLAIR); doc.roundedRect(XC, yr + 10, wc, hc, 5, 5, 'F'); encre([40, 42, 50]); doc.text(lc, XC + 7, yr + 19);
            }
            // Cases à cocher (une par série / tour) ; pour l'EMOM, en pied de carte
            if (!ex.emom) {
              const n = l.nCases, parLigne = Math.min(CASES_LIGNE, n);
              const x0 = W - M - 12 - parLigne * 12;
              trait([150, 152, 160]); doc.setLineWidth(0.8);
              for (let q = 0; q < n; q++) doc.roundedRect(x0 + (q % CASES_LIGNE) * 12, yr + 12 + Math.floor(q / CASES_LIGNE) * 12, 9, 9, 1.5, 1.5);
              if (k === 0) { police('normal', 6.2); encre(GRIS); doc.text(T(groupe ? 'TOURS' : 'SÉRIES'), W - M - 12, yr + 9, { align: 'right' }); }
            }
            yr += l.h - l.hSection;
          });
          // Pied de carte
          if (hFoot) {
            remplir(teinte(c, 0.1)); doc.roundedRect(M + 1, yr, CW - 2, hFoot - 1, 6, 6, 'F'); doc.rect(M + 1, yr, CW - 2, 8, 'F');
            police('bold', 8.4); encre(c);
            if (b.type === 'emom') {
              doc.text(T('Minutes'), M + 14, yr + 15);
              const n = Math.min(16, tours); trait(c); doc.setLineWidth(0.8);
              for (let q = 0; q < n; q++) doc.roundedRect(M + 62 + q * 12, yr + 7, 9, 9, 1.5, 1.5);
            } else {
              const rep = dernierEx.repos ? 'repos ' + dernierEx.repos + ' après le tour' : 'pas de repos';
              doc.text(T('Enchaîner ' + b.items.map(it => codes[it.i]).join(' > ') + ' sans pause   ·   ' + rep + '   ·   ' + tours + ' tours'), M + 14, yr + 15);
            }
          }
          y = yr + hFoot + 12;
        });
        apresSeance();
        if (exos.length) {
          y += 4;
          if (y > H - 170) { doc.addPage(); y = 40; } // le titre des fiches ne reste pas seul en bas de page
          doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(120, 120, 126);
          if (exos.some(ex => { const md = medias.get(ex) || {}; return md.image || md.video || md.lien || ((md.biblio || {}).notes && !/^ajouté depuis/i.test(String(md.biblio.notes))); })) {
            doc.text(T('FICHES EXERCICES — image ou vidéo de référence et technique'), M, y); y += 10;
          }
          // ── Fiches exercices : image / vidéo de référence, consignes, technique, muscles ──
          exos.forEach((ex, i) => {
            const md = medias.get(ex) || {};
            const im = md.image ? images[md.image] : null;
            const b = md.biblio || {};
            const techniqueUtile = b.notes && !/^ajouté depuis/i.test(String(b.notes));
            if (!im && !md.video && !md.lien && !techniqueUtile) return; // rien de plus que le tableau
            const lignes = [];
            const blocEx = blocs.find(bb => bb.items.some(it => it.i === i));
            if (blocEx && blocEx.type === 'superset') lignes.push(['Dans la séance', 'Superset ' + blocEx.id + ' : ' + blocEx.items.map(it => codes[it.i]).join(' > ') + ' enchaînés, ' + Math.max(...blocEx.items.map(it => nbTours(it.ex))) + ' tours']);
            const presc = ex.emom ? (ex.emomDuree || 10) + ' min EMOM · ' + (ex.reps || '') + ' reps/min'
              : [ex.series && ex.reps ? ex.series + ' × ' + ex.reps : (ex.series ? ex.series + ' séries' : ex.reps), ex.charge, ex.repos && 'repos ' + ex.repos, ex.rir && 'RIR ' + ex.rir].filter(Boolean).join('  ·  ');
            if (presc) lignes.push(['Programme', presc]);
            if (ex.notes) lignes.push(['Consigne du coach', ex.notes]);
            if (techniqueUtile) lignes.push(['Technique', b.notes + (b.variante ? ' (' + b.variante + ')' : '')]);
            if (b.groupe || b.musclesSec) lignes.push(['Muscles', [b.groupe, b.musclesSec].filter(Boolean).join(' · ')]);
            if (b.materiel) lignes.push(['Matériel', b.materiel]);
            const imgW = im ? 110 : 0, imgH = im ? Math.min(110 * im.h / im.w, 120) : 0;
            const xTxt = M + (im ? imgW + 10 : 0), wTxt = W - M - xTxt;
            doc.setFontSize(8.3);
            const blocsTxt = lignes.map(([k, v]) => ({ k, l: doc.splitTextToSize(T(v), wTxt - 82) }));
            const hTxt = 14 + blocsTxt.reduce((a, bl) => a + bl.l.length * 9.6 + 2, 0) + (md.video || md.lien ? 22 : 0);
            const hBloc = Math.max(imgH, hTxt) + 8;
            if (y + hBloc > H - 34) { doc.addPage(); y = 40; }
            doc.setDrawColor(230, 230, 233); doc.setLineWidth(0.6); doc.roundedRect(M - 4, y - 4, W - 2 * M + 8, hBloc, 4, 4);
            if (im) { try { doc.addImage(im.data, 'JPEG', M, y, imgW, imgH); } catch (e) {} }
            let yy = y + 9;
            doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(20, 20, 24);
            doc.text(T(codes[i] + ' · ' + (ex.nom || '')), xTxt, yy); yy += 13;
            blocsTxt.forEach(bl => {
              doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(120, 120, 126); doc.text(T(bl.k), xTxt, yy);
              doc.setFont('helvetica', 'normal'); doc.setFontSize(8.3); doc.setTextColor(35, 35, 40); doc.text(bl.l, xTxt + 82, yy);
              yy += bl.l.length * 9.6 + 2;
            });
            if (md.video || md.lien) {
              const u = md.video || md.lien;
              doc.setFont('helvetica', 'bold'); doc.setFontSize(8.6); doc.setTextColor(25, 118, 210);
              const lib = (md.video ? '> Voir la vidéo : ' : '> Lien : ') + u;
              doc.textWithLink(T(lib.length > 95 ? lib.slice(0, 92) + '...' : lib), xTxt, yy + 4, { url: u });
            }
            y += hBloc + 6;
          });
          y += 4;
        }
        if (!exos.length) {
          doc.setFontSize(9); doc.setTextColor(120, 120, 120); doc.text(T('(aucun exercice renseigné)'), M, y); y += 12;
        }
      } else {
        const lignes = [
          ['Type', s.type ? String(s.type).replace(/_/g, ' ') : ''], ['Durée', s.duree ? s.duree + ' min' : ''], ['Intensité', s.intensite],
          ['Distance', s.distance], ['FC cible', s.fcCible], ['Format', s.format ? String(s.format).replace(/_/g, '/') : ''],
          ['Séries', s.series && s.format ? s.series : ''], ['Récupération', s.recup], ['Modalité', s.modalite],
        ].filter(l => l[1] != null && String(l[1]).trim() !== '').map(([a, b]) => [T(a), T(b)]);
        if (lignes.length) {
          doc.autoTable({
            startY: y, margin: { left: M, right: M }, body: lignes, theme: 'plain',
            styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 2.5, textColor: [30, 30, 34] },
            columnStyles: { 0: { cellWidth: 90, fontStyle: 'bold', textColor: [90, 90, 96] } },
          });
          y = doc.lastAutoTable.finalY + 12;
        }
      }
      if (s._type !== 'muscu') apresSeance();
      y += idx < seances.length - 1 ? 12 : 0;
    });

    const n = doc.internal.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(140, 140, 140);
      doc.text(T('PerfHand — ' + (player.name || '') + ' — page ' + i + '/' + n), M, H - 14);
      doc.text(T('Pense à valider tes séances dans l\'appli pour que ton coach suive ta charge.'), W - M, H - 14, { align: 'right' });
    }
    const nomFichier = ('seances_' + (player.name || 'joueur') + '_' + localDateStr(debut)).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_');
    doc.save(nomFichier + '.pdf');
    return true;
  } catch (e) {
    console.error('[export semaine]', e);
    alert('Export impossible : ' + ((e && e.message) || e));
    return false;
  }
}

// Bouton + petite fenêtre : choix de la semaine (et du nombre de semaines), aperçu du nombre de séances.
function BoutonExportSemaine({ player, compact, libelle }) {
  const [ouvert, setOuvert] = useState(false);
  const [decalage, setDecalage] = useState(0);
  const [nb, setNb] = useState(1);
  const [etat, setEtat] = useState('');
  if (!player) return null;
  const lundi = new Date(); lundi.setHours(0, 0, 0, 0);
  lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7) + decalage * 7);
  const fin = new Date(lundi); fin.setDate(fin.getDate() + nb * 7 - 1);
  const seances = exportSemaineSeances(player, lundi, nb);
  const court = d => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const btn = a => ({ padding: '6px 11px', borderRadius: 8, cursor: 'pointer', fontSize: 11.5, fontWeight: 700,
    border: '1px solid ' + (a ? 'rgba(255,164,32,.5)' : 'rgba(255,255,255,.12)'), background: a ? 'rgba(255,164,32,.15)' : 'rgba(255,255,255,.04)', color: a ? '#FFA420' : 'rgba(255,255,255,.7)' });
  return _h`<span>
    <button class="btn btn-sm" onClick=${() => setOuvert(true)} title="Télécharger les séances en PDF pour les faire à d'autres dates"
      style=${{ background: 'rgba(56,189,248,.1)', border: '1px solid rgba(56,189,248,.35)', color: '#38BDF8', fontWeight: 700, flexShrink: 0 }}>
      📄 ${libelle || (compact ? 'PDF' : 'Exporter mes séances')}
    </button>
    ${ouvert ? _h`<div class="edit-modal-bg" onClick=${() => setOuvert(false)}>
      <div class="edit-modal" style=${{ maxWidth: 440 }} onClick=${e => e.stopPropagation()}>
        <div style=${{ padding: '14px 18px', borderBottom: '1px solid rgba(255,255,255,.07)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style=${{ fontSize: 15, fontWeight: 800 }}>📄 Exporter les séances</div>
          <button onClick=${() => setOuvert(false)} style=${{ background: 'none', border: 'none', color: 'rgba(255,255,255,.6)', fontSize: 18, cursor: 'pointer' }}>×</button>
        </div>
        <div class="edit-modal-body" style=${{ fontSize: 12.5 }}>
          <div style=${{ color: 'rgba(255,255,255,.55)', marginBottom: 12, lineHeight: 1.5 }}>
            Un PDF avec tout le contenu des séances (exercices, séries, charges, repos, consignes) pour les faire quand ça t'arrange.
          </div>
          <div style=${{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <button style=${btn(false)} onClick=${() => setDecalage(x => x - 1)}>←</button>
            <div style=${{ flex: 1, textAlign: 'center', fontWeight: 700 }}>
              ${decalage === 0 ? 'Cette semaine' : decalage === 1 ? 'Semaine prochaine' : decalage === -1 ? 'Semaine dernière' : 'Semaine'}
              <div style=${{ fontSize: 11, color: 'rgba(255,255,255,.45)', fontWeight: 400 }}>du ${court(lundi)} au ${court(fin)}</div>
            </div>
            <button style=${btn(false)} onClick=${() => setDecalage(x => x + 1)}>→</button>
          </div>
          <div style=${{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
            ${[1, 2, 4].map(n => _h`<button key=${n} style=${btn(nb === n)} onClick=${() => setNb(n)}>${n} semaine${n > 1 ? 's' : ''}</button>`)}
          </div>
          <div style=${{ marginBottom: 14, color: seances.length ? 'rgba(255,255,255,.75)' : '#FF4455' }}>
            ${seances.length ? seances.length + ' séance' + (seances.length > 1 ? 's' : '') + ' : ' + seances.map(s => s.nom || (s._type === 'muscu' ? 'Muscu' : 'Endurance')).join(', ') : 'Aucune séance programmée sur cette période.'}
          </div>
          <button class="btn btn-primary" style=${{ width: '100%', padding: 11, fontWeight: 800 }} disabled=${!seances.length || !!etat}
            onClick=${async () => { setEtat('Préparation…'); const ok = await exporterSemainePDF(player, lundi, nb, setEtat); setEtat(''); if (ok) setOuvert(false); }}>${etat ? '⏳ ' + etat : '⬇️ Télécharger le PDF'}</button>
          <div style=${{ fontSize: 10.5, color: 'rgba(255,255,255,.35)', marginTop: 8, lineHeight: 1.5 }}>Le PDF contient une fiche par exercice avec l'image ou la vidéo de référence (lien cliquable), les consignes et la technique.</div>
        </div>
      </div>
    </div>` : null}
  </span>`;
}
