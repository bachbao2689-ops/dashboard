import {notificationLink} from './notificationLink.ts';

export const PUSH_TITLE = 'Phuc Sinh Consumers';

function scopePrefix(n: {type?: string; entity_type?: string | null; metadata?: Record<string, unknown> | null}): string {
  const et = String(n.entity_type || '').toLowerCase();
  const pk = String(n.metadata?.parent_kind || '').toLowerCase();
  const tp = String(n.type || '').toLowerCase();
  if (et.includes('campaign') || pk === 'campaign' || tp === 'campaign_assigned' || Boolean(n.metadata?.campaign)) return '[Campaign]';
  if (et.includes('project') || pk === 'project' || tp === 'project_assigned' || Boolean(n.metadata?.project)) return '[Project]';
  if (tp === 'weekly_report' || et === 'report') return '[Báo cáo]';
  if (et.includes('borrow') || et.includes('asset') || tp.includes('borrow')) return '[Thiết bị]';
  if (et.includes('chat') || tp.startsWith('chat_')) return '[Chat]';
  if (tp === 'push_test') return '[Hệ thống]';
  return '[Task]';
}

export function notificationPayload(n: {id: string; type?: string; message?: string; entity_type?: string | null; entity_id?: string | null; metadata?: Record<string, unknown> | null}) {
  const chatTarget =
    typeof n.metadata?.channel_name === 'string' && n.metadata.channel_name.trim()
      ? `#${n.metadata.channel_name.trim().replace(/^#/, '')}`
      : typeof n.metadata?.chat_title === 'string'
        ? n.metadata.chat_title.trim()
        : '';
  const label = (typeof n.metadata?.task_title === 'string' ? n.metadata.task_title.trim() : '') || chatTarget;
  const message = String(n.message || 'Bạn có thông báo mới.').trim();
  const actor = typeof n.metadata?.actor_name === 'string' ? n.metadata.actor_name : 'Một thành viên';
  const action = ({
    task_assigned: 'đã giao công việc cho bạn',
    task_created: 'đã tạo công việc mới',
    task_updated: 'đã cập nhật công việc',
    task_completed: 'đã hoàn thành công việc',
    task_comment: 'đã bình luận',
    project_assigned: 'đã giao bạn phụ trách dự án',
    campaign_assigned: 'đã giao bạn phụ trách chiến dịch',
    weekly_report: 'đã cập nhật báo cáo',
    chat_dm: 'đã nhắn tin riêng cho bạn',
    chat_channel: 'đã gửi tin nhắn mới',
    chat_mention: 'đã nhắc tên bạn trong kênh Chat',
    chat_post: 'đã đăng bài mới trong kênh',
  } as Record<string, string>)[n.type || ''];

  const prefix = scopePrefix(n);
  const title = label ? `${prefix} ${label}`.slice(0, 120) : PUSH_TITLE;
  const body = label
    ? (action ? `${actor} ${action}` : message.replace(label, '').replace(/[:·\s]+$/, '') || message)
    : message;

  return {
    title,
    body: body.slice(0, 240),
    tag: `notification-${n.id}`,
    notificationId: n.id,
    url: notificationLink(n.entity_type, n.entity_id, n.metadata) || '/home',
  };
}
