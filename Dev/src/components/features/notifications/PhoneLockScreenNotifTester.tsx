import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { X, Smartphone, Trash2, Sparkles, Bell, Lock, Sun, Moon, ChevronDown, Edit3, RotateCcw, MessageSquare } from '../../common/icons';
import { useTranslation } from '../../../i18n/translations';

interface PhoneLockScreenNotifTesterProps {
  isOpen: boolean;
  onClose: () => void;
}

type PushEventKey =
  | 'task_created'
  | 'task_assigned'
  | 'campaign_subtask'
  | 'task_comment'
  | 'task_completed'
  | 'task_updated'
  | 'project_assigned'
  | 'campaign_assigned'
  | 'weekly_report'
  | 'borrow_request'
  | 'chat_dm'
  | 'chat_channel'
  | 'push_test';

interface PushPreset {
  key: PushEventKey;
  labelVi: string;
  labelEn: string;
  title: string;
  body: string;
  tag: string;
  url: string;
}

interface LockScreenItem {
  uid: string;
  preset: PushPreset;
  arrivedLabel: string;
}

const PUSH_TITLE = 'Phuc Sinh Consumers';
const PUSH_ICON = '/pwa-192.png';
const CUSTOM_TEMPLATE_STORAGE_KEY = 'kcoffee_phone_notif_templates_v2';

function renderTaggedTitle(text: string) {
  const match = text.match(/^(\[[^\]]+\])\s*(.*)$/);
  if (!match) return <span className="font-semibold">{text}</span>;
  return (
    <>
      <span className="font-extrabold">{match[1]}</span>
      {match[2] ? <span className="font-semibold"> {match[2]}</span> : null}
    </>
  );
}

type CustomTemplateMap = Partial<Record<PushEventKey, { title: string; body: string; url: string }>>;

function loadCustomTemplates(): CustomTemplateMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CUSTOM_TEMPLATE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CustomTemplateMap) : {};
  } catch {
    return {};
  }
}

const PUSH_PRESETS: PushPreset[] = [
  {
    key: 'task_created',
    labelVi: 'Tạo công việc mới',
    labelEn: 'New Task Created',
    title: '[Project] Thiết kế Key Visual & Bộ Banner truyền thông',
    body: 'ADMIN đã tạo công việc trong dự án "REBRANDING BAO BÌ" cho bạn',
    tag: 'kcoffee-task-created-demo-0',
    url: '/tasks?task=demo-0',
  },
  {
    key: 'task_assigned',
    labelVi: 'Giao công việc (Dự án)',
    labelEn: 'Task Assigned (Project)',
    title: '[Project] Thiết kế Key Visual & Bộ Banner truyền thông',
    body: 'ADMIN đã giao công việc trong dự án "REBRANDING BAO BÌ" cho bạn',
    tag: 'kcoffee-task-assigned-demo-1',
    url: '/tasks?task=demo-1',
  },
  {
    key: 'campaign_subtask',
    labelVi: 'Giao Subtask (Chiến dịch)',
    labelEn: 'Campaign Subtask Assigned',
    title: '[Campaign · Subtask] Kiểm tra mẫu in thử POSM Noel',
    body: 'ADMIN đã giao subtask trong chiến dịch "NOEL 2026" cho bạn',
    tag: 'kcoffee-campaign-subtask-demo-1b',
    url: '/projects?campaign=demo-c1&subtask=demo-s1',
  },
  {
    key: 'task_comment',
    labelVi: 'Bình luận / Nhắc tên (@mention)',
    labelEn: 'Comment / @mention',
    title: '[Campaign] Rà soát bố cục bao bì Tết 2027',
    body: 'Thái Đặng đã bình luận: "@BáchBảo check màu in giúp anh nhé, bản final cần chốt trong chiều nay để kịp xưởng..."',
    tag: 'kcoffee-task-comment-demo-2',
    url: '/tasks?task=demo-2&focus=comments',
  },
  {
    key: 'task_completed',
    labelVi: 'Hoàn thành công việc',
    labelEn: 'Task Completed',
    title: '[Campaign] Hoàn thiện kịch bản video TikTok 12.12',
    body: 'Nga Phạm đã hoàn thành "Hoàn thiện kịch bản video TikTok 12.12"',
    tag: 'kcoffee-task-completed-demo-3',
    url: '/tasks?task=demo-3',
  },
  {
    key: 'task_updated',
    labelVi: 'Cập nhật tiến độ',
    labelEn: 'Progress Updated',
    title: '[Project] Chuẩn bị tài liệu bán hàng kênh MT',
    body: 'Mai Phương đã cập nhật "Chuẩn bị tài liệu bán hàng kênh MT"',
    tag: 'kcoffee-task-updated-demo-4',
    url: '/tasks?task=demo-4',
  },
  {
    key: 'project_assigned',
    labelVi: 'Giao Dự án mới',
    labelEn: 'New Project Assigned',
    title: '[Project] THIẾT KẾ BỘ QUÀ TẶNG DOANH NGHIỆP TẾT 2027',
    body: 'ADMIN đã giao bạn phụ trách dự án',
    tag: 'kcoffee-project-assigned-demo-p1',
    url: '/workflow?project=demo-p1',
  },
  {
    key: 'campaign_assigned',
    labelVi: 'Giao Chiến dịch mới',
    labelEn: 'New Campaign Assigned',
    title: '[Campaign] RA MẮT K COFFEE COLD BREW LON 250ML',
    body: 'ADMIN đã giao bạn phụ trách chiến dịch',
    tag: 'kcoffee-campaign-assigned-demo-c1',
    url: '/workflow?campaign=demo-c1',
  },
  {
    key: 'weekly_report',
    labelVi: 'Cập nhật báo cáo tuần',
    labelEn: 'Weekly Report Updated',
    title: '[Báo cáo] Tiến độ thực thi tuần 1 tháng 12',
    body: 'Lead Marketing đã cập nhật báo cáo',
    tag: 'kcoffee-weekly-report-demo',
    url: '/reports',
  },
  {
    key: 'borrow_request',
    labelVi: 'Mượn / Duyệt thiết bị',
    labelEn: 'Equipment Borrow Approved',
    title: '[Thiết bị] Sạc Pin máy ảnh I-Discovery NP-FW50',
    body: 'ADMIN đã duyệt yêu cầu mượn thiết bị của bạn',
    tag: 'kcoffee-borrow-request-demo',
    url: '/borrow-requests',
  },
  {
    key: 'chat_dm',
    labelVi: 'Tin nhắn riêng (Chat DM)',
    labelEn: 'Direct Message (Chat DM)',
    title: '[Chat] Thái Đặng',
    body: 'Check giúp anh bản mockup POSM Noel nhé, khách chốt chiều nay rồi.',
    tag: 'kcoffee-chat-dm-demo-1',
    url: '/chat?dm=demo-user-1',
  },
  {
    key: 'chat_channel',
    labelVi: 'Nhắc tên / Bài đăng kênh Chat',
    labelEn: 'Chat Channel @mention / Post',
    title: '[Chat] #design-team',
    body: 'Nga Phạm: @BáchBảo duyệt giúp em bộ banner Cold Brew lon 250ml nhé!',
    tag: 'kcoffee-chat-channel-demo-1',
    url: '/chat?channel=design-team',
  },
  {
    key: 'push_test',
    labelVi: 'Test kết nối Push thiết bị',
    labelEn: 'Push Connection Test',
    title: '[Hệ thống] Phuc Sinh Consumers',
    body: 'Thiết bị đã kết nối thông báo thành công. Bấm để mở Dashboard.',
    tag: 'kcoffee-push-test',
    url: '/home',
  },
];

export const PhoneLockScreenNotifTester: React.FC<PhoneLockScreenNotifTesterProps> = ({ isOpen, onClose }) => {
  const { lang } = useTranslation();
  const isEn = lang === 'en';

  const [platform, setPlatform] = useState<'ios' | 'android'>('ios');
  const [wallpaper, setWallpaper] = useState<'dark' | 'light'>('dark');
  const [customTemplates, setCustomTemplates] = useState<CustomTemplateMap>(() => loadCustomTemplates());
  const resolvePreset = (base: PushPreset): PushPreset => {
    const custom = customTemplates[base.key];
    return custom ? { ...base, ...custom } : base;
  };
  const [items, setItems] = useState<LockScreenItem[]>(() => {
    const initialMap = loadCustomTemplates();
    const withCustom = (p: PushPreset): PushPreset => (initialMap[p.key] ? { ...p, ...initialMap[p.key] } : p);
    return [
      { uid: 'init-1', preset: withCustom(PUSH_PRESETS[0]), arrivedLabel: isEn ? 'now' : 'bây giờ' },
      { uid: 'init-2', preset: withCustom(PUSH_PRESETS[1]), arrivedLabel: isEn ? '2m ago' : '2 phút trước' },
    ];
  });
  const [selectedUid, setSelectedUid] = useState<string>('init-1');
  const [iosExpanded, setIosExpanded] = useState(true);
  const [isEditingPayload, setIsEditingPayload] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftUrl, setDraftUrl] = useState('');
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    if (!isOpen) {
      clearTimers();
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearTimers();
    };
  }, [isOpen, onClose]);

  const nowTime = useMemo(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }, [isOpen]);

  const nowDate = useMemo(() => {
    return isEn ? 'Thursday, December 3' : 'Thứ Năm, 3 tháng 12';
  }, [isEn]);

  const pushNotification = (preset: PushPreset) => {
    const resolved = resolvePreset(preset);
    const uid = `${resolved.key}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setItems((prev) => [{ uid, preset: resolved, arrivedLabel: isEn ? 'now' : 'bây giờ' }, ...prev]);
    setSelectedUid(uid);
    setIsEditingPayload(false);
  };

  const triggerBurst4 = () => {
    clearTimers();
    const chatPreset = PUSH_PRESETS.find((p) => p.key === 'chat_channel') ?? PUSH_PRESETS[0];
    const batch = [PUSH_PRESETS[0], PUSH_PRESETS[1], chatPreset, PUSH_PRESETS[7]];
    batch.forEach((preset, idx) => {
      const id = window.setTimeout(() => {
        pushNotification(preset);
      }, idx * 300);
      timersRef.current.push(id);
    });
  };

  const selectedItem = items.find((it) => it.uid === selectedUid) || items[0] || null;
  const hasCustomOverride = Boolean(selectedItem && customTemplates[selectedItem.preset.key]);

  const handleStartEditPayload = () => {
    if (!selectedItem) return;
    setDraftTitle(selectedItem.preset.title);
    setDraftBody(selectedItem.preset.body);
    setDraftUrl(selectedItem.preset.url);
    setIsEditingPayload(true);
  };

  const handleSavePayload = () => {
    if (!selectedItem) return;
    const nextTitle = draftTitle.trim() || PUSH_TITLE;
    const nextBody = draftBody.trim() || selectedItem.preset.body;
    const nextUrl = draftUrl.trim() || selectedItem.preset.url;
    const key = selectedItem.preset.key;
    const nextMap: CustomTemplateMap = {
      ...customTemplates,
      [key]: { title: nextTitle, body: nextBody, url: nextUrl },
    };
    setCustomTemplates(nextMap);
    try {
      window.localStorage.setItem(CUSTOM_TEMPLATE_STORAGE_KEY, JSON.stringify(nextMap));
    } catch {}
    setItems((prev) =>
      prev.map((it) =>
        it.uid === selectedItem.uid
          ? { ...it, preset: { ...it.preset, title: nextTitle, body: nextBody, url: nextUrl } }
          : it
      )
    );
    setIsEditingPayload(false);
    toast.success(isEn ? 'Saved & updated on phone lock screen' : 'Đã lưu & cập nhật lên màn khóa điện thoại');
  };

  const handleResetPayload = () => {
    if (!selectedItem) return;
    const key = selectedItem.preset.key;
    const basePreset = PUSH_PRESETS.find((p) => p.key === key);
    if (!basePreset) return;
    const nextMap: CustomTemplateMap = { ...customTemplates };
    delete nextMap[key];
    setCustomTemplates(nextMap);
    try {
      window.localStorage.setItem(CUSTOM_TEMPLATE_STORAGE_KEY, JSON.stringify(nextMap));
    } catch {}
    setItems((prev) =>
      prev.map((it) => (it.uid === selectedItem.uid ? { ...it, preset: basePreset } : it))
    );
    setIsEditingPayload(false);
    toast.success(isEn ? 'Reset to default template' : 'Đã khôi phục nội dung mặc định');
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const isDarkWall = wallpaper === 'dark';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Phone Lock Screen Notification Tester' : 'Test thông báo màn khóa điện thoại'}
      className="fixed inset-0 z-[10060] grid place-items-center p-3 sm:p-5"
    >
      <div
        className="absolute inset-0 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-liquid-glass relative z-10 w-full max-w-[920px] max-h-[92dvh] rounded-2xl bg-white dark:bg-[#0a192f] border border-slate-200/90 dark:border-slate-700/80 shadow-2xl grid grid-rows-[auto_minmax(0,1fr)] overflow-hidden"
      >
        {/* Header */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800">
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[9px] bg-[#002e6d]/10 dark:bg-sky-500/15 text-[#002e6d] dark:text-sky-300 grid place-items-center shrink-0">
              <Smartphone size={17} />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {isEn ? 'Phone Lock Screen Notification Tester' : 'Test Thông báo Màn khóa Điện thoại'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isEn
                  ? 'Simulates real Web Push payloads from notificationPayload.ts & sw.js'
                  : 'Mô phỏng chính xác payload Web Push thật từ notificationPayload.ts & sw.js'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Đóng'}
            className="p-2 rounded-[8px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
            {/* Left: Control Panel */}
            <div className="grid gap-4 min-w-0">
              {/* Platform & Wallpaper Switchers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {isEn ? 'Platform' : 'Nền tảng'}
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-[10px] bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/70">
                    {([
                      { key: 'ios', label: 'iPhone (iOS)' },
                      { key: 'android', label: 'Android' },
                    ] as const).map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setPlatform(item.key)}
                        className={`py-1.5 px-2.5 rounded-[7px] text-xs font-bold transition-colors cursor-pointer ${
                          platform === item.key
                            ? 'bg-[#002e6d] text-white dark:bg-sky-500 dark:text-slate-950 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {isEn ? 'Wallpaper' : 'Hình nền màn khóa'}
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-[10px] bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/70">
                    <button
                      type="button"
                      onClick={() => setWallpaper('dark')}
                      className={`py-1.5 px-2.5 rounded-[7px] text-xs font-bold inline-grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        wallpaper === 'dark'
                          ? 'bg-[#002e6d] text-white dark:bg-sky-500 dark:text-slate-950 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <Moon size={12} />
                      <span>{isEn ? 'Dark' : 'Tối'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWallpaper('light')}
                      className={`py-1.5 px-2.5 rounded-[7px] text-xs font-bold inline-grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        wallpaper === 'light'
                          ? 'bg-[#002e6d] text-white dark:bg-sky-500 dark:text-slate-950 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <Sun size={12} />
                      <span>{isEn ? 'Light' : 'Sáng'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={triggerBurst4}
                  className="px-3 py-2 rounded-[9px] bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-bold inline-grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Sparkles size={13} />
                  <span>{isEn ? 'Burst 4 Notifications' : 'Thả chuỗi 4 thông báo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearTimers();
                    setItems([]);
                  }}
                  className="px-3 py-2 rounded-[9px] border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-bold inline-grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 size={13} />
                  <span>{isEn ? 'Clear Lock Screen' : 'Xóa màn khóa'}</span>
                </button>
              </div>

              {/* Real Push Notification Triggers */}
              <div className="grid gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {isEn
                    ? `${PUSH_PRESETS.length} Real Dashboard Push Types`
                    : `${PUSH_PRESETS.length} loại thông báo Push thật của Dashboard`}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PUSH_PRESETS.map((preset, index) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => pushNotification(preset)}
                      className="text-left p-2.5 rounded-[10px] border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 hover:border-[#002e6d]/40 dark:hover:border-sky-400/50 hover:bg-blue-50/50 dark:hover:bg-sky-950/30 transition-all grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 cursor-pointer group"
                    >
                      <span className="w-6 h-6 rounded-[7px] bg-[#002e6d]/10 dark:bg-sky-500/15 text-[#002e6d] dark:text-sky-300 text-[11px] font-extrabold grid place-items-center shrink-0">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate group-hover:text-[#002e6d] dark:group-hover:text-sky-300">
                          {isEn ? preset.labelEn : preset.labelVi}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400 dark:text-slate-500 truncate">
                          {preset.key}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Real Payload Inspector (sw.js) */}
              <div className="rounded-[10px] border border-slate-200 dark:border-slate-700/80 bg-slate-950 text-slate-100 p-3.5 grid gap-2">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5">
                    <Bell size={12} className="text-sky-400" />
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-400">
                      {isEn ? 'Actual sw.js Payload' : 'Payload thực tế (sw.js)'}
                    </span>
                  </div>
                  {selectedItem && (
                    <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5">
                      {hasCustomOverride && (
                        <button
                          type="button"
                          onClick={handleResetPayload}
                          className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-0.5 rounded-[6px] text-[10.5px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
                        >
                          <RotateCcw size={10} />
                          <span>{isEn ? 'Default' : 'Mặc định'}</span>
                        </button>
                      )}
                      {!isEditingPayload && (
                        <button
                          type="button"
                          onClick={handleStartEditPayload}
                          className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-0.5 rounded-[6px] text-[10.5px] font-semibold bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-400/30 transition-colors cursor-pointer"
                        >
                          <Edit3 size={10} />
                          <span>{isEn ? 'Edit' : 'Chỉnh sửa'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {!selectedItem ? (
                  <p className="text-xs text-slate-400 italic">
                    {isEn
                      ? 'Trigger or click a notification on the phone to inspect its payload.'
                      : 'Bấm tạo hoặc chọn 1 thông báo trên màn khóa điện thoại để xem payload.'}
                  </p>
                ) : isEditingPayload ? (
                  <div className="grid gap-2.5 pt-1">
                    <label className="grid gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">title</span>
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-[7px] bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-sky-400"
                      />
                    </label>
                    <label className="grid gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">body</span>
                      <textarea
                        rows={3}
                        value={draftBody}
                        onChange={(e) => setDraftBody(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-[7px] bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-sky-400 resize-y"
                      />
                    </label>
                    <label className="grid gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">url</span>
                      <input
                        type="text"
                        value={draftUrl}
                        onChange={(e) => setDraftUrl(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-[7px] bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:ring-1 focus:ring-sky-400"
                      />
                    </label>
                    <div className="grid grid-flow-col auto-cols-max justify-end gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setIsEditingPayload(false)}
                        className="px-3 py-1.5 rounded-[7px] text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
                      >
                        {isEn ? 'Cancel' : 'Hủy'}
                      </button>
                      <button
                        type="button"
                        onClick={handleSavePayload}
                        className="px-3 py-1.5 rounded-[7px] text-xs font-bold bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors cursor-pointer"
                      >
                        {isEn ? 'Save & Show on Phone' : 'Lưu & hiện lên Phone'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <pre className="text-[11px] font-mono text-slate-200 whitespace-pre-wrap break-words leading-relaxed overflow-x-auto">
                    {JSON.stringify(
                      {
                        title: selectedItem.preset.title,
                        body: selectedItem.preset.body,
                        icon: PUSH_ICON,
                        tag: selectedItem.preset.tag,
                        url: selectedItem.preset.url,
                      },
                      null,
                      2
                    )}
                  </pre>
                )}
              </div>
            </div>

            {/* Right: Realistic Phone Lock Screen Mockup */}
            <div className="grid justify-items-center">
              <div
                className="relative w-[296px] h-[590px] rounded-[40px] p-2.5 shadow-2xl border-[4px] border-slate-700 dark:border-slate-600 bg-slate-900 grid grid-rows-[minmax(0,1fr)] overflow-hidden select-none"
              >
                {/* Inner Screen */}
                <div
                  className={`relative rounded-[31px] overflow-hidden grid grid-rows-[auto_auto_minmax(0,1fr)_auto] h-full ${
                    isDarkWall
                      ? 'bg-[radial-gradient(circle_at_25%_15%,#1e3a8a_0%,#0f172a_52%,#020617_100%)] text-white'
                      : 'bg-[radial-gradient(circle_at_25%_15%,#bfdbfe_0%,#e0f2fe_45%,#f8fafc_100%)] text-slate-900'
                  }`}
                >
                  {/* Status Bar + Notch / Dynamic Island */}
                  {platform === 'ios' ? (
                    <div className="px-5 pt-3 pb-1 grid grid-cols-[1fr_auto_1fr] items-center text-[11px] font-semibold">
                      <span>{nowTime}</span>
                      <div className="w-24 h-6 rounded-full bg-black grid place-items-center">
                        <span className="w-2 h-2 rounded-full bg-slate-800 ml-12" />
                      </div>
                      <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1 justify-self-end">
                        <span className="text-[9px] font-bold">5G</span>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 12.55a11 11 0 0 1 14.08 0" />
                          <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
                          <line x1="12" y1="20" x2="12.01" y2="20" />
                        </svg>
                        <svg width="15" height="10" viewBox="0 0 24 14" fill="none" aria-hidden="true">
                          <rect x="1" y="2" width="19" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
                          <rect x="3" y="4" width="13" height="6" rx="1" fill="currentColor" />
                          <path d="M22 5v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        </svg>
                      </div>
                    </div>
                  ) : (
                    <div className="px-5 pt-2.5 pb-1 grid grid-cols-[1fr_auto_1fr] items-center text-[11px] font-semibold">
                      <span>{nowTime}</span>
                      <div className="w-3.5 h-3.5 rounded-full bg-black ring-1 ring-slate-700" />
                      <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1 justify-self-end">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 12.55a11 11 0 0 1 14.08 0" />
                          <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
                          <line x1="12" y1="20" x2="12.01" y2="20" />
                        </svg>
                        <svg width="15" height="10" viewBox="0 0 24 14" fill="none" aria-hidden="true">
                          <rect x="1" y="2" width="19" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
                          <rect x="3" y="4" width="13" height="6" rx="1" fill="currentColor" />
                          <path d="M22 5v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        </svg>
                      </div>
                    </div>
                  )}

                  {/* Lock Screen Clock */}
                  {platform === 'ios' ? (
                    <div className="grid justify-items-center text-center pt-2 pb-3 px-4">
                      <Lock size={11} className="opacity-80 mb-0.5" />
                      <span className="text-[11px] font-semibold opacity-90">{nowDate}</span>
                      <span className="text-[46px] font-bold leading-none tracking-tight tabular-nums mt-0.5">
                        {nowTime}
                      </span>
                    </div>
                  ) : (
                    <div className="grid justify-items-start text-left pt-3 pb-3 px-5">
                      <span className="text-[42px] font-light leading-none tracking-tight tabular-nums">
                        {nowTime}
                      </span>
                      <span className="text-[11px] font-medium opacity-80 mt-1">{nowDate}</span>
                    </div>
                  )}

                  {/* Notification Stack */}
                  <div className="min-h-0 overflow-y-auto custom-scrollbar px-2.5 pb-2.5 grid gap-1.5 content-start">
                    {platform === 'ios' && items.length >= 2 && (
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 px-1 pt-0.5">
                        <span className={`text-[11.5px] font-medium truncate ${isDarkWall ? 'text-white' : 'text-slate-900'}`}>
                          {PUSH_TITLE}
                        </span>
                        <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setIosExpanded((prev) => !prev)}
                            className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-semibold backdrop-blur-xl border transition-colors cursor-pointer ${
                              isDarkWall
                                ? 'bg-white/20 border-white/25 text-white hover:bg-white/30'
                                : 'bg-white/75 border-white/90 text-slate-800 hover:bg-white'
                            }`}
                          >
                            <ChevronDown
                              size={10}
                              className={`transition-transform duration-200 ${iosExpanded ? 'rotate-180' : ''}`}
                            />
                            <span>{iosExpanded ? 'Show less' : `Show more (${items.length})`}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              clearTimers();
                              setItems([]);
                            }}
                            aria-label={isEn ? 'Clear all' : 'Xóa tất cả'}
                            className={`w-5 h-5 rounded-full grid place-items-center backdrop-blur-xl border transition-colors cursor-pointer ${
                              isDarkWall
                                ? 'bg-white/20 border-white/25 text-white hover:bg-white/30'
                                : 'bg-white/75 border-white/90 text-slate-800 hover:bg-white'
                            }`}
                          >
                            <X size={10} />
                          </button>
                        </div>
                      </div>
                    )}

                    {items.length === 0 ? (
                      <div className="text-center py-10 opacity-60 text-xs">
                        {isEn ? 'No notifications on lock screen' : 'Chưa có thông báo trên màn khóa'}
                      </div>
                    ) : (
                      (platform === 'ios' && !iosExpanded ? items.slice(0, 1) : items).map((item) => {
                        const isSelected = selectedItem?.uid === item.uid;
                        const summaryText = item.preset.body.replace(/\n+/g, ' ');
                        const isChatNotif = item.preset.key === 'chat_dm' || item.preset.key === 'chat_channel';
                        const chatDisplayTitle = item.preset.title.replace(/^\[Chat\]\s*/i, '');

                        if (platform === 'ios') {
                          return (
                            <div key={item.uid} className="grid">
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => setSelectedUid(item.uid)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelectedUid(item.uid);
                                  }
                                }}
                                className={`relative z-10 rounded-[16px] px-2.5 py-2 backdrop-blur-xl transition-all cursor-pointer animate-in slide-in-from-top-2 duration-200 border ${
                                  isDarkWall
                                    ? isSelected
                                      ? 'bg-white/28 border-white/65 shadow-[0_6px_20px_rgba(0,0,0,0.22)] text-white'
                                      : 'bg-white/22 border-white/30 shadow-[0_6px_20px_rgba(0,0,0,0.22)] text-white'
                                    : isSelected
                                      ? 'bg-white/95 border-slate-400/70 text-slate-900 shadow-sm'
                                      : 'bg-white/78 border-white/90 text-slate-900 shadow-sm'
                                }`}
                              >
                                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2">
                                  <div className="relative shrink-0 mt-0.5">
                                    <img
                                      src={PUSH_ICON}
                                      alt={PUSH_TITLE}
                                      className="w-7 h-7 rounded-[7px] object-cover bg-white shadow-2xs"
                                    />
                                    {isChatNotif && (
                                      <span
                                        aria-hidden="true"
                                        className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-white grid place-items-center ring-[1.5px] ring-white dark:ring-slate-900 shadow-2xs"
                                      >
                                        <MessageSquare size={8} strokeWidth={2.5} />
                                      </span>
                                    )}
                                  </div>
                                  <div className="min-w-0 grid gap-0.5">
                                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-1.5">
                                      {isChatNotif ? (
                                        <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 min-w-0">
                                          <span
                                            className={`px-1.5 py-px rounded-full text-[8.5px] font-bold leading-tight whitespace-nowrap ${
                                              isDarkWall
                                                ? 'bg-sky-400/25 text-sky-200 border border-sky-300/40'
                                                : 'bg-sky-500/15 text-sky-700 border border-sky-400/40'
                                            }`}
                                          >
                                            {isEn ? 'Chat' : 'Tin nhắn'}
                                          </span>
                                          <span className="text-[10.5px] font-extrabold leading-[1.35] truncate">
                                            {chatDisplayTitle}
                                          </span>
                                        </span>
                                      ) : (
                                        <span className="text-[10px] leading-[1.35] line-clamp-2">
                                          {renderTaggedTitle(item.preset.title)}
                                        </span>
                                      )}
                                      <span className={`text-[9px] leading-[1.35] whitespace-nowrap shrink-0 ${isDarkWall ? 'text-white/65' : 'text-slate-500'}`}>
                                        {item.arrivedLabel}
                                      </span>
                                    </div>
                                    <p className={`text-[9.5px] leading-[1.35] line-clamp-2 ${isDarkWall ? 'text-white/85' : 'text-slate-700'}`}>
                                      {summaryText}
                                    </p>
                                  </div>
                                </div>
                              </div>
                              {!iosExpanded && items.length >= 2 && (
                                <div
                                  className={`-mt-2 mx-2.5 h-3 rounded-b-[16px] backdrop-blur-md border border-t-0 ${
                                    isDarkWall
                                      ? 'bg-white/14 border-white/20'
                                      : 'bg-white/55 border-white/75'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                          );
                        }

                        return (
                          <div
                            key={item.uid}
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedUid(item.uid)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedUid(item.uid);
                              }
                            }}
                            className={`relative rounded-[16px] px-2.5 py-2 transition-all cursor-pointer animate-in slide-in-from-top-2 duration-200 border ${
                              isDarkWall
                                ? isSelected
                                  ? 'bg-slate-800 border-white/55 text-white'
                                  : 'bg-slate-800/90 border-slate-700/80 text-white'
                                : isSelected
                                  ? 'bg-white border-slate-400/70 text-slate-900 shadow-sm'
                                  : 'bg-white/95 border-slate-200/90 text-slate-900 shadow-sm'
                            }`}
                          >
                            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 mb-0.5">
                              <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                                <span className="relative inline-grid place-items-center shrink-0">
                                  <img
                                    src={PUSH_ICON}
                                    alt={PUSH_TITLE}
                                    className="w-3.5 h-3.5 rounded-full object-cover bg-white"
                                  />
                                  {isChatNotif && (
                                    <span
                                      aria-hidden="true"
                                      className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-white grid place-items-center ring-1 ring-white dark:ring-slate-800"
                                    >
                                      <MessageSquare size={6} strokeWidth={2.5} />
                                    </span>
                                  )}
                                </span>
                                <span className="text-[9.5px] font-semibold opacity-80 truncate">
                                  {PUSH_TITLE} · {item.arrivedLabel}
                                </span>
                                {isChatNotif && (
                                  <span
                                    className={`px-1.5 py-px rounded-full text-[8px] font-bold leading-tight whitespace-nowrap ${
                                      isDarkWall
                                        ? 'bg-sky-500/25 text-sky-300 border border-sky-400/35'
                                        : 'bg-sky-500/15 text-sky-700 border border-sky-400/40'
                                    }`}
                                  >
                                    {isEn ? 'Chat' : 'Tin nhắn'}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setItems((prev) => prev.filter((x) => x.uid !== item.uid));
                                }}
                                aria-label={isEn ? 'Dismiss' : 'Xóa'}
                                className="p-0.5 rounded-full opacity-50 hover:opacity-100 cursor-pointer"
                              >
                                <X size={10} />
                              </button>
                            </div>
                            {isChatNotif ? (
                              <p className="text-[10.5px] font-extrabold leading-[1.35] truncate">{chatDisplayTitle}</p>
                            ) : (
                              <p className="text-[10px] leading-[1.35] line-clamp-2">{renderTaggedTitle(item.preset.title)}</p>
                            )}
                            {summaryText && (
                              <p className="text-[9.5px] opacity-80 leading-[1.35] line-clamp-2 mt-0.5">{summaryText}</p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Bottom Lock Screen Controls */}
                  {platform === 'ios' ? (
                    <div className="px-7 pb-3 pt-2 grid gap-3">
                      <div className="grid grid-cols-[auto_auto] justify-between items-center">
                        <span
                          className={`w-10 h-10 rounded-full grid place-items-center backdrop-blur-md text-xs ${
                            isDarkWall ? 'bg-white/15 text-white' : 'bg-slate-900/10 text-slate-900'
                          }`}
                          aria-hidden="true"
                        >
                          <Sun size={15} />
                        </span>
                        <span
                          className={`w-10 h-10 rounded-full grid place-items-center backdrop-blur-md text-xs ${
                            isDarkWall ? 'bg-white/15 text-white' : 'bg-slate-900/10 text-slate-900'
                          }`}
                          aria-hidden="true"
                        >
                          <Smartphone size={15} />
                        </span>
                      </div>
                      <div
                        className={`w-28 h-1 rounded-full mx-auto ${
                          isDarkWall ? 'bg-white/75' : 'bg-slate-900/60'
                        }`}
                      />
                    </div>
                  ) : (
                    <div className="px-7 pb-3 pt-2 grid justify-items-center">
                      <Lock size={14} className="opacity-70 mb-2" />
                      <div
                        className={`w-24 h-1 rounded-full ${
                          isDarkWall ? 'bg-white/60' : 'bg-slate-900/50'
                        }`}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
