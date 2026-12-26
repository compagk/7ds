# Characters for any game

`/characters/` builds and plays characters for every game except 7 Deadly Seas, which keeps its own builder in
`/builder/` (source: `src/sheet/`). To this page 7 Deadly Seas is one more design made by someone: it lists those
characters and opens them there, and never writes them.

- `rules/<game>/`: the built-in games as data, made by `tools/rules/*.py` from their publishers' open sources.
- `rules/dnd5e-*/magic.json` (`tools/rules/magic_items.py`) and `rules/7ds/gear.json` (`tools/rules/seas_gear.mjs`, run
  it after changing the gear in `src/sheet/data.js`) are only for the campaign pages' Award rewards list.
- `js/engine.js`: works out a character from a game's rules and the player's picks. It knows no game by name.
- `js/formula.js`: the small sums in rules files (`max(level, 8+CON)`). Nothing in a file is ever run as code.
- `js/rulesfile.js`: loading, laying a GM's file over a built-in game, and checking files.
- `js/rulesdoc.js`: turns a Word, PDF or text document into a rules file. `EXAMPLE` in it shows the shape.
- `js/store.js`: saving. Characters share the `characters` table; `data.system` names the game (missing = 7 Deadly
  Seas). Uploaded rules are in `rulesets` (`system` is `own:<id>`).
- `data.sum` is written with every save (`summary()` in engine.js). The campaign pages read only that, through
  `campaigns/js/rules.js`, so they need no rules.
- A campaign's game is `campaigns.settings.game` (missing = 7 Deadly Seas).

## The rules file

JSON with `format: "character-rules-1"`, a `name`, and either `base` (a built-in game to start from) or its own
`steps`. Everything else is optional:

| Key | What it holds |
| --- | --- |
| `lists` | `species`, `classes`, `backgrounds`, `feats`, `spells`, `gear` or any other name: entries to pick from |
| `extend` | Adds options inside an entry: `{list, name, choice, options}`, such as a new Fighter subclass |
| `remove` | Takes entries out: `{"classes": ["Wizard"], "spells": "all"}` |
| `steps` | The builder's pages: `{id, label, help, main: {from, label}, choices: [...], kind: abilities, gear or details}` |
| `abilities`, `skills`, `saves`, `ranks`, `vars`, `stats`, `hp`, `attack`, `cast`, `tracks`, `rests`, `conditions`, `coins`, `fields`, `check` | The numbers and the sheet |

An entry can hold `text`, `facts`, `features` (by `level`), `choices`, `prof`, `add`, `set`, `boost`, `tables`,
`tracks`, `spells`, `picks`, `kits`, `cast`, `weapon`, `armor`, `shield`. A choice is `{id, label, count, from, as}`
with `as` left out (pick an entry) or `prof`, `raise`, `boost`, `text`. `rules/fate/core.json` is the shortest full example.

Also: `abilities.style: "die"` (each ability is a die; `add: {STR: 1}` goes on its roll), `buy: {budget, max, basic}` with a
step of kind `buy` (skills bought with points, kept in the character's `ranks`), and `check.boom`: `again`, `grow` or `crit`
for dice that roll on (`js/dice.js`). `sheet: "action"` swaps the Play page for the one in `js/action.js` (nine dice, a roll tray,
tokens, injury levels, sums in `js/turbo.js`), a step of kind `moves` lets a player write abilities down, and a step's `name`
asks for the character's name there. `rules/<id>/play.md` is the game's "How to play" page (`#/play/<id>`, listed in `PLAY`).

The games in `BOOKS` have their publisher's free rules at the same address, from `rules/<id>/book/`: `index.json` (parts, in
the order shown, `gm` for the game master's) with `.md` pages and `.json` lists to search. `tools/rules/books.py <sources>`
makes them; its first lines name the sources. A list too long to fetch at once keeps its texts in pieces of `pieces` entries.
Deleting the folder and the id in `BOOKS` removes a game's rules without touching its builder.

Under every game's rules a person can keep PDFs they own (`campaigns/js/shelf.js`): they stay in the browser's own storage and
are never uploaded, unless a GM shares one of up to 25 MB with a campaign as a handout.

## Licenses

Only rules their publishers released for reuse are here. The credits each license asks for are shown at `#/credits`
and must stay there.

- `dnd5e-2024`, `dnd5e-2014`: SRD 5.2.1 and SRD 5.1, CC BY 4.0
- `pf2e`, `sf2e`: ORC License. credits required
- `fate` (Fate Condensed, Fate System Toolkit), `fitd`: CC BY 3.0. The Fate Adversary Toolkit is left out: its text names no license
- `kids-bikes`, `kids-brooms`, `blowing-up`, `cyberpunk-red`: not free to copy. Only how they work is used, in our own words
  (`tools/rules/own_words.mjs`); no book text, tables, named lists or settings. Cyberpunk RED follows R. Talsorian's Homebrew
  Content Policy: free, summaries only, no stat blocks, its notice at `#/credits`. No fan policy was found for the other three.
  Never Stop Blowing Up was checked against its publisher's free PDF: it prints no license, so its text and its ability list stay out
  `sold: false` in `js/games.js` takes all four off the list when `SELLING` is true
- `cairn2e`: CC BY-SA 4.0, and that folder is shared under the same license

Names (`js/games.js`; terms read December 2026). While the site is free, games go by their real names where that is allowed.
**Before charging for anything, set `SELLING` to true there**: names that can stay in a paid product then take their place.

- Fifth edition: the SRD allows "compatible with fifth edition" and "5E compatible", and no other mention of its publisher.
  The publisher's fan policy gives no right to its trademarks either, so "D&D" is not used, free or not
- Pathfinder and Starfinder: named under Paizo's Community Use Policy, for free sites only, with its notice at `#/credits`.
  No Paizo logos. An app, or any payment, needs a commercial license or the other names
- Fate and Forged in the Dark: say whose trademark it is, claim no endorsement, never use "Blades in the Dark" in a title
- Cairn: no separate rule for the name was found

Spelljammer, Daggerheart and most published books are not free to include. A GM can upload their own file for those.
