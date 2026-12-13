// Superset : même nombre de séries pour tous les exercices du bloc (sinon le superset ne s'enchaîne pas).
// Usage : node superset-series.cjs [fichier html]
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
  await fetch(`${DB}/.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({
    perfhand: { clubs: [{ id: 'usm', name: 'USM', coach: { email: 'leo.chabanis@gmail.com', name: 'Leo' } }],
      playersPerso: { 'perso-s': { id: 'perso-s', name: 'Samir Test', email: 's@test.fr', status: 'ok',
        muscuSeances: [{ id: 'm1', nom: 'Supersets', datePrevu: '2026-12-16', exercices: [
          { nom: 'Développé couché haltères', series: '3', reps: '8', charge: '24kg', repos: '', groupeType: 'superset', groupeId: 'A' },
          { nom: 'Plyometric Push-up', series: '5', reps: '6', charge: 'PDC', repos: '1min30', groupeType: 'superset', groupeId: 'A' },
          { nom: 'Tractions', series: '4', reps: '8', charge: 'PDC', repos: '1min' }] }] } } } }) });
  const s = await open(file);
  await loginEmail(s.p, 'leo.chabanis@gmail.com', 'adminpass');
  await s.p.getByText('Mon espace').click(); await s.p.waitForTimeout(2500);
  await s.p.getByText('👤 Profils individuels').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Samir Test').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Muscu', { exact: true }).first().click(); await s.p.waitForTimeout(1500);
  await s.p.locator('button.btn-sm', { hasText: '✏️' }).last().click(); await s.p.waitForTimeout(1200);
  let t = await s.p.evaluate(() => document.body.innerText);
  V('avertissement : séries différentes dans le superset (3 / 5)', /Séries différentes \(3 \/ 5\)/.test(t));
  await s.p.getByRole('button', { name: 'Mettre 3 séries partout' }).click(); await s.p.waitForTimeout(400);
  t = await s.p.evaluate(() => document.body.innerText);
  V('après « Mettre 3 séries partout » : plus d\'avertissement', !/Séries différentes/.test(t));
  // Changer les séries de A1 → A2 suit
  const series = s.p.locator('input.ex-inp[type=number]');
  await series.nth(0).fill('4'); await s.p.waitForTimeout(300);
  V('changer les séries de A1 change aussi A2', await series.nth(1).inputValue() === '4', await series.nth(1).inputValue());
  V('un exercice hors superset n\'est pas modifié', await series.nth(2).inputValue() === '4');
  await series.nth(2).fill('2'); await s.p.waitForTimeout(300);
  // Tractions rejoint le superset A (bouton SS) → prend 4 séries
  await s.p.locator('button', { hasText: /^SS$/ }).nth(2).click(); await s.p.waitForTimeout(300);
  V('un exercice qui rejoint le superset prend son nombre de séries', await series.nth(2).inputValue() === '4', await series.nth(2).inputValue());
  await s.p.getByText(/^Enregistrer$/).last().click(); await s.p.waitForTimeout(2500);
  const ex = arr(arr(await get('perfhand/playersPerso/perso-s/muscuSeances'))[0].exercices);
  V('enregistré : 4 séries pour les 3 exercices du superset', ex.every(e => String(e.series) === '4' && e.groupeId === 'A'), JSON.stringify(ex.map(e => [e.nom, e.series, e.groupeId])));
  V('aucune erreur JavaScript', !s.errs.length, JSON.stringify(s.errs).slice(0, 200));
  await s.b.close(); process.exit(ko ? 1 : 0);
})();
