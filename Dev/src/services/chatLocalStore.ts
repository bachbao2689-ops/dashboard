export type PostCategory = 'Thông báo' | 'Cập nhật' | 'Ý tưởng' | 'Thảo luận';

export interface ChatThreadReply {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string | null;
  body: string;
  createdAt: string;
  editedAt?: string | null;
  reactions?: Record<string, string[]>;
}

export interface ChatMessageItem {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string | null;
  mode: 'message' | 'post';
  postTitle?: string;
  postCategory?: PostCategory;
  body: string;
  createdAt: string;
  editedAt?: string | null;
  scheduledFor?: string;
  replyTo?: { id: string; authorName: string; body: string } | null;
  pinned?: boolean;
  reactions?: Record<string, string[]>;
  replies?: ChatThreadReply[];
}

export interface BubblePosition {
  x: number;
  y: number;
}

const BUBBLE_MODE_KEY = 'kcoffee_chat_bubble_mode_v1';
const OPEN_MINI_DMS_KEY = 'kcoffee_chat_open_mini_dms_v1';
const BUBBLE_POS_KEY = 'kcoffee_chat_bubble_pos_v1';
const PRIVACY_BLUR_KEY = 'kcoffee_chat_privacy_blur_v1';

export const CHAT_BUBBLE_SYNC_EVENT = 'kcoffee:chat-bubble-sync';

export function readBubbleMode(): boolean {
  try {
    return localStorage.getItem(BUBBLE_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeBubbleMode(enabled: boolean): void {
  try {
    localStorage.setItem(BUBBLE_MODE_KEY, enabled ? '1' : '0');
    queueMicrotask(() => window.dispatchEvent(new CustomEvent(CHAT_BUBBLE_SYNC_EVENT)));
  } catch {
    // ignore
  }
}

export function readOpenMiniDms(): string[] {
  try {
    const raw = localStorage.getItem(OPEN_MINI_DMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function writeOpenMiniDms(ids: string[]): void {
  try {
    const dedup = Array.from(new Set(ids.map(String))).slice(-3);
    localStorage.setItem(OPEN_MINI_DMS_KEY, JSON.stringify(dedup));
    queueMicrotask(() => window.dispatchEvent(new CustomEvent(CHAT_BUBBLE_SYNC_EVENT)));
  } catch {
    // ignore
  }
}

export function openMiniDm(userId: string): string[] {
  const id = String(userId);
  const current = readOpenMiniDms().filter((x) => x !== id);
  const next = [...current, id].slice(-3);
  writeOpenMiniDms(next);
  return next;
}

export function closeMiniDm(userId: string): string[] {
  const id = String(userId);
  const next = readOpenMiniDms().filter((x) => x !== id);
  writeOpenMiniDms(next);
  return next;
}

export function readBubblePosition(): BubblePosition | null {
  try {
    const raw = localStorage.getItem(BUBBLE_POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
      return { x: parsed.x, y: parsed.y };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeBubblePosition(pos: BubblePosition): void {
  try {
    localStorage.setItem(BUBBLE_POS_KEY, JSON.stringify(pos));
  } catch {
    // ignore
  }
}

export function readPrivacyBlur(): boolean {
  try {
    return localStorage.getItem(PRIVACY_BLUR_KEY) === '1';
  } catch {
    return false;
  }
}

export function writePrivacyBlur(enabled: boolean): void {
  try {
    localStorage.setItem(PRIVACY_BLUR_KEY, enabled ? '1' : '0');
    queueMicrotask(() => window.dispatchEvent(new CustomEvent(CHAT_BUBBLE_SYNC_EVENT)));
  } catch {
    // ignore
  }
}


const CHAT_READ_AT_PREFIX = 'kcoffee_chat_read_at_v1:';

export function readChatReadAtMap(actorId?: string | number | null): Record<string, string> {
  if (!actorId) return {};
  try {
    const raw = localStorage.getItem(CHAT_READ_AT_PREFIX + String(actorId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function markChatThreadRead(
  actorId: string | number | null | undefined,
  threadKey: string,
  atIso?: string,
): void {
  if (!actorId || !threadKey) return;
  try {
    const map = readChatReadAtMap(actorId);
    const nextIso = atIso || new Date().toISOString();
    if (map[threadKey] && map[threadKey] >= nextIso) return;
    map[threadKey] = nextIso;
    localStorage.setItem(CHAT_READ_AT_PREFIX + String(actorId), JSON.stringify(map));
    queueMicrotask(() => window.dispatchEvent(new Event('kcoffee:chat-sync')));
  } catch {
    // ignore storage write errors
  }
}
