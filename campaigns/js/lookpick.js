// Choosing a campaign's colors: ready-made looks, or four colors of the DM's own. The colors themselves are in look.js.
import { $, $$, esc } from './core.js';

const PARTS = [['bar', 'Top bar'], ['button', 'Buttons'], ['trim', 'Lines and highlights'], ['page', 'Page tint']];
const choices = [Looks.HOUSE, ...Looks.READY];
const dots = t => `<span class="lk-pic" aria-hidden="true" style="background:${t.bar};border-color:${t.trim}"><i style="background:${t.page}"></i><i style="background:${t.button}"></i><i style="background:${t.trim}"></i></span>`;

// Draws the choice into `box`. changed(theme) runs at every change; the result gives the theme as it stands.
export function lookPicker(box, { theme, fresh = false, changed = () => {} } = {}) {
  const all = choices;
  let now = Looks.clean(theme) ? theme : { id: fresh ? 'house' : 'seas' };
  let own = now.id === 'custom' ? { ...now } : null;
  const start = () => { const { bar, button, trim, page, mode = '' } = all.find(t => t.id === now.id) || all[0]; return { id: 'custom', bar, button, trim, page, mode }; };
  box.innerHTML = `<div class="lk" role="radiogroup" aria-label="Colors">
    ${all.map(t => `<label class="lk-one"><input type="radio" name="look" value="${t.id}">${dots(t)}<span><b>${esc(t.name)}</b><small>${esc(t.note)}</small></span></label>`).join('')}
    <label class="lk-one"><input type="radio" name="look" value="custom"><span class="lk-pic lk-own" aria-hidden="true">🎨</span><span><b>Your own</b><small>Pick four colors</small></span></label></div>
   <div class="lk-mine" hidden><div class="lk-parts">${PARTS.map(([k, l]) => `<label><input type="color" data-part="${k}"><span>${l}</span></label>`).join('')}</div>
    <label class="fld"><span>Light or dark pages</span><select data-part="mode"><option value="">Follow each person's device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
    <p class="note">Words stay readable whatever you pick: a color that is too faint for text is made lighter or darker there.</p></div>`;
  const fill = () => {
    $$('[name=look]', box).forEach(r => { r.checked = r.value === now.id; });
    $('.lk-mine', box).hidden = now.id !== 'custom';
    if (own) $$('[data-part]', box).forEach(i => { i.value = own[i.dataset.part]; });
  };
  box.addEventListener('input', e => {
    const part = e.target.dataset.part;
    if (part) now = own = { ...own, [part]: e.target.value };
    else if (e.target.value === 'custom') { own ||= start(); now = own; fill(); }
    else { now = { id: e.target.value }; fill(); }
    changed(now);
  });
  fill();
  return () => now;
}

// The strip of color under a campaign's picture in the list of campaigns.
export function tileColors(theme) {
  const c = Looks.clean(theme) || Looks.READY[0];
  return `--t1:${c.bar};--t2:${c.button};--t3:${c.trim}`;
}
