// Multi-account permission tests for the campaign platform.
// Run against a local Supabase (supabase start; supabase db reset):
//   SB_URL=http://127.0.0.1:54321 SB_KEY=<publishable key> npm test
// Two Dungeon Masters and three players across two campaigns. GM B is also a player in campaign A.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SB_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SB_KEY;
if (!KEY) throw new Error('Set SB_KEY to the local publishable key');
const run = Date.now().toString(36);
const mk = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const U = {};
const ok = r => { if (r.error) throw new Error(r.error.message); return r.data; };
const denied = r => assert.ok(r.error, 'expected an error but the call succeeded');
let A, B, invA, invB, chA = {}, chB = {};

async function user(name) {
  const sb = mk();
  const email = `${name}-${run}@example.com`;
  const { data, error } = await sb.auth.signUp({ email, password: 'correct-horse-9', options: { data: { display_name: name } } });
  if (error) throw error;
  assert.ok(data.session, 'local auth should not need email confirmation');
  return { sb, id: data.user.id, email };
}

after(() => { for (const n of Object.keys(U)) U[n].sb.realtime?.disconnect(); });

before(async () => {
  for (const n of ['gmA', 'gmB', 'p1', 'p2', 'p3']) U[n] = await user(n);
  U.anon = { sb: mk() };
});

test('campaign creation makes the creator the DM and builds channels', async () => {
  A = ok(await U.gmA.sb.rpc('create_campaign', { p_name: 'Dawning Sea A', p_description: 'first' }));
  B = ok(await U.gmB.sb.rpc('create_campaign', { p_name: 'Dawning Sea B', p_description: 'second', p_settings: { require_approval: true } }));
  const chans = ok(await U.gmA.sb.from('channels').select('id,key,gm_post_only').eq('campaign_id', A));
  assert.equal(chans.length, 6);
  chans.forEach(c => chA[c.key] = c.id);
  ok(await U.gmB.sb.from('channels').select('id,key').eq('campaign_id', B)).forEach(c => chB[c.key] = c.id);
  // nobody else can read the campaign yet
  assert.equal(ok(await U.p1.sb.from('campaigns').select('id')).length, 0);
  assert.equal(ok(await U.gmB.sb.from('campaigns').select('id').eq('id', A)).length, 0);
  // direct inserts into campaigns are not allowed
  denied(await U.p1.sb.from('campaigns').insert({ name: 'sneaky' }));
});

test('invites: preview, join, approval, revoke', async () => {
  invA = ok(await U.gmA.sb.from('campaign_invites').insert({ campaign_id: A }).select().single());
  invB = ok(await U.gmB.sb.from('campaign_invites').insert({ campaign_id: B }).select().single());
  // players cannot make invites
  denied(await U.p1.sb.from('campaign_invites').insert({ campaign_id: A }));
  const info = ok(await U.anon.sb.rpc('invite_info', { p_code: invA.code }));
  assert.equal(info.valid, true); assert.equal(info.name, 'Dawning Sea A'); assert.equal(info.gm, 'gmA');
  assert.equal(info.campaign_id, A);
  // anonymous visitors cannot join
  denied(await U.anon.sb.rpc('join_campaign', { p_code: invA.code }));
  for (const n of ['p1', 'p2', 'gmB']) assert.equal(ok(await U[n].sb.rpc('join_campaign', { p_code: invA.code })).status, 'active');
  // campaign B needs approval
  assert.equal(ok(await U.p3.sb.rpc('join_campaign', { p_code: invB.code })).status, 'pending');
  assert.equal(ok(await U.p2.sb.rpc('join_campaign', { p_code: invB.code })).status, 'pending');
  // pending players see no chat
  assert.equal(ok(await U.p3.sb.from('messages').select('id').eq('campaign_id', B)).length, 0);
  denied(await U.p3.sb.rpc('manage_member', { p_campaign: B, p_user: U.p3.id, p_action: 'approve' }));
  ok(await U.gmB.sb.rpc('manage_member', { p_campaign: B, p_user: U.p3.id, p_action: 'approve' }));
  ok(await U.gmB.sb.rpc('manage_member', { p_campaign: B, p_user: U.p2.id, p_action: 'approve' }));
  // revoked invites stop working
  ok(await U.gmA.sb.from('campaign_invites').update({ revoked_at: new Date().toISOString() }).eq('id', invA.id));
  const late = await user('late');
  denied(await late.sb.rpc('join_campaign', { p_code: invA.code }));
  assert.equal(ok(await late.sb.rpc('invite_info', { p_code: invA.code })).valid, false);
  // roles are per campaign: gmB is a player in A
  assert.equal(ok(await U.gmB.sb.rpc('is_gm', { cid: A })), false);
  assert.equal(ok(await U.gmB.sb.rpc('is_gm', { cid: B })), true);
  // members cannot change their own role
  const self = await U.p1.sb.from('campaign_members').update({ role: 'gm' }).eq('campaign_id', A).eq('user_id', U.p1.id).select();
  assert.ok(self.error || self.data.length === 0);
  assert.equal(ok(await U.p1.sb.rpc('is_gm', { cid: A })), false);
});

test('dashboard lists only your campaigns', async () => {
  const p2 = ok(await U.p2.sb.rpc('my_campaigns'));
  assert.deepEqual(p2.map(c => c.name).sort(), ['Dawning Sea A', 'Dawning Sea B']);
  const p3 = ok(await U.p3.sb.rpc('my_campaigns'));
  assert.deepEqual(p3.map(c => c.name), ['Dawning Sea B']);
  const gmb = ok(await U.gmB.sb.rpc('my_campaigns'));
  assert.equal(gmb.find(c => c.id === A).role, 'player');
  assert.equal(gmb.find(c => c.id === B).role, 'gm');
});

test('characters: owner and campaign DM only', async () => {
  const data = { id: 'c1', name: 'Mara', level: 3, people: 'Human', coins: { crown: 5 }, gear: [], godshard: { bound: false } };
  ok(await U.p1.sb.from('characters').upsert({ owner: U.p1.id, id: 'c1', name: 'Mara', data }));
  ok(await U.p1.sb.rpc('select_character', { p_campaign: A, p_char: 'c1' }));
  // cannot attach someone else's character id
  ok(await U.p2.sb.from('characters').upsert({ owner: U.p2.id, id: 'c2', name: 'Nico', data: { ...data, id: 'c2', name: 'Nico' } }));
  denied(await U.p2.sb.rpc('select_character', { p_campaign: A, p_char: 'c1' }));
  ok(await U.p2.sb.rpc('select_character', { p_campaign: A, p_char: 'c2' }));
  // same character cannot sail in two campaigns
  denied(await U.p2.sb.rpc('select_character', { p_campaign: B, p_char: 'c2' }));
  // GM A sees both sheets; other players and the other DM do not
  assert.equal(ok(await U.gmA.sb.from('characters').select('id')).length, 2);
  assert.equal(ok(await U.p2.sb.from('characters').select('id').eq('owner', U.p1.id)).length, 0);
  assert.equal(ok(await U.gmB.sb.from('characters').select('id').eq('owner', U.p1.id)).length, 0);
  // players cannot write someone else's sheet, even the GM's direct update is blocked (must use the function)
  const w = await U.p2.sb.from('characters').update({ name: 'x' }).eq('owner', U.p1.id).select();
  assert.equal((w.data || []).length, 0);
  const g = await U.gmA.sb.from('characters').update({ name: 'x' }).eq('owner', U.p1.id).select();
  assert.equal((g.data || []).length, 0);
  // GM adjustments and rewards
  ok(await U.gmA.sb.rpc('gm_update_character', { p_campaign: A, p_user: U.p1.id, p_patch: { hp: 7, conditions: ['Poisoned'] }, p_reason: 'Poison dart' }));
  ok(await U.gmA.sb.rpc('gm_award', { p_campaign: A, p_users: [U.p1.id, U.p2.id], p_xp: 300, p_coins: { crown: 10 }, p_items: [{ item: 'Pearl', qty: 2 }], p_reason: 'Wreck salvage' }));
  const mine = ok(await U.p1.sb.from('characters').select('data,version').eq('id', 'c1').single());
  assert.equal(mine.data.hp, 7); assert.equal(mine.data.xp, 300); assert.equal(mine.data.coins.crown, 15);
  assert.deepEqual(mine.data.gear.map(g => [g.item, g.qty]), [['Pearl', 2]]);
  assert.ok(mine.version >= 3);
  denied(await U.p1.sb.rpc('gm_award', { p_campaign: A, p_users: [U.p1.id], p_xp: 99999 }));
  denied(await U.gmB.sb.rpc('gm_update_character', { p_campaign: A, p_user: U.p1.id, p_patch: { hp: 1 } }));
  // history exists for recovery and is private
  assert.ok(ok(await U.p1.sb.from('character_history').select('id')).length >= 1);
  assert.equal(ok(await U.gmA.sb.from('character_history').select('id')).length, 0);
  // party roster shows names, not sheets
  const party = ok(await U.p2.sb.rpc('party', { p_campaign: A }));
  assert.ok(party.find(r => r.char_name === 'Mara'));
  assert.equal(ok(await U.p3.sb.rpc('party', { p_campaign: A })).length, 0);
});

test('GM-only material never reaches players', async () => {
  ok(await U.gmA.sb.from('gm_notes').insert({ campaign_id: A, title: 'The twist', body: 'The harbormaster is the cultist' }));
  assert.equal(ok(await U.p1.sb.from('gm_notes').select('id')).length, 0);
  assert.equal(ok(await U.gmB.sb.from('gm_notes').select('id').eq('campaign_id', A)).length, 0);
  denied(await U.p1.sb.from('gm_notes').insert({ campaign_id: A, title: 'x' }));

  ok(await U.gmA.sb.from('codex').insert([
    { campaign_id: A, kind: 'npc', name: 'Hidden villain', audience: 'gm' },
    { campaign_id: A, kind: 'npc', name: 'Harbormaster', audience: 'party' },
    { campaign_id: A, kind: 'quest', name: 'Mara only', audience: 'some', audience_users: [U.p1.id] }], { defaultToNull: false }));
  const p1 = ok(await U.p1.sb.from('codex').select('name')).map(r => r.name).sort();
  const p2 = ok(await U.p2.sb.from('codex').select('name')).map(r => r.name).sort();
  assert.deepEqual(p1, ['Harbormaster', 'Mara only']);
  assert.deepEqual(p2, ['Harbormaster']);
  assert.equal(ok(await U.p3.sb.from('codex').select('name')).length, 0);

  const node = ok(await U.gmA.sb.from('adventure_nodes').insert({ campaign_id: A, kind: 'adventure', title: 'Secret book' }).select().single());
  assert.equal(ok(await U.p1.sb.from('adventure_nodes').select('id')).length, 0);
  denied(await U.p1.sb.from('adventure_nodes').insert({ campaign_id: A, kind: 'adventure', title: 'x' }));
  denied(await U.p1.sb.from('scene_progress').insert({ campaign_id: A, node_id: node.id }));
  // export is GM only
  denied(await U.p1.sb.rpc('export_campaign', { p_campaign: A }));
  assert.equal(ok(await U.gmA.sb.rpc('export_campaign', { p_campaign: A })).gm_notes.length, 1);
});

test('encounters: players see only the safe mirror', async () => {
  const e = ok(await U.gmA.sb.from('encounters').insert({ campaign_id: A, name: 'Reef ambush' }).select().single());
  ok(await U.gmA.sb.from('combatants').insert([
    { encounter_id: e.id, campaign_id: A, name: 'Sahuagin captain', public_name: 'Scaled raider', kind: 'monster', hp: 30, hp_max: 40, ac: 15, initiative: 18, statblock: { secret: 'trident' } },
    { encounter_id: e.id, campaign_id: A, name: 'Ambusher in the reeds', kind: 'monster', hp: 10, hp_max: 10, hidden: true, initiative: 12 },
    { encounter_id: e.id, campaign_id: A, name: 'Mara', kind: 'pc', member_user: U.p1.id, hp: 20, hp_max: 28, initiative: 10 }], { defaultToNull: false }));
  // prepared encounters are invisible
  assert.equal(ok(await U.p1.sb.from('combatant_public').select('*')).length, 0);
  ok(await U.gmA.sb.from('encounters').update({ status: 'active', round: 1 }).eq('id', e.id));
  const view = ok(await U.p1.sb.from('combatant_public').select('*').order('ord'));
  assert.deepEqual(view.map(v => v.name), ['Scaled raider', 'Mara']);
  assert.equal(view[0].hp, null); assert.equal(view[0].health, 'Hurt');
  assert.equal(view[1].hp, 20);
  assert.ok(!('statblock' in view[0]));
  assert.equal(ok(await U.p1.sb.from('encounters').select('id')).length, 0);
  assert.equal(ok(await U.p1.sb.from('combatants').select('id')).length, 0);
  assert.equal(ok(await U.p3.sb.from('combatant_public').select('id')).length, 0);
  denied(await U.p1.sb.from('combatant_public').insert({ id: e.id, encounter_id: e.id, campaign_id: A, name: 'x', kind: 'pc', health: 'x' }));
  // reinforcements appear when revealed
  ok(await U.gmA.sb.from('combatants').update({ hidden: false }).eq('encounter_id', e.id).eq('hidden', true));
  assert.equal(ok(await U.p1.sb.from('combatant_public').select('id')).length, 3);
  const ep = ok(await U.p1.sb.from('encounter_public').select('*').single());
  assert.equal(ep.round, 1); assert.ok(ep.current);
});

test('chat: members only, DM-only channels, no forged rolls, own edits only', async () => {
  const m = ok(await U.p1.sb.from('messages').insert({ campaign_id: A, channel_id: chA.general, body: 'Ahoy @p2', mentions: [U.p2.id] }).select().single());
  assert.equal(m.author, U.p1.id);
  denied(await U.p3.sb.from('messages').insert({ campaign_id: A, channel_id: chA.general, body: 'let me in' }));
  assert.equal(ok(await U.p3.sb.from('messages').select('id').eq('campaign_id', A)).length, 0);
  // channel from another campaign
  denied(await U.p1.sb.from('messages').insert({ campaign_id: A, channel_id: chB.general, body: 'x' }));
  denied(await U.p1.sb.from('messages').insert({ campaign_id: A, channel_id: chA.announcements, body: 'I am the DM now' }));
  ok(await U.gmA.sb.from('messages').insert({ campaign_id: A, channel_id: chA.announcements, body: 'Session Friday' }));
  denied(await U.p1.sb.from('messages').insert({ campaign_id: A, channel_id: chA.general, body: 'nat 20 honest', roll_id: m.id }));
  const forged = await U.p1.sb.from('messages').insert({ campaign_id: A, channel_id: chA.general, body: 'x', author: U.p2.id }).select().single();
  assert.equal(forged.data.author, U.p1.id);
  const edit = await U.p2.sb.from('messages').update({ body: 'p1 smells' }).eq('id', m.id).select();
  assert.ok(edit.error || edit.data.length === 0);
  denied(await U.p1.sb.from('messages').update({ pinned: true }).eq('id', m.id));
  ok(await U.gmA.sb.from('messages').update({ pinned: true }).eq('id', m.id));
  ok(await U.p2.sb.from('message_reactions').insert({ message_id: m.id, campaign_id: A, emoji: '⚓' }));
  denied(await U.p3.sb.from('message_reactions').insert({ message_id: m.id, campaign_id: A, emoji: '⚓' }));
  const un = ok(await U.p2.sb.rpc('unread', { p_campaign: A }));
  assert.ok(un.channels[chA.general] >= 1); assert.equal(un.mentions, 1);
  ok(await U.p2.sb.rpc('mark_read', { p_channel: chA.general }));
  assert.equal(ok(await U.p2.sb.rpc('unread', { p_campaign: A })).channels[chA.general], undefined);
});

test('dice: rolled on the server with the right visibility', async () => {
  const pub = ok(await U.p1.sb.rpc('roll_dice', { p_campaign: A, p_expression: '1d20+5', p_label: 'Athletics', p_visibility: 'public', p_as_name: 'Mara', p_mode: 'advantage' }));
  assert.equal(pub.detail.terms[0].rolls.length, 2);
  assert.equal(pub.total, Math.max(...pub.detail.terms[0].rolls) + 5);
  const inChat = ok(await U.p2.sb.from('messages').select('body,roll_id').eq('roll_id', pub.id));
  assert.equal(inChat.length, 1); assert.match(inChat[0].body, /Mara rolled Athletics/);
  const priv = ok(await U.p1.sb.rpc('roll_dice', { p_campaign: A, p_expression: '2d6', p_visibility: 'private' }));
  const gm = ok(await U.p1.sb.rpc('roll_dice', { p_campaign: A, p_expression: '1d20', p_visibility: 'gm' }));
  const wh = ok(await U.p1.sb.rpc('roll_dice', { p_campaign: A, p_expression: '1d4', p_visibility: 'whisper', p_whisper_to: [U.gmB.id] }));
  const seen = async n => ok(await U[n].sb.from('dice_rolls').select('id').eq('campaign_id', A)).map(r => r.id);
  const p2 = await seen('p2'), gmA = await seen('gmA'), gmB = await seen('gmB'), p1 = await seen('p1');
  assert.deepEqual(p2, [pub.id]);
  assert.deepEqual(new Set(gmA), new Set([pub.id, gm.id]));
  assert.deepEqual(new Set(gmB), new Set([pub.id, wh.id]));
  assert.equal(p1.length, 4);
  assert.ok(!gmA.includes(priv.id));
  assert.equal((await seen('p3')).length, 0);
  // rolls cannot be written or changed directly
  denied(await U.p1.sb.from('dice_rolls').insert({ campaign_id: A, roller: U.p1.id, expression: '1d20', visibility: 'public', detail: {}, total: 20 }));
  const upd = await U.p1.sb.from('dice_rolls').update({ total: 20 }).eq('id', pub.id).select();
  assert.ok(upd.error || upd.data.length === 0);
  const del = await U.p1.sb.from('messages').delete().eq('roll_id', pub.id).select();
  assert.ok(del.error || del.data.length === 0);
  denied(await U.p3.sb.rpc('roll_dice', { p_campaign: A, p_expression: '1d20' }));
  denied(await U.p1.sb.rpc('roll_dice', { p_campaign: A, p_expression: '1d20; drop table x' }));
  denied(await U.p1.sb.rpc('roll_dice', { p_campaign: A, p_expression: '1d4', p_visibility: 'whisper', p_whisper_to: [U.p3.id] }));
  // the whole range is reachable and stays in bounds
  const totals = new Set();
  for (let i = 0; i < 12; i++) { const r = ok(await U.p1.sb.rpc('roll_dice', { p_campaign: A, p_expression: '50d4', p_visibility: 'private' })); r.detail.terms[0].rolls.forEach(v => totals.add(v)); }
  assert.deepEqual([...totals].sort(), [1, 2, 3, 4]);
});

test('private messages stay between participants', async () => {
  const t = ok(await U.p1.sb.rpc('start_dm', { p_campaign: A, p_users: [U.gmA.id] }));
  ok(await U.p1.sb.from('dm_messages').insert({ thread_id: t, campaign_id: A, body: 'I pocket the idol' }));
  assert.equal(ok(await U.gmA.sb.from('dm_messages').select('body').eq('thread_id', t)).length, 1);
  assert.equal(ok(await U.p2.sb.from('dm_messages').select('id').eq('thread_id', t)).length, 0);
  denied(await U.p2.sb.from('dm_messages').insert({ thread_id: t, campaign_id: A, body: 'eavesdrop' }));
  // players can talk privately without the DM reading
  const pp = ok(await U.p1.sb.rpc('start_dm', { p_campaign: A, p_users: [U.p2.id] }));
  ok(await U.p2.sb.from('dm_messages').insert({ thread_id: pp, campaign_id: A, body: 'secret plan' }));
  assert.equal(ok(await U.gmA.sb.from('dm_messages').select('id').eq('thread_id', pp)).length, 0);
  // no DMs with people outside the campaign
  denied(await U.p1.sb.rpc('start_dm', { p_campaign: A, p_users: [U.p3.id] }));
  // private messages are not in channels
  assert.equal(ok(await U.p2.sb.from('messages').select('id').ilike('body', '%idol%')).length, 0);
  const un = ok(await U.gmA.sb.rpc('unread', { p_campaign: A }));
  assert.equal(un.dms[t], 1);
  // deleting a conversation hides it for that person only, and only they can do it
  denied(await U.p2.sb.rpc('dm_delete', { p_thread: t }));
  ok(await U.p1.sb.rpc('dm_delete', { p_thread: t }));
  assert.equal(ok(await U.p1.sb.from('dm_messages').select('id').eq('thread_id', t)).length, 0);
  assert.equal(ok(await U.gmA.sb.from('dm_messages').select('id').eq('thread_id', t)).length, 1);
  assert.equal(ok(await U.p1.sb.from('dm_members').select('hidden').eq('thread_id', t).eq('user_id', U.p1.id))[0].hidden, true);
  denied(await U.p1.sb.from('dm_members').update({ cleared_at: '1970-01-01' }).eq('thread_id', t).eq('user_id', U.p1.id));
  assert.equal(ok(await U.p1.sb.from('dm_messages').select('id').eq('thread_id', t)).length, 0);
  ok(await U.gmA.sb.from('dm_messages').insert({ thread_id: t, campaign_id: A, body: 'about that idol' }));
  assert.deepEqual(ok(await U.p1.sb.from('dm_messages').select('body').eq('thread_id', t)).map(m => m.body), ['about that idol']);
  assert.equal(ok(await U.p1.sb.from('dm_members').select('hidden').eq('thread_id', t).eq('user_id', U.p1.id))[0].hidden, false);
});

test('private messages: whoever started a conversation can add people, who read from then on', async () => {
  const read = async (u, t) => ok(await U[u].sb.from('dm_messages').select('body').eq('thread_id', t).order('created_at')).map(m => m.body);
  const t = ok(await U.p1.sb.rpc('start_dm', { p_campaign: A, p_users: [U.p2.id], p_title: 'The heist' }));
  ok(await U.p1.sb.from('dm_messages').insert({ thread_id: t, campaign_id: A, body: 'before' }));
  // not someone who was only invited to it, not an outsider, not the DM
  for (const u of ['p2', 'gmA', 'gmB', 'p3']) denied(await U[u].sb.rpc('dm_add', { p_thread: t, p_users: [U.gmB.id] }));
  denied(await U.anon.sb.rpc('dm_add', { p_thread: t, p_users: [U.gmB.id] }));
  denied(await U.p1.sb.from('dm_members').insert({ thread_id: t, user_id: U.gmB.id }));
  // only people in the campaign, all or nothing; nobody twice
  denied(await U.p1.sb.rpc('dm_add', { p_thread: t, p_users: [U.gmB.id, U.p3.id] }));
  assert.deepEqual(await read('gmB', t), []);
  denied(await U.p1.sb.rpc('dm_add', { p_thread: t, p_users: [U.p2.id] }));
  denied(await U.p1.sb.rpc('dm_add', { p_thread: t, p_users: [] }));
  const m = ok(await U.p1.sb.rpc('dm_add', { p_thread: t, p_users: [U.gmB.id, U.gmB.id, U.p2.id] }));
  assert.match(m.body, /^➕ Added gmB to/); assert.equal(m.author, U.p1.id);
  assert.equal(ok(await U.gmB.sb.rpc('unread', { p_campaign: A })).dms[t], 1);
  ok(await U.p2.sb.from('dm_messages').insert({ thread_id: t, campaign_id: A, body: 'after' }));
  assert.deepEqual(await read('gmB', t), [m.body, 'after']);
  assert.deepEqual(await read('p2', t), ['before', m.body, 'after']);
  assert.deepEqual(await read('gmA', t), []);
  ok(await U.gmB.sb.from('dm_messages').insert({ thread_id: t, campaign_id: A, body: 'hello' }));
  // the person added cannot add others; the DM can add to a conversation they started
  denied(await U.gmB.sb.rpc('dm_add', { p_thread: t, p_users: [U.gmA.id] }));
  const g = ok(await U.gmA.sb.rpc('start_dm', { p_campaign: A, p_users: [U.p1.id], p_title: 'DM and friends' }));
  ok(await U.gmA.sb.rpc('dm_add', { p_thread: g, p_users: [U.p2.id] }));
  assert.equal((await read('p2', g)).length, 1);
});

test('journal: players submit, DM publishes', async () => {
  const j = ok(await U.p1.sb.from('journal_entries').insert({ campaign_id: A, title: 'Strange tattoo', body: 'On the harbormaster', status: 'submitted' }).select().single());
  denied(await U.p1.sb.from('journal_entries').insert({ campaign_id: A, title: 'x', status: 'published' }));
  assert.equal(ok(await U.p2.sb.from('journal_entries').select('id')).length, 0);
  assert.equal(ok(await U.gmA.sb.from('journal_entries').select('id')).length, 1);
  denied(await U.p1.sb.from('journal_entries').update({ status: 'published' }).eq('id', j.id));
  ok(await U.gmA.sb.from('journal_entries').update({ status: 'published' }).eq('id', j.id));
  assert.equal(ok(await U.p2.sb.from('journal_entries').select('id')).length, 1);
  ok(await U.gmA.sb.from('journal_entries').insert({ campaign_id: A, title: 'True name', status: 'gm' }));
  assert.equal(ok(await U.p2.sb.from('journal_entries').select('id')).length, 1);
  // editing a published entry sends it back for approval
  const back = ok(await U.p1.sb.from('journal_entries').update({ body: 'changed' }).eq('id', j.id).select().single());
  assert.equal(back.status, 'submitted');
});

test('sessions and RSVPs', async () => {
  const s = ok(await U.gmA.sb.from('campaign_sessions').insert({ campaign_id: A, number: 1, title: 'Into the fog', starts_at: new Date(Date.now() + 864e5).toISOString() }).select().single());
  denied(await U.p1.sb.from('campaign_sessions').insert({ campaign_id: A, title: 'x' }));
  ok(await U.p1.sb.from('session_rsvps').insert({ session_id: s.id, campaign_id: A, status: 'yes' }));
  denied(await U.p1.sb.from('session_rsvps').insert({ session_id: s.id, campaign_id: A, status: 'no', user_id: U.p2.id }));
  denied(await U.p3.sb.from('session_rsvps').insert({ session_id: s.id, campaign_id: A, status: 'yes' }));
  assert.equal(ok(await U.p3.sb.from('campaign_sessions').select('id')).length, 0);
  ok(await U.gmA.sb.from('campaign_sessions').update({ recap: 'We sailed.', status: 'ended' }).eq('id', s.id));
  ok(await U.gmA.sb.rpc('publish_recap', { p_session: s.id }));
  denied(await U.p1.sb.rpc('publish_recap', { p_session: s.id }));
  const dash = ok(await U.p1.sb.rpc('my_campaigns'));
  assert.ok(dash[0].activity.length > 0);
});

test('player emails: only the campaign DM, only active members', async () => {
  const list = ok(await U.gmA.sb.rpc('campaign_emails', { p_campaign: A }));
  const active = ok(await U.gmA.sb.from('campaign_members').select('user_id').eq('campaign_id', A).eq('status', 'active')).map(m => m.user_id).filter(id => id !== U.gmA.id);
  assert.deepEqual(list.map(x => x.user_id).sort(), active.sort());
  assert.equal(list.find(x => x.user_id === U.p1.id).email, U.p1.email);
  for (const n of ['p1', 'p3', 'gmB', 'anon']) denied(await U[n].sb.rpc('campaign_emails', { p_campaign: A }));
});

test('storage: DM files stay private until shared', async () => {
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const path = `${A}/gm/map-${run}.png`;
  ok(await U.gmA.sb.storage.from('files').upload(path, png, { contentType: 'image/png' }));
  denied(await U.p1.sb.storage.from('files').download(path));
  denied(await U.p1.sb.storage.from('files').upload(`${A}/gm/evil.png`, png, { contentType: 'image/png' }));
  denied(await U.p3.sb.storage.from('files').upload(`${A}/shared/${U.p3.id}/x.png`, png, { contentType: 'image/png' }));
  ok(await U.p1.sb.storage.from('files').upload(`${A}/shared/${U.p1.id}/x.png`, png, { contentType: 'image/png' }));
  denied(await U.p1.sb.storage.from('files').upload(`${A}/shared/${U.p2.id}/x.png`, png, { contentType: 'image/png' }));
  assert.ok(!(await U.p2.sb.storage.from('files').download(`${A}/shared/${U.p1.id}/x.png`)).error);
  assert.ok((await U.p3.sb.storage.from('files').download(`${A}/shared/${U.p1.id}/x.png`)).error);
  const h = ok(await U.gmA.sb.from('handouts').insert({ campaign_id: A, kind: 'map', title: 'Reef chart', file_path: path }).select().single());
  assert.equal(ok(await U.p1.sb.from('handouts').select('id')).length, 0);
  ok(await U.gmA.sb.rpc('reveal_handout', { p_handout: h.id, p_audience: 'some', p_users: [U.p1.id] }));
  assert.ok(!(await U.p1.sb.storage.from('files').download(path)).error);
  assert.ok((await U.p2.sb.storage.from('files').download(path)).error);
  ok(await U.gmA.sb.rpc('reveal_handout', { p_handout: h.id, p_audience: 'party' }));
  assert.ok(!(await U.p2.sb.storage.from('files').download(path)).error);
  assert.ok((await U.p3.sb.storage.from('files').download(path)).error);
  // campaign art: only the DM can upload
  ok(await U.gmA.sb.storage.from('art').upload(`campaign/${A}/cover-${run}.png`, png, { contentType: 'image/png' }));
  denied(await U.p1.sb.storage.from('art').upload(`campaign/${A}/cover2.png`, png, { contentType: 'image/png' }));
});

test('realtime delivers chat only to members', async () => {
  const got = { p2: [], p3: [] };
  const subs = [];
  for (const n of ['p2', 'p3']) {
    await U[n].sb.realtime.setAuth((await U[n].sb.auth.getSession()).data.session.access_token);
    const ch = U[n].sb.channel('t-' + n).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, p => got[n].push(p.new));
    await new Promise(res => ch.subscribe(s => { if (s === 'SUBSCRIBED') res(); }));
    subs.push(ch);
  }
  await new Promise(r => setTimeout(r, 1500));
  ok(await U.p1.sb.from('messages').insert({ campaign_id: A, channel_id: chA.general, body: 'live message' }));
  for (let i = 0; i < 20 && !got.p2.length; i++) await new Promise(r => setTimeout(r, 250));
  await new Promise(r => setTimeout(r, 1000));
  assert.ok(got.p2.some(m => m.body === 'live message'), 'member should receive the message');
  assert.equal(got.p3.length, 0, 'non-member must not receive it');
  for (const s of subs) await s.unsubscribe();
});

test('removing a player cuts their access', async () => {
  ok(await U.gmA.sb.rpc('manage_member', { p_campaign: A, p_user: U.p2.id, p_action: 'remove' }));
  assert.equal(ok(await U.p2.sb.from('messages').select('id').eq('campaign_id', A)).length, 0);
  assert.equal(ok(await U.p2.sb.from('codex').select('id').eq('campaign_id', A)).length, 0);
  denied(await U.p2.sb.rpc('roll_dice', { p_campaign: A, p_expression: '1d20' }));
  denied(await U.gmA.sb.rpc('manage_member', { p_campaign: A, p_user: U.gmA.id, p_action: 'remove' }));
  denied(await U.p1.sb.rpc('manage_member', { p_campaign: A, p_user: U.gmB.id, p_action: 'remove' }));
});

test('library: books stay with the owner and people let in by name, only admins install', async () => {
  const { execFileSync } = await import('node:child_process');
  const admin = U.admin = await user('admin');
  execFileSync('psql', [process.env.SB_DB || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-qc', `insert into public.platform_admins (user_id) values ('${admin.id}') on conflict do nothing`]);
  const pdoc = `t-player-${run}`, gdoc = `t-gm-${run}`, adoc = `t-adv-${run}`;
  // players cannot install anything
  denied(await U.p3.sb.rpc('admin_library_doc', { p_doc: { doc: pdoc, title: 'x', audience: 'player' } }));
  ok(await admin.sb.rpc('admin_library_doc', { p_doc: { doc: pdoc, title: 'Test player book', audience: 'player' } }));
  ok(await admin.sb.rpc('admin_library_doc', { p_doc: { doc: gdoc, title: 'Test GM book', audience: 'gm' } }));
  ok(await admin.sb.rpc('admin_library_doc', { p_doc: { doc: adoc, title: 'Test adventure', audience: 'gm', kind: 'adventure' } }));
  ok(await admin.sb.rpc('admin_library_sections', { p_doc: pdoc, p_rows: [{ id: 'a', ord: 0, title: 'Open rule', page: 3, pdf_page: 4, pages: [3], html: '<p>harbor rule</p>', body: 'harbor rule zebrafish' }] }));
  ok(await admin.sb.rpc('admin_library_sections', { p_doc: gdoc, p_rows: [{ id: 'b', ord: 0, title: 'Secret rule', page: 9, pages: [9], html: '<p>hidden</p>', body: 'secret zebrafish' }] }));
  ok(await admin.sb.rpc('admin_library_adventure', { p_doc: adoc, p_rows: [
    { id: 'root', kind: 'adventure', title: 'Adv', sort: 0, content: {} },
    { id: 'c', parent: 'root', kind: 'chapter', title: 'Ch', sort: 0, content: {} },
    { id: 'l', parent: 'c', kind: 'location', title: 'Loc', sort: 0, content: {} },
    { id: 's1', parent: 'l', kind: 'scene', title: 'One', sort: 0, content: { decisions: [{ option: 'Go on', next: 's2' }] } },
    { id: 's2', parent: 'l', kind: 'scene', title: 'Two', sort: 1, content: {} }] }));
  // running a campaign, or playing in one whose owner has no right to the books, opens nothing
  for (const u of [U.gmA, U.gmB, U.p1, U.p3]) {
    assert.equal(ok(await u.sb.from('library_docs').select('doc')).length, 0);
    assert.equal(ok(await u.sb.from('library_sections').select('id').in('doc', [pdoc, gdoc])).length, 0);
    assert.equal(ok(await u.sb.from('library_adventure').select('id')).length, 0);
    assert.equal(ok(await u.sb.rpc('library_adventures')).length, 0);
    assert.equal(ok(await u.sb.rpc('library_search', { p_query: 'zebrafish', p_doc: null })).length, 0);
    assert.equal(ok(await u.sb.rpc('library_pdf', { p_doc: gdoc })), null);
  }
  denied(await U.gmA.sb.rpc('import_adventure', { p_campaign: A, p_doc: adoc }));
  // only an administrator lets people in, and nobody can write the list directly
  denied(await U.gmA.sb.rpc('admin_library_people')); denied(await U.gmA.sb.rpc('admin_library_grant', { p_user: U.gmA.id, p_on: true }));
  denied(await U.gmA.sb.from('library_access').insert({ user_id: U.gmA.id })); denied(await U.gmA.sb.from('library_access').select('*'));
  denied(await U.gmA.sb.rpc('holds_library', { p_user: U.admin.id })); denied(await U.anon.sb.rpc('has_library'));
  ok(await admin.sb.rpc('admin_library_grant', { p_user: U.gmA.id, p_on: true }));
  const ppl = ok(await admin.sb.rpc('admin_library_people')); assert.equal(ppl.find(p => p.user_id === U.gmA.id).holds, true); assert.equal(ppl.find(p => p.user_id === U.gmB.id).holds, false);
  // GM B runs campaign B and plays in A: the player book only. Someone in no such campaign: nothing.
  assert.deepEqual(ok(await U.gmB.sb.from('library_docs').select('doc').in('doc', [pdoc, gdoc, adoc])).map(d => d.doc), [pdoc]);
  denied(await U.gmB.sb.rpc('import_adventure', { p_campaign: B, p_doc: adoc }));
  // a player of a campaign whose owner was let in sees the player book only
  const pDocs = ok(await U.p1.sb.from('library_docs').select('doc')).map(d => d.doc);
  assert.ok(pDocs.includes(pdoc)); assert.ok(!pDocs.includes(gdoc)); assert.ok(!pDocs.includes(adoc));
  assert.equal(ok(await U.p1.sb.from('library_sections').select('id').eq('doc', gdoc)).length, 0);
  assert.equal(ok(await U.p1.sb.from('library_adventure').select('id').eq('doc', adoc)).length, 0);
  const hits = ok(await U.p1.sb.rpc('library_search', { p_query: 'zebrafish', p_doc: null }));
  assert.ok(hits.some(h => h.doc === pdoc)); assert.ok(!hits.some(h => h.doc === gdoc));
  // a DM sees both and can load the adventure into their campaign, but not into someone else's
  assert.equal(ok(await U.gmA.sb.from('library_sections').select('id').eq('doc', gdoc)).length, 1);
  denied(await U.gmA.sb.rpc('import_adventure', { p_campaign: B, p_doc: adoc }));
  denied(await U.p1.sb.rpc('import_adventure', { p_campaign: A, p_doc: adoc }));
  assert.equal(ok(await U.gmA.sb.rpc('import_adventure', { p_campaign: A, p_doc: adoc })), 5);
  const nodes = ok(await U.gmA.sb.from('adventure_nodes').select('id,title,parent_id,content').eq('campaign_id', A));
  const one = nodes.find(n => n.title === 'One'), two = nodes.find(n => n.title === 'Two');
  assert.equal(one.content.decisions[0].next, two.id);
  assert.equal(ok(await U.p1.sb.from('adventure_nodes').select('id').eq('campaign_id', A)).length, 0);
  // storage: GM book files are unreadable to players, writable only by admins
  const blob = new Blob(['x'], { type: 'image/jpeg' });
  denied(await U.gmA.sb.storage.from('library').upload(`${pdoc}/img/x.jpg`, blob));
  ok(await admin.sb.storage.from('library').upload(`${pdoc}/img/x.jpg`, blob, { upsert: true }));
  ok(await admin.sb.storage.from('library').upload(`${gdoc}/img/x.jpg`, blob, { upsert: true }));
  ok(await U.p1.sb.storage.from('library').createSignedUrl(`${pdoc}/img/x.jpg`, 60));
  denied(await U.p1.sb.storage.from('library').createSignedUrl(`${gdoc}/img/x.jpg`, 60));
  ok(await U.gmA.sb.storage.from('library').createSignedUrl(`${gdoc}/img/x.jpg`, 60));
  // a GM without the books can't unlock a picture by naming it in a handout or board of their own
  const sneak = ok(await U.gmB.sb.from('handouts').insert({ campaign_id: B, kind: 'image', title: 'x', file_path: `lib:${gdoc}/img/x.jpg` }).select().single());
  ok(await U.gmB.sb.rpc('reveal_handout', { p_handout: sneak.id, p_audience: 'party', p_users: [], p_announce: false }));
  const sb2 = ok(await U.gmB.sb.from('vtt_boards').insert({ campaign_id: B, name: 'x', map_path: `lib:${gdoc}/img/x.jpg` }).select().single());
  ok(await U.gmB.sb.from('vtt_state').upsert({ campaign_id: B, board_id: sb2.id }));
  denied(await U.gmB.sb.storage.from('library').createSignedUrl(`${gdoc}/img/x.jpg`, 60)); denied(await U.gmB.sb.storage.from('library').download(`${gdoc}/img/x.jpg`));
  ok(await U.gmB.sb.from('vtt_boards').delete().eq('id', sb2.id)); ok(await U.gmB.sb.from('handouts').delete().eq('id', sneak.id));
  // taking the right back closes the books again, for their players too
  ok(await admin.sb.rpc('admin_library_grant', { p_user: U.gmA.id, p_on: false }));
  assert.equal(ok(await U.gmA.sb.from('library_docs').select('doc')).length, 0); assert.equal(ok(await U.p1.sb.from('library_docs').select('doc')).length, 0);
  denied(await U.gmA.sb.storage.from('library').createSignedUrl(`${gdoc}/img/x.jpg`, 60));
  ok(await admin.sb.rpc('admin_library_grant', { p_user: U.gmA.id, p_on: true })); // (the tabletop test below shares book pictures)
  // overview is admin only
  denied(await U.gmA.sb.rpc('admin_overview'));
  for (const d of [pdoc, gdoc, adoc]) execFileSync('psql', [process.env.SB_DB || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-qc', `delete from public.library_docs where doc = '${d}'`]);
});

test('tabletop: players see only the board on the table and move only their own token', async () => {
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const mapPath = `${A}/gm/vtt-${run}.png`;
  ok(await U.gmA.sb.storage.from('files').upload(mapPath, png, { contentType: 'image/png' }));
  denied(await U.p1.sb.from('vtt_boards').insert({ campaign_id: A, name: 'sneaky' }));
  const board = ok(await U.gmA.sb.from('vtt_boards').insert({ campaign_id: A, name: 'Harbor', map_path: mapPath, grid: 20 }).select().single());
  const toks = ok(await U.gmA.sb.from('vtt_tokens').insert([
    { board_id: board.id, campaign_id: A, label: 'P1', kind: 'pc', member_user: U.p1.id, x: 0.1, y: 0.1, hidden: false, size: 1, color: '#336699' },
    { board_id: board.id, campaign_id: A, label: 'Lurker', kind: 'monster', x: 0.5, y: 0.5, hidden: true, size: 1, color: '#993333' },
    { board_id: board.id, campaign_id: A, label: 'Crab', kind: 'monster', x: 0.6, y: 0.6, hidden: false, size: 2, color: '#993333' }], { defaultToNull: false }).select());
  const [mine, lurker, crab] = toks;
  // tokens can't point at another campaign's board
  denied(await U.gmB.sb.from('vtt_tokens').insert({ board_id: board.id, campaign_id: B, label: 'x' }));
  // not on the table yet
  assert.equal(ok(await U.p1.sb.from('vtt_boards').select('id')).length, 0);
  assert.equal(ok(await U.p1.sb.from('vtt_tokens').select('id')).length, 0);
  denied(await U.p1.sb.storage.from('files').download(mapPath));
  denied(await U.p1.sb.from('vtt_state').insert({ campaign_id: A, board_id: board.id }));
  ok(await U.gmA.sb.from('vtt_state').upsert({ campaign_id: A, board_id: board.id }));
  // on the table: members see the board and the visible tokens, other campaigns see nothing
  assert.equal(ok(await U.p1.sb.from('vtt_boards').select('id')).length, 1);
  assert.deepEqual(ok(await U.p1.sb.from('vtt_tokens').select('label').order('label')).map(t => t.label), ['Crab', 'P1']);
  assert.ok(!(await U.p1.sb.storage.from('files').download(mapPath)).error);
  assert.equal(ok(await U.p3.sb.from('vtt_boards').select('id')).length, 0);
  assert.equal(ok(await U.p3.sb.from('vtt_tokens').select('id')).length, 0);
  assert.ok((await U.p3.sb.storage.from('files').download(mapPath)).error);
  // moving: own token only, through the server
  ok(await U.p1.sb.rpc('vtt_move', { p_token: mine.id, p_x: 0.3, p_y: 0.4 }));
  denied(await U.p1.sb.rpc('vtt_move', { p_token: crab.id, p_x: 0.9, p_y: 0.9 }));
  denied(await U.p1.sb.rpc('vtt_move', { p_token: lurker.id, p_x: 0.9, p_y: 0.9 }));
  denied(await U.p2.sb.rpc('vtt_move', { p_token: mine.id, p_x: 0.9, p_y: 0.9 }));
  assert.equal(ok(await U.p1.sb.from('vtt_tokens').update({ hidden: true }).eq('id', crab.id).select()).length, 0);
  assert.equal(ok(await U.p1.sb.from('vtt_boards').update({ reveals: [{ x: 0, y: 0, w: 1, h: 1 }] }).eq('id', board.id).select()).length, 0);
  const me = ok(await U.gmA.sb.from('vtt_tokens').select('x,y').eq('id', mine.id).single());
  assert.ok(Math.abs(me.x - 0.3) < 1e-6 && Math.abs(me.y - 0.4) < 1e-6);
  // spotlight a handout: DM only, and it shares the handout with the party
  const h = ok(await U.gmA.sb.from('handouts').insert({ campaign_id: A, kind: 'text', title: `Notice ${run}`, body: 'Salvage wanted' }).select().single());
  denied(await U.p1.sb.rpc('vtt_spotlight', { p_campaign: A, p_handout: h.id }));
  denied(await U.gmB.sb.rpc('vtt_spotlight', { p_campaign: A, p_handout: h.id }));
  ok(await U.gmA.sb.rpc('vtt_spotlight', { p_campaign: A, p_handout: h.id }));
  assert.equal(ok(await U.p1.sb.from('vtt_state').select('spotlight').eq('campaign_id', A).single()).spotlight, h.id);
  assert.equal(ok(await U.p1.sb.from('handouts').select('id').eq('id', h.id)).length, 1);
  assert.equal(ok(await U.p3.sb.from('vtt_state').select('spotlight').eq('campaign_id', A)).length, 0);
  // book images: readable to players only once shared
  const { execFileSync } = await import('node:child_process');
  const gdoc = `t-vtt-${run}`;
  ok(await U.admin.sb.rpc('admin_library_doc', { p_doc: { doc: gdoc, title: 'GM book', audience: 'gm' } }));
  ok(await U.admin.sb.storage.from('library').upload(`${gdoc}/img/h1.jpg`, new Blob(['x'], { type: 'image/jpeg' }), { upsert: true }));
  ok(await U.admin.sb.storage.from('library').upload(`${gdoc}/img/m1.jpg`, new Blob(['x'], { type: 'image/jpeg' }), { upsert: true }));
  const lh = ok(await U.gmA.sb.from('handouts').insert({ campaign_id: A, kind: 'image', title: 'Portrait', file_path: `lib:${gdoc}/img/h1.jpg` }).select().single());
  denied(await U.p1.sb.storage.from('library').createSignedUrl(`${gdoc}/img/h1.jpg`, 60));
  ok(await U.gmA.sb.rpc('reveal_handout', { p_handout: lh.id, p_audience: 'party' }));
  ok(await U.p1.sb.storage.from('library').createSignedUrl(`${gdoc}/img/h1.jpg`, 60));
  denied(await U.p3.sb.storage.from('library').createSignedUrl(`${gdoc}/img/h1.jpg`, 60));
  denied(await U.p1.sb.storage.from('library').createSignedUrl(`${gdoc}/img/m1.jpg`, 60));
  ok(await U.gmA.sb.from('vtt_boards').update({ map_path: `lib:${gdoc}/img/m1.jpg` }).eq('id', board.id));
  ok(await U.p1.sb.storage.from('library').createSignedUrl(`${gdoc}/img/m1.jpg`, 60));
  // taking the board off the table hides it again
  ok(await U.gmA.sb.from('vtt_state').update({ board_id: null }).eq('campaign_id', A));
  assert.equal(ok(await U.p1.sb.from('vtt_boards').select('id')).length, 0);
  denied(await U.p1.sb.storage.from('library').createSignedUrl(`${gdoc}/img/m1.jpg`, 60));
  execFileSync('psql', [process.env.SB_DB || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-qc', `delete from public.library_docs where doc = '${gdoc}'`]);
});

test('homebrew: GM only until given, copied to the sheet without GM notes, and edits follow', async () => {
  const cid = `hb-${run}`, sheet = async () => ok(await U.p1.sb.from('characters').select('data').eq('id', cid).single()).data;
  ok(await U.p1.sb.from('characters').insert({ owner: U.p1.id, id: cid, name: 'Hollis', data: { id: cid, name: 'Hollis', level: 3, people: 'Human' } }));
  ok(await U.p1.sb.rpc('select_character', { p_campaign: A, p_char: cid }));
  const add = row => U.gmA.sb.from('homebrew').insert({ campaign_id: A, ...row }).select().single();
  const it = ok(await add({ kind: 'item', name: 'Tide Ring', data: { ac: 1, text: 'Cold to the touch.', secret: 'Cursed.' } }));
  const foe = ok(await U.gmA.sb.from('monsters').insert({ campaign_id: A, name: 'The spy', data: { public_name: 'Old friend', ac: 12, hp: 9, text: 'Bite', secret: 'Works for the enemy' } }).select().single());
  denied(await add({ kind: 'pet', name: 'x' })); denied(await add({ kind: 'item', name: ' ' }));
  denied(await U.p1.sb.from('homebrew').insert({ campaign_id: A, kind: 'item', name: 'Mine' }));
  denied(await U.gmB.sb.from('homebrew').insert({ campaign_id: A, kind: 'item', name: 'Mine' }));
  for (const n of ['p1', 'p3', 'gmB']) assert.equal(ok(await U[n].sb.from('homebrew').select('id').eq('campaign_id', A)).length, 0);
  // only this campaign's DM hands it out, and only to this campaign's characters
  for (const n of ['p1', 'gmB']) denied(await U[n].sb.rpc('homebrew_give', { p_id: it.id, p_users: [U.p1.id] }));
  denied(await U.anon.sb.rpc('homebrew_give', { p_id: it.id, p_users: [U.p1.id] }));
  denied(await U.p1.sb.rpc('homebrew_copy', { p_id: it.id, p_campaign: A, p_kind: 'item', p_name: 'x', p_data: {} }));
  assert.equal(ok(await U.gmA.sb.rpc('homebrew_give', { p_id: it.id, p_users: [U.p1.id, U.p3.id] })), 1);
  assert.equal(ok(await U.gmA.sb.rpc('homebrew_give', { p_id: foe.id, p_users: [U.p1.id] })), 1);
  ok(await U.gmA.sb.rpc('homebrew_give', { p_id: it.id, p_users: [U.p1.id] })); // again: still one copy
  let d = await sheet();
  assert.deepEqual(d.homebrew.map(b => [b.kind, b.name, b.ac]), [['item', 'Tide Ring', 1], ['companion', 'Old friend', 12]]);
  assert.doesNotMatch(JSON.stringify(d), /Cursed|enemy|The spy/); assert.equal(d.name, 'Hollis');
  // the player's own part stays when the DM edits
  ok(await U.p1.sb.from('characters').update({ data: { ...d, hbState: { [it.id]: { off: true } } } }).eq('id', cid));
  ok(await U.gmA.sb.from('homebrew').update({ name: 'Storm Ring', data: { ac: 2, secret: 'Still cursed' } }).eq('id', it.id));
  ok(await U.gmA.sb.from('monsters').update({ data: { ...foe.data, hp: 20 } }).eq('id', foe.id));
  d = await sheet(); assert.deepEqual(d.homebrew.map(b => [b.name, b.ac, b.hp]), [['Storm Ring', 2, undefined], ['Old friend', 12, 20]]);
  assert.equal(d.hbState[it.id].off, true); assert.doesNotMatch(JSON.stringify(d), /ursed/);
  // the activity line that names it is for DMs only
  assert.equal(ok(await U.p1.sb.from('campaign_activity').select('id').eq('campaign_id', A).eq('kind', 'homebrew')).length, 0);
  assert.ok(ok(await U.gmA.sb.from('campaign_activity').select('id').eq('campaign_id', A).eq('kind', 'homebrew')).length);
  // taken back; and a damaged sheet does not stop the DM
  ok(await U.gmA.sb.rpc('homebrew_give', { p_id: it.id, p_users: [] }));
  assert.deepEqual((await sheet()).homebrew.map(b => b.name), ['Old friend']);
  ok(await U.p1.sb.from('characters').update({ data: { ...await sheet(), homebrew: 'oops' } }).eq('id', cid));
  ok(await U.gmA.sb.rpc('homebrew_give', { p_id: it.id, p_users: [U.p1.id] })); assert.equal((await sheet()).homebrew.length, 1);
});

test('bug reports: own ones only, and the answer is not the reporter\'s to write', async () => {
  const send = (u, r) => U[u].sb.from('bug_reports').insert(r).select().single();
  const r = ok(await send('p1', { body: 'The dice stopped', campaign_id: A }));
  assert.equal(r.reporter, U.p1.id); assert.equal(r.status, 'new');
  denied(await send('p1', { body: 'x' })); denied(await send('p3', { body: 'Not my campaign', campaign_id: A }));
  denied(await send('p1', { body: 'As someone else', reporter: U.p2.id })); denied(await send('p1', { body: 'Already done', status: 'fixed' }));
  denied(await U.anon.sb.from('bug_reports').insert({ body: 'Nobody here' })); denied(await U.anon.sb.from('bug_reports').select('id'));
  for (const n of ['p2', 'gmA']) assert.equal(ok(await U[n].sb.from('bug_reports').select('id')).length, 0);
  assert.equal(ok(await U.p1.sb.from('bug_reports').update({ status: 'fixed' }).eq('id', r.id).select()).length, 0);
  denied(await U.p1.sb.from('bug_reports').update({ body: 'Changed' }).eq('id', r.id));
  assert.equal(ok(await U.p2.sb.from('bug_reports').delete().eq('id', r.id).select()).length, 0);
  assert.equal(ok(await U.p1.sb.from('bug_reports').delete().eq('id', r.id).select()).length, 1);
  for (let i = 0; i < 20; i++) ok(await send('p2', { body: 'Report ' + i }));
  denied(await send('p2', { body: 'One too many' }));
});

test('ships at sea: players see the sea on the table, never the DM\'s numbers, and direct only their own sailor', async () => {
  const board = ok(await U.gmA.sb.from('vtt_boards').insert({ campaign_id: A, name: 'At sea', grid: 200 }).select().single()), id = board.id;
  const tok = async o => ok(await U.gmA.sb.from('vtt_tokens').insert({ board_id: id, campaign_id: A, x: 0.5, y: 0.5, size: 1, color: '#223344', hidden: false, ...o }).select().single()).id;
  const mine = await tok({ label: 'Mine', kind: 'pc', member_user: U.p1.id }), other = await tok({ label: 'Other', kind: 'npc' });
  ok(await U.gmA.sb.from('sea_boards').insert({ board_id: id, campaign_id: A, state: { ships: {} } })); ok(await U.gmA.sb.from('sea_secrets').insert({ board_id: id, campaign_id: A, state: { hull: 70 } }));
  denied(await U.gmB.sb.from('sea_boards').insert({ board_id: id, campaign_id: B }));
  const order = (who, key, o = {}) => U[who].sb.rpc('sea_order', { p_board: id, p_key: key, ...o }), act = { do: 'brace' };
  // not on the table yet
  assert.equal(ok(await U.p1.sb.from('sea_boards').select('*')).length, 0); denied(await order('p1', mine, { p_order: act }));
  ok(await U.gmA.sb.from('vtt_state').upsert({ campaign_id: A, board_id: id }));
  assert.equal(ok(await U.p1.sb.from('sea_boards').select('*')).length, 1); assert.equal(ok(await U.p1.sb.from('sea_secrets').select('*')).length, 0); assert.equal(ok(await U.p3.sb.from('sea_boards').select('*')).length, 0);
  // the state is the DM's to write
  assert.equal(ok(await U.p1.sb.from('sea_boards').update({ rev: 9 }).eq('board_id', id).select()).length, 0); denied(await U.p1.sb.rpc('sea_save', { p_board: id, p_rev: 0, p_state: {} })); denied(await U.gmB.sb.rpc('sea_save', { p_board: id, p_rev: 0, p_state: {} }));
  // a player chooses for their own sailor (or the ship, when aboard), and only with real rolls of their own
  denied(await order('p1', other, { p_order: act })); denied(await order('p2', mine, { p_order: act })); denied(await order('p3', mine, { p_order: act })); denied(await order('p2', 'ship', { p_order: act })); ok(await order('p1', 'ship', { p_order: act }));
  const early = ok(await U.p1.sb.rpc('roll_dice', { p_campaign: A, p_expression: '1d20', p_label: '', p_visibility: 'public', p_whisper_to: [], p_as_name: '', p_mode: 'normal' })); await new Promise(r => setTimeout(r, 1200));
  const o = ok(await order('p1', mine, { p_order: { do: 'fire', rolls: [{ total: 99 }], by: U.p2.id } })); assert.deepEqual(o.rolls, []); assert.equal(o.by, U.p1.id);
  denied(await order('p1', mine, { p_roll: early.id })); denied(await order('p1', mine, { p_typed: 20 }));
  const roll = ok(await U.p1.sb.rpc('roll_dice', { p_campaign: A, p_expression: '1d20+3', p_label: '', p_visibility: 'public', p_whisper_to: [], p_as_name: '', p_mode: 'normal' }));
  const done = ok(await order('p1', mine, { p_roll: roll.id })); assert.equal(done.rolls[0].total, roll.total); assert.equal(done.rolls[0].nat, roll.total - 3);
  denied(await order('p1', mine, { p_roll: roll.id })); denied(await order('p1', mine, { p_order: act })); denied(await order('p1', mine)); // no second try once the dice are down
  // two windows of the DM's can't both play the same turn
  assert.equal(ok(await U.gmA.sb.rpc('sea_save', { p_board: id, p_rev: 0, p_state: { ships: {} }, p_done: { [mine]: done.id } })), 1); assert.equal(ok(await U.gmA.sb.rpc('sea_save', { p_board: id, p_rev: 0, p_state: { ships: {} } })), -1);
  const now = ok(await U.gmA.sb.from('sea_boards').select('orders').eq('board_id', id).single()); assert.deepEqual(Object.keys(now.orders), ['ship']);
  ok(await U.gmA.sb.from('vtt_state').update({ board_id: null }).eq('campaign_id', A));
});
