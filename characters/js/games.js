/* The games this site can build characters for. The rules themselves are in ../rules/<id>/ (made by tools/rules),
   the names shown for them are only here. Kyle chose (December 2026) that the two Paizo games keep neutral names, with a hint
   at the rulebook. Their trademarks stay in the required credits; anything more needs Paizo's Compatibility License. '7ds' is 7 Deadly Seas, whose own builder is ../../builder/. */
const PAIZO_ORC = 'This product is licensed under the ORC License held in the Library of Congress at TX 9-307-067 and available online at various locations including paizo.com/orclicense, azoralaw.com/orclicense and others. All warranties are disclaimed as set forth therein.';
const RESERVED = 'Reserved Material: the names, places, gods, characters and stories of the publisher’s settings, and all trademarks and art, are reserved by their owners and are not used here. Our own additions to the rules text are released under the same license; if you use them, credit “Plot & Party”.';
export const GAMES = [
  { id: 'dnd5e-2024', name: 'Fifth Edition, 2024 rules', short: '5e (2024)', about: 'D20 fantasy with the newest free fifth edition rules: 12 classes, 9 species, 339 spells.', note: 'Rulebook: the 2024 Player’s Handbook, as far as its free rules go (SRD 5.2.1).', tick: '⚔️' },
  { id: 'dnd5e-2014', name: 'Fifth Edition, 2014 rules', short: '5e (2014)', about: 'The fifth edition rules most tables have played for ten years: 12 classes, 9 races, 319 spells.', note: 'Rulebook: the 2014 Player’s Handbook, as far as its free rules go (SRD 5.1).', tick: '🐉' },
  { id: 'pf2e', name: 'Second Edition Fantasy', short: '2e Fantasy', about: 'The remastered three-action fantasy game: 16 ancestries, 16 classes and more than 1,800 feats.', note: 'Rulebooks: Player Core and Player Core 2, the 2023 remaster with three actions a turn.', tick: '🛡️',
    credits: `${PAIZO_ORC}\n\nThis product is based on the following Licensed Material: Pathfinder Player Core © 2023 Paizo Inc., and Pathfinder Player Core 2 © 2024 Paizo Inc. The structured text comes from the Pathfinder Second Edition system for Foundry VTT, shortened and rearranged for this builder. This site is not published, endorsed or specifically approved by Paizo.\n\n${RESERVED}` },
  { id: 'sf2e', name: 'Second Edition Sci-Fi', short: '2e Sci-Fi', about: 'The three-action game among the stars: 10 ancestries, 6 classes, guns, armor and spells.', note: 'Rulebook: the 2025 science-fantasy Player Core, from the same family as 2e Fantasy.', tick: '🚀',
    credits: `${PAIZO_ORC}\n\nThis product is based on the following Licensed Material: Starfinder Player Core © 2025 Paizo Inc., and Pathfinder Player Core © 2023 Paizo Inc. The structured text comes from the Pathfinder Second Edition system for Foundry VTT, shortened and rearranged for this builder. This site is not published, endorsed or specifically approved by Paizo.\n\n${RESERVED}` },
  { id: 'fate', name: 'Fate Condensed', short: 'Fate', about: 'Story first, for any world. Your character is a handful of phrases, ten skills and three stunts.', note: 'Quick to make, in about ten minutes.', tick: '🎭' },
  { id: 'cairn2e', name: 'Cairn, second edition', short: 'Cairn', about: 'Light, dangerous wandering in a dark wood. Roll a background and what you carry, and go.', note: 'Almost everything can be rolled.', tick: '🌲' },
  { id: 'fitd', name: 'Forged in the Dark', short: 'Scoundrels', about: 'Daring scoundrels and their jobs, with the rules behind Blades in the Dark.', note: 'Rulebook: Blades in the Dark, as far as its free rules go.', tick: '🗝️' },
];
export const SEAS = { id: '7ds', name: '7 Deadly Seas', short: '7 Deadly Seas', about: 'Sailors, disciplines and Godshards of the Dawning Sea, in the builder made for that adventure.', note: 'Its own design, with its own sheet.', tick: '⚓' };
export const gameById = id => id === '7ds' ? SEAS : GAMES.find(g => g.id === id) || null;

/* A campaign's game: settings.game is a built-in id, 'own:<uuid>' for a GM's rules file, or missing for 7 Deadly
   Seas (every campaign made before other games existed). */
export const campGame = c => c?.settings?.game || '7ds';
export const isSeas = c => campGame(c) === '7ds';
export const charGame = c => c?.system || '7ds';
export const sheetUrl = (system, id, opts = {}) => {
  const p = new URLSearchParams(); if (opts.embed) p.set('embed', '1'); if (opts.campaign) p.set('campaign', opts.campaign); if (id) p.set('char', id); if (opts.fresh) { p.set('new', '1'); if (system && system !== '7ds') { p.set('game', system); if (opts.level) p.set('level', opts.level); } }
  return (system === '7ds' || !system ? '../builder/' : '../characters/') + (p.size ? '?' + p : '') + (opts.tab ? '#' + opts.tab : '');
};
