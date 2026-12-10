/*
  m3u.js — Lecture des listes de chaînes au format M3U.

  Un fichier M3U ressemble à ceci :
    #EXTM3U
    #EXTINF:-1 tvg-id="France24.fr" tvg-logo="https://.../logo.png" group-title="News",France 24 (1080p)
    https://adresse-du-flux/video.m3u8

  Chaque chaîne = une ligne #EXTINF (nom, logo, catégorie) suivie de la ligne avec l'adresse du flux.
  Écrit en JavaScript "ancien" (ES5) exprès, pour fonctionner aussi sur les vieux navigateurs des box MAG et TV.
*/

var M3U = (function () {

  // Traduction des catégories d'iptv-org en français
  var TRADUCTIONS = {
    'animation': 'Animation', 'auto': 'Auto', 'business': 'Économie', 'classic': 'Classiques',
    'comedy': 'Humour', 'cooking': 'Cuisine', 'culture': 'Culture', 'documentary': 'Documentaires',
    'education': 'Éducation', 'entertainment': 'Divertissement', 'family': 'Famille',
    'general': 'Général', 'kids': 'Enfants', 'legislative': 'Politique', 'lifestyle': 'Art de vivre',
    'movies': 'Films', 'music': 'Musique', 'news': 'Info', 'outdoor': 'Plein air', 'relax': 'Détente',
    'religious': 'Religion', 'science': 'Science', 'series': 'Séries', 'shop': 'Shopping',
    'sports': 'Sport', 'travel': 'Voyage', 'weather': 'Météo', 'undefined': 'Autres', 'public': 'Public',
    'interactive': 'Interactif', 'xxx': null // jamais affiché
  };

  function traduireCategorie(nom) {
    var cle = String(nom || '').trim().toLowerCase();
    if (!cle) return 'Autres';
    if (TRADUCTIONS.hasOwnProperty(cle)) return TRADUCTIONS[cle];
    return nom.charAt(0).toUpperCase() + nom.slice(1);
  }

  // Lit les attributs du type cle="valeur"
  function lireAttributs(ligne) {
    var attrs = {};
    var re = /([\w-]+)="([^"]*)"/g;
    var m;
    while ((m = re.exec(ligne)) !== null) {
      attrs[m[1].toLowerCase()] = m[2];
    }
    return attrs;
  }

  // Le nom de la chaîne est après la virgule qui suit le dernier attribut
  function lireNom(ligne) {
    var dernierGuillemet = ligne.lastIndexOf('"');
    var debut = dernierGuillemet >= 0 ? dernierGuillemet + 1 : ligne.indexOf(':') + 1;
    var virgule = ligne.indexOf(',', debut);
    if (virgule < 0) return '';
    return ligne.substring(virgule + 1).trim();
  }

  // Nettoie le nom : retire "(1080p)", repère [Geo-blocked] et [Not 24/7]
  function nettoyerNom(nomBrut) {
    var info = { nom: nomBrut, geo: false, partiel: false };
    if (/\[geo-blocked\]/i.test(nomBrut)) info.geo = true;
    if (/\[not 24\/7\]/i.test(nomBrut)) info.partiel = true;
    info.nom = nomBrut
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\(\s*\d{3,4}p\s*\)/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return info;
  }

  function analyser(texte) {
    var lignes = String(texte || '').split(/\r?\n/);
    var chaines = [];
    var enCours = null;

    for (var i = 0; i < lignes.length; i++) {
      var ligne = lignes[i].trim();
      if (!ligne) continue;

      if (ligne.indexOf('#EXTINF') === 0) {
        var attrs = lireAttributs(ligne);
        var infoNom = nettoyerNom(lireNom(ligne) || attrs['tvg-name'] || '');
        var groupes = String(attrs['group-title'] || '').split(';');
        var categories = [];
        var adulte = false;
        for (var g = 0; g < groupes.length; g++) {
          var cat = traduireCategorie(groupes[g]);
          if (cat === null) { adulte = true; continue; }
          if (categories.indexOf(cat) < 0) categories.push(cat);
        }
        if (!categories.length) categories.push('Autres');
        enCours = adulte ? null : {
          id: attrs['tvg-id'] || '',
          nom: infoNom.nom || 'Sans nom',
          logo: attrs['tvg-logo'] || '',
          categories: categories,
          geo: infoNom.geo,
          partiel: infoNom.partiel,
          url: ''
        };
      } else if (ligne.charAt(0) === '#') {
        continue; // autres lignes techniques ignorées
      } else if (enCours) {
        enCours.url = ligne;
        chaines.push(enCours);
        enCours = null;
      }
    }
    return chaines;
  }

  return { analyser: analyser, traduireCategorie: traduireCategorie };
})();

// Permet de tester ce fichier avec Node.js (sans effet dans le navigateur)
if (typeof module !== 'undefined') module.exports = M3U;
