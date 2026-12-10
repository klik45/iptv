/*
  maj-matchs.js — Télécharge le programme des matchs et crée le fichier matchs.js lu par l'app.

  Source : football-data.org (gratuit, inscription nécessaire pour obtenir une clé).
  La clé n'est JAMAIS écrite dans le code : elle est lue
    - soit dans la variable FOOTBALL_DATA_KEY (utilisé par GitHub, en "secret"),
    - soit dans le fichier cle-football-data.txt à la racine du projet (exclu de Git).

  Lancer :  node outils/maj-matchs.js
*/
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..');
const API = process.env.FOOTBALL_DATA_URL || 'https://api.football-data.org/v4';
// Championnats disponibles gratuitement chez football-data.org
const COMPETITIONS = ['PL', 'FL1', 'SA', 'PD', 'PPL', 'BSA', 'CL'];
const JOURS_A_VENIR = 9; // la source accepte 10 jours maximum par demande

function lireCle() {
  if (process.env.FOOTBALL_DATA_KEY) return process.env.FOOTBALL_DATA_KEY.trim();
  const fichier = path.join(RACINE, 'cle-football-data.txt');
  if (fs.existsSync(fichier)) return fs.readFileSync(fichier, 'utf8').trim();
  return '';
}

function dateISO(d) { return d.toISOString().slice(0, 10); }

function statutFR(s) {
  if (s === 'IN_PLAY' || s === 'PAUSED') return 'EN DIRECT';
  if (s === 'FINISHED') return 'TERMINÉ';
  if (s === 'POSTPONED') return 'REPORTÉ';
  if (s === 'CANCELLED') return 'ANNULÉ';
  return '';
}

async function main() {
  const cle = lireCle();
  if (!cle) {
    console.error('❌ Clé football-data.org introuvable.');
    console.error('   Collez votre clé dans le fichier cle-football-data.txt (à la racine du projet).');
    process.exit(1);
  }

  const debut = new Date(); debut.setDate(debut.getDate() - 1);
  const fin = new Date(); fin.setDate(fin.getDate() + JOURS_A_VENIR - 1);
  const url = `${API}/matches?competitions=${COMPETITIONS.join(',')}&dateFrom=${dateISO(debut)}&dateTo=${dateISO(fin)}`;

  console.log('⏳ Téléchargement du programme des matchs…');
  const reponse = await fetch(url, { headers: { 'X-Auth-Token': cle } });
  if (!reponse.ok) {
    const texte = await reponse.text();
    console.error(`❌ La source a répondu : erreur ${reponse.status}`);
    if (reponse.status === 403 || reponse.status === 400) console.error('   Vérifiez que la clé est correcte.');
    if (reponse.status === 429) console.error('   Trop de demandes : réessayez dans une minute.');
    console.error('   Détail :', texte.slice(0, 300));
    process.exit(1);
  }
  const donnees = await reponse.json();

  const matchs = (donnees.matches || []).map((m) => {
    const ft = (m.score && m.score.fullTime) || {};
    const score = (ft.home !== null && ft.home !== undefined) ? `${ft.home} - ${ft.away}` : '';
    return {
      date: m.utcDate,
      championnat: m.competition && m.competition.code,
      domicile: (m.homeTeam && (m.homeTeam.shortName || m.homeTeam.name)) || 'À définir',
      exterieur: (m.awayTeam && (m.awayTeam.shortName || m.awayTeam.name)) || 'À définir',
      statut: statutFR(m.status),
      score: score
    };
  });

  const contenu = '/* Fichier créé automatiquement par outils/maj-matchs.js — ne pas modifier à la main */\n' +
    'window.MATCHS_DATA = ' + JSON.stringify({ majLe: new Date().toISOString(), matchs }, null, 1) + ';\n';
  fs.writeFileSync(path.join(RACINE, 'matchs.js'), contenu, 'utf8');
  console.log(`✅ ${matchs.length} matchs enregistrés dans matchs.js`);
}

main().catch((e) => { console.error('❌ Erreur :', e.message); process.exit(1); });
