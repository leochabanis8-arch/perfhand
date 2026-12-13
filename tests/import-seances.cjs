// Import de séances depuis un fichier (cycle préparé hors de l'appli) : les séances s'AJOUTENT,
// rien n'est écrasé, un second import du même fichier n'ajoute rien, alerte si autre joueur.
// Usage : node import-seances.cjs [fichier html]
const { open, loginEmail } = require('./navigateur.cjs');
const path = require('path'), fs = require('fs'), os = require('os');
const NS = 'demo-perfhand-default-rtdb', DB = 'http://127.0.0.1:9000', AU = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const file = path.resolve(process.argv[2] || path.join(__dirname, '../index.html'));
const get = async p => (await fetch(`${DB}/${p}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })).json();
const arr = v => !v ? [] : (Array.isArray(v) ? v : Object.values(v)).filter(Boolean);
let ko = 0; const V = (l, ok, x = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${l}${ok ? '' : '  ' + x}`); };
(async () => {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-perfhand/accounts', { method: 'DELETE' });
  await fetch(`${DB}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: fs.readFileSync(path.join(__dirname, '../database.rules.json'), 'utf8') });
  await fetch(`${AU}/accounts:signUp?key=x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'leo.chabanis@gmail.com', password: 'adminpass', returnSecureToken: true }) });
  await fetch(`${DB}/.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({
    perfhand: { clubs: [{ id: 'usm', name: 'USM', coach: { email: 'leo.chabanis@gmail.com', name: 'Leo' } }],
      playersPerso: { 'perso-q': { id: 'perso-q', name: 'Quentin Test', email: 'q@test.fr', status: 'ok',
        muscuSeances: [{ id: 'ancienne', nom: 'Séance existante', datePrevu: '2026-12-08', dateFaite: '2026-12-08', rpeReel: 7, exercices: [] }] } } } }) });
  const fichier = path.join(os.tmpdir(), 'seances-import-test.json');
  fs.writeFileSync(fichier, JSON.stringify({ format: 'perfhand-seances', type: 'muscu', joueurId: 'perso-q', joueurNom: 'Quentin Test', seances: [
    { id: 9001, nom: 'Tirage final', datePrevu: '2026-12-14', rpeCible: 8, exercices: [{ nom: 'Rowing barre', series: '4', reps: '5', charge: '87,5kg', repos: '2min30' }] },
    { id: 9002, nom: 'Poussée finale', datePrevu: '2026-12-15', rpeCible: 7, exercices: [{ nom: 'Développé couché', series: '4', reps: '4', charge: '72,5kg', repos: '1min30' }] }] }));
  const s = await open(file);
  await loginEmail(s.p, 'leo.chabanis@gmail.com', 'adminpass');
  await s.p.getByText('Mon espace').click(); await s.p.waitForTimeout(2500);
  await s.p.getByText('👤 Profils individuels').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Quentin Test').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Muscu', { exact: true }).first().click(); await s.p.waitForTimeout(1500);
  const importer = async () => { await s.p.locator('input[type=file][accept*="json"]').first().setInputFiles(fichier); await s.p.waitForTimeout(2500); };
  await importer();
  let l = arr(await get('perfhand/playersPerso/perso-q/muscuSeances'));
  V('les 2 séances sont ajoutées', l.length === 3 && l.some(x => x.nom === 'Tirage final') && l.some(x => x.nom === 'Poussée finale'), l.map(x => x.nom).join(','));
  V('la séance existante (validée) est intacte', l.some(x => x.id === 'ancienne' && x.dateFaite === '2026-12-08' && x.rpeReel === 7));
  V('confirmation listant les séances', s.dialogs.some(d => /Ajouter 2 séance\(s\) à Quentin Test/.test(d) && /2026-12-14 — Tirage final/.test(d)), s.dialogs.join(' / ').slice(0, 300));
  await importer();
  l = arr(await get('perfhand/playersPerso/perso-q/muscuSeances'));
  V('second import du même fichier : aucun doublon', l.length === 3 && s.dialogs.some(d => /déjà dans la fiche/.test(d)), String(l.length));
  // Nouvelle version du même fichier : la séance pas encore faite est mise à jour, la séance faite n'est pas touchée
  await fetch(`${DB}/perfhand/playersPerso/perso-q/muscuSeances.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' },
    body: JSON.stringify(l.map(x => x.id === 9002 ? { ...x, dateFaite: '2026-12-15', rpeReel: 6 } : x)) });
  await s.p.waitForTimeout(1500);
  fs.writeFileSync(fichier, JSON.stringify({ format: 'perfhand-seances', type: 'muscu', joueurId: 'perso-q', joueurNom: 'Quentin Test', seances: [
    { id: 9001, nom: 'Tirage final v2', datePrevu: '2026-12-14', rpeCible: 8, exercices: [{ nom: 'Rowing barre', series: '4', reps: '6', charge: '85kg', repos: '2min30' }] },
    { id: 9002, nom: 'Poussée finale v2', datePrevu: '2026-12-15', rpeCible: 7, exercices: [] }] }));
  await importer();
  l = arr(await get('perfhand/playersPerso/perso-q/muscuSeances'));
  V('ré-import corrigé : séance pas encore faite mise à jour', l.length === 3 && l.some(x => x.id === 9001 && x.nom === 'Tirage final v2' && x.exercices[0].reps === '6'), l.map(x => x.nom).join(','));
  V('ré-import corrigé : séance déjà faite jamais modifiée', l.some(x => x.id === 9002 && x.nom === 'Poussée finale' && x.dateFaite === '2026-12-15'));
  // Fichier préparé pour un autre joueur → alerte (acceptée automatiquement par le test)
  fs.writeFileSync(fichier, JSON.stringify({ format: 'perfhand-seances', joueurId: 'perso-autre', joueurNom: 'Samir', seances: [{ id: 9003, nom: 'Séance de Samir', datePrevu: '2026-12-16', exercices: [] }] }));
  await importer();
  V('alerte si le fichier est prévu pour un autre joueur', s.dialogs.some(d => /préparé pour Samir, pas pour Quentin Test/.test(d)));
  V('aucune erreur JavaScript', !s.errs.length, JSON.stringify(s.errs).slice(0, 200));
  await s.b.close(); process.exit(ko ? 1 : 0);
})();
