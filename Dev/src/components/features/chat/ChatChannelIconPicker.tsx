import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart2,
  Bell,
  Bookmark,
  Bot,
  Box,
  Briefcase,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Code,
  Code2,
  Compass,
  Database,
  FileText,
  Flame,
  FolderKanban,
  Globe,
  Hash,
  Laptop,
  Layers,
  Lock,
  Mail,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Mic,
  Moon,
  Package,
  Palette,
  Phone,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Smartphone,
  Smile,
  Sparkles,
  Star,
  Sun,
  Users,
  Video,
} from '../../common/icons';

type IconComponent = React.ComponentType<{ size?: number; className?: string }>;

export interface ChatChannelIconOption {
  key: string;
  labelVi: string;
  labelEn: string;
  Icon: IconComponent;
}

export const CHAT_CHANNEL_ICON_LIST: readonly ChatChannelIconOption[] = [
  { key: 'hash', labelVi: 'Kênh', labelEn: 'Hash', Icon: Hash },
  { key: 'users', labelVi: 'Nhóm', labelEn: 'Users', Icon: Users },
  { key: 'message-square', labelVi: 'Tin nhắn', labelEn: 'Message', Icon: MessageSquare },
  { key: 'message-circle', labelVi: 'Thảo luận', labelEn: 'Chat', Icon: MessageCircle },
  { key: 'megaphone', labelVi: 'Thông báo', labelEn: 'Announcement', Icon: Megaphone },
  { key: 'sparkles', labelVi: 'Nổi bật', labelEn: 'Sparkles', Icon: Sparkles },
  { key: 'flame', labelVi: 'Nóng', labelEn: 'Flame', Icon: Flame },
  { key: 'star', labelVi: 'Sao', labelEn: 'Star', Icon: Star },
  { key: 'briefcase', labelVi: 'Công việc', labelEn: 'Briefcase', Icon: Briefcase },
  { key: 'folder-kanban', labelVi: 'Dự án', labelEn: 'Project', Icon: FolderKanban },
  { key: 'layers', labelVi: 'Quy trình', labelEn: 'Layers', Icon: Layers },
  { key: 'palette', labelVi: 'Thiết kế', labelEn: 'Design', Icon: Palette },
  { key: 'camera', labelVi: 'Ảnh', labelEn: 'Camera', Icon: Camera },
  { key: 'video', labelVi: 'Video', labelEn: 'Video', Icon: Video },
  { key: 'mic', labelVi: 'Âm thanh', labelEn: 'Mic', Icon: Mic },
  { key: 'calendar', labelVi: 'Lịch', labelEn: 'Calendar', Icon: Calendar },
  { key: 'clock', labelVi: 'Thời gian', labelEn: 'Clock', Icon: Clock },
  { key: 'check-circle-2', labelVi: 'Hoàn thành', labelEn: 'Done', Icon: CheckCircle2 },
  { key: 'shield', labelVi: 'Bảo mật', labelEn: 'Shield', Icon: Shield },
  { key: 'lock', labelVi: 'Khóa', labelEn: 'Lock', Icon: Lock },
  { key: 'bell', labelVi: 'Chuông', labelEn: 'Bell', Icon: Bell },
  { key: 'bookmark', labelVi: 'Đánh dấu', labelEn: 'Bookmark', Icon: Bookmark },
  { key: 'compass', labelVi: 'Định hướng', labelEn: 'Compass', Icon: Compass },
  { key: 'globe', labelVi: 'Toàn cầu', labelEn: 'Globe', Icon: Globe },
  { key: 'file-text', labelVi: 'Tài liệu', labelEn: 'Document', Icon: FileText },
  { key: 'package', labelVi: 'Đóng gói', labelEn: 'Package', Icon: Package },
  { key: 'box', labelVi: 'Hộp', labelEn: 'Box', Icon: Box },
  { key: 'bar-chart-2', labelVi: 'Báo cáo', labelEn: 'Chart', Icon: BarChart2 },
  { key: 'activity', labelVi: 'Hoạt động', labelEn: 'Activity', Icon: Activity },
  { key: 'settings', labelVi: 'Cài đặt', labelEn: 'Settings', Icon: Settings },
  { key: 'code', labelVi: 'Code', labelEn: 'Code', Icon: Code },
  { key: 'code-2', labelVi: 'Kỹ thuật', labelEn: 'Dev', Icon: Code2 },
  { key: 'database', labelVi: 'Dữ liệu', labelEn: 'Database', Icon: Database },
  { key: 'laptop', labelVi: 'Laptop', labelEn: 'Laptop', Icon: Laptop },
  { key: 'smartphone', labelVi: 'Di động', labelEn: 'Mobile', Icon: Smartphone },
  { key: 'mail', labelVi: 'Email', labelEn: 'Mail', Icon: Mail },
  { key: 'phone', labelVi: 'Điện thoại', labelEn: 'Phone', Icon: Phone },
  { key: 'bot', labelVi: 'Bot', labelEn: 'Bot', Icon: Bot },
  { key: 'smile', labelVi: 'Vui vẻ', labelEn: 'Smile', Icon: Smile },
  { key: 'sun', labelVi: 'Sáng', labelEn: 'Sun', Icon: Sun },
  { key: 'moon', labelVi: 'Tối', labelEn: 'Moon', Icon: Moon },
] as const;

export const CHAT_CHANNEL_ICON_MAP: Record<string, IconComponent> = Object.fromEntries(
  CHAT_CHANNEL_ICON_LIST.map((item) => [item.key, item.Icon])
);

export const ChannelIconGlyph: React.FC<{
  icon?: string | null;
  isPrivate?: boolean;
  size?: number;
  className?: string;
}> = ({ icon, isPrivate, size = 14, className }) => {
  const CustomIcon = icon ? CHAT_CHANNEL_ICON_MAP[icon] : undefined;
  if (CustomIcon) {
    return <CustomIcon size={size} className={className} />;
  }
  return isPrivate ? <Users size={size} className={className} /> : <Hash size={size} className={className} />;
};

export const ChatChannelIconPickerContent: React.FC<{
  value?: string | null;
  isEn: boolean;
  onSelect: (nextIcon: string | null) => void;
}> = ({ value, isEn, onSelect }) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CHAT_CHANNEL_ICON_LIST;
    return CHAT_CHANNEL_ICON_LIST.filter(
      (item) =>
        item.key.includes(q) ||
        item.labelVi.toLowerCase().includes(q) ||
        item.labelEn.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <div className="w-64 p-2 grid gap-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 px-2 h-7 rounded-[7px] border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80">
          <Search size={12} className="text-slate-400 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isEn ? 'Filter...' : 'Tìm icon...'}
            className="w-full min-w-0 bg-transparent text-[11px] text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
          />
        </div>
        {value && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            title={isEn ? 'Reset to default' : 'Về mặc định'}
            className="h-7 px-2 rounded-[7px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 inline-grid grid-flow-col auto-cols-max items-center gap-1 cursor-pointer"
          >
            <RotateCcw size={10} />
            <span>{isEn ? 'Remove' : 'Mặc định'}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-7 gap-1 max-h-44 overflow-y-auto custom-scrollbar">
        {filtered.length === 0 ? (
          <p className="col-span-7 py-3 text-center text-[11px] text-slate-400">
            {isEn ? 'No matching icon' : 'Không tìm thấy icon'}
          </p>
        ) : (
          filtered.map(({ key, labelEn, labelVi, Icon }) => {
            const active = value === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelect(key)}
                title={isEn ? labelEn : labelVi}
                aria-label={isEn ? labelEn : labelVi}
                className={`w-7 h-7 rounded-[7px] grid place-items-center transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#002e6d] text-white dark:bg-sky-500 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#002e6d] dark:hover:text-sky-300'
                }`}
              >
                <Icon size={14} />
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
