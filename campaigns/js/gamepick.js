// Choosing the game a campaign plays, when it is made and in its settings.
import { $, $$, esc } from './core.js';
import { GAMES, SEAS, gameById } from '../../characters/js/games.js';

export const gamePick = now => `<label class="fld"><span>Game</span><select name="game">${GAMES.map(g => `<option value="${g.id}" ${g.id === now ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}<optgroup label="Custom campaigns"><option value="7ds" ${now === '7ds' ? 'selected' : ''}>${esc(SEAS.name)}</option>${now.startsWith('own:') ? `<option value="${esc(now)}" selected>Own rules</option>` : ''}</optgroup></select></label>
  <p class="note" id="gamenote"></p>`;

export function wireGamePick(f, now, playing = false) {
  const s = f.elements.game, note = $('#gamenote', f);
  const show = () => {
    const g = gameById(s.value); $$('[data-seas]', f).forEach(x => { x.hidden = s.value !== '7ds'; });
    note.innerHTML = `${esc(g ? `${g.about} ${g.note}` : 'Your own rules.')} ${playing && s.value !== now ? '<b>Players already chose characters. They keep them, but new ones must be made for this game.</b> ' : ''}<a href="../characters/#/rules" target="_blank" rel="noopener">Upload your own rules</a>`;
  };
  s.addEventListener('change', show); show();
  import('../../characters/js/store.js').then(async st => {
    const own = (await st.rulesList()).filter(r => !r.local && r.mine), group = $('optgroup', s);
    for (const r of own) { const v = 'own:' + r.id, o = [...group.children].find(x => x.value === v) || group.appendChild(new Option('', v)); o.textContent = r.name; }
  }).catch(console.warn);
}
