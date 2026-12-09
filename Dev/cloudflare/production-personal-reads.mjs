const chatWorkspace = '9000eae0-528c-47a2-b6f3-eba019d4edca';
const dataPrefix = '/api/data/';
const notificationColumns = 'n.id, n.user_id, n.type, n.message, n.entity_type, n.entity_id, n.is_read, n.read_at, n.created_at, n.metadata';
const preferenceFlags = ['email_new_task', 'email_due_task', 'notif_new_borrow', 'notif_borrow_result'];
const dmFilter = /^\(and\(author_id\.eq\.(-?\d+),recipient_id\.eq\.(-?\d+)\),and\(author_id\.eq\.(-?\d+),recipient_id\.eq\.(-?\d+)\)\)$/;
const cursorFilter = /^\(publish_at\.lt\.([^,()]+),and\(publish_at\.eq\.([^,()]+),id\.lt\.([\da-f-]{36})\)\)$/i;

const activeActor = `me AS (
  SELECT id, department_id, lower(trim(coalesce(role, ''))) AS role, lower(trim(coalesce(employment_level, ''))) AS level
    FROM users WHERE id = ?1 AND auth_id = ?2 AND is_active = 1
)`;

// The workspace choice matches dashboard_private.chat_member. A shared channel is
// visible to an active workspace member, while a DM always requires a participant.
const chatActor = `${activeActor}, chat_actor AS (
  SELECT me.* FROM me
   WHERE me.role = 'admin'
      OR EXISTS (SELECT 1 FROM departments d WHERE d.id = me.department_id AND d.workspace_id = ?3)
      OR EXISTS (SELECT 1 FROM workspace_members m WHERE m.user_id = me.id AND m.workspace_id = ?3)
      OR EXISTS (SELECT 1 FROM workspaces w WHERE w.owner_id = me.id AND w.id = ?3)
)`;

const authParams = actor => [actor.id, actor.auth_id];
const chatParams = actor => [...authParams(actor), chatWorkspace];
const invalid = { error: 'Bộ lọc này chưa được hỗ trợ trên D1.', status: 400 };
const schemaUnavailable = { error: 'Dữ liệu quyền truy cập kênh chưa sẵn sàng.', status: 503 };

function visibleChannels(schema) {
  const privateAccess = schema.members ? `OR (c.is_private = 1 AND (c.creator = a.id OR a.role = 'admin'
    OR EXISTS (SELECT 1 FROM chat_channel_members m WHERE m.channel_id = c.id AND m.user_id = a.id)))` : '';
  // Both flags must exist. Missing memberships disable private channel reads entirely.
  const predicate = schema.privacy ? `c.is_private = 0 ${privateAccess}` : '0';
  return `${chatActor}, visible_channels AS (
    SELECT c.id FROM chat_channels c CROSS JOIN chat_actor a WHERE ${predicate}
  )`;
}

async function channelSchema(db) {
  const [channels, memberships] = await Promise.all([
    db.prepare('PRAGMA table_info("chat_channels")').all(),
    db.prepare('PRAGMA table_info("chat_channel_members")').all(),
  ]);
  const columns = new Set(channels.results.map(row => row.name));
  const memberColumns = new Set(memberships.results.map(row => row.name));
  return {
    privacy: columns.has('is_private') && columns.has('is_locked'),
    icon: columns.has('icon'),
    members: ['channel_id', 'user_id', 'role', 'added_by', 'added_at'].every(column => memberColumns.has(column)),
  };
}

const queryRows = async (db, sql, params) => (await db.prepare(sql).bind(...params).all()).results;
const channelKey = value => typeof value === 'string' && value.length >= 1 && value.length <= 200 && !value.includes('\0');
const numericId = id => id !== 0 && Number.isSafeInteger(id);
const asNotification = row => ({ ...row, is_read: Boolean(row.is_read), metadata: JSON.parse(row.metadata ?? 'null') });
const asMessage = row => ({ ...row, item: JSON.parse(row.item) });

function onlyParams(params, keys) {
  return [...params.keys()].every(key => ['select', 'order', 'limit', 'offset', ...keys].includes(key)
    && (key === 'or' || params.getAll(key).length === 1));
}

function page(params, cap) {
  const limit = Number(params.get('limit') ?? cap);
  const offset = Number(params.get('offset') ?? 0);
  if (!Number.isSafeInteger(limit) || limit < 0 || !Number.isSafeInteger(offset) || offset < 0) return null;
  return [Math.min(limit, cap), offset];
}

function userFilter(expression, id) {
  if (expression === null) return true;
  if (/^eq\.-?\d+$/.test(expression)) return expression.slice(3) === String(id);
  if (/^in\.\(-?\d+(?:,-?\d+)*\)$/.test(expression)) return expression.slice(4, -1).split(',').includes(String(id));
  return null;
}

function entityFilter(value) {
  if (value === null) return [];
  if (/^eq\.[a-z_]+$/.test(value)) return [value.slice(3)];
  if (/^in\.\([a-z_]+(?:,[a-z_]+)*\)$/.test(value)) return value.slice(4, -1).split(',');
  return null;
}

async function readNotifications(db, actor, params) {
  const paging = page(params, 500);
  const own = userFilter(params.get('user_id'), actor.id);
  const read = params.get('is_read');
  const readAt = params.get('read_at');
  const entities = entityFilter(params.get('entity_type'));
  if (!onlyParams(params, ['user_id', 'entity_type', 'is_read', 'read_at']) || !paging || own === null || !entities
      || ![null, 'eq.true', 'eq.false'].includes(read) || ![null, 'is.null'].includes(readAt)) return invalid;
  if (!own) return { data: [] };
  const rows = await queryRows(db, `WITH ${activeActor}
    SELECT ${notificationColumns} FROM notifications n JOIN me ON n.user_id = me.id
     WHERE (?3 IS NULL OR n.is_read = ?3) AND (?4 = 0 OR n.read_at IS NULL)
       AND (?5 IS NULL OR n.entity_type IN (SELECT value FROM json_each(?5)))
     ORDER BY n.created_at DESC, n.id LIMIT ?6 OFFSET ?7`,
  [...authParams(actor), read === null ? null : Number(read === 'eq.true'), Number(readAt === 'is.null'),
    entities.length ? JSON.stringify(entities) : null, ...paging]);
  return { data: rows.map(asNotification) };
}

async function readPreferences(db, actor, params) {
  const own = userFilter(params.get('user_id'), actor.id);
  if (!onlyParams(params, ['user_id']) || own === null) return invalid;
  if (!own) return { data: [] };
  const rows = await queryRows(db, `WITH ${activeActor}
    SELECT p.user_id, p.ui_state, p.language, p.timezone,
           p.email_new_task, p.email_due_task, p.notif_new_borrow, p.notif_borrow_result
      FROM user_preferences p JOIN me ON p.user_id = me.id`, authParams(actor));
  return { data: rows.map(row => {
    for (const key of preferenceFlags) row[key] = Boolean(row[key]);
    return { ...row, ui_state: JSON.parse(row.ui_state) };
  }) };
}

async function readChannels(db, actor, params, members) {
  const paging = page(params, 500);
  const key = members ? 'channel_id' : 'id';
  const filter = params.get(key);
  const channel = filter?.startsWith('eq.') ? filter.slice(3) : null;
  if (!onlyParams(params, [key]) || !paging || ((members || filter !== null) && !channelKey(channel))) return invalid;
  const schema = await channelSchema(db);
  if (!schema.privacy) return schemaUnavailable;
  const scope = visibleChannels(schema);
  if (members) {
    // The source migration backfills the creator as host. For a legacy public
    // channel, this is the only member we can derive without a membership export.
    const roster = schema.members ? `SELECT m.channel_id, m.user_id, m.role, m.added_by, m.added_at
        FROM chat_channel_members m JOIN visible_channels v ON v.id = m.channel_id
       WHERE m.channel_id = ?4 ORDER BY m.added_at, m.user_id`
      : `SELECT c.id AS channel_id, c.creator AS user_id, 'host' AS role, c.creator AS added_by, c.created_at AS added_at
          FROM chat_channels c JOIN visible_channels v ON v.id = c.id
         WHERE c.id = ?4 AND c.is_private = 0 AND c.creator IS NOT NULL`;
    return { data: await queryRows(db, `WITH ${scope} ${roster} LIMIT ?5 OFFSET ?6`, [...chatParams(actor), channel, ...paging]) };
  }

  const rows = await queryRows(db, `WITH ${scope}
    SELECT c.id, c.name, c.description, c.creator, c.is_private, c.is_locked, ${schema.icon ? 'c.icon' : 'NULL AS icon'}
      FROM chat_channels c JOIN visible_channels v ON v.id = c.id
     WHERE (?4 IS NULL OR c.id = ?4) ORDER BY c.created_at, c.id LIMIT ?5 OFFSET ?6`,
  [...chatParams(actor), channel, ...paging]);
  return { data: rows.map(row => ({ ...row, is_private: row.is_private === 1, is_locked: row.is_locked === 1 })) };
}

// Imports use UTC timestamps with six fractional digits. SQLite defaults to
// three. Normalize both without rounding distinct rows to the same millisecond.
const publishTime = `CASE WHEN length(m.publish_at) = 24 AND substr(m.publish_at, 24) = 'Z'
  THEN substr(m.publish_at, 1, 23) || '000Z' ELSE m.publish_at END`;
const published = `(${publishTime}) <= strftime('%Y-%m-%dT%H:%M:%f000Z', 'now')`;

function timestamp(value) {
  const parts = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!parts) return null;
  const second = Date.parse(parts[1] + parts[3]);
  return Number.isFinite(second) ? `${new Date(second).toISOString().slice(0, 19)}.${(parts[2] ?? '').padEnd(6, '0')}Z` : null;
}

function threadFilters(params, actor) {
  const channelFilter = params.get('channel_id');
  const channel = channelFilter?.startsWith('eq.') ? channelFilter.slice(3) : null;
  if (channelFilter !== null && !channelKey(channel)) return null;

  let peer = null;
  let before = null;
  let beforeId = null;
  for (const filter of params.getAll('or')) {
    const pair = dmFilter.exec(filter);
    if (pair && channel === null && peer === null) {
      const [outAuthor, outRecipient, inAuthor, inRecipient] = pair.slice(1).map(Number);
      if (outAuthor !== actor.id || inRecipient !== actor.id || outRecipient !== inAuthor || !numericId(outRecipient)) return null;
      peer = outRecipient;
      continue;
    }
    const cursor = cursorFilter.exec(filter);
    if (!cursor || before !== null || cursor[1] !== cursor[2]) return null;
    before = timestamp(cursor[1]);
    if (!before) return null;
    beforeId = cursor[3].toLowerCase();
  }
  return channel === null && peer === null ? null : { channel, peer, before, beforeId };
}

async function threadRows(db, actor, target, paging, mediaOnly = false) {
  const schema = target.channel === null ? null : await channelSchema(db);
  if (schema && !schema.privacy) return schemaUnavailable;
  const scope = schema ? visibleChannels(schema) : chatActor;
  const join = schema ? 'JOIN visible_channels v ON v.id = m.channel_id' : '';
  const targetFilter = schema ? 'm.channel_id = ?4' : `m.channel_id IS NULL
    AND ((m.author_id = a.id AND m.recipient_id = ?4) OR (m.author_id = ?4 AND m.recipient_id = a.id))`;
  const mediaFilter = mediaOnly ? `AND (m.item LIKE '%http://%' OR m.item LIKE '%https://%'
    OR m.item LIKE '%](%' OR m.item LIKE '%chat-files%')` : '';
  const rows = await queryRows(db, `WITH ${scope}, thread AS (
    SELECT m.id, ${publishTime} AS publish_at, m.item
      FROM chat_actor a CROSS JOIN chat_messages m ${join}
     WHERE ${targetFilter} AND (m.author_id = a.id OR ${published}) ${mediaFilter}
  ) SELECT id, publish_at, item FROM thread
     WHERE (?5 IS NULL OR publish_at < ?5 OR (publish_at = ?5 AND id < ?6))
     ORDER BY publish_at DESC, id DESC LIMIT ?7 OFFSET ?8`,
  [...chatParams(actor), target.channel ?? target.peer, target.before ?? null, target.beforeId ?? null, ...paging]);
  return { data: rows.map(asMessage) };
}

async function readThread(db, actor, params) {
  const target = threadFilters(params, actor);
  const paging = page(params, 80);
  if (!onlyParams(params, ['channel_id', 'or']) || !target || !paging) return invalid;
  return threadRows(db, actor, target, paging);
}

async function chatDmLatest(db, actor) {
  const rows = await queryRows(db, `WITH ${chatActor}, ranked AS (
    SELECT CASE WHEN m.author_id = a.id THEN m.recipient_id ELSE m.author_id END AS peer_id,
           m.item, row_number() OVER (PARTITION BY CASE WHEN m.author_id = a.id THEN m.recipient_id ELSE m.author_id END
             ORDER BY ${publishTime} DESC, m.id DESC) AS rank
      FROM chat_actor a CROSS JOIN chat_messages m
     WHERE m.channel_id IS NULL AND m.recipient_id IS NOT NULL
       AND (m.author_id = a.id OR (m.recipient_id = a.id AND ${published}))
  ) SELECT peer_id, item FROM ranked WHERE rank = 1 ORDER BY peer_id`, chatParams(actor));
  return { data: rows.map(asMessage) };
}

async function chatUnreadFeed(db, actor) {
  const schema = await channelSchema(db);
  const scope = visibleChannels(schema);
  const rows = await queryRows(db, `WITH ${scope}, channels AS (
    SELECT m.id, m.channel_id, m.author_id, ${publishTime} AS publish_at
      FROM chat_actor a CROSS JOIN chat_messages m JOIN visible_channels c ON c.id = m.channel_id
     WHERE m.author_id <> a.id AND ${published}
     ORDER BY publish_at DESC, m.id DESC LIMIT 500
  ), direct_messages AS (
    SELECT m.id, m.channel_id, m.author_id, ${publishTime} AS publish_at
      FROM chat_actor a CROSS JOIN chat_messages m
     WHERE m.channel_id IS NULL AND m.recipient_id = a.id AND m.author_id <> a.id AND ${published}
     ORDER BY publish_at DESC, m.id DESC LIMIT 500
  ), recent AS (
    SELECT * FROM channels UNION ALL SELECT * FROM direct_messages
  ) SELECT channel_id, author_id, publish_at FROM recent ORDER BY publish_at DESC, id DESC LIMIT 500`, chatParams(actor));
  return { data: rows };
}

async function notificationSummary(db, actor) {
  const [history, counts] = await Promise.all([
    readNotifications(db, actor, new URLSearchParams({ limit: '50' })),
    db.prepare(`WITH ${activeActor}
      SELECT count(*) AS unread,
        count(*) FILTER (WHERE n.entity_type IN ('task', 'project_subtask', 'campaign_subtask')) AS tasksCount,
        count(*) FILTER (WHERE n.entity_type IN ('task', 'project_subtask', 'campaign_subtask', 'workflow', 'workflow_track', 'workflow2')
          OR substr(n.type, 1, 6) = 'phase_') AS workflowCount,
        count(*) FILTER (WHERE n.entity_type IN ('project', 'campaign', 'project_subtask', 'campaign_subtask')) AS projectCount,
        count(*) FILTER (WHERE n.entity_type IN ('profile', 'task', 'project', 'campaign', 'project_subtask', 'campaign_subtask', 'weekly_report')) AS profileCount,
        count(*) FILTER (WHERE n.entity_type = 'department') AS departmentCount,
        (SELECT count(*) FROM borrow_requests b CROSS JOIN me LEFT JOIN departments d ON d.id = me.department_id
          WHERE b.approval_status = 'pending' AND (b.requester_id = me.id OR me.role = 'admin'
            OR (lower(trim(d.name)) = 'design' AND me.level <> 'manager'
              AND (me.role = 'leader' OR me.level = 'leader')))) AS borrowCount
        FROM notifications n JOIN me ON n.user_id = me.id WHERE n.is_read = 0`).bind(...authParams(actor)).first(),
  ]);
  const { unread, ...sidebarCounts } = counts;
  return { data: { history: history.data, items: history.data.slice(0, 12), unread, counts: sidebarCounts, writerVersion: 2, features: { batchCompletion: true } } };
}

const tableReads = new Map([
  ['chat_channels', (db, actor, params) => readChannels(db, actor, params, false)],
  ['chat_channel_members', (db, actor, params) => readChannels(db, actor, params, true)],
  ['chat_messages', readThread], ['notifications', readNotifications], ['user_preferences', readPreferences],
]);
const noArgReads = new Map([
  ['rpc/chat_dm_latest', chatDmLatest], ['rpc/chat_unread_feed', chatUnreadFeed],
  ['rpc/dashboard_notification_summary', notificationSummary],
]);
const mediaPath = 'rpc/chat_thread_media_log';

export async function readProductionPersonal(request, env, actor, url = new URL(request.url)) {
  if (!url.pathname.startsWith(dataPrefix)) return null;
  const resource = url.pathname.slice(dataPrefix.length);
  const readTable = tableReads.get(resource);
  const readRpc = noArgReads.get(resource);
  if (!readTable && !readRpc && resource !== mediaPath) return null;
  if (!numericId(actor?.id) || typeof actor.auth_id !== 'string' || !actor.auth_id.length) {
    return { error: 'Cần đăng nhập.', status: 401 };
  }

  const db = env.PRODUCTION_DB;
  if (readTable) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return null;
    const result = await readTable(db, actor, url.searchParams);
    return request.method === 'HEAD' && result.data ? { count: result.data.length } : result;
  }
  if (request.method !== 'POST') return null;
  if (request.headers.get('Origin') !== url.origin) return { error: 'Yêu cầu không hợp lệ.', status: 403 };
  const args = await request.json().catch(() => undefined);
  if (!args || typeof args !== 'object' || Array.isArray(args)) return invalid;
  if (readRpc) return Object.keys(args).length ? invalid : readRpc(db, actor);

  const { p_channel_id: channel = null, p_peer_id: peer = null } = args;
  if (Object.keys(args).some(key => key !== 'p_channel_id' && key !== 'p_peer_id')
      || (channel === null ? !numericId(peer) : !channelKey(channel) || peer !== null)) return invalid;
  return threadRows(db, actor, { channel, peer }, [200, 0], true);
}
