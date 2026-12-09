import { sendWebPushToUsers } from './production-push-sender.mjs';

const nowIso = () => new Date().toISOString();

function resolveUrl(entityType, entityId, opts = {}) {
  if (entityType === 'chat') {
    if (opts.channelId) return `/chat?channel=${encodeURIComponent(String(opts.channelId))}`;
    if (opts.peerId) return `/chat?dm=${encodeURIComponent(String(opts.peerId))}`;
    return '/chat';
  }
  if (entityType === 'project') {
    return entityId ? `/projects?project=${encodeURIComponent(String(entityId))}` : '/projects';
  }
  if (entityType === 'campaign') {
    return entityId ? `/projects?campaign=${encodeURIComponent(String(entityId))}` : '/projects';
  }
  if (entityType === 'project_subtask') {
    const q = new URLSearchParams();
    if (opts.projectId) q.set('project', String(opts.projectId));
    if (entityId) q.set('subtask', String(entityId));
    const qs = q.toString();
    return qs ? `/projects?${qs}` : '/projects';
  }
  if (entityType === 'campaign_subtask') {
    const q = new URLSearchParams();
    if (opts.campaignId) q.set('campaign', String(opts.campaignId));
    if (entityId) q.set('subtask', String(entityId));
    const qs = q.toString();
    return qs ? `/projects?${qs}` : '/projects';
  }
  if (entityType === 'task' && entityId) {
    return `/tasks?task=${encodeURIComponent(String(entityId))}${opts.focusComments ? '&focus=comments' : ''}`;
  }
  if (entityType === 'borrow_request') return '/borrow-requests';
  return '/my-tasks';
}

function buildNotificationPushTitle(entityType, metadata = {}) {
  const title = metadata?.task_title || metadata?.entity_title || '';
  if (entityType === 'project_subtask') return title ? `[Project · Subtask] ${title}` : '[Project · Subtask] Công việc con';
  if (entityType === 'campaign_subtask') return title ? `[Campaign · Subtask] ${title}` : '[Campaign · Subtask] Công việc con';
  if (entityType === 'project') return title ? `[Project] ${title}` : '[Project] Phuc Sinh Consumers';
  if (entityType === 'campaign') return title ? `[Campaign] ${title}` : '[Campaign] Phuc Sinh Consumers';
  if (entityType === 'task') {
    const prefix = metadata?.project_id ? '[Project]' : metadata?.campaign_id ? '[Campaign]' : '[Task]';
    return title ? `${prefix} ${title}` : `${prefix} Phuc Sinh Consumers`;
  }
  if (entityType === 'chat') {
    if (metadata?.channel_name) return `[Chat] #${metadata.channel_name}`;
    if (metadata?.actor_name) return `[Chat] ${metadata.actor_name}`;
    return '[Chat] Phuc Sinh Consumers';
  }
  if (entityType === 'borrow_request') return title ? `[Thiết bị] ${title}` : '[Thiết bị] Phuc Sinh Consumers';
  if (entityType === 'weekly_report') return title ? `[Báo cáo] ${title}` : '[Báo cáo] Tiến độ thực thi';
  return '[Hệ thống] Phuc Sinh Consumers';
}

export async function emitNotifications(
  db,
  actor,
  { recipientIds, type, entityType, entityId, message, metadata = {}, pushTitle, pushUrl }
) {
  const targets = [...new Set(
    (recipientIds || []).map(Number).filter(id => Number.isSafeInteger(id) && id > 0 && id !== actor.id)
  )];
  if (!targets.length || !message) return;

  const createdAt = nowIso();
  const fullMeta = {
    actor_id: actor.id,
    actor_name: actor.name || '',
    ...metadata,
  };
  const metaJson = JSON.stringify(fullMeta);

  const idsByUser = [];
  for (const uid of targets) {
    const id = crypto.randomUUID();
    await db.prepare(
      `INSERT INTO notifications (id, user_id, type, entity_type, entity_id, message, metadata, is_read, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8)`
    ).bind(id, uid, type, entityType || null, entityId ? String(entityId) : null, message, metaJson, createdAt).run().catch(() => {});
    idsByUser.push({ uid, id });
  }

  const url = pushUrl || resolveUrl(entityType, entityId);
  const title = pushTitle || buildNotificationPushTitle(entityType, fullMeta);
  await Promise.all(idsByUser.map(({ uid, id }) =>
    sendWebPushToUsers(db, [uid], {
      title,
      body: message,
      url,
      notificationId: id,
    }).catch(() => {})
  ));
}

export async function notifyForMutation(db, actor, { method, pathname, reqBody, writeData }) {
  const actorName = actor.name || 'Thành viên';
  const rows = Array.isArray(writeData) ? writeData : (writeData ? [writeData] : []);

  // 1. Direct POST /api/data/notifications -> only push (row already inserted!)
  if (method === 'POST' && pathname === '/api/data/notifications') {
    for (const n of rows) {
      if (n?.user_id && n.user_id !== actor.id) {
        const meta = typeof n.metadata === 'string' ? (() => { try { return JSON.parse(n.metadata); } catch { return {}; } })() : (n.metadata || {});
        await sendWebPushToUsers(db, [n.user_id], {
          title: buildNotificationPushTitle(n.entity_type, { actor_name: actorName, ...meta }),
          body: n.message || 'Bạn có thông báo mới.',
          url: resolveUrl(n.entity_type, n.entity_id, { projectId: meta.project_id, campaignId: meta.campaign_id }),
          notificationId: n.id,
        }).catch(() => {});
      }
    }
    return;
  }

  // 2. Tasks / Project Subtasks / Campaign Subtasks
  if (['/api/data/tasks', '/api/data/project_subtasks', '/api/data/campaign_subtasks'].includes(pathname) && (method === 'POST' || method === 'PATCH')) {
    const entityType = pathname.endsWith('/tasks') ? 'task' : pathname.endsWith('/project_subtasks') ? 'project_subtask' : 'campaign_subtask';
    for (const row of rows) {
      const title = row?.title || 'Công việc';
      const recipients = [row?.assignee_id, row?.created_by].filter(Boolean);
      const isDone = ['completed', 'done', 'complete'].includes(String(row?.status || '').toLowerCase());

      let parentName = '';
      if (row?.project_id) {
        const p = await db.prepare('SELECT name FROM projects WHERE id = ?1').bind(row.project_id).first().catch(() => null);
        parentName = p?.name || '';
      } else if (row?.campaign_id) {
        const c = await db.prepare('SELECT name FROM campaigns WHERE id = ?1').bind(row.campaign_id).first().catch(() => null);
        parentName = c?.name || '';
      }

      const pushTitle = entityType === 'project_subtask'
        ? `[Project · Subtask] ${title}`
        : entityType === 'campaign_subtask'
          ? `[Campaign · Subtask] ${title}`
          : `${row?.project_id ? '[Project]' : row?.campaign_id ? '[Campaign]' : '[Task]'} ${title}`;

      const pushUrl = resolveUrl(entityType, row.id, { projectId: row?.project_id, campaignId: row?.campaign_id });

      if (method === 'POST' && row?.assignee_id) {
        const msg = entityType === 'task'
          ? (parentName
            ? `${actorName} đã giao công việc trong ${row?.project_id ? 'dự án' : 'chiến dịch'} "${parentName}" cho bạn`
            : `${actorName} đã giao "${title}" cho bạn`)
          : (parentName
            ? `${actorName} đã giao subtask trong ${entityType === 'project_subtask' ? 'dự án' : 'chiến dịch'} "${parentName}" cho bạn`
            : `${actorName} đã giao subtask "${title}" cho bạn`);
        await emitNotifications(db, actor, {
          recipientIds: [row.assignee_id],
          type: 'task_assigned',
          entityType,
          entityId: row.id,
          message: msg,
          pushTitle,
          pushUrl,
          metadata: { task_title: title, entity_title: title, project_id: row?.project_id || null, campaign_id: row?.campaign_id || null },
        });
      } else if (method === 'PATCH' && isDone && reqBody && (reqBody.status || reqBody.workflow_status)) {
        await emitNotifications(db, actor, {
          recipientIds: recipients,
          type: 'task_completed',
          entityType,
          entityId: row.id,
          message: `${actorName} đã hoàn thành "${title}"`,
          pushTitle,
          pushUrl,
          metadata: { task_title: title, entity_title: title, project_id: row?.project_id || null, campaign_id: row?.campaign_id || null },
        });
      } else if (method === 'PATCH') {
        await emitNotifications(db, actor, {
          recipientIds: recipients,
          type: 'task_updated',
          entityType,
          entityId: row.id,
          message: `${actorName} đã cập nhật "${title}"`,
          pushTitle,
          pushUrl,
          metadata: { task_title: title, entity_title: title, project_id: row?.project_id || null, campaign_id: row?.campaign_id || null },
        });
      }
    }
    return;
  }


  // 2b. Project / Campaign assignment (lead_id or project_members / campaign_members PIC)
  if (method === 'POST' && (pathname === '/api/data/projects' || pathname === '/api/data/campaigns')) {
    const isProj = pathname.endsWith('/projects');
    for (const row of rows) {
      if (row?.lead_id && row.lead_id !== actor.id) {
        const name = row?.name || (isProj ? 'Dự án' : 'Chiến dịch');
        await emitNotifications(db, actor, {
          recipientIds: [row.lead_id],
          type: isProj ? 'project_assigned' : 'campaign_assigned',
          entityType: isProj ? 'project' : 'campaign',
          entityId: row.id,
          message: `${actorName} đã giao bạn phụ trách ${isProj ? 'dự án' : 'chiến dịch'}`,
          pushTitle: `${isProj ? '[Project]' : '[Campaign]'} ${name}`,
          pushUrl: resolveUrl(isProj ? 'project' : 'campaign', row.id),
          metadata: { entity_title: name },
        });
      }
    }
    return;
  }

  if (method === 'POST' && (pathname === '/api/data/project_members' || pathname === '/api/data/campaign_members')) {
    const isProj = pathname.endsWith('/project_members');
    for (const m of rows) {
      if (m?.user_id && m.user_id !== actor.id && (m.workflow_role === 'pic' || m.workflow_role === 'sub_pic')) {
        const parentId = isProj ? m.project_id : m.campaign_id;
        const parent = parentId
          ? await db.prepare(`SELECT name FROM "${isProj ? 'projects' : 'campaigns'}" WHERE id = ?1`).bind(parentId).first().catch(() => null)
          : null;
        const name = parent?.name || (isProj ? 'Dự án' : 'Chiến dịch');
        await emitNotifications(db, actor, {
          recipientIds: [m.user_id],
          type: isProj ? 'project_assigned' : 'campaign_assigned',
          entityType: isProj ? 'project' : 'campaign',
          entityId: parentId,
          message: `${actorName} đã giao bạn phụ trách ${isProj ? 'dự án' : 'chiến dịch'}`,
          pushTitle: `${isProj ? '[Project]' : '[Campaign]'} ${name}`,
          pushUrl: resolveUrl(isProj ? 'project' : 'campaign', parentId),
          metadata: { entity_title: name },
        });
      }
    }
    return;
  }

  // 3. Comments on tasks & projects
  if (method === 'POST' && pathname === '/api/data/comments') {
    for (const c of rows) {
      if (!c?.task_id) continue;
      const task = await db.prepare('SELECT title, assignee_id, created_by, project_id, campaign_id FROM tasks WHERE id = ?1').bind(c.task_id).first();
      const mentions = Array.isArray(c.mentions) ? c.mentions : [];
      const recipients = [task?.assignee_id, task?.created_by, ...mentions].filter(Boolean);
      const snippet = String(c.body || '').trim().slice(0, 120);
      const prefix = task?.project_id ? '[Project]' : task?.campaign_id ? '[Campaign]' : '[Task]';
      await emitNotifications(db, actor, {
        recipientIds: recipients,
        type: 'task_comment',
        entityType: 'task',
        entityId: c.task_id,
        message: `${actorName} đã bình luận: "${snippet}"`,
        pushTitle: `${prefix} ${task?.title || 'Công việc'}`,
        pushUrl: resolveUrl('task', c.task_id, { focusComments: true }),
        metadata: { task_title: task?.title || '', comment_preview: snippet, project_id: task?.project_id || null, campaign_id: task?.campaign_id || null },
      });
    }
    return;
  }

  if (method === 'POST' && pathname === '/api/data/project_comments') {
    for (const c of rows) {
      if (!c?.project_id) continue;
      const proj = await db.prepare('SELECT name, created_by FROM projects WHERE id = ?1').bind(c.project_id).first();
      const { results: mems } = await db.prepare('SELECT user_id FROM project_members WHERE project_id = ?1').bind(c.project_id).all();
      const recipients = [proj?.created_by, ...mems.map(m => m.user_id)].filter(Boolean);
      const snippet = String(c.body || '').trim().slice(0, 120);
      await emitNotifications(db, actor, {
        recipientIds: recipients,
        type: 'project_comment',
        entityType: 'project',
        entityId: c.project_id,
        message: `${actorName} đã bình luận: "${snippet}"`,
        pushTitle: `[Project] ${proj?.name || 'Dự án'}`,
        pushUrl: resolveUrl('project', c.project_id),
        metadata: { entity_title: proj?.name || '', comment_preview: snippet },
      });
    }
    return;
  }

  // 4. RPCs: chat_write, complete_tracked_task, dashboard_submit_asset_requests, dashboard_transition_asset_request
  if (method === 'POST' && pathname === '/api/data/rpc/chat_write') {
    const action = reqBody?.p_action;
    const args = reqBody?.p_args || {};
    const bodyText = typeof args.body === 'string' ? args.body.trim().slice(0, 140) : '';
    if (action === 'send' && args.peer != null && bodyText) {
      await emitNotifications(db, actor, {
        recipientIds: [Number(args.peer)],
        type: 'chat_message',
        entityType: 'chat',
        entityId: args.id || null,
        message: bodyText,
        pushTitle: `[Chat] ${actorName}`,
        pushUrl: resolveUrl('chat', args.id || null, { peerId: actor.id }),
        metadata: { comment_preview: bodyText },
      });
    } else if (action === 'send' && typeof args.channel === 'string' && args.channel && bodyText) {
      const ch = await db.prepare('SELECT name FROM chat_channels WHERE id = ?1').bind(args.channel).first().catch(() => null);
      const channelLabel = ch?.name ? ch.name.replace(/^#/, '') : args.channel;
      const { results } = await db.prepare('SELECT user_id FROM chat_channel_members WHERE channel_id = ?1 AND user_id <> ?2').bind(args.channel, actor.id).all();
      await emitNotifications(db, actor, {
        recipientIds: results.map(r => r.user_id),
        type: 'chat_message',
        entityType: 'chat',
        entityId: args.id || null,
        message: `${actorName}: ${bodyText}`,
        pushTitle: `[Chat] #${channelLabel}`,
        pushUrl: resolveUrl('chat', args.id || null, { channelId: args.channel }),
        metadata: { channel_id: args.channel, channel_name: channelLabel, comment_preview: bodyText },
      });
    }
    return;
  }

  if (method === 'POST' && pathname === '/api/data/rpc/complete_tracked_task' && reqBody?.p_id) {
    const kind = reqBody.p_kind || 'task';
    const tbl = kind === 'project_subtask' ? 'project_subtasks' : kind === 'campaign_subtask' ? 'campaign_subtasks' : 'tasks';
    const cols = tbl === 'tasks'
      ? 'title, assignee_id, created_by, project_id, campaign_id'
      : tbl === 'project_subtasks'
        ? 'title, assignee_id, NULL AS created_by, project_id, NULL AS campaign_id'
        : 'title, assignee_id, NULL AS created_by, NULL AS project_id, campaign_id';
    const row = await db.prepare(`SELECT ${cols} FROM "${tbl}" WHERE id = ?1`).bind(reqBody.p_id).first();
    if (row) {
      const pushTitle = kind === 'project_subtask'
        ? `[Project · Subtask] ${row.title}`
        : kind === 'campaign_subtask'
          ? `[Campaign · Subtask] ${row.title}`
          : `${row.project_id ? '[Project]' : row.campaign_id ? '[Campaign]' : '[Task]'} ${row.title}`;
      await emitNotifications(db, actor, {
        recipientIds: [row.assignee_id, row.created_by].filter(Boolean),
        type: 'task_completed',
        entityType: kind,
        entityId: reqBody.p_id,
        message: `${actorName} đã hoàn thành "${row.title}"`,
        pushTitle,
        pushUrl: resolveUrl(kind, reqBody.p_id, { projectId: row.project_id, campaignId: row.campaign_id }),
        metadata: { task_title: row.title, entity_title: row.title, project_id: row.project_id || null, campaign_id: row.campaign_id || null },
      });
    }
    return;
  }

  if (method === 'POST' && pathname === '/api/data/rpc/dashboard_submit_asset_requests') {
    const { results: approvers } = await db.prepare(`
      SELECT u.id FROM users u LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.is_active = 1
         AND (lower(trim(u.role)) = 'admin'
           OR (lower(trim(d.name)) = 'design' AND (lower(trim(u.role)) = 'leader' OR lower(trim(u.employment_level)) = 'leader')))
    `).all();
    await emitNotifications(db, actor, {
      recipientIds: approvers.map(r => r.id),
      type: 'borrow_request',
      entityType: 'borrow_request',
      entityId: null,
      message: `${actorName} vừa gửi yêu cầu mượn thiết bị (${(reqBody?.p_asset_ids || []).length} món)`,
      pushTitle: '[Thiết bị] Yêu cầu mượn thiết bị',
      pushUrl: '/borrow-requests',
      metadata: { purpose: reqBody?.p_purpose || '' },
    });
    return;
  }

  if (method === 'POST' && pathname === '/api/data/rpc/dashboard_transition_asset_request' && reqBody?.p_request_id) {
    const req = await db.prepare('SELECT requester_id, asset_id FROM borrow_requests WHERE id = ?1').bind(reqBody.p_request_id).first();
    if (req?.requester_id) {
      const asset = req.asset_id ? await db.prepare('SELECT name FROM assets WHERE id = ?1').bind(req.asset_id).first().catch(() => null) : null;
      const actionMap = {
        approve: ['borrow_approved', 'đã duyệt yêu cầu mượn thiết bị của bạn'],
        reject: ['borrow_rejected', 'đã từ chối yêu cầu mượn thiết bị của bạn'],
        return: ['borrow_returned', 'đã xác nhận trả thiết bị'],
        confirm_return: ['borrow_returned', 'đã xác nhận trả thiết bị'],
      };
      const entry = actionMap[reqBody.p_action];
      if (entry) {
        await emitNotifications(db, actor, {
          recipientIds: [req.requester_id],
          type: entry[0],
          entityType: 'borrow_request',
          entityId: reqBody.p_request_id,
          message: `${actorName} ${entry[1]}`,
          pushTitle: `[Thiết bị] ${asset?.name || 'Phuc Sinh Consumers'}`,
          pushUrl: '/borrow-requests',
          metadata: { entity_title: asset?.name || '' },
        });
      }
    }
  }
}
