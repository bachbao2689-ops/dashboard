import type { NotificationItem } from '../store/notificationStore';

export interface ActivityLogRecord {
  id: string;
  user_id: number;
  action: string;
  entity_type: string;
  entity_id: string;
  old_value?: Record<string, any> | null;
  new_value?: Record<string, any> | null;
  metadata?: Record<string, any> | null;
  created_at: string;
}

export interface ResolvedEntityInfo {
  id: string;
  kind: 'task' | 'project' | 'campaign' | 'project_subtask' | 'campaign_subtask';
  title: string;
  ref?: string | null;
  status?: string | null;
  workflow_status?: string | null;
  priority?: string | null;
  due_date?: string | null;
  start_date?: string | null;
  assignee_id?: number | null;
  parent_kind?: 'project' | 'campaign' | null;
  parent_id?: string | null;
  parent_title?: string | null;
}

export interface ActivityLookupContext {
  users: Map<string, string>;
  entities: Map<string, ResolvedEntityInfo>;
  activityByEntity: Map<string, ActivityLogRecord[]>;
}

export type DetailChipTone = 'emerald' | 'blue' | 'amber' | 'rose' | 'violet' | 'slate';

export interface DetailChip {
  label: string;
  from?: string;
  to: string;
  tone: DetailChipTone;
}

export interface FormattedActivityDetail {
  isNoise: boolean;
  actionKey: 'done' | 'create' | 'comment' | 'note' | 'status' | 'deadline' | 'checklist' | 'edit';
  actionLabel: string;
  entityKindLabel: string;
  entityTone: 'task' | 'project' | 'campaign' | 'other';
  entityTitle: string;
  taskRef: string | null;
  parentLabel: string | null;
  chips: DetailChip[];
  excerpt: string | null;
  summaryText: string | null;
}

export interface FormattedNotificationDetail {
  smartTitle: string;
  taskRef: string | null;
  parentLabel: string | null;
  chips: DetailChip[];
  excerpt: string | null;
}

const STATUS_LABELS_VI: Record<string, string> = {
  todo: 'Cần làm',
  to_do: 'Cần làm',
  backlog: 'Backlog',
  draft: 'Nháp',
  planned: 'Lên kế hoạch',
  planning: 'Lên kế hoạch',
  scoping: 'Khảo sát',
  in_progress: 'Đang thực hiện',
  active: 'Đang chạy',
  in_review: 'Chờ duyệt',
  in_qa: 'Chờ duyệt',
  pending_approval: 'Chờ duyệt',
  paused: 'Tạm dừng',
  on_hold: 'Tạm dừng',
  done: 'Hoàn thành',
  complete: 'Hoàn thành',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
  canceled: 'Đã hủy',
  rejected: 'Từ chối',
};

const STATUS_LABELS_EN: Record<string, string> = {
  todo: 'To Do',
  to_do: 'To Do',
  backlog: 'Backlog',
  draft: 'Draft',
  planned: 'Planning',
  planning: 'Planning',
  scoping: 'Scoping',
  in_progress: 'In Progress',
  active: 'Active',
  in_review: 'In Review',
  in_qa: 'In Review',
  pending_approval: 'Pending Approval',
  paused: 'On Hold',
  on_hold: 'On Hold',
  done: 'Completed',
  complete: 'Completed',
  completed: 'Completed',
  cancelled: 'Canceled',
  canceled: 'Canceled',
  rejected: 'Rejected',
};

const PRIORITY_LABELS_VI: Record<string, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
  urgent: 'Khẩn cấp',
};

const PRIORITY_LABELS_EN: Record<string, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

export function formatStatusLabel(raw: unknown, lang: 'vi' | 'en' = 'vi'): string {
  const key = String(raw || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!key) return '—';
  const map = lang === 'en' ? STATUS_LABELS_EN : STATUS_LABELS_VI;
  return map[key] || String(raw);
}

export function formatPriorityLabel(raw: unknown, lang: 'vi' | 'en' = 'vi'): string {
  const key = String(raw || '').trim().toLowerCase();
  if (!key) return '—';
  const map = lang === 'en' ? PRIORITY_LABELS_EN : PRIORITY_LABELS_VI;
  return map[key] || String(raw);
}

export function formatShortDateVN(raw: unknown): string {
  if (!raw) return '—';
  const s = String(raw).trim().slice(0, 10);
  const parts = s.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return s;
}

function isUuidLike(v: unknown): boolean {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}/i.test(v.trim());
}

function truncateText(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function statusTone(raw: unknown): DetailChipTone {
  const k = String(raw || '').toLowerCase();
  if (['done', 'complete', 'completed'].includes(k)) return 'emerald';
  if (['in_progress', 'active'].includes(k)) return 'blue';
  if (['in_review', 'in_qa', 'pending_approval', 'paused', 'on_hold'].includes(k)) return 'amber';
  if (['cancelled', 'canceled', 'rejected'].includes(k)) return 'rose';
  return 'slate';
}

function priorityTone(raw: unknown): DetailChipTone {
  const k = String(raw || '').toLowerCase();
  if (k === 'urgent' || k === 'high') return 'rose';
  if (k === 'medium') return 'amber';
  return 'slate';
}

function entityToneOf(entityType: string): 'task' | 'project' | 'campaign' | 'other' {
  if (entityType === 'project' || entityType === 'project_subtask') return 'project';
  if (entityType === 'campaign' || entityType === 'campaign_subtask') return 'campaign';
  if (entityType === 'task') return 'task';
  return 'other';
}

function entityKindText(entityType: string, lang: 'vi' | 'en'): string {
  if (entityType === 'project') return lang === 'en' ? 'Project' : 'Dự án';
  if (entityType === 'campaign') return lang === 'en' ? 'Campaign' : 'Chiến dịch';
  if (entityType === 'project_subtask') return lang === 'en' ? 'Project Task' : 'Task dự án';
  if (entityType === 'campaign_subtask') return lang === 'en' ? 'Campaign Task' : 'Task chiến dịch';
  if (entityType === 'task') return 'Task';
  return lang === 'en' ? 'Item' : 'Mục';
}

function resolveParentLabel(
  parentKind: string | null | undefined,
  parentId: string | null | undefined,
  entity: ResolvedEntityInfo | undefined,
  lookups: ActivityLookupContext,
  selfTitle: string,
  lang: 'vi' | 'en',
): string | null {
  const pk = parentKind || entity?.parent_kind;
  const pid = parentId || entity?.parent_id;
  let pname = entity?.parent_title || null;
  if (!pname && pid) {
    pname = lookups.entities.get(pid)?.title || null;
  }
  if (!pname || pname.trim().toLowerCase() === selfTitle.trim().toLowerCase()) return null;
  const prefix =
    pk === 'campaign'
      ? lang === 'en'
        ? 'Campaign'
        : 'Chiến dịch'
      : lang === 'en'
        ? 'Project'
        : 'Dự án';
  return `${prefix}: ${truncateText(pname, 46)}`;
}

function buildDiffChips(
  oldVal: Record<string, any> | null | undefined,
  newVal: Record<string, any> | null | undefined,
  changedFields: string[],
  lookups: ActivityLookupContext,
  lang: 'vi' | 'en',
): DetailChip[] {
  const chips: DetailChip[] = [];
  const o = oldVal || {};
  const n = newVal || {};
  const fields =
    changedFields.length > 0
      ? changedFields
      : Array.from(new Set([...Object.keys(o), ...Object.keys(n)]));

  // Deduplicate status + workflow_status into a single human-readable status diff
  const hasStatus = fields.includes('status') && o.status !== n.status && (o.status !== undefined || n.status !== undefined);
  const hasWfStatus =
    fields.includes('workflow_status') &&
    o.workflow_status !== n.workflow_status &&
    (o.workflow_status !== undefined || n.workflow_status !== undefined);

  if (hasWfStatus || hasStatus) {
    const rawOld = hasWfStatus ? o.workflow_status : o.status;
    const rawNew = hasWfStatus ? n.workflow_status : n.status;
    const oldLbl = formatStatusLabel(rawOld, lang);
    const newLbl = formatStatusLabel(rawNew, lang);
    if (oldLbl !== newLbl) {
      chips.push({
        label: lang === 'en' ? 'Status' : 'Trạng thái',
        from: rawOld ? oldLbl : undefined,
        to: newLbl,
        tone: statusTone(rawNew),
      });
    }
  }

  if (fields.includes('due_date') && o.due_date !== n.due_date) {
    chips.push({
      label: lang === 'en' ? 'Due' : 'Hạn',
      from: o.due_date ? formatShortDateVN(o.due_date) : undefined,
      to: n.due_date ? formatShortDateVN(n.due_date) : lang === 'en' ? 'Cleared' : 'Bỏ hạn',
      tone: 'amber',
    });
  }

  if (fields.includes('start_date') && o.start_date !== n.start_date) {
    chips.push({
      label: lang === 'en' ? 'Start' : 'Bắt đầu',
      from: o.start_date ? formatShortDateVN(o.start_date) : undefined,
      to: n.start_date ? formatShortDateVN(n.start_date) : '—',
      tone: 'slate',
    });
  }

  if (fields.includes('priority') && o.priority !== n.priority) {
    chips.push({
      label: lang === 'en' ? 'Priority' : 'Ưu tiên',
      from: o.priority ? formatPriorityLabel(o.priority, lang) : undefined,
      to: formatPriorityLabel(n.priority, lang),
      tone: priorityTone(n.priority),
    });
  }

  if (fields.includes('assignee_id') && String(o.assignee_id ?? '') !== String(n.assignee_id ?? '')) {
    const oldName = o.assignee_id ? lookups.users.get(String(o.assignee_id)) || `#${o.assignee_id}` : undefined;
    const newName = n.assignee_id
      ? lookups.users.get(String(n.assignee_id)) || `#${n.assignee_id}`
      : lang === 'en'
        ? 'Unassigned'
        : 'Chưa giao';
    chips.push({
      label: 'PIC',
      from: oldName,
      to: newName,
      tone: 'blue',
    });
  }

  if (fields.includes('title') && o.title && n.title && o.title !== n.title) {
    chips.push({
      label: lang === 'en' ? 'Renamed' : 'Đổi tên',
      to: truncateText(String(n.title), 32),
      tone: 'violet',
    });
  }

  if (fields.includes('workflow_phase_id') && o.workflow_phase_id !== n.workflow_phase_id) {
    chips.push({
      label: lang === 'en' ? 'Phase' : 'Chặng',
      to: n.workflow_phase_id
        ? lang === 'en'
          ? 'Moved phase'
          : 'Đã chuyển chặng'
        : lang === 'en'
          ? 'Removed from phase'
          : 'Gỡ khỏi chặng',
      tone: 'violet',
    });
  }

  if (fields.includes('description') && o.description !== n.description && chips.length < 3) {
    chips.push({
      label: lang === 'en' ? 'Description' : 'Mô tả',
      to: lang === 'en' ? 'Updated' : 'Đã chỉnh sửa',
      tone: 'slate',
    });
  }

  return chips.slice(0, 3);
}

export function formatActivityDetail(
  item: ActivityLogRecord,
  lookups: ActivityLookupContext,
  lang: 'vi' | 'en' = 'vi',
): FormattedActivityDetail {
  const meta = item.metadata || {};
  const entity = lookups.entities.get(item.entity_id);
  const act = (item.action || '').toLowerCase();

  // Filter silent internal sync records with zero user-facing changes
  const isNoise =
    act === 'details_updated' &&
    Boolean(meta.is_internal_detail_sync) &&
    !meta.quantity &&
    (!Array.isArray(meta.checklist_items) || meta.checklist_items.length === 0);

  const rawTitle =
    (!isUuidLike(meta.task_title) && meta.task_title) ||
    (!isUuidLike(meta.name) && meta.name) ||
    (entity?.title && !isUuidLike(entity.title) ? entity.title : '') ||
    (!isUuidLike(meta.title) && !String(meta.title || '').includes(' đã ') ? meta.title : '') ||
    (!isUuidLike(item.new_value?.title) && item.new_value?.title) ||
    entityKindText(item.entity_type, lang);

  const entityTitle = String(rawTitle || entityKindText(item.entity_type, lang));
  const taskRef = (meta.task_ref || entity?.ref || null) as string | null;
  const parentLabel = resolveParentLabel(
    item.new_value?.campaign_id ? 'campaign' : item.new_value?.project_id ? 'project' : null,
    item.new_value?.campaign_id || item.new_value?.project_id || null,
    entity,
    lookups,
    entityTitle,
    lang,
  );

  const entityTone = entityToneOf(item.entity_type);
  const entityKindLabel = entityKindText(item.entity_type, lang);

  const chips: DetailChip[] = [];
  let excerpt: string | null = null;
  let summaryText: string | null = null;
  let actionKey: FormattedActivityDetail['actionKey'] = 'edit';
  let actionLabel = lang === 'en' ? 'Updated' : 'Cập nhật';
  const kindLower = entityKindLabel.toLowerCase();

  if (act === 'entity_note') {
    actionKey = 'note';
    actionLabel = lang === 'en' ? 'Note' : 'Ghi chú';
    summaryText = lang === 'en'
      ? `Added an internal note on this ${kindLower}.`
      : `Đã thêm ghi chú nội bộ cho ${kindLower} này.`;
    if (meta.note) {
      excerpt = `"${truncateText(String(meta.note), 64)}"`;
    }
  } else if (act === 'comment') {
    actionKey = 'comment';
    actionLabel = lang === 'en' ? 'Comment' : 'Bình luận';
    summaryText = lang === 'en'
      ? `Posted a new comment on this ${kindLower}.`
      : `Đã bình luận mới trong ${kindLower} này.`;
    if (meta.body) {
      excerpt = `"${truncateText(String(meta.body), 64)}"`;
    }
  } else if (act === 'deadline_extended') {
    actionKey = 'deadline';
    actionLabel = lang === 'en' ? 'Extended' : 'Gia hạn';
    const fromD = item.old_value?.due_date || meta.old_due_date;
    const toD = item.new_value?.due_date || meta.new_due_date;
    const fromStr = fromD ? formatShortDateVN(fromD) : (lang === 'en' ? 'unset' : 'chưa đặt');
    const toStr = formatShortDateVN(toD);
    summaryText = lang === 'en'
      ? `Extended due date from ${fromStr} to ${toStr}.`
      : `Đã gia hạn hạn chót từ ${fromStr} sang ${toStr}.`;
    chips.push({
      label: lang === 'en' ? 'Due' : 'Hạn',
      from: fromD ? formatShortDateVN(fromD) : undefined,
      to: toStr,
      tone: 'amber',
    });
    if (meta.reason) excerpt = truncateText(String(meta.reason), 64);
  } else if (act === 'subtask_item_added' || act === 'subtask_item_toggled' || act === 'subtask_item_deleted') {
    actionKey = act === 'subtask_item_toggled' && meta.completed ? 'done' : 'checklist';
    actionLabel =
      act === 'subtask_item_added'
        ? lang === 'en'
          ? 'Added item'
          : 'Thêm đầu việc'
        : act === 'subtask_item_deleted'
          ? lang === 'en'
            ? 'Removed item'
            : 'Xóa đầu việc'
          : meta.completed
            ? lang === 'en'
              ? 'Checked'
              : 'Xong đầu việc'
            : lang === 'en'
              ? 'Unchecked'
              : 'Mở lại đầu việc';
    const itemName = meta.item_title ? ` "${truncateText(String(meta.item_title), 48)}"` : '';
    summaryText =
      act === 'subtask_item_added'
        ? lang === 'en' ? `Added subtask item${itemName}.` : `Đã thêm subtask con${itemName}.`
        : act === 'subtask_item_deleted'
          ? lang === 'en' ? `Removed subtask item${itemName}.` : `Đã xóa subtask con${itemName}.`
          : meta.completed
            ? lang === 'en' ? `Completed subtask item${itemName}.` : `Đã đánh dấu hoàn thành subtask con${itemName}.`
            : lang === 'en' ? `Reopened subtask item${itemName}.` : `Đã mở lại subtask con${itemName}.`;
    if (meta.item_title) {
      excerpt = `${lang === 'en' ? 'Item' : 'Đầu việc'}: "${truncateText(String(meta.item_title), 52)}"`;
    }
    if (meta.due_date) {
      chips.push({ label: lang === 'en' ? 'Due' : 'Hạn', to: formatShortDateVN(meta.due_date), tone: 'amber' });
    }
  } else if (act === 'phase_permission_updated') {
    actionKey = 'edit';
    actionLabel = lang === 'en' ? 'Phase mode' : 'Cài đặt chặng';
    const enabled = Boolean(meta.allow_phase_creation);
    summaryText = lang === 'en'
      ? `${enabled ? 'Enabled' : 'Disabled'} phase splitting mode for this ${kindLower}.`
      : `Đã ${enabled ? 'bật' : 'tắt'} chế độ chia giai đoạn (Phases) cho ${kindLower} này.`;
    chips.push({
      label: 'Phase',
      to: enabled
        ? lang === 'en'
          ? 'Enabled'
          : 'Bật tạo chặng'
        : lang === 'en'
          ? 'Disabled'
          : 'Tắt tạo chặng',
      tone: enabled ? 'emerald' : 'slate',
    });
  } else if (act === 'task_created' || act === 'created' || act === 'creation_details') {
    actionKey = 'create';
    actionLabel = lang === 'en' ? 'Created' : 'Tạo mới';
    const nv = item.new_value || {};
    const picId = nv.assignee_id ?? meta.primary_owner_id;
    const picName = picId ? lookups.users.get(String(picId)) : undefined;
    if (picName) chips.push({ label: 'PIC', to: picName, tone: 'blue' });
    if (nv.due_date) {
      chips.push({ label: lang === 'en' ? 'Due' : 'Hạn', to: formatShortDateVN(nv.due_date), tone: 'amber' });
    }
    if (nv.priority) {
      chips.push({
        label: lang === 'en' ? 'Priority' : 'Ưu tiên',
        to: formatPriorityLabel(nv.priority, lang),
        tone: priorityTone(nv.priority),
      });
    }
    summaryText = lang === 'en'
      ? `Created new ${kindLower}${picName ? ` and assigned ${picName} as PIC` : ''}${nv.due_date ? `, due ${formatShortDateVN(nv.due_date)}` : ''}.`
      : `Đã tạo mới ${kindLower}${picName ? ` và giao ${picName} phụ trách chính` : ''}${nv.due_date ? `, hạn chót ${formatShortDateVN(nv.due_date)}` : ''}.`;
  } else if (act === 'weekly_report' || act === 'checklist_weekly_report') {
    actionKey = 'comment';
    actionLabel = lang === 'en' ? 'Report' : 'Báo cáo tuần';
    summaryText = lang === 'en'
      ? `Submitted a weekly progress report for this ${kindLower}.`
      : `Đã gửi báo cáo tiến độ tuần cho ${kindLower} này.`;
    if (meta.body) excerpt = `"${truncateText(String(meta.body), 64)}"`;
  } else if (act === 'details_updated') {
    actionKey = 'edit';
    actionLabel = lang === 'en' ? 'Details' : 'Cập nhật chi tiết';
    const parts: string[] = [];
    if (typeof meta.quantity === 'number' && meta.quantity > 0) {
      chips.push({ label: lang === 'en' ? 'Qty' : 'Số lượng', to: String(meta.quantity), tone: 'blue' });
      parts.push(lang === 'en' ? `quantity ${meta.quantity}` : `số lượng ${meta.quantity}`);
    }
    if (Array.isArray(meta.checklist_items) && meta.checklist_items.length > 0) {
      const doneCnt = meta.checklist_items.filter((x: any) => x?.completed).length;
      chips.push({
        label: 'Checklist',
        to: `${doneCnt}/${meta.checklist_items.length}`,
        tone: doneCnt === meta.checklist_items.length ? 'emerald' : 'slate',
      });
      parts.push(lang === 'en' ? `checklist ${doneCnt}/${meta.checklist_items.length}` : `tiến độ checklist ${doneCnt}/${meta.checklist_items.length}`);
    }
    summaryText = lang === 'en'
      ? `Updated ${kindLower} details${parts.length ? ` (${parts.join(', ')})` : ''}.`
      : `Đã cập nhật chi tiết ${kindLower}${parts.length ? ` (${parts.join(', ')})` : ''}.`;
  } else {
    // task_updated / project_updated / campaign_updated / generic
    const changedFields = Array.isArray(meta.changed_fields) ? (meta.changed_fields as string[]) : [];
    const diffChips = buildDiffChips(item.old_value, item.new_value, changedFields, lookups, lang);
    chips.push(...diffChips);

    const newSt = String(item.new_value?.workflow_status || item.new_value?.status || '').toLowerCase();
    if (act.includes('complete') || act.includes('done') || ['done', 'complete', 'completed'].includes(newSt)) {
      actionKey = 'done';
      actionLabel = lang === 'en' ? 'Completed' : 'Hoàn thành';
      summaryText = lang === 'en'
        ? `Marked this ${kindLower} as completed.`
        : `Đã đánh dấu hoàn thành ${kindLower} này.`;
    } else if (diffChips.length === 1 && (diffChips[0].label === 'Trạng thái' || diffChips[0].label === 'Status')) {
      actionKey = 'status';
      actionLabel = lang === 'en' ? 'Status' : 'Đổi trạng thái';
      summaryText = lang === 'en'
        ? `Changed status${diffChips[0].from ? ` from ${diffChips[0].from}` : ''} to ${diffChips[0].to}.`
        : `Đã đổi trạng thái${diffChips[0].from ? ` từ ${diffChips[0].from}` : ''} sang ${diffChips[0].to}.`;
    } else if (diffChips.length === 1 && (diffChips[0].label === 'Hạn' || diffChips[0].label === 'Due')) {
      actionKey = 'deadline';
      actionLabel = lang === 'en' ? 'Due date' : 'Đổi hạn';
      summaryText = lang === 'en'
        ? `Updated due date${diffChips[0].from ? ` from ${diffChips[0].from}` : ''} to ${diffChips[0].to}.`
        : `Đã đổi hạn chót${diffChips[0].from ? ` từ ${diffChips[0].from}` : ''} sang ${diffChips[0].to}.`;
    } else if (diffChips.length > 0) {
      const desc = diffChips.map((c) => `${c.label}: ${c.from ? `${c.from} → ` : ''}${c.to}`).join('; ');
      summaryText = lang === 'en'
        ? `Updated ${kindLower} (${desc}).`
        : `Đã cập nhật ${kindLower} (${desc}).`;
    } else {
      summaryText = lang === 'en'
        ? `Updated information for this ${kindLower}.`
        : `Đã cập nhật thông tin cho ${kindLower} này.`;
    }
  }

  return {
    isNoise,
    actionKey,
    actionLabel,
    entityKindLabel,
    entityTone,
    entityTitle,
    taskRef,
    parentLabel,
    chips: chips.slice(0, 3),
    excerpt,
    summaryText,
  };
}

export function matchActivityForNotification(
  notification: NotificationItem,
  lookups: ActivityLookupContext,
): ActivityLogRecord | null {
  if (!notification.entity_id) return null;
  const list = lookups.activityByEntity.get(notification.entity_id);
  if (!list || list.length === 0) return null;

  const notifTime = new Date(notification.created_at).getTime();
  if (Number.isNaN(notifTime)) return null;
  const actorId = notification.metadata?.actor_id;

  let best: ActivityLogRecord | null = null;
  let bestDelta = Infinity;
  for (const row of list) {
    if (row.action === 'details_updated' && row.metadata?.is_internal_detail_sync) continue;
    if (actorId != null && Number(row.user_id) !== Number(actorId)) continue;
    const rowTime = new Date(row.created_at).getTime();
    const delta = Math.abs(rowTime - notifTime);
    if (delta <= 25_000 && delta < bestDelta) {
      bestDelta = delta;
      best = row;
    }
  }
  return best;
}

export function formatNotificationDetail(
  notification: NotificationItem,
  lookups: ActivityLookupContext,
  lang: 'vi' | 'en' = 'vi',
): FormattedNotificationDetail {
  const meta = notification.metadata || {};
  const entity = notification.entity_id ? lookups.entities.get(notification.entity_id) : undefined;
  const matchedActivity = matchActivityForNotification(notification, lookups);

  const taskRef = (meta.task_ref || entity?.ref || null) as string | null;
  const selfTitle = String(meta.task_title || entity?.title || '');
  const parentLabel = resolveParentLabel(
    meta.parent_kind,
    meta.parent_id,
    entity,
    lookups,
    selfTitle,
    lang,
  );

  let smartTitle = notification.title;
  const chips: DetailChip[] = [];
  let excerpt: string | null = null;

  if (matchedActivity) {
    const formatted = formatActivityDetail(matchedActivity, lookups, lang);
    chips.push(...formatted.chips);
    excerpt = formatted.excerpt;

    // Sharpen generic "Cập nhật task" title when exact single-field change is known
    if (notification.type === 'task_updated') {
      if (formatted.actionKey === 'status') {
        smartTitle = lang === 'en' ? 'Task status changed' : 'Đổi trạng thái công việc';
      } else if (formatted.actionKey === 'deadline') {
        smartTitle = lang === 'en' ? 'Task deadline changed' : 'Thay đổi hạn công việc';
      } else if (formatted.chips.length === 1 && formatted.chips[0].label === 'Ưu tiên') {
        smartTitle = lang === 'en' ? 'Task priority changed' : 'Đổi mức ưu tiên';
      } else if (formatted.chips.length === 1 && formatted.chips[0].label === 'PIC') {
        smartTitle = lang === 'en' ? 'Task assignee changed' : 'Đổi người phụ trách';
      }
    }
  }

  // Fallback contextual metadata from current entity snapshot when no activity_log diff exists
  // (e.g. campaign_updated / project_updated / task_assigned / phase_completed)
  if (chips.length === 0 && entity) {
    const rawSt = entity.workflow_status || entity.status;
    if (rawSt) {
      chips.push({
        label: lang === 'en' ? 'Status' : 'Trạng thái',
        to: formatStatusLabel(rawSt, lang),
        tone: statusTone(rawSt),
      });
    }
    if (entity.due_date) {
      chips.push({
        label: lang === 'en' ? 'Due' : 'Hạn',
        to: formatShortDateVN(entity.due_date),
        tone: 'amber',
      });
    }
    if (entity.priority && chips.length < 3) {
      chips.push({
        label: lang === 'en' ? 'Priority' : 'Ưu tiên',
        to: formatPriorityLabel(entity.priority, lang),
        tone: priorityTone(entity.priority),
      });
    }
  }

  return {
    smartTitle,
    taskRef,
    parentLabel,
    chips: chips.slice(0, 3),
    excerpt,
  };
}
