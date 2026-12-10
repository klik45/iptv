/*
  app.js — Le "cerveau" de l'app Ma TV (étape 1 : lecteur de base).

  Fonctionnement :
  - Colonne 1 « Listes » : les listes de chaînes publiques d'iptv-org (français, anglais, italien, lingala, RD Congo, Suisse).
  - Colonne 2 « Catégories » : Info, Sport, Enfants… (calculées à partir de la liste choisie).
  - Colonne 3 « Chaînes » : les chaînes de la catégorie, avec une recherche.
  - OK sur une chaîne = lecture plein écran. ↑/↓ pendant la lecture = chaîne précédente/suivante.

  Écrit en JavaScript ES5 (var, function) pour rester compatible avec les box MAG et les TV un peu anciennes.
*/

(function () {
  function marque(n) { if (window.etape) window.etape(n); }
  try {


  // ------------------------------------------------------------------
  // 1. Les listes de chaînes (projet iptv-org, licence domaine public)
  // ------------------------------------------------------------------
  var BASE = 'https://iptv-org.github.io/iptv/';
  var SOURCES = [
    // Programme des matchs (données : fichier matchs.js, mis à jour automatiquement)
    { id: 'matchs', nom: '⚽ Matchs', type: 'matchs' },
    { id: 'fra', nom: '🇫🇷 Français',  url: BASE + 'languages/fra.m3u' },
    { id: 'eng', nom: '🇬🇧 English',   url: BASE + 'languages/eng.m3u' },
    { id: 'ita', nom: '🇮🇹 Italiano',  url: BASE + 'languages/ita.m3u' },
    // Lingala : chaînes en lingala + chaînes de RD Congo, réunies (sans doublons)
    { id: 'lin', nom: '🇨🇩 Lingala',   url: [BASE + 'languages/lin.m3u', BASE + 'countries/cd.m3u'] },
    { id: 'por', nom: '🇵🇹 Português', url: BASE + 'languages/por.m3u' },
    { id: 'ara', nom: '🇸🇦 Arabe', url: BASE + 'languages/ara.m3u' },
    { id: 'ch',  nom: '🇨🇭 Suisse',    url: BASE + 'countries/ch.m3u' },
    // Free-TV : sélection de chaînes officiellement gratuites, triées par pays
    // (TNT, satellite, YouTube live, Pluto TV, Samsung TV Plus…)
    { id: 'freetv', nom: '🌍 Free-TV', url: 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8' }
  ];

  // Codes des touches : PC, télécommandes Samsung, MAG et Android TV
  var TOUCHES = {
    HAUT: [38], BAS: [40], GAUCHE: [37], DROITE: [39],
    OK: [13],
    RETOUR: [8, 27, 10009, 461, 4],      // Retour arrière, Échap, Samsung, LG, Android
    CHAINE_PLUS: [33, 427], CHAINE_MOINS: [34, 428]
  };

  // ------------------------------------------------------------------
  // 2. L'état de l'app (ce qui est affiché et sélectionné)
  // ------------------------------------------------------------------
  var etat = {
    colonne: 0,              // 0 = Listes, 1 = Catégories, 2 = Chaînes
    curseur: [0, 0, 0],      // position du curseur dans chaque colonne
    sourceActive: -1,        // liste chargée
    chaines: [],             // toutes les chaînes de la liste chargée
    categories: [],          // [{ nom, nombre }]
    filtrees: [],            // chaînes affichées (catégorie + recherche)
    dansRecherche: false,    // la zone de recherche a le focus
    lecture: -1,             // chaîne en cours de lecture (-1 = aucune)
    chargement: false
  };
  marque('a1');
  var cache = {};            // listes déjà téléchargées (évite de recharger)
  var hls = null;            // lecteur hls.js
  var minuterieErreur = null;
  var minuterieBandeau = null;

  // Raccourcis vers les éléments de la page
  function $(id) { return document.getElementById(id); }
  var ulSources = $('liste-sources');
  var ulCategories = $('liste-categories');
  var ulChaines = $('liste-chaines');
  var champRecherche = $('recherche');
  var video = $('video');
  var colonnesHTML = document.querySelectorAll('.colonne');

  // ------------------------------------------------------------------
  // 2 bis. Box MAG : elle possède un objet spécial "gSTB" (son système interne)
  // ------------------------------------------------------------------
  marque('a2');
  // TV Samsung (système Tizen) : elle lit les flux elle-même avec son lecteur vidéo intégré
  var estTizen = /Tizen/i.test(navigator.userAgent);

  var stb = window.gSTB || null;
  var estMAG = !!stb;
  var macAppareil = '';
  if (estMAG) {
    try { stb.InitPlayer(); } catch (e) { /* rien */ }
    try { macAppareil = String(stb.GetDeviceMacAddress() || '').toUpperCase(); } catch (e) { /* rien */ }
    document.documentElement.className += ' mag';
  }

  // Les vieux navigateurs (MAG) n'affichent pas les émojis : on les retire là-bas
  function sansEmoji(html) {
    if (!estMAG) return html;
    return String(html).replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF\u2B50\u2B55\u23E9-\u23FA\uFE0F\u200D]/g, '');
  }

  // Taille du texte proportionnelle à la largeur de l'écran (remplace les unités modernes)
  function ajusterTaille() {
    var largeur = window.innerWidth || document.documentElement.clientWidth || 1280;
    document.documentElement.style.fontSize = Math.max(9, largeur * 0.0125) + 'px';
  }
  marque('a3');
  ajusterTaille();

  // ------------------------------------------------------------------
  // 3. Petite mémoire locale (dernière liste et catégorie choisies)
  // ------------------------------------------------------------------
  function memoriser(cle, valeur) {
    try { localStorage.setItem('matv.' + cle, valeur); } catch (e) { /* pas grave */ }
  }
  function relire(cle) {
    try { return localStorage.getItem('matv.' + cle); } catch (e) { return null; }
  }

  // ------------------------------------------------------------------
  // 4. Affichage
  // ------------------------------------------------------------------
  function echapper(texte) {
    return String(texte).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function afficherMessage(texte) {
    var m = $('message');
    if (!texte) { m.className = 'message cache'; return; }
    m.innerHTML = sansEmoji(texte);
    m.className = 'message';
  }

  // Hauteur d'une ligne de liste en pixels (3.4rem + 0.35rem de marge)
  function hauteurLigne() {
    var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
    return rem * 3.75;
  }

  // N'affiche que les lignes visibles autour du curseur.
  // Important pour la Mi TV Stick : une liste de 2000 chaînes reste fluide.
  function dessinerFenetre(ul, nombre, curseur, choisi, fabriqueLigne) {
    var visibles = Math.max(3, Math.floor(ul.clientHeight / hauteurLigne()));
    var debut = Math.max(0, Math.min(curseur - Math.floor(visibles / 2), nombre - visibles));
    var fin = Math.min(nombre, debut + visibles);
    var html = '';
    for (var i = debut; i < fin; i++) {
      var classes = [];
      if (i === curseur) classes.push('focus');
      if (i === choisi) classes.push('choisi');
      html += '<li data-i="' + i + '" class="' + classes.join(' ') + '">' + fabriqueLigne(i) + '</li>';
    }
    ul.innerHTML = sansEmoji(html);
  }

  function dessinerSources() {
    dessinerFenetre(ulSources, SOURCES.length, etat.curseur[0], etat.sourceActive, function (i) {
      return echapper(SOURCES[i].nom);
    });
  }

  function dessinerCategories() {
    dessinerFenetre(ulCategories, etat.categories.length, etat.curseur[1], etat.curseur[1], function (i) {
      var c = etat.categories[i];
      return '<span class="chaine-nom">' + echapper(c.nom) + '</span><span class="badge">' + c.nombre + '</span>';
    });
  }

  function dessinerChaines() {
    var liste = etat.filtrees;
    var curseur = etat.dansRecherche ? -1 : etat.curseur[2];
    dessinerFenetre(ulChaines, liste.length, Math.max(curseur, 0), etat.lecture, function (i) {
      var ch = liste[i];
      if (ch.estMatch) {
        var ou = ch.diffuseurs.length ? ch.diffuseurs[0] : '';
        return '<span class="chaine-num match-heure">' + ch.heure + '</span>' +
          '<span class="chaine-logo match-drapeau">' + ch.drapeau + '</span>' +
          '<span class="chaine-nom">' + echapper(ch.nom) +
          (ch.score ? ' <b class="match-score">' + echapper(ch.score) + '</b>' : '') + '</span>' +
          (ch.statut === 'EN DIRECT' ? '<span class="badge badge-direct">● DIRECT</span>' : '') +
          (ou ? '<span class="badge badge-diffuseur">📺 ' + echapper(ou) + '</span>' : '');
      }
      var logo = ch.logo
        ? '<img src="' + echapper(ch.logo) + '" onerror="this.style.display=\'none\'">'
        : '';
      var badges = '';
      if (ch.geo) badges += '<span class="badge">🌍 limité</span>';
      if (ch.partiel) badges += '<span class="badge">⏱ pas 24h/24</span>';
      return '<span class="chaine-num">' + (i + 1) + '</span>' +
        '<span class="chaine-logo">' + logo + '</span>' +
        '<span class="chaine-nom">' + echapper(ch.nom) + '</span>' + badges;
    });
    if (curseur < 0) {
      // Pendant la recherche, aucune ligne n'a le focus
      var li = ulChaines.querySelector('li.focus');
      if (li) li.className = li.className.replace('focus', '');
    }
    var mot = (liste[0] && liste[0].estMatch) ? ' match' : ' chaîne';
    $('compteur').innerHTML = liste.length
      ? liste.length + mot + (liste.length > 1 ? 's' : '')
      : (etat.sourceActive >= 0 && !etat.chargement ? 'Rien à afficher' : '');
    if (liste[0] && liste[0].estMatch && window.MATCHS_DATA && window.MATCHS_DATA.majLe) {
      var maj = new Date(window.MATCHS_DATA.majLe);
      $('compteur').innerHTML += ' · programme mis à jour le ' + maj.getDate() + ' ' + MOIS[maj.getMonth()] +
        ' à ' + deuxChiffres(maj.getHours()) + ':' + deuxChiffres(maj.getMinutes());
    }
    var cat = etat.categories[etat.curseur[1]];
    var titre = (SOURCES[etat.sourceActive] && SOURCES[etat.sourceActive].type === 'matchs') ? 'Matchs' : 'Chaînes';
    $('titre-chaines').innerHTML = titre + (cat ? ' · ' + echapper(cat.nom) : '');
  }

  function dessinerColonnes() {
    for (var i = 0; i < colonnesHTML.length; i++) {
      colonnesHTML[i].className = colonnesHTML[i].className.replace(' active', '') +
        (i === etat.colonne ? ' active' : '');
    }
    champRecherche.className = etat.dansRecherche ? 'focus' : '';
  }

  function toutDessiner() {
    dessinerColonnes();
    dessinerSources();
    dessinerCategories();
    dessinerChaines();
  }

  // ------------------------------------------------------------------
  // 5. Chargement d'une liste M3U
  // ------------------------------------------------------------------
  function telecharger(url, siOk, siErreur) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.timeout = 30000;
    xhr.onload = function () {
      if (xhr.status >= 200 && xhr.status < 300) siOk(xhr.responseText);
      else siErreur('Erreur ' + xhr.status);
    };
    xhr.onerror = function () { siErreur('Pas de connexion'); };
    xhr.ontimeout = function () { siErreur('Le serveur met trop de temps à répondre'); };
    xhr.send();
  }

  // Télécharge une ou plusieurs listes l'une après l'autre.
  // Si une des listes échoue, on garde celles qui ont marché.
  function telechargerTout(urls, siOk, siErreur) {
    var textes = [];
    var derniereErreur = '';
    var i = 0;
    function suivante() {
      if (i >= urls.length) {
        if (textes.length) siOk(textes); else siErreur(derniereErreur);
        return;
      }
      telecharger(urls[i++], function (texte) { textes.push(texte); suivante(); },
        function (raison) { derniereErreur = raison; suivante(); });
    }
    suivante();
  }

  function chargerSource(index, categorieVoulue) {
    var source = SOURCES[index];
    etat.sourceActive = index;
    etat.curseur[0] = index;
    memoriser('source', source.id);

    if (source.type === 'matchs') { chargerMatchs(categorieVoulue); return; }

    if (cache[source.id]) {
      appliquerChaines(cache[source.id], categorieVoulue);
      return;
    }
    etat.chargement = true;
    etat.chaines = []; etat.categories = []; etat.filtrees = [];
    toutDessiner();
    afficherMessage('⏳ Chargement de la liste ' + echapper(source.nom) + '…');

    telechargerTout([].concat(source.url), function (textes) {
      etat.chargement = false;
      var chaines = [];
      var dejaVues = {};
      for (var t = 0; t < textes.length; t++) {
        var lot = M3U.analyser(textes[t]);
        for (var c = 0; c < lot.length; c++) {
          if (dejaVues[lot[c].url]) continue;   // même chaîne présente dans deux listes
          dejaVues[lot[c].url] = true;
          chaines.push(lot[c]);
        }
      }
      cache[source.id] = chaines;
      afficherMessage('');
      if (etat.sourceActive === index) appliquerChaines(chaines, categorieVoulue);
    }, function (raison) {
      etat.chargement = false;
      afficherMessage('❌ Impossible de charger la liste ' + echapper(source.nom) +
        '<br><small>' + echapper(raison) + '</small>');
      setTimeout(function () { afficherMessage(''); }, 4000);
      toutDessiner();
    });
  }

  // ------------------------------------------------------------------
  // 5 bis. Programme des matchs
  // ------------------------------------------------------------------
  var JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  function deuxChiffres(n) { return (n < 10 ? '0' : '') + n; }

  function nomDuJour(d) {
    var auj = new Date(); auj.setHours(0, 0, 0, 0);
    var jour = new Date(d.getTime()); jour.setHours(0, 0, 0, 0);
    var ecart = Math.round((jour - auj) / 86400000);
    if (ecart === 0) return "Aujourd'hui";
    if (ecart === 1) return 'Demain';
    if (ecart === -1) return 'Hier';
    return JOURS[d.getDay()] + ' ' + d.getDate() + ' ' + MOIS[d.getMonth()];
  }

  function chargerMatchs(categorieVoulue) {
    var data = window.MATCHS_DATA;
    if (!data || !data.matchs) {
      etat.chaines = []; etat.categories = []; etat.filtrees = [];
      toutDessiner();
      afficherMessage('⚽ Le programme des matchs n\'est pas encore disponible.' +
        '<br><small>Il apparaîtra après la première mise à jour automatique.</small>');
      setTimeout(function () { afficherMessage(''); }, 5000);
      return;
    }
    var config = window.CHAMPIONNATS || {};
    var hier = new Date(); hier.setHours(0, 0, 0, 0); hier.setDate(hier.getDate() - 1);
    var liste = [];
    for (var i = 0; i < data.matchs.length; i++) {
      var m = data.matchs[i];
      var d = new Date(m.date);
      if (d < hier) continue; // on n'affiche pas les vieux matchs
      var champ = config[m.championnat] || { nom: m.championnat, drapeau: '⚽', diffuseurs: [] };
      liste.push({
        estMatch: true,
        date: d,
        heure: deuxChiffres(d.getHours()) + ':' + deuxChiffres(d.getMinutes()),
        nom: m.domicile + ' – ' + m.exterieur,
        championnat: champ.nom,
        drapeau: champ.drapeau,
        diffuseurs: champ.diffuseurs || [],
        statut: m.statut || '',
        score: m.score || '',
        categories: [nomDuJour(d), champ.nom],
        logo: '', geo: false, partiel: false, url: ''
      });
    }
    liste.sort(function (a, b) { return a.date - b.date; });

    // Catégories : d'abord les jours (dans l'ordre), puis les championnats
    var jours = [], champs = [];
    for (var j = 0; j < liste.length; j++) {
      if (jours.indexOf(liste[j].categories[0]) < 0) jours.push(liste[j].categories[0]);
      if (champs.indexOf(liste[j].categories[1]) < 0) champs.push(liste[j].categories[1]);
    }
    etat.ordreCategories = jours.concat(champs);
    appliquerChaines(liste, categorieVoulue || "Aujourd'hui", true);
  }

  function montrerMatch(m) {
    var ou = m.diffuseurs.length ? m.diffuseurs.join(' · ') : 'diffuseur à vérifier';
    afficherMessage('<div style="font-size:1rem;color:#8b949e">' + m.drapeau + ' ' + echapper(m.championnat) +
      ' · ' + echapper(nomDuJour(m.date)) + ' à ' + m.heure + '</div>' +
      '<div style="font-size:1.8rem;font-weight:bold;margin:0.6rem 0">' + echapper(m.nom) +
      (m.score ? ' <span style="color:#79c0ff">' + echapper(m.score) + '</span>' : '') + '</div>' +
      '<div>📺 Où regarder : <b>' + echapper(ou) + '</b></div>' +
      '<div style="font-size:0.9rem;color:#8b949e;margin-top:0.6rem">Diffuseur habituel en Suisse, à confirmer selon le match · Retour pour fermer</div>');
    etat.messageMatch = true;
  }

  // Calcule les catégories et leur nombre de chaînes
  function appliquerChaines(chaines, categorieVoulue, garderOrdre) {
    etat.chaines = chaines;
    var compte = {};
    var noms = [];
    for (var i = 0; i < chaines.length; i++) {
      for (var c = 0; c < chaines[i].categories.length; c++) {
        var nom = chaines[i].categories[c];
        if (!compte[nom]) { compte[nom] = 0; noms.push(nom); }
        compte[nom]++;
      }
    }
    if (garderOrdre && etat.ordreCategories) {
      noms = etat.ordreCategories.slice(0);
    } else noms.sort(function (a, b) {
      if (a === 'Autres') return 1;
      if (b === 'Autres') return -1;
      return a.localeCompare(b, 'fr');
    });
    etat.categories = [{ nom: garderOrdre ? 'Tous les matchs' : 'Toutes', nombre: chaines.length }];
    for (var n = 0; n < noms.length; n++) etat.categories.push({ nom: noms[n], nombre: compte[noms[n]] });

    etat.curseur[1] = 0;
    for (var k = 0; k < etat.categories.length; k++) {
      if (etat.categories[k].nom === categorieVoulue) etat.curseur[1] = k;
    }
    filtrer();
  }

  // Applique catégorie + recherche
  function filtrer() {
    var cat = etat.categories[etat.curseur[1]];
    var texte = champRecherche.value.trim().toLowerCase();
    var resultat = [];
    for (var i = 0; i < etat.chaines.length; i++) {
      var ch = etat.chaines[i];
      if (cat && etat.curseur[1] > 0 && ch.categories.indexOf(cat.nom) < 0) continue;
      if (texte && ch.nom.toLowerCase().indexOf(texte) < 0) continue;
      resultat.push(ch);
    }
    etat.filtrees = resultat;
    etat.curseur[2] = 0;
    if (cat) memoriser('categorie', cat.nom);
    toutDessiner();
  }

  // ------------------------------------------------------------------
  // 6. Lecteur vidéo
  // ------------------------------------------------------------------
  function arreterFlux() {
    clearTimeout(minuterieErreur);
    if (estMAG) {
      clearTimeout(minuterieEssai);
      essaisMAG = [];
      try { stb.Stop(); } catch (e) { /* rien */ }
      return;
    }
    if (hls) { hls.destroy(); hls = null; }
    video.removeAttribute('src');
    try { video.load(); } catch (e) { /* rien */ }
  }

  function afficherEtatLecteur(texte) {
    var el = $('lecteur-etat');
    if (!texte) { el.className = 'lecteur-etat cache'; return; }
    el.innerHTML = sansEmoji(texte);
    el.className = 'lecteur-etat';
  }

  function montrerBandeau() {
    var ch = etat.filtrees[etat.lecture];
    if (!ch) return;
    $('bandeau-nom').innerHTML = (etat.lecture + 1) + '. ' + echapper(ch.nom);
    $('bandeau-info').innerHTML = echapper(ch.categories.join(' · ')) +
      (ch.geo ? ' · peut être bloquée selon le pays' : '');
    var logo = $('bandeau-logo');
    logo.onerror = function () { logo.style.display = 'none'; };
    if (ch.logo) { logo.style.display = ''; logo.src = ch.logo; } else { logo.style.display = 'none'; }
    $('bandeau').className = 'bandeau ligne';
    clearTimeout(minuterieBandeau);
    minuterieBandeau = setTimeout(function () { $('bandeau').className = 'bandeau ligne cache'; }, 5000);
  }

  function signalerErreur() {
    clearTimeout(minuterieErreur);
    var ch = etat.filtrees[etat.lecture];
    var raison = 'Cette chaîne ne répond pas pour le moment.';
    if (ch && !estMAG && !estTizen && location.protocol === 'https:' && ch.url.indexOf('http:') === 0) {
      raison = 'Cette chaîne utilise une adresse non sécurisée (http) que le navigateur bloque.<br>' +
        'Elle fonctionnera dans l\'app Android TV.';
    } else if (ch && ch.geo) {
      raison = 'Cette chaîne est réservée à certains pays.';
    }
    afficherEtatLecteur('😕 ' + raison + '<br><small>↑ ↓ pour changer de chaîne · Retour pour la liste</small>');
  }

  function lancer(index) {
    var ch = etat.filtrees[index];
    if (!ch) return;
    if (ch.estMatch) { montrerMatch(ch); return; }
    etat.lecture = index;
    etat.curseur[2] = index;
    $('lecteur').className = 'lecteur';
    arreterFlux();
    afficherEtatLecteur('⏳ Chargement de ' + echapper(ch.nom) + '…');
    montrerBandeau();

    // Si rien ne démarre après 20 secondes, on prévient
    minuterieErreur = setTimeout(signalerErreur, 20000);

    if (estMAG) {
      // La MAG lit la vidéo avec son propre lecteur, affiché SOUS la page
      if (document.documentElement.className.indexOf('mag-lecture') < 0) {
        document.documentElement.className += ' mag-lecture';
      }
      try { stb.SetPIG(1, 0, 0, 0); } catch (e) { /* plein écran */ }
      clearTimeout(minuterieErreur);
      // La MAG essaie plusieurs façons de lire le flux, l'une après l'autre
      essaisMAG = preparerEssaisMAG(ch.url);
      essaiMAG = 0;
      essaiSuivantMAG();
      return;
    }

    var estHLS = /\.m3u8/i.test(ch.url);
    if (estHLS && window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls({ maxBufferLength: 20, enableWorker: true });
      hls.loadSource(ch.url);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, function () { jouer(); });
      hls.on(window.Hls.Events.ERROR, function (evt, data) {
        if (data && data.fatal) signalerErreur();
      });
    } else {
      // Lecture directe (TV Samsung, Safari et box savent lire les flux en direct seuls)
      video.src = ch.url;
      jouer();
    }
  }

  function jouer() {
    if (!video) return;
    var promesse = video.play();
    if (promesse && promesse['catch']) promesse['catch'](function () { /* lecture auto refusée */ });
  }

  // Messages envoyés par le lecteur de la MAG : 4 = la vidéo démarre, 5 = erreur, 1 = fin du flux
  // ---- Lecture sur MAG : plusieurs essais avant d'abandonner ----
  // "auto" et "ffmpeg" sont deux moteurs de lecture de la MAG.
  // Les vieilles MAG gèrent mal certaines adresses sécurisées (https) : on retente alors en http.
  var essaisMAG = [];
  var essaiMAG = 0;
  var minuterieEssai = null;
  var dernierLancement = 0;

  function preparerEssaisMAG(url) {
    var liste = ['auto ' + url, 'ffmpeg ' + url];
    if (url.indexOf('https://') === 0) {
      var enHttp = 'http://' + url.substring(8);
      liste.push('ffmpeg ' + enHttp);
      liste.push('auto ' + enHttp);
    }
    return liste;
  }

  function essaiSuivantMAG() {
    clearTimeout(minuterieEssai);
    if (etat.lecture < 0) return;
    if (essaiMAG >= essaisMAG.length) { signalerErreur(); return; }
    var commande = essaisMAG[essaiMAG];
    essaiMAG++;
    var ch = etat.filtrees[etat.lecture];
    afficherEtatLecteur('Chargement de ' + echapper(ch ? ch.nom : '') + '…' +
      '<br><small>essai ' + essaiMAG + ' sur ' + essaisMAG.length + '</small>');
    try { stb.Stop(); } catch (e) { /* rien */ }
    dernierLancement = new Date().getTime();
    try { stb.Play(commande); } catch (e) { essaiSuivantMAG(); return; }
    // Sans réponse après 9 secondes : essai suivant
    minuterieEssai = setTimeout(essaiSuivantMAG, 9000);
  }

  window.stbEvent = {
    onEvent: function (code) {
      code = parseInt(code, 10);
      if (code === 4) { clearTimeout(minuterieErreur); clearTimeout(minuterieEssai); afficherEtatLecteur(''); }
      else if ((code === 5 || code === 1) && etat.lecture >= 0) {
        // On ignore les messages dus à l'arrêt de l'essai précédent
        if (new Date().getTime() - dernierLancement < 800) return;
        essaiSuivantMAG();
      }
    },
    event: 0
  };

  // La MAG 254 ne connaît pas la balise <video> : elle n'existe alors pas (null)
  if (video) {
    video.addEventListener('playing', function () {
      clearTimeout(minuterieErreur);
      afficherEtatLecteur('');
    });
    video.addEventListener('error', function () {
      if (etat.lecture >= 0 && !hls) signalerErreur();
    });
  }

  function fermerLecteur() {
    arreterFlux();
    document.documentElement.className = document.documentElement.className.replace(' mag-lecture', '');
    $('lecteur').className = 'lecteur cache';
    $('bandeau').className = 'bandeau ligne cache';
    afficherEtatLecteur('');
    etat.colonne = 2;
    toutDessiner();
  }

  function changerChaine(sens) {
    var total = etat.filtrees.length;
    if (!total) return;
    lancer((etat.lecture + sens + total) % total);
  }

  // ------------------------------------------------------------------
  // 7. Télécommande / clavier
  // ------------------------------------------------------------------
  function est(code, nom) { return TOUCHES[nom].indexOf(code) >= 0; }

  function longueurColonne(col) {
    if (col === 0) return SOURCES.length;
    if (col === 1) return etat.categories.length;
    return etat.filtrees.length;
  }

  function deplacer(sens) {
    var col = etat.colonne;
    var total = longueurColonne(col);
    if (!total) return;
    var nouveau = etat.curseur[col] + sens;

    // Tout en haut des chaînes : on remonte dans la recherche
    if (col === 2 && nouveau < 0) { entrerRecherche(); return; }
    nouveau = Math.max(0, Math.min(total - 1, nouveau));
    etat.curseur[col] = nouveau;

    // Changer de catégorie met à jour les chaînes tout de suite
    if (col === 1) { filtrer(); return; }
    toutDessiner();
  }

  function valider() {
    if (etat.colonne === 0) {
      chargerSource(etat.curseur[0]);
      etat.colonne = 1;
      toutDessiner();
    } else if (etat.colonne === 1) {
      etat.colonne = 2;
      toutDessiner();
    } else {
      lancer(etat.curseur[2]);
    }
  }

  function entrerRecherche() {
    etat.dansRecherche = true;
    champRecherche.focus();
    toutDessiner();
  }

  function sortirRecherche() {
    etat.dansRecherche = false;
    champRecherche.blur();
    toutDessiner();
  }

  document.addEventListener('keydown', function (e) {
    var code = e.keyCode;
    var lecteurOuvert = $('lecteur').className.indexOf('cache') < 0;

    // --- Pendant la lecture ---
    if (lecteurOuvert) {
      if (est(code, 'RETOUR')) { e.preventDefault(); fermerLecteur(); }
      else if (est(code, 'HAUT') || est(code, 'CHAINE_PLUS')) { e.preventDefault(); changerChaine(-1); }
      else if (est(code, 'BAS') || est(code, 'CHAINE_MOINS')) { e.preventDefault(); changerChaine(1); }
      else if (est(code, 'OK') || est(code, 'GAUCHE') || est(code, 'DROITE')) { e.preventDefault(); montrerBandeau(); }
      return;
    }

    // --- Fiche d'un match ouverte : Retour ou OK la ferme ---
    if (etat.messageMatch) {
      if (est(code, 'RETOUR') || est(code, 'OK')) {
        e.preventDefault();
        etat.messageMatch = false;
        afficherMessage('');
      }
      return;
    }

    // --- Dans la zone de recherche : on laisse taper le texte ---
    if (etat.dansRecherche) {
      if (est(code, 'BAS') || est(code, 'OK')) {
        e.preventDefault();
        sortirRecherche();
        etat.colonne = 2;
        toutDessiner();
      } else if (code === 27 || code === 10009) {
        e.preventDefault();
        sortirRecherche();
      }
      return;
    }

    // --- Navigation dans les colonnes ---
    if (est(code, 'HAUT')) { e.preventDefault(); deplacer(-1); }
    else if (est(code, 'BAS')) { e.preventDefault(); deplacer(1); }
    else if (est(code, 'GAUCHE')) {
      e.preventDefault();
      if (etat.colonne > 0) { etat.colonne--; toutDessiner(); }
    }
    else if (est(code, 'DROITE')) {
      e.preventDefault();
      if (etat.colonne === 0) valider();
      else if (etat.colonne === 1) { etat.colonne = 2; toutDessiner(); }
    }
    else if (est(code, 'OK')) { e.preventDefault(); valider(); }
    else if (est(code, 'RETOUR')) {
      e.preventDefault();
      if (etat.colonne > 0) { etat.colonne--; toutDessiner(); }
      else if (estTizen) {
        // Tout à gauche, Retour ferme l'app Samsung
        try { window.tizen.application.getCurrentApplication().exit(); } catch (err) { /* rien */ }
      }
    }
  });

  champRecherche.addEventListener('input', filtrer);
  champRecherche.addEventListener('focus', function () {
    if (!etat.dansRecherche) { etat.dansRecherche = true; dessinerColonnes(); }
  });

  // ------------------------------------------------------------------
  // 8. Souris (pour le PC) : clic et molette
  // ------------------------------------------------------------------
  marque('a4');
  function clicSurListe(ul, col) {
    ul.addEventListener('click', function (e) {
      var li = e.target;
      while (li && li.tagName !== 'LI') li = li.parentNode;
      if (!li) return;
      if (etat.dansRecherche) sortirRecherche();
      etat.colonne = col;
      etat.curseur[col] = parseInt(li.getAttribute('data-i'), 10);
      if (col === 1) { filtrer(); return; }
      valider();
    });
    ul.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (etat.dansRecherche) sortirRecherche();
      etat.colonne = col;
      deplacer(e.deltaY > 0 ? 3 : -3);
    });
  }
  marque('a5');
  clicSurListe(ulSources, 0);
  clicSurListe(ulCategories, 1);
  clicSurListe(ulChaines, 2);
  $('lecteur').addEventListener('dblclick', fermerLecteur);

  // ------------------------------------------------------------------
  // 9. Horloge et démarrage
  // ------------------------------------------------------------------
  function majHorloge() {
    var d = new Date();
    var h = d.getHours(), m = d.getMinutes();
    $('horloge').innerHTML = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }
  marque('demarrage app');
  majHorloge();
  setInterval(majHorloge, 20000);

  marque('a6');
  window.addEventListener('resize', function () { ajusterTaille(); toutDessiner(); });

  if (estMAG) {
    $('appareil').innerHTML = 'MAG ' + echapper(macAppareil);
    var logo = document.querySelector('.logo');
    if (logo) logo.innerHTML = 'Ma TV <span style="font-size:0.9rem;color:#8b949e">v9 MAG</span>';
    champRecherche.setAttribute('placeholder', 'Rechercher...');
  }

  // Au démarrage : on recharge la dernière liste utilisée (français par défaut)
  marque('a7');
  var derniere = relire('source');
  var indexDepart = 1; // Français par défaut
  for (var s = 0; s < SOURCES.length; s++) if (SOURCES[s].id === derniere) indexDepart = s;
  etat.colonne = 2;
  marque('a8');
  chargerSource(indexDepart, relire('categorie'));
  marque('a9');
  toutDessiner();

  // Pour les tests automatiques
  if (estTizen) $('appareil').innerHTML = 'Samsung';
  window.MaTV = { etat: etat, SOURCES: SOURCES, estMAG: estMAG, estTizen: estTizen, mac: macAppareil };
  } catch (e) {
    // Affiche l'erreur à l'écran (la MAG ne la montre pas d'elle-même)
    var zone = document.getElementById('etapes');
    if (zone) zone.innerHTML += ' > ERREUR : ' + (e && e.message) + ' (ligne ' + (e && (e.line || e.lineNumber)) + ')';
  }
})();
