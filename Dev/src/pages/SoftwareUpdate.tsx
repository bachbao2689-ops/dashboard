import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  Layers,
  MonitorSmartphone,
  Navigation,
  Palette,
  RefreshCw,
  SlidersHorizontal,
  Smartphone,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useUiStore } from '../store/uiStore';
import {
  appUpdateService,
  SOFTWARE_RELEASE_LABEL,
  type UpdateInfo,
} from '../services/appUpdateService';
import { displayDate } from '../lib/workflowHub';
import { SidebarMechanismModal } from '../components/layouts/SidebarMechanismModal';

export type SoftwareUpdateSectionIcon =
  | 'palette'
  | 'navigation'
  | 'layers'
  | 'bell'
  | 'smartphone'
  | 'sliders';

export interface SoftwareUpdateSection {
  id: string;
  title: string;
  tag: string;
  icon: SoftwareUpdateSectionIcon;
  tone: 'sky' | 'violet' | 'indigo' | 'emerald' | 'amber' | 'blue';
  summary: string;
  highlights: readonly string[];
}

export const SOFTWARE_UPDATE_SECTIONS_VI: readonly SoftwareUpdateSection[] = [
  {
    id: 'light-mode-ui',
    title: 'Light Mode & Giao diện mới',
    tag: 'UI · Theme',
    icon: 'palette',
    tone: 'sky',
    summary: 'Đồng bộ bề mặt Liquid Glass nền dịu mắt ở Light Mode và nâng độ tương phản ở Dark Mode.',
    highlights: [
      'Bề mặt Liquid Glass Light Mode nền #f4f7fb dịu mắt và độ tương phản chuẩn ở Dark Mode.',
      'Modal phủ toàn màn hình trên Sidebar (z-[10050]), làm gọn nhãn trạng thái (bỏ chấm tròn đầu).',
      'Bỏ chấm tròn xanh nhấp nháy đè avatar ở Sidebar & Mobile Home; logo Sidebar hiển thị tĩnh gọn nhẹ (giữ animation lúc mở Intro).',
    ],
  },
  {
    id: 'smart-navigation',
    title: 'Smart UX/UI & Điều hướng Back',
    tag: 'Điều hướng',
    icon: 'navigation',
    tone: 'violet',
    summary: 'Thao tác nhanh Dự án/Chiến dịch in-place ngay trong Drawer (không nhảy tab) và giữ bền Sidebar Left.',
    highlights: [
      'Bổ sung nút quay lại (ArrowLeft) chuẩn vùng chạm mobile ở thanh header của toàn bộ drawer Task, Subtask, Project, Campaign và Lịch cá nhân.',
      'Smart UX in-place Detail Drawer (không nhảy tab): bấm nút quay lại nhanh (← Dự án / ← Chiến dịch) hoặc badge Dự án/Chiến dịch ở chi tiết Task/Subtask trên Tất cả Công việc, Calendar của tôi và Quản lý tiến độ để xem & sửa nhanh Dự án/Chiến dịch (ProjectCampaignDetailPanel) ngay tại Detail Drawer hiện tại mà không nhảy tab.',
      'Sidebar Left thu gọn thủ công & bền trạng thái: Sidebar Left chỉ đóng/mở khi bấm đúng nút thu gọn/mở rộng (bỏ tự gập khi kéo cạnh hoặc double-click) và giữ bền trạng thái thu gọn qua chuyển tab/quay lại cửa sổ (sidebar_collapsed).',
      'Bảng chi tiết tự thu gọn khi bấm khoảng trống nhưng giữ nguyên khi thao tác nút/control; popup Xóa/Ẩn neo gọn ngay sát nút bấm.',
    ],
  },
  {
    id: 'dropdown-crop-blur',
    title: 'Dropdown đồng nhất & Text Crop Blur',
    tag: 'Dropdown',
    icon: 'layers',
    tone: 'indigo',
    summary: 'Tách chuẩn kính Dropdown khỏi Popup/Modal, blur cục bộ nền dưới và cắt gọn tiêu đề dài.',
    highlights: [
      'Phân tách chuẩn Dropdown (.dropdown-liquid-glass: bỏ nền che toàn màn hình, blur cục bộ các lớp bị đè + drop shadow nhẹ màu brand) và Popup/Modal (backdrop-blur-sm).',
      'Đưa dropdown chọn Dự án/Chiến dịch tại Workflow (WorkflowScopeHeader) ra Portal ngoài .card-hub để blur mượt Lộ trình/Chặng phía dưới trên cả Light & Dark Mode.',
      'Căn cột minmax(0,1fr) giúp tên dự án/chiến dịch dài tự động cắt ... kèm hiệu ứng fade/blur mép phải, không đè lên badge [Project] / [Campaign].',
    ],
  },
  {
    id: 'profile-notifications',
    title: 'Hồ sơ & Thông báo nâng cấp',
    tag: 'Hồ sơ',
    icon: 'bell',
    tone: 'emerald',
    summary: 'Đổi avatar nhanh & chuyển Giao diện/Ngôn ngữ ngay trong Dropdown Tài khoản, gom cài đặt Profile và đồng bộ thông báo.',
    highlights: [
      'Đổi ảnh đại diện nhanh trong Dropdown Tài khoản: chuyển nút bấm đổi avatar nhanh (badge bút chì & crop ảnh) từ chân Sidebar lên chính avatar trong phần đầu Dropdown Tài khoản, tránh bấm nhầm và bỏ lỗi tooltip đè mục Đăng xuất.',
      'Giao diện Sáng/Tối & Ngôn ngữ VIE/ENG khi Sidebar thu gọn: khi Sidebar Left ở trạng thái thu gọn, Dropdown Tài khoản có thêm nút chuyển nhanh Giao diện (Sáng/Tối) và Ngôn ngữ (VIE/ENG) đồng bộ UI/UX với Mobile.',
      'Gom Chỉnh sửa hồ sơ, công tắc Tắt thông báo và công tắc mới Tắt intro (đồng bộ trạng thái qua tài khoản) vào menu bánh răng ở tab Profile.',
      'Ghim toast thông báo góc trên phải và mở rộng xem toàn bộ lịch sử.',
      'Đồng bộ nền & độ tương phản Dark Mode cho dropdown chuông thông báo ở Sidebar.',
    ],
  },
  {
    id: 'responsive-mobile',
    title: 'Responsive Mobile & Căn chỉnh Icon',
    tag: 'Mobile',
    icon: 'smartphone',
    tone: 'amber',
    summary: 'Giữ bố cục cân đối trên màn hình hẹp 360px–390px và loại bỏ chồng lấn điều khiển.',
    highlights: [
      'Căn giữa chính xác toàn bộ icon button trong box ở Mobile Nav, Mobile Home Hub, Kho thiết bị, Thành viên và Dự án trên màn 360px–390px.',
      'Bổ sung gợi ý tên nút khi nhấn trên mobile, căn lại tiêu đề hướng dẫn Workflow (i), tránh tràn khung ngang và giữ nút nổi ADM nằm gọn phía trên thanh điều hướng đáy.',
      'Chuẩn hóa lớp phủ menu mobile trong suốt đồng bộ và đảm bảo vùng chạm nút điều hướng tối thiểu 44px.',
    ],
  },
  {
    id: 'software-update-tabs',
    title: 'Software Update & Cơ chế · Tinh chỉnh UX/UI các tab',
    tag: 'Workspace',
    icon: 'sliders',
    tone: 'blue',
    summary: 'Đưa kiểm tra cập nhật và tài liệu Cơ chế vào menu cá nhân, bổ sung nhãn Phase và hoàn thiện các tab.',
    highlights: [
      'Nhãn Phase trong Tất cả Công việc: hiển thị badge Phase cạnh tiêu đề công việc (cả bảng Desktop lẫn thẻ Mobile) để phân biệt ngay task thuộc giai đoạn quy trình (Workflow Phase).',
      'Chuyển kiểm tra cập nhật (Update now), chi tiết bản phát hành và tài liệu Cơ chế dạng inline vào menu cá nhân (bỏ popup gián đoạn khi vừa mở app).',
      'Cập nhật thẻ chi tiết nhân sự & Tồn đọng ở Năng suất Team (cụm lọc trạng thái có vạch chia |, đồng bộ nền card chuẩn Light/Dark).',
      'Hoàn thiện bố cục, xuống dòng tiêu đề dài, bộ lọc phòng ban/PIC/lịch ngày và theo dõi số lượng qua Workflow, Dự án / Chiến dịch, Công việc, Năng suất Team, Báo cáo và Kho thiết bị.',
    ],
  },
] as const;

export const SOFTWARE_UPDATE_SECTIONS_EN: readonly SoftwareUpdateSection[] = [
  {
    id: 'light-mode-ui',
    title: 'Light Mode & Visual Refresh',
    tag: 'UI · Theme',
    icon: 'palette',
    tone: 'sky',
    summary: 'Unified soft Light Mode Liquid Glass surfaces alongside crisp contrast in Dark Mode.',
    highlights: [
      'Soft #f4f7fb Light Mode Liquid Glass canvas paired with calibrated Dark Mode contrast.',
      'Full-viewport modals rendered above the Sidebar (z-[10050]) with cleaner dot-free status pills.',
      'Removed blinking sky update dots on Sidebar & Mobile Home avatars; Sidebar brand mark stays static while keeping Intro splash motion.',
    ],
  },
  {
    id: 'smart-navigation',
    title: 'Smart UX/UI & Back Navigation',
    tag: 'Navigation',
    icon: 'navigation',
    tone: 'violet',
    summary: 'In-place Project/Campaign quick editing inside the active Detail Drawer (without switching tabs) and manual Sidebar Left toggle.',
    highlights: [
      'Added touch-sized Back buttons (ArrowLeft) in the top header across Task, Subtask, Project, Campaign, and Calendar drawers.',
      'Smart UX in-place Detail Drawer (without switching tabs): click the quick back button (← Project / ← Campaign) or Project/Campaign badge inside Task/Subtask details on All Tasks, My Calendar, and Workflow Management to view & edit the parent Project/Campaign (ProjectCampaignDetailPanel) inside the active drawer without switching tabs.',
      'Manual & persistent Sidebar Left collapse: Sidebar Left toggles only via its collapse/expand button (removed auto-collapse on edge drag or double-click) and keeps its collapsed state across tab switches and window focus (sidebar_collapsed).',
      'Detail drawers collapse only on empty canvas clicks while staying open on controls; Delete/Hide confirmations anchor beside action triggers.',
    ],
  },
  {
    id: 'dropdown-crop-blur',
    title: 'Consistent Dropdowns & Text Crop Blur',
    tag: 'Dropdown',
    icon: 'layers',
    tone: 'indigo',
    summary: 'Separated Dropdown glass from full-screen Modals with local backdrop blur and clean ellipsis fade.',
    highlights: [
      'Separated Dropdowns (.dropdown-liquid-glass with local blur and subtle brand shadow) from full-screen Popups/Modals (backdrop-blur-sm).',
      'Portaled the Workflow Project/Campaign selector (WorkflowScopeHeader) outside .card-hub so underlying tracks blur smoothly in Light & Dark Mode.',
      'Applied minmax(0,1fr) grid tracks so long titles truncate cleanly with ... and right-edge Crop Blur fade without overlapping [Project] / [Campaign] badges.',
    ],
  },
  {
    id: 'profile-notifications',
    title: 'Profile Settings & Notifications',
    tag: 'Profile',
    icon: 'bell',
    tone: 'emerald',
    summary: 'Quick avatar upload & Appearance/Language switches inside Account Dropdown, plus unified Profile and notification controls.',
    highlights: [
      'Quick avatar change in Account Dropdown: moved the avatar upload & crop trigger (with pencil badge) from the Sidebar footer up to the Account Dropdown header avatar, preventing accidental clicks and eliminating tooltip overlap over Sign out.',
      'Light/Dark Appearance & VIE/ENG Language when collapsed: when Sidebar Left is collapsed, the Account Dropdown includes quick Appearance (Light/Dark) and Language (VIE/ENG) toggles matching Mobile UI/UX.',
      'Grouped Edit Profile, Mute Notifications, and the new Disable Intro switch (synced per account) inside the Profile gear menu.',
      'Pinned toast notifications to the top-right corner with full-history expansion.',
      'Aligned Dark Mode Liquid Glass surface and contrast for Header and Sidebar notification bell dropdowns.',
    ],
  },
  {
    id: 'responsive-mobile',
    title: 'Responsive Mobile & Icon Alignment',
    tag: 'Mobile',
    icon: 'smartphone',
    tone: 'amber',
    summary: 'Balanced icon alignment across narrow 360px–390px viewports and prevented control overlap.',
    highlights: [
      'Centered icon buttons accurately inside Mobile Nav, Mobile Home Hub, Assets, Members, and Projects on 360px–390px viewports.',
      'Added mobile action hints on tap, refined the Workflow (i) guide header wrap, and kept the floating ADM button clear above the bottom MobileNav.',
      'Harmonized transparent mobile menu overlays and enforced 44px minimum touch targets on mobile drawer controls.',
    ],
  },
  {
    id: 'software-update-tabs',
    title: 'Software Update & Cross-Tab Refinements',
    tag: 'Workspace',
    icon: 'sliders',
    tone: 'blue',
    summary: 'Dedicated Software Update & inline Mechanism view, Phase task badges, and cross-tab layout polish.',
    highlights: [
      'Phase badge in All Tasks: displays a Phase pill right next to task titles (across both Desktop table rows and Mobile cards) to highlight tasks linked to a Workflow Phase.',
      'Moved manual version checks (Update now), release notes, and the inline Operating Guide into the personal menu without startup interruption popups.',
      'Updated Team Workload staff cards & Backlog panel with pipe-separated | status filters and unified Light/Dark card surfaces.',
      'Polished layouts, multiline wrapping, Department/PIC/Date filters, and quantity tracking across Workflow, Projects / Campaigns, Tasks, Team Workload, Reports, and Assets.',
    ],
  },
] as const;

export const SOFTWARE_UPDATE_NOTES_VI = SOFTWARE_UPDATE_SECTIONS_VI.map(
  (section) => `${section.title}: ${section.summary}`
);

export const SOFTWARE_UPDATE_NOTES_EN = SOFTWARE_UPDATE_SECTIONS_EN.map(
  (section) => `${section.title}: ${section.summary}`
);

export const SOFTWARE_UPDATE_NOTES = SOFTWARE_UPDATE_NOTES_VI;

export type UpdateStatusPhase = 'checking' | 'update_available' | 'up_to_date';

const SECTION_TONE_CLASSES: Record<
  SoftwareUpdateSection['tone'],
  { iconBox: string; tag: string }
> = {
  sky: {
    iconBox:
      'bg-sky-500/12 text-[#002e6d] border-sky-300/70 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/35',
    tag: 'bg-sky-50 text-[#002e6d] border-sky-200/80 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60',
  },
  violet: {
    iconBox:
      'bg-violet-500/12 text-violet-700 border-violet-300/70 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/35',
    tag: 'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
  },
  indigo: {
    iconBox:
      'bg-indigo-500/12 text-indigo-700 border-indigo-300/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/35',
    tag: 'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60',
  },
  emerald: {
    iconBox:
      'bg-emerald-500/12 text-emerald-700 border-emerald-300/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35',
    tag: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
  },
  amber: {
    iconBox:
      'bg-amber-500/12 text-amber-700 border-amber-300/70 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35',
    tag: 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
  },
  blue: {
    iconBox:
      'bg-blue-500/12 text-[#002e6d] border-blue-300/70 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/35',
    tag: 'bg-blue-50 text-[#002e6d] border-blue-200/80 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
  },
};

const renderSectionIcon = (icon: SoftwareUpdateSectionIcon) => {
  switch (icon) {
    case 'palette':
      return <Palette size={17} />;
    case 'navigation':
      return <Navigation size={17} />;
    case 'layers':
      return <Layers size={17} />;
    case 'bell':
      return <Bell size={17} />;
    case 'smartphone':
      return <Smartphone size={17} />;
    case 'sliders':
      return <SlidersHorizontal size={17} />;
  }
};

export const SoftwareUpdate: React.FC = () => {
  const lang = useUiStore((s) => s.lang);
  const isEn = lang === 'en';

  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(() =>
    appUpdateService.getUpdateInfo()
  );
  const [statusPhase, setStatusPhase] = useState<UpdateStatusPhase>('checking');
  const [showMechanismInline, setShowMechanismInline] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  const runUpdateCheck = useCallback(async (cancelledRef?: { current: boolean }) => {
    setStatusPhase('checking');

    try {
      const [hasNewVersion, hasWaitingSw] = await Promise.all([
        appUpdateService.checkForUpdates(true),
        appUpdateService.hasWaitingServiceWorker(),
        new Promise<void>((resolve) => setTimeout(resolve, 420)),
      ]);

      if (cancelledRef?.current) return;

      const available = Boolean(
        hasNewVersion || hasWaitingSw || appUpdateService.getUpdateInfo()
      );
      setStatusPhase(available ? 'update_available' : 'up_to_date');
    } catch {
      if (!cancelledRef?.current) {
        setStatusPhase(appUpdateService.getUpdateInfo() ? 'update_available' : 'up_to_date');
      }
    }
  }, []);

  useEffect(() => {
    const cancelledRef = { current: false };
    void runUpdateCheck(cancelledRef);

    const unsubscribe = appUpdateService.subscribe((info) => {
      setUpdateInfo(info);
      if (info) {
        setStatusPhase('update_available');
      }
    });

    return () => {
      cancelledRef.current = true;
      unsubscribe();
    };
  }, [runUpdateCheck]);

  const handleUpdateAction = async () => {
    if (isUpdating || statusPhase === 'checking') return;

    if (statusPhase === 'up_to_date') {
      await runUpdateCheck();
      return;
    }

    setIsUpdating(true);
    try {
      toast.loading(
        isEn ? 'Applying update...' : 'Đang cập nhật phiên bản mới...',
        { id: 'app-update-action' }
      );
      await appUpdateService.reloadApp();
    } finally {
      setIsUpdating(false);
    }
  };

  const hasAvailableUpdate = statusPhase === 'update_available' || Boolean(updateInfo);
  const sections = isEn ? SOFTWARE_UPDATE_SECTIONS_EN : SOFTWARE_UPDATE_SECTIONS_VI;
  const buildDateLabel = displayDate(updateInfo?.builtAt || appUpdateService.getBuildTime(), '16/11/2026');

  const statusHeadline =
    statusPhase === 'checking'
      ? isEn
        ? 'Checking...'
        : 'Đang kiểm tra...'
      : hasAvailableUpdate
        ? isEn
          ? 'Update ready'
          : 'Có bản mới'
        : isEn
          ? 'Up to date'
          : 'Mới nhất';

  const statusSubline =
    statusPhase === 'checking'
      ? isEn
        ? 'Verifying latest release'
        : 'Đang đối chiếu phiên bản'
      : hasAvailableUpdate
        ? updateInfo?.version
          ? `${isEn ? 'Build' : 'Bản'} ${updateInfo.version}`
          : isEn
            ? 'Ready via Update now'
            : 'Bấm Update now để tải'
        : isEn
          ? 'Workspace is synced'
          : 'Đang ở bản mới nhất';

  return (
    <div className="w-full max-w-6xl mx-auto space-y-5 pb-16 pt-1">
      {/* Page Header: Title + Version + Update badge on left; Cơ chế + Action button on right */}
      <header className="grid grid-cols-1 sm:grid-cols-[1fr_auto] items-start sm:items-center gap-4 px-1">
        <div className="grid grid-flow-row sm:grid-flow-col auto-cols-max items-start sm:items-center gap-2.5">
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white leading-none">
              Software Update
            </h1>
            <span className="inline-grid place-items-center px-2.5 py-0.5 rounded-[6px] bg-[#002e6d] dark:bg-sky-600 text-white text-[11px] font-extrabold tracking-wide leading-tight shadow-2xs">
              {SOFTWARE_RELEASE_LABEL}
            </span>
          </div>

          {hasAvailableUpdate && statusPhase !== 'checking' && (
            <span
              role="status"
              className="inline-grid place-items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-500/12 text-[#002e6d] border border-sky-300/60 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/35"
            >
              {isEn ? 'New update available' : 'Có bản cập nhật mới'}
            </span>
          )}
        </div>

        <div className="grid grid-flow-col auto-cols-max items-center gap-2 justify-self-start sm:justify-self-end">
          <button
            type="button"
            aria-expanded={showMechanismInline}
            onClick={() => setShowMechanismInline((prev) => !prev)}
            title={isEn ? 'Read me / Mechanism' : 'Read me / Cơ chế'}
            className={`h-9 px-4 rounded-[8px] border text-xs font-semibold shadow-2xs transition-all cursor-pointer inline-grid grid-flow-col auto-cols-max items-center gap-1.5 ${
              showMechanismInline
                ? 'bg-[#002e6d] text-white border-[#002e6d] dark:bg-sky-600 dark:border-sky-500'
                : 'border-slate-200/90 dark:border-slate-700/80 bg-white/90 dark:bg-[#0f1e36] text-gray-800 dark:text-slate-100 hover:text-[#002e6d] hover:border-blue-300/80 hover:bg-blue-50/70 dark:hover:bg-slate-800'
            }`}
          >
            <BookOpen
              size={14}
              className={showMechanismInline ? 'text-white' : 'text-[#002e6d] dark:text-sky-400'}
            />
            <span>{isEn ? 'Mechanism' : 'Cơ chế'}</span>
          </button>

          <button
            type="button"
            disabled={isUpdating || statusPhase === 'checking'}
            onClick={() => void handleUpdateAction()}
            className={`h-9 px-4 rounded-[8px] text-xs font-bold transition-all cursor-pointer inline-grid grid-flow-col auto-cols-max items-center gap-1.5 disabled:opacity-75 disabled:cursor-wait ${
              hasAvailableUpdate && statusPhase !== 'checking'
                ? 'btn-add-new text-white shadow-sm'
                : 'border border-slate-200/90 dark:border-slate-700/80 bg-white/90 dark:bg-[#0f1e36] text-gray-800 dark:text-slate-100 hover:text-[#002e6d] hover:border-blue-300/80 hover:bg-blue-50/70 dark:hover:bg-slate-800 shadow-2xs'
            }`}
          >
            <RefreshCw
              size={13}
              className={isUpdating || statusPhase === 'checking' ? 'animate-spin' : ''}
            />
            <span>
              {statusPhase === 'checking'
                ? 'Checking for update...'
                : isUpdating
                  ? isEn
                    ? 'Updating...'
                    : 'Đang cập nhật...'
                  : hasAvailableUpdate
                    ? 'Update now'
                    : isEn
                      ? 'Up to date'
                      : 'Đang ở bản mới nhất'}
            </span>
          </button>
        </div>
      </header>

      {/* Release Overview Strip */}
      <section
        aria-label={isEn ? 'Release overview' : 'Tổng quan bản phát hành'}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <div className="card-hub rounded-[12px] p-3.5 sm:p-4 border border-white/90 dark:border-slate-800/80 grid gap-1.5 min-w-0">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 leading-tight break-words lg:truncate">
              {isEn ? 'Version' : 'Phiên bản'}
            </span>
            <span className="w-7 h-7 rounded-[8px] grid place-items-center bg-sky-500/12 text-[#002e6d] dark:bg-sky-500/15 dark:text-sky-300 border border-sky-300/60 dark:border-sky-500/35">
              <Clock size={14} />
            </span>
          </div>
          <p className="text-base sm:text-lg font-extrabold text-gray-900 dark:text-white leading-tight break-words">
            {SOFTWARE_RELEASE_LABEL}
          </p>
          <p className="text-xs font-medium text-gray-600 dark:text-slate-300 leading-tight break-words lg:truncate">
            UX/UI Refresh · {buildDateLabel}
          </p>
        </div>

        <div className="card-hub rounded-[12px] p-3.5 sm:p-4 border border-white/90 dark:border-slate-800/80 grid gap-1.5 min-w-0">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 leading-tight break-words lg:truncate">
              {isEn ? 'Scope' : 'Phạm vi cải tiến'}
            </span>
            <span className="w-7 h-7 rounded-[8px] grid place-items-center bg-violet-500/12 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300 border border-violet-300/60 dark:border-violet-500/35">
              <Layers size={14} />
            </span>
          </div>
          <p className="text-base sm:text-lg font-extrabold text-gray-900 dark:text-white leading-tight break-words">
            {isEn ? `${sections.length} feature groups` : `${sections.length} nhóm tính năng`}
          </p>
          <p className="text-xs font-medium text-gray-600 dark:text-slate-300 leading-tight break-words lg:truncate">
            {isEn
              ? 'UI, Navigation, Dropdown, Profile, Mobile, Tabs'
              : 'Giao diện, Điều hướng, Dropdown, Hồ sơ, Mobile, Các tab'}
          </p>
        </div>

        <div className="card-hub rounded-[12px] p-3.5 sm:p-4 border border-white/90 dark:border-slate-800/80 grid gap-1.5 min-w-0">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 leading-tight break-words lg:truncate">
              {isEn ? 'Display & Devices' : 'Hiển thị & Thiết bị'}
            </span>
            <span className="w-7 h-7 rounded-[8px] grid place-items-center bg-amber-500/12 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 border border-amber-300/60 dark:border-amber-500/35">
              <MonitorSmartphone size={14} />
            </span>
          </div>
          <p className="text-base sm:text-lg font-extrabold text-gray-900 dark:text-white leading-tight break-words">
            Light & Dark
          </p>
          <p className="text-xs font-medium text-gray-600 dark:text-slate-300 leading-tight break-words lg:truncate">
            Desktop · Mobile (360–390px)
          </p>
        </div>

        <div className="card-hub rounded-[12px] p-3.5 sm:p-4 border border-white/90 dark:border-slate-800/80 grid gap-1.5 min-w-0">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 leading-tight break-words lg:truncate">
              {isEn ? 'Release Status' : 'Trạng thái phiên bản'}
            </span>
            <span
              className={`w-7 h-7 rounded-[8px] grid place-items-center border ${
                hasAvailableUpdate && statusPhase !== 'checking'
                  ? 'bg-sky-500/15 text-[#002e6d] border-sky-300/70 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/40'
                  : 'bg-emerald-500/12 text-emerald-700 border-emerald-300/60 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35'
              }`}
            >
              <RefreshCw
                size={14}
                className={statusPhase === 'checking' ? 'animate-spin' : ''}
              />
            </span>
          </div>
          <p className="text-base sm:text-lg font-extrabold text-gray-900 dark:text-white leading-tight break-words">
            {statusHeadline}
          </p>
          <p className="text-xs font-medium text-gray-600 dark:text-slate-300 leading-tight break-words lg:truncate">
            {statusSubline}
          </p>
        </div>
      </section>

      {/* Release Details Card */}
      <section
        aria-labelledby="software-update-details-title"
        className="card-hub rounded-[14px] p-5 sm:p-6 border border-white/90 dark:border-slate-800/80 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-start sm:items-end gap-2 pb-3.5 border-b border-slate-200/70 dark:border-slate-700/70">
          <div className="space-y-1 min-w-0">
            <h2
              id="software-update-details-title"
              className="text-base sm:text-lg font-bold text-gray-900 dark:text-white tracking-tight"
            >
              {isEn ? 'Update Details' : 'Chi tiết bản cập nhật'}
            </h2>
            <p className="text-xs sm:text-[13px] text-gray-600 dark:text-slate-300 leading-relaxed">
              {isEn
                ? 'Summary of UI/UX improvements, navigation upgrades, and cross-tab refinements applied in this release.'
                : 'Tổng hợp các cải tiến giao diện, điều hướng, bộ lọc và trải nghiệm đa thiết bị đã được cập nhật trong phiên bản này.'}
            </p>
          </div>
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-[11px] font-semibold bg-slate-100/90 dark:bg-slate-800/80 text-gray-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/80 shrink-0">
            <span>{SOFTWARE_RELEASE_LABEL}</span>
            <span aria-hidden="true" className="text-gray-400 dark:text-slate-500">·</span>
            <span>{buildDateLabel}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sections.map((section) => {
            const tone = SECTION_TONE_CLASSES[section.tone];
            return (
              <article
                key={section.id}
                className="rounded-[12px] p-4 sm:p-5 bg-slate-50/75 dark:bg-[#071325]/65 border border-slate-200/80 dark:border-slate-700/70 grid grid-rows-[auto_auto_1fr] gap-3 min-w-0"
              >
                <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`w-9 h-9 rounded-[10px] grid place-items-center shrink-0 border ${tone.iconBox}`}
                  >
                    {renderSectionIcon(section.icon)}
                  </span>
                  <h2 className="text-sm sm:text-[15px] font-bold text-gray-900 dark:text-white leading-snug min-w-0 self-center">
                    {section.title}
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-[6px] text-[10px] font-bold uppercase tracking-wide whitespace-nowrap shrink-0 border self-start ${tone.tag}`}
                  >
                    {section.tag}
                  </span>
                </div>

                <p className="text-xs sm:text-[13px] font-semibold text-gray-800 dark:text-slate-100 leading-relaxed">
                  {section.summary}
                </p>

                <ul className="grid grid-cols-1 gap-2 pl-0 list-none text-xs sm:text-[13px] text-gray-600 dark:text-slate-300 leading-relaxed content-start">
                  {section.highlights.map((item) => (
                    <li
                      key={item}
                      className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2"
                    >
                      <CheckCircle2
                        size={14}
                        aria-hidden="true"
                        className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </section>

      {/* Inline Mechanism Guide inside Software Update tab (no fullscreen popup) */}
      <SidebarMechanismModal
        open={showMechanismInline}
        inline
        onClose={() => setShowMechanismInline(false)}
        lang={lang}
      />
    </div>
  );
};

export default SoftwareUpdate;
