// Browser check of the rules pages (#/play/<game>): every part of every game opens, nothing is wider than a phone, no leftover
// marks in the text, and searching the monsters works. Needs only the site:  BASE=http://127.0.0.1:8080 node tests/rules-pages-e2e.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import { createRequire } from 'node:module';
import { BOOKS } from '../characters/js/games.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = (process.env.BASE || 'http://127.0.0.1:8080') + '/characters/', b = await chromium.launch(), p = await b.newPage({ viewport: { width: 390, height: 800 } }), errors = []; p.on('pageerror', e => errors.push(e.message));
const at = async h => { await p.goto(U + '#/play/' + h); await p.waitForFunction(x => document.querySelector('.bookparts .on')?.getAttribute('href').endsWith(x) && document.querySelector('#part details, #part section'), h); };
for (const g of BOOKS) for (const { id } of JSON.parse(fs.readFileSync(new URL(`../characters/rules/${g}/book/index.json`, import.meta.url))).parts) {
  const h = `${g}/${id}`; await at(h);
  if (await p.locator('#all').count()) await p.click('#all'); else for (const s of (await p.locator('#part details summary').all()).slice(0, 5)) await s.click();
  await p.waitForFunction(() => ![...document.querySelectorAll('#part details[open] .body')].some(x => !x.innerHTML || x.textContent === 'Opening…'));
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, `${h} is too wide`); assert.deepEqual((await p.textContent('#part')).match(/.{20}(\*\*|undefined|\]\(|page XX).{10}/g) || [], [], h);
}
await at('pf2e/monsters'); await p.fill('#find', 'goblin war'); await p.waitForFunction(() => document.querySelectorAll('#rows details').length < 12); await p.click('#rows summary:has-text("Goblin Warrior")'); await p.waitForSelector('#rows .body >> text=Dogslicer');
assert.match(p.url(), /monsters\/goblin-warrior$/); const url = p.url(); await p.goto('about:blank'); await p.goto(url); await p.waitForSelector('details[open] >> text=Goblin Scuttle');
await p.fill('#find', ''); await p.selectOption('#lv', '20'); assert.match(await p.textContent('#rows'), /Level 20/); assert.doesNotMatch(await p.textContent('#rows'), /Level 1 /);
assert.deepEqual(errors, []); await b.close(); console.log('every rules page opens, fits a phone and can be searched');
