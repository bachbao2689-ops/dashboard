import {notificationLink} from './notificationLink.ts';

export const PUSH_TITLE = 'Phuc Sinh Consumers';

function truncateWithEllipsis(value: string, maxLen = 95): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, Math.max(1, maxLen - 3)).trimEnd() + '...';
}

function getParentKind(n: {type?: string; entity_type?: string | null; metadata?: Record<string, unknown> | null}): 'campaign' | 'project' | null {
  const et = String(n.entity_type || '').toLowerCase();
  const pk = String(n.metadata?.parent_kind || '').toLowerCase();
  const tp = String(n.type || '').toLowerCase();
  if (et.includes('campaign') || pk === 'campaign' || tp.startsWith('campaign_') || Boolean(n.metadata?.campaign)) return 'campaign';
  if (et.includes('project') || pk === 'project' || tp.startsWith('project_') || Boolean(n.metadata?.project)) return 'project';
  return null;
}

function isSubtaskEntity(n: {entity_type?: string | null; metadata?: Record<string, unknown> | null}): boolean {
  const et = String(n.entity_type || '').toLowerCase();
  return et === 'campaign_subtask' || et === 'project_subtask' || et === 'subtask' || Boolean(n.metadata?.is_subtask);
}

function scopePrefix(n: {type?: string; entity_type?: string | null; metadata?: Record<string, unknown> | null}): string {
  const et = String(n.entity_type || '').toLowerCase();
  const tp = String(n.type || '').toLowerCase();
  const parentKind = getParentKind(n);
  const subtask = isSubtaskEntity(n);
  if (parentKind === 'campaign') return subtask ? '[Campaign · Subtask]' : '[Campaign]';
  if (parentKind === 'project') return subtask ? '[Project · Subtask]' : '[Project]';
  if (tp === 'weekly_report' || et === 'report') return '[Báo cáo]';
  if (et.includes('borrow') || et.includes('asset') || tp.includes('borrow')) return '[Thiết bị]';
  if (et.includes('chat') || tp.startsWith('chat_')) return '[Chat]';
  if (tp === 'push_test') return '[Hệ thống]';
  return subtask ? '[Subtask]' : '[Task]';
}

function fallbackTitleFromMessage(message: string, tp: string): string {
  if (tp === 'push_test') return 'Kết nối thông báo thành công';
  const colonIdx = message.indexOf(':');
  if (colonIdx > 0 && colonIdx < message.length - 1) {
    const afterColon = message.slice(colonIdx + 1).trim();
    if (afterColon) return afterColon;
  }
  return '';
}

function parentContextPhrase(n: {type?: string; entity_type?: string | null; metadata?: Record<string, unknown> | null}): string {
  const parentKind = getParentKind(n);
  const rawName =
    (typeof n.metadata?.parent_name === 'string' ? n.metadata.parent_name.trim() : '') ||
    (typeof n.metadata?.campaign === 'string' ? n.metadata.campaign.trim() : '') ||
    (typeof n.metadata?.project === 'string' ? n.metadata.project.trim() : '');
  const shortName = rawName ? truncateWithEllipsis(rawName, 45) : '';
  if (parentKind === 'campaign') {
    return shortName ? `trong chiến dịch "${shortName}"` : 'trong chiến dịch';
  }
  if (parentKind === 'project') {
    return shortName ? `trong dự án "${shortName}"` : 'trong dự án';
  }
  return '';
}

export function notificationPayload(n: {id: string; type?: string; message?: string; entity_type?: string | null; entity_id?: string | null; metadata?: Record<string, unknown> | null}) {
  const tp = String(n.type || '').toLowerCase();
  const message = String(n.message || 'Bạn có thông báo mới.').trim();
  const chatTarget =
    typeof n.metadata?.channel_name === 'string' && n.metadata.channel_name.trim()
      ? `#${n.metadata.channel_name.trim().replace(/^#/, '')}`
      : typeof n.metadata?.chat_title === 'string'
        ? n.metadata.chat_title.trim()
        : '';
  const explicitLabel =
    (typeof n.metadata?.task_title === 'string' ? n.metadata.task_title.trim() : '') ||
    (typeof n.metadata?.entity_title === 'string' ? n.metadata.entity_title.trim() : '') ||
    chatTarget;
  const label = explicitLabel || fallbackTitleFromMessage(message, tp);

  const actor = typeof n.metadata?.actor_name === 'string' && n.metadata.actor_name.trim()
    ? n.metadata.actor_name.trim()
    : '';

  const subtask = isSubtaskEntity(n);
  const itemKind = subtask ? 'subtask' : 'công việc';
  const contextPhrase = parentContextPhrase(n);

  const commentPreview =
    (typeof n.metadata?.comment_preview === 'string' ? n.metadata.comment_preview.trim() : '') ||
    (typeof n.metadata?.comment_body === 'string' ? n.metadata.comment_body.trim() : '');
  const updateDetail =
    typeof n.metadata?.update_detail === 'string' ? n.metadata.update_detail.trim() : '';

  let action = ({
    task_assigned: contextPhrase ? `đã giao ${itemKind} ${contextPhrase} cho bạn` : `đã giao ${itemKind} cho bạn`,
    task_created: contextPhrase ? `đã tạo ${itemKind} ${contextPhrase} cho bạn` : `đã tạo ${itemKind} mới cho bạn`,
    task_updated: updateDetail ? `đã cập nhật ${truncateWithEllipsis(updateDetail, 95)}` : `đã cập nhật ${itemKind}`,
    task_completed: contextPhrase ? `đã hoàn thành ${itemKind} ${contextPhrase}` : `đã hoàn thành ${itemKind}`,
    task_comment: commentPreview
      ? `đã bình luận: "${truncateWithEllipsis(commentPreview, 95)}"`
      : contextPhrase
        ? `đã bình luận ${contextPhrase}`
        : 'đã bình luận',
    campaign_comment: commentPreview
      ? `đã bình luận: "${truncateWithEllipsis(commentPreview, 95)}"`
      : 'đã bình luận trong chiến dịch',
    project_comment: commentPreview
      ? `đã bình luận: "${truncateWithEllipsis(commentPreview, 95)}"`
      : 'đã bình luận trong dự án',
    project_assigned: 'đã giao bạn phụ trách dự án',
    campaign_assigned: 'đã giao bạn phụ trách chiến dịch',
    weekly_report: 'đã cập nhật báo cáo tuần',
    chat_dm: 'đã nhắn tin riêng cho bạn',
    chat_channel: 'đã gửi tin nhắn mới',
    chat_mention: 'đã nhắc tên bạn trong kênh Chat',
    chat_post: 'đã đăng bài mới trong kênh',
    push_test: 'Thiết bị đã kết nối thông báo. Bấm để mở Dashboard.',
  } as Record<string, string>)[tp];

  if (!action && (tp === 'comment' || tp === 'mention' || tp === 'task_mention')) {
    action = commentPreview
      ? `đã bình luận: "${truncateWithEllipsis(commentPreview, 95)}"`
      : contextPhrase
        ? `đã bình luận ${contextPhrase}`
        : 'đã bình luận';
  }

  const prefix = scopePrefix(n);
  const title = label
    ? `${prefix} ${label}`.slice(0, 120)
    : `${prefix} Thông báo mới`.slice(0, 120);

  let body = message;
  if (tp === 'push_test') {
    body = action;
  } else if (tp.startsWith('chat_') && !message.startsWith(actor || '__')) {
    body = message;
  } else if (label && actor && action) {
    body = `${actor} ${action}`;
  } else if (actor && action) {
    body = `${actor} ${action}`;
  } else if (label) {
    const colonIdx = message.indexOf(':');
    if (colonIdx > 0 && message.slice(colonIdx + 1).trim() === label) {
      body = message.slice(0, colonIdx).trim() || message;
    } else {
      body = message.replace(label, '').replace(/[:·\s]+$/, '').trim() || message;
    }
  }

  return {
    title,
    body: truncateWithEllipsis(body, 200),
    tag: `notification-${n.id}`,
    notificationId: n.id,
    url: notificationLink(n.entity_type, n.entity_id, n.metadata) || '/home',
  };
}
