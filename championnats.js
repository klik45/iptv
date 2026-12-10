/*
  championnats.js — Les championnats suivis et OÙ les regarder en Suisse.

  "diffuseurs" = diffuseur habituel en Suisse (saison 2026-27). Les droits changent :
  si un diffuseur change, il suffit de modifier le texte ici, rien d'autre.
  Les codes (PL, FL1…) sont ceux de la source de données football-data.org.
*/
window.CHAMPIONNATS = {
  SSL: { nom: 'Super League',     drapeau: '🇨🇭', diffuseurs: ['blue Sport'] },
  PL:  { nom: 'Premier League',   drapeau: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', diffuseurs: ['blue Sport (Canal+)'] },
  FL1: { nom: 'Ligue 1',          drapeau: '🇫🇷', diffuseurs: ['DAZN'] },
  SA:  { nom: 'Serie A',          drapeau: '🇮🇹', diffuseurs: ['DAZN', 'blue Sport'] },
  PD:  { nom: 'LaLiga',           drapeau: '🇪🇸', diffuseurs: ['blue Sport'] },
  PPL: { nom: 'Liga Portugal',    drapeau: '🇵🇹', diffuseurs: ['DAZN'] },
  BSA: { nom: 'Brasileirão',      drapeau: '🇧🇷', diffuseurs: ['DAZN (certains matchs)'] },
  SPL: { nom: 'Saudi Pro League', drapeau: '🇸🇦', diffuseurs: ['DAZN'] },
  CL:  { nom: 'Ligue des champions', drapeau: '⭐', diffuseurs: ['blue Sport'] }
};
