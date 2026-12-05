import React, { useMemo, useRef, useState } from 'react';
import { Briefcase, Clock, Globe, Search, Smile, Star, Users, X } from './icons';
import { FilterPopover } from './filters/FilterPopover';
import { useTranslation } from '../../i18n/translations';

const RECENT_EMOJIS_KEY = 'kcoffee_recent_emojis_v1';
const MAX_RECENT_EMOJIS = 16;

type EmojiCategoryKey = 'all' | 'recent' | 'smileys' | 'gestures' | 'symbols' | 'work' | 'nature';

interface EmojiEntry {
  e: string;
  k: string;
}

const SMILEYS: EmojiEntry[] = [
  { e: '😀', k: 'cuoi vui grin smile' },
  { e: '😃', k: 'cuoi vui happy' },
  { e: '😄', k: 'cuoi tit mat smile' },
  { e: '😁', k: 'cuoi rang beam' },
  { e: '😆', k: 'cuoi ha ha laugh' },
  { e: '😅', k: 'cuoi mo hoi sweat' },
  { e: '🤣', k: 'cuoi lan rofl' },
  { e: '😂', k: 'cuoi ra nuoc mat joy' },
  { e: '🙂', k: 'mim cuoi slight smile' },
  { e: '🙃', k: 'nguoc upside down' },
  { e: '😉', k: 'nhay mat wink' },
  { e: '😊', k: 'mim cuoi blush' },
  { e: '😇', k: 'thien than angel' },
  { e: '🥰', k: 'yeu thuong hearts' },
  { e: '😍', k: 'me man heart eyes' },
  { e: '🤩', k: 'ngo ngang star struck' },
  { e: '😘', k: 'hon kiss' },
  { e: '😗', k: 'hon kiss' },
  { e: '😚', k: 'hon kiss' },
  { e: '😙', k: 'hon kiss' },
  { e: '🥲', k: 'cuoi trong nuoc mat' },
  { e: '😋', k: 'ngon yum' },
  { e: '😛', k: 'the luoi tongue' },
  { e: '😜', k: 'nhay mat the luoi wink' },
  { e: '🤪', k: 'dien zany' },
  { e: '😝', k: 'the luoi' },
  { e: '🤑', k: 'tien money' },
  { e: '🤗', k: 'om hug' },
  { e: '🤭', k: 'che mieng' },
  { e: '🤫', k: 'suyt im lang shh' },
  { e: '🤔', k: 'suy nghi think' },
  { e: '🤐', k: 'khoa mieng zipper' },
  { e: '🤨', k: 'nghi ngo eyebrow' },
  { e: '😐', k: 'binh thuong neutral' },
  { e: '😑', k: 'chan expressionless' },
  { e: '😶', k: 'khong noi' },
  { e: '😏', k: 'cuoi nhech smirk' },
  { e: '😒', k: 'khong vui unamused' },
  { e: '🙄', k: 'lieu mat roll eyes' },
  { e: '😬', k: 'nhan mat grimace' },
  { e: '😮‍💨', k: 'tho dai exhale' },
  { e: '🤥', k: 'noi doi lying' },
  { e: '😌', k: 'nhe nhom relieved' },
  { e: '😔', k: 'buon pensive' },
  { e: '😪', k: 'buon ngu sleepy' },
  { e: '🤤', k: 'them drool' },
  { e: '😴', k: 'ngu sleep' },
  { e: '😷', k: 'khau trang mask' },
  { e: '🤒', k: 'sot sick' },
  { e: '🤕', k: 'dau hurt' },
  { e: '🤢', k: 'buon non' },
  { e: '🤮', k: 'non' },
  { e: '🤧', k: 'hat hoi' },
  { e: '🥵', k: 'nong hot' },
  { e: '🥶', k: 'lanh cold' },
  { e: '🥴', k: 'choang woozy' },
  { e: '😵', k: 'chong mat dizzy' },
  { e: '🤯', k: 'no nao mind blown' },
  { e: '🤠', k: 'cao boi cowboy' },
  { e: '🥳', k: 'tiec tung party' },
  { e: '🥸', k: 'hoa trang' },
  { e: '😎', k: 'ngau cool sunglasses' },
  { e: '🤓', k: 'mot sach nerd' },
  { e: '🧐', k: 'soi xet monocle' },
  { e: '😕', k: 'boi roi confused' },
  { e: '😟', k: 'lo lang worried' },
  { e: '🙁', k: 'buon frown' },
  { e: '😮', k: 'ngac nhien open mouth' },
  { e: '😯', k: 'ngac nhien hushed' },
  { e: '😲', k: 'kinh ngac astonished' },
  { e: '😳', k: 'do mat flushed' },
  { e: '🥺', k: 'nan ni pleading' },
  { e: '😦', k: 'so frowning' },
  { e: '😧', k: 'dau kho anguish' },
  { e: '😨', k: 'so hai fear' },
  { e: '😰', k: 'lo so anxious' },
  { e: '😥', k: 'buon disappointed' },
  { e: '😢', k: 'khoc cry' },
  { e: '😭', k: 'khoc lon sob' },
  { e: '😱', k: 'het scream' },
  { e: '😖', k: 'kho chiu confounded' },
  { e: '😣', k: 'co gang persevere' },
  { e: '😞', k: 'that vong disappointed' },
  { e: '😓', k: 'met sweat' },
  { e: '😩', k: 'kiet suc weary' },
  { e: '😫', k: 'met moi tired' },
  { e: '🥱', k: 'ngap yawn' },
  { e: '😤', k: 'tuc gian triumph' },
  { e: '😡', k: 'gian du angry' },
  { e: '😠', k: 'cau co angry' },
  { e: '🤬', k: 'chui swearing' },
  { e: '😈', k: 'tinh nghich devil' },
  { e: '💀', k: 'dau lau skull' },
  { e: '🤡', k: 'chu he clown' },
  { e: '👻', k: 'ma ghost' },
  { e: '👽', k: 'nguoi ngoai hanh tinh alien' },
];

const GESTURES: EmojiEntry[] = [
  { e: '👍', k: 'like tot dong y thumbs up' },
  { e: '👎', k: 'dislike khong dong y thumbs down' },
  { e: '👏', k: 'vo tay clap' },
  { e: '🙌', k: 'hoan ho raise hands' },
  { e: '👐', k: 'mo tay open hands' },
  { e: '🤲', k: 'nang niu' },
  { e: '🤝', k: 'bat tay hop tac handshake' },
  { e: '🙏', k: 'cam on nho pray please' },
  { e: '✌️', k: 'chien thang peace victory' },
  { e: '🤞', k: 'may man crossed fingers' },
  { e: '🤟', k: 'yeu love you' },
  { e: '🤘', k: 'rock' },
  { e: '👌', k: 'ok duoc' },
  { e: '🤌', k: 'chum tay' },
  { e: '🤏', k: 'mot chut pinch' },
  { e: '👈', k: 'chi trai point left' },
  { e: '👉', k: 'chi phai point right' },
  { e: '👆', k: 'chi len point up' },
  { e: '👇', k: 'chi xuong point down' },
  { e: '☝️', k: 'mot y kien index up' },
  { e: '✋', k: 'dung stop hand' },
  { e: '👋', k: 'chao vay tay wave' },
  { e: '🤚', k: 'gio tay' },
  { e: '🖐️', k: 'nam ngon tay' },
  { e: '💪', k: 'manh me co bap muscle strong' },
  { e: '✍️', k: 'viet ghi chep write' },
  { e: '🤳', k: 'chup anh selfie' },
  { e: '👀', k: 'xem nhin eyes' },
  { e: '👁️', k: 'mat eye' },
  { e: '🧠', k: 'nao suy nghi brain' },
  { e: '🗣️', k: 'noi speak' },
  { e: '🙋', k: 'gio tay raise hand' },
];

const SYMBOLS: EmojiEntry[] = [
  { e: '❤️', k: 'tim yeu thich heart love' },
  { e: '🧡', k: 'tim cam orange heart' },
  { e: '💛', k: 'tim vang yellow heart' },
  { e: '💚', k: 'tim xanh la green heart' },
  { e: '💙', k: 'tim xanh duong blue heart' },
  { e: '💜', k: 'tim tim purple heart' },
  { e: '🖤', k: 'tim den black heart' },
  { e: '🤍', k: 'tim trang white heart' },
  { e: '💔', k: 'tan vo broken heart' },
  { e: '❣️', k: 'tim' },
  { e: '💕', k: 'hai tim two hearts' },
  { e: '💖', k: 'tim lap lanh sparkling heart' },
  { e: '💗', k: 'tim growing heart' },
  { e: '💘', k: 'mui ten tim' },
  { e: '💯', k: '100 diem tuyet doi' },
  { e: '🔥', k: 'lua hot fire' },
  { e: '✨', k: 'lap lanh tuyet voi sparkles' },
  { e: '⭐', k: 'ngoi sao star' },
  { e: '🌟', k: 'sao sang glowing star' },
  { e: '💫', k: 'sao bang' },
  { e: '⚡', k: 'nhanh set gap zap' },
  { e: '💥', k: 'no boom' },
  { e: '✅', k: 'hoan thanh xong xac nhan check done' },
  { e: '☑️', k: 'tich check' },
  { e: '❌', k: 'huy sai xoa cross' },
  { e: '⚠️', k: 'canh bao chu y warning' },
  { e: '🚨', k: 'khan cap bao dong alert' },
  { e: '🔔', k: 'chuong thong bao bell' },
  { e: '🔕', k: 'tat chuong mute' },
  { e: '🚀', k: 'ten lua tang toc launch rocket' },
  { e: '🎯', k: 'muc tieu target' },
  { e: '🎉', k: 'chuc mung party' },
  { e: '🎊', k: 'chuc mung confetti' },
  { e: '🏆', k: 'cup giai thuong trophy' },
  { e: '🏅', k: 'huy chuong medal' },
  { e: '💡', k: 'y tuong sang kien idea' },
];

const WORK_COFFEE: EmojiEntry[] = [
  { e: '☕', k: 'ca phe coffee k coffee' },
  { e: '🧋', k: 'tra sua boba' },
  { e: '🍵', k: 'tra tea' },
  { e: '💻', k: 'laptop may tinh code work' },
  { e: '🖥️', k: 'may tinh desktop' },
  { e: '📱', k: 'dien thoai phone mobile' },
  { e: '📊', k: 'bao cao bieu do chart report' },
  { e: '📈', k: 'tang truong chart up' },
  { e: '📉', k: 'giam chart down' },
  { e: '📅', k: 'lich han chot calendar date' },
  { e: '📆', k: 'lich calendar' },
  { e: '⏰', k: 'dong ho bao thuc deadline' },
  { e: '⏱️', k: 'bam gio timer' },
  { e: '📝', k: 'ghi chu memo note' },
  { e: '📋', k: 'danh sach task clipboard' },
  { e: '📌', k: 'ghim pin' },
  { e: '📎', k: 'dinh kem file clip' },
  { e: '📁', k: 'thu muc du an folder' },
  { e: '📂', k: 'mo thu muc folder' },
  { e: '📄', k: 'tai lieu document' },
  { e: '🔍', k: 'tim kiem search' },
  { e: '💬', k: 'tin nhan chat comment' },
  { e: '📢', k: 'thong bao chien dich campaign announce' },
  { e: '📣', k: 'loa chien dich megaphone' },
  { e: '✉️', k: 'thu email mail' },
  { e: '🔒', k: 'khoa bao mat lock' },
  { e: '🔑', k: 'chia khoa key' },
  { e: '⚙️', k: 'cai dat settings' },
];

const NATURE_FOOD: EmojiEntry[] = [
  { e: '🐶', k: 'cho dog' },
  { e: '🐱', k: 'meo cat' },
  { e: '🐭', k: 'chuot mouse' },
  { e: '🐰', k: 'tho rabbit' },
  { e: '🦊', k: 'cao fox' },
  { e: '🐻', k: 'gau bear' },
  { e: '🐼', k: 'gau truc panda' },
  { e: '🐨', k: 'koala' },
  { e: '🐯', k: 'ho tiger' },
  { e: '🦁', k: 'su tu lion' },
  { e: '🐸', k: 'ech frog' },
  { e: '🐵', k: 'khi monkey' },
  { e: '🦋', k: 'buom butterfly' },
  { e: '🌸', k: 'hoa anh dao flower' },
  { e: '🌺', k: 'hoa flower' },
  { e: '🌻', k: 'huong duong sunflower' },
  { e: '🌹', k: 'hoa hong rose' },
  { e: '🌱', k: 'mam cay sprout' },
  { e: '🌿', k: 'la cay leaf' },
  { e: '🍀', k: 'co bon la may man clover' },
  { e: '☀️', k: 'mat troi nang sun' },
  { e: '🌙', k: 'mat trang moon' },
  { e: '🌈', k: 'cau vong rainbow' },
  { e: '🌧️', k: 'mua rain' },
  { e: '❄️', k: 'tuyet snow' },
  { e: '🍎', k: 'tao apple' },
  { e: '🍊', k: 'cam orange' },
  { e: '🍋', k: 'chanh lemon' },
  { e: '🍓', k: 'dau tay strawberry' },
  { e: '🥑', k: 'bo avocado' },
  { e: '🥐', k: 'banh mi croissant' },
  { e: '🍕', k: 'pizza' },
  { e: '🍔', k: 'burger' },
  { e: '🍜', k: 'mi pho noodle' },
  { e: '🍰', k: 'banh ngot cake' },
  { e: '🥂', k: 'chuc mung cheers' },
];

function readRecentEmojis(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_EMOJIS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT_EMOJIS) : [];
  } catch {
    return [];
  }
}

function writeRecentEmoji(emoji: string) {
  try {
    const prev = readRecentEmojis();
    const next = [emoji, ...prev.filter((item) => item !== emoji)].slice(0, MAX_RECENT_EMOJIS);
    window.localStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [emoji];
  }
}

export interface EmojiPickerPopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  onSelect: (emoji: string) => void;
  onClose: () => void;
  align?: 'left' | 'right';
}

export const EmojiPickerPopover: React.FC<EmojiPickerPopoverProps> = ({
  anchorRef,
  onSelect,
  onClose,
  align = 'left',
}) => {
  const { lang } = useTranslation();
  const isEn = lang === 'en';
  const panelRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<EmojiCategoryKey>('all');
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => readRecentEmojis());

  const categories = useMemo(
    () => [
      { key: 'smileys' as const, label: isEn ? 'Smileys & Emotion' : 'Cảm xúc', items: SMILEYS },
      { key: 'gestures' as const, label: isEn ? 'Gestures & People' : 'Cử chỉ & Con người', items: GESTURES },
      { key: 'symbols' as const, label: isEn ? 'Hearts & Symbols' : 'Trái tim & Biểu tượng', items: SYMBOLS },
      { key: 'work' as const, label: isEn ? 'Work & Coffee' : 'Công việc & Cà phê', items: WORK_COFFEE },
      { key: 'nature' as const, label: isEn ? 'Nature & Food' : 'Thiên nhiên & Đồ ăn', items: NATURE_FOOD },
    ],
    [isEn]
  );

  const normalizedQuery = query.trim().toLowerCase();

  const handlePick = (emoji: string) => {
    setRecentEmojis(writeRecentEmoji(emoji));
    onSelect(emoji);
    onClose();
  };

  const tabs: { key: EmojiCategoryKey; title: string; icon: React.ReactNode }[] = [
    { key: 'recent', title: isEn ? 'Recently used' : 'Gần đây', icon: <Clock size={14} /> },
    { key: 'smileys', title: isEn ? 'Smileys & Emotion' : 'Cảm xúc', icon: <Smile size={14} /> },
    { key: 'gestures', title: isEn ? 'Gestures & People' : 'Cử chỉ', icon: <Users size={14} /> },
    { key: 'symbols', title: isEn ? 'Hearts & Symbols' : 'Biểu tượng', icon: <Star size={14} /> },
    { key: 'work', title: isEn ? 'Work & Coffee' : 'Công việc', icon: <Briefcase size={14} /> },
    { key: 'nature', title: isEn ? 'Nature & Food' : 'Thiên nhiên & Đồ ăn', icon: <Globe size={14} /> },
  ];

  const showRecentSection = !normalizedQuery && recentEmojis.length > 0 && (activeTab === 'all' || activeTab === 'recent');
  const visibleCategories = useMemo(() => {
    if (normalizedQuery) {
      return categories
        .map((cat) => ({
          ...cat,
          items: cat.items.filter((item) => item.e.includes(normalizedQuery) || item.k.includes(normalizedQuery)),
        }))
        .filter((cat) => cat.items.length > 0);
    }
    if (activeTab === 'recent') return [];
    if (activeTab === 'all') return categories;
    return categories.filter((c) => c.key === activeTab);
  }, [activeTab, categories, normalizedQuery]);

  return (
    <FilterPopover
      anchorRef={anchorRef as unknown as React.RefObject<HTMLDivElement | null>}
      panelRef={panelRef}
      onClose={onClose}
      align={align}
      className="w-[min(320px,calc(100vw-24px))] p-2.5 z-[120]"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="grid grid-rows-[auto_minmax(0,1fr)_auto] gap-2 max-h-[340px] min-h-0">
        {/* Search bar */}
        <div className="relative grid items-center">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isEn ? 'Search emoji...' : 'Tìm emoji...'}
            className="w-full h-8 pl-8 pr-7 rounded-[8px] border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/90 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-primary"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={isEn ? 'Clear search' : 'Xóa tìm kiếm'}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Scrollable emoji grid */}
        <div className="no-scroll-fade min-h-0 max-h-64 overflow-y-auto custom-scrollbar pr-0.5 space-y-2.5">
          {showRecentSection && (
            <div className="space-y-1">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1">
                {isEn ? 'Recently used' : 'Gần đây'}
              </p>
              <div className="grid grid-cols-8 gap-0.5">
                {recentEmojis.map((emoji) => (
                  <button
                    key={`recent-${emoji}`}
                    type="button"
                    onClick={() => handlePick(emoji)}
                    className="h-8 rounded-[6px] grid place-items-center text-[18px] leading-none hover:bg-blue-100/70 dark:hover:bg-sky-400/15 transition-colors cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'recent' && recentEmojis.length === 0 && !normalizedQuery && (
            <p className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
              {isEn ? 'No recently used emojis yet.' : 'Chưa có emoji dùng gần đây.'}
            </p>
          )}

          {visibleCategories.map((cat) => (
            <div key={cat.key} className="space-y-1">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1">
                {cat.label}
              </p>
              <div className="grid grid-cols-8 gap-0.5">
                {cat.items.map((item) => (
                  <button
                    key={`${cat.key}-${item.e}`}
                    type="button"
                    onClick={() => handlePick(item.e)}
                    className="h-8 rounded-[6px] grid place-items-center text-[18px] leading-none hover:bg-blue-100/70 dark:hover:bg-sky-400/15 transition-colors cursor-pointer"
                  >
                    {item.e}
                  </button>
                ))}
              </div>
            </div>
          ))}

          {normalizedQuery && visibleCategories.length === 0 && (
            <p className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
              {isEn ? 'No matching emojis found.' : 'Không tìm thấy emoji phù hợp.'}
            </p>
          )}
        </div>

        {/* Bottom category icon tabs */}
        <div className="grid grid-cols-6 gap-1 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.key && !normalizedQuery;
            return (
              <button
                key={tab.key}
                type="button"
                title={tab.title}
                aria-label={tab.title}
                onClick={() => {
                  setQuery('');
                  setActiveTab((prev) => (prev === tab.key ? 'all' : tab.key));
                }}
                className={`h-7 rounded-[6px] grid place-items-center transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-blue-100/80 text-primary dark:bg-sky-400/20 dark:text-sky-300'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.icon}
              </button>
            );
          })}
        </div>
      </div>
    </FilterPopover>
  );
};
