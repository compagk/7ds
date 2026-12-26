/* The games this site can build characters for. The rules themselves are in ../rules/<id>/ (made by tools/rules),
   the names shown for them are only here ('was': earlier names, still understood in rules files). Kyle chose (December 2026)
   that the names point clearly to each game without saying a trademark. Their trademarks stay in the required credits; anything more needs Paizo's Compatibility License. '7ds' is 7 Deadly Seas, whose own builder is ../../builder/. */
const PAIZO_ORC = 'This product is licensed under the ORC License held in the Library of Congress at TX 9-307-067 and available online at various locations including paizo.com/orclicense, azoralaw.com/orclicense and others. All warranties are disclaimed as set forth therein.';
const RESERVED = 'Reserved Material: the names, places, gods, characters and stories of the publisher’s settings, and all trademarks and art, are reserved by their owners and are not used here. Our own additions to the rules text are released under the same license; if you use them, credit “Plot & Party”.';
export const GAMES = [
  { id: 'dnd5e-2024', name: 'Fifth Edition Dungeons, 2024 rules', short: '5E Dungeons (2024)', was: ['Fifth Edition, 2024 rules', '5e (2024)'], about: 'The one everybody has heard of: delve dungeons, fight dragons, roll a d20. The newest rules, with 12 classes, 9 species and 339 spells.', note: 'Use this with the 2024 Player’s Handbook. Built from its free rules (SRD 5.2.1).', tick: '⚔️' },
  { id: 'dnd5e-2014', name: 'Fifth Edition Dungeons, 2014 rules', short: '5E Dungeons (2014)', was: ['Fifth Edition, 2014 rules', '5e (2014)'], about: 'The famous dungeon game in the version most tables played for ten years: 12 classes, 9 races and 319 spells.', note: 'Use this with the 2014 Player’s Handbook. Built from its free rules (SRD 5.1).', tick: '🐉' },
  { id: 'pf2e', name: 'Find Your Path, 2E fantasy', short: 'Find Your Path 2E', was: ['Second Edition Fantasy', '2e Fantasy'], about: 'The big rival of the dungeons game, now in its second edition: three actions a turn, goblins and alchemists from the start, 16 classes and more than 1,800 feats.', note: 'Use this with Player Core and Player Core 2, the 2023 remaster.', tick: '🛡️',
    credits: `${PAIZO_ORC}\n\nThis product is based on the following Licensed Material: Pathfinder Player Core © 2023 Paizo Inc., and Pathfinder Player Core 2 © 2024 Paizo Inc. The structured text comes from the Pathfinder Second Edition system for Foundry VTT, shortened and rearranged for this builder. This site is not published, endorsed or specifically approved by Paizo.\n\n${RESERVED}` },
  { id: 'sf2e', name: 'Find Your Stars, 2E sci-fi', short: 'Find Your Stars 2E', was: ['Second Edition Sci-Fi', '2e Sci-Fi'], about: 'The space version of Find Your Path, by the same publisher: starships, laser guns and magic, three actions a turn, 10 ancestries and 6 classes.', note: 'Use this with the 2025 science-fantasy Player Core.', tick: '🚀',
    credits: `${PAIZO_ORC}\n\nThis product is based on the following Licensed Material: Starfinder Player Core © 2025 Paizo Inc., and Pathfinder Player Core © 2023 Paizo Inc. The structured text comes from the Pathfinder Second Edition system for Foundry VTT, shortened and rearranged for this builder. This site is not published, endorsed or specifically approved by Paizo.\n\n${RESERVED}` },
  { id: 'fate', name: 'Fate Condensed', short: 'Fate', about: 'The story game with aspects, fate points and plus-and-minus dice, for any world. Your character is a handful of phrases, ten skills and three stunts.', note: 'Quick to make, in about ten minutes.', tick: '🎭' },
  { id: 'cairn2e', name: 'Cairn, second edition', short: 'Cairn', about: 'An old-school game with very few rules and no classes: light, dangerous wandering in a dark wood. Roll a background and what you carry, and go.', note: 'Almost everything can be rolled.', tick: '🌲' },
  { id: 'fitd', name: 'Forged in the Dark: heists', short: 'Forged in the Dark', was: ['Forged in the Dark', 'Scoundrels'], about: 'A crew of scoundrels pulls off heists in a haunted city, with the rules behind Blades in the Dark.', note: 'Rulebook: Blades in the Dark, as far as its free rules go.', tick: '🗝️' },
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
