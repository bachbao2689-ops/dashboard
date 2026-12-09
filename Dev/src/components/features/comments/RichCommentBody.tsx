import toast from 'react-hot-toast';
import { supabase } from '../../../services/supabase';
import React, { useMemo, useRef, useState } from 'react';
import { useWorkspaceDirectory } from '../../../hooks/useWorkspaceData';
import { StaffProfilePopover, type StaffProfilePopoverUser } from '../../common/StaffProfilePopover';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  Image as ImageIcon,
  Layers,
  Link2,
  X,
} from '../../common/icons';
import { useTranslation } from '../../../i18n/translations';

export const COMMENT_COLOR_MAP: Record<string, { light: string; dark: string; hex: string }> = {
  blue: { light: '#2563eb', dark: '#60a5fa', hex: '#3b82f6' },
  emerald: { light: '#059669', dark: '#34d399', hex: '#10b981' },
  amber: { light: '#d97706', dark: '#fbbf24', hex: '#f59e0b' },
  rose: { light: '#e11d48', dark: '#fb7185', hex: '#f43f5e' },
  violet: { light: '#7c3aed', dark: '#c084fc', hex: '#8b5cf6' },
  cyan: { light: '#0891b2', dark: '#22d3ee', hex: '#06b6d4' },
};

const IMAGE_EXT_REGEX = /\.(png|jpe?g|gif|webp|svg|bmp|avif)(\?.*)?$/i;

export function isImageAttachment(name: string, url: string): boolean {
  if (url.startsWith('data:image/')) return true;
  if (IMAGE_EXT_REGEX.test(name) || IMAGE_EXT_REGEX.test(url)) return true;
  return false;
}

interface ImagePopupState {
  name: string;
  url: string;
}

/**
 * Full-screen Lightbox Modal when clicking an uploaded image in comments
 */
export const CommentImagePreviewModal: React.FC<{
  image: ImagePopupState | null;
  onClose: () => void;
}> = ({ image, onClose }) => {
  if (!image || typeof document === 'undefined') return null;

  const triggerDownload = () => {
    if (!image.url || image.url.startsWith('#')) return;
    const link = document.createElement('a');
    link.href = image.url;
    link.download = image.name || 'image.png';
    link.click();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={image.name}
      onClick={onClose}
      className="fixed inset-0 z-[10050] grid place-items-center bg-black/80 backdrop-blur-xs p-4 animate-in fade-in duration-150"
    >
      {/* Floating Top-Right Controls */}
      <div
        onClick={e => e.stopPropagation()}
        className="fixed top-4 right-4 z-[10051] grid grid-flow-col auto-cols-max items-center gap-2"
      >
        {image.url && !image.url.startsWith('#') && (
          <>
            <button
              type="button"
              onClick={triggerDownload}
              title="Tải xuống"
              aria-label="Tải xuống"
              className="h-9 px-3 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/15 inline-grid grid-flow-col auto-cols-max items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Download size={14} />
              <span>Tải xuống</span>
            </button>
            <a
              href={image.url}
              target="_blank"
              rel="noopener noreferrer"
              title="Mở ảnh gốc"
              aria-label="Mở ảnh gốc"
              className="w-9 h-9 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/15 grid place-items-center transition-colors"
            >
              <ExternalLink size={15} />
            </a>
          </>
        )}
        <button
          type="button"
          onClick={onClose}
          title="Đóng"
          aria-label="Đóng"
          className="w-9 h-9 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/15 grid place-items-center transition-colors cursor-pointer"
        >
          <X size={16} />
        </button>
      </div>

      {/* Frameless Image */}
      <img
        src={image.url}
        alt={image.name}
        onClick={e => e.stopPropagation()}
        className="max-w-[94vw] max-h-[90vh] w-auto h-auto object-contain rounded-lg shadow-2xl select-none"
      />
    </div>,
    document.body
  );
};

/**
 * Date / Reminder Pill matching the @Mention Popover UI
 * - Today / Hôm nay: Amber
 * - Tomorrow / Ngày mai: Blue
 * - NextWeek / Tuần tới: Violet
 * Shows full dd/mm/yyyy on hover.
 */
const DateReminderPill: React.FC<{
  kind: 'today' | 'tomorrow' | 'nextweek';
  dateStr: string;
  isMineBubble?: boolean;
}> = ({ kind, dateStr, isMineBubble }) => {
  const { lang } = useTranslation();
  const isEn = lang === 'en';
  const [hovered, setHovered] = useState(false);

  const label =
    kind === 'today'
      ? isEn
        ? 'Today'
        : 'Hôm nay'
      : kind === 'tomorrow'
      ? isEn
        ? 'Tomorrow'
        : 'Ngày mai'
      : isEn
      ? 'Next week'
      : 'Tuần tới';

  const toneClasses =
    kind === 'today'
      ? isMineBubble
        ? 'bg-amber-500/15 text-amber-800 border-amber-500/35 dark:bg-amber-400/25 dark:text-amber-200 dark:border-amber-300/40'
        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
      : kind === 'tomorrow'
      ? isMineBubble
        ? 'bg-blue-500/15 text-blue-800 border-blue-500/35 dark:bg-sky-400/25 dark:text-sky-100 dark:border-sky-300/40'
        : 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30'
      : isMineBubble
      ? 'bg-violet-500/15 text-violet-800 border-violet-500/35 dark:bg-violet-400/25 dark:text-violet-100 dark:border-violet-300/40'
      : 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30';

  const icon =
    kind === 'today' ? (
      <Clock size={12} className={isMineBubble ? 'text-amber-600 dark:text-amber-300' : 'text-amber-500'} />
    ) : (
      <Calendar
        size={12}
        className={
          kind === 'tomorrow'
            ? isMineBubble
              ? 'text-blue-600 dark:text-sky-300'
              : 'text-blue-500'
            : isMineBubble
            ? 'text-violet-600 dark:text-violet-300'
            : 'text-violet-500'
        }
      />
    );

  return (
    <span
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`relative inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md border text-xs font-bold align-baseline cursor-default select-none transition-transform hover:scale-[1.02] ${toneClasses}`}
    >
      {icon}
      <span>@{label}</span>

      {hovered && (
        <span
          role="tooltip"
          className="smart-inline-hover-card popup-liquid-glass bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2.5 py-1 rounded-lg text-slate-900 dark:text-slate-100 text-[11px] font-semibold whitespace-nowrap shadow-xl border z-[90] pointer-events-none"
        >
          📅 {dateStr}
        </span>
      )}
    </span>
  );
};

/**
 * Interactive File / Image Attachment Chip inside a comment
 * - Filename is bold
 * - Hovering an image shows a compact mini thumbnail preview
 * - Clicking an image opens the full Image Info Popup Modal
 */
const chatFileBlobUrlCache = new Map<string, string>();

const AttachmentInlineChip: React.FC<{
  rawLabel: string;
  url: string;
  isMineBubble?: boolean;
  onOpenImage: (img: ImagePopupState) => void;
}> = ({ rawLabel, url, isMineBubble, onOpenImage }) => {
  const [hovered, setHovered] = useState(false);
  const [hoverPos, setHoverPos] = useState<{ top: number; left: number; placeAbove: boolean }>({
    top: 0,
    left: 12,
    placeAbove: true,
  });
  const chipRef = useRef<HTMLSpanElement>(null);
  const cleanName = rawLabel
    .replace(/^(?:📎|🖼️|🖼|\uFE0F|\uFFFD|[\uD800-\uDFFF])+\s*/u, '')
    .replace(/\uFFFD/g, '')
    .trim();
  const isChatFile = url.startsWith('chat-file:');
  const [resolvedUrl, setResolvedUrl] = useState<string>(() =>
    isChatFile ? chatFileBlobUrlCache.get(url) || '' : url
  );
  const isImg = isImageAttachment(cleanName, url);

  const ensureChatFileUrl = async (): Promise<string> => {
    if (!isChatFile) return url;
    const cached = chatFileBlobUrlCache.get(url);
    if (cached) {
      if (resolvedUrl !== cached) setResolvedUrl(cached);
      return cached;
    }
    const { data, error } = await supabase.storage.from('dashboard-chat').download(url.slice(10));
    if (error || !data) {
      toast.error('Chưa tải được tệp chat.');
      return '';
    }
    const objUrl = URL.createObjectURL(data);
    chatFileBlobUrlCache.set(url, objUrl);
    setResolvedUrl(objUrl);
    return objUrl;
  };

  const handleMouseEnter = () => {
    if (chipRef.current) {
      const rect = chipRef.current.getBoundingClientRect();
      const previewW = 220;
      const left = Math.max(12, Math.min(window.innerWidth - previewW - 12, rect.left));
      const placeAbove = rect.top >= 175;
      const top = placeAbove ? rect.top - 8 : rect.bottom + 8;
      setHoverPos({ top, left, placeAbove });
    }
    if (isChatFile && isImg && !resolvedUrl) {
      void ensureChatFileUrl();
    }
    setHovered(true);
  };

  return (
    <span
      ref={chipRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => setHovered(false)}
      onClick={e => {
        e.stopPropagation();
        if (isChatFile) {
          void ensureChatFileUrl().then((objUrl) => {
            if (!objUrl) return;
            if (isImg) {
              onOpenImage({ name: cleanName, url: objUrl });
            } else {
              const link = document.createElement('a');
              link.href = objUrl;
              link.download = cleanName;
              link.click();
            }
          });
          return;
        }
        if (isImg) {
          onOpenImage({ name: cleanName, url });
        } else if (url && !url.startsWith('#')) {
          const safe = sanitizeUrl(url);
          if (safe !== '#') {
            window.open(safe, '_blank', 'noopener,noreferrer');
          }
        }
      }}
      className={`relative inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-0.5 my-0.5 mx-0.5 rounded-lg border text-xs cursor-pointer transition-all ${
        isMineBubble
          ? 'bg-[#002e6d]/10 hover:bg-[#002e6d]/16 text-[#002e6d] border-[#002e6d]/25 dark:bg-white/15 dark:hover:bg-white/25 dark:text-white dark:border-white/25'
          : 'bg-white dark:bg-slate-800 hover:bg-blue-50/80 dark:hover:bg-slate-700 text-gray-900 dark:text-white border-gray-200 dark:border-slate-600 shadow-2xs'
      }`}
    >
      {isImg ? (
        <ImageIcon size={13} className={isMineBubble ? 'text-[#002e6d] dark:text-sky-200' : 'text-blue-600 dark:text-blue-400'} />
      ) : (
        <FileText size={13} className={isMineBubble ? 'text-[#002e6d] dark:text-sky-200' : 'text-blue-600 dark:text-blue-400'} />
      )}
      <strong className="font-bold truncate max-w-[190px]">{cleanName}</strong>
      <button
        type="button"
        title="Tải xuống"
        aria-label="Tải xuống"
        onClick={e => {
          e.stopPropagation();
          if (isChatFile) {
            void ensureChatFileUrl().then((objUrl) => {
              if (!objUrl) return;
              const link = document.createElement('a');
              link.href = objUrl;
              link.download = cleanName;
              link.click();
            });
            return;
          }
          const safe = sanitizeUrl(url);
          if (safe === '#') return;
          const link = document.createElement('a');
          link.href = safe;
          link.download = cleanName;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.click();
        }}
        className={`w-5 h-5 -mr-1 rounded-full grid place-items-center transition-colors cursor-pointer ${
          isMineBubble
            ? 'hover:bg-[#002e6d]/15 dark:hover:bg-white/20 text-[#002e6d] dark:text-sky-200'
            : 'hover:bg-slate-200/80 dark:hover:bg-slate-600/70 text-slate-500 dark:text-slate-300'
        }`}
      >
        <Download size={12} />
      </button>

      {/* Hover Image Preview (portaled outside scroll/popover clip, image-only without dark frame/text) */}
      {hovered && isImg && resolvedUrl && !resolvedUrl.startsWith('#') && typeof document !== 'undefined' && createPortal(
        <img
          src={resolvedUrl}
          alt={cleanName}
          style={{
            position: 'fixed',
            top: `${hoverPos.top}px`,
            left: `${hoverPos.left}px`,
            transform: hoverPos.placeAbove ? 'translateY(-100%)' : 'none',
            zIndex: 10040,
          }}
          className="pointer-events-none max-w-[220px] max-h-[160px] w-auto h-auto object-contain rounded-[10px] shadow-2xl border border-white/85 dark:border-slate-700/80 bg-white dark:bg-slate-900 animate-in fade-in zoom-in-95 duration-150"
        />,
        document.body
      )}

      {/* Hover Full URL for non-image files */}
      {hovered && !isImg && url && (
        <span
          role="tooltip"
          className="smart-inline-hover-card popup-liquid-glass bottom-full left-0 mb-1.5 px-2.5 py-1.5 rounded-lg text-slate-900 dark:text-slate-100 text-[11px] shadow-xl border z-[95] pointer-events-none max-w-xs break-all"
        >
          <span className="block font-bold text-slate-900 dark:text-slate-100 mb-0.5">{cleanName}</span>
          <span className="block text-[10px] text-slate-500 dark:text-slate-400">{url}</span>
        </span>
      )}
    </span>
  );
};

/**
 * Sanitize URL to prevent Stored XSS via javascript:, data:, vbscript: schemes.
 */
function sanitizeUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:') ||
    (trimmed.startsWith('/') && !trimmed.startsWith('//')) ||
    trimmed.startsWith('#')
  ) {
    return trimmed;
  }
  return '#';
}

/**
 * Interactive Link / Project Tag inside a comment
 * - Hovering shows the FULL URL / path
 */
const InteractiveCommentLink: React.FC<{
  label: string;
  href: string;
  isMineBubble?: boolean;
}> = ({ label, href, isMineBubble }) => {
  const navigate = useNavigate();
  const [hovered, setHovered] = useState(false);
  const safeHref = sanitizeUrl(href);

  const isInternalProject =
    safeHref.startsWith('/projects') || safeHref.startsWith('/workflow') || safeHref.startsWith('/tasks');
  const isCampaign = safeHref.includes('campaign=');
  const cleanLabel = label.replace(/^(?:📎|🖼️|🖼|📂|🎯|🔗|\uFE0F|\uFFFD|[\uD800-\uDFFF])+\s*/u, '').trim();

  const handleClick = (e: React.MouseEvent) => {
    if (safeHref === '#') {
      e.preventDefault();
      return;
    }
    if (
      safeHref.startsWith('/') &&
      !safeHref.startsWith('//')
    ) {
      e.preventDefault();
      navigate(safeHref);
    }
  };

  return (
    <a
      href={safeHref}
      target={safeHref.startsWith('/') || safeHref === '#' ? undefined : '_blank'}
      rel={safeHref.startsWith('/') || safeHref === '#' ? undefined : 'noopener noreferrer'}
      onClick={handleClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={
        isInternalProject
          ? `relative inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md border text-xs font-bold no-underline transition-transform hover:scale-[1.02] ${
              isMineBubble
                ? isCampaign
                  ? 'bg-amber-500/15 text-amber-900 border-amber-500/35 hover:bg-amber-500/25 dark:bg-white/15 dark:text-white dark:border-white/30 dark:hover:bg-white/25'
                  : 'bg-violet-500/15 text-violet-900 border-violet-500/35 hover:bg-violet-500/25 dark:bg-white/15 dark:text-white dark:border-white/30 dark:hover:bg-white/25'
                : isCampaign
                ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20'
                : 'bg-violet-500/12 text-violet-800 dark:text-violet-300 border-violet-500/30 hover:bg-violet-500/20'
            }`
          : `relative inline-grid grid-flow-col auto-cols-max items-center gap-1 font-semibold underline underline-offset-2 break-all ${
              isMineBubble
                ? 'text-[#002e6d] hover:text-blue-900 dark:text-sky-200 dark:hover:text-white'
                : 'text-blue-600 dark:text-blue-400 hover:text-blue-800'
            }`
      }
    >
      {isInternalProject ? (
        isCampaign ? (
          <Layers size={12} className="shrink-0" />
        ) : (
          <FolderKanban size={12} className="shrink-0" />
        )
      ) : (
        <Link2 size={12} className="shrink-0" />
      )}
      <span>{cleanLabel}</span>

      {hovered && (
        <span
          role="tooltip"
          className="smart-inline-hover-card popup-liquid-glass bottom-full left-0 mb-1.5 px-2.5 py-1.5 rounded-lg text-slate-900 dark:text-slate-100 text-[11px] font-normal shadow-xl border z-[95] pointer-events-none min-w-[180px] max-w-[320px] break-all leading-snug"
        >
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-0.5">
            {isInternalProject ? 'Liên kết dự án / trang' : 'Đường dẫn liên kết'}
          </span>
          <span className="text-[#002e6d] dark:text-sky-300 font-mono text-[11px] break-all">
            {href.startsWith('/') && typeof window !== 'undefined'
              ? `${window.location.origin}${href}`
              : href}
          </span>
        </span>
      )}
    </a>
  );
};

/**
 * Recursive inline parser for:
 * - [color:name]text[/color]
 * - **bold**
 * - *italic*
 * - <u>underline</u>
 * - @Today(dd/mm/yyyy), @Tomorrow(dd/mm/yyyy), @NextWeek(dd/mm/yyyy)
 * - [📎 name](url) / [🖼️ name](url) / [label](url)
 * - raw https://... URLs
 * - @PersonMention (bold high-contrast PIC tag)
 */
export const RichCommentBody: React.FC<{
  body?: string | null;
  isMineBubble?: boolean;
  className?: string;
  renderDirectImages?: boolean;
}> = ({ body, isMineBubble = false, className = '', renderDirectImages = false }) => {
  const [previewImage, setPreviewImage] = useState<ImagePopupState | null>(null);
  const [staffPopover, setStaffPopover] = useState<{ user: StaffProfilePopoverUser; anchorEl: HTMLElement } | null>(null);
  const staffAnchorRef = useRef<HTMLElement | null>(null);
  const { data: directoryData } = useWorkspaceDirectory();
  const mentionPattern = useMemo(() => {
    const names = Array.from(
      new Set(
        (directoryData?.users || [])
          .map((u: any) => String(u?.name || '').trim())
          .filter((n) => n.includes(' ') && n.length >= 2)
      )
    ).sort((a, b) => b.length - a.length);
    if (names.length === 0) return '(?:^|\\s)@[A-Za-zÀ-ỹ0-9_.-]+';
    const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    return '(?:^|\\s)@(?:(?:' + escaped + ')(?=$|[\\s.,!?;:)])|[A-Za-zÀ-ỹ0-9_.-]+)';
  }, [directoryData?.users]);

  if (!body) return null;

  const renderInlineTokens = (text: string, keyPrefix: string): React.ReactNode[] => {
    const nodes: React.ReactNode[] = [];
    // Combined regex matching the earliest special token in `text`
    const tokenRegex = new RegExp(
      '(\\[color:([a-zA-Z0-9#]+)\\]([\\s\\S]*?)\\[/color\\])|(<u>([\\s\\S]*?)<\\/u>)|(\\*\\*\\*([^\\n*]+?)\\*\\*\\*)|(\\*\\*([^\\n*]+?)\\*\\*)|(\\*([^\\n*]+?)\\*)|(@(?:Today|Hôm_nay|Hom_nay)\\((\\d{1,2}\\/\\d{1,2}\\/\\d{4})\\))|(@(?:Tomorrow|Ngày_mai|Ngay_mai)\\((\\d{1,2}\\/\\d{1,2}\\/\\d{4})\\))|(@(?:NextWeek|Tuần_tới|Tuan_toi)\\((\\d{1,2}\\/\\d{1,2}\\/\\d{4})\\))|(!?\\[([^\\]]+)\\]\\(([^)]+)\\))|(https?:\\/\\/[^\\s<)]+)|(' + mentionPattern + ')|(~~([^\\n~]+?)~~)|(`([^\\n`]+?)`)',
      'g'
    );

    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let idx = 0;

    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        nodes.push(text.slice(lastIndex, match.index));
      }

      const key = `${keyPrefix}-${idx++}`;

      if (match[1]) {
        // [color:name]content[/color]
        const rawColor = match[2].toLowerCase();
        const inner = match[3];
        const preset = COMMENT_COLOR_MAP[rawColor];
        const colorHex = preset ? preset.hex : rawColor;
        nodes.push(
          <span
            key={key}
            style={{ color: colorHex }}
            className="font-semibold"
          >
            {renderInlineTokens(inner, `${key}-c`)}
          </span>
        );
      } else if (match[4]) {
        // <u>content</u>
        nodes.push(
          <u key={key} className="underline underline-offset-2">
            {renderInlineTokens(match[5], `${key}-u`)}
          </u>
        );
      } else if (match[6]) {
        // ***bold + italic***
        nodes.push(
          <strong key={key} className="font-bold">
            <em className="italic">
              {renderInlineTokens(match[7], `${key}-bi`)}
            </em>
          </strong>
        );
      } else if (match[8]) {
        // **bold**
        nodes.push(
          <strong key={key} className="font-bold">
            {renderInlineTokens(match[9], `${key}-b`)}
          </strong>
        );
      } else if (match[10]) {
        // *italic*
        nodes.push(
          <em key={key} className="italic">
            {renderInlineTokens(match[11], `${key}-i`)}
          </em>
        );
      } else if (match[12]) {
        // @Today(dd/mm/yyyy)
        nodes.push(
          <DateReminderPill
            key={key}
            kind="today"
            dateStr={match[13]}
            isMineBubble={isMineBubble}
          />
        );
      } else if (match[14]) {
        // @Tomorrow(dd/mm/yyyy)
        nodes.push(
          <DateReminderPill
            key={key}
            kind="tomorrow"
            dateStr={match[15]}
            isMineBubble={isMineBubble}
          />
        );
      } else if (match[16]) {
        // @NextWeek(dd/mm/yyyy)
        nodes.push(
          <DateReminderPill
            key={key}
            kind="nextweek"
            dateStr={match[17]}
            isMineBubble={isMineBubble}
          />
        );
      } else if (match[18]) {
        // [label](url)
        const label = match[19];
        const url = match[20];
        const isFileChip =
          label.startsWith('📎') ||
          label.startsWith('🖼️') ||
          url.includes('/storage/v1/object/public/attachments/') ||
          url.startsWith('data:image/') ||
          url.startsWith('#attachment-');

        if (isFileChip) {
          const displayLabel =
            label.startsWith('📎') || label.startsWith('🖼️')
              ? label
              : isImageAttachment(label, url)
              ? `🖼️ ${label === 'image' ? 'Ảnh đính kèm' : label}`
              : `📎 ${label}`;

          const isImg = displayLabel.startsWith('🖼️') || isImageAttachment(label, url);
          const cleanName = displayLabel.replace(/^[\s🖼️📎\uFE0F]+/u, '') || 'image.png';

          if (url.startsWith('chat-file:')) {
            nodes.push(
              <AttachmentInlineChip
                key={key}
                rawLabel={displayLabel}
                url={url}
                isMineBubble={isMineBubble}
                onOpenImage={img => setPreviewImage(img)}
              />
            );
          } else if (renderDirectImages && isImg) {
            nodes.push(
              <div key={key} className="my-2 block max-w-full">
                <img
                  src={url}
                  alt={cleanName}
                  onClick={e => {
                    e.stopPropagation();
                    setPreviewImage({ name: cleanName, url });
                  }}
                  className="max-h-64 max-w-full rounded-xl border border-gray-200 dark:border-slate-700 object-contain bg-slate-50 dark:bg-slate-800/60 shadow-xs cursor-pointer hover:opacity-95 transition-all"
                />
              </div>
            );
          } else if (renderDirectImages) {
            nodes.push(
              <a
                key={key}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 dark:bg-slate-800 dark:text-blue-200 dark:border-slate-700 transition-colors my-1"
              >
                <FileText size={13} className="text-blue-500 shrink-0" />
                <span className="font-semibold truncate max-w-[200px]">{cleanName}</span>
              </a>
            );
          } else {
            nodes.push(
              <AttachmentInlineChip
                key={key}
                rawLabel={displayLabel}
                url={url}
                isMineBubble={isMineBubble}
                onOpenImage={img => setPreviewImage(img)}
              />
            );
          }
        } else {
          nodes.push(
            <InteractiveCommentLink
              key={key}
              label={label}
              href={url}
              isMineBubble={isMineBubble}
            />
          );
        }
      } else if (match[21]) {
        // Raw URL https://...
        const rawUrl = match[21];
        if (isImageAttachment(rawUrl, rawUrl)) {
          const fileName = rawUrl.split('/').pop()?.split('?')[0] || 'image.png';
          if (renderDirectImages) {
            nodes.push(
              <div key={key} className="my-2 block max-w-full">
                <img
                  src={rawUrl}
                  alt={fileName}
                  onClick={e => {
                    e.stopPropagation();
                    setPreviewImage({ name: fileName, url: rawUrl });
                  }}
                  className="max-h-64 max-w-full rounded-xl border border-gray-200 dark:border-slate-700 object-contain bg-slate-50 dark:bg-slate-800/60 shadow-xs cursor-pointer hover:opacity-95 transition-all"
                />
              </div>
            );
          } else {
            nodes.push(
              <AttachmentInlineChip
                key={key}
                rawLabel={`🖼️ ${fileName}`}
                url={rawUrl}
                isMineBubble={isMineBubble}
                onOpenImage={img => setPreviewImage(img)}
              />
            );
          }
        } else {
          nodes.push(
            <InteractiveCommentLink
              key={key}
              label={rawUrl}
              href={rawUrl}
              isMineBubble={isMineBubble}
            />
          );
        }
      } else if (match[23]) {
        // ~~strikethrough~~
        nodes.push(
          <del key={key} className="line-through opacity-80">
            {renderInlineTokens(match[24], `${key}-s`)}
          </del>
        );
      } else if (match[25]) {
        // `inline code`
        nodes.push(
          <code
            key={key}
            className={`px-1.5 py-0.5 rounded-[5px] font-mono text-[0.9em] ${
              isMineBubble
                ? 'bg-[#002e6d]/10 text-[#002e6d] dark:bg-white/15 dark:text-white'
                : 'bg-slate-200/75 dark:bg-slate-800 text-rose-600 dark:text-sky-300 border border-slate-300/60 dark:border-slate-700/70'
            }`}
          >
            {match[26]}
          </code>
        );
      } else if (match[22]) {
        // @PersonMention — Bold high-contrast PIC tag (clickable -> StaffProfilePopover)
        const fullMatch = match[22];
        const leadingSpace = fullMatch.startsWith(' ') ? ' ' : '';
        const handle = fullMatch.trim();
        const mentionName = handle.slice(1).trim().toLowerCase();
        const matchedUser = (directoryData?.users || []).find(
          (u: any) => String(u?.name || '').trim().toLowerCase() === mentionName
        ) as StaffProfilePopoverUser | undefined;

        nodes.push(
          <React.Fragment key={key}>
            {leadingSpace}
            {matchedUser ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  staffAnchorRef.current = e.currentTarget;
                  setStaffPopover((cur) =>
                    cur && String(cur.user.id) === String(matchedUser.id)
                      ? null
                      : { user: matchedUser, anchorEl: e.currentTarget }
                  );
                }}
                className={`inline font-extrabold px-1 py-0.2 rounded cursor-pointer transition-colors ${
                  isMineBubble
                    ? 'text-[#002e6d] bg-[#002e6d]/12 hover:bg-[#002e6d]/20 dark:text-white dark:bg-white/20 dark:hover:bg-white/30'
                    : 'text-gray-950 dark:text-white bg-blue-500/12 hover:bg-blue-500/20 dark:bg-blue-400/15 dark:hover:bg-blue-400/25'
                }`}
              >
                {handle}
              </button>
            ) : (
              <strong
                className={`font-extrabold px-1 py-0.2 rounded ${
                  isMineBubble
                    ? 'text-[#002e6d] bg-[#002e6d]/12 dark:text-white dark:bg-white/20'
                    : 'text-gray-950 dark:text-white bg-blue-500/10 dark:bg-blue-400/15'
                }`}
              >
                {handle}
              </strong>
            )}
          </React.Fragment>
        );
      }

      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      nodes.push(text.slice(lastIndex));
    }

    return nodes;
  };

  const renderFormattedBlocks = (): React.ReactNode[] => {
    const rawLines = body.split('\n');
    const out: React.ReactNode[] = [];
    let i = 0;

    while (i < rawLines.length) {
      const line = rawLines[i];
      if (line.trim().startsWith('```')) {
        const codeLines: string[] = [];
        i += 1;
        while (i < rawLines.length && !rawLines[i].trim().startsWith('```')) {
          codeLines.push(rawLines[i]);
          i += 1;
        }
        if (i < rawLines.length) i += 1;
        out.push(
          <pre
            key={`cb-${i}`}
            className={`my-1 p-2.5 rounded-[8px] font-mono text-[12px] overflow-x-auto custom-scrollbar ${
              isMineBubble
                ? 'bg-slate-950/35 text-white border border-white/15'
                : 'bg-slate-900/95 text-slate-100 dark:bg-slate-950 border border-slate-700/70'
            }`}
          >
            <code>{codeLines.join('\n')}</code>
          </pre>
        );
        continue;
      }

      if (/^>\s?/.test(line)) {
        const quoteLines: string[] = [];
        const startIdx = i;
        while (i < rawLines.length && /^>\s?/.test(rawLines[i])) {
          quoteLines.push(rawLines[i].replace(/^>\s?/, ''));
          i += 1;
        }
        out.push(
          <blockquote
            key={`bq-${startIdx}`}
            className={`my-1 pl-2.5 py-0.5 border-l-2 ${
              isMineBubble
                ? 'border-white/55 text-white/90'
                : 'border-primary/60 dark:border-sky-400/60 text-slate-600 dark:text-slate-300'
            }`}
          >
            {quoteLines.map((ql, qi) => (
              <div key={qi}>{renderInlineTokens(ql, `Q${startIdx}-${qi}`)}</div>
            ))}
          </blockquote>
        );
        continue;
      }

      if (/^[-*]\s+/.test(line)) {
        const listLines: string[] = [];
        const startIdx = i;
        while (i < rawLines.length && /^[-*]\s+/.test(rawLines[i])) {
          listLines.push(rawLines[i].replace(/^[-*]\s+/, ''));
          i += 1;
        }
        out.push(
          <ul key={`ul-${startIdx}`} className="my-1 pl-4 list-disc space-y-0.5">
            {listLines.map((item, li) => (
              <li key={li}>{renderInlineTokens(item, `U${startIdx}-${li}`)}</li>
            ))}
          </ul>
        );
        continue;
      }

      if (/^\d+\.\s+/.test(line)) {
        const listLines: string[] = [];
        const startIdx = i;
        while (i < rawLines.length && /^\d+\.\s+/.test(rawLines[i])) {
          listLines.push(rawLines[i].replace(/^\d+\.\s+/, ''));
          i += 1;
        }
        out.push(
          <ol key={`ol-${startIdx}`} className="my-1 pl-4 list-decimal space-y-0.5">
            {listLines.map((item, li) => (
              <li key={li}>{renderInlineTokens(item, `O${startIdx}-${li}`)}</li>
            ))}
          </ol>
        );
        continue;
      }

      out.push(
        <React.Fragment key={`L${i}`}>
          {renderInlineTokens(line, `L${i}`)}
          {i < rawLines.length - 1 && '\n'}
        </React.Fragment>
      );
      i += 1;
    }

    return out;
  };

  return (
    <>
      <div className={`whitespace-pre-wrap break-words leading-relaxed ${className}`}>
        {renderFormattedBlocks()}
      </div>

      <CommentImagePreviewModal
        image={previewImage}
        onClose={() => setPreviewImage(null)}
      />

      {staffPopover && (
        <StaffProfilePopover
          anchorRef={staffAnchorRef}
          user={staffPopover.user}
          align={isMineBubble ? 'right' : 'left'}
          onClose={() => setStaffPopover(null)}
        />
      )}
    </>
  );
};
