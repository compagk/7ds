# Cutscenes of the guided run

Short films the DM shows at a checkpoint of the adventure: a 🎬 button on a step of the guided run, and
the list under 🎬 Films at the table.

This repository and its site are public and the films show moments of the story. So they are stored
locked in `campaigns/film/c/`, under names that say nothing, and nothing in here names them or says what
they show. Keep it that way, in commit messages too. The film maker, its shot list and the keys are kept
in the project's private files (`platform/cutscenes`).

- `lock.py` locks finished films and writes the list with their keys.
- A step of a scene (`adventure_nodes.content.run.steps[]`, which only DMs can read) carries its film as
  `film: { f: file name, k: key, n: name, d: what it shows, s: seconds }`.
- `campaigns/js/intro.js` opens and plays them. Players' screens get the key with the message that plays it.

A narrator reads the lines on screen (the bm_lewis and bm_george voices of Kokoro-82M, Apache 2.0, mixed).
Films are 1600 x 900 H.264 with AAC sound, 10 to 40 seconds, and must hold no more than three flashes a
second. A changed film gets a new name and key, because browsers keep the old file.
