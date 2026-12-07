// Duplication de séances pour un PROFIL INDIVIDUEL (cas de Samir) : avant, rien ne se passait
// (l'écriture partait dans playerProfiles). Vérifie muscu (séance seule + toutes) et endurance.
// Usage : node duplication-perso.cjs [fichier html]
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
    perfhand: {
      clubs: [{ id: 'usm', name: 'USM', coach: { email: 'leo.chabanis@gmail.com', name: 'Leo' } }],
      playerProfiles: { p1: { id: 'p1', clubId: 'usm', name: 'Alice Club', status: 'ok' } },
      playersPerso: {
        'perso-samir': { id: 'perso-samir', clubId: 'usm', name: 'Samir Test', email: 's@test.fr', status: 'ok',
          muscuSeances: [{ id: 'mS', nom: 'Anti rotation', datePrevu: '2026-12-08', dateFaite: '2026-12-08', rpeReel: 7, exercices: [{ nom: 'Pallof Press', series: 3, reps: '10' }] }],
          enduranceSeances: [{ id: 'eS', nom: 'Footing 30', datePrevu: '2026-12-09', duree: 30 }] },
        'perso-zoe': { id: 'perso-zoe', name: 'Zoé Perso', email: 'z@test.fr', status: 'ok', muscuSeances: [{ id: 'mZ', nom: 'Séance de Zoé', datePrevu: '2026-12-10', exercices: [] }] } },
    } }) });
  const s = await open(file);
  await loginEmail(s.p, 'leo.chabanis@gmail.com', 'adminpass');
  await s.p.getByText('Mon espace').click(); await s.p.waitForTimeout(2500);
  await s.p.getByText('👤 Profils individuels').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Samir Test').first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByText('Muscu', { exact: true }).first().click(); await s.p.waitForTimeout(1500);
  // 1) Une séance → Samir lui-même + Zoé
  await s.p.locator('button[title^="Dupliquer cette séance"]').first().click(); await s.p.waitForTimeout(500);
  const t0 = await s.p.evaluate(() => document.body.innerText);
  V('la liste propose Samir lui-même, Zoé (profil individuel) et Alice (même club)', /Samir Test \(lui-même/.test(t0) && t0.includes('Zoé Perso') && t0.includes('Alice Club'));
  await s.p.locator('label', { hasText: 'Samir Test' }).locator('input').check();
  await s.p.locator('label', { hasText: 'Zoé Perso' }).locator('input').check();
  await s.p.getByRole('button', { name: /Dupliquer vers 2 joueur/ }).click(); await s.p.waitForTimeout(3000);
  let sam = arr(await get('perfhand/playersPerso/perso-samir/muscuSeances'));
  let zoe = arr(await get('perfhand/playersPerso/perso-zoe/muscuSeances'));
  V('Samir : la copie est ajoutée (2 séances) et non validée', sam.length === 2 && sam.filter(x => x.nom === 'Anti rotation' && !x.dateFaite).length === 1, JSON.stringify(sam).slice(0, 200));
  V('Zoé : la copie est ajoutée, sa séance est conservée', zoe.length === 2 && zoe.some(x => x.nom === 'Séance de Zoé'), JSON.stringify(zoe).slice(0, 200));
  V('rien d\'écrit par erreur dans les joueurs de club', !(await get('perfhand/playerProfiles/perso-samir')) && !(await get('perfhand/playerProfiles/perso-zoe')));
  V('message de confirmation', s.dialogs.some(d => /✅ Séance "Anti rotation" dupliquée/.test(d)), s.dialogs.join(' / '));
  V('l\'écran de Samir montre la copie', ((await s.p.evaluate(() => document.body.innerText)).match(/Anti rotation/g) || []).length >= 2);
  // 2) Endurance : toutes les séances → Zoé
  await s.p.getByText('Endurance', { exact: true }).first().click(); await s.p.waitForTimeout(1500);
  await s.p.getByRole('button', { name: /Dupliquer vers\.\.\./ }).first().click(); await s.p.waitForTimeout(500);
  await s.p.locator('label').filter({ hasText: 'Alice Club' }).locator('input').uncheck();
  await s.p.getByRole('button', { name: /Dupliquer vers 1 joueur/ }).click(); await s.p.waitForTimeout(3000);
  const zoeE = arr(await get('perfhand/playersPerso/perso-zoe/enduranceSeances'));
  V('endurance : séances de Samir copiées chez Zoé', zoeE.length === 1 && zoeE[0].nom === 'Footing 30', JSON.stringify(zoeE).slice(0, 200));
  V('endurance : Alice (décochée) inchangée', !arr(await get('perfhand/playerProfiles/p1/enduranceSeances')).length);
  V('aucune erreur JavaScript', !s.errs.length, JSON.stringify(s.errs).slice(0, 200));
  await s.b.close(); process.exit(ko ? 1 : 0);
})();
