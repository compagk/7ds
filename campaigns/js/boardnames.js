// How boards are named. "Folder - Name" puts a board in a folder, and the boards of an adventure use the quest they
// are for as the folder, written as it is in the adventure guide: "1.2 First quest - The pier, a brawl".
// Boards for places that belong to no single quest are in "Islands", a GM's own in "My boards".
import { plain } from './ways.js';

const PARTS = /^(.{1,40}?) - (?=.)/;
// Boards without a folder go by the letters of a book map's code ("T02 · Harbor" → "T maps").
export const boardFolder = b => { const m = PARTS.exec(b.name); if (m) return m[1].trim(); const c = /^([A-Z]+)(?:-[A-Z]+)*-?\d/.exec(b.name); return c ? `${/^MAP-/.test(b.name) ? b.name.split(/-\d/)[0] : c[1]} maps` : 'Boards'; };
export const boardShort = n => String(n || '').replace(PARTS, '');

// What players read above the map. The name of a quest's board, of a board made for a fight or of one made on the
// fly may tell them what is coming, so they never see those. The folders of other boards are the GM's own business.
const SECRET = /^(?:Encounters|On the fly|\d+\.\d+ .+?|DS\d+ .+?) - /;
export const playerTitle = n => !n || SECRET.test(n) ? 'The table' : n.replace(/^(?:Cities|Islands|My boards) - /, '');

// The name for a new board that the guide makes for a scene: in its quest's folder, the one already there if there is one.
export function questBoard(quest, name, boards = []) {
  const q = String(quest || '').replace(/ - /g, ', ').trim(), have = q && boards.map(boardFolder).find(f => plain(f) === plain(q)), folder = have || q;
  return (folder && folder.length <= 40 ? `${folder} - ${name}` : name).slice(0, 120);
}
