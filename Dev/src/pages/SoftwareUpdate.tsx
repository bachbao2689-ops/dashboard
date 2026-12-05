import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Info,
  Layers,
  Lock,
  MonitorSmartphone,
  Navigation,
  Palette,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
} from '../components/common/icons';
import toast from 'react-hot-toast';
import { useUiStore } from '../store/uiStore';
import {
  appUpdateService,
  SOFTWARE_RELEASE_LABEL,
  type UpdateInfo,
} from '../services/appUpdateService';
import { displayDate } from '../lib/workflowHub';
import { SidebarMechanismModal } from '../components/layouts/SidebarMechanismModal';
import { FilterPopover } from '../components/common/filters/FilterPopover';

export type SoftwareUpdateSectionIcon =
  | 'palette'
  | 'navigation'
  | 'layers'
  | 'bell'
  | 'smartphone'
  | 'sliders'
  | 'shield';

export interface SoftwareUpdateSection {
  id: string;
  title: string;
  tag: string;
  icon: SoftwareUpdateSectionIcon;
  tone: 'sky' | 'violet' | 'indigo' | 'emerald' | 'amber' | 'blue';
  group?: 'desktop' | 'mobile';
  summary: string;
  visualType?:
    | 'timeline-5'
    | 'phase-dots'
    | 'filter-no-phase'
    | 'pic-rules'
    | 'scoped-kpis'
    | 'liquid-controls'
    | 'mobile-dock-20'
    | 'chat-inbox-20'
    | 'global-search-20'
    | 'detail-perf-20'
    | 'filter-tap-20'
    | 'admin-tabs-20'
    | 'desktop-sidebar-20'
    | 'desktop-theme-20'
    | 'desktop-tabs-20';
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

export interface SoftwareUpdateVersionEntry {
  version: string;
  releaseDate: string;
  titleVi: string;
  titleEn: string;
  scopeVi: string;
  scopeEn: string;
  detailsSubtitleVi: string;
  detailsSubtitleEn: string;
  sectionsVi: readonly SoftwareUpdateSection[];
  sectionsEn: readonly SoftwareUpdateSection[];
}

export const SOFTWARE_UPDATE_V103_SECTIONS_VI: readonly SoftwareUpdateSection[] = [
  {
    id: 'workflow-timeline-colors',
    title: 'Thanh Timeline 5 màu',
    tag: 'Workflow · Timeline',
    icon: 'sliders',
    tone: 'sky',
    summary: 'Thanh tiến độ tự đổi 5 màu theo hạn chót và tiến độ từng Phase.',
    visualType: 'timeline-5',
    highlights: [
      '5 màu thanh tiến độ tự động cập nhật theo hạn tổng thể và tiến độ từng Phase.',
      'Ngày bắt đầu, hạn chót và số ngày còn lại hiển thị đồng nhất giữa màn hình tổng quan và trang chi tiết.',
    ],
  },
  {
    id: 'phase-dot-hover-badge',
    title: 'Phase Dot & Nhãn Phase',
    tag: 'Phase · UI',
    icon: 'layers',
    tone: 'violet',
    summary: 'Chấm tròn nhỏ gọn theo đúng trạng thái từng Phase, rê chuột xem nhanh tên Phase.',
    visualType: 'phase-dots',
    highlights: [
      '4 màu chấm tròn hiển thị đúng tình trạng thực tế của từng Phase và công việc bên trong.',
      'Góc dưới phải mỗi thẻ luôn hiển thị tổng số Phase (ví dụ: 4 Phases) để dễ theo dõi ngay.',
    ],
  },
  {
    id: 'filter-boxes-no-phase',
    title: '5 Box Filter & No Phase',
    tag: 'Filter · No Phase',
    icon: 'navigation',
    tone: 'emerald',
    summary: '5 ô lọc gọn gàng khớp màu thẻ và chỉ đếm "Chưa có Phase" khi đã bật tạo Phase.',
    visualType: 'filter-no-phase',
    highlights: [
      '5 ô lọc gọn gàng, đổi tên "Đang chạy" thành "Đúng tiến độ" và lọc đúng theo màu thanh tiến độ.',
      'Mục "Chưa có Phase" & "+ Tạo Phase" chỉ hiển thị Dự án/Chiến dịch chưa có Phase nhưng đã bật cho phép tạo Phase.',
    ],
  },
  {
    id: 'closing-status-pic-phase',
    title: 'Phân quyền Hoàn thành & PIC Phase',
    tag: 'Phân quyền · Phase',
    icon: 'shield',
    tone: 'amber',
    summary: 'Chỉ người có thẩm quyền hoặc PIC Phase mới chốt được trạng thái Hoàn thành và Đã hủy.',
    visualType: 'pic-rules',
    highlights: [
      'Chỉ Admin, Manager, Leader hoặc người được giao PIC Phase mới thao tác được trạng thái Hoàn thành / Đã hủy; Staff & Sub-PIC vẫn chuyển các trạng thái triển khai khác bình thường, giữ khóa an toàn ở các trạng thái đóng.',
      'Nhân sự được giao PIC Phase có thể duyệt chuyển Phase trực tiếp qua chặng kế tiếp.',
    ],
  },
  {
    id: 'role-scoped-kpis-stepper',
    title: '4 Ô KPI Theo Cấp Bậc & Lộ Trình',
    tag: 'KPI · Lộ trình',
    icon: 'layers',
    tone: 'blue',
    summary: '4 ô KPI tự động lọc theo phạm vi cấp bậc, làm gọn số lượng và căn thoáng thẻ Chặng.',
    visualType: 'scoped-kpis',
    highlights: [
      '4 ô KPI (Quá hạn, Đến hạn hôm nay, Khối lượng còn lại, Chờ kiểm duyệt) tự động theo dõi đúng công việc thuộc phạm vi cấp bậc đang xem (Toàn dự án / Team / Phase làm PIC / Việc cá nhân) kèm giải thích phạm vi ở biểu tượng (i).',
      'Đưa tóm tắt số lượng (Tổng · Xong · Còn) ra ngoài thẻ Khối lượng còn lại và chuyển "% việc · % quỹ tg" vào bảng chi tiết; căn giữa nhãn Chặng với hiệu ứng đẩy mượt khi rê chuột và tách mô tả mục tiêu Phase xuống chữ xám dưới tiêu đề.',
    ],
  },
  {
    id: 'dark-liquid-glass-consistent-ui',
    title: 'Dark Liquid Glass & Thao Tác Đồng Bộ',
    tag: 'Giao diện · Tiện ích',
    icon: 'palette',
    tone: 'indigo',
    summary: 'Hiệu ứng kính mờ Dark Mode rõ nét, giữ viền sáng khi rê chuột và đồng bộ thao tác toàn Dashboard.',
    visualType: 'liquid-controls',
    highlights: [
      'Áp dụng hiệu ứng kính mờ Liquid Glass cho thẻ, box, nút bấm ở Dark Mode nhưng vẫn giữ viền phát sáng rõ cho Dự án/Chiến dịch khi rê chuột; nút lọc đang bật hiển thị nền kính xanh lá nổi bật, không vạch dọc; menu bộ lọc mở gọn về bên phải.',
      'Bỏ nút Quay lại thừa khi đã ở Bảng chi tiết Dự án / Chiến dịch cha trên toàn Dashboard; đưa biểu tượng (i) sang đầu cột Thời gian và xem nhanh ảnh đính kèm trong bình luận bằng khung hình đầy đủ khi rê chuột.',
    ],
  },
] as const;

export const SOFTWARE_UPDATE_V103_SECTIONS_EN: readonly SoftwareUpdateSection[] = [
  {
    id: 'workflow-timeline-colors',
    title: '5-Color Timeline',
    tag: 'Workflow · Timeline',
    icon: 'sliders',
    tone: 'sky',
    summary: 'Timeline bar automatically updates across 5 colors based on deadlines and Phase progress.',
    visualType: 'timeline-5',
    highlights: [
      '5 timeline colors automatically update based on overall deadlines and Phase progress.',
      'Start dates, deadlines, and days remaining stay consistent between overview cards and the detail header.',
    ],
  },
  {
    id: 'phase-dot-hover-badge',
    title: 'Phase Dots & Card Label',
    tag: 'Phase · UI',
    icon: 'layers',
    tone: 'violet',
    summary: 'Compact Phase dots reflect real Phase status, with clean hover previews and fixed Phase counts.',
    visualType: 'phase-dots',
    highlights: [
      '4 dot colors accurately reflect the real status of each Phase and its tasks.',
      "Each card's bottom-right corner always shows the Phase count (e.g., 4 Phases) at a glance.",
    ],
  },
  {
    id: 'filter-boxes-no-phase',
    title: '5 Filter Boxes & No Phase',
    tag: 'Filter · No Phase',
    icon: 'navigation',
    tone: 'emerald',
    summary: 'Compact 5 filter boxes match card colors and only track "No Phase" when Phase creation is enabled.',
    visualType: 'filter-no-phase',
    highlights: [
      'Compact 5 filter boxes, renamed "Open" to "On Schedule", matching each card\'s timeline color.',
      '"No Phase" & "+ Create Phase" only include Projects/Campaigns with 0 Phases that have Phase creation enabled.',
    ],
  },
  {
    id: 'closing-status-pic-phase',
    title: 'Closing Status & Phase PIC',
    tag: 'Access · Phase',
    icon: 'shield',
    tone: 'amber',
    summary: 'Only authorized leads or the assigned Phase PIC can close tasks as Completed or Canceled.',
    visualType: 'pic-rules',
    highlights: [
      'Only Admin, Manager, Leader, or the assigned Phase PIC can operate Completed or Canceled statuses; Staff & Sub-PICs can still update active progress statuses normally while closing statuses stay safely locked.',
      'Staff assigned as a Phase PIC can approve moving a Phase directly to the next stage.',
    ],
  },
  {
    id: 'role-scoped-kpis-stepper',
    title: 'Role-Scoped KPIs & Stepper',
    tag: 'KPIs · Roadmap',
    icon: 'layers',
    tone: 'blue',
    summary: 'Four KPI cards automatically follow your role scope, pairing tidy task metrics with a cleaner Phase stepper.',
    visualType: 'scoped-kpis',
    highlights: [
      'Four KPI cards (Overdue, Due Today, Remaining Scope, Pending Review) automatically track tasks matching your active scope (Full Project, Team, Phase PIC, or Personal Tasks) with clear scope explanations under the (i) icon.',
      'Moves the task count summary (Total · Done · Left) onto the Remaining Scope card and "% scope · % time left" into its detail panel; centers Phase labels with smooth hover lift and places Phase objective notes in muted gray beneath the title.',
    ],
  },
  {
    id: 'dark-liquid-glass-consistent-ui',
    title: 'Dark Liquid Glass & Consistent UI',
    tag: 'Glass · Controls',
    icon: 'palette',
    tone: 'indigo',
    summary: 'Crisp Dark Mode Liquid Glass surfaces, clear hover borders, and unified controls across the Dashboard.',
    visualType: 'liquid-controls',
    highlights: [
      'Applies Liquid Glass frosting across Dark Mode cards, boxes, and buttons while preserving clear hover glow borders on Projects and Campaigns; active filter buttons show emerald-green frosted glass without vertical stripes, and filter menus open neatly to the right.',
      'Removes the redundant Back button when already inside a parent Project or Campaign detail panel across the Dashboard, moves the (i) info icon to the start of the Timeline column, and shows full-frame previews when hovering comment images.',
    ],
  },
] as const;

export const SOFTWARE_UPDATE_V104_SECTIONS_VI: readonly SoftwareUpdateSection[] = [
  {
    id: 'unified-brand-calendar',
    title: 'Lịch Chuẩn Hóa & Đồng Bộ Màu Thương Hiệu',
    tag: 'Lịch · Bộ lọc',
    icon: 'sliders',
    tone: 'blue',
    summary: 'Đồng bộ một mẫu lịch chọn ngày duy nhất theo màu xanh thương hiệu trên toàn bộ các trang.',
    highlights: [
      'Thống nhất giao diện lịch chọn ngày và lọc khoảng thời gian tại Dự án / Chiến dịch, Tất cả Công việc, Quản lý tiến độ, Báo cáo, Năng suất Team và Lịch làm việc cá nhân.',
      'Toàn bộ nhãn số ngày, thanh chỉ báo ngày bắt đầu / kết thúc, dải ngày đang chọn, nút chọn nhanh và nút Áp dụng sử dụng chung một tông màu xanh thương hiệu đồng nhất trên cả chế độ Sáng và Tối.',
      'Giữ đầy đủ các nút chọn kỳ nhanh chuyên biệt ở trang Báo cáo (Tuần trước, 1 tuần, 1 tháng, 1 quý, 1 năm) và Lịch làm việc (Hôm nay, 3 ngày, 1 tuần, 1 tháng).',
    ],
  },
  {
    id: 'detailed-activity-notifications',
    title: 'Thông Báo & Lịch Sử Hoạt Động Chi Tiết',
    tag: 'Thông báo · Lịch sử',
    icon: 'bell',
    tone: 'emerald',
    summary: 'Hiển thị rõ nội dung thay đổi trước – sau, tên công việc và Dự án / Chiến dịch liên quan.',
    highlights: [
      'Khối Lịch sử hoạt động tại Bảng điều khiển và chuông Thông báo hiển thị chi tiết tên mục vừa thao tác, loại cập nhật cụ thể và nội dung thay đổi từ trạng thái cũ sang trạng thái mới.',
      'Gắn nhãn mã công việc cùng tên Dự án hoặc Chiến dịch cha ngay dưới từng dòng thông báo và cho phép bấm mở trực tiếp đến mục đó.',
    ],
  },
  {
    id: 'smooth-persistent-detail-drawer',
    title: 'Bảng Chi Tiết Cố Định & Tinh Giản Chuyển Động',
    tag: 'Điều hướng · Bảng chi tiết',
    icon: 'navigation',
    tone: 'violet',
    summary: 'Chuyển đổi mượt tại chỗ giữa Công việc và Dự án / Chiến dịch mà không trượt lặp lại.',
    highlights: [
      'Khi đang mở bảng chi tiết bên phải và bấm chuyển giữa Công việc con với Dự án / Chiến dịch cha, nội dung chuyển đổi trực tiếp trong cùng một khung cố định, không chạy lại hiệu ứng trượt ngang.',
      'Loại bỏ nút Quay lại dư thừa khi đang xem trực tiếp Dự án hoặc Chiến dịch chính trên Tất cả Công việc, Quản lý tiến độ và Lịch cá nhân; đồng bộ thẻ tóm tắt Người phụ trách, Thời gian, Người tạo và Phòng ban.',
    ],
  },
  {
    id: 'crisp-vector-icons-board',
    title: 'Hệ Biểu Tượng Sắc Nét & Thẻ Bảng Kanban',
    tag: 'Giao diện · Bảng',
    icon: 'palette',
    tone: 'sky',
    summary: 'Đồng bộ bộ biểu tượng nét mảnh sắc nét và bố cục thẻ Kanban tự co giãn không cắt chữ.',
    highlights: [
      'Chuẩn hóa toàn bộ hệ biểu tượng giao diện sang bộ nét vẽ đồng nhất, hiển thị sắc nét trên mọi độ phân giải màn hình.',
      'Thẻ Dự án / Chiến dịch và Công việc ở chế độ xem Bảng tự động sắp xếp cụm ảnh đại diện người phụ trách và nhãn hạn chót theo độ rộng cột, không bị cắt khuất.',
    ],
  },
] as const;

export const SOFTWARE_UPDATE_V104_SECTIONS_EN: readonly SoftwareUpdateSection[] = [
  {
    id: 'unified-brand-calendar',
    title: 'Unified Calendar & Brand Color',
    tag: 'Calendar · Filters',
    icon: 'sliders',
    tone: 'blue',
    summary: 'A single, consistent date and range calendar styled in unified brand blue across every tab.',
    highlights: [
      'Unified the date picker and date-range filter experience across Projects / Campaigns, All Tasks, Workflow Management, Reports, Team Workload, and My Calendar.',
      'All day-count badges, active Start / End underlines, selected range tracks, quick-select buttons, and Apply actions share one consistent brand palette in both Light and Dark Mode.',
      'Preserves dedicated quick period buttons on Reports (Last Week, 1 Week, 1 Month, 1 Quarter, 1 Year) and My Calendar (Today, 3 Days, 1 Week, 1 Month).',
    ],
  },
  {
    id: 'detailed-activity-notifications',
    title: 'Detailed Notifications & Activity History',
    tag: 'Notifications · History',
    icon: 'bell',
    tone: 'emerald',
    summary: 'Shows clear before-and-after value changes, item titles, and parent Project or Campaign names.',
    highlights: [
      'The Dashboard Activity History panel and Notification bell now display the exact item name, specific action badge, and before-to-after field changes.',
      'Includes task reference codes and parent Project or Campaign context with direct one-click navigation.',
    ],
  },
  {
    id: 'smooth-persistent-detail-drawer',
    title: 'Persistent Detail Drawer & Softer Motion',
    tag: 'Navigation · Drawer',
    icon: 'navigation',
    tone: 'violet',
    summary: 'Switches in-place between Tasks and parent Projects or Campaigns without replaying slide animations.',
    highlights: [
      'Navigating between a child Task and its parent Project or Campaign updates content inside one persistent right drawer shell without sliding in again.',
      'Removed redundant Back buttons when viewing root Projects or Campaigns across All Tasks, Workflow Management, and My Calendar, and aligned the 3-column Owner, Timeline, Creator, and Department summary card.',
    ],
  },
  {
    id: 'crisp-vector-icons-board',
    title: 'Unified Vector Icons & Board Cards',
    tag: 'UI · Board',
    icon: 'palette',
    tone: 'sky',
    summary: 'Crisp unified vector iconography and adaptive Kanban board cards that prevent avatar clipping.',
    highlights: [
      'Standardized all interface icons to a single consistent vector set with uniform stroke weight across every screen.',
      'Kanban board cards automatically adapt owner avatar groups and deadline labels to column width without clipping.',
    ],
  },
] as const;

export const SOFTWARE_UPDATE_V200_SECTIONS_VI: readonly SoftwareUpdateSection[] = [
  {
    id: 'v200-mobile-dock',
    title: 'Mobile Top Bar & Smart Dock 2.0',
    tag: 'Mobile UI',
    icon: 'smartphone',
    tone: 'sky',
    group: 'mobile',
    visualType: 'mobile-dock-20',
    summary: 'Thanh Top Bar phẳng tràn viền cùng dock 4 nút thông minh và lưới chức năng 3×3 mở nhanh.',
    highlights: [
      'Top Bar phẳng tràn viền hiển thị Logo vector sắc nét bên trái và Avatar 32px gọn gàng bên phải.',
      'Thanh dock 4 nút (Recent, Chat, Inbox, Smart Button slot 4 kèm lưới 3×3) và nút tạo nhanh (+) đứng riêng.',
    ],
  },
  {
    id: 'v200-chat-inbox',
    title: 'Chat 2 Bước & Inbox Tách Tab',
    tag: 'Chat · Inbox',
    icon: 'bell',
    tone: 'violet',
    group: 'mobile',
    visualType: 'chat-inbox-20',
    summary: 'Tách luồng Chat Mobile thành 2 bước tập trung và làm gọn Inbox với nút chuyển tab & tìm kiếm tại chỗ.',
    highlights: [
      'Chat Mobile tách 2 bước: Danh sách kênh/DM → Phòng chat full màn hình.',
      'Inbox tách nút Inbox | Thông báo, bộ lọc tổng, tìm kiếm tại chỗ và menu thao tác (...).',
    ],
  },
  {
    id: 'v200-global-search',
    title: 'Tìm kiếm Toàn cục từ Top Bar',
    tag: 'Tìm kiếm',
    icon: 'navigation',
    tone: 'indigo',
    group: 'mobile',
    visualType: 'global-search-20',
    summary: 'Bấm Tìm kiếm mở ngay Search Dropdown trượt từ Top Bar ở mọi tab và tự đóng khi chọn kết quả.',
    highlights: [
      'Nút Tìm kiếm mở Search Dropdown trượt từ Top Bar xuống kèm nền tối ở mọi tab và tự đóng khi chọn kết quả.',
      'Tab Hoạt động giữ nguyên vị trí trong lưới dropup 3×3 và có thể ghim vào slot 4 bình thường.',
    ],
  },
  {
    id: 'v200-detail-perf',
    title: 'Detail Tràn Viền & Tối Ưu Máy Yếu',
    tag: 'Hiệu năng',
    icon: 'layers',
    tone: 'emerald',
    group: 'mobile',
    visualType: 'detail-perf-20',
    summary: 'Detail full màn hình 100dvh, nền đặc sạch không viền/shadow và tắt animation trượt + blur trên Mobile.',
    highlights: [
      'Detail Task / Project / Campaign hiển thị full màn hình 100dvh, tự ẩn Top Bar & Dock, bỏ viền/shadow/rim glow với nền đặc #ffffff (Light) & #0a192f (Dark).',
      'Tắt animation trượt và hiệu ứng blur khi mở Detail hoặc Tạo mới để giảm giật lag trên thiết bị cấu hình yếu.',
    ],
  },
  {
    id: 'v200-filter-tap',
    title: 'Bộ Lọc Trượt Ngang & Chạm Mở Thẳng',
    tag: 'UX Mobile',
    icon: 'sliders',
    tone: 'amber',
    group: 'mobile',
    visualType: 'filter-tap-20',
    summary: 'Đồng bộ thanh lọc trượt ngang trên Projects/Campaigns & Tiến độ; chạm tên task trên Mobile mở thẳng Detail.',
    highlights: [
      'Thanh lọc trượt ngang đồng bộ giữa Projects/Campaigns & Tiến độ.',
      'Tắt sửa nhanh inline trên danh sách Mobile (chạm tên task mở thẳng Detail), giữ nguyên sửa nhanh & phím Escape trên Desktop.',
    ],
  },
  {
    id: 'v200-admin-tabs',
    title: 'Ẩn Tab Dành Riêng Cho Admin',
    tag: 'Phân quyền',
    icon: 'shield',
    tone: 'blue',
    group: 'mobile',
    visualType: 'admin-tabs-20',
    summary: 'Tạm ẩn và khóa truy cập 3 tab chỉ dành cho Admin trên thanh điều hướng, Tìm kiếm và URL trực tiếp.',
    highlights: [
      'Tạm ẩn & khóa truy cập 3 tab chỉ Admin thấy (Org Chart, So sánh kỳ, Tạo biểu đồ) trên Sidebar và Tìm kiếm.',
      'Chặn truy cập qua URL trực tiếp ngoài phạm vi phân quyền Admin.',
    ],
  },
  {
    id: 'v200-desktop-sidebar',
    title: 'Desktop Sidebar Left & Menu Cài Đặt Mới',
    tag: 'Desktop · Sidebar',
    icon: 'navigation',
    tone: 'sky',
    group: 'desktop',
    visualType: 'desktop-sidebar-20',
    summary: 'Global Rail + Drill-Tree Sidebar trái điều hướng theo cụm và menu Cài đặt phân tầng 3 nhóm gọn gàng.',
    highlights: [
      'Global Rail + Drill-Tree Sidebar trái điều hướng nhanh theo cụm (Công việc, Chat, Thiết bị, Thành viên, Báo cáo) kèm tìm kiếm nhanh ⌘K / Ctrl+K.',
      'Menu Cài đặt phân tầng System (Âm báo, Giao diện, Ngôn ngữ, Intro), Liquid Glass và Personal (Đổi mật khẩu, Software Update) — bấm nhóm nào chỉ hiện đúng danh sách nhóm đó.',
    ],
  },
  {
    id: 'v200-desktop-theme',
    title: 'Setting Theme & Vật Liệu Liquid Glass',
    tag: 'Desktop · Theme',
    icon: 'palette',
    tone: 'violet',
    group: 'desktop',
    visualType: 'desktop-theme-20',
    summary: 'Chuyển đổi nhanh Light / Dark Mode cùng 2 vật liệu Default & Liquid Metal Blue và bộ thanh trượt tinh chỉnh.',
    highlights: [
      'Chuyển đổi nhanh Light / Dark Mode kết hợp 2 vật liệu Default và Liquid Metal Blue đồng bộ toàn bộ Card, Dropdown và Detail Drawer.',
      'Bộ thanh trượt tùy chỉnh trực tiếp Ánh sáng nền, Độ mờ, Bão hòa, Viền sáng, Xoay & Độ dày viền kèm nút Reset mặc định.',
    ],
  },
  {
    id: 'v200-desktop-tabs',
    title: 'Đổi Mới Trên Các Tab Desktop',
    tag: 'Desktop · Tabs',
    icon: 'layers',
    tone: 'indigo',
    group: 'desktop',
    visualType: 'desktop-tabs-20',
    summary: 'Sửa nhanh tiêu đề/số lượng trực tiếp trên dòng, Detail Drawer cố định và tinh gọn luồng Chat & Inbox.',
    highlights: [
      'Tổng quan, Dự án & Tiến độ: Sửa nhanh tiêu đề, số lượng trực tiếp trên dòng (Enter lưu / Esc hủy) và mở Detail Drawer cố định bên phải không trượt lặp.',
      'Chat & Inbox: Kênh Chat tách Tin nhắn | Bài đăng; Inbox gộp nút Inbox | Thông báo kèm bộ lọc nhanh; giữ quyền ẩn 3 tab Admin-only (Org Chart, So sánh kỳ, Chart Builder).',
    ],
  },
] as const;

export const SOFTWARE_UPDATE_V200_SECTIONS_EN: readonly SoftwareUpdateSection[] = [
  {
    id: 'v200-mobile-dock',
    title: 'Mobile Top Bar & Smart Dock 2.0',
    tag: 'Mobile UI',
    icon: 'smartphone',
    tone: 'sky',
    group: 'mobile',
    visualType: 'mobile-dock-20',
    summary: 'Full-bleed flat Top Bar paired with a 4-slot smart dock, 3×3 quick grid, and dedicated + button.',
    highlights: [
      'Full-bleed flat Top Bar with crisp vector Logo on the left and a compact 32px Avatar on the right.',
      '4-button bottom dock (Recent, Chat, Inbox, Smart Button slot 4 + 3×3 grid) with a standalone Quick Create (+) button.',
    ],
  },
  {
    id: 'v200-chat-inbox',
    title: '2-Step Chat & Split-Tab Inbox',
    tag: 'Chat · Inbox',
    icon: 'bell',
    tone: 'violet',
    group: 'mobile',
    visualType: 'chat-inbox-20',
    summary: 'Focused 2-step Mobile Chat flow and streamlined Inbox with sliding tab buttons and inline search.',
    highlights: [
      'Mobile Chat separates Channel/DM list from full-screen conversation room.',
      'Inbox features sliding Inbox | Notifications tabs, unified Filter, inline Search, and (...) actions menu.',
    ],
  },
  {
    id: 'v200-global-search',
    title: 'Top Bar Global Search',
    tag: 'Search',
    icon: 'navigation',
    tone: 'indigo',
    group: 'mobile',
    visualType: 'global-search-20',
    summary: 'Tap Search from any tab to slide down Universal Search from the Top Bar and auto-close on selection.',
    highlights: [
      'Search opens a top-down Search Dropdown with dimmed backdrop across every tab and closes automatically when picking a result.',
      'Activity (Updates) stays available in the 3×3 dropup grid and can still be pinned to slot 4.',
    ],
  },
  {
    id: 'v200-detail-perf',
    title: 'Full-Bleed Detail & Low-End Perf',
    tag: 'Performance',
    icon: 'layers',
    tone: 'emerald',
    group: 'mobile',
    visualType: 'detail-perf-20',
    summary: 'True 100dvh full-screen Detail panels with solid backgrounds and zero slide/blur overhead on Mobile.',
    highlights: [
      'Task / Project / Campaign Details open at 100dvh full-screen, hiding Top Bar & Dock with solid #ffffff (Light) / #0a192f (Dark) and no border/shadow/rim glow.',
      'Disabled slide animations and GPU blur on Detail & Create drawers to keep low-end mobile devices smooth.',
    ],
  },
  {
    id: 'v200-filter-tap',
    title: 'Sliding Filter Bar & Direct Tap',
    tag: 'Mobile UX',
    icon: 'sliders',
    tone: 'amber',
    group: 'mobile',
    visualType: 'filter-tap-20',
    summary: 'Unified horizontal sliding filters on Projects/Campaigns & Workflow; tapping tasks on Mobile opens Detail directly.',
    highlights: [
      'Unified sliding filter bar across Projects/Campaigns & Workflow.',
      'Disabled inline quick-edit on Mobile lists (tapping opens Detail directly), while preserving inline edit & Escape on Desktop.',
    ],
  },
  {
    id: 'v200-admin-tabs',
    title: 'Admin-Only Tabs Guarded',
    tag: 'Access',
    icon: 'shield',
    tone: 'blue',
    group: 'mobile',
    visualType: 'admin-tabs-20',
    summary: 'Temporarily hid and guarded 3 Admin-only tabs across Sidebar, Search, and direct URLs.',
    highlights: [
      'Hid and locked 3 Admin-only tabs (Org Chart, Period Compare, Chart Builder) across Sidebar and Search.',
      'Direct URL navigation is guarded outside Admin access.',
    ],
  },
  {
    id: 'v200-desktop-sidebar',
    title: 'Desktop Left Sidebar & Grouped Settings',
    tag: 'Desktop · Sidebar',
    icon: 'navigation',
    tone: 'sky',
    group: 'desktop',
    visualType: 'desktop-sidebar-20',
    summary: 'Left Global Rail + Drill-Tree navigation by workspace cluster and a clean 3-group Settings menu.',
    highlights: [
      'Global Rail + Drill-Tree Sidebar navigates by cluster (Work, Chat, Assets, Members, Reports) with instant ⌘K / Ctrl+K universal search.',
      'Grouped Settings menu for System (Sound, Appearance, Language, Intro), Liquid Glass, and Personal (Change Password, Software Update) — each group shows only its own items.',
    ],
  },
  {
    id: 'v200-desktop-theme',
    title: 'Theme & Liquid Glass Material Settings',
    tag: 'Desktop · Theme',
    icon: 'palette',
    tone: 'violet',
    group: 'desktop',
    visualType: 'desktop-theme-20',
    summary: 'Switch Light / Dark Mode with Default & Liquid Metal Blue materials and live glass slider controls.',
    highlights: [
      'Fast Light / Dark Mode switching paired with Default and Liquid Metal Blue materials across every Card, Dropdown, and Detail Drawer.',
      'Live sliders for Backdrop Light, Blur, Saturation, Specular Rim, Rim Angle & Thickness with a one-click Reset.',
    ],
  },
  {
    id: 'v200-desktop-tabs',
    title: 'Desktop Tab Improvements',
    tag: 'Desktop · Tabs',
    icon: 'layers',
    tone: 'indigo',
    group: 'desktop',
    visualType: 'desktop-tabs-20',
    summary: 'Inline quick-edit with Enter/Esc, persistent right Detail Drawer, and streamlined Chat & Inbox tabs.',
    highlights: [
      'Overview, Projects & Workflow: Edit titles and quantities inline (Enter to save / Esc to cancel) with a persistent right Detail Drawer.',
      'Chat & Inbox: Channels split Messages | Posts; Inbox groups Inbox | Notifications tabs with quick filters while keeping 3 Admin-only tabs guarded.',
    ],
  },
] as const;

export const SOFTWARE_UPDATE_VERSIONS: readonly SoftwareUpdateVersionEntry[] = [
  {
    version: 'Ver 2.0',
    releaseDate: '05/12/2026',
    titleVi: 'Desktop & Mobile UX/UI 2.0, Tìm Kiếm Toàn Cục & Tối Ưu Hiệu Năng',
    titleEn: 'Desktop & Mobile UX/UI 2.0, Global Search & Performance',
    scopeVi: 'Desktop Sidebar & Theme/Liquid Glass, Các Tab Desktop, Mobile Top Bar & Dock, Chat/Inbox, Tìm Kiếm Toàn Cục & Phân Quyền Admin',
    scopeEn: 'Desktop Sidebar & Theme/Liquid Glass, Desktop Tabs, Mobile Top Bar & Dock, Chat/Inbox, Global Search & Admin Guards',
    detailsSubtitleVi:
      'Tổng hợp nâng cấp Ver 2.0 trên cả Desktop (Sidebar Left & Menu Cài đặt phân tầng, Setting Theme/Liquid Glass, sửa nhanh & luồng các Tab) và Mobile (Top Bar phẳng & Smart Dock, Chat 2 bước & Inbox tách tab, Tìm kiếm Toàn cục, Detail tràn viền không giật lag và khóa 3 tab Admin).',
    detailsSubtitleEn:
      'Summary of Ver 2.0 upgrades across Desktop (Left Sidebar & grouped Settings menu, Theme/Liquid Glass controls, inline quick-edit & Tab refinements) and Mobile (flat Top Bar & Smart Dock, 2-step Chat & split-tab Inbox, Top Bar Global Search, full-bleed Detail drawers, and Admin-only tab guards).',
    sectionsVi: SOFTWARE_UPDATE_V200_SECTIONS_VI,
    sectionsEn: SOFTWARE_UPDATE_V200_SECTIONS_EN,
  },
  {
    version: 'Ver 1.04',
    releaseDate: '20/11/2026',
    titleVi: 'Calendar Đồng Bộ, Thông Báo Chi Tiết & Drawer Mượt',
    titleEn: 'Unified Calendar, Detailed Notifications & Persistent Drawer',
    scopeVi: 'Lịch Màu Thương Hiệu, Thông Báo & Lịch Sử Chi Tiết, Drawer Cố Định, Biểu Tượng Mới',
    scopeEn: 'Brand Calendar, Detailed Notifications & History, Persistent Drawer, Unified Icons',
    detailsSubtitleVi:
      'Tổng hợp các nâng cấp Ver 1.04: chuẩn hóa lịch chọn ngày đồng bộ một màu thương hiệu trên toàn Dashboard, làm giàu chi tiết Thông báo & Lịch sử hoạt động, gộp bảng chi tiết cố định không trượt lặp lại và đồng bộ bộ biểu tượng mới.',
    detailsSubtitleEn:
      'Summary of Ver 1.04 upgrades: unified brand-colored calendar across all tabs, context-enriched Notifications & Activity History, persistent in-place detail drawers with softer motion, and unified vector icons.',
    sectionsVi: SOFTWARE_UPDATE_V104_SECTIONS_VI,
    sectionsEn: SOFTWARE_UPDATE_V104_SECTIONS_EN,
  },
  {
    version: 'Ver 1.03',
    releaseDate: '18/11/2026',
    titleVi: 'Workflow Management & Tracking',
    titleEn: 'Workflow Management & Tracking',
    scopeVi: 'Timeline 5 màu, Chấm Phase, 5 Ô lọc, Phân quyền PIC Phase, 4 Ô KPI & Dark Liquid Glass',
    scopeEn: '5-Color Timeline, Phase Dots, 5 Filters, Phase PIC Rules, Role KPIs & Dark Liquid Glass',
    detailsSubtitleVi:
      'Tổng hợp các cải tiến Workflow Management & toàn Dashboard: thanh Timeline 5 màu, chấm tròn Phase, 5 ô lọc theo màu thẻ, quy tắc Chưa có Phase, phân quyền Hoàn thành & PIC Phase, 4 ô KPI theo cấp bậc, thẻ Chặng tinh gọn và giao diện Dark Liquid Glass đồng bộ.',
    detailsSubtitleEn:
      'Summary of Workflow Management & Dashboard updates: 5-color timelines, Phase dots, color-matched 5-box filters, No Phase tracking, Closing Status & Phase PIC rules, role-scoped KPIs, cleaner Phase cards, and Dark Liquid Glass refinements.',
    sectionsVi: SOFTWARE_UPDATE_V103_SECTIONS_VI,
    sectionsEn: SOFTWARE_UPDATE_V103_SECTIONS_EN,
  },
  {
    version: 'Ver 1.02',
    releaseDate: '16/11/2026',
    titleVi: 'UX/UI Refresh',
    titleEn: 'UX/UI Refresh',
    scopeVi: 'Giao diện, Điều hướng, Dropdown, Hồ sơ, Mobile, Các tab',
    scopeEn: 'UI, Navigation, Dropdown, Profile, Mobile, Tabs',
    detailsSubtitleVi:
      'Tổng hợp các cải tiến giao diện, điều hướng, bộ lọc và trải nghiệm đa thiết bị đã được cập nhật trong phiên bản này.',
    detailsSubtitleEn:
      'Summary of UI/UX improvements, navigation upgrades, and cross-tab refinements applied in this release.',
    sectionsVi: SOFTWARE_UPDATE_SECTIONS_VI,
    sectionsEn: SOFTWARE_UPDATE_SECTIONS_EN,
  },
] as const;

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
    case 'shield':
      return <ShieldCheck size={17} />;
  }
};

const renderSectionVisual = (
  visualType: SoftwareUpdateSection['visualType'],
  isEn: boolean
) => {
  if (!visualType) return null;

  if (visualType === 'timeline-5') {
    const items = [
      {
        dot: 'bg-rose-500',
        tone: isEn ? 'Red' : 'Đỏ',
        desc: isEn ? 'Overdue (100%)' : 'Quá hạn (100%)',
        pill: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
      },
      {
        dot: 'bg-amber-500',
        tone: isEn ? 'Amber' : 'Cam',
        desc: isEn
          ? 'Passed Phase / Missing / ≥2 Stuck'
          : 'Vượt Phase / Chưa tạo Phase / ≥2 Phase kẹt',
        pill: 'bg-amber-500/12 text-amber-700 dark:text-[#fbbf24] border-amber-500/30',
      },
      {
        dot: 'bg-emerald-500',
        tone: isEn ? 'Green' : 'Xanh lá',
        desc: isEn
          ? 'Completed / 1 Phase > 2d ahead'
          : 'Hoàn thành / 1 Phase vượt > 2 ngày',
        pill: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      },
      {
        dot: 'bg-sky-500',
        tone: isEn ? 'Blue' : 'Xanh dương',
        desc: isEn ? 'On Schedule (0–2d)' : 'Đúng tiến độ (0–2 ngày)',
        pill: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
      },
      {
        dot: 'bg-slate-400',
        tone: isEn ? 'Gray' : 'Xám',
        desc: isEn ? 'No deadline (0%)' : 'Chưa có hạn (0%)',
        pill: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-400/35',
      },
    ];

    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2.5">
        <div
          aria-hidden="true"
          className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-[10px] font-semibold text-gray-500 dark:text-slate-400"
        >
          <span>{isEn ? 'Start' : 'Bắt đầu'}</span>
          <div className="relative h-2 rounded-full bg-slate-200/90 dark:bg-[#26354d] overflow-hidden">
            <div className="absolute inset-y-0 left-0 w-[64%] rounded-full bg-gradient-to-r from-sky-500 to-blue-500" />
          </div>
          <span>{isEn ? 'Due' : 'Hạn'}</span>
        </div>

        <div className="grid grid-cols-1 gap-1.5 text-[10.5px]">
          {items.map((item) => (
            <div
              key={item.tone}
              className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 min-w-0"
            >
              <span
                className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-1.5 py-0.5 rounded-[5px] text-[10px] font-bold border ${item.pill}`}
              >
                <span aria-hidden="true" className={`w-2 h-2 rounded-full ${item.dot}`} />
                <span>{item.tone}</span>
              </span>
              <span className="text-gray-700 dark:text-slate-200 font-medium truncate" title={item.desc}>
                {item.desc}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (visualType === 'phase-dots') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2.5">
        <div
          aria-hidden="true"
          className="relative h-2 rounded-full bg-slate-200/90 dark:bg-[#26354d] my-1"
        >
          <div className="absolute inset-y-0 left-0 w-[62%] rounded-full bg-gradient-to-r from-sky-500 to-blue-500" />
          <span className="absolute top-1/2 -translate-y-1/2 left-[14%] -translate-x-1/2 w-2 h-2 rounded-full bg-emerald-500/80 dark:bg-emerald-400/80 shadow-xs ring-2 ring-emerald-500/20" />
          <span className="absolute top-1/2 -translate-y-1/2 left-[40%] -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-rose-400/60 ring-offset-1 ring-offset-white dark:ring-offset-slate-900 shadow-xs" />
          <span className="absolute top-1/2 -translate-y-1/2 left-[64%] -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-sky-500 ring-2 ring-sky-400/60 ring-offset-1 ring-offset-white dark:ring-offset-slate-900" />
          <span className="absolute top-1/2 -translate-y-1/2 left-[88%] -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[10px] font-semibold">
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
            <span>{isEn ? 'Not started' : 'Chưa làm'}</span>
          </span>
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
            <span aria-hidden="true" className="w-2 h-2 rounded-full bg-emerald-500/80 dark:bg-emerald-400/80 ring-2 ring-emerald-500/20" />
            <span>{isEn ? 'Done' : 'Hoàn thành'}</span>
          </span>
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 text-sky-700 dark:text-sky-300">
            <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-sky-500 ring-2 ring-sky-400/35" />
            <span>{isEn ? 'Active' : 'Đang làm'}</span>
          </span>
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 text-rose-700 dark:text-rose-300">
            <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-rose-400/35" />
            <span>{isEn ? 'Overdue' : 'Quá hạn'}</span>
          </span>
        </div>

        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 grid grid-cols-1 gap-1.5 text-[10px]">
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
            <span className="text-gray-500 dark:text-slate-400 font-medium">
              {isEn ? 'Hover:' : 'Rê chuột:'}
            </span>
            <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[9.5px] font-extrabold uppercase tracking-tight border bg-sky-500/15 text-sky-700 border-sky-500/30 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-400/40">
              <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-sky-500" />
              <span>PHASE 2</span>
            </span>
            <span className="font-bold text-gray-800 dark:text-slate-100 truncate">
              {isEn ? 'Design' : 'Thiết kế'}
            </span>
          </div>
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5">
            <span className="text-gray-500 dark:text-slate-400 font-medium">
              {isEn ? 'Card badge:' : 'Góc thẻ:'}
            </span>
            <span className="px-2 py-0.5 rounded-[6px] text-[10px] font-bold leading-none border bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30">
              4 Phases
            </span>
            <span className="text-gray-400 dark:text-slate-500 line-through">
              {isEn ? 'On Track' : 'Đúng hạn'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (visualType === 'filter-no-phase') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2.5">
        <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold">
          {[
            { dot: 'bg-sky-500', label: isEn ? 'On Schedule' : 'Đúng tiến độ', cls: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25' },
            { dot: 'bg-amber-500', label: isEn ? 'Due Soon' : 'Sắp hạn', cls: 'bg-amber-500/10 text-amber-700 dark:text-[#fbbf24] border-amber-500/25' },
            { dot: 'bg-rose-500', label: isEn ? 'Overdue' : 'Trễ', cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25' },
            { dot: 'bg-slate-400', label: isEn ? 'No Phase' : 'Chưa có Phase', cls: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-400/30' },
            { dot: 'bg-emerald-500', label: isEn ? 'Completed' : 'Xong', cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25' },
          ].map((box) => (
            <span
              key={box.label}
              className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-1 rounded-[6px] border ${box.cls}`}
            >
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${box.dot}`} />
              <span className="truncate">{box.label}</span>
            </span>
          ))}
        </div>

        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 grid gap-1.5 text-[10.5px]">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="text-gray-700 dark:text-slate-200 font-medium truncate">
              {isEn ? '0 Phases + Creation ON' : '0 Phase + Bật Tạo Phase'}
            </span>
            <span className="px-2 py-0.5 rounded-[5px] text-[10px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 whitespace-nowrap">
              {isEn ? '✓ Shown in No Phase' : '✓ Hiện ở Chưa có Phase'}
            </span>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="text-gray-600 dark:text-slate-300 font-medium truncate">
              {isEn ? '0 Phases + Creation OFF' : '0 Phase + Tắt Tạo Phase'}
            </span>
            <span className="px-2 py-0.5 rounded-[5px] text-[10px] font-bold bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-400/30 whitespace-nowrap">
              {isEn ? '✕ Excluded' : '✕ Không tính vào No Phase'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (visualType === 'pic-rules') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-[10.5px]">
          <span className="text-gray-800 dark:text-slate-100 font-semibold truncate">
            Admin · Manager · Leader · PIC Phase
          </span>
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-0.5 rounded-[5px] text-[10px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 whitespace-nowrap">
            <CheckCircle2 size={11} aria-hidden="true" />
            <span>{isEn ? 'Close · Approve' : 'Hoàn thành · Duyệt'}</span>
          </span>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-[10.5px]">
          <span className="text-gray-600 dark:text-slate-300 font-medium truncate">
            {isEn ? 'Staff · Sub-PIC' : 'Nhân viên · Sub-PIC'}
          </span>
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-0.5 rounded-[5px] text-[10px] font-bold bg-amber-500/12 text-amber-700 dark:text-[#fbbf24] border border-amber-500/30 whitespace-nowrap">
            <Lock size={11} aria-hidden="true" />
            <span>{isEn ? 'Closing Locked' : 'Khóa Hoàn thành / Hủy'}</span>
          </span>
        </div>
        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 grid grid-cols-2 gap-1.5 text-[10px] font-semibold">
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-1 rounded-[6px] border bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25">
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-sky-500" />
            <span className="truncate">{isEn ? 'In Progress · Open' : 'Đang làm · Mở'}</span>
          </span>
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-1 rounded-[6px] border bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-400/30 opacity-80">
            <Lock size={10} aria-hidden="true" />
            <span className="truncate">{isEn ? 'Completed / Canceled' : 'Hoàn thành / Đã hủy'}</span>
          </span>
        </div>
      </div>
    );
  }

  if (visualType === 'scoped-kpis') {
    const kpiBadges = [
      { dot: 'bg-rose-500', label: isEn ? 'Overdue' : 'Quá hạn', cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25' },
      { dot: 'bg-amber-500', label: isEn ? 'Due Today' : 'Đến hạn hôm nay', cls: 'bg-amber-500/10 text-amber-700 dark:text-[#fbbf24] border-amber-500/25' },
      { dot: 'bg-violet-500', label: isEn ? 'Remaining Scope' : 'Khối lượng còn lại', cls: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25' },
      { dot: 'bg-sky-500', label: isEn ? 'Pending Review' : 'Chờ kiểm duyệt', cls: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25' },
    ];
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2.5">
        <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold">
          {kpiBadges.map((item) => (
            <span
              key={item.label}
              className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-1 rounded-[6px] border ${item.cls}`}
            >
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${item.dot}`} />
              <span className="truncate">{item.label}</span>
            </span>
          ))}
        </div>
        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 grid gap-1.5 text-[10px]">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 text-gray-600 dark:text-slate-300 font-medium">
            <Info size={11} className="text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span className="truncate">
              {isEn ? 'All · Team · Phase PIC · Own · Total · Done · Left' : 'Toàn dự án · Team · PIC · Cá nhân · Tổng · Xong · Còn'}
            </span>
          </div>
          <div className="rounded-[7px] px-2.5 py-1.5 bg-slate-100/80 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 grid justify-items-center text-center gap-0.5">
            <span className="px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-violet-500/12 text-violet-700 dark:text-violet-300">
              {isEn ? 'Phase 2' : 'Chặng 2'}
            </span>
            <span className="text-[10.5px] font-bold text-gray-800 dark:text-slate-100">
              {isEn ? 'Design & Production' : 'Thiết kế & Sản xuất'}
            </span>
            <span className="text-[9.5px] text-gray-500 dark:text-slate-400 truncate max-w-full">
              {isEn ? 'Objective notes beneath the title' : 'Mô tả mục tiêu Phase chữ xám dưới tiêu đề'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (visualType === 'mobile-dock-20') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2">
        <div className="h-7 px-2.5 rounded-[7px] bg-slate-50 dark:bg-[#081326] border border-slate-200/80 dark:border-slate-700/80 grid grid-cols-[1fr_auto] items-center">
          <span className="text-[10px] font-extrabold tracking-tight text-[#002e6d] dark:text-sky-300">
            PHUC SINH
          </span>
          <span className="w-5 h-5 rounded-full bg-[#002e6d] dark:bg-sky-500 text-white text-[9px] font-bold grid place-items-center">
            K
          </span>
        </div>
        <div className="grid grid-cols-[1fr_auto] items-center gap-1.5">
          <div className="p-1 rounded-full bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 grid grid-cols-4 gap-1 text-center">
            <span className="py-1 rounded-full text-[9px] font-semibold text-slate-600 dark:text-slate-300">Recent</span>
            <span className="py-1 rounded-full text-[9px] font-semibold text-slate-600 dark:text-slate-300">Chat</span>
            <span className="py-1 rounded-full text-[9px] font-semibold text-slate-600 dark:text-slate-300">Inbox</span>
            <span className="py-1 rounded-full text-[9px] font-bold bg-[#002e6d] dark:bg-sky-500 text-white">Smart ^</span>
          </div>
          <span className="w-7 h-7 rounded-full bg-[#002e6d] dark:bg-sky-500 text-white text-xs font-bold grid place-items-center">
            +
          </span>
        </div>
      </div>
    );
  }

  if (visualType === 'chat-inbox-20') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 text-[10px] font-bold">
          <span className="px-2 py-1 rounded-[6px] bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/70 text-slate-700 dark:text-slate-200 text-center truncate">
            {isEn ? 'Channels / DM' : 'Kênh / DM'}
          </span>
          <span className="text-violet-600 dark:text-violet-300">→</span>
          <span className="px-2 py-1 rounded-[6px] bg-violet-600 text-white text-center truncate">
            {isEn ? 'Chat Room' : 'Phòng chat'}
          </span>
        </div>
        <div className="p-0.5 rounded-[8px] bg-slate-200/80 dark:bg-slate-800/90 grid grid-cols-2 gap-1 text-[10px] font-bold">
          <span className="py-1 rounded-[6px] bg-white dark:bg-slate-900 text-[#002e6d] dark:text-[#85df7d] text-center shadow-2xs">
            Inbox
          </span>
          <span className="py-1 rounded-[6px] text-slate-600 dark:text-slate-300 text-center">
            {isEn ? 'Notifications' : 'Thông báo'}
          </span>
        </div>
      </div>
    );
  }

  if (visualType === 'global-search-20') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2">
        <div className="h-7 px-2.5 rounded-[8px] bg-slate-100/90 dark:bg-slate-800/90 border border-indigo-200/80 dark:border-indigo-700/60 grid grid-cols-[1fr_auto] items-center gap-2">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {isEn ? 'Search tasks, projects...' : 'Tìm việc, dự án...'}
          </span>
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300">X</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold text-center">
          <span className="py-1 rounded-[6px] bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-700/60 text-indigo-700 dark:text-indigo-300">
            Tasks
          </span>
          <span className="py-1 rounded-[6px] bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-700/60 text-indigo-700 dark:text-indigo-300">
            Projects
          </span>
          <span className="py-1 rounded-[6px] bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-700/60 text-indigo-700 dark:text-indigo-300">
            Members
          </span>
        </div>
      </div>
    );
  }

  if (visualType === 'detail-perf-20') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2">
        <div className="py-1.5 px-2.5 rounded-[7px] bg-emerald-50/80 dark:bg-[#0a192f] border border-emerald-300/70 dark:border-emerald-700/60 text-center text-[10.5px] font-extrabold text-emerald-700 dark:text-emerald-300">
          100dvh Fullscreen
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold text-center">
          <span className="py-1 px-1.5 rounded-[6px] bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 truncate">
            0ms Slide · No Blur
          </span>
          <span className="py-1 px-1.5 rounded-[6px] bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/70 truncate">
            #ffffff / #0a192f
          </span>
        </div>
      </div>
    );
  }

  if (visualType === 'filter-tap-20') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2">
        <div className="px-2 py-1 rounded-[7px] bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/70 grid grid-cols-4 divide-x divide-slate-200 dark:divide-slate-700 text-[9.5px] font-semibold text-center text-slate-700 dark:text-slate-200">
          <span className="truncate px-1">{isEn ? '+ New' : '+ Tạo'}</span>
          <span className="truncate px-1">{isEn ? 'Dept' : 'Phòng ban'}</span>
          <span className="truncate px-1">PIC</span>
          <span className="truncate px-1">{isEn ? 'Status' : 'Trạng thái'}</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold text-center">
          <span className="py-1 px-1.5 rounded-[6px] bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/40 truncate">
            {isEn ? 'Mobile: Open Detail' : 'Mobile: Mở Detail'}
          </span>
          <span className="py-1 px-1.5 rounded-[6px] bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/70 truncate">
            {isEn ? 'Desktop: Quick Edit' : 'Desktop: Sửa nhanh'}
          </span>
        </div>
      </div>
    );
  }

  if (visualType === 'admin-tabs-20') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2">
        <div className="grid grid-cols-3 gap-1 text-[9.5px] font-semibold text-center">
          <span className="py-1 px-1 rounded-[6px] bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 truncate">
            Org Chart
          </span>
          <span className="py-1 px-1 rounded-[6px] bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 truncate">
            {isEn ? 'Compare' : 'So sánh kỳ'}
          </span>
          <span className="py-1 px-1 rounded-[6px] bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 truncate">
            Chart Builder
          </span>
        </div>
        <div className="py-1 px-2 rounded-[6px] bg-blue-600/12 text-blue-700 dark:text-blue-300 border border-blue-500/30 text-center text-[10px] font-bold">
          Admin Only · Guarded
        </div>
      </div>
    );
  }

  if (visualType === 'desktop-sidebar-20') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2">
        <div className="grid grid-cols-[auto_1fr] items-center gap-2">
          <div className="w-6 py-1.5 rounded-[7px] bg-[#002e6d] dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700 grid justify-items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-white/90" />
            <span className="w-2.5 h-1 rounded-full bg-white/45" />
            <span className="w-2.5 h-1 rounded-full bg-white/45" />
          </div>
          <div className="grid grid-cols-3 gap-1 text-[9.5px] font-bold text-center">
            <span className="py-1 px-1 rounded-[6px] bg-sky-500/12 text-[#002e6d] dark:text-sky-300 border border-sky-300/60 dark:border-sky-500/40 truncate">
              System &gt;
            </span>
            <span className="py-1 px-1 rounded-[6px] bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/70 truncate">
              Liquid &gt;
            </span>
            <span className="py-1 px-1 rounded-[6px] bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/70 truncate">
              Personal &gt;
            </span>
          </div>
        </div>
        <div className="py-1 px-2 rounded-[6px] bg-sky-500/12 text-[#002e6d] dark:text-sky-300 border border-sky-400/35 text-center text-[10px] font-bold">
          {'← System · Intro'}
        </div>
      </div>
    );
  }

  if (visualType === 'desktop-theme-20') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2">
        <div className="grid grid-cols-[1fr_auto] items-center gap-1.5">
          <div className="p-0.5 rounded-[7px] bg-slate-200/80 dark:bg-slate-800/90 grid grid-cols-2 gap-0.5 text-[9.5px] font-bold text-center">
            <span className="py-1 px-1.5 rounded-[5px] text-slate-600 dark:text-slate-300 truncate">Default</span>
            <span className="py-1 px-1.5 rounded-[5px] bg-[#002e6d] dark:bg-sky-500 text-white truncate">Metal Blue</span>
          </div>
          <span className="px-2 py-1 rounded-[6px] bg-violet-500/12 text-violet-700 dark:text-violet-300 border border-violet-400/35 text-[9.5px] font-bold whitespace-nowrap">
            Light / Dark
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[9.5px] font-semibold text-slate-600 dark:text-slate-300">
          <div className="grid gap-1">
            <span>Blur</span>
            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div className="h-full w-3/4 rounded-full bg-violet-500" />
            </div>
          </div>
          <div className="grid gap-1">
            <span>Rim</span>
            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div className="h-full w-2/3 rounded-full bg-sky-500" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (visualType === 'desktop-tabs-20') {
    return (
      <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2">
        <div className="grid grid-cols-2 gap-1.5 text-[9.5px] font-bold text-center">
          <span className="py-1 px-1.5 rounded-[6px] bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-700/60 text-indigo-700 dark:text-indigo-300 truncate">
            {isEn ? 'Quick Edit · Enter/Esc' : 'Sửa nhanh · Enter/Esc'}
          </span>
          <span className="py-1 px-1.5 rounded-[6px] bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 text-slate-700 dark:text-slate-200 truncate">
            {isEn ? 'Inbox | Notifications' : 'Inbox | Thông báo'}
          </span>
        </div>
        <div className="py-1 px-2 rounded-[6px] bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-400/35 text-center text-[10px] font-bold truncate">
          {isEn ? 'Chat: Messages | Posts' : 'Chat: Tin nhắn | Bài đăng'}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-[10px] p-3 bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 grid gap-2">
      <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold">
        <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-1 rounded-[6px] border bg-slate-900/90 text-slate-100 border-sky-400/50 dark:bg-slate-800/90">
          <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-sky-400" />
          <span className="truncate">{isEn ? 'Dark Glass · Glow' : 'Kính Dark · Viền sáng'}</span>
        </span>
        <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-1 rounded-[6px] border bg-[#002e6d]/12 text-[#002e6d] border-[#002e6d]/35 dark:bg-[#4eb648]/20 dark:text-[#85df7d] dark:border-[#4eb648]/45">
          <Check size={10} aria-hidden="true" />
          <span className="truncate">{isEn ? 'Active Filter · Emerald' : 'Nút lọc · Xanh lá'}</span>
        </span>
      </div>
      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 grid gap-1.5 text-[10.5px]">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 text-gray-700 dark:text-slate-200 font-medium truncate">
            <Info size={11} className="text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span>{isEn ? 'Start of Timeline col' : 'Đầu cột Thời gian'}</span>
          </span>
          <span className="px-2 py-0.5 rounded-[5px] text-[10px] font-bold bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/30 whitespace-nowrap">
            {isEn ? 'Menu opens right' : 'Menu mở bên phải'}
          </span>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <span className="text-gray-600 dark:text-slate-300 font-medium truncate">
            {isEn ? 'Comment image hover' : 'Ảnh bình luận khi rê chuột'}
          </span>
          <span className="px-2 py-0.5 rounded-[5px] text-[10px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 whitespace-nowrap">
            {isEn ? 'Full-frame preview' : 'Khung hình đầy đủ'}
          </span>
        </div>
      </div>
    </div>
  );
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
  const [downloadPhase, setDownloadPhase] = useState<'idle' | 'downloading' | 'ready'>('idle');
  const [selectedVersion, setSelectedVersion] = useState<string>(SOFTWARE_RELEASE_LABEL);
  const [versionDropdownOpen, setVersionDropdownOpen] = useState(false);
  const versionAnchorRef = useRef<HTMLDivElement>(null);
  const versionPanelRef = useRef<HTMLDivElement>(null);
  const mechanismSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showMechanismInline) return;
    const rafId = window.requestAnimationFrame(() => {
      const target = mechanismSectionRef.current;
      if (!target) return;
      const prefersReducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [showMechanismInline]);

  useEffect(() => {
    if (!versionDropdownOpen) return;
    const handleDocumentClick = (e: MouseEvent) => {
      if (
        versionAnchorRef.current &&
        !versionAnchorRef.current.contains(e.target as Node) &&
        !versionPanelRef.current?.contains(e.target as Node)
      ) {
        setVersionDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocumentClick);
    return () => document.removeEventListener('mousedown', handleDocumentClick);
  }, [versionDropdownOpen]);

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
    if (isUpdating || statusPhase === 'checking' || downloadPhase === 'downloading') return;

    if (!hasAvailableUpdate) {
      await runUpdateCheck();
      return;
    }

    if (downloadPhase === 'idle') {
      setDownloadPhase('downloading');
      try {
        await Promise.all([
          appUpdateService.prepareUpdate(),
          new Promise<void>((resolve) => setTimeout(resolve, 500)),
        ]);
        setDownloadPhase('ready');
        toast.success(
          isEn
            ? 'Update downloaded. Review the release notes below and click Update now.'
            : 'Đã tải xong bản cập nhật mới. Xem chi tiết bên dưới và bấm Update now để cập nhật.',
          { id: 'app-update-action' }
        );
      } catch {
        setDownloadPhase('ready');
      }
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
  const activeVersion =
    SOFTWARE_UPDATE_VERSIONS.find((item) => item.version === selectedVersion) ??
    SOFTWARE_UPDATE_VERSIONS[0];
  const sections = isEn ? activeVersion.sectionsEn : activeVersion.sectionsVi;
  const isLatestRelease = activeVersion.version === SOFTWARE_RELEASE_LABEL;
  const buildDateLabel = isLatestRelease
    ? displayDate(updateInfo?.builtAt || appUpdateService.getBuildTime(), activeVersion.releaseDate)
    : activeVersion.releaseDate;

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
        ? downloadPhase === 'ready'
          ? isEn
            ? 'Downloaded · Click Update now'
            : 'Đã tải xong · Bấm Update now'
          : downloadPhase === 'downloading'
            ? isEn
              ? 'Downloading latest update...'
              : 'Đang tải bản cập nhật...'
            : updateInfo?.version
              ? `${isEn ? 'Build' : 'Bản'} ${updateInfo.version}`
              : isEn
                ? 'Click Download latest update'
                : 'Bấm Tải bản cập nhật mới nhất'
        : isEn
          ? 'Workspace is synced'
          : 'Đang ở bản mới nhất';

  return (
    <div className="w-full max-w-6xl mx-auto space-y-5 pb-16 pt-1">
      {/* Page Header: Title + Version + Update badge on left; Cơ chế + Action button on right */}
      <header className="grid grid-cols-1 sm:grid-cols-[1fr_auto] items-start sm:items-center gap-4">
        <div className="grid grid-flow-row sm:grid-flow-col auto-cols-max items-start sm:items-center gap-2.5">
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white leading-none">
              Software Update
            </h1>
            <div ref={versionAnchorRef} className="relative inline-grid">
              <button
                type="button"
                aria-expanded={versionDropdownOpen}
                aria-haspopup="listbox"
                aria-label={isEn ? 'Select release version' : 'Chọn phiên bản phát hành'}
                onClick={() => setVersionDropdownOpen((prev) => !prev)}
                className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1 rounded-[7px] bg-[#002e6d] hover:bg-[#003b8c] dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-[11px] font-extrabold tracking-wide leading-tight shadow-2xs cursor-pointer transition-colors"
              >
                <span>{activeVersion.version}</span>
                <ChevronDown
                  size={12}
                  aria-hidden="true"
                  className={`transition-transform duration-150 ${versionDropdownOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {versionDropdownOpen && (
                <FilterPopover
                  anchorRef={versionAnchorRef}
                  panelRef={versionPanelRef}
                  align="left"
                  onClose={() => setVersionDropdownOpen(false)}
                  role="listbox"
                  aria-label={isEn ? 'Release version history' : 'Lịch sử phiên bản'}
                  className="dropdown-liquid-glass w-72 sm:w-80 p-1.5 rounded-[12px] grid grid-cols-1 gap-1 animate-in fade-in zoom-in-95 duration-150"
                >
                  {SOFTWARE_UPDATE_VERSIONS.map((item) => {
                    const isSelected = item.version === activeVersion.version;
                    return (
                      <button
                        key={item.version}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          setSelectedVersion(item.version);
                          setVersionDropdownOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-[8px] grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-sky-500/12 text-[#002e6d] dark:bg-sky-500/20 dark:text-sky-200 border border-sky-300/60 dark:border-sky-500/40'
                            : 'text-gray-800 dark:text-slate-200 border border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="grid gap-0.5 min-w-0">
                          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5">
                            <span className="text-xs font-extrabold tracking-wide">
                              {item.version}
                            </span>
                            <span className="text-[10.5px] font-medium text-gray-500 dark:text-slate-400 tabular-nums">
                              {item.releaseDate}
                            </span>
                          </div>
                          <span className="text-[11px] font-medium text-gray-600 dark:text-slate-300 truncate">
                            {isEn ? item.titleEn : item.titleVi}
                          </span>
                        </div>
                        {isSelected && (
                          <Check
                            size={14}
                            aria-hidden="true"
                            className="text-[#002e6d] dark:text-sky-300 shrink-0"
                          />
                        )}
                      </button>
                    );
                  })}
                </FilterPopover>
              )}
            </div>
          </div>

          {hasAvailableUpdate && statusPhase !== 'checking' && (
            <span
              role="status"
              className="inline-grid place-items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-600 border border-rose-300/80 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40"
            >
              {isEn ? 'New' : 'Mới'} · {isEn ? 'Update available' : 'Có bản cập nhật mới'}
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
            disabled={isUpdating || statusPhase === 'checking' || downloadPhase === 'downloading'}
            onClick={() => void handleUpdateAction()}
            className={`h-9 px-4 rounded-[8px] text-xs font-bold transition-all cursor-pointer inline-grid grid-flow-col auto-cols-max items-center gap-1.5 disabled:opacity-75 disabled:cursor-wait ${
              hasAvailableUpdate && statusPhase !== 'checking'
                ? downloadPhase === 'ready'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                  : 'btn-add-new text-white shadow-sm'
                : 'border border-slate-200/90 dark:border-slate-700/80 bg-white/90 dark:bg-[#0f1e36] text-gray-800 dark:text-slate-100 hover:text-[#002e6d] hover:border-blue-300/80 hover:bg-blue-50/70 dark:hover:bg-slate-800 shadow-2xs'
            }`}
          >
            <RefreshCw
              size={13}
              className={isUpdating || statusPhase === 'checking' || downloadPhase === 'downloading' ? 'animate-spin' : ''}
            />
            <span>
              {statusPhase === 'checking'
                ? isEn
                  ? 'Checking for update...'
                  : 'Đang kiểm tra...'
                : downloadPhase === 'downloading'
                  ? isEn
                    ? 'Downloading latest update...'
                    : 'Đang tải bản cập nhật...'
                  : isUpdating
                    ? isEn
                      ? 'Updating...'
                      : 'Đang cập nhật...'
                    : hasAvailableUpdate
                      ? downloadPhase === 'ready'
                        ? 'Update now'
                        : isEn
                          ? 'Download latest update'
                          : 'Tải bản cập nhật mới nhất'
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
            {activeVersion.version}
          </p>
          <p className="text-xs font-medium text-gray-600 dark:text-slate-300 leading-tight break-words lg:truncate">
            {isEn ? activeVersion.titleEn : activeVersion.titleVi} · {buildDateLabel}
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
            {isEn ? activeVersion.scopeEn : activeVersion.scopeVi}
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

      {/* Release Details Card: only reveal pending latest release details after download completes */}
      {isLatestRelease && hasAvailableUpdate && downloadPhase !== 'ready' ? (
        <section
          aria-live="polite"
          className="card-hub rounded-[14px] p-5 sm:p-6 border border-white/90 dark:border-slate-800/80 grid justify-items-center text-center gap-2.5"
        >
          <span className="w-10 h-10 rounded-[10px] grid place-items-center bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300 border border-rose-300/70 dark:border-rose-500/40">
            <RefreshCw size={18} className={downloadPhase === 'downloading' ? 'animate-spin' : ''} />
          </span>
          <h2 className="text-sm sm:text-base font-bold text-gray-900 dark:text-white">
            {downloadPhase === 'downloading'
              ? isEn
                ? 'Downloading the latest update package...'
                : 'Đang tải gói cập nhật mới nhất...'
              : isEn
                ? 'New version is ready to download'
                : 'Đã có bản cập nhật mới sẵn sàng tải về'}
          </h2>
          <p className="text-xs sm:text-[13px] text-gray-600 dark:text-slate-300 max-w-xl">
            {isEn
              ? 'Click "Download latest update" above to fetch the release package and review full Desktop & Mobile changes before clicking "Update now".'
              : 'Bấm "Tải bản cập nhật mới nhất" ở trên để tải gói cập nhật; sau khi tải xong, chi tiết thay đổi sẽ hiển thị bên dưới để bạn xem trước khi bấm "Update now".'}
          </p>
        </section>
      ) : (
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
              {isEn ? activeVersion.detailsSubtitleEn : activeVersion.detailsSubtitleVi}
            </p>
          </div>
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-[11px] font-semibold bg-slate-100/90 dark:bg-slate-800/80 text-gray-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/80 shrink-0">
            <span>{activeVersion.version}</span>
            <span aria-hidden="true" className="text-gray-400 dark:text-slate-500">·</span>
            <span>{buildDateLabel}</span>
          </span>
        </div>

        {(() => {
          const renderSectionCard = (section: SoftwareUpdateSection) => {
            const tone = SECTION_TONE_CLASSES[section.tone];
            return (
              <article
                key={section.id}
                className="rounded-[12px] p-4 sm:p-5 bg-slate-50/75 dark:bg-[#071325]/65 border border-slate-200/80 dark:border-slate-700/70 grid content-start gap-3 min-w-0"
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

                {renderSectionVisual(section.visualType, isEn)}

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
          };

          if (sections.some((s) => Boolean(s.group))) {
            const desktopSections = sections.filter((s) => s.group === 'desktop');
            const mobileSections = sections.filter((s) => s.group === 'mobile');
            return (
              <div className="space-y-6">
                {desktopSections.length > 0 && (
                  <div className="grid gap-3">
                    <div className="grid grid-flow-col auto-cols-max items-center gap-2">
                      <MonitorSmartphone size={15} className="text-[#002e6d] dark:text-sky-400" aria-hidden="true" />
                      <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-gray-900 dark:text-white">
                        Desktop
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-sky-500/12 text-[#002e6d] dark:text-sky-300 border border-sky-300/60 dark:border-sky-500/40">
                        {desktopSections.length} {isEn ? 'items' : 'hạng mục'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {desktopSections.map(renderSectionCard)}
                    </div>
                  </div>
                )}

                {mobileSections.length > 0 && (
                  <div className="grid gap-3">
                    <div className="grid grid-flow-col auto-cols-max items-center gap-2">
                      <Smartphone size={15} className="text-[#002e6d] dark:text-sky-400" aria-hidden="true" />
                      <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-gray-900 dark:text-white">
                        Mobile
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-sky-500/12 text-[#002e6d] dark:text-sky-300 border border-sky-300/60 dark:border-sky-500/40">
                        {mobileSections.length} {isEn ? 'items' : 'hạng mục'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {mobileSections.map(renderSectionCard)}
                    </div>
                  </div>
                )}
              </div>
            );
          }

          return (
            <div className={`grid grid-cols-1 gap-4 ${sections.some((s) => Boolean(s.visualType)) ? 'md:grid-cols-2 xl:grid-cols-3' : 'md:grid-cols-2'}`}>
              {sections.map(renderSectionCard)}
            </div>
          );
        })()}
      </section>
      )}

      {/* Inline Mechanism Guide inside Software Update tab (no fullscreen popup) */}
      <div ref={mechanismSectionRef} className="scroll-mt-4">
        <SidebarMechanismModal
          open={showMechanismInline}
          inline
          onClose={() => setShowMechanismInline(false)}
          lang={lang}
        />
      </div>
    </div>
  );
};

export default SoftwareUpdate;
