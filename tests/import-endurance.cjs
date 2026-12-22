// Import de séances d'ENDURANCE depuis un fichier : bouton dans l'onglet Endurance, séances ajoutées,
// temps/distances cibles calculés avec la VMA du joueur (blocs en mètres ET blocs en secondes).
// Usage : node import-endurance.cjs [fichier html]
const { open, loginEmail } = require('./navigateur.cjs');
const path = require('path'), fs = require('fs'), os = require('os');
const NS = 'demo-perfhand-default-rtdb', DB = 'http://127.0.0.1:9000', AU = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const file = path.resolve(process.argv[2] || path.join(__dirname, '../index.html'));
const SC = process.env.CAPTURE || '';
const get = async p => (await fetch(`${DB}/${p}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })).json();
const arr = v => !v ? [] : (Array.isArray(v) ? v : Object.values(v)).filter(Boolean);
let ko = 0; const V = (l, ok, x = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${l}${ok ? '' : '  ' + x}`); };
(async () => {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-perfhand/accounts', { method: 'DELETE' });
  await fetch(`${DB}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: fs.readFileSync(path.join(__dirname, '../database.rules.json'), 'utf8') });
  await fetch(`${AU}/accounts:signUp?key=x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'leo.chabanis@gmail.com', password: 'adminpass', returnSecureToken: true }) });
  await fetch(`${DB}/.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({
    perfhand: { clubs: [{ id: 'usm', name: 'USM', coach: { email: 'leo.chabanis@gmail.com', name: 'Leo' } }],
      playersPerso: { 'perso-e': { id: 'perso-e', name: 'Emma Endu', email: 'e@test.fr', status: 'ok',
        testsEndurance: [{ type: 'vameval', date: '2026-10-01', vma: 16 }],
        enduranceSeances: [{ id: 'ancienne', nom: 'Footing existant', type: 'continu_ext', duree: 30, dateFaite: '2026-12-01', rpeReel: 5 }] } } } }) });
  const fichier = path.join(os.tmpdir(), 'endurance-import-test.json');
  fs.writeFileSync(fichier, JSON.stringify({ format: 'perfhand-seances', type: 'endurance', seances: [
    { id: 8001, nom: 'Intermittent test', type: 'interval', modalite: 'course', duree: 50, rpeCible: 7,
      distance: '16 × 15 s @ 110%, 8 × 30 s @ 100%', recup: '15 s trot ; 30 s trot' },
    { id: 8002, nom: 'Lactique test', type: 'anaerobie_lactique', modalite: 'course', duree: 45, rpeCible: 9,
      distance: '3 × 250 m @ 125-135%, 4 × 150 m @ 130-140%', recup: '250 m : 150 s ; 150 m : 90 s' }] }));
  const s = await open(file);
  await loginEmail(s.p, 'leo.chabanis@gmail.com', 'adminpass');
  await s.p.getByText('Mon espace').click(); await s.p.waitForTimeout(2500);
  await s.p.getByText('👤 Profils individuels').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Emma Endu').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Endurance', { exact: true }).first().click(); await s.p.waitForTimeout(1500);
  const importer = async f => { await s.p.locator('input[data-import-seances]').first().setInputFiles(f); await s.p.waitForTimeout(2500); };
  V('bouton « Importer des séances » dans l\'onglet Endurance', await s.p.getByText('📥 Importer des séances').count() > 0);
  await importer(fichier);
  let l = arr(await get('perfhand/playersPerso/perso-e/enduranceSeances'));
  V('les 2 séances d\'endurance sont ajoutées', l.length === 3 && l.some(x => x.id === 8001) && l.some(x => x.id === 8002), l.map(x => x.nom).join(','));
  V('la séance existante (validée) est intacte', l.some(x => x.id === 'ancienne' && x.dateFaite === '2026-12-01'));
  await s.p.waitForTimeout(1000);
  const t = (await s.p.innerText('body')).replace(/\s+/g, ' ');
  V('lactique : temps cible calculé avec la VMA (250 m en 42 s – 45 s)', /42 s – 45 s/.test(t), t.slice(t.indexOf('Lactique test'), t.indexOf('Lactique test') + 300));
  V('intermittent : une ligne par bloc en secondes avec distance cible (15 s → 70 m, 30 s → 130 m)', /Distance cible : 70 m \/ rép/.test(t) && /Distance cible : 130 m \/ rép/.test(t), t.slice(t.indexOf('Intermittent test'), t.indexOf('Intermittent test') + 400));
  if (SC) await s.p.screenshot({ path: SC, fullPage: true });
  // Un fichier de muscu n'est pas accepté dans l'onglet Endurance
  fs.writeFileSync(fichier, JSON.stringify({ format: 'perfhand-seances', type: 'muscu', seances: [{ id: 8003, nom: 'Muscu', exercices: [] }] }));
  await importer(fichier);
  l = arr(await get('perfhand/playersPerso/perso-e/enduranceSeances'));
  V('fichier de muscu refusé dans l\'onglet Endurance, avec l\'onglet à utiliser', l.length === 3 && s.dialogs.some(d => /MUSCULATION[\s\S]*onglet « Muscu » de Emma Endu/.test(d)), s.dialogs.slice(-1)[0]);
  // Le .zip choisi par erreur : message clair
  fs.writeFileSync(fichier, 'PK\u0003\u0004 faux zip');
  await importer(fichier);
  V('fichier .zip : message « décompresse-le d\'abord »', s.dialogs.some(d => /fichier \.zip\. Décompresse-le/.test(d)), s.dialogs.slice(-1)[0]);
  V('aucune erreur JavaScript', !s.errs.length, JSON.stringify(s.errs).slice(0, 200));
  await s.b.close(); process.exit(ko ? 1 : 0);
})();
