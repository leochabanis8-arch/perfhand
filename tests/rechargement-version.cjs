// Contrôle de version : la page ne doit PAS se recharger en boucle quand la version en ligne est la même,
// et ne se recharge qu'UNE fois quand une nouvelle version est déployée.
// Usage : node rechargement-version.cjs [fichier html]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../index.html'));
let ko = 0; const V = (l, ok, x = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${l}${ok ? '' : '  ' + x}`); };
(async () => {
  let html = fs.readFileSync(file, 'utf8');
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); r.end(html); });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const p = await b.newPage();
  let chargements = 0;
  p.on('load', () => chargements++);
  await p.goto(url); await p.waitForTimeout(3000);
  const retourOnglet = async () => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(2500); };
  await retourOnglet(); await retourOnglet();
  V('même version en ligne : aucun rechargement au retour sur l\'onglet', chargements === 1, chargements + ' chargements');
  // Nouvelle version déployée (le serveur sert la même page mais avec un VER différent, comme un cache tenace)
  html = html.replace(/var VER = "\d+"/, 'var VER = "9999999999"');
  const avant = chargements;
  await retourOnglet(); await p.waitForTimeout(3000);
  V('nouvelle version : la page se recharge', chargements > avant, chargements);
  const apres = chargements;
  await retourOnglet(); await retourOnglet();
  V('après rechargement sur la nouvelle version : plus aucun rechargement', chargements === apres, chargements + ' vs ' + apres);
  await b.close(); srv.close();
  console.log(ko ? `\n❌ ${ko} échec(s)` : '\n✅ contrôle de version : pas de boucle de rechargement');
  process.exit(ko ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
