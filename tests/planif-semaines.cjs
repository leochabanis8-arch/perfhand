// Planification individuelle : 52 semaines minimum (une année) et bouton « + 4 semaines » pour aller au-delà,
// sans perdre les semaines déjà remplies (ancien planning à 45 semaines).
// Usage : node planif-semaines.cjs [fichier html]
const { open, loginEmail } = require('./navigateur.cjs');
const path = require('path'), fs = require('fs');
const NS = 'demo-perfhand-default-rtdb', DB = 'http://127.0.0.1:9000', AU = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const file = path.resolve(process.argv[2] || path.join(__dirname, '../index.html'));
const get = async p => (await fetch(`${DB}/${p}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })).json();
let ko = 0; const V = (l, ok, x = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${l}${ok ? '' : '  ' + x}`); };
(async () => {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-perfhand/accounts', { method: 'DELETE' });
  await fetch(`${DB}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: fs.readFileSync(path.join(__dirname, '../database.rules.json'), 'utf8') });
  await fetch(`${AU}/accounts:signUp?key=x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'leo.chabanis@gmail.com', password: 'adminpass', returnSecureToken: true }) });
  const anciennes = Array.from({ length: 45 }, (_, i) => ({ num: i + 1, label: 'S' + (i + 1), cycle: i < 8 ? 'ppg' : 'vide', match: '', charge: 2, notes: i === 0 ? 'note S1' : '' }));
  await fetch(`${DB}/.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({
    perfhand: { clubs: [{ id: 'usm', name: 'USM', coach: { email: 'leo.chabanis@gmail.com', name: 'Leo' } }],
      playersPerso: { 'perso-p': { id: 'perso-p', name: 'Paul Planif', email: 'p@test.fr', status: 'ok',
        planif: { objectifSaison: 'Test', dateDebut: '2026-03-30', semaines: anciennes } } } } }) });
  const s = await open(file);
  await loginEmail(s.p, 'leo.chabanis@gmail.com', 'adminpass');
  await s.p.getByText('Mon espace').click(); await s.p.waitForTimeout(2500);
  await s.p.getByText('👤 Profils individuels').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Paul Planif').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Planif', { exact: true }).first().click(); await s.p.waitForTimeout(1500);
  let t = (await s.p.innerText('body')).replace(/\s+/g, ' ');
  V('la grille affiche 52 semaines (S46 → S52 visibles)', /\bS52\b/.test(t) && /\bS46\b/.test(t) && !/\bS53\b/.test(t));
  V('le nombre de semaines et la date de fin sont indiqués', /52 semaines · jusqu'au 28 mars 2027/.test(t), (t.match(/\d+ semaines ·[^·]{0,40}/) || [''])[0]);
  await s.p.getByText('+ 4 semaines').first().click(); await s.p.waitForTimeout(1500);
  t = (await s.p.innerText('body')).replace(/\s+/g, ' ');
  V('« + 4 semaines » ajoute S53 → S56', /\bS56\b/.test(t) && /56 semaines/.test(t));
  const p = await get('perfhand/playersPerso/perso-p/planif');
  const sems = p && p.semaines ? Object.values(p.semaines) : [];
  V('les 56 semaines sont enregistrées', sems.length === 56, sems.length);
  V('les semaines déjà remplies sont intactes', sems[0] && sems[0].notes === 'note S1' && sems[7].cycle === 'ppg' && sems[8].cycle === 'vide');
  V('aucune erreur JavaScript', s.errs.length === 0, s.errs.join(' | '));
  await s.b.close();
  console.log(ko ? `\n❌ ${ko} échec(s)` : '\n✅ planification : semaines supplémentaires OK');
  process.exit(ko ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
