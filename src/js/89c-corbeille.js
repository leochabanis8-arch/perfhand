// ── CORBEILLE DES SÉANCES SUPPRIMÉES ───────────────────────────────────────────
// Une séance supprimée (muscu ou endurance) n'est plus perdue : elle part dans la corbeille
// (base : perfhand/corbeille, ou tenants/{id}/corbeille pour un préparateur — + copie sur l'appareil)
// et peut être restaurée pendant 60 jours, depuis le joueur concerné. Juste après la suppression,
// un bandeau « ↺ Annuler » permet aussi de revenir en arrière tout de suite.
const CORBEILLE_JOURS = 60;
const CORBEILLE_LOCALE = 'perfhand_corbeille';

function corbeilleLocale() {
  try { const v = JSON.parse(localStorage.getItem(CORBEILLE_LOCALE) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}
function ecrireCorbeilleLocale(liste) {
  try { localStorage.setItem(CORBEILLE_LOCALE, JSON.stringify(liste.slice(-40))); } catch (e) {}
}
function cleEntreeCorbeille(e) { return String(e && e.joueurId) + '|' + String(e && e.seance && e.seance.id) + '|' + String(e && e.supprimeLe); }

// Renvoie l'entrée créée (avec sa clé dans la base quand l'écriture a réussi)
async function mettreEnCorbeille(chemin, seance, type, player) {
  let copie; try { copie = JSON.parse(JSON.stringify(seance)); } catch (e) { copie = seance; }
  const entree = {
    seance: copie, type, joueurId: player && player.id, joueurNom: (player && player.name) || '',
    supprimeLe: Date.now(),
    par: (window.__perfhand_auth && window.__perfhand_auth.currentUser && window.__perfhand_auth.currentUser.email) || '',
  };
  ecrireCorbeilleLocale([...corbeilleLocale(), entree]);
  try {
    if (window.__perfhand_db && chemin) {
      const ref = window.__perfhand_db.ref(chemin).push();
      await ref.set(entree);
      entree.cle = ref.key;
    }
  } catch (e) { console.warn('[corbeille] écriture serveur impossible (copie gardée sur cet appareil) :', e && e.message); }
  return entree;
}

async function chargerCorbeille(chemin, joueurId, type) {
  const limite = Date.now() - CORBEILLE_JOURS * 86400000;
  const res = {};
  try {
    if (window.__perfhand_db && chemin) {
      const snap = await window.__perfhand_db.ref(chemin).orderByChild('joueurId').equalTo(joueurId).once('value');
      const v = snap.val() || {};
      Object.entries(v).forEach(([cle, e]) => {
        if (!e || !e.seance) return;
        if ((e.supprimeLe || 0) < limite) { window.__perfhand_db.ref(chemin + '/' + cle).remove().catch(() => {}); return; }
        res[cleEntreeCorbeille(e)] = { ...e, cle };
      });
    }
  } catch (e) { console.warn('[corbeille] lecture serveur impossible :', e && e.message); }
  corbeilleLocale().forEach(e => {
    if (e && e.joueurId === joueurId && (e.supprimeLe || 0) >= limite && !res[cleEntreeCorbeille(e)]) res[cleEntreeCorbeille(e)] = e;
  });
  return Object.values(res).filter(e => !type || e.type === type).sort((a, b) => (b.supprimeLe || 0) - (a.supprimeLe || 0));
}

function retirerDeCorbeille(chemin, entree) {
  ecrireCorbeilleLocale(corbeilleLocale().filter(e => cleEntreeCorbeille(e) !== cleEntreeCorbeille(entree)));
  try { if (window.__perfhand_db && chemin && entree.cle) window.__perfhand_db.ref(chemin + '/' + entree.cle).remove().catch(() => {}); } catch (e) {}
}

// Séance restaurée : même contenu ; nouvel identifiant seulement si l'ancien est déjà repris
function seanceARestaurer(entree, seancesActuelles) {
  const s = { ...entree.seance };
  if ((seancesActuelles || []).some(x => x && String(x.id) === String(s.id))) s.id = Date.now();
  return s;
}

// Bandeau « Séance supprimée — ↺ Annuler » (20 s)
function BandeauAnnulerSuppression({ entree, onAnnuler, onFermer }) {
  React.useEffect(() => { if (!entree) return; const t = setTimeout(onFermer, 20000); return () => clearTimeout(t); }, [entree]);
  if (!entree) return null;
  return _h`<div style=${{ position:'fixed', left:'50%', bottom:84, transform:'translateX(-50%)', zIndex:1200, background:'#1E1E22',
      border:'1px solid rgba(255,164,32,.45)', borderRadius:12, padding:'10px 14px', display:'flex', alignItems:'center', gap:12,
      boxShadow:'0 8px 24px rgba(0,0,0,.5)', maxWidth:'calc(100vw - 32px)' }}>
    <span style=${{ fontSize:12.5 }}>🗑️ « ${entree.seance && entree.seance.nom || 'Séance'} » supprimée</span>
    <button onClick=${onAnnuler} style=${{ background:'#FFA420', border:'none', color:'#000', fontWeight:800, borderRadius:8, padding:'6px 12px', cursor:'pointer', fontSize:12 }}>↺ Annuler</button>
    <button onClick=${onFermer} style=${{ background:'none', border:'none', color:'rgba(255,255,255,.5)', cursor:'pointer', fontSize:16 }}>×</button>
  </div>`;
}

// Bouton « 🗑️ Séances supprimées » + liste avec « Restaurer »
function PanneauCorbeille({ player, type, chemin, seancesActuelles, onRestaurer, rafraichir }) {
  const [ouvert, setOuvert] = useState(false);
  const [liste, setListe] = useState(null);
  const charger = () => chargerCorbeille(chemin, player.id, type).then(setListe);
  React.useEffect(() => { if (ouvert) charger(); }, [ouvert, rafraichir, player.id]);
  const fmt = ts => new Date(ts).toLocaleString('fr-FR', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' });
  return _h`<span>
    <button class="btn btn-sm" onClick=${() => setOuvert(true)} title="Retrouver une séance supprimée par erreur"
      style=${{ background:'rgba(255,255,255,.04)', border:'1px solid rgba(255,255,255,.12)', color:'rgba(255,255,255,.6)' }}>🗑️ Séances supprimées</button>
    ${ouvert ? _h`<div class="edit-modal-bg" onClick=${() => setOuvert(false)}>
      <div class="edit-modal" style=${{ maxWidth:480 }} onClick=${e => e.stopPropagation()}>
        <div style=${{ padding:'14px 18px', borderBottom:'1px solid rgba(255,255,255,.07)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <div style=${{ fontSize:15, fontWeight:800 }}>🗑️ Séances ${type === 'endurance' ? 'd\'endurance' : 'de muscu'} supprimées — ${player.name || ''}</div>
          <button onClick=${() => setOuvert(false)} style=${{ background:'none', border:'none', color:'rgba(255,255,255,.6)', fontSize:18, cursor:'pointer' }}>×</button>
        </div>
        <div class="edit-modal-body" style=${{ fontSize:12.5 }}>
          <div style=${{ color:'rgba(255,255,255,.45)', marginBottom:10 }}>Gardées ${CORBEILLE_JOURS} jours après leur suppression.</div>
          ${liste === null ? _h`<div style=${{ color:'rgba(255,255,255,.4)' }}>Chargement…</div>`
          : !liste.length ? _h`<div style=${{ color:'rgba(255,255,255,.4)', padding:'12px 0' }}>Aucune séance supprimée.</div>`
          : liste.map(e => _h`<div key=${cleEntreeCorbeille(e)} style=${{ display:'flex', alignItems:'center', gap:10, padding:'8px 0', borderBottom:'1px solid rgba(255,255,255,.05)' }}>
              <div style=${{ flex:1, minWidth:0 }}>
                <div style=${{ fontWeight:700 }}>${e.seance.nom || 'Séance'}</div>
                <div style=${{ fontSize:10.5, color:'rgba(255,255,255,.4)' }}>
                  ${e.seance.datePrevu ? 'prévue le ' + e.seance.datePrevu + ' · ' : ''}supprimée le ${fmt(e.supprimeLe)}${e.par ? ' par ' + e.par : ''}
                </div>
              </div>
              <button class="btn btn-sm" style=${{ background:'rgba(76,175,80,.12)', border:'1px solid rgba(76,175,80,.4)', color:'#4CAF50', fontWeight:700 }}
                onClick=${() => { onRestaurer(seanceARestaurer(e, seancesActuelles)); retirerDeCorbeille(chemin, e); setListe(l => (l || []).filter(x => x !== e)); }}>↺ Restaurer</button>
            </div>`)}
        </div>
      </div>
    </div>` : null}
  </span>`;
}

// ── IMPORT DE SÉANCES DEPUIS UN FICHIER ────────────────────────────────────────
// Séances préparées hors de l'appli (ex. cycle généré à partir de l'historique du joueur) :
// fichier JSON { format: 'perfhand-seances', joueurId, joueurNom, seances: [...] } (ou un simple tableau).
// Les séances sont AJOUTÉES (rien d'autre n'est touché). Une séance déjà présente (même identifiant) :
//  - pas encore faite → remplacée par la nouvelle version (correction d'un cycle déjà importé) ;
//  - déjà validée par le joueur → jamais modifiée.
// Importer deux fois le même fichier est donc sans danger.
function lireFichierSeances(texte) {
  const t = String(texte || '');
  if (t.startsWith('PK')) throw new Error('c\'est un fichier .zip. Décompresse-le d\'abord, puis choisis un des fichiers .json qu\'il contient.');
  if (t.startsWith('%PDF')) throw new Error('c\'est un PDF. Il faut choisir le fichier .json des séances (pas le PDF).');
  let d;
  try { d = JSON.parse(t.replace(/^\uFEFF/, '')); }
  catch (e) { throw new Error('ce n\'est pas un fichier de séances PerfHand. Choisis un fichier .json préparé pour l\'import.'); }
  const seances = Array.isArray(d) ? d : (d && Array.isArray(d.seances) ? d.seances : null);
  if (!seances) throw new Error('Ce fichier ne contient pas de séances.');
  const type = (!Array.isArray(d) && d.type) || 'muscu';
  const valides = seances.filter(s => s && typeof s === 'object' && s.nom && (type === 'endurance' ? !!(s.type || s.distance || s.duree) : Array.isArray(s.exercices)));
  if (!valides.length) throw new Error('Aucune séance valide dans ce fichier.');
  return { seances: valides, joueurId: !Array.isArray(d) && d.joueurId, joueurNom: !Array.isArray(d) && d.joueurNom, type };
}
function BoutonImportSeances({ player, seancesActuelles, onImporter, type }) {
  const ref = useRef(null);
  const choisir = async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    let lu;
    try { lu = lireFichierSeances(await f.text()); } catch (err) { alert('Import impossible : ' + ((err && err.message) || err)); return; }
    if ((lu.type || 'muscu') !== (type || 'muscu')) {
      alert(lu.type === 'endurance'
        ? 'Ce fichier contient des séances de COURSE / VÉLO.\n\nVa dans l\'onglet « Endurance » de ' + player.name + ', puis clique sur « 📥 Importer des séances ».'
        : 'Ce fichier contient des séances de MUSCULATION.\n\nVa dans l\'onglet « Muscu » de ' + player.name + ', puis clique sur « 📥 Importer des séances ».');
      return;
    }
    if (lu.joueurId && lu.joueurId !== player.id &&
        !confirm('⚠️ Ce fichier a été préparé pour ' + (lu.joueurNom || lu.joueurId) + ', pas pour ' + player.name + '.\n\nL\'importer quand même ?')) return;
    const actuelles = (seancesActuelles || []).filter(Boolean);
    const parId = new Map(actuelles.map(s => [String(s.id), s]));
    const propre = (s, i) => {
      const c = JSON.parse(JSON.stringify(s));
      ['dateFaite', 'rpeReel', 'fatigue', 'notesJoueur'].forEach(k => delete c[k]);
      if (c.id == null) c.id = Date.now() + i;
      if (!c.dateCreation) c.dateCreation = localDateStr();
      return c;
    };
    const ajouts = [], majs = [], faites = [], identiques = [];
    lu.seances.forEach((s, i) => {
      const ex = s.id != null ? parId.get(String(s.id)) : null;
      if (!ex) ajouts.push(propre(s, i));
      else if (ex.dateFaite) faites.push(s);
      else {
        const c = propre(s, i);
        const pareil = JSON.stringify({ ...ex, dateCreation: null, seqNum: null }) === JSON.stringify({ ...ex, ...c, dateCreation: null, seqNum: null });
        if (pareil) identiques.push(s); else majs.push({ ...ex, ...c });
      }
    });
    if (!ajouts.length && !majs.length) {
      alert('Ces ' + lu.seances.length + ' séances sont déjà dans la fiche de ' + player.name + ' : rien à ajouter ni à mettre à jour.' + (faites.length ? '\n(' + faites.length + ' déjà faite(s) : jamais modifiées)' : ''));
      return;
    }
    const lignes = s => s.map(x => '• ' + (x.datePrevu || 'sans date') + ' — ' + x.nom).join('\n');
    let msg = '';
    if (ajouts.length) msg += 'Ajouter ' + ajouts.length + ' séance(s) à ' + player.name + ' :\n' + lignes(ajouts) + '\n\n';
    if (majs.length) msg += 'Mettre à jour ' + majs.length + ' séance(s) déjà importée(s), pas encore faite(s) :\n' + lignes(majs) + '\n\n';
    if (faites.length) msg += faites.length + ' séance(s) déjà faite(s) : pas modifiée(s).\n\n';
    if (!confirm(msg + 'Les autres séances ne sont pas touchées. Continuer ?')) return;
    const idsMaj = new Map(majs.map(m => [String(m.id), m]));
    onImporter([...actuelles.map(s => idsMaj.get(String(s.id)) || s), ...ajouts]);
    alert('✅ ' + player.name + ' : ' + [ajouts.length && ajouts.length + ' séance(s) ajoutée(s)', majs.length && majs.length + ' mise(s) à jour'].filter(Boolean).join(', ') + '.');
  };
  return _h`<span>
    <input ref=${ref} type="file" data-import-seances="1" style=${{ display: 'none' }} onChange=${choisir} />
    <button class="btn btn-sm" onClick=${() => ref.current && ref.current.click()} title="Ajouter des séances depuis un fichier préparé (rien n'est écrasé)"
      style=${{ background: 'rgba(56,189,248,.08)', border: '1px solid rgba(56,189,248,.3)', color: '#38BDF8' }}>📥 Importer des séances</button>
  </span>`;
}
