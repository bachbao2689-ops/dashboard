import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canCloseOrCancelTask, isRestrictedClosingStatus } from '../src/lib/roleScope.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSrc = (relPath) => fs.readFileSync(path.resolve(__dirname, '../src', relPath), 'utf8');

test('roleScope: canCloseOrCancelTask allows only Admin / Manager / Leader', () => {
  assert.equal(canCloseOrCancelTask({ role: 'admin' }), true);
  assert.equal(canCloseOrCancelTask({ role: 'Admin', employment_level: 'staff' }), true);
  assert.equal(canCloseOrCancelTask({ role: 'manager', employment_level: 'manager' }), true);
  assert.equal(canCloseOrCancelTask({ role: 'member', employment_level: 'manager' }), true);
  assert.equal(canCloseOrCancelTask({ role: 'manager', employment_level: 'leader' }), true);
  assert.equal(canCloseOrCancelTask({ role: 'leader' }), true);
  assert.equal(canCloseOrCancelTask({ role: 'member', employment_level: 'leader' }), true);

  const staffProfile = { role: 'member', employment_level: 'staff' };
  assert.equal(canCloseOrCancelTask(staffProfile), false);
  assert.equal(canCloseOrCancelTask(staffProfile, { isPhasePic: false }), false);
  assert.equal(canCloseOrCancelTask(staffProfile, { isPhasePic: true }), true);
  assert.equal(canCloseOrCancelTask({ role: 'member' }), false);
  assert.equal(canCloseOrCancelTask({ role: 'staff' }), false);
  assert.equal(canCloseOrCancelTask({}), false);
  assert.equal(canCloseOrCancelTask(null), false);
  assert.equal(canCloseOrCancelTask(undefined), false);
});

test('roleScope: isRestrictedClosingStatus identifies only Completed and Canceled variants', () => {
  for (const status of ['completed', 'complete', 'done', 'canceled', 'cancelled', 'Completed', 'DONE', ' cancelled ']) {
    assert.equal(isRestrictedClosingStatus(status), true, `Expected ${status} to be restricted`);
  }
  for (const status of ['in_qa', 'in_progress', 'backlog', 'planned', 'scoping', 'todo', 'pending_approval', 'on_hold', '', null, undefined]) {
    assert.equal(isRestrictedClosingStatus(status), false, `Expected ${String(status)} to be allowed for Staff`);
  }
});

test('Closing status guards & Zero Flexbox across pickers, panels, phase details, list collection, and workspaceTasks', () => {
  const pickerSource = readSrc('components/features/tasks/WorkflowStatusPicker.tsx');
  const quickSource = readSrc('components/common/QuickStatusDropdown.tsx');
  const badgesSource = readSrc('components/features/projects/EntityActionBadges.tsx');
  const taskDetailSource = readSrc('components/features/tasks/TaskDetailPanel.tsx');
  const subtaskDetailSource = readSrc('components/features/projects/SubtaskDetailPanel.tsx');
  const phaseDetailsSource = readSrc('components/features/workflow/WorkflowPhaseDetails.tsx');
  const gateChecklistSource = readSrc('components/features/workflow/WorkflowGateChecklist.tsx');
  const taskListCollectionSource = readSrc('components/features/tasks/list/TaskListCollection.tsx');
  const parentDetailSource = readSrc('components/features/projects/ProjectCampaignDetailPanel.tsx');
  const workspaceTasksSource = readSrc('services/workspaceTasks.ts');
  const taskListSource = readSrc('pages/TaskList.tsx');

  const flexRegex = /className="[^"]*(\bflex\b|\binline-flex\b)/;

  // 1. WorkflowStatusPicker
  assert.equal(pickerSource.includes('allowClosingOverride?:boolean'), true);
  assert.equal(pickerSource.includes('canCloseOrCancelTask(profile, { isPhasePic: allowClosingOverride })'), true);
  assert.equal(pickerSource.includes('isRestrictedClosingStatus(value)'), true);
  assert.equal(pickerSource.includes('isRestrictedClosingStatus(g.status)'), true);
  assert.equal(pickerSource.includes('<Lock size={12}'), true);
  assert.equal(pickerSource.includes('opacity-45 cursor-not-allowed'), true);
  assert.equal(pickerSource.includes('disabled={triggerDisabled}'), true);
  assert.equal(pickerSource.includes('!isLockedForStaff'), true);
  assert.equal(pickerSource.includes('if (isRestrictedItem) return;'), true);
  assert.equal(flexRegex.test(pickerSource), false);

  // 2. QuickStatusDropdown
  assert.equal(quickSource.includes('allowClosingOverride?: boolean;'), true);
  assert.equal(quickSource.includes('canCloseOrCancelTask(profile, { isPhasePic: allowClosingOverride })'), true);
  assert.equal(quickSource.includes('isRestrictedClosingStatus(currentStatus)'), true);
  assert.equal(quickSource.includes('isRestrictedClosingStatus(opt.value)'), true);
  assert.equal(quickSource.includes('isTriggerDisabled'), true);
  assert.equal(quickSource.includes('{!isTriggerDisabled && ('), true);
  assert.equal(quickSource.includes('<Lock size={11}'), true);
  assert.equal(quickSource.includes('opacity-45 cursor-not-allowed'), true);
  assert.equal(quickSource.includes('if (isRestrictedOpt) return;'), true);
  assert.equal(flexRegex.test(quickSource), false);

  // 3. EntityActionBadges
  assert.equal(badgesSource.includes('allowClosingOverride?: boolean;'), true);
  assert.equal(badgesSource.includes('canCloseOrCancelTask(profile, { isPhasePic: allowClosingOverride })'), true);
  assert.equal(badgesSource.includes('isRestrictedClosingStatus(currentStatus)'), true);
  assert.equal(badgesSource.includes('isRestrictedClosingStatus(opt.value)'), true);
  assert.equal(badgesSource.includes('canChangeStatus'), true);
  assert.equal(badgesSource.includes('<Lock size={11}'), true);
  assert.equal(badgesSource.includes('opacity-45 cursor-not-allowed'), true);
  assert.equal(badgesSource.includes('if (isRestrictedOpt) return;'), true);
  assert.equal(flexRegex.test(badgesSource), false);

  // 4. TaskDetailPanel
  assert.equal(taskDetailSource.includes('const [isPhasePic, setIsPhasePic] = useState(false);'), true);
  assert.equal(taskDetailSource.includes('const canOperateClosing = canCloseOrCancelTask(profile as RoleProfile, { isPhasePic });'), true);
  assert.equal(taskDetailSource.includes("select('user_id, role')"), true);
  assert.equal(taskDetailSource.includes('completeTrackedTask(task.id, { isPhasePic })'), true);
  assert.equal(taskDetailSource.includes('if (!canOperateClosing)'), true);
  assert.equal(taskDetailSource.includes('isRestrictedClosingStatus(newStatus)'), true);
  assert.equal(taskDetailSource.includes('isRestrictedClosingStatus(stage)'), true);
  assert.equal(taskDetailSource.includes('throw new Error(msg);'), true);
  assert.equal(taskDetailSource.includes('isRestrictedClosingStatus(task.status)'), true);
  assert.equal(taskDetailSource.match(/allowClosingOverride=\{isPhasePic\}/g)?.length, 2);
  const taskPickerLine = taskDetailSource.match(/<WorkflowStatusPicker[\s\S]*?\/>/)?.[0] || '';
  assert.equal(taskPickerLine.includes('!canOperateClosing'), true);
  assert.equal(taskPickerLine.includes('allowClosingOverride={isPhasePic}'), true);
  assert.equal(taskPickerLine.includes('flex'), false);

  // 5. SubtaskDetailPanel
  assert.equal(subtaskDetailSource.includes('const canOperateClosing = canCloseOrCancelTask(profile as RoleProfile, { isPhasePic: canCompleteTask });'), true);
  assert.equal(subtaskDetailSource.includes('allowClosingOverride={canCompleteTask}'), true);
  assert.equal(subtaskDetailSource.includes('<option value="completed" disabled={!canOperateClosing || (!canComplete && !completed)}>'), true);
  assert.equal(subtaskDetailSource.includes('<option value="canceled" disabled={!canOperateClosing}>'), true);
  assert.equal(subtaskDetailSource.includes('disabled={!canOperateClosing && isRestrictedClosingStatus(subtask.status)}'), true);
  assert.equal(subtaskDetailSource.includes('const canComplete = canCompleteTask && canOperateClosing;'), true);

  // 6. WorkflowPhaseDetails & WorkflowGateChecklist
  assert.equal(phaseDetailsSource.includes('const canOperateClosing = canCloseOrCancelTask(hub.profile, { isPhasePic: Boolean(activePhase?.isPhasePic) });'), true);
  assert.equal(phaseDetailsSource.includes('allowClosingOverride={Boolean(activePhase?.isPhasePic)}'), true);
  assert.equal(phaseDetailsSource.includes('!canOperateClosing && isRestrictedClosingStatus(st)'), true);
  assert.equal(phaseDetailsSource.includes('<option key={st} value={st} disabled={restricted}>'), true);
  assert.equal(phaseDetailsSource.includes('disabled={(done ? (!s.canEdit || !canOperateClosing) : !s.canComplete) || hub.busy}'), true);
  assert.equal(phaseDetailsSource.includes('!canOperateClosing && (isRestrictedClosingStatus(s.status) || isRestrictedClosingStatus(s.record.status))'), true);

  assert.equal(gateChecklistSource.includes("m.role === 'pic'"), true);
  assert.equal(gateChecklistSource.includes('isPhasePic ||'), true);
  assert.equal(gateChecklistSource.includes('isPhaseMember'), false);
  assert.equal(flexRegex.test(gateChecklistSource), false);

  // 7. TaskListCollection (mobile & desktop QuickStatusDropdown)
  assert.equal(taskListCollectionSource.includes('picPhaseIds?: Set<string>;'), true);
  assert.equal(
    taskListCollectionSource.match(/allowClosingOverride=\{Boolean\(task\.workflow_phase_id && picPhaseIds\?\.has\(String\(task\.workflow_phase_id\)\)\)\}/g)?.length,
    2
  );

  // 8. ProjectCampaignDetailPanel
  assert.equal(parentDetailSource.includes('const authProfile = useAuthStore(s => s.profile) || profile;'), true);
  assert.equal(parentDetailSource.includes('const canOperateClosing = canCloseOrCancelTask(authProfile);'), true);
  assert.equal(parentDetailSource.includes('const canToggle = canOperateClosing && (canManage || Number(sub.assignee_id) === Number(authProfile?.id));'), true);
  assert.equal(parentDetailSource.includes('disabled={!canToggle || busy}'), true);
  assert.equal(parentDetailSource.includes('disabled:opacity-40 disabled:cursor-not-allowed'), true);

  // 9. workspaceTasks
  assert.equal(workspaceTasksSource.includes('!canCloseOrCancelTask(actorProfile, options)'), true);
  assert.equal(workspaceTasksSource.includes('isActorPhasePicForTask'), true);
  assert.equal(workspaceTasksSource.includes('isRestrictedClosingStatus(String(values.status ?? \'\'))'), true);
  assert.equal(workspaceTasksSource.includes('export async function completeTrackedTasks(keys:string[], options?: { isPhasePic?: boolean })'), true);
  assert.equal(workspaceTasksSource.includes('Promise.all(unique.map(key => canCompleteTrackedTask(key)))'), true);
  assert.equal(workspaceTasksSource.includes('await completeTrackedTask(key, { isPhasePic: true })'), true);

  // 10. TaskList (PIC Phase visibility & bulk complete)
  assert.equal(taskListSource.includes('const canBulkComplete = trackingAvailable && ('), true);
  assert.equal(taskListSource.includes('visibleSelectedTasks.every(id => {'), true);
  assert.equal(taskListSource.includes('Boolean(row?.workflow_phase_id && picPhaseIds.has(String(row.workflow_phase_id)))'), true);
  assert.equal(taskListSource.includes('const isInMyPicPhase = Boolean(t.workflow_phase_id && picPhaseIds.has(String(t.workflow_phase_id)));'), true);
  assert.equal(taskListSource.includes('if (!(isMyTask || isCreator || hasMySubtask || isMyParentTask || isInMyPicPhase)) return false;'), true);
});
