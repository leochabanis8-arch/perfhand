function localDateStr(d) {
  const dt = d || new Date();
  return dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0');
}

// ── CODES D'ACCÈS JOUEUR ─────────────────────────────────────────────────────
// Avant : Math.random() (prévisible) + .set() direct — si le même code sortait deux fois, le
// nouveau joueur ÉCRASAIT silencieusement le code d'un autre joueur, qui ne pouvait plus se
// connecter. Ici : tirage cryptographique + vérification que le code est libre avant écriture.
// Format inchangé (6 chiffres) pour ne rien changer côté joueurs.
function tirerCode6() {
  try {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    return String(100000 + (buf[0] % 900000));
  } catch(e) {
    return String(Math.floor(100000 + Math.random() * 900000));
  }
}
// autresChemins : emplacements supplémentaires où le code doit aussi être libre (ex: index global).
async function genererCodeAcces(basePath, data, autresChemins) {
  const db = window.__perfhand_db;
  if (!db) throw new Error('Base de données non disponible');
  for (let i = 0; i < 8; i++) {
    const code = tirerCode6();
    let libre = true;
    for (const chemin of [basePath, ...(autresChemins || [])]) {
      try { if ((await db.ref(chemin + code).once('value')).exists()) { libre = false; break; } }
      catch(e) {} // lecture refusée par les règles : on garde l'ancien comportement
    }
    if (!libre) continue;
    await db.ref(basePath + code).set(data);
    return code;
  }
  throw new Error('Impossible de générer un code libre, réessaie.');
}

// Fusion d'une fiche perso reçue de Firebase avec la copie locale (extrait tel quel de l'écouteur
// playersPerso, pour être réutilisé par l'écouteur de la fiche individuelle d'un joueur).
function fusionnerPersoDistant(local, remote) {
  // Normalize muscuSeances: Firebase stores arrays as objects {0:{...},1:{...}} quand il y a
  // des trous (ex: un élément supprimé au milieu) — même souci pour tous les champs de type
  // liste, pas seulement muscu/endurance. On les normalise tous ici, sinon un champ comme
  // testsEndurance peut arriver en objet et faire échouer silencieusement tout code qui
  // s'attend à un tableau (.filter/.find/.map), ce qui faisait disparaître les tests VMA.
  function toArr(v) {
    if (!v) return null;
    return Array.isArray(v) ? v : Object.values(v).filter(Boolean);
  }
  let muscuSeances = toArr(remote.muscuSeances);
  let enduranceSeances = toArr(remote.enduranceSeances);
  const testsEndurance = toArr(remote.testsEndurance) || [];
  const tests = toArr(remote.tests) || [];
  const customRM = toArr(remote.customRM) || [];
  const wellnessCheckins = (remote.wellnessCheckins && typeof remote.wellnessCheckins === 'object' && !Array.isArray(remote.wellnessCheckins))
    ? remote.wellnessCheckins : (toArr(remote.wellnessCheckins) || {});
  // Remote wins, but keep local seances if remote has none (prevents data loss on first load)
  return {
    ...local,
    ...remote,
    muscuSeances: (muscuSeances && muscuSeances.length > 0) ? muscuSeances : (local.muscuSeances || []),
    enduranceSeances: (enduranceSeances && enduranceSeances.length > 0) ? enduranceSeances : (local.enduranceSeances || []),
    testsEndurance: testsEndurance.length > 0 ? testsEndurance : (local.testsEndurance || []),
    tests: tests.length > 0 ? tests : (local.tests || []),
    customRM: customRM.length > 0 ? customRM : (local.customRM || []),
    wellnessCheckins: (wellnessCheckins && Object.keys(wellnessCheckins).length > 0) ? wellnessCheckins : (local.wellnessCheckins || {}),
  };
}

// ── INDEX D'ACCÈS (lus par les règles de sécurité Firebase) ──────────────────
// Les règles ne savent pas chercher dans une liste : pour savoir « cet email est-il un coach/staff ? »
// ou « quelle fiche appartient à cet email ? », elles lisent ces index, clés = email avec '.' → ','.
//   acces/equipe/{email}         = true                    (coachs + staff : accès complet)
//   acces/joueurs/{email}        = { type:'club'|'perso', id }   (club prioritaire si les deux)
//   acces/joueursPerso/{email}   = id de la fiche individuelle   (un même email peut avoir les deux)
//   acces/joueursTenant/{email}  = { tenantId, playerId }
// Reconstruits par l'admin à chaque connexion, complétés par l'équipe au fil des ajouts.
const ADMIN_EMAIL = 'leo.chabanis@gmail.com';
function cleEmail(e) {
  const k = String(e || '').replace(/\s/g, '').toLowerCase().replace(/\./g, ',');
  return (k && !/[$#\[\]\/]/.test(k)) ? k : null;
}
function emailAutoJoueur(p) { // même règle que resolveRole (prénom@player.fr)
  return String(p && p.name || '').split(' ')[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + '@player.fr';
}
function enTableau(v) { return !v ? [] : (Array.isArray(v) ? v : Object.values(v)).filter(Boolean); }
function calculerIndexAcces({ clubs, staffAccounts, playerProfiles, playersPerso, tenants }) {
  const equipe = {}, joueurs = {}, joueursPerso = {}, joueursTenant = {};
  enTableau(clubs).forEach(c => { const k = cleEmail(c && c.coach && c.coach.email); if (k) equipe[k] = true; });
  enTableau(staffAccounts).forEach(st => { const k = cleEmail(st.email); if (k) equipe[k] = true; });
  enTableau(playersPerso).forEach(p => { const k = cleEmail(p.email); if (k && p.id) { joueurs[k] = { type: 'perso', id: p.id }; joueursPerso[k] = p.id; } });
  enTableau(playerProfiles).forEach(p => { // club après perso : même priorité que resolveRole
    if (!p.id) return;
    const k = cleEmail(p.email) || cleEmail(emailAutoJoueur(p));
    if (k) joueurs[k] = { type: 'club', id: p.id };
  });
  Object.entries(tenants || {}).forEach(([tid, t]) => {
    enTableau(t && t.playersPerso).forEach(p => { const k = cleEmail(p.email); if (k && p.id) joueursTenant[k] = { tenantId: tid, playerId: p.id }; });
  });
  return { equipe, joueurs, joueursPerso, joueursTenant };
}
// Admin : reconstruction complète depuis Firebase (retire aussi les accès supprimés).
async function reconstruireIndexAcces() {
  const fdb = window.__perfhand_db;
  if (!fdb) return;
  try {
    const lire = chemin => fdb.ref(chemin).once('value').then(s => s.val());
    const [clubs, staffAccounts, playerProfiles, playersPerso, tenants] = await Promise.all([
      lire('perfhand/clubs'), lire('perfhand/staffAccounts'), lire('perfhand/playerProfiles'), lire('perfhand/playersPerso'), lire('tenants')]);
    const idx = calculerIndexAcces({ clubs, staffAccounts, playerProfiles, playersPerso, tenants });
    // Garde-fou : si une lecture a échoué silencieusement et ne renvoie rien, on n'efface pas l'index existant.
    if (!Object.keys(idx.equipe).length && !Object.keys(idx.joueurs).length) { console.warn('[index accès] rien à indexer — ignoré'); return; }
    await fdb.ref('acces').set(idx);
    console.log('[index accès] reconstruit :', Object.keys(idx.equipe).length, 'équipe,', Object.keys(idx.joueurs).length, 'joueurs,', Object.keys(idx.joueursTenant).length, 'joueurs tenant');
  } catch (e) { console.warn('[index accès] échec :', e && e.message); }
}
// Coach/staff : ajoute les nouveaux membres et joueurs connus localement (n'enlève jamais rien).
function completerIndexAcces(db) {
  const fdb = window.__perfhand_db;
  if (!fdb || !db) return;
  const idx = calculerIndexAcces({ clubs: db.clubs, staffAccounts: db.staffAccounts, playerProfiles: db.playerProfiles, playersPerso: db.playersPerso });
  const maj = {};
  Object.entries(idx.equipe).forEach(([k, v]) => { maj['equipe/' + k] = v; });
  Object.entries(idx.joueurs).forEach(([k, v]) => { maj['joueurs/' + k] = v; });
  Object.entries(idx.joueursPerso).forEach(([k, v]) => { maj['joueursPerso/' + k] = v; });
  if (Object.keys(maj).length) fdb.ref('acces').update(maj).catch(e => console.warn('[index accès] complément refusé :', e && e.message));
}
// Préparateur (tenant) : indexe l'email de ses joueurs.
function indexerJoueursTenant(tenantId, playersPerso) {
  const fdb = window.__perfhand_db;
  if (!fdb || !tenantId) return;
  enTableau(playersPerso).forEach(p => {
    const k = cleEmail(p.email);
    if (k && p.id) fdb.ref('acces/joueursTenant/' + k).set({ tenantId, playerId: p.id }).catch(() => {});
  });
}

// ── SESSIONS PAR CODE ─────────────────────────────────────────────────────────
// Un joueur connecté par code est un utilisateur Firebase ANONYME. Pour que les règles sachent à
// quelle fiche il a droit, on enregistre codeSessions/{uid} = { code, playerId } — les règles
// n'acceptent cette écriture que si le code existe vraiment et désigne bien ce joueur.
async function sessionFirebaseCourante() {
  const a = window.__perfhand_auth;
  if (!a) return null;
  if (a.currentUser) return a.currentUser;
  try { await a.signInAnonymously(); } catch (e) { return null; }
  return a.currentUser;
}
async function lierCodeClub(code, playerId, clubId) {
  const u = await sessionFirebaseCourante();
  if (!u || !window.__perfhand_db) return false;
  await window.__perfhand_db.ref('perfhand/codeSessions/' + u.uid).set({ code, playerId, clubId: clubId || null, date: new Date().toISOString() });
  return true;
}
async function lierCodeTenant(code, tenantId, playerId) {
  const u = await sessionFirebaseCourante();
  if (!u || !window.__perfhand_db) return false;
  await window.__perfhand_db.ref('tenantCodeSessions/' + u.uid).set({ code, tenantId, playerId, date: new Date().toISOString() });
  return true;
}

// Rôle d'un compte email retrouvé via les index (la liste complète des joueurs n'étant plus
// lisible par tous). Renvoie null si rien trouvé.
async function chercherRoleParIndex(fbUser) {
  const fdb = window.__perfhand_db, email = fbUser && fbUser.email, k = cleEmail(email);
  if (!fdb || !k) return null;
  const lire = chemin => fdb.ref(chemin).once('value').then(s => s.val()).catch(() => null);
  const clubs = enTableau(await lire('perfhand/clubs'));
  const club = clubs.find(c => c && c.coach && (c.coach.email || '').toLowerCase() === email.toLowerCase());
  if (club) return { role: 'coach', name: club.coach.name, email, clubId: club.id, uid: fbUser.uid };
  const j = await lire('acces/joueurs/' + k);
  if (j && j.id) {
    const chemin = (j.type === 'perso' ? 'perfhand/playersPerso/' : 'perfhand/playerProfiles/') + j.id;
    const fiche = await lire(chemin);
    if (fiche) return { role: j.type === 'perso' ? 'perso' : 'player', name: fiche.name, email, playerId: j.id, uid: fbUser.uid };
  }
  return null;
}

// ── INDEX DES CODES TENANT ────────────────────────────────────────────────────
// tenantCodes/{code} = tenantId. Permet de retrouver un code joueur SANS télécharger tous les
// tenants (avant : la page de connexion lisait la base de tous les préparateurs pour trouver un code).
function indexerCodesTenant(tenantId, codes) {
  const fdb = window.__perfhand_db;
  if (!fdb || !tenantId || !codes || typeof codes !== 'object') return;
  Object.keys(codes).forEach(code => {
    const r = fdb.ref('tenantCodes/' + code);
    r.once('value').then(s => { if (!s.exists()) r.set(tenantId).catch(() => {}); }).catch(() => {});
  });
}
async function indexerTousLesCodesTenants() {
  const fdb = window.__perfhand_db;
  if (!fdb) return;
  try {
    const ts = (await fdb.ref('tenants').once('value')).val() || {};
    Object.entries(ts).forEach(([tid, t]) => { if (t && t.codes) indexerCodesTenant(tid, t.codes); });
  } catch(e) { console.warn('[index codes] impossible:', e && e.message); }
}

// ── ENREGISTREMENT DES SÉANCES PAR FUSION ─────────────────────────────────────
// Avant : chaque enregistrement réécrivait TOUTE la liste des séances du joueur (.set) à partir de la
// copie de l'appareil. Une copie en retard (autre appareil, bilan rempli après coup, coach qui modifie
// le programme pendant que le joueur valide) effaçait des validations déjà enregistrées. Ici on ne
// touche que les séances réellement modifiées localement (comparées à la liste d'avant), fusionnées
// par identifiant dans la version du serveur, de façon atomique (transaction).
function idSeance(s) { return s && s.id != null ? String(s.id) : null; }
function fusionnerSeances(serveur, avant, apres) {
  const versAvant = new Map(enTableau(avant).filter(idSeance).map(s => [idSeance(s), JSON.stringify(s)]));
  const idsApres = new Set(enTableau(apres).map(idSeance).filter(Boolean));
  const supprimees = [...versAvant.keys()].filter(id => !idsApres.has(id));
  let liste = enTableau(serveur).filter(s => !supprimees.includes(idSeance(s)));
  enTableau(apres).forEach(s => {
    const id = idSeance(s);
    if (!id || versAvant.get(id) === JSON.stringify(s)) return; // inchangée localement : on garde le serveur
    const propre = JSON.parse(JSON.stringify(s));
    const i = liste.findIndex(x => idSeance(x) === id);
    if (i >= 0) liste[i] = { ...liste[i], ...propre }; else liste.push(propre);
  });
  return liste;
}
function enregistrerSeancesFusion(chemin, avant, apres) {
  const fdb = window.__perfhand_db;
  if (!fdb) return Promise.reject(new Error('Connexion au serveur indisponible'));
  if (enTableau(apres).some(s => !idSeance(s))) {
    // Séances sans identifiant : impossible de fusionner, on garde l'ancien comportement
    return fdb.ref(chemin).set(JSON.parse(JSON.stringify(apres || [])));
  }
  return fdb.ref(chemin).transaction(courant => fusionnerSeances(courant, avant, apres)).then(r => {
    if (r && r.committed === false) throw new Error('Enregistrement non confirmé');
    return r;
  });
}
// ── RÉCUPÉRATION DES VALIDATIONS RESTÉES SUR L'APPAREIL DU JOUEUR ───────────────
// Si l'enregistrement d'une validation a été refusé (droits, réseau, ancienne version de l'appli),
// le téléphone du joueur l'affiche comme faite alors que la base ne l'a jamais reçue. À l'ouverture,
// on renvoie ces validations : uniquement pour une séance qui existe dans la base et n'y est pas
// validée, en complétant les champs vides (date, RPE, fatigue, bilan) sans rien écraser.
const CHAMPS_VALIDATION = ['dateFaite', 'rpeReel', 'fatigue', 'wellness', 'notesJoueur'];
function validationsARecuperer(localListe, serveurListe) {
  const serveur = enTableau(serveurListe);
  const res = [];
  enTableau(localListe).forEach(l => {
    if (!l.dateFaite || !idSeance(l)) return;
    const s = serveur.find(x => idSeance(x) === idSeance(l));
    if (!s || s.dateFaite) return; // supprimée côté serveur, ou déjà validée
    const complement = {};
    CHAMPS_VALIDATION.forEach(k => { if (l[k] != null && s[k] == null) complement[k] = l[k]; });
    res.push({ ...s, ...complement });
  });
  return res;
}
const recuperationsTentees = new Set();
// Renvoie la fiche serveur complétée des validations locales (pour l'affichage) et lance leur envoi.
function recupererValidationsLocales(cheminFicheJoueur, local, remote) {
  if (!local || !remote) return remote;
  let complete = remote;
  ['muscuSeances', 'enduranceSeances'].forEach(champ => {
    const aRecup = validationsARecuperer(local[champ], remote[champ]);
    if (!aRecup.length) return;
    const serveur = enTableau(remote[champ]);
    const apres = serveur.map(s => aRecup.find(r => idSeance(r) === idSeance(s)) || s);
    complete = { ...complete, [champ]: apres };
    const nouvelles = aRecup.filter(s => !recuperationsTentees.has(champ + ':' + idSeance(s)));
    if (!nouvelles.length) return;
    nouvelles.forEach(s => recuperationsTentees.add(champ + ':' + idSeance(s)));
    enregistrerSeancesFusion(cheminFicheJoueur + '/' + champ, serveur, apres)
      .then(() => console.log('[récupération] validations renvoyées vers la base :', nouvelles.length, champ))
      .catch(e => console.warn('[récupération] envoi impossible pour l\'instant :', e && e.message));
  });
  return complete;
}

// Emplacement de la fiche : un profil individuel (même rattaché à un club) est dans playersPerso.
// ── DUPLICATION DE SÉANCES ENTRE JOUEURS (club ET profils individuels) ──
// Avant : seuls les joueurs de club (playerProfiles) étaient mis à jour — dupliquer une séance pour
// un profil individuel (ex. Samir) ne faisait rien (l'écriture partait dans playerProfiles).
function joueursPourDuplication(db, player) {
  const pp = enTableau(db && db.playersPerso).filter(p => !p.archived);
  const cl = enTableau(db && db.playerProfiles).filter(p => !p.archived);
  const estPerso = pp.some(p => p.id === player.id);
  const club = player.clubId || (estPerso ? null : 'usm');
  const autres = [
    ...cl.filter(p => club && (p.clubId || 'usm') === club),
    ...pp.filter(p => estPerso || (club && p.clubId === club)),
  ].filter(p => p && p.id && p.id !== player.id);
  const vus = new Set();
  return autres.filter(p => !vus.has(p.id) && vus.add(p.id))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
}
// Quelle base utiliser : celle de l'appli (clubs + profils individuels) si le joueur y est, sinon celle
// passée à l'écran (espace d'un préparateur / tenant, enregistré par son propre setDb).
function contexteDuplication(dbEcran, dbAppli, player) {
  const contient = d => !!d && [...enTableau(d.playersPerso), ...enTableau(d.playerProfiles)].some(p => p && p.id === player.id);
  if (contient(dbAppli)) return { db: dbAppli, viaSetDb: false };
  return { db: dbEcran || {}, viaSetDb: true };
}
// fn(listeActuelle, joueur) → nouvelle liste. Écrit au bon endroit (club ou profil individuel),
// par fusion (aucune séance d'un autre appareil n'est perdue), et met à jour l'affichage.
async function ecrireSeancesJoueurs(db, setDb, champ, ids, fn, viaSetDb) {
  const res = { ok: 0, erreurs: [] };
  const maj = { playerProfiles: {}, playersPerso: {} };
  for (const id of ids) {
    const perso = enTableau(db && db.playersPerso).find(p => p.id === id);
    const clubP = perso ? null : enTableau(db && db.playerProfiles).find(p => p.id === id);
    const joueur = perso || clubP;
    if (!joueur) { res.erreurs.push(id + ' introuvable'); continue; }
    const coll = perso ? 'playersPerso' : 'playerProfiles';
    const avant = enTableau(joueur[champ]);
    const apres = JSON.parse(JSON.stringify(fn(avant, joueur)));
    try {
      if (!viaSetDb) await enregistrerSeancesFusion('perfhand/' + coll + '/' + id + '/' + champ, avant, apres);
      maj[coll][id] = apres; res.ok++;
    } catch (e) { res.erreurs.push((joueur.name || id) + ' : ' + ((e && e.message) || e)); }
  }
  if (setDb) setDb(d => ({ ...d,
    playerProfiles: (d.playerProfiles || []).map(p => maj.playerProfiles[p.id] ? { ...p, [champ]: maj.playerProfiles[p.id] } : p),
    playersPerso: (d.playersPerso || []).map(p => maj.playersPerso[p.id] ? { ...p, [champ]: maj.playersPerso[p.id] } : p),
  }));
  return res;
}
function messageDuplication(res, quoi) {
  if (!res.erreurs.length) return '✅ ' + quoi + ' — ' + res.ok + ' joueur(s).';
  return (res.ok ? '⚠️ ' + quoi + ' pour ' + res.ok + ' joueur(s), mais ' : '❌ ') + 'échec pour : ' + res.erreurs.join(' ; ');
}

function cheminFiche(db, player) {
  const id = player && player.id;
  if ((db && db.playersPerso || []).some(p => p && p.id === id)) return 'perfhand/playersPerso/';
  if ((db && db.playerProfiles || []).some(p => p && p.id === id)) return 'perfhand/playerProfiles/';
  return player && player.clubId ? 'perfhand/playerProfiles/' : 'perfhand/playersPerso/';
}

// ── COPIE LOCALE DE LA BASE (cache) ───────────────────────────────────────────
// La copie locale n'est qu'un cache. Elle ne doit jamais remplir la mémoire du navigateur : Firebase
// n'aurait plus la place d'ouvrir sa connexion. Au-delà de 3 millions de caractères, ou si la place
// manque, on y renonce pour la session (les données viennent alors directement du serveur).
let cacheLocalDesactive = false;
function sauverCacheLocal(cle, donnees) {
  if (cacheLocalDesactive) return;
  let texte;
  try { texte = JSON.stringify(donnees); } catch (e) { return; }
  const renoncer = raison => {
    cacheLocalDesactive = true;
    try { localStorage.removeItem(cle); } catch (e) {}
    console.warn('[copie locale] désactivée :', raison);
  };
  if (texte.length > 3000000) return renoncer('trop volumineuse');
  try { localStorage.setItem(cle, texte); }
  catch (e) {
    ['perfhand_db_v1', 'perfhand_db_v2', 'perfhand_codes'].forEach(k => { try { localStorage.removeItem(k); } catch (e2) {} });
    try { localStorage.setItem(cle, texte); } catch (e3) { renoncer('mémoire du navigateur pleine'); }
  }
}

// ── MOTS DE PASSE : JAMAIS STOCKÉS ───────────────────────────────────────────
// La connexion passe uniquement par Firebase Auth (qui stocke les mots de passe de façon sûre).
// Une copie en clair dans la base n'était qu'un pense-bête lisible par quiconque accède aux données :
// on retire systématiquement le champ "password" de tout ce qui est gardé en mémoire, en local et
// envoyé à Firebase. Renvoie le MÊME objet si rien n'est à retirer (évite des rendus inutiles).
function sansMdp(p) {
  if (!p || typeof p !== 'object' || !('password' in p)) return p;
  const { password, ...reste } = p;
  return reste;
}
function listeSansMdp(arr) {
  if (!Array.isArray(arr)) return arr;
  let change = false;
  const out = arr.map(p => { const q = sansMdp(p); if (q !== p) change = true; return q; });
  return change ? out : arr;
}
function dbSansMdp(d) {
  if (!d || typeof d !== 'object') return d;
  let out = d;
  ['playersPerso', 'playerProfiles', 'players', 'staffAccounts', 'staff'].forEach(k => {
    const v = listeSansMdp(d[k]);
    if (v !== d[k]) { if (out === d) out = { ...d }; out[k] = v; }
  });
  if (Array.isArray(d.clubs) && d.clubs.some(c => c && c.coach && 'password' in c.coach)) {
    if (out === d) out = { ...d };
    out.clubs = d.clubs.map(c => (c && c.coach && 'password' in c.coach) ? { ...c, coach: sansMdp(c.coach) } : c);
  }
  return out;
}

// Crée le compte de connexion Firebase Auth sur une instance SECONDAIRE (sinon l'admin serait
// déconnecté et remplacé par le nouveau compte). Ne lève jamais d'erreur : renvoie un statut.
async function creerCompteConnexion(email, password) {
  if (typeof firebase === 'undefined' || !firebase.apps.length) return { ok:false, msg:'Firebase indisponible' };
  const nom = 'CreationCompte' + Date.now();
  let app2 = null;
  try {
    app2 = firebase.initializeApp(firebase.app().options, nom);
    await app2.auth().createUserWithEmailAndPassword(email, password);
    try { await app2.auth().signOut(); } catch(e) {}
    return { ok:true };
  } catch(e) {
    if (e && e.code === 'auth/email-already-in-use') return { ok:true, existait:true };
    if (e && e.code === 'auth/weak-password') return { ok:false, msg:'mot de passe trop court (6 caractères minimum)' };
    return { ok:false, msg:(e && e.message) || 'erreur inconnue' };
  } finally {
    if (app2) { try { await app2.delete(); } catch(e) {} }
  }
}

// Remplace l'affichage du mot de passe : le joueur reçoit un lien pour choisir le sien.
// IMPORTANT : Firebase n'envoie RIEN (et ne signale aucune erreur, protection anti-énumération)
// si l'email n'a pas de compte de connexion — cas des joueurs créés à l'époque où le mot de passe
// était stocké dans la base. On crée donc d'abord le compte s'il manque (mot de passe aléatoire
// jamais affiché ni stocké), puis on envoie le lien.
function motDePasseAleatoire() {
  const t = new Uint8Array(18);
  try { crypto.getRandomValues(t); } catch (e) { for (let i = 0; i < t.length; i++) t[i] = Math.floor(Math.random() * 256); }
  return Array.from(t, b => b.toString(36).padStart(2, '0')).join('') + 'Aa1!';
}
async function envoyerLienMotDePasse(email) {
  const auth = window.__perfhand_auth;
  try { auth.languageCode = 'fr'; } catch (e) {}
  const url = (location.origin && /^https?:/.test(location.origin)) ? location.origin + location.pathname : null;
  if (url) {
    try { await auth.sendPasswordResetEmail(email, { url }); return; }
    catch (e) { if (!e || !/continue-uri|invalid-continue|unauthorized/.test(e.code || '')) throw e; }
  }
  await auth.sendPasswordResetEmail(email);
}
async function envoyerReinitialisation(email) {
  email = String(email || '').trim().toLowerCase();
  if (!email) { alert('Aucun email renseigné pour ce profil.'); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { alert('Email invalide : « ' + email + ' ». Corrige-le dans le profil du joueur.'); return; }
  if (!window.__perfhand_auth) { alert('Service de connexion indisponible.'); return; }
  if (!confirm('Envoyer à ' + email + ' un email pour (re)définir son mot de passe ?')) return;
  const compte = await creerCompteConnexion(email, motDePasseAleatoire());
  if (!compte.ok) { alert('Impossible de vérifier le compte de connexion de ' + email + ' : ' + compte.msg); return; }
  const cree = !compte.existait;
  try {
    await envoyerLienMotDePasse(email);
    let expediteur = 'noreply@…firebaseapp.com';
    try { expediteur = 'noreply@' + firebase.app().options.authDomain; } catch (e) {}
    alert('✅ Email envoyé à ' + email + '.\n\n'
      + (cree ? 'Ce joueur n\'avait pas encore de compte de connexion : il vient d\'être créé.\n\n' : '')
      + 'À dire au joueur :\n'
      + '• regarder dans les SPAMS / courrier indésirable (très fréquent) ;\n'
      + '• l\'expéditeur est ' + expediteur + ' ;\n'
      + '• cliquer sur le lien, choisir un mot de passe, puis se connecter avec son email et ce mot de passe ;\n'
      + '• le lien n\'est valable qu\'une heure (sinon, renvoie-le).');
  } catch (e) {
    alert(e && e.code === 'auth/too-many-requests'
      ? 'Trop de demandes pour ' + email + '. Réessaie dans quelques minutes.'
      : 'Envoi impossible : ' + ((e && e.message) || e));
  }
}

// Nettoyage unique (lancé à la connexion de l'admin) : efface de Firebase les mots de passe
// stockés auparavant. Écriture ciblée champ par champ (null = suppression), rien d'autre n'est touché.
async function purgerMotsDePasseStockes() {
  const fdb = window.__perfhand_db;
  if (!fdb) return;
  try { if (localStorage.getItem('perfhand_purge_mdp_v1') === 'ok') return; } catch(e) {}
  try { localStorage.removeItem('perfhand_codes'); } catch(e) {} // anciens codes locaux (contenaient les mots de passe)
  const updates = {};
  const scan = async (chemin) => {
    try {
      const snap = await fdb.ref(chemin).once('value');
      const v = snap.val();
      if (v && typeof v === 'object') Object.entries(v).forEach(([k, p]) => {
        if (p && typeof p === 'object' && 'password' in p) updates[chemin + '/' + k + '/password'] = null;
      });
    } catch(e) { console.warn('[purge mdp] lecture impossible:', chemin, e && e.message); }
  };
  await scan('perfhand/playersPerso');
  await scan('perfhand/playerProfiles');
  await scan('perfhand/staffAccounts');
  try {
    const cs = (await fdb.ref('perfhand/clubs').once('value')).val();
    if (cs && typeof cs === 'object') Object.entries(cs).forEach(([k, c]) => {
      if (c && c.coach && 'password' in c.coach) updates['perfhand/clubs/' + k + '/coach/password'] = null;
    });
  } catch(e) {}
  try {
    const ts = (await fdb.ref('tenants').once('value')).val();
    if (ts && typeof ts === 'object') Object.entries(ts).forEach(([tid, t]) => {
      const pp = t && t.playersPerso;
      if (pp && typeof pp === 'object') Object.entries(pp).forEach(([k, p]) => {
        if (p && typeof p === 'object' && 'password' in p) updates['tenants/' + tid + '/playersPerso/' + k + '/password'] = null;
      });
    });
  } catch(e) {}
  const n = Object.keys(updates).length;
  if (n === 0) { try { localStorage.setItem('perfhand_purge_mdp_v1', 'ok'); } catch(e) {} return; }
  try {
    await fdb.ref().update(updates);
    try { localStorage.setItem('perfhand_purge_mdp_v1', 'ok'); } catch(e) {}
    console.log('[purge mdp] mots de passe effacés de la base :', n);
  } catch(e) {
    // Une écriture groupée échoue en bloc si UN chemin est refusé : on retente un par un.
    let ok = 0;
    for (const chemin of Object.keys(updates)) {
      try { await fdb.ref(chemin).remove(); ok++; } catch(err) {}
    }
    console.warn('[purge mdp] écriture groupée refusée, effacés un par un :', ok, '/', n);
    if (ok === n) { try { localStorage.setItem('perfhand_purge_mdp_v1', 'ok'); } catch(e) {} }
  }
}
