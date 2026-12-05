import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { appUpdateService, SOFTWARE_RELEASE_LABEL } from '../src/services/appUpdateService.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEV_SRC_ROOT = path.resolve(__dirname, '../src');

test('appUpdateService tracks release label and update notification subscribers cleanly', () => {
  assert.equal(SOFTWARE_RELEASE_LABEL, 'Ver 1.04');
  assert.equal(appUpdateService.getReleaseLabel(), 'Ver 1.04');

  const events = [];
  const unsubscribe = appUpdateService.subscribe((info) => events.push(info));
  try {
    appUpdateService.triggerUpdate({ version: 'v1.03', title: 'Update Test' });
    const current = appUpdateService.getUpdateInfo();
    assert.ok(current);
    assert.equal(current.version, 'v1.03');
    assert.equal(current.title, 'Update Test');

    appUpdateService.dismissUpdate();
    assert.equal(appUpdateService.getUpdateInfo(), null);
    assert.equal(events.at(-1), null);
  } finally {
    unsubscribe();
    appUpdateService.dismissUpdate();
  }
});

test('appUpdateService.checkForUpdates(true) detects waiting Service Worker when checking manually', async () => {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevFetch = globalThis.fetch;

  const mockWaitingWorker = { postMessage() {} };
  try {
    Object.defineProperty(globalThis, 'window', {
      value: {},
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        serviceWorker: {
          getRegistration: async () => ({
            waiting: mockWaitingWorker,
            update: async () => {},
          }),
          getRegistrations: async () => [{ waiting: mockWaitingWorker, update: async () => {} }],
        },
      },
      configurable: true,
      writable: true,
    });
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({ version: '1799999999999', builtAt: '2026-11-14T04:00:00Z' }),
    });

    const hasWaiting = await appUpdateService.hasWaitingServiceWorker();
    assert.equal(hasWaiting, true);

    const detected = await appUpdateService.checkForUpdates(true);
    assert.equal(detected, true);
    assert.ok(appUpdateService.getUpdateInfo());
  } finally {
    appUpdateService.dismissUpdate();
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
    else delete globalThis.window;
    if (prevNavigator) Object.defineProperty(globalThis, 'navigator', prevNavigator);
    else delete globalThis.navigator;
    globalThis.fetch = prevFetch;
  }
});

test('Software Update tab uses checking default state, Sparkles-free badge, inline Mechanism, and Zero Flexbox', () => {
  const appSrc = fs.readFileSync(path.join(DEV_SRC_ROOT, 'App.tsx'), 'utf8');
  const pageSrc = fs.readFileSync(path.join(DEV_SRC_ROOT, 'pages/SoftwareUpdate.tsx'), 'utf8');
  const mechSrc = fs.readFileSync(
    path.join(DEV_SRC_ROOT, 'components/layouts/SidebarMechanismModal.tsx'),
    'utf8'
  );
  const popupStackSrc = fs.readFileSync(
    path.join(DEV_SRC_ROOT, 'components/features/notifications/NotificationPopupStack.tsx'),
    'utf8'
  );
  const sidebarSrc = fs.readFileSync(path.join(DEV_SRC_ROOT, 'components/layouts/Sidebar.tsx'), 'utf8');
  const topBarSrc = fs.readFileSync(path.join(DEV_SRC_ROOT, 'components/layouts/TopGlobalBar.tsx'), 'utf8');
  const shellSrc = `${sidebarSrc}\n${topBarSrc}`;

  // 1. Route registered & Software Update UX matches feedback
  assert.equal(appSrc.includes('path="software-update"'), true);
  assert.equal(pageSrc.includes('Software Update'), true);
  assert.equal(pageSrc.includes("useState<UpdateStatusPhase>('checking')"), true);
  assert.equal(pageSrc.includes('Checking for update...'), true);
  assert.equal(pageSrc.includes('Update now'), true);
  assert.equal(pageSrc.includes('Sparkles'), false, 'Sparkles icon must be removed from Update pill');
  assert.equal(pageSrc.includes('SidebarMechanismModal'), true);
  assert.match(pageSrc, /<SidebarMechanismModal[\s\S]*\binline\b/, 'Mechanism guide must render inline without popup');
  assert.equal(pageSrc.includes('mechanismSectionRef'), true);
  assert.equal(pageSrc.includes('scrollIntoView'), true);
  assert.equal(pageSrc.includes('SOFTWARE_UPDATE_NOTES_VI'), true);
  assert.equal(pageSrc.includes('SOFTWARE_UPDATE_NOTES_EN'), true);
  assert.equal(pageSrc.includes('SOFTWARE_UPDATE_SECTIONS_VI'), true);
  assert.equal(pageSrc.includes('SOFTWARE_UPDATE_SECTIONS_EN'), true);
  assert.equal(pageSrc.includes('<h2'), true);
  assert.equal(pageSrc.includes('Tắt intro'), true);
  assert.equal(pageSrc.includes('ArrowLeft'), true);
  assert.equal(pageSrc.includes('nút quay lại'), true);
  assert.equal(pageSrc.includes('Dropdown'), true);
  assert.equal(pageSrc.includes('Crop Blur'), true);
  assert.equal(pageSrc.includes('Responsive Mobile'), true);
  assert.equal(pageSrc.includes('Light Mode & Giao diện mới'), true);
  assert.equal(pageSrc.includes('Smart UX/UI'), true);
  assert.equal(pageSrc.includes('Software Update & Cơ chế'), true);
  assert.equal(pageSrc.includes('Hồ sơ & Thông báo nâng cấp'), true);
  assert.equal(pageSrc.includes('Tinh chỉnh UX/UI các tab'), true);
  assert.equal(pageSrc.includes('không nhảy tab'), true);
  assert.equal(pageSrc.includes('without switching tabs'), true);
  assert.equal(pageSrc.includes('Phase'), true);
  assert.equal(pageSrc.includes('Sidebar Left'), true);
  assert.equal(pageSrc.includes('Dropdown Tài khoản'), true);
  assert.equal(pageSrc.includes('Account Dropdown'), true);
  assert.equal(pageSrc.includes('VIE/ENG'), true);
  assert.equal(pageSrc.includes('Sáng/Tối'), true);
  assert.equal(pageSrc.includes('Light/Dark'), true);
  // Ver 1.03 version history dropdown & Workflow Management / Tracking release notes
  assert.equal(pageSrc.includes('SOFTWARE_UPDATE_VERSIONS'), true);
  assert.equal(pageSrc.includes("version: 'Ver 1.04'"), true);
  assert.equal(pageSrc.includes("version: 'Ver 1.03'"), true);
  assert.equal(pageSrc.includes("releaseDate: '18/11/2026'"), true);
  assert.equal(pageSrc.includes("titleVi: 'Workflow Management & Tracking'"), true);
  assert.equal(pageSrc.includes("version: 'Ver 1.02'"), true);
  assert.equal(pageSrc.includes("releaseDate: '16/11/2026'"), true);
  assert.equal(pageSrc.includes("titleVi: 'UX/UI Refresh'"), true);
  assert.equal(pageSrc.includes('ChevronDown'), true);
  assert.equal(pageSrc.includes('aria-expanded={versionDropdownOpen}'), true);
  assert.equal(pageSrc.includes('aria-haspopup="listbox"'), true);
  assert.equal(pageSrc.includes('FilterPopover'), true);
  assert.equal(pageSrc.includes('dropdown-liquid-glass'), true);
  assert.equal(pageSrc.includes('setSelectedVersion(item.version)'), true);
  assert.equal(pageSrc.includes('Workflow · Timeline'), true);
  assert.equal(pageSrc.includes('Phase · UI'), true);
  assert.equal(pageSrc.includes('Filter · No Phase'), true);
  assert.equal(pageSrc.includes('Thanh tiến độ tự đổi 5 màu theo hạn chót và tiến độ từng Phase.'), true);
  assert.equal(pageSrc.includes('Timeline bar automatically updates across 5 colors based on deadlines and Phase progress.'), true);
  assert.equal(pageSrc.includes('Chấm tròn nhỏ gọn theo đúng trạng thái từng Phase, rê chuột xem nhanh tên Phase.'), true);
  assert.equal(pageSrc.includes('Compact Phase dots reflect real Phase status, with clean hover previews and fixed Phase counts.'), true);
  assert.equal(pageSrc.includes('5 ô lọc gọn gàng khớp màu thẻ và chỉ đếm "Chưa có Phase" khi đã bật tạo Phase.'), true);
  assert.equal(pageSrc.includes('Compact 5 filter boxes match card colors and only track "No Phase" when Phase creation is enabled.'), true);
  assert.equal(pageSrc.includes('Đúng tiến độ'), true);
  assert.equal(pageSrc.includes('On Schedule'), true);
  assert.equal(pageSrc.includes('Chưa có Phase'), true);
  // Staff-friendly wording in Ver 1.03 sections (no dev/code jargon)
  const v103Start = pageSrc.indexOf('export const SOFTWARE_UPDATE_V103_SECTIONS_VI');
  const v103End = pageSrc.indexOf('export type UpdateStatusPhase');
  assert.equal(v103Start !== -1 && v103End > v103Start, true);
  const v103Slice = pageSrc.slice(v103Start, v103End);
  for (const devTerm of [
    'start_date',
    'created_at',
    'due_date',
    'Hub Card',
    'WorkflowScopeHeader',
    'allow_phase_creation',
    'reflow',
    'pill',
    '{N}',
    'WorkflowKpis',
    'FilterPopover',
    'canCloseOrCancelTask',
    'isPhasePic',
    'sub_pic',
  ]) {
    assert.equal(v103Slice.includes(devTerm), false, `Ver 1.03 must avoid dev jargon: ${devTerm}`);
  }
  // Ver 1.03 sections 4–6 & compact visual preview cards (Zero Flexbox)
  assert.equal(pageSrc.includes("title: 'Phân quyền Hoàn thành & PIC Phase'"), true);
  assert.equal(pageSrc.includes("title: 'Closing Status & Phase PIC'"), true);
  assert.equal(pageSrc.includes("title: '4 Ô KPI Theo Cấp Bậc & Lộ Trình'"), true);
  assert.equal(pageSrc.includes("title: 'Role-Scoped KPIs & Stepper'"), true);
  assert.equal(pageSrc.includes("title: 'Dark Liquid Glass & Thao Tác Đồng Bộ'"), true);
  assert.equal(pageSrc.includes("title: 'Dark Liquid Glass & Consistent UI'"), true);
  assert.equal(pageSrc.includes("visualType: 'timeline-5'"), true);
  assert.equal(pageSrc.includes("visualType: 'phase-dots'"), true);
  assert.equal(pageSrc.includes("visualType: 'filter-no-phase'"), true);
  assert.equal(pageSrc.includes("visualType: 'pic-rules'"), true);
  assert.equal(pageSrc.includes("visualType: 'scoped-kpis'"), true);
  assert.equal(pageSrc.includes("visualType: 'liquid-controls'"), true);
  assert.equal(pageSrc.includes('Hoàn thành · Duyệt'), true);
  assert.equal(pageSrc.includes('Khóa Hoàn thành / Hủy'), true);
  assert.equal(pageSrc.includes('Toàn dự án · Team · PIC · Cá nhân · Tổng · Xong · Còn'), true);
  assert.equal(pageSrc.includes('Menu mở bên phải'), true);
  assert.equal(pageSrc.includes('Khung hình đầy đủ'), true);
  assert.equal(pageSrc.includes('md:grid-cols-2 xl:grid-cols-3'), true);
  assert.equal(pageSrc.includes('renderSectionVisual'), true);
  assert.equal(pageSrc.includes('Quá hạn (100%)'), true);
  assert.equal(pageSrc.includes('Vượt Phase / Chưa tạo Phase / ≥2 Phase kẹt'), true);
  assert.equal(pageSrc.includes('Passed Phase / Missing / ≥2 Stuck'), true);
  assert.equal(pageSrc.includes('Hoàn thành / 1 Phase vượt > 2 ngày'), true);
  assert.equal(pageSrc.includes('Completed / 1 Phase > 2d ahead'), true);
  assert.equal(pageSrc.includes('Đúng tiến độ (0–2 ngày)'), true);
  assert.equal(pageSrc.includes('Chưa có hạn (0%)'), true);
  assert.equal(pageSrc.includes('w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600'), true);
  assert.equal(pageSrc.includes('w-2 h-2 rounded-full bg-emerald-500/80'), true);
  assert.equal(pageSrc.includes('w-2.5 h-2.5 rounded-full bg-sky-500'), true);
  assert.equal(pageSrc.includes('w-2.5 h-2.5 rounded-full bg-rose-500'), true);
  assert.equal(pageSrc.includes('Chưa làm'), true);
  assert.equal(pageSrc.includes('Đang làm'), true);
  assert.equal(pageSrc.includes('Rê chuột:'), true);
  assert.equal(pageSrc.includes('Card badge:'), true);
  assert.equal(pageSrc.includes('PHASE 2'), true);
  assert.equal(pageSrc.includes('4 Phases'), true);
  assert.equal(pageSrc.includes('0 Phase + Bật Tạo Phase'), true);
  assert.equal(pageSrc.includes('✓ Hiện ở Chưa có Phase'), true);
  assert.equal(pageSrc.includes('0 Phases + Creation ON'), true);
  assert.equal(pageSrc.includes('✓ Shown in No Phase'), true);
  assert.equal(pageSrc.includes('0 Phase + Tắt Tạo Phase'), true);
  assert.equal(pageSrc.includes('✕ Không tính vào No Phase'), true);
  assert.equal(pageSrc.includes('0 Phases + Creation OFF'), true);
  assert.equal(pageSrc.includes('✕ Excluded'), true);
  assert.equal(/\b(?:inline-)?flex\b/.test(pageSrc), false, 'SoftwareUpdate.tsx must be Zero Flexbox');

  // 2. SidebarMechanismModal supports inline mode cleanly without popup overlay when inline=true
  assert.equal(/\binline\s*=/.test(mechSrc), true);
  assert.equal(/\b(?:inline-)?flex\b/.test(mechSrc), false, 'SidebarMechanismModal.tsx must be Zero Flexbox');

  // 3. External forcing popup removed from NotificationPopupStack
  assert.equal(popupStackSrc.includes('APP UPDATE NOTIFICATION POPUP'), false);
  assert.equal(popupStackSrc.includes('Tải lại ngay'), false);

  // 4. Read me / Cơ chế moved out of Sidebar footer, Software Update menu item & Profile red dot live in TopGlobalBar/Sidebar, and sw.js supports SKIP_WAITING
  assert.equal(sidebarSrc.includes('Read me / Cơ chế'), false);
  assert.equal(shellSrc.includes("navigate('/software-update')"), true);
  assert.equal(shellSrc.includes('New software update available'), true);
  assert.equal(shellSrc.includes('bg-rose-500 ring-2 ring-white dark:ring-slate-900'), true);

  const swSrc = fs.readFileSync(path.resolve(DEV_SRC_ROOT, '../public/sw.js'), 'utf8');
  assert.equal(swSrc.includes('SKIP_WAITING'), true);
  assert.equal(swSrc.includes("addEventListener('message'"), true);
});

test('All Dashboard modal popups portal to document.body at topmost z-layer above Sidebar with Liquid Glass Light Mode', () => {
  const indexCss = fs.readFileSync(path.join(DEV_SRC_ROOT, 'index.css'), 'utf8');
  assert.equal(indexCss.includes('.modal-liquid-glass'), true);
  assert.equal(indexCss.includes('[data-modal-surface="true"]'), true);

  const modalFiles = [
    { file: 'components/common/Modal.tsx', zLayer: 'z-[10050]', zeroFlex: true },
    { file: 'components/common/CropModal.tsx', zLayer: 'z-[10100]', zeroFlex: true },
    { file: 'components/features/profile/EditProfileModal.tsx', zLayer: 'z-[10050]', zeroFlex: true },
    { file: 'components/features/profile/TrashModal.tsx', zLayer: 'z-[10050]', zeroFlex: true },
    { file: 'components/features/profile/ReportHistoryModal.tsx', zLayer: 'z-[10050]', zeroFlex: false },
    { file: 'components/features/members/InviteMemberModal.tsx', zLayer: 'z-[10050]', zeroFlex: false },
    { file: 'components/features/assets/BorrowRequestDetailModal.tsx', zLayer: 'z-[10050]', zeroFlex: false },
    { file: 'components/features/assets/AssetScannerModal.tsx', zLayer: 'z-[10050]', zeroFlex: false },
    { file: 'components/features/assets/AssetQRCodeModal.tsx', zLayer: 'z-[10050]', zeroFlex: true },
    { file: 'components/features/workflow/WorkflowModals.tsx', zLayer: 'z-[10050]', zeroFlex: true },
    { file: 'components/features/comments/RichCommentBody.tsx', zLayer: 'z-[10050]', zeroFlex: false },
    { file: 'components/layouts/SidebarMechanismModal.tsx', zLayer: 'z-[10050]', zeroFlex: true },
    { file: 'pages/MemberManagement.tsx', zLayer: 'z-[10050]', zeroFlex: false },
  ];

  for (const entry of modalFiles) {
    const src = fs.readFileSync(path.join(DEV_SRC_ROOT, entry.file), 'utf8');
    assert.equal(src.includes('createPortal('), true, `${entry.file} must portal into document.body`);
    assert.equal(src.includes('document.body'), true, `${entry.file} must target document.body`);
    assert.equal(src.includes(entry.zLayer), true, `${entry.file} must use ${entry.zLayer} over Left Sidebar`);
    assert.equal(src.includes('modal-liquid-glass'), true, `${entry.file} must use .modal-liquid-glass`);
    if (entry.zeroFlex) {
      assert.equal(/\b(?:inline-)?flex\b/.test(src), false, `${entry.file} must remain Zero Flexbox`);
    }
  }

  const popoverSrc = fs.readFileSync(path.join(DEV_SRC_ROOT, 'components/common/AnchoredConfirmPopover.tsx'), 'utf8');
  assert.equal(popoverSrc.includes('zIndex: 10060'), true);
  assert.equal(popoverSrc.includes('z-[10060]'), true);
});
