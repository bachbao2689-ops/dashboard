import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { readProductionPersonal } from '../cloudflare/production-personal-reads.mjs';

const schema = readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8');
const origin = 'https://dashboard.invalid';
const workspace = '9000eae0-528c-47a2-b6f3-eba019d4edca';
const oldTime = '2026-01-01T00:00:00.533001Z';
const newerTime = '2026-01-01T00:00:00.533002Z';
const futureTime = '2160-01-01T00:00:00.000000Z';
const subject = id => `synthetic-subject-${id}`;
const actor = id => ({ id, auth_id: subject(id) });
const messageId = num => `10000000-0000-4000-8000-${String(num).padStart(12, '0')}`;
const dm = (a, b) => `(and(author_id.eq.${a},recipient_id.eq.${b}),and(author_id.eq.${b},recipient_id.eq.${a}))`;

// Node SQLite executes the production SQL through a minimal D1 prepared-statement adapter.
function fixture(t, { addMembers = false, withoutPrivacy = false } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(schema);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql.replace(/\?(\d+)/g, ':p$1'));
    const wrap = (...bindings) => {
      const args = bindings.length ? [Object.fromEntries(bindings.map((value, i) => [`:p${i + 1}`, value]))] : [];
      return { all: async () => ({ results: statement.all(...args) }), first: async () => statement.get(...args) };
    };
    return { ...wrap(), bind: wrap };
  } };

  const seedUser = sqlite.prepare('INSERT INTO users (id, auth_id, email, name, role, is_active) VALUES (?, ?, ?, ?, ?, ?)');
  for (const [id, role, active] of [[101, 'member', 1], [202, 'member', 1], [303, 'member', 1], [404, 'admin', 1], [505, 'admin', 0], [606, 'member', 1]]) {
    seedUser.run(id, subject(id), `${id}@synthetic.invalid`, `Synthetic ${id}`, role, active);
  }
  sqlite.prepare('INSERT INTO workspaces (id, name, slug, owner_id) VALUES (?, ?, ?, ?)').run(workspace, 'Synthetic workspace', 'synthetic', 101);
  sqlite.prepare('INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)').run(workspace, 202, 'member');
  sqlite.prepare('INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)').run(workspace, 303, 'member');
  const seedChannel = sqlite.prepare('INSERT INTO chat_channels (id, name, creator, is_private, is_locked, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  seedChannel.run('public', 'Public synthetic', 101, 0, 1, oldTime);
  seedChannel.run('private', 'Private synthetic', 101, 1, 0, newerTime);
  const seedMessage = sqlite.prepare('INSERT INTO chat_messages (id, channel_id, recipient_id, author_id, publish_at, item) VALUES (?, ?, ?, ?, ?, ?)');
  const message = (id, channel, recipient, author, time, body) => seedMessage.run(messageId(id), channel, recipient, author, time, JSON.stringify({ body }));
  message(1, null, 202, 101, oldTime, 'First message');
  message(2, null, 101, 202, newerTime, 'Second message https://synthetic.invalid');
  message(3, null, 202, 101, futureTime, 'Scheduled by first actor');
  message(4, 'public', null, 101, oldTime, 'Public channel message');
  message(5, 'private', null, 101, oldTime, 'Private channel message');
  message(6, null, 303, 202, oldTime, 'Third-party direct message');
  const seedNotification = sqlite.prepare('INSERT INTO notifications (id, user_id, type, entity_type, message, is_read, created_at, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  seedNotification.run('one', 101, 'task_assigned', 'task', 'First actor notification', 0, oldTime, '{}');
  seedNotification.run('two', 202, 'chat_message', 'chat_message', 'Second actor chat notification', 0, newerTime, '{}');
  sqlite.exec(`INSERT INTO user_preferences (user_id,language,ui_state,email_due_task) VALUES
    (101,'vi','{"synthetic":1}',0),(202,'en','{"synthetic":2}',1);`);

  if (addMembers) {
    sqlite.exec(`ALTER TABLE chat_channels ADD COLUMN icon TEXT;
      UPDATE chat_channels SET icon = 'MessageSquare' WHERE id = 'private';
      CREATE TABLE chat_channel_members (channel_id TEXT NOT NULL, user_id INTEGER NOT NULL,
        role TEXT NOT NULL, added_by INTEGER, added_at TEXT NOT NULL, PRIMARY KEY(channel_id,user_id));`);
    sqlite.prepare('INSERT INTO chat_channel_members VALUES (?, ?, ?, ?, ?)').run('private', 202, 'member', 101, oldTime);
  }
  if (withoutPrivacy) sqlite.exec('ALTER TABLE chat_channels DROP COLUMN is_private');

  const invoke = (path, identity, options = {}) => {
    const { params, method = 'GET', body, requestOrigin = origin } = options;
    const url = new URL('/api/data/' + path, origin);
    if (params) url.search = params;
    const request = new Request(url, { method, ...(method === 'POST' ? {
      body: JSON.stringify(body ?? {}), headers: { Origin: requestOrigin, 'Content-Type': 'application/json' },
    } : {}) });
    return readProductionPersonal(request, { PRODUCTION_DB: db }, identity);
  };
  return { sqlite, invoke };
}

test('production Chat history, latest and unread only read DMs of the active participant', async t => {
  const { invoke } = fixture(t);
  const thread = (a, b) => invoke('chat_messages', actor(a), { params: new URLSearchParams({ or: dm(a, b) }) });
  assert.deepEqual((await thread(101, 202)).data.map(row => row.id), [messageId(3), messageId(2), messageId(1)]);
  assert.deepEqual((await thread(202, 101)).data.map(row => row.id), [messageId(2), messageId(1)]);
  assert.equal((await invoke('chat_messages', actor(404), { params: new URLSearchParams({ or: dm(101, 202) }) })).status, 400);
  assert.deepEqual((await invoke('rpc/chat_dm_latest', actor(101), { method: 'POST' })).data.map(row => [row.peer_id, row.item.body]),
    [[202, 'Scheduled by first actor']]);
  assert.deepEqual((await invoke('rpc/chat_dm_latest', actor(404), { method: 'POST' })).data, []);
  assert.deepEqual((await invoke('rpc/chat_dm_latest', actor(505), { method: 'POST' })).data, []);
  assert.deepEqual((await invoke('rpc/chat_unread_feed', actor(202), { method: 'POST' })).data.map(row => [row.channel_id, row.author_id]),
    [['public', 101], [null, 101]]);
  assert.deepEqual((await invoke('rpc/chat_unread_feed', { id: 202, auth_id: subject(101) }, { method: 'POST' })).data, []);
  assert.equal((await invoke('rpc/chat_unread_feed', actor(202), { method: 'POST', requestOrigin: 'https://other.invalid' })).status, 403);
  assert.equal((await invoke('chat_messages', null)).status, 401);
  assert.deepEqual((await thread(606, 101)).data, []);
});

test('missing private membership or privacy schema never makes a channel public', async t => {
  const { invoke } = fixture(t);
  for (const id of [101, 202, 404]) {
    assert.deepEqual((await invoke('chat_channels', actor(id))).data.map(channel => channel.id), ['public']);
    assert.deepEqual((await invoke('chat_messages', actor(id), { params: new URLSearchParams({ channel_id: 'eq.private' }) })).data, []);
  }
  assert.deepEqual((await invoke('chat_channel_members', actor(101), { params: new URLSearchParams({ channel_id: 'eq.private' }) })).data, []);
  const publicHost = (await invoke('chat_channel_members', actor(202), { params: new URLSearchParams({ channel_id: 'eq.public' }) })).data;
  assert.deepEqual(publicHost.map(member => [member.user_id, member.role]), [[101, 'host']]);
  const unknown = fixture(t, { withoutPrivacy: true }).invoke;
  assert.equal((await unknown('chat_channels', actor(202))).status, 503);
  assert.deepEqual((await unknown('rpc/chat_unread_feed', actor(202), { method: 'POST' })).data.map(row => row.channel_id), [null]);
});

test('private channel membership and revocation affect discovery, messages and unread', async t => {
  const { sqlite, invoke } = fixture(t, { addMembers: true });
  const params = new URLSearchParams({ channel_id: 'eq.private' });
  assert.deepEqual((await invoke('chat_channels', actor(202))).data.map(row => [row.id, row.icon]), [['public', null], ['private', 'MessageSquare']]);
  assert.deepEqual((await invoke('chat_messages', actor(202), { params })).data.map(row => row.id), [messageId(5)]);
  assert.deepEqual((await invoke('chat_channel_members', actor(303), { params })).data, []);
  assert.equal((await invoke('chat_channel_members', actor(202), { params })).data[0].user_id, 202);
  assert.ok((await invoke('rpc/chat_unread_feed', actor(202), { method: 'POST' })).data.some(row => row.channel_id === 'private'));
  sqlite.exec('DELETE FROM chat_channel_members WHERE user_id = 202;');
  assert.deepEqual((await invoke('chat_messages', actor(202), { params })).data, []);
  assert.ok((await invoke('rpc/chat_unread_feed', actor(202), { method: 'POST' })).data.every(row => row.channel_id !== 'private'));
});

test('same-millisecond chat keyset and media history keep the participant scope', async t => {
  const { invoke } = fixture(t);
  const older = `(publish_at.lt.${newerTime},and(publish_at.eq.${newerTime},id.lt.${messageId(2)}))`;
  const params = new URLSearchParams([['or', dm(202, 101)], ['or', older]]);
  assert.deepEqual((await invoke('chat_messages', actor(202), { params })).data.map(row => row.id), [messageId(1)]);
  assert.deepEqual((await invoke('rpc/chat_thread_media_log', actor(202), { method: 'POST', body: { p_peer_id: 101 } })).data.map(row => row.id), [messageId(2)]);
  assert.deepEqual((await invoke('rpc/chat_thread_media_log', actor(404), { method: 'POST', body: { p_peer_id: 101 } })).data, []);
});

test('notification summary and preferences are scoped to the authenticated actor', async t => {
  const { invoke } = fixture(t);
  const filters = new URLSearchParams({ user_id: 'in.(101,202)', is_read: 'eq.false' });
  const notifications = (await invoke('notifications', actor(101), { params: filters })).data;
  assert.deepEqual(notifications.map(row => row.id), ['one']);
  assert.equal(notifications[0].is_read, false);
  assert.deepEqual((await invoke('notifications', actor(404), { params: filters })).data, []);
  const summary = (await invoke('rpc/dashboard_notification_summary', actor(101), { method: 'POST' })).data;
  assert.equal(summary.unread, 1);
  assert.equal(summary.counts.tasksCount, 1);
  assert.deepEqual(summary.items.map(row => row.id), ['one']);
  const prefs = (await invoke('user_preferences', actor(101))).data;
  assert.equal(prefs[0].email_due_task, false);
  assert.deepEqual(prefs[0].ui_state, { synthetic: 1 });
  assert.deepEqual((await invoke('user_preferences', actor(101), { params: new URLSearchParams({ user_id: 'eq.202' }) })).data, []);
  assert.deepEqual((await invoke('user_preferences', { id: 101, auth_id: subject(202) })).data, []);
  assert.equal(await invoke('notifications', actor(101), { method: 'PATCH' }), null);
});
