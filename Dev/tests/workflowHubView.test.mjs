import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('Workflow Hub View: 2-step flow without auto-redirect on null selectedKey', () => {
  const hookSource = fs.readFileSync('Dev/src/hooks/useWorkflowManagement.ts', 'utf8');
  const pageSource = fs.readFileSync('Dev/src/pages/WorkflowManagement.tsx', 'utf8');
  const headerSource = fs.readFileSync('Dev/src/components/features/workflow/WorkflowScopeHeader.tsx', 'utf8');
  const hubViewSource = fs.readFileSync('Dev/src/components/features/workflow/WorkflowHubView.tsx', 'utf8');

  // 1. Hook doesn't auto-redirect when selectedKey is null
  assert.equal(hookSource.includes('handleBackToHub'), true);
  assert.equal(hookSource.includes('setParams({})'), true);

  // 2. Page renders WorkflowHubView when !currentEntity
  assert.equal(pageSource.includes('WorkflowHubView'), true);
  assert.equal(pageSource.includes('<WorkflowHubView model={model} />'), true);

  // 3. WorkflowScopeHeader provides back-to-hub button
  assert.equal(headerSource.includes('handleBackToHub'), true);
  assert.equal(headerSource.includes('All (${entities.length})'), true);

  // 4. Hub View includes 3 category tabs (Tất cả, Projects, Campaigns)
  assert.equal(hubViewSource.includes("setHubTab('all')"), true);
  assert.equal(hubViewSource.includes("setHubTab('project')"), true);
  assert.equal(hubViewSource.includes("setHubTab('campaign')"), true);

  // 5. Hub View includes 4 filter icon buttons: Search, Department, PIC, Status
  assert.equal(hubViewSource.includes('<Building2 size={15} />'), true);
  assert.equal(hubViewSource.includes('<Users size={15} />'), true);
  assert.equal(hubViewSource.includes('<CheckCircle2 size={15} />'), true);

  // 6. Hub View uses Zero Flexbox in layout containers (5 cards per row on large display)
  assert.equal(hubViewSource.includes('grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-5 sm:gap-6'), true);
  assert.equal(hubViewSource.includes('card-status-done'), true);
  assert.equal(hubViewSource.includes('card-status-overdue'), true);
  assert.equal(hubViewSource.includes('card-status-campaign'), true);
  assert.equal(hubViewSource.includes('card-status-project'), true);

  // 7. Card anatomy details & always-visible Phase badge in bottom-right (no statusPill, no hover-only Phases)
  const workflowHubSource = fs.readFileSync('Dev/src/lib/workflowHub.ts', 'utf8');
  assert.equal(hubViewSource.includes("{totalPhases} {totalPhases === 1 ? 'Phase' : 'Phases'}"), true);
  assert.equal(hubViewSource.includes('opacity-0 group-hover/card:opacity-100'), false);
  assert.equal(hubViewSource.includes('statusPill'), false);
  assert.equal(hubViewSource.includes('getEntityScheduleMeta(entity, isEn)'), true);
  assert.equal(headerSource.includes('getEntityScheduleMeta(currentEntity as any, isEn)'), true);
  assert.equal(workflowHubSource.includes('statusLabel: isEn ? "On Track" : "Đúng hạn"'), true);
  assert.equal(workflowHubSource.includes('statusLabel: isEn ? "Due Soon" : "Sắp hạn"'), true);
  assert.equal(workflowHubSource.includes('statusLabel: isEn ? "Overdue" : "Quá hạn"'), true);
  assert.equal(workflowHubSource.includes('statusLabel: isEn ? "Completed" : "Hoàn thành"'), true);
  assert.equal(hubViewSource.includes('projects.projectsAccordion'), true);
  assert.equal(hubViewSource.includes('projects.campaignsAccordion'), true);
  assert.equal(hubViewSource.includes('Lead'), true);

  // 8. Bottom legend bar and update time
  assert.equal(hubViewSource.includes('Task'), true);
  assert.equal(hubViewSource.includes('Project'), true);
  assert.equal(hubViewSource.includes('Campaign'), true);
  assert.equal(hubViewSource.includes('updateTimeStr'), true);

  // 9. Toolbar segmented pill container & priorityClass standard reuse
  assert.equal(hubViewSource.includes('p-0.5 rounded-[8px] bg-gray-100/90 dark:bg-slate-800/90 border border-gray-200/80 dark:border-slate-700/80 shadow-2xs'), true);
  assert.equal(hubViewSource.includes('priorityClass(rawPriority)'), true);
  assert.equal(hubViewSource.includes('getCampaignPriority'), true);

  // 10. Department filter supports explicit cross-team invitations
  assert.equal(hubViewSource.includes('userIsRestricted'), false);
  assert.equal(hubViewSource.includes('visibleDeptIds'), true);
  assert.equal(hubViewSource.includes('disabled={!availableDepartments.length}'), true);

  // 11. Filtering active-only entities with phases
  assert.equal(hubViewSource.includes('totalPhases === 0'), true);
  assert.equal(hubViewSource.includes('isCompleted = entity.isCompletedEntity || isDone(entity.status)'), true);

  // 12. Phase Dots (timeline via computeWorkflowCardTimeline) + compact hover popovers with a11y labels
  assert.equal(hubViewSource.includes('group/dot'), true);
  assert.equal(hubViewSource.includes('group/knob'), false);
  assert.equal(hubViewSource.includes('computeWorkflowCardTimeline({ ...entity, tasks: entityTasks })'), true);
  assert.equal(hubViewSource.includes('displayDate(cardTimeline.effectiveStartDay || entity.start_date || entity.created_at)'), true);
  assert.equal(hubViewSource.includes('cardTimeline.progressFillPct'), true);
  assert.equal(hubViewSource.includes('cardTimeline.gradientStyle'), true);
  assert.equal(hubViewSource.includes('cardTimeline.phaseDots[idx]'), true);
  assert.equal(hubViewSource.includes("dotMeta.tone === 'emerald'"), true);
  assert.equal(hubViewSource.includes("dotMeta.tone === 'sky'"), true);
  assert.equal(hubViewSource.includes('w-2 h-2 rounded-full bg-emerald-500/80'), true);
  assert.equal(hubViewSource.includes('w-1.5 h-1.5 rounded-full bg-slate-300'), true);
  assert.equal(hubViewSource.includes("'Đã xong'"), true);
  assert.equal(hubViewSource.includes("'Quá hạn'"), true);
  assert.equal(hubViewSource.includes("'Đang làm'"), true);
  assert.equal(hubViewSource.includes("'Chưa bắt đầu'"), true);
  assert.equal(hubViewSource.includes('Cách hạn > 3 ngày'), false);
  assert.equal(hubViewSource.includes('statusMeta'), true);
  assert.equal(hubViewSource.includes('phaseTasks'), true);
  assert.equal(hubViewSource.includes('aria-label={`Phase ${idx + 1}: ${cleanPhaseTitle} (${statusA11yLabel})`}'), true);
  assert.equal(hubViewSource.includes('aria-label={taskStatusLabel}'), true);
  assert.equal(hubViewSource.includes('isPhaseDone ?'), false);
  assert.equal(hubViewSource.includes("isDone(t.status) ? 'Done'"), false);

  // 13. Dropdown popovers with origin-top-left and glass backdrop (anchored left to prevent cutoff)
  assert.equal(hubViewSource.includes('origin-top-left transition-all duration-200 ease-out animate-in fade-in zoom-in-95'), true);
});

test('Workflow Views: 10 UX/UI refinements, Zero Flexbox, and Spotlight Glow', () => {
  const hubSource = fs.readFileSync('Dev/src/components/features/workflow/WorkflowHubView.tsx', 'utf8');
  const workflowCss = fs.readFileSync('Dev/src/styles/workflow.css', 'utf8');
  const kpisSource = fs.readFileSync('Dev/src/components/features/workflow/WorkflowKpis.tsx', 'utf8');
  const headerSource = fs.readFileSync('Dev/src/components/features/workflow/WorkflowScopeHeader.tsx', 'utf8');
  const timelineSource = fs.readFileSync('Dev/src/components/features/workflow/WorkflowStageTimeline.tsx', 'utf8');
  const toolbarSource = fs.readFileSync('Dev/src/components/features/workflow/WorkflowTimelineToolbar.tsx', 'utf8');
  const modalsSource = fs.readFileSync('Dev/src/components/features/workflow/WorkflowModals.tsx', 'utf8');
  const hookSource = fs.readFileSync('Dev/src/hooks/useWorkflowManagement.ts', 'utf8');

  // 1. Icon buttons move to row 3 under tab buttons and scaled 10%
  assert.equal(hubSource.includes('<RotateCcw size={14}'), true);

  // 2. Role-based view switching & title cleanup
  assert.equal(hubSource.includes('isAdmin(hub.profile)'), true);
  assert.equal(hubSource.includes('isGlobalManager(hub.profile)'), true);
  assert.equal(hubSource.includes('Hiệu suất cấp Quản lý (Overall)'), false);
  assert.equal(hubSource.includes('Hiệu suất cấp PM / Leader'), false);

  // 3. Neutral background for 5 status boxes by default
  assert.equal(hubSource.includes('bg-slate-50/85 dark:bg-slate-800/60 border border-gray-200/80 dark:border-slate-700/80'), true);
  assert.equal(kpisSource.includes('bg-slate-50/85 dark:bg-slate-800/60 border border-gray-200/80 dark:border-slate-700/80'), true);

  // 4. Phase Mechanism Guide kept (999) + 4 compact Workflow KPI Boxes with FilterPopover dropdowns
  assert.equal(hubSource.includes('activeInfoBox === 999'), true);
  assert.equal(hubSource.includes('Cơ chế vận hành Phase'), true);
  assert.equal(kpisSource.includes('activeInfoBox'), true);
  assert.equal(kpisSource.includes('grid-cols-2 lg:grid-cols-4'), true);
  assert.equal(kpisSource.includes('FilterPopover'), true);
  assert.equal(kpisSource.includes('[data-filter-popover="true"]'), true);
  assert.equal(kpisSource.includes('Quá hạn'), true);
  assert.equal(kpisSource.includes('Cơ chế: Quá hạn'), true);
  assert.equal(kpisSource.includes('Đến hạn hôm nay'), true);
  assert.equal(kpisSource.includes('Khối lượng còn lại'), true);
  assert.equal(kpisSource.includes('Chờ kiểm duyệt'), true);
  assert.equal(kpisSource.includes('Cơ chế: Chờ kiểm duyệt'), true);
  assert.equal(kpisSource.includes('computeWorkflowCardTimeline'), true);
  assert.equal(kpisSource.includes('entityTimelineMeta.progressFillPct'), true);
  assert.equal(kpisSource.includes('ClipboardList'), true);
  assert.equal(kpisSource.includes('grid grid-flow-col auto-cols-max items-center justify-center'), true);
  assert.equal(kpisSource.includes("setScopeFilter('all')"), true);
  assert.equal(kpisSource.includes("setScopeFilter('done')"), true);
  assert.equal(kpisSource.includes("setScopeFilter('remaining')"), true);
  assert.equal(kpisSource.includes('`Phase ${phase.position}`'), true);
  assert.equal(kpisSource.includes('renderTaskRow(t, { allowApproveAction: true })'), true);
  assert.equal(kpisSource.includes('canApproveReviewTask'), true);
  assert.equal(kpisSource.includes('handleQuickApproveTask'), true);
  assert.equal(kpisSource.includes('reviewFilter'), false);
  assert.equal(kpisSource.includes('Execution Pace'), false);
  assert.equal(kpisSource.includes('Tốc độ triển khai'), false);
  assert.equal(kpisSource.includes('Schedule Forecast'), false);
  assert.equal(kpisSource.includes('Dự báo tiến độ'), false);

  // Removed legacy 6-box Manager/PM & fake metrics/alerts
  assert.equal(hubSource.includes('Manager (6 Box)'), false);
  assert.equal(hubSource.includes('PM / Leader (6 Box)'), false);
  assert.equal(hubSource.includes('managerMetrics'), false);
  assert.equal(hubSource.includes('pmMetrics'), false);
  assert.equal(hubSource.includes('activeHubBoxPopup'), false);
  assert.equal(hubSource.includes('Cơ chế: Dự án trễ hạn'), false);
  assert.equal(hubSource.includes('alert('), false);

  // 5 Real Status Summary Boxes computed from scopedBaseEntities + button filter toggles
  assert.equal(hubSource.includes('scopedBaseEntities'), true);
  assert.equal(hubSource.includes('statusSummaryBoxes'), true);
  assert.equal(hubSource.includes("label: isEn ? 'On Schedule' : 'Đúng tiến độ'"), true);
  assert.equal(hubSource.includes("label: isEn ? 'Due Soon' : 'Sắp hạn'"), true);
  assert.equal(hubSource.includes("label: isEn ? 'Overdue' : 'Trễ'"), true);
  assert.equal(hubSource.includes("label: isEn ? 'No Phase' : 'Chưa có Phase'"), true);
  assert.equal(hubSource.includes("label: isEn ? 'Completed' : 'Xong'"), true);
  assert.equal(hubSource.includes('aria-pressed={isActive}'), true);
  assert.equal(hubSource.includes("data-filtered={isActive ? 'true' : undefined}"), true);
  assert.equal(hubSource.includes("setHubStatus((prev) => (prev === box.key ? 'all' : box.key))"), true);
  assert.equal(hubSource.includes('timelineByEntityId'), true);
  assert.equal(hubSource.includes('classifyWorkflowHubStatusBucket(entity, timeline, isPhaseAllowed)'), true);
  assert.equal(hubSource.includes('bucket === hubStatus'), true);
  assert.equal(hubSource.includes('[scopedBaseEntities, timelineByEntityId, isEn, phasePermTick]'), true);
  assert.equal(hubSource.includes('[scopedBaseEntities, timelineByEntityId, hubStatus, phasePermTick]'), true);
  assert.equal(hubSource.includes('if (!isPhaseAllowed) return false;'), true);
  assert.equal(hubSource.includes("key: 'due_soon'"), true);
  assert.equal(hubSource.includes("key: 'unphased'"), true);

  // Responsive Container Query reflow for 5 status boxes & inset ring active state (no outline conflict with #4eb648 focus-visible)
  assert.equal(hubSource.includes('xl:grid-cols-[minmax(275px,315px)_minmax(0,1fr)]'), true);
  assert.equal(hubSource.includes('wf-status-boxes-host'), true);
  assert.equal(hubSource.includes('wf-status-boxes-grid'), true);
  assert.equal(hubSource.includes('wf-status-box-last'), true);

  const boxesStart = hubSource.indexOf('const statusSummaryBoxes');
  const boxesEnd = hubSource.indexOf('const filteredHubEntities');
  assert.equal(boxesStart !== -1 && boxesEnd > boxesStart, true);
  const statusSummaryBoxesBlock = hubSource.slice(boxesStart, boxesEnd);
  assert.equal(statusSummaryBoxesBlock.includes('ring-2 ring-inset'), true);
  assert.equal(statusSummaryBoxesBlock.includes('outline-'), false);

  assert.equal(workflowCss.includes('.wf-status-boxes-host'), true);
  assert.equal(workflowCss.includes('container-type: inline-size;'), true);
  assert.equal(workflowCss.includes('.wf-status-boxes-grid'), true);
  assert.equal(workflowCss.includes('@container (min-width: 440px)'), true);
  assert.equal(workflowCss.includes('@container (min-width: 700px)'), true);
  assert.equal(workflowCss.includes('repeat(5, minmax(0, 156px))'), true);
  assert.equal(workflowCss.includes('justify-content: start;'), true);
  const cssHostIdx = workflowCss.indexOf('.wf-status-boxes-host');
  assert.equal(cssHostIdx !== -1, true);
  const workflowCssBoxesBlock = workflowCss.slice(cssHostIdx);
  assert.equal(/display:\s*flex/.test(workflowCssBoxesBlock), false);
  assert.equal(workflowCssBoxesBlock.includes('outline'), false);

  // Unified semantic colors for deadline pill, timeline gradient helper, and Footer legend
  const workflowHubLib = fs.readFileSync('Dev/src/lib/workflowHub.ts', 'utf8');
  assert.equal(hubSource.includes('bg-sky-500/12 text-sky-700 dark:text-sky-400 border-sky-500/35'), true);
  assert.equal(hubSource.includes('bg-amber-500/15 text-amber-700 dark:text-[#fbbf24] border-amber-500/35'), true);
  assert.equal(hubSource.includes('bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/35'), true);
  assert.equal(hubSource.includes('bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/35'), true);
  assert.equal(hubSource.includes('cardTimeline.gradientStyle'), true);
  assert.equal(hubSource.includes("dotMeta.tone === 'sky'"), true);
  assert.equal(hubSource.includes('bg-sky-500'), true);
  assert.equal(workflowHubLib.includes('bg-gradient-to-r from-sky-500 to-blue-500'), true);
  assert.equal(workflowHubLib.includes('bg-gradient-to-r from-emerald-500 to-teal-400'), true);
  assert.equal(hubSource.includes('bg-sky-500 dark:!bg-sky-400'), true);
  assert.equal(hubSource.includes('bg-emerald-500 dark:!bg-[#4eb648]'), true);

  // 5. Magnetic spotlight glow
  assert.equal(hubSource.includes('hover-magnetic-card'), true);
  assert.equal(kpisSource.includes('hover-magnetic-card'), true);
  assert.equal(timelineSource.includes('hover-magnetic-card'), true);
  assert.equal(hubSource.includes('handleMagneticMove'), true);
  assert.equal(kpisSource.includes('handleMagneticMove'), true);
  assert.equal(timelineSource.includes('handleMagneticMove'), true);

  // 6. WorkflowScopeHeader X clear button and auto-close
  assert.equal(headerSource.includes('onClick={() => setSearchEntityQuery(\'\')}'), true);
  assert.equal(headerSource.includes('setIsTitleDropdownOpen(false)'), true);

  // 7. 100% Zero Flexbox in all workflow detail & hub components
  const flexRegex = /className="[^"]*(\bflex\b|\binline-flex\b)/;
  assert.equal(flexRegex.test(hubSource), false);
  assert.equal(flexRegex.test(kpisSource), false);
  assert.equal(flexRegex.test(headerSource), false);
  assert.equal(flexRegex.test(timelineSource), false);
  assert.equal(flexRegex.test(toolbarSource), false);
  assert.equal(flexRegex.test(modalsSource), false);

  // 8. Calendar filter button in row 3 with checkDateMatch & presets
  assert.equal(hubSource.includes('Calendar as CalendarIcon'), true);
  assert.equal(hubSource.includes('checkDateMatch'), true);
  assert.equal(hubSource.includes('activePopup === \'calendar\''), true);

  // 9. Separate Phase N badge framing in Phase Dot and Knob
  assert.equal(hubSource.includes('extractCleanPhaseTitle'), true);
  assert.equal(hubSource.includes('<span>Phase {idx + 1}</span>'), true);

  // 10. Timeline null% safety + synced Header/Hub/PhaseDates schedule colors + clean Stage badge & Modal footer/labels
  const phaseDatesSource = fs.readFileSync('Dev/src/components/features/projects/WorkflowPhaseDates.tsx', 'utf8');
  assert.equal(timelineSource.includes('const pctDone = pProg.percent ?? 0;'), true);
  assert.equal(timelineSource.includes("'/' + phases.length"), false);
  assert.equal(modalsSource.includes('sticky bottom-0 bg-white'), false);
  assert.equal(modalsSource.includes('grid grid-flow-col auto-cols-max items-center justify-end gap-2 pt-3 border-t border-gray-200/70 dark:border-slate-700/70'), true);
  assert.equal(modalsSource.includes('className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1"'), true);
  assert.equal(hookSource.includes('name: p.title,'), true);
  assert.equal(hubSource.includes('getEntityScheduleMeta(entity, isEn)'), true);
  assert.equal(headerSource.includes('getEntityScheduleMeta(currentEntity as any, isEn)'), true);
  assert.equal(phaseDatesSource.includes("'is-due-soon'"), true);
  assert.equal(phaseDatesSource.includes("'is-neutral'"), true);
  assert.equal(workflowCss.includes('.workflow-days-badge.is-due-soon'), true);
  assert.equal(workflowCss.includes('.workflow-days-badge.is-neutral'), true);
});
