// The DM's dice over the map: one line to type a roll in, with who sees it and the last result.
// ▾ opens the die pad, advantage, the options and recent rolls; 🎲 folds it to a button.
import { sb, S, $, $$, esc, q, on, rollShown } from './core.js';
import { toolsPanel } from './tools.js';
import { ask, tumble, landed } from './throw.js';

const K = '7ds-vtt-dice', VIS = { public: 'Public', private: 'Private', gm: 'GM only', whisper: 'Whisper' };

export function diceBox(el) {
  let mode = localStorage.getItem(K) || (innerWidth <= 900 ? 'mini' : 'line'); // mini, line or open
  el.innerHTML = `<div class="vd-head"><button type="button" class="small" data-dmini title="Fold the dice away">🎲</button><span class="vd-last" aria-live="polite"></span><button type="button" class="small vd-vis" data-dvis title="Who sees your rolls. Press to change it."></button><button type="button" class="small" data-dmore></button></div><div class="vtt-toolbox"></div>`;
  const box = $('.vtt-toolbox', el);
  toolsPanel(box, ['dice']);
  const vis = () => $('#dvis', box)?.value || localStorage.getItem('7ds-roll-vis-' + S.camp.id) || 'public';
  const draw = () => {
    el.className = 'vdice ' + mode;
    $('[data-dmore]', el).textContent = mode === 'open' ? '▴' : '▾';
    $('[data-dmore]', el).setAttribute('aria-expanded', mode === 'open'); $('[data-dmore]', el).setAttribute('aria-label', mode === 'open' ? 'Fewer dice options' : 'More dice options');
    $('[data-dmini]', el).setAttribute('aria-label', mode === 'mini' ? 'Open the dice' : 'Fold the dice away');
    $('[data-dvis]', el).textContent = VIS[vis()]; $('[data-dvis]', el).classList.toggle('secret', vis() !== 'public');
  };
  const set = m => { mode = m; localStorage.setItem(K, m); draw(); };
  $('[data-dmini]', el).onclick = () => set(mode === 'mini' ? 'line' : 'mini');
  $('[data-dmore]', el).onclick = () => set(mode === 'open' ? 'line' : 'open');
  $('[data-dvis]', el).onclick = () => { set('open'); const o = $('.dopts', box); if (o) o.open = true; $('#dvis', box)?.focus(); };
  box.addEventListener('change', e => { if (e.target.id === 'dvis') draw(); });
  on('dice_rolls', p => { const r = p.new; if (p.eventType === 'INSERT' && r?.roller === S.user.id && !/^Initiative: /.test(r.label || '')) landed(r).then(() => last(r)); });
  let shown = null;
  on('rolls_cleared', () => { if (shown && !rollShown(shown)) $('.vd-last', el).textContent = ''; });
  const last = r => { shown = r; $('.vd-last', el).innerHTML = `<b>${r.total}</b> ${esc(r.label || r.expression)}`; };
  draw();
  return {
    // A roll from a stat block: same audience and advantage as the box. What it is for is only written
    // on rolls players can't see, and a hidden creature always rolls for the DM alone.
    async roll(expr, why, { as, secret }) {
      const v = secret ? 'gm' : vis(), quiet = v === 'gm' || v === 'private';
      const adv = /^1?d20(?!\d)/.test(expr) && $('[data-mode].on', box)?.dataset.mode || 'normal';
      const r = await ask(() => q(sb.rpc('roll_dice', { p_campaign: S.camp.id, p_expression: expr, p_label: quiet ? why || '' : '', p_visibility: v, p_whisper_to: v === 'whisper' ? $$('#dwho input:checked', box).map(i => i.value) : [], p_as_name: as, p_mode: adv })));
      await tumble(r, { mine: true }); last(r);
      return r;
    },
  };
}
