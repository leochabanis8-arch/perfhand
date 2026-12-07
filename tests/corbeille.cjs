// Séance supprimée par erreur : « ↺ Annuler » juste après, ou « 🗑️ Séances supprimées » → Restaurer.
// Usage : node corbeille.cjs [fichier html]
const { open, loginEmail } = require('./navigateur.cjs');
const path = require('path'), fs = require('fs');
const NS = 'demo-perfhand-default-rtdb', DB = 'http://127.0.0.1:9000', AU = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const file = path.resolve(process.argv[2] || path.join(__dirname, '../index.html'));
const get = async p => (await fetch(`${DB}/${p}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })).json();
const arr = v => !v ? [] : (Array.isArray(v) ? v : Object.values(v)).filter(Boolean);
let ko = 0; const V = (l, ok, x = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${l}${ok ? '' : '  ' + x}`); };
(async () => {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-perfhand/accounts', { method: 'DELETE' });
  await fetch(`${DB}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: fs.readFileSync(path.join(__dirname, '../database.rules.json'), 'utf8') });
  await fetch(`${AU}/accounts:signUp?key=x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'leo.chabanis@gmail.com', password: 'adminpass', returnSecureToken: true }) });
  const joueur = await (await fetch(`${AU}/accounts:signUp?key=x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 's@test.fr', password: 'samir123', returnSecureToken: true }) })).json();
  await fetch(`${DB}/.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({
    perfhand: {
      clubs: [{ id: 'usm', name: 'USM', coach: { email: 'leo.chabanis@gmail.com', name: 'Leo' } }],
      playersPerso: { 'perso-samir': { id: 'perso-samir', clubId: 'usm', name: 'Samir Test', email: 's@test.fr', status: 'ok',
        muscuSeances: [{ id: 'mA', nom: 'Séance A importante', datePrevu: '2026-12-10', exercices: [{ nom: 'Squat', series: 4, reps: '5' }] },
                       { id: 'mB', nom: 'Séance B', datePrevu: '2026-12-12', exercices: [] }],
        enduranceSeances: [{ id: 'eA', nom: 'Footing 40', datePrevu: '2026-12-11', duree: 40 }] } },
    },
    acces: { joueurs: { 's@test,fr': { type: 'perso', id: 'perso-samir' } } } }) });
  const s = await open(file);
  await loginEmail(s.p, 'leo.chabanis@gmail.com', 'adminpass');
  await s.p.getByText('Mon espace').click(); await s.p.waitForTimeout(2500);
  await s.p.getByText('👤 Profils individuels').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Samir Test').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Muscu', { exact: true }).first().click(); await s.p.waitForTimeout(1500);
  const noms = async () => arr(await get('perfhand/playersPerso/perso-samir/muscuSeances')).map(x => x.nom).sort().join(',');
  const supprimer = async nom => {
    const carte = s.p.locator('div').filter({ hasText: nom }).filter({ has: s.p.locator('button.btn-danger') }).last();
    await carte.locator('button.btn-danger').last().click(); await s.p.waitForTimeout(2500);
  };
  // 1) Supprimer puis « Annuler »
  await supprimer('Séance A importante');
  V('séance A supprimée de la fiche', (await noms()) === 'Séance B', await noms());
  V('séance A dans la corbeille de la base', arr(await get('perfhand/corbeille')).some(e => e.seance && e.seance.nom === 'Séance A importante' && e.joueurId === 'perso-samir'));
  await s.p.getByRole('button', { name: '↺ Annuler' }).click(); await s.p.waitForTimeout(2500);
  V('« Annuler » : séance A revenue, avec ses exercices', (await noms()) === 'Séance A importante,Séance B'
    && arr(await get('perfhand/playersPerso/perso-samir/muscuSeances')).find(x => x.nom === 'Séance A importante').exercices.length === 1, await noms());
  V('« Annuler » : retirée de la corbeille', !arr(await get('perfhand/corbeille')).length);
  // 2) Supprimer, fermer le bandeau, puis restaurer depuis « Séances supprimées »
  await supprimer('Séance A importante');
  await s.p.locator('button', { hasText: '×' }).filter({ hasNot: s.p.locator('.btn-danger') }).first().click().catch(() => {});
  await s.p.getByRole('button', { name: '🗑️ Séances supprimées' }).first().click(); await s.p.waitForTimeout(1500);
  const t = await s.p.evaluate(() => document.body.innerText);
  V('la corbeille liste la séance supprimée', /Séance A importante[\s\S]{0,80}supprimée le/.test(t), t.slice(0, 300));
  await s.p.getByRole('button', { name: '↺ Restaurer' }).first().click(); await s.p.waitForTimeout(2500);
  V('« Restaurer » : séance A revenue', (await noms()) === 'Séance A importante,Séance B', await noms());
  V('corbeille vide après restauration', !arr(await get('perfhand/corbeille')).length);
  // 3) Un joueur ne peut pas lire la corbeille
  const r = await fetch(`${DB}/perfhand/corbeille.json?ns=${NS}&auth=${joueur.idToken}`);
  V('un joueur ne peut pas lire la corbeille', r.status === 401 || r.status === 403, String(r.status));
  V('aucune erreur JavaScript', !s.errs.length, JSON.stringify(s.errs).slice(0, 200));
  await s.b.close(); process.exit(ko ? 1 : 0);
})();
