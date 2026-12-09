const dataPrefix = '/api/data/';

const isAdmin = actor => actor?.role?.trim().toLowerCase() === 'admin';
const nowIso = () => new Date().toISOString();

async function isChannelHost(db, channelId, actor) {
  if (isAdmin(actor)) return true;
  const row = await db.prepare(`
    SELECT 1 AS ok FROM chat_channels c
     WHERE c.id = ?1
       AND (c.creator = ?2 OR EXISTS (
         SELECT 1 FROM chat_channel_members m
          WHERE m.channel_id = c.id AND m.user_id = ?2 AND m.role = 'host'
       ))
  `).bind(channelId, actor.id).first();
  return row?.ok === 1;
}

async function canAccessChannel(db, channelId, actor) {
  const row = await db.prepare(`
    SELECT 1 AS ok FROM chat_channels c
     WHERE c.id = ?1
       AND (c.is_private = 0 OR c.creator = ?2 OR ?3 = 1 OR EXISTS (
         SELECT 1 FROM chat_channel_members m
          WHERE m.channel_id = c.id AND m.user_id = ?2
       ))
  `).bind(channelId, actor.id, isAdmin(actor) ? 1 : 0).first();
  return row?.ok === 1;
}

async function canPostChannel(db, channelId, actor) {
  const ch = await db.prepare('SELECT id, is_private, is_locked, creator FROM chat_channels WHERE id = ?1').bind(channelId).first();
  if (!ch) return { ok: false, error: 'Không tìm thấy kênh/nhóm.' };
  const access = await canAccessChannel(db, channelId, actor);
  if (!access) return { ok: false, error: 'Bạn không có quyền truy cập kênh/nhóm này.' };
  if (ch.is_locked === 1 && !(await isChannelHost(db, channelId, actor))) {
    return { ok: false, error: 'Kênh/nhóm đang khóa — chỉ chủ phòng mới được gửi tin nhắn.' };
  }
  return { ok: true };
}

const channelIconColumnCache = new WeakMap();

async function hasChannelIconColumn(db) {
  if (channelIconColumnCache.has(db)) return channelIconColumnCache.get(db);
  try {
    const info = await db.prepare('PRAGMA table_info("chat_channels")').all();
    const hasIcon = (info?.results || []).some((col) => col?.name === 'icon');
    channelIconColumnCache.set(db, hasIcon);
    return hasIcon;
  } catch {
    return false;
  }
}

async function handleChannelChange(db, actor, args) {
  const action = args?.p_action;
  const id = typeof args?.p_id === 'string' ? args.p_id.trim() : '';
  const name = typeof args?.p_name === 'string' ? args.p_name.trim() : '';
  const description = typeof args?.p_description === 'string' ? args.p_description.trim() : null;
  const isPrivate = args?.p_is_private === true ? 1 : 0;
  const isLocked = args?.p_is_locked === true ? 1 : 0;
  const memberIds = Array.isArray(args?.p_member_ids)
    ? [...new Set(args.p_member_ids.map(Number).filter(n => Number.isSafeInteger(n) && n > 0))]
    : [];
  const icon = typeof args?.p_icon === 'string' ? args.p_icon.trim() || null : null;

  if (!id || id.length > 200) return { error: 'ID kênh/nhóm không hợp lệ.', status: 400 };

  if (action === 'create') {
    if (!name || name.length > 200) return { error: 'Tên kênh/nhóm không hợp lệ.', status: 400 };
    const existing = await db.prepare('SELECT 1 AS ok FROM chat_channels WHERE id = ?1 OR lower(name) = lower(?2)').bind(id, name).first();
    if (existing) return { error: 'Kênh/nhóm đã tồn tại.', status: 409 };
    const hasIcon = await hasChannelIconColumn(db);
    if (hasIcon) {
      await db.prepare(
        'INSERT INTO chat_channels (id, name, description, creator, is_private, is_locked, icon) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)'
      ).bind(id, name, description, actor.id, isPrivate, isLocked, icon).run();
    } else {
      await db.prepare(
        'INSERT INTO chat_channels (id, name, description, creator, is_private, is_locked) VALUES (?1, ?2, ?3, ?4, ?5, ?6)'
      ).bind(id, name, description, actor.id, isPrivate, isLocked).run();
    }
    await db.prepare(
      `INSERT INTO chat_channel_members (channel_id, user_id, role, added_by)
       VALUES (?1, ?2, 'host', ?2)
       ON CONFLICT (channel_id, user_id) DO UPDATE SET role = 'host'`
    ).bind(id, actor.id).run();
    for (const uid of memberIds) {
      if (uid === actor.id) continue;
      await db.prepare(
        `INSERT OR IGNORE INTO chat_channel_members (channel_id, user_id, role, added_by)
         SELECT ?1, u.id, 'member', ?3 FROM users u WHERE u.id = ?2 AND u.is_active = 1`
      ).bind(id, uid, actor.id).run();
    }
    return { data: null };
  }

  const ch = await db.prepare('SELECT * FROM chat_channels WHERE id = ?1').bind(id).first();
  if (!ch) return { error: 'Không tìm thấy kênh/nhóm.', status: 404 };

  if (action === 'add_members') {
    if (!(await canAccessChannel(db, id, actor))) return { error: 'Không có quyền truy cập.', status: 403 };
    if (ch.is_locked === 1 && !(await isChannelHost(db, id, actor))) {
      return { error: 'Chỉ chủ phòng mới được thêm thành viên khi phòng đang khóa.', status: 403 };
    }
    for (const uid of memberIds) {
      await db.prepare(
        `INSERT OR IGNORE INTO chat_channel_members (channel_id, user_id, role, added_by)
         SELECT ?1, u.id, 'member', ?3 FROM users u WHERE u.id = ?2 AND u.is_active = 1`
      ).bind(id, uid, actor.id).run();
    }
    return { data: null };
  }

  if (action === 'remove_member') {
    const uid = memberIds[0];
    if (!uid) return { error: 'Thiếu ID thành viên.', status: 400 };
    if (uid === ch.creator) return { error: 'Không thể gỡ người tạo phòng.', status: 400 };
    if (uid !== actor.id && !(await isChannelHost(db, id, actor))) {
      return { error: 'Chỉ chủ phòng mới được gỡ thành viên.', status: 403 };
    }
    await db.prepare('DELETE FROM chat_channel_members WHERE channel_id = ?1 AND user_id = ?2').bind(id, uid).run();
    return { data: null };
  }

  if (!(await isChannelHost(db, id, actor))) {
    return { error: 'Chỉ chủ phòng hoặc Admin mới được chỉnh sửa kênh/nhóm.', status: 403 };
  }

  if (action === 'rename') {
    if (!name || name.length > 200) return { error: 'Tên kênh không hợp lệ.', status: 400 };
    await db.prepare('UPDATE chat_channels SET name = ?1 WHERE id = ?2').bind(name, id).run();
    return { data: null };
  }
  if (action === 'set_icon') {
    if (await hasChannelIconColumn(db)) {
      await db.prepare('UPDATE chat_channels SET icon = ?1 WHERE id = ?2').bind(icon, id).run();
    }
    return { data: null };
  }
  if (action === 'toggle_lock') {
    const next = typeof args?.p_is_locked === 'boolean' ? (args.p_is_locked ? 1 : 0) : (ch.is_locked === 1 ? 0 : 1);
    await db.prepare('UPDATE chat_channels SET is_locked = ?1 WHERE id = ?2').bind(next, id).run();
    return { data: null };
  }
  if (action === 'delete') {
    await db.prepare('DELETE FROM chat_channels WHERE id = ?1').bind(id).run();
    return { data: null };
  }
  return { error: 'Hành động kênh không được hỗ trợ.', status: 400 };
}

async function handleChatWrite(db, actor, payload) {
  const action = payload?.p_action;
  const args = payload?.p_args ?? {};
  const userRow = await db.prepare('SELECT id, name, avatar_url FROM users WHERE id = ?1 AND is_active = 1').bind(actor.id).first();
  if (!userRow) return { error: 'Tài khoản không hợp lệ.', status: 401 };
  const author = { authorId: String(userRow.id), authorName: userRow.name, authorAvatar: userRow.avatar_url ?? null };

  const body = typeof args.body === 'string' ? args.body.trim() : '';
  if (['send', 'reply', 'edit'].includes(action) && (!body || body.length > 64000)) {
    return { error: 'Nội dung tin nhắn không hợp lệ.', status: 400 };
  }

  if (action === 'send') {
    const ch = typeof args.channel === 'string' && args.channel.trim() ? args.channel.trim() : null;
    const peer = args.peer != null ? Number(args.peer) : null;
    if ((ch === null && peer === null) || (ch !== null && peer !== null)) {
      return { error: 'Đích gửi tin nhắn không hợp lệ.', status: 400 };
    }
    if (ch !== null) {
      const check = await canPostChannel(db, ch, actor);
      if (!check.ok) return { error: check.error, status: 403 };
    } else {
      const targetUser = await db.prepare('SELECT 1 AS ok FROM users WHERE id = ?1 AND is_active = 1').bind(peer).first();
      if (!targetUser) return { error: 'Không tìm thấy người nhận.', status: 404 };
    }
    const id = typeof args.id === 'string' && args.id.trim() ? args.id.trim() : crypto.randomUUID();
    const createdAt = nowIso();
    const publishAt = typeof args.scheduledFor === 'string' && args.scheduledFor.trim() ? args.scheduledFor.trim() : createdAt;
    const entry = {
      ...author,
      id,
      body,
      createdAt,
      mode: ch !== null && args.mode === 'post' ? 'post' : 'message',
      replies: [],
    };
    if (args.postTitle) entry.postTitle = String(args.postTitle).slice(0, 300);
    if (args.postCategory) entry.postCategory = String(args.postCategory).slice(0, 80);
    if (args.scheduledFor) entry.scheduledFor = String(args.scheduledFor);
    if (args.replyTo && typeof args.replyTo === 'object' && typeof args.replyTo.id === 'string' && args.replyTo.id.trim()) {
      entry.replyTo = {
        id: args.replyTo.id,
        authorName: String(args.replyTo.authorName ?? '').slice(0, 120),
        body: String(args.replyTo.body ?? '').slice(0, 240),
      };
    }
    await db.prepare(
      `INSERT OR IGNORE INTO chat_messages (id, channel_id, recipient_id, author_id, publish_at, item)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
    ).bind(id, ch, peer, actor.id, publishAt, JSON.stringify(entry)).run();
    return { data: null };
  }

  const id = typeof args.id === 'string' ? args.id.trim() : '';
  if (!id) return { error: 'Thiếu ID tin nhắn.', status: 400 };
  const msg = await db.prepare('SELECT * FROM chat_messages WHERE id = ?1').bind(id).first();
  if (!msg) return { error: 'Không tìm thấy tin nhắn.', status: 404 };
  if (msg.channel_id) {
    if (!(await canAccessChannel(db, msg.channel_id, actor))) return { error: 'Không có quyền truy cập.', status: 403 };
  } else if (msg.author_id !== actor.id && msg.recipient_id !== actor.id) {
    return { error: 'Không có quyền truy cập.', status: 403 };
  }

  const entry = JSON.parse(msg.item);
  entry.replies = Array.isArray(entry.replies) ? entry.replies : [];

  if (action === 'reply') {
    if (msg.channel_id) {
      const check = await canPostChannel(db, msg.channel_id, actor);
      if (!check.ok) return { error: check.error, status: 403 };
    }
    const reply = { ...author, id: crypto.randomUUID(), body, createdAt: nowIso() };
    entry.replies.push(reply);
    await db.prepare('UPDATE chat_messages SET item = ?1 WHERE id = ?2').bind(JSON.stringify(entry), id).run();
    if (args.outside === true) {
      const peer = msg.recipient_id == null ? null : (msg.author_id === actor.id ? msg.recipient_id : msg.author_id);
      await handleChatWrite(db, actor, {
        p_action: 'send',
        p_args: { id: crypto.randomUUID(), body, channel: msg.channel_id, peer },
      });
    }
    return { data: null };
  }

  const rid = typeof args.replyId === 'string' && args.replyId.trim() ? args.replyId.trim() : null;
  const replyIdx = rid ? entry.replies.findIndex(r => r.id === rid) : -1;
  if (rid && replyIdx === -1) return { error: 'Không tìm thấy phản hồi.', status: 404 };
  const target = rid ? entry.replies[replyIdx] : entry;

  if (['edit', 'delete'].includes(action)) {
    const canModify = String(target.authorId) === String(actor.id) || isAdmin(actor) ||
      (action === 'delete' && msg.channel_id && (await isChannelHost(db, msg.channel_id, actor)));
    if (!canModify) return { error: 'Bạn không có quyền sửa/xóa tin nhắn này.', status: 403 };
  }

  if (action === 'edit') {
    target.body = body;
    target.edited = true;
    target.editedAt = nowIso();
    await db.prepare('UPDATE chat_messages SET item = ?1 WHERE id = ?2').bind(JSON.stringify(entry), id).run();
    return { data: null };
  }

  if (action === 'delete') {
    if (rid) {
      entry.replies.splice(replyIdx, 1);
      await db.prepare('UPDATE chat_messages SET item = ?1 WHERE id = ?2').bind(JSON.stringify(entry), id).run();
    } else {
      await db.prepare('DELETE FROM chat_messages WHERE id = ?1').bind(id).run();
    }
    return { data: null };
  }

  if (action === 'react') {
    const emoji = typeof args.emoji === 'string' ? args.emoji.trim() : '';
    if (!emoji || emoji.length > 32) return { error: 'Biểu cảm không hợp lệ.', status: 400 };
    const reactions = Array.isArray(target.reactions) ? target.reactions : [];
    const uid = String(actor.id);
    const existing = reactions.find(r => r.emoji === emoji);
    if (existing) {
      const users = Array.isArray(existing.userIds) ? existing.userIds.map(String) : [];
      const nextUsers = users.includes(uid) ? users.filter(x => x !== uid) : [...users, uid];
      if (nextUsers.length === 0) {
        target.reactions = reactions.filter(r => r.emoji !== emoji);
      } else {
        existing.userIds = nextUsers;
        existing.count = nextUsers.length;
        target.reactions = reactions;
      }
    } else {
      target.reactions = [...reactions, { emoji, count: 1, userIds: [uid] }];
    }
    await db.prepare('UPDATE chat_messages SET item = ?1 WHERE id = ?2').bind(JSON.stringify(entry), id).run();
    return { data: null };
  }

  if (action === 'pin') {
    entry.pinned = !entry.pinned;
    if (entry.pinned) {
      entry.pinnedAt = nowIso();
      entry.pinnedBy = actor.name;
    } else {
      delete entry.pinnedAt;
      delete entry.pinnedBy;
    }
    await db.prepare('UPDATE chat_messages SET item = ?1 WHERE id = ?2').bind(JSON.stringify(entry), id).run();
    return { data: null };
  }

  return { error: 'Hành động chat không được hỗ trợ.', status: 400 };
}

export async function handleProductionChatWrites(request, env, actor, url) {
  if (!url.pathname.startsWith(dataPrefix) || request.method !== 'POST') return null;
  const resource = url.pathname.slice(dataPrefix.length);
  if (resource !== 'rpc/chat_write' && resource !== 'rpc/chat_channel_change') return null;
  if (request.headers.get('Origin') !== url.origin) return { error: 'Yêu cầu không hợp lệ.', status: 403 };
  const args = await request.json().catch(() => null);
  if (!args || typeof args !== 'object' || Array.isArray(args)) return { error: 'Dữ liệu không hợp lệ.', status: 400 };
  if (resource === 'rpc/chat_channel_change') return handleChannelChange(env.PRODUCTION_DB, actor, args);
  return handleChatWrite(env.PRODUCTION_DB, actor, args);
}
