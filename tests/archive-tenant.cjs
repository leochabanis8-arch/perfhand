// Archivage d'un espace préparateur (tenant) : le super admin archive, le préparateur et ses joueurs
// voient « Espace archivé », rien n'est effacé, et la réactivation rend l'accès.
// Usage : node archive-tenant.cjs [fichier html]
const { open, loginEmail, loginCode } = require('./navigateur.cjs');
const path = require('path'), fs = require('fs');
const NS = 'demo-perfhand-default-rtdb', DB = 'http://127.0.0.1:9000', AU = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const file = path.resolve(process.argv[2] || path.join(__dirname, '../index.html'));
const get = async p => (await fetch(`${DB}/${p}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })).json();
const texte = p => p.evaluate(() => document.body.innerText);
let ko = 0; const V = (l, ok, x = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${l}${ok ? '' : '  ' + x}`); };
const inscrire = async (email, pw) => (await (await fetch(`${AU}/accounts:signUp?key=x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pw, returnSecureToken: true }) })).json());
(async () => {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-perfhand/accounts', { method: 'DELETE' });
  await fetch(`${DB}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: fs.readFileSync(path.join(__dirname, '../database.rules.json'), 'utf8') });
  await inscrire('leo.chabanis@gmail.com', 'adminpass');
  const y = await inscrire('yolene@test.fr', 'yolene123');
  await fetch(`${DB}/.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({
    perfhand: { clubs: [{ id: 'usm', name: 'USM', coach: { email: 'leo.chabanis@gmail.com', name: 'Leo' } }] },
    tenants: { ty: { id: 'ty', uid: y.localId, email: 'yolene@test.fr', nom: 'Espace Yolène', actif: true,
      playersPerso: { tp1: { id: 'tp1', name: 'Tina Tenant', email: 't@test.fr', muscuSeances: [{ id: 's1', nom: 'Séance de Tina', datePrevu: '2026-12-12', exercices: [] }] } },
      codes: { '654321': { playerId: 'tp1', playerName: 'Tina Tenant' } } } },
    tenants_by_uid: { [y.localId]: 'ty' }, tenantCodes: { '654321': 'ty' } }) });

  // 1) Super admin : archiver
  let s = await open(file);
  await loginEmail(s.p, 'leo.chabanis@gmail.com', 'adminpass');
  await s.p.getByRole('button', { name: '🗄 Archiver' }).click(); await s.p.waitForTimeout(1500);
  V('archivage enregistré', !!(await get('tenantsArchives/ty')), JSON.stringify(s.dialogs));
  let t = await texte(s.p);
  V('super admin : l\'espace passe dans « archivé(s) »', /1 espace\(s\) archivé\(s\)/.test(t));
  V('données conservées', !!(await get('tenants/ty/playersPerso/tp1/muscuSeances')));
  V('admin : aucune erreur JavaScript', !s.errs.length, JSON.stringify(s.errs).slice(0, 200));
  await s.b.close();

  // 2) Yolène : écran « espace archivé »
  s = await open(file);
  await loginEmail(s.p, 'yolene@test.fr', 'yolene123'); await s.p.waitForTimeout(2000);
  t = await texte(s.p);
  V('préparatrice : écran « Espace archivé », pas d\'accès à ses joueurs', /Espace archivé/.test(t) && !t.includes('Joueurs perso'), t.slice(0, 200));
  await s.b.close();

  // 3) Joueur de Yolène (code) : écran « espace archivé »
  s = await open(file);
  await loginCode(s.p, '654321'); await s.p.waitForTimeout(1500);
  t = await texte(s.p);
  V('joueur : écran « Espace archivé »', /Espace archivé/.test(t) && !t.includes('Séance de Tina'), t.slice(0, 200));
  await s.b.close();

  // 4) Réactivation
  s = await open(file);
  await loginEmail(s.p, 'leo.chabanis@gmail.com', 'adminpass');
  await s.p.getByText(/espace\(s\) archivé\(s\)/).click(); await s.p.waitForTimeout(500);
  await s.p.getByRole('button', { name: '↩ Réactiver' }).click(); await s.p.waitForTimeout(1500);
  V('réactivation enregistrée', !(await get('tenantsArchives/ty')));
  await s.b.close();
  s = await open(file);
  await loginEmail(s.p, 'yolene@test.fr', 'yolene123'); await s.p.waitForTimeout(2000);
  t = await texte(s.p);
  V('après réactivation : Yolène retrouve son espace', !/Espace archivé/.test(t) && t.includes('Joueurs perso'), t.slice(0, 200));
  V('aucune erreur JavaScript', !s.errs.length, JSON.stringify(s.errs).slice(0, 200));
  await s.b.close();

  // 5) Règles : Yolène ne peut pas se réactiver elle-même
  const r = await fetch(`${DB}/tenantsArchives/ty.json?ns=${NS}&auth=${y.idToken}`, { method: 'PUT', body: JSON.stringify({ archiveLe: 'x' }) });
  V('un préparateur ne peut pas modifier l\'archivage', r.status === 401 || r.status === 403, String(r.status));
  process.exit(ko ? 1 : 0);
})();
