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

## Licenses

Only rules their publishers released for reuse are here. The credits each license asks for are shown at `#/credits`
and must stay there.

- `dnd5e-2024`, `dnd5e-2014`: SRD 5.2.1 and SRD 5.1, CC BY 4.0
- `pf2e`, `sf2e`: ORC License. Names that hint at the game on purpose: Paizo's trademarks appear only in the required credits
- `fate`, `fitd`: CC BY 3.0
- `cairn2e`: CC BY-SA 4.0, and that rules file is shared under the same license

Spelljammer, Daggerheart and most published books are not free to include. A GM can upload their own file for those.
