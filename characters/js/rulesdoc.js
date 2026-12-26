/* Turns a written document (lines from campaigns/js/brewdoc.js: {t, h, soft}) into a rules file.
   Headings are sections (Species, Classes, Spells…), the headings under them are entries, and simple
   "Word: value" lines carry the numbers. No page code in here. */
import { slug, listOf } from './engine.js';
import { FORMAT } from './rulesfile.js';

const SECTIONS = [
  ['species', /^(species|races?|peoples?|ancestr(y|ies)|kindreds?|heritages?|folk)$/i], ['backgrounds', /^(backgrounds?|origins?|careers?)$/i], ['classes', /^(class(es)?|playbooks?|archetypes?|professions?)$/i],
  ['subclasses', /^sub-?class(es)?$/i], ['feats', /^(feats?|talents?|stunts?|edges?|perks?)$/i], ['spells', /^(spells?|powers?|magic|cantrips?)$/i], ['weapons', /^weapons?$/i], ['armor', /^(armou?rs?|armou?r and shields?|shields?)$/i],
  ['gear', /^(gear|equipment|items?|magic items|adventuring gear|tools?)$/i], ['skills', /^skills?$/i], ['abilities', /^(abilities|ability scores|attributes|stats)$/i], ['conditions', /^conditions?$/i], ['coins', /^(coins?|money|currency|currencies)$/i], ['rules', /^(rules|house rules|settings|about)$/i],
];
const sectionOf = t => SECTIONS.find(s => s[1].test(t.replace(/^(new|custom|our|the|chapter \d+[:.]?)\s+/i, '').replace(/[:.]$/, '').trim()))?.[0];
const KEY = /^([A-Za-z][A-Za-z '’/-]{1,28}):\s*(.+)$/, split = s => String(s).split(/\s*(?:,|;| and | & )\s*/i).map(x => x.trim()).filter(Boolean);
const num = s => { const m = /[+-]?\d+/.exec(String(s).replace('−', '-')); return m ? +m[0] : null; };
const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const BONUS = [['hp', /^(hit points?|hp|health)$/i], ['ac', /^(armou?r( class)?|ac|defen[cs]e)$/i], ['init', /^initiative$/i], ['speed', /^speed$/i], ['saves', /^(all )?sav(es|ing throws)$/i], ['skills', /^(all )?skills$/i], ['focus', /^focus( points?)?$/i], ['perception', /^perception$/i]];

/* base: the loaded rules the document starts from, or null. Answers { rules, notes }. */
export function readRules(lines, { base = null, baseId = '', name = '' } = {}) {
  const R = { format: FORMAT, name, base: baseId || undefined, lists: {}, credits: '' }, notes = [], extend = [], custom = [];
  const abil = () => R.abilities?.list || base?.abilities?.list || [], skills = () => [...(base?.skills || []), ...(R.skills || [])];
  const ability = w => { const x = String(w).trim().toLowerCase().replace(/\s*(score|save)s?$/, ''); return abil().find(a => a.id.toLowerCase() === x || a.name.toLowerCase() === x || (x.length >= 3 && a.name.toLowerCase().startsWith(x)))?.id; };
  const skill = w => { const x = String(w).trim().toLowerCase(); return skills().find(s => s.name.toLowerCase() === x)?.id; };

  /* 1. sections and entries */
  const secs = []; let sec = null, entry = null; const front = [];
  for (const l of lines) {
    const t = (l.t || '').trim(); if (!t) { if (entry) entry.body.push({ t: '' }); continue; }
    const s = (l.h || (t === t.toUpperCase() && t.length < 30 && /[A-Z]{4}/.test(t))) && sectionOf(t), h = l.h || (s ? 2 : 0);
    if (s && (!sec || h <= sec.h || !entry && h <= sec.h + 1)) { secs.push(sec = { id: s, h, entries: [], body: [] }); entry = null; continue; }
    if (h && !sec && !secs.length && !front.some(x => x.title)) { front.push({ title: t }); if (!R.name) R.name = t; continue; }
    if (h && (!sec || h <= sec.h)) { secs.push(sec = { id: null, title: t, h, entries: [], body: [] }); entry = null; continue; }
    if (!sec) { front.push({ t }); continue; }
    if (h && (!entry || h <= entry.h || entry.h === 0)) { sec.entries.push(entry = { name: t, h, body: [] }); continue; }
    if (l.soft && (!entry || entry.h === 0)) { sec.entries.push(entry = { name: t.replace(/:$/, ''), h: 0, body: [] }); continue; }
    (entry || sec).body.push({ t, head: !!(h || l.soft) });
  }

  /* 2. the lines before the first section, and "Rules" sections */
  const settings = ls => { for (const { t } of ls) {
    if (!t) continue; const m = KEY.exec(t), k = m?.[1].toLowerCase(), v = m?.[2];
    if (!m) { if (!R.blurb) R.blurb = t.slice(0, 300); continue; }
    if (/^(starts? from|based on|base|game)$/.test(k)) continue; // the page asks for this
    else if (/^(name|title)$/.test(k)) R.name = v; else if (/^(short name|short)$/.test(k)) R.short = v.slice(0, 30);
    else if (/^(credits?|licen[cs]e|author|by|copyright)$/.test(k)) R.credits = [R.credits, k === 'by' || k === 'author' ? 'By ' + v : v].filter(Boolean).join('\n');
    else if (/^(remove|without|leave out)/.test(k)) for (const part of v.split(/;\s*/)) {
      const w = /^(all )?([a-z -]+?)(?:\s*[:(]\s*(.*?)\)?)?$/i.exec(part.trim()), id = w && sectionOf(w[2]);
      if (id && !w[3]) (R.remove ||= {})[id === 'weapons' || id === 'armor' ? 'gear' : id] = 'all';
      else if (id) (R.remove ||= {})[id] = split(w[3]);
      else for (const n of split(part)) { const at = [...Object.entries(base?.lists || {}), ['skills', base?.skills || []]].find(([, l]) => l.some(o => o.name.toLowerCase() === n.toLowerCase())); if (at) { const r = (R.remove ||= {}); if (r[at[0]] !== 'all') (r[at[0]] ||= []).push(n); } else notes.push(`“${n}” is not in the game these rules start from, so there is nothing to remove.`); }
    }
    else if (/^(levels?|highest level|max(imum)? level)$/.test(k)) R.level = /none|no/i.test(v) ? undefined : { ...(base?.level || { min: 1 }), max: Math.max(1, Math.min(100, +(v.match(/\d+/g) || []).at(-1) || 20)) };
    else if (/^(dice|check|roll)$/.test(k)) { const d = /\d*d\d+(?:k[hl]\d+)?/i.exec(v); if (d) R.check = { dice: d[0].toLowerCase().replace(/^d/, '1d') }; }
    else if (/^(hit points|health|hp)$/.test(k)) R.hp = { label: m[1], max: formula(v) };
    else if (/^(armou?r( class)?|defen[cs]e)$/.test(k)) { (R.vars ||= {}).ac = formula(v); if (!base) (R.stats ||= []).push({ id: 'ac', label: m[1], value: 'ac + bonus.ac' }); }
  } };
  const formula = v => { let f = String(v).replace(/×/g, '*').replace(/[−–]/g, '-').replace(/\s+x\s+(?=[\w(])/gi, ' * '); for (const a of abil()) f = f.replace(new RegExp(`\\b(${a.name}|${a.id})( modifier| score)?\\b`, 'gi'), (_, _n, s) => a.id + (/score/i.test(s || '') ? '.score' : '')); return f.replace(/\blevels?\b/gi, 'level').replace(/(\d)\s*x\s*(?=\d|[A-Z(])/g, '$1*').trim(); };
  const absec = secs.filter(s => s.id === 'abilities'), sksec = secs.filter(s => s.id === 'skills');
  const items = s => [...s.body.filter(b => b.t).map(b => ({ name: b.t.replace(/^•\s*/, ''), body: [] })), ...s.entries];
  const nameText = t => { const m = /^(.{2,60}?)(?::|\.\s|\s[-–—]\s)\s*(.+)$/.exec(t); return m ? [m[1].trim(), m[2].trim()] : [t.trim(), '']; };
  for (const s of absec) {
    const list = items(s).filter(i => i.name.length < 60).flatMap(i => i.body.length ? [i.name] : split(i.name)).map(n => nameText(n)[0].replace(/\s*\(.*\)$/, '')), used = new Set();
    if (list.length) R.abilities = { ...(base?.abilities || {}), list: list.map(n => { let id = slug(n).replace(/_/g, '').slice(0, 3).toUpperCase(), i = 2; if (!/^[A-Z]/.test(id)) id = 'A' + id; while (used.has(id)) id = id.slice(0, 2) + i++; used.add(id); return { id, name: n }; }), ...(base ? {} : { style: 'modifier', base: 0, methods: [{ id: 'own', name: 'Type them in' }] }) };
  }
  settings(front.filter(f => f.t)); for (const s of secs) if (s.id === 'rules') settings(s.body);
  for (const s of sksec) for (const i of items(s)) for (const raw of i.body.length || /\(|:/.test(i.name) ? [i.name] : split(i.name)) {
    const [n, t] = nameText(raw), m = /^(.*?)\s*\((.+)\)$/.exec(n), nm = m ? m[1] : n, a = ability(m?.[2] || i.body.map(b => /^ability:\s*(.*)/i.exec(b.t)?.[1]).find(Boolean) || '');
    if (nm.length < 50) (R.skills ||= []).push({ id: slug(nm), name: nm, ...(a ? { ability: a } : {}), text: [t, ...i.body.filter(b => !/^ability:/i.test(b.t)).map(b => b.t)].filter(Boolean).join('\n\n') || undefined });
  }

  /* 3. entries */
  const effects = (o, v) => { for (const p of split(v)) {
    const n = num(p), w = p.replace(/[+−-]?\s*\d+/, '').replace(/\bper level\b/i, '').replace(/\s*(feet|ft\.?|bonus|to)\s*/gi, ' ').trim(), per = /per level/i.test(p); if (n == null) { notes.push(`${o.name}: “${p}” has no number, so it stays as text.`); continue; }
    const a = ability(w), b = BONUS.find(x => x[1].test(w))?.[0], s = skill(w); if (a) (o.boost ||= {})[a] = n; else if (b || s) (o.add ||= {})[b || 'skill.' + s] = per ? `${n}*level` : n; else notes.push(`${o.name}: “${p}” is not a number the sheet knows, so it stays as text.`);
  } };
  const training = (o, v, pre) => { for (const w of split(v)) { const x = slug(w).replace(/_(armou?r|weapons?)$/, '').replace(/s$/, ''); if (pre === 'armor.' && /^all/.test(x)) for (const k of ['light', 'medium', 'heavy']) (o.prof ||= {})['armor.' + k] = 1; else if (x && x !== 'none') (o.prof ||= {})[pre + x] = 1; } };
  const chooseSkills = (o, v) => { const m = /(?:choose|pick|any)?\s*(\d+|one|two|three|four|five|six)\b\s*(?:skills?|of your choice)?\s*(?:from|of|:)?\s*(.*)$/i.exec(v); if (!m) return false; const from = split(m[2].replace(/^(any|your choice|the following|or)\b:?/i, '')).map(x => skill(x.replace(/^or /i, ''))).filter(Boolean); (o.choices ||= []).push({ id: 'skills', step: 'skills', label: `${o.name} skills`, count: +m[1] || NUMBERS[m[1].toLowerCase()], as: 'prof', prefix: 'skill.', from: 'skills', ...(from.length ? { only: from } : {}) }); return true; };
  const known = w => { const fs = base?.lists?.feats?.find(f => f.name.toLowerCase() === w.toLowerCase()) || (secs.some(s => s.id === 'feats' && s.entries.some(e => e.name.toLowerCase() === w.toLowerCase())) ? { id: slug(w) } : null); return fs?.id; };
  function read(e, kind) {
    const m = /^(.*?)\s*\(([^)]+)\)$/.exec(e.name), o = { id: slug(m && kind === 'subclasses' ? m[1] : e.name), name: m && kind === 'subclasses' ? m[1] : e.name }, text = [], facts = []; let feat = null, ref = m && kind === 'subclasses' ? m[2] : null, like = null;
    const say = t => { if (feat) feat.text = [feat.text, t].filter(Boolean).join('\n\n'); else text.push(t); };
    const feature = (n, t, lv) => { feat = { id: slug(n), name: n.replace(/[.:]$/, ''), level: lv || 1, text: t || '' }; (o.features ||= []).push(feat); };
    for (const { t, head } of e.body) {
      if (!t) continue; const line = t.replace(/^•\s*/, '');
      const lv = /^(?:(\d{1,2})(?:st|nd|rd|th)[- ]level|level\s+(\d{1,2}))\s*[:.–—-]?\s*(.*)$/i.exec(line);
      if (lv && ['classes', 'subclasses', 'species', 'custom'].includes(kind) && lv[3]) { const [n, d] = nameText(lv[3]); if (n.length < 60) { feature(n, d, +lv[1] || +lv[2]); continue; } }
      if (head) { const l2 = /^(.*?)\s*\((?:level\s*(\d+)|(\d+)(?:st|nd|rd|th) level)\)$/i.exec(line); feature(l2 ? l2[1] : line, '', l2 ? +(l2[2] || l2[3]) : 1); continue; }
      const kv = KEY.exec(line), k = kv?.[1].toLowerCase().trim(), v = kv?.[2].trim();
      if (kv) {
        if (/^(needs?|requires?|requirements?|prerequisites?)$/.test(k) && !feat) { o.req = v; continue; }
        if (/^adds?$|^bonus(es)?$/.test(k)) { effects(feat || o, v); continue; }
        if (/^ability (scores?|increases?|boosts?)$/.test(k) && num(v) != null) { effects(o, v); if (kind === 'species' || kind === 'backgrounds') facts.push([kv[1], v]); continue; }
        if (kind === 'spells') { if (/^(level|rank|circle|tier)$/.test(k)) { o.rank = /cantrip/i.test(v) ? 0 : num(v) ?? 0; continue; } if (/^(class(es)?|lists?|traditions?|for)$/.test(k)) { o.lists = split(v); continue; } if (k === 'school') { o.tag = v; continue; } facts.push([kv[1], v]); continue; }
        if (['weapons', 'armor', 'gear'].includes(kind)) {
          if (/^(cost|price)$/.test(k)) { o.cost = v; continue; } if (/^weight|bulk$/.test(k)) { o.weight = parseFloat(v) || 0; continue; }
          if (k === 'damage') { const d = /(\d*d\d+)(?:\s*\+\s*\d+)?\s*(.*)$/i.exec(v); o.weapon = { ...(o.weapon || {}), dice: d ? d[1].toLowerCase().replace(/^d/, '1d') : v, type: d?.[2] || '' }; continue; }
          if (kind === 'weapons') { o.weapon ||= {}; if (/^(properties|traits)$/.test(k)) { o.weapon.props = split(v); continue; } if (k === 'range') { o.weapon.range = v; if (!/melee|reach/i.test(v)) o.weapon.ranged = true; continue; } if (/^(group|type|training|category)$/.test(k)) { o.weapon.group = slug(v.replace(/ weapons?$/i, '')); continue; } if (k === 'ability') { const a = split(v.replace(/\bor\b|\//gi, ',')).map(ability).filter(Boolean); o.weapon.ability = a.length > 1 ? 'best' : a[0]; continue; } if (/two.?hand/.test(k)) { o.weapon.two = v.replace(/^d/, '1d'); continue; } }
          if (kind === 'armor') { if (/^(armou?r( class)?|ac|defen[cs]e|bonus)$/.test(k)) { if (/shield/i.test(o.name) || /^\+/.test(v)) o.shield = { ac: num(v) || 0 }; else { const d = /max(?:imum)?\.?\s*\+?(\d+)/i.exec(v); o.armor = { ...(o.armor || {}), base: num(v) || 0, dex: d ? +d[1] : /dex/i.test(v) || !base ? 99 : 0 }; } continue; } if (/^(group|type|training|category)$/.test(k)) { o.group = slug(v.replace(/ armou?r$/i, '')); continue; } if (/^strength$/.test(k)) { o.str = num(v); continue; } }
        }
        if (kind === 'feats' && /^(category|type|kind)$/.test(k)) { o.cat = slug(v).replace(/_/g, '-'); continue; } if (kind === 'feats' && k === 'level') { o.level = num(v) || 1; continue; } if (kind === 'feats' && k === 'traits') { o.traits = split(v.toLowerCase()); continue; }
        if (kind === 'subclasses' && /^(class|for|of)$/.test(k)) { ref = v; continue; }
        if (!feat && ['classes', 'species', 'backgrounds', 'subclasses', 'custom'].includes(kind)) {
          if (k === 'speed') { (o.set ||= {}).speed = num(v) ?? 30; facts.push([kv[1], v]); continue; }
          if (/^(skills?|skill proficienc(y|ies)|trained skills?)$/.test(k)) { const ids = split(v).map(skill); if (ids.every(Boolean)) for (const i of ids) (o.prof ||= {})['skill.' + i] = 1; else if (!chooseSkills(o, v)) notes.push(`${o.name}: some of the skills in “${v}” are not known.`); facts.push([kv[1], v]); continue; }
          if (/^(tools?|tool proficienc(y|ies))$/.test(k)) { o.tools = split(v); facts.push([kv[1], v]); continue; } if (/^languages?$/.test(k)) { const w = split(v); if (w.length && !/choice|any|one|two/i.test(v)) o.languages = w; facts.push([kv[1], v]); continue; }
          if (/^(hit dice|hit die)$/.test(k)) { (o.set ||= {}).hd = +(/d(\d+)/i.exec(v)?.[1] || num(v) || 8); facts.push([kv[1], v]); continue; }
          if (/^(hit points|hp)( per level| each level)?$/.test(k) && num(v) != null) { (o.set ||= {})[kind === 'classes' ? 'classhp' : 'ancestryhp'] = num(v); if (!base) (o.add ||= {}).hp = num(v); facts.push([kv[1], v]); continue; }
          if (/^(saves?|saving throws?|save proficienc(y|ies))$/.test(k)) { for (const w of split(v)) { const a = ability(w), s = (base?.saves || []).find(x => x.name.toLowerCase() === w.toLowerCase()); if (s || a) (o.prof ||= {})[s?.id || 'save.' + a] = 1; } facts.push([kv[1], v]); continue; }
          if (/^armou?r( training| proficienc(y|ies))?$/.test(k)) { training(o, v, 'armor.'); facts.push([kv[1], v]); continue; } if (/^weapons?( training| proficienc(y|ies))?$/.test(k)) { training(o, v, 'weapon.'); facts.push([kv[1], v]); continue; }
          if (/^(like|same as|works like)$/.test(k)) { like = v; continue; } if (/^(spells|spellcasting|casts?)( like)?$/.test(k)) { o.castlike = v.replace(/^(spells |casts )?like (an? |the )?/i, ''); continue; }
          if (/^subclass(es)?( at)?( level)?$/.test(k) && num(v)) { o.sublevel = num(v); continue; }
          if (/^(starting )?feat$/.test(k)) { const id = known(v); if (id) (o.picks ||= []).push({ from: 'feats', id }); else notes.push(`${o.name}: the feat “${v}” was not found.`); facts.push([kv[1], v]); continue; }
          if (/^(starting )?(equipment|gear|kit)$/.test(k)) { (o.kits ||= []).push({ name: `${o.name} equipment`, items: v.split(/\s*[,;]\s*/).map(x => { const q = /^(\d+)\s*x?\s+(.*)$/i.exec(x), y = /^(.*?)\s*(?:x|×)\s*(\d+)$/i.exec(x); return q ? [q[2], +q[1]] : y ? [y[1], +y[2]] : [x.replace(/^an? /i, ''), 1]; }) }); continue; }
          if (/^(size|key ability|main ability|primary ability)$/.test(k)) { const a = /ability/.test(k) && ability(split(v.replace(/\bor\b/gi, ','))[0]); if (a) o.words = { key: a }; facts.push([kv[1], v]); continue; }
        }
      }
      const nt = /^([A-Z][^.:!?]{2,48})[.:]\s+(\S.*)$/.exec(line), title = nt && nt[1].split(' ').length <= 6 && nt[1].split(' ').every(w => /^([A-Z(0-9]|of|the|and|in|to|a|an|for|with|from|on|or)/.test(w));
      if (title && ['classes', 'species', 'subclasses', 'backgrounds', 'custom'].includes(kind)) { feature(nt[1], nt[2]); continue; }
      say((/^•/.test(t) ? '- ' : '') + line);
    }
    if (text.length) o.text = text.join('\n\n'); if (facts.length) o.facts = facts;
    if (!o.tag && o.text && !['spells', 'gear', 'weapons', 'armor'].includes(kind)) { const f = /^.*?[.!?](?=\s|$)/.exec(o.text)?.[0]; if (f && f.length < 110) o.tag = f; }
    return { o, ref, like };
  }

  const subs = [];
  for (const s of secs) {
    if (['abilities', 'skills', 'rules'].includes(s.id)) continue;
    if (s.id === 'conditions') { for (const i of items(s)) { const [n, t] = nameText(i.name); (R.conditions ||= []).push([n, [t, ...i.body.map(b => b.t)].filter(Boolean).join('\n\n')]); } continue; }
    if (s.id === 'coins') { for (const i of items(s)) for (const n of split(i.name)) (R.coins ||= []).push([slug(n), n]); continue; }
    const kind = s.id || 'custom', list = [];
    if (!s.id && !s.entries.length) { if (s.body.length) notes.push(`“${s.title}” has no entries under it, so it was left out.`); continue; }
    if (!s.entries.length) for (const b of s.body.filter(b => /^•/.test(b.t))) { const [n, t] = nameText(b.t.replace(/^•\s*/, '')); s.entries.push({ name: n, h: 9, body: t ? [{ t }] : [] }); }
    for (const e of s.entries) {
      const { o, ref, like } = read(e, kind); if (!o.id) continue;
      if (kind === 'spells') { o.kind = 'spell'; o.rank ??= 0; if (!o.lists) { o.lists = []; notes.push(`${o.name}: no “Classes:” line, so nobody can pick this spell yet.`); } }
      if (kind === 'weapons') { o.weapon = { group: 'simple', ability: o.weapon?.ranged ? 'DEX' : /finesse/i.test((o.weapon?.props || []).join()) ? 'best' : 'STR', ...o.weapon }; if (o.weapon.ability !== 'best' && !abil().some(a => a.id === o.weapon.ability)) delete o.weapon.ability; o.cat = 'Weapons'; if (!o.weapon.dice) notes.push(`${o.name}: no “Damage:” line.`); }
      if (kind === 'armor') { if (o.armor) { o.armor.group = o.group || 'light'; if (o.str) o.armor.str = o.str; } delete o.group; delete o.str; o.cat = 'Armor'; if (!o.armor && !o.shield) notes.push(`${o.name}: no “Armor Class:” line.`); }
      if (kind === 'gear') o.cat ||= 'Adventuring gear';
      if (kind === 'feats' && base) { const cats = new Set((base.lists?.feats || []).map(f => f.cat).filter(Boolean)); if (cats.size && !cats.has(o.cat)) o.cat = cats.has('general') ? 'general' : [...cats][0]; if (cats.size && o.cat === 'class' && !o.traits) notes.push(`${o.name}: say which class it is for with a “Traits:” line.`); }
      if (kind === 'subclasses') { subs.push({ o, ref }); continue; }
      if (kind === 'classes') finishClass(o, like);
      list.push(o);
    }
    if (kind === 'custom') { const id = slug(s.title), of = /^(?:choose|pick)[: ]+(\d+|one|two|three|four|five|six)/i, n = s.body.map(b => of.exec(b.t)?.[1]).find(Boolean); (R.lists[id] ||= []).push(...list); custom.push({ id, label: s.title, help: s.body.map(b => b.t).filter(t => t && !of.test(t)).join(' ').slice(0, 300) || undefined, choices: [{ id: 'pick', label: s.title, from: id, count: +n || NUMBERS[n?.toLowerCase()] || 1 }] }); }
    else (R.lists[['weapons', 'armor'].includes(kind) ? 'gear' : kind] ||= []).push(...list);
  }
  function finishClass(o, like) {
    const L = base?.lists?.classes || [], find = n => L.find(c => c.name.toLowerCase() === String(n || '').trim().toLowerCase());
    const model = find(like) || find(o.castlike) || L[0], keep = JSON.parse(JSON.stringify((model?.choices || []).filter(c => typeof c.from === 'string' && ['feats', 'skills', 'abilities'].includes(c.step) && c.id !== 'skills' && (!c.where?.cat || c.where.cat !== 'fighting-style') && !(like == null && c.only)))), old = model && slug(model.name);
    for (const c of keep) if (c.where?.traits) c.where.traits = [].concat(c.where.traits).map(t => t === old ? o.id : t);
    if (keep.length) o.choices = [...(o.choices || []), ...keep]; if (model?.tags && base?.id?.includes('f2e')) o.tags = [o.id];
    if (like && !find(like)) notes.push(`${o.name}: “${like}” is not a class in the game these rules start from.`);
    if (find(like)) { const M = find(like); for (const k of ['set', 'prof', 'tables']) o[k] = { ...(M[k] || {}), ...(o[k] || {}) }; if (M.cast && !o.castlike) o.castlike = M.name; if (!o.kits && M.kits) o.kits = M.kits; if (!(o.choices || []).some(c => c.id === 'skills')) { const c = M.choices?.find(x => x.id === 'skills'); if (c) o.choices.push(c); } }
    if (o.castlike) { const M = find(o.castlike); if (M?.cast) { o.cast = { ...M.cast, id: o.id, name: `${o.name} spells`, where: { ...(M.cast.where || {}), ...(M.cast.where?.lists ? { lists: [M.name, o.name] } : {}) } }; o.tables = { ...(M.tables || {}), ...(o.tables || {}) }; if (M.prof) for (const [k, v] of Object.entries(M.prof)) if (/^cast/.test(k)) (o.prof ||= {})[k] = v; } else notes.push(`${o.name}: “${o.castlike}” does not cast spells in the game these rules start from.`); }
    delete o.castlike;
  }
  for (const { o, ref } of subs) { const mine = (R.lists.classes || []).find(c => c.name.toLowerCase() === String(ref || '').toLowerCase()); if (mine) { let c = (mine.choices ||= []).find(x => x.id === 'subclass'); if (!c) mine.choices.push(c = { id: 'subclass', level: mine.sublevel || 3, step: 'class', label: `${mine.name} subclass`, from: [] }); c.from.push(o); } else if (ref && listOf(base || { lists: {} }, 'classes').some(c => c.name.toLowerCase() === ref.toLowerCase())) extend.push({ list: 'classes', name: ref, choice: 'subclass', options: [o] }); else notes.push(`${o.name}: say which class it belongs to, for example “## ${o.name} (Fighter)”.`); }
  for (const c of R.lists.classes || []) delete c.sublevel;
  if (extend.length) R.extend = extend; if (R.remove?.weapons) { R.remove.gear = R.remove.weapons; delete R.remove.weapons; }

  /* 4. a game of its own gets steps from what the document holds */
  if (base) { if (custom.length) R.steps = custom; }
  else {
    const has = k => R.lists[k]?.length, one = (id, k, label) => has(k) && { id, label, main: { from: k, label } };
    R.check ||= { dice: '1d20' }; R.people = ['species', 'class']; if (has('classes') && !R.level) R.level = { min: 1, max: 20 };
    R.ranks = { names: ['', 'Trained'], value: 'if(rank>=1, 2, 0)' }; R.vars = { speed: '0', ...R.vars }; if (R.lists.species?.some(o => o.set?.speed)) (R.stats ||= []).push({ id: 'speed', label: 'Speed', value: 'speed + bonus.speed' });
    if (R.hp) R.hp.max += ' + bonus.hp'; if (R.lists.gear?.some(g => g.weapon)) R.attack = { hit: 'wmod + value + wbonus', dmg: 'wmod + wbonus', best: (R.abilities?.list || []).slice(0, 2).map(a => a.id) };
    R.steps = [one('class', 'classes', 'Class'), one('species', 'species', 'Species'), one('background', 'backgrounds', 'Background'), R.abilities && { id: 'abilities', label: 'Abilities', kind: 'abilities' }, R.skills && { id: 'skills', label: 'Skills', choices: (R.lists.classes || []).some(c => c.choices?.some(x => x.id === 'skills')) ? [] : [{ id: 'trained', label: 'Trained skills', count: Math.min(4, R.skills.length), as: 'prof', prefix: 'skill.', from: 'skills' }] }, ...custom, has('feats') && { id: 'feats', label: 'Feats', choices: [{ id: 'feats', label: 'Feats', count: 1, from: 'feats' }] }, has('spells') && { id: 'spells', label: 'Spells', choices: [{ id: 'known', label: 'Spells', count: Math.min(4, R.lists.spells.length), from: 'spells' }] }, { id: 'gear', label: 'Equipment', kind: 'gear' }, { id: 'details', label: 'Details', kind: 'details' }].filter(Boolean);
    R.fields = [{ id: 'looks', label: 'Appearance', rows: 2 }, { id: 'story', label: 'Story', rows: 4 }]; if (has('spells')) notes.splice(0, notes.length, ...notes.filter(n => !/nobody can pick/.test(n)));
    if (!R.rests && R.hp) R.rests = [{ id: 'long', label: 'Full rest', reset: ['short', 'long'], hp: true }];
  }
  for (const k of Object.keys(R)) if (R[k] === undefined || R[k] === '') delete R[k];
  return { rules: R, notes };
}

/* "Starts from: Fifth Edition Dungeons, 2024 rules" anywhere near the top names the game. */
export function namedBase(lines, games) {
  for (const l of lines.slice(0, 40)) { const m = /^(?:starts? from|based on|base|game):\s*(.+)$/i.exec((l.t || '').trim()); if (!m) continue; const v = m[1].toLowerCase(); if (/nothing|scratch|none|own/.test(v)) return ''; const g = games.find(g => [g.id, g.name, g.short, ...(g.was || [])].some(n => n.toLowerCase() === v)); if (g) return g.id; if (/starfinder|find your stars|sci-?fi/.test(v)) return 'sf2e'; if (/pathfinder|find your path|\bpf|second edition|\b2e/.test(v)) return 'pf2e'; if (/2014/.test(v)) return 'dnd5e-2014'; if (/5e|fifth|d&d|dungeons|2024|spelljammer/.test(v)) return 'dnd5e-2024'; return games.find(g => v.includes(g.name.toLowerCase().split(/[ ,]/)[0]))?.id ?? null; }
  return null;
}

export const EXAMPLE = `# Sky Harbor

Starts from: Fifth Edition Dungeons, 2024 rules
Credits: Example rules by Plot & Party. Change anything.
Remove: Sorcerer, Orc

## Species

### Cloudborn
People of the floating towns, light on their feet.
Size: Medium
Speed: 35 feet
Soft Landing. You take no damage from a fall of 60 feet or less.
Level 5: Gust Step. Once per long rest you can fly for one minute.

## Backgrounds

### Dock Runner
You grew up carrying parcels between airships.
Skills: Acrobatics, Persuasion
Feat: Alert
Equipment: Dagger, Rope, 2 Oil

## Classes

### Skyhand
Sailors who fight in the rigging.
Hit die: d10
Saving throws: Strength, Dexterity
Skills: choose 2 from Acrobatics, Athletics, Perception, Survival
Armor: light, medium
Weapons: simple, martial
Subclass at level: 3
Level 1: Rigging Fighter. You can climb at your full speed.
Level 2: Swing Across. As a bonus action, move 20 feet along a rope.

## Subclasses

### Storm Rider (Skyhand)
Level 3: Lightning Rope. Your rope attacks deal an extra 1d6 lightning damage.

### Deck Guard (Fighter)
Level 3: Hold the Rail. You can't be knocked prone while you hold on to something.

## Feats

### Sure Footed
Adds: Armor Class +1, Speed +5
You never slip on a wet deck.

## Spells

### Calm Wind
Level: 1
Classes: Druid, Wizard
School: Transmutation
Casting time: Action
Range: 60 feet
Duration: 10 minutes
The wind drops in a 60-foot circle around a point you can see.

## Weapons

### Boarding Hook
Damage: 1d8 piercing
Type: martial
Properties: Finesse, Reach
Cost: 10 gp

## Conditions

- Windblown: You have disadvantage on ranged attacks until you land.
`;

/* What to paste into an AI chat, with the group's own notes, to get a document in this shape. */
export const PROMPT = `Rewrite my game notes as one plain text document in exactly the shape of the example below, so my character builder can read it. Keep my rules as they are; don't invent any. Use "# " for the title, "## " for these sections only: Abilities, Skills, Species, Backgrounds, Classes, Subclasses, Feats, Spells, Weapons, Armor, Gear, Conditions, Coins. Use "### " for each entry, and simple "Word: value" lines for numbers. Leave out sections I have nothing for. If my notes don't build on a game, write "Starts from: nothing" and add "Dice:" and "Hit points:" lines, such as "Hit points: 10 + CON". Write features as "Level 3: Name. What it does."

THE EXAMPLE

${EXAMPLE}
MY NOTES

`;
