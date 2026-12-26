// Browser check of homebrew: a DM writes it, reads it out of Word, PDF and pasted text, and hands it
// to a player, whose sheet uses it. Needs the local stack and web server only.
//   SB_KEY=<local key> NODE_PATH=$(npm root -g) node homebrew-e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080', SHOTS = process.env.SHOTS || '/tmp/shots';
const CFG = { url: process.env.SB_URL || 'http://127.0.0.1:54321', key: process.env.SB_KEY };
fs.mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36), errors = [], PASS = 'correct-horse-9';
const ok = r => { if (r.error) throw r.error; return r.data; };
const pages = [], step = async (label, fn) => { process.stdout.write(label + ' … '); try { await fn(); console.log('ok'); } catch (e) { console.log('FAILED\n' + errors.join('\n')); for (const [i, p] of pages.entries()) await p.screenshot({ path: `${SHOTS}/homebrew-fail-${i}.png` }).catch(() => {}); await browser.close(); throw e; } };
const account = async name => { const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: false } }), email = `${name.toLowerCase()}-${run}@example.com`; const r = ok(await sb.auth.signUp({ email, password: PASS, options: { data: { display_name: name } } })); return { sb, email, id: r.user.id }; };
const gm = await account('Keeper'), mara = await account('Mara');
const cid = ok(await gm.sb.rpc('create_campaign', { p_name: 'Homebrew test', p_description: '', p_settings: { starting_level: 3, max_level: 20, allow_import: true, godshards: true } }));
const inv = ok(await gm.sb.from('campaign_invites').insert({ campaign_id: cid, label: '' }).select().single());
ok(await mara.sb.rpc('join_campaign', { p_code: inv.code }));
const char = 'c' + run, scores = { STR: 16, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 8 };
ok(await mara.sb.from('characters').insert({ owner: mara.id, id: char, name: 'Mara Tideward', data: { id: char, name: 'Mara Tideward', people: 'Human', level: 3, abilities: scores, armor: 'none', resolve: 4, saves: ['STR', 'WIS'], disciplines: [{ name: 'Blade Mastery', ability: 'STR', rank: 1, known: ['Precision Cut'] }], weapons: [], gear: [] } }));
ok(await mara.sb.rpc('select_character', { p_campaign: cid, p_char: char }));
const sheetRow = async () => ok(await mara.sb.from('characters').select('data').eq('id', char).single()).data;

// A small Word file (parts stored without packing) and a PDF made by the browser.
const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function zip(files) {
  const { deflateRawSync } = createRequire(import.meta.url)('node:zlib'), parts = [], dir = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), data = deflateRawSync(raw), n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc(raw), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc(raw), 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); dir.push(c, n); at += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(dir.length / 2, 8); e.writeUInt16LE(dir.length / 2, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, e]);
}
const P = (t, style, bold) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const TBL = rows => `<w:tbl>${rows.map(r => `<w:tr>${r.map(c => `<w:tc>${P(c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
const word = zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${P('Kelp Coast', 'Title')}${P('Things I wrote for the coast.')}${P('Items', 'Heading1')}${P('Kelp Cloak', 'Heading2')}${P('Wondrous item, uncommon')}${P('You gain a +1 bonus to AC &amp; blend in with kelp.')}${P('GM notes: Smells of a murder.')}${P('Creatures', 'Heading1')}${P('Kelp Horror', 'Heading2')}${P('Large plant, unaligned')}${P('Armor Class 13')}${P('Hit Points 60')}${P('Speed 10 ft., swim 30 ft.')}${TBL([['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'], ['18 (+4)', '8 (-1)', '16 (+3)', '5 (-3)', '10 (+0)', '5 (-3)']])}${P('Challenge 3 (700 XP)')}${P('Actions', 'Heading3')}${P('Slam. +6 to hit, 2d8+4 bludgeoning damage.')}${P('Strange Happenings', 'Heading1')}${P('The tide went out and did not return.')}</w:body></w:document>` });

const browser = await chromium.launch();
{ const p = await browser.newPage(); await p.setContent(`<style>body{font:11pt serif}h1{font-size:20pt}h2{font-size:15pt}</style><h1>Unbound Abilities</h1><h2>Undertow Cut</h2><div>Discipline: Blade Mastery</div><div>Rank: II</div><div>Cost: 2 Resolve</div><div>Action: Attack slot</div><p>The water around your blade pulls the target ten feet toward you when you hit it, and it cannot take reactions until the start of its next turn, which leaves it open to everyone else who stands nearby.</p><h1>Godshard Abilities</h1><h2>Tide of Ages</h2><div>Rank: I</div><div>Cost: 1 DR</div><p>Each creature in a 15 ft cone makes a Strength save or takes 3d6 cold damage.</p>`); await p.pdf({ path: `/tmp/hb-${run}.pdf` }); await p.close(); }
async function open(who, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 }, ...opts }); await c.addInitScript(cfg => { window.SEVENDS_CONFIG = cfg; }, CFG);
  const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(`[${who.email}] ${e.message}`));
  await p.goto(BASE + '/campaigns/'); await p.fill('#authform input[name=email]', who.email); await p.fill('#authform input[name=password]', PASS); await p.click('#authform button[type=submit]'); await p.waitForSelector('.ctile'); return p;
}
const go = (p, page) => p.goto(`${BASE}/campaigns/#/c/${cid}/${page}`);
const [G, M] = await Promise.all([open(gm), open(mara, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })]);
const card = name => G.locator(`.hb [data-id]:has(h3:text-is("${name}"))`);
const give = async name => { await card(name).locator('[data-give]').click(); await G.locator('#hbg [name=u]').first().check(); await G.click('#hbg button.primary'); await card(name).locator('.tag:has-text("Mara Tideward"),.hb-who:has-text("Mara Tideward")').waitFor(); };
const make = async (tab, vals, more) => {
  await go(G, 'homebrew/' + tab); await G.click('#hbnew'); await G.waitForSelector('#hbf');
  for (const [k, v] of Object.entries(vals)) { const el = G.locator(`#hbf [name=${k}]`), t = await el.evaluate(e => e.type); if (t === 'checkbox') await el.check(); else if (t === 'select-one') await el.selectOption(String(v)); else await el.fill(String(v)); }
  await more?.(); await G.click('#hbf button.primary'); await card(vals.name).waitFor();
};
let F; // Mara's sheet, inside the campaign page

await step('a player has no Homebrew page', async () => { await go(M, 'homebrew'); await M.waitForSelector('text=That page is for the Dungeon Master'); });
await step('the DM writes a weapon, and wrong dice are refused', async () => {
  await make('item', { name: 'Tidebreaker', category: 'Weapon', rarity: 'Rare', die: 'lots', dtype: 'slashing', bonus: 1, ability: 'STR', ac: 1, uses: 3, text: 'Water parts before it.', secret: 'It was stolen.' }, async () => {
    await G.click('#hbf button.primary'); await G.waitForSelector('.toast.err:has-text("Write dice like")'); await G.fill('#hbf [name=die]', '1d8'); });
  assert.match((await card('Tidebreaker').textContent()).replace(/\s+/g, ' '), /Rare • Weapon.*1d8\+1slashing.*\+1to hit.*\+1armor class.*3×each long rest.*Water parts before it.*Only you see this.*stolen/);
});
await step('given to Mara, it is on the sheet with its attack and armor', async () => {
  await go(M, 'character'); F = M.frameLocator('iframe.sheetframe'); await F.locator('[data-c=ac]').waitFor(); assert.equal(await F.locator('[data-c=ac]').textContent(), '12');
  await give('Tidebreaker'); await F.locator('.pa:has-text("Tidebreaker")').waitFor(); assert.equal(await F.locator('[data-c=ac]').textContent(), '13');
  assert.equal(await F.locator('[data-roll="Tidebreaker attack"]').textContent(), '+6');
  assert.doesNotMatch(JSON.stringify(await sheetRow()), /stolen/);
});
await step('uses count down, stay open on screen, and come back on a long rest', async () => {
  await F.locator('.brew:has-text("Tidebreaker") summary').click(); await F.locator('[data-hbspend]').click(); await F.locator('.buses:has-text("2 of 3 uses left")').waitFor();
  await F.locator('[data-act=long]').click(); await F.locator('#dlg button.primary').click(); await F.locator('.buses:has-text("3 of 3 uses left")').waitFor();
});
await step('put away, it no longer counts, on both sides', async () => {
  await F.locator('[data-hbon]').uncheck(); await F.locator('.pa:has-text("Tidebreaker")').waitFor({ state: 'detached' }); assert.equal(await F.locator('[data-c=ac]').textContent(), '12');
  await F.locator('[data-hbon]').check(); await F.locator('.pa:has-text("Tidebreaker")').waitFor(); await M.waitForTimeout(1800);
  await go(G, 'party'); await G.waitForSelector('#pcs .stat:has-text("AC"):has-text("13")'); await go(G, 'homebrew/item');
});
await step('an edit reaches the sheet', async () => {
  await card('Tidebreaker').locator('[data-edit]').click(); assert.equal(await G.inputValue('#hbf [name=secret]'), 'It was stolen.'); await G.fill('#hbf [name=bonus]', '2'); await G.click('#hbf button.primary');
  await F.locator('[data-roll="Tidebreaker attack"]:text-is("+7")').waitFor();
});
await step('an Unbound ability spends Resolve', async () => {
  await make('unbound', { name: 'Riptide Cut', discipline: 'Blade Mastery', rank: 2, cost: 2, action: 'Bonus action', save: 'STR', damage: '2d6', dtype: 'cold', text: 'Pulls the target closer.' });
  await give('Riptide Cut'); const a = F.locator('.brew:has-text("Riptide Cut")').first(); await a.waitFor(); assert.match(await a.textContent(), /STRENGTH|Strength, DC 13/);
  await a.locator('[data-hbuse]').click(); await F.locator('.pool.res b:text-is("2")').waitFor();
});
await step('a Godshard ability waits for a bond, then spends Reserve', async () => {
  await make('godshard', { name: 'Drowned Choir', rank: 1, cost: 1, damage: '3d6', dtype: 'psychic', text: 'A song from below.' }); await give('Drowned Choir');
  const a = F.locator('.brew:has-text("Drowned Choir")').first(); await a.waitFor(); assert.equal(await a.locator('[data-hbuse]').count(), 0);
  await F.locator('a[href="#god"]').click(); await F.locator('[data-k="godshard.bound"]').check(); await F.locator('.brew [data-hbuse]').click(); await F.locator('.pool.div b:text-is("3")').waitFor();
  await F.locator('a[href="#play"]').click(); await M.waitForTimeout(1600); await M.screenshot({ path: `${SHOTS}/homebrew-phone.png`, fullPage: false });
});
await step('a Word document is sorted, checked and added', async () => {
  await go(G, 'homebrew/import'); await G.setInputFiles('#hbfile', { name: 'kelp.docx', mimeType: 'application/octet-stream', buffer: word });
  await G.waitForSelector('.hb-check'); const t = await G.textContent('#main'); assert.match(t, /Kelp Cloak/); assert.match(t, /Large plant, unaligned · AC 13 · HP 60 · CR 3/); assert.match(t, /Not sure/); assert.doesNotMatch(t, /Things I wrote/);
  await G.screenshot({ path: `${SHOTS}/homebrew-check.png` });
  assert.match(await G.textContent('#hbadd'), /Add 2 /);
  await G.locator('.hb-check li:has-text("Strange Happenings") [data-kind]').selectOption('npc'); await G.waitForSelector('#hbadd:has-text("Add 3 ")'); await G.locator('.hb-check li:has-text("Strange Happenings") input').uncheck();
  await G.locator('.hb-check li:has-text("Kelp Cloak") [data-edit]').click(); assert.equal(await G.inputValue('#hbf [name=ac]'), '1'); assert.match(await G.inputValue('#hbf [name=secret]'), /murder/); await G.fill('#hbf [name=value]', '80 Crowns'); await G.click('#hbf button.primary');
  await G.click('#hbadd'); await card('Kelp Cloak').waitFor(); await go(G, 'homebrew/creature'); await card('Kelp Horror').waitFor(); assert.match(await card('Kelp Horror').textContent(), /STR 18 \(\+4\)[\s\S]*Slam/);
});
await step('a PDF keeps short lines that repeat, and loses its page headers and numbers', async () => {
  const p = await browser.newPage(); await p.setContent(`<style>body{font:11pt serif;margin:0}h2{font-size:15pt;margin:0 0 12pt}</style>${[1, 2, 3, 4, 5, 6].map(n => `<section style="break-after:page"><h2>Talent ${n}</h2><p>You can attack twice instead of once.</p><p>${'Words that differ. '.repeat(n)}</p></section>`).join('')}`);
  const pdf = await p.pdf({ format: 'Letter', margin: { top: '120px', bottom: '120px' }, displayHeaderFooter: true, headerTemplate: '<span style="font-size:11pt;margin-left:60px">The Big Book</span>', footerTemplate: '<span style="font-size:11pt;margin-left:60px" class="pageNumber"></span>' }); await p.close();
  const lines = await G.evaluate(async bytes => { const { readDocument } = await import('/campaigns/js/brewdoc.js'); return (await readDocument(new File([new Uint8Array(bytes)], 'x.pdf'))).map(l => l.t).filter(Boolean); }, [...pdf]);
  assert.equal(lines.filter(t => t === 'You can attack twice instead of once.').length, 6); assert.equal(lines.filter(t => /^Talent \d$/.test(t)).length, 6); assert.ok(!lines.some(t => /Big Book|^\d+$/.test(t)), lines.join(' | '));
});
await step('a PDF is sorted, with wrapped lines joined', async () => {
  await go(G, 'homebrew/import'); await G.setInputFiles('#hbfile', `/tmp/hb-${run}.pdf`); await G.waitForSelector('.hb-check');
  await G.click('#hbadd'); await card('Undertow Cut').waitFor(); assert.match(await card('Undertow Cut').textContent(), /Blade Mastery · Rank II · 2 Resolve · Attack slot/);
  assert.doesNotMatch(await card('Undertow Cut').locator('.hb-text').textContent(), /\n/);
  await go(G, 'homebrew/godshard'); await card('Tide of Ages').waitFor(); assert.match(await card('Tide of Ages').textContent(), /1 Divine Reserve.*3d6 cold/);
});
await step('pasted text, and a name you already have starts unticked', async () => {
  await go(G, 'homebrew/import'); await G.fill('#hbpaste', '# Items\n## Kelp Cloak\nWondrous item\nAnother one.\n## Bone Dice\nTrinket, common\nAlways roll a one.'); await G.click('#hbsort'); await G.waitForSelector('#hbadd:has-text("Add 1 ")');
  await G.waitForSelector('.hb-check li.off:has-text("already have one")'); await G.click('#hbadd'); await card('Bone Dice').waitFor(); assert.equal(await card('Kelp Cloak').count(), 1);
});
await step('a file with nothing to sort says so', async () => { await go(G, 'homebrew/import'); await G.setInputFiles('#hbfile', { name: 'old.doc', mimeType: 'application/msword', buffer: Buffer.from('x') }); await G.waitForSelector('.toast.err:has-text("Save this document as .docx")'); });
await step('a homebrew creature joins a fight and is a companion on a sheet', async () => {
  await go(G, 'homebrew/creature'); await give('Kelp Horror'); await F.locator('.brew:has-text("Kelp Horror")').waitFor(); await F.locator('.brew:has-text("Kelp Horror") summary').click(); await F.locator('[data-hbhp]').fill('41'); await F.locator('[data-hbhp]').blur(); await M.waitForTimeout(1800);
  assert.equal(Object.values((await sheetRow()).hbState).find(x => x.hp != null)?.hp, 41);
  const enc = ok(await gm.sb.from('encounters').insert({ campaign_id: cid, name: 'Reef' }).select().single()); await go(G, 'encounters/' + enc.id); await G.click('#addf'); await G.selectOption('#ff [name=from]', { label: 'Kelp Horror' });
  assert.equal(await G.inputValue('#ff [name=hp]'), '60'); await G.click('#ff button.primary'); await G.waitForSelector('.init li:has-text("Kelp Horror")');
  assert.equal(ok(await gm.sb.from('monsters').select('id').eq('campaign_id', cid)).length, 1);
});
await step('homebrew can go on the GM screen', async () => { await go(G, 'homebrew/item'); await G.locator('.hb [data-id]:has(h3:text-is("Tidebreaker")) [data-pin]').click(); await G.waitForSelector('.toast:has-text("on your GM screen")'); await go(G, 'screen'); await G.waitForSelector('.gs-card.k-brew:has-text("Water parts before it")'); });
await step('deleting takes it off the sheet', async () => {
  await go(G, 'homebrew/item'); await card('Tidebreaker').locator('[data-del]').click(); await G.click('#dlg button[value=yes]'); await card('Tidebreaker').waitFor({ state: 'detached' });
  await F.locator('.pa:has-text("Tidebreaker")').waitFor({ state: 'detached' }); assert.ok(!(await sheetRow()).homebrew.some(b => b.name === 'Tidebreaker'));
  await go(G, 'homebrew/unbound'); await card('Undertow Cut').waitFor(); await G.screenshot({ path: `${SHOTS}/homebrew-page.png` });
});
assert.deepEqual(errors, []); await browser.close(); console.log('all good'); process.exit(0);
