const FIXTURE_WORKSPACE = '90000000-0000-4000-8000-000000000001';
const FIXTURE_CHANNEL = /^(?:fixture-[a-z0-9-]{1,64}|90000000-0000-4000-8000-0000000000[0-9a-f]{2})$/i;
const NOTIFICATION_COLUMNS = 'id, user_id, type, message, entity_type, entity_id, is_read, created_at, metadata';
const DM_FILTER = /^\(and\(author_id\.eq\.(-?\d+),recipient_id\.eq\.(-?\d+)\),and\(author_id\.eq\.(-?\d+),recipient_id\.eq\.(-?\d+)\)\)$/;
const CURSOR_FILTER = /^\(publish_at\.lt\.([^,()]+),and\(publish_at\.eq\.([^,()]+),id\.lt\.([a-z0-9_-]{1,100})\)\)$/i;

// The fixture schema has no private channel membership table. Keep private
// channels limited to their creator and the active Admin from the database.
const CHAT_SCOPE = `
  with me as (
    select u.id, lower(trim(coalesce(u.role, ''))) as role
      from users u
     where u.id = ?1 and u.is_active = 1
       and (lower(trim(u.role)) = 'admin'
         or exists (select 1 from workspaces w where w.id = ?2 and w.owner_id = u.id)
         or exists (select 1 from workspace_members w where w.workspace_id = ?2 and w.user_id = u.id)
         or exists (select 1 from departments d where d.id = u.department_id and d.workspace_id = ?2))
  ),
  visible_channels as (
    select c.*
      from chat_channels c, me
     where (c.id glob 'fixture-*' or c.id glob '90000000-0000-4000-8000-0000000000[0-9a-f][0-9a-f]')
       and (c.is_private = 0 or c.creator = me.id or me.role = 'admin')
  )
`;

function isFixtureUser(id) {
  return Number.isSafeInteger(id) && id >= -9099 && id <= -9001;
}

function ownsUserFilter(params, actor) {
  const users = params.getAll('user_id');
  return users.every(value => value === `eq.${actor.id}`);
}

function readPage(params, maxSize) {
  const limit = Number(params.get('limit') ?? maxSize);
  const offset = Number(params.get('offset') ?? 0);
  if (!Number.isSafeInteger(limit) || limit < 0 || !Number.isSafeInteger(offset) || offset < 0) return null;
  return { limit: Math.min(limit, maxSize), offset };
}

function notificationRow(row) {
  return { ...row, is_read: Boolean(row.is_read), metadata: JSON.parse(row.metadata) };
}

function entityFilter(value) {
  if (value === null) return [];
  if (/^eq\.[a-z_]+$/.test(value)) return [value.slice(3)];
  if (/^in\.\([a-z_]+(?:,[a-z_]+)*\)$/.test(value)) return value.slice(4, -1).split(',');
  return null;
}

async function readNotifications(db, actor, params) {
  if (!ownsUserFilter(params, actor)) return [];

  const page = readPage(params, 500);
  const read = params.get('is_read');
  const entities = entityFilter(params.get('entity_type'));
  if (!page || !entities || ![null, 'eq.true', 'eq.false'].includes(read)) return null;

  const isRead = read === null ? null : Number(read === 'eq.true');
  const { results } = await db.prepare(`
    select ${NOTIFICATION_COLUMNS}
      from notifications
     where user_id = ?1
       and (?2 is null or is_read = ?2)
       and (?3 is null or entity_type in (select value from json_each(?3)))
     order by created_at desc, id
     limit ?4 offset ?5
  `).bind(actor.id, isRead, entities.length ? JSON.stringify(entities) : null, page.limit, page.offset).all();
  return results.map(notificationRow);
}

async function readPreferences(db, actor, params) {
  if (!ownsUserFilter(params, actor)) return [];
  const row = await db.prepare('select ui_state, language from user_preferences where user_id = ?').bind(actor.id).first();
  return row ? [{ ...row, ui_state: JSON.parse(row.ui_state) }] : [];
}

async function readChannels(db, actor, params) {
  const page = readPage(params, 500);
  if (!page) return null;

  const { results } = await db.prepare(`
    ${CHAT_SCOPE}
    select id, name, description, creator, is_private, is_locked, null as icon
      from visible_channels
     order by created_at, id
     limit ?3 offset ?4
  `).bind(actor.id, FIXTURE_WORKSPACE, page.limit, page.offset).all();
  return results.map(row => ({ ...row, is_private: Boolean(row.is_private), is_locked: Boolean(row.is_locked) }));
}

function parseChatThread(params, actor) {
  let channel = params.get('channel_id');
  if (channel !== null) {
    if (!channel.startsWith('eq.') || !FIXTURE_CHANNEL.test(channel.slice(3))) return null;
    channel = channel.slice(3);
  }

  let peer = null;
  let cursorTime = null;
  let cursorId = null;
  for (const filter of params.getAll('or')) {
    const pair = filter.match(DM_FILTER);
    if (pair && peer === null && channel === null) {
      const [, author, recipient, reverseAuthor, reverseRecipient] = pair.map(Number);
      if (author !== actor.id || reverseRecipient !== actor.id || recipient !== reverseAuthor || !isFixtureUser(recipient)) {
        return null;
      }
      peer = recipient;
      continue;
    }

    const cursor = filter.match(CURSOR_FILTER);
    if (!cursor || cursorTime !== null || cursor[1] !== cursor[2] || !Number.isFinite(Date.parse(cursor[1]))) return null;
    cursorTime = cursor[1];
    cursorId = cursor[3];
  }

  if (channel === null && peer === null) return null;
  return { channel, peer, cursorTime, cursorId };
}

function chatMessageRow(row) {
  return { ...row, publish_at: new Date(row.publish_at).toISOString(), item: JSON.parse(row.item) };
}

async function readThread(db, actor, params) {
  const thread = parseChatThread(params, actor);
  const page = readPage(params, 80);
  if (!thread || !page) return null;

  const { results } = await db.prepare(`
    ${CHAT_SCOPE}
    select m.id, m.publish_at, m.item
      from chat_messages m, me
     where m.author_id between -9099 and -9001
       and ((m.channel_id = ?3 and exists (select 1 from visible_channels c where c.id = m.channel_id))
         or (m.channel_id is null and ((m.author_id = me.id and m.recipient_id = ?4)
           or (m.author_id = ?4 and m.recipient_id = me.id))))
       and (m.author_id = me.id or julianday(m.publish_at) <= julianday('now'))
       and (?5 is null or julianday(m.publish_at) < julianday(?5)
         or (julianday(m.publish_at) = julianday(?5) and m.id < ?6))
     order by julianday(m.publish_at) desc, m.id desc
     limit ?7 offset ?8
  `).bind(
    actor.id, FIXTURE_WORKSPACE, thread.channel, thread.peer, thread.cursorTime, thread.cursorId, page.limit, page.offset,
  ).all();
  return results.map(chatMessageRow);
}

export async function readStagingPersonal(db, actor, resource, searchParams) {
  if (!isFixtureUser(actor?.id)) return null;
  switch (resource) {
    case 'notifications': return readNotifications(db, actor, searchParams);
    case 'user_preferences': return readPreferences(db, actor, searchParams);
    case 'chat_channels': return readChannels(db, actor, searchParams);
    case 'chat_messages': return readThread(db, actor, searchParams);
    default: return null;
  }
}

async function notificationSummary(db, actor) {
  const [history, counts] = await Promise.all([
    readNotifications(db, actor, new URLSearchParams({ limit: '50' })),
    db.prepare(`
      select count(*) as unread,
             count(*) filter (where entity_type in ('task', 'project_subtask', 'campaign_subtask')) as tasksCount,
             count(*) filter (where entity_type in ('task', 'project_subtask', 'campaign_subtask',
                'workflow', 'workflow_track', 'workflow2') or type like 'phase_%') as workflowCount,
             count(*) filter (where entity_type in ('project', 'campaign',
                'project_subtask', 'campaign_subtask')) as projectCount,
             count(*) filter (where entity_type in ('profile', 'task', 'project', 'campaign',
                'project_subtask', 'campaign_subtask', 'weekly_report')) as profileCount,
             count(*) filter (where entity_type = 'department') as departmentCount,
             (select count(*) from borrow_requests b
               join users u on u.id = ?1 and u.is_active = 1
               left join departments d on d.id = u.department_id
              where b.workspace_id = ?2 and b.requester_id between -9099 and -9001 and b.approval_status = 'pending'
                and (b.requester_id = u.id or lower(trim(u.role)) = 'admin'
                  or (lower(trim(d.name)) = 'design' and
                    (lower(trim(u.role)) = 'leader' or lower(trim(u.employment_level)) = 'leader')
                    and lower(trim(coalesce(u.employment_level, ''))) <> 'manager'))) as borrowCount
        from notifications
       where user_id = ?1 and is_read = 0
    `).bind(actor.id, FIXTURE_WORKSPACE).first(),
  ]);
  const { unread, ...sidebarCounts } = counts;
  return { history, items: history.slice(0, 12), unread, counts: sidebarCounts, writerVersion: 0, features: {} };
}

async function chatDmLatest(db, actor) {
  const { results } = await db.prepare(`
    ${CHAT_SCOPE},
    ranked as (
      select case when m.author_id = me.id then m.recipient_id else m.author_id end as peer_id, m.item,
             row_number() over (
               partition by case when m.author_id = me.id then m.recipient_id else m.author_id end
               order by julianday(m.publish_at) desc, m.id desc
             ) as rank
        from chat_messages m, me
       where m.channel_id is null and m.author_id between -9099 and -9001 and m.recipient_id between -9099 and -9001
         and (m.author_id = me.id or (m.recipient_id = me.id and julianday(m.publish_at) <= julianday('now')))
    )
    select peer_id, item from ranked where rank = 1 order by peer_id
  `).bind(actor.id, FIXTURE_WORKSPACE).all();
  return results.map(row => ({ ...row, item: JSON.parse(row.item) }));
}

async function chatUnreadFeed(db, actor) {
  const { results } = await db.prepare(`
    ${CHAT_SCOPE}
    select m.channel_id, m.author_id, m.publish_at
      from chat_messages m, me
     where m.author_id between -9099 and -9001 and m.author_id <> me.id
       and julianday(m.publish_at) <= julianday('now')
       and (m.recipient_id = me.id or exists (select 1 from visible_channels c where c.id = m.channel_id))
     order by julianday(m.publish_at) desc, m.id desc
     limit 500
  `).bind(actor.id, FIXTURE_WORKSPACE).all();
  return results.map(row => ({ ...row, publish_at: new Date(row.publish_at).toISOString() }));
}

export async function readStagingPersonalRpc(db, actor, name, args) {
  if (!isFixtureUser(actor?.id) || (args != null && Object.keys(args).length > 0)) return undefined;
  switch (name) {
    case 'dashboard_notification_summary': return notificationSummary(db, actor);
    case 'chat_dm_latest': return chatDmLatest(db, actor);
    case 'chat_unread_feed': return chatUnreadFeed(db, actor);
    default: return undefined;
  }
}
