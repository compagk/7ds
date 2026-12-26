/* The games this site can build characters for. The rules themselves are in ../rules/<id>/ (made by tools/rules),
   the names shown for them are only here ('was': earlier names, still understood in rules files). Kyle asked (December 2026) for names and
   hints that can stay if the site becomes a paid service: no publisher's trademark and no play on one, no book titles and no
   comparison with another game. Paizo's marks need a commercial license in anything paid, so they appear only in the
   credits the ORC License requires. "Compatible with fifth edition" and "5E" are the words the SRD itself allows. Fate, Cairn
   and Forged in the Dark are the names their own licenses use for the rules. See ../README.md. '7ds' is 7 Deadly Seas, whose own builder is ../../builder/. */
const PAIZO_ORC = 'This product is licensed under the ORC License held in the Library of Congress at TX 9-307-067 and available online at various locations including paizo.com/orclicense, azoralaw.com/orclicense and others. All warranties are disclaimed as set forth therein.';
const RESERVED = 'Reserved Material: the names, places, gods, characters and stories of the publisher’s settings, and all trademarks and art, are reserved by their owners and are not used here. Our own additions to the rules text are released under the same license; if you use them, credit “Plot & Party”.';
export const GAMES = [
  { id: 'dnd5e-2024', name: 'Fifth Edition (5E), 2024 rules', short: '5E (2024)', was: ['Fifth Edition Dungeons, 2024 rules', '5E Dungeons (2024)', 'Fifth Edition, 2024 rules'], about: 'The classic d20 fantasy game, in its newest version: a fighter, a wizard, a rogue and a cleric walk into a dungeon. 12 classes, 9 species and 339 spells.', note: 'Compatible with fifth edition. Built from the free 2024 rules (SRD 5.2.1).', tick: '⚔️' },
  { id: 'dnd5e-2014', name: 'Fifth Edition (5E), 2014 rules', short: '5E (2014)', was: ['Fifth Edition Dungeons, 2014 rules', '5E Dungeons (2014)', 'Fifth Edition, 2014 rules'], about: 'The classic d20 fantasy game, in the version most tables played for ten years: 12 classes, 9 races and 319 spells.', note: 'Compatible with fifth edition. Built from the free 2014 rules (SRD 5.1).', tick: '🐉' },
  { id: 'pf2e', name: 'Three-Action Fantasy, 2E', short: '3-Action Fantasy', was: ['Find Your Path, 2E fantasy', 'Find Your Path 2E', 'Second Edition Fantasy', '2e Fantasy'], about: 'The d20 game where every turn is three actions and there is a feat for everything. Pick an ancestry, a background and a class, from alchemist and champion to swashbuckler and witch. 16 classes and more than 1,800 feats.', note: 'Second edition, with the remastered rules of 2023.', tick: '🛡️',
    credits: `${PAIZO_ORC}\n\nThis product is based on the following Licensed Material: Pathfinder Player Core © 2023 Paizo Inc., and Pathfinder Player Core 2 © 2024 Paizo Inc. The structured text comes from the Pathfinder Second Edition system for Foundry VTT, shortened and rearranged for this builder. This site is not published, endorsed or specifically approved by Paizo.\n\n${RESERVED}` },
  { id: 'sf2e', name: 'Three-Action Sci-Fi, 2E', short: '3-Action Sci-Fi', was: ['Find Your Stars, 2E sci-fi', 'Find Your Stars 2E', 'Second Edition Sci-Fi', '2e Sci-Fi'], about: 'Three actions a turn again, now among the stars with laser guns, powered armor and magic. Play an envoy, mystic, operative, solarian, soldier or witchwarper.', note: 'Second edition, with the rules of 2025. Works like Three-Action Fantasy.', tick: '🚀',
    credits: `${PAIZO_ORC}\n\nThis product is based on the following Licensed Material: Starfinder Player Core © 2025 Paizo Inc., and Pathfinder Player Core © 2023 Paizo Inc. The structured text comes from the Pathfinder Second Edition system for Foundry VTT, shortened and rearranged for this builder. This site is not published, endorsed or specifically approved by Paizo.\n\n${RESERVED}` },
  { id: 'fate', name: 'Fate Condensed', short: 'Fate', about: 'The story game with aspects, fate points and plus-and-minus dice, for any world. Your character is a handful of phrases, ten skills and three stunts.', note: 'Quick to make, in about ten minutes.', mark: 'Fate™ is a trademark of Evil Hat Productions, LLC.', tick: '🎭' },
  { id: 'cairn2e', name: 'Cairn, second edition', short: 'Cairn', about: 'An old-school game with very few rules and no classes: light, dangerous wandering in a dark wood. Roll a background and what you carry, and go.', note: 'Almost everything can be rolled.', tick: '🌲' },
  { id: 'fitd', name: 'Forged in the Dark: heists', short: 'Forged in the Dark', was: ['Forged in the Dark', 'Scoundrels'], about: 'A crew of scoundrels pulls off heists in a haunted city: pick a playbook, take stress, start clocks and flash back to the plan.', note: 'Built from the free Forged in the Dark rules.', mark: 'Blades in the Dark™ is a trademark of One Seven Design.', tick: '🗝️' },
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
