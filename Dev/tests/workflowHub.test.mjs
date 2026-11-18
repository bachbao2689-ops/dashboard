import { test } from 'node:test';
import assert from 'node:assert/strict';
import { taskProgress, workflowLink, projectsLink, parentTasks, daysUntil, inputDate, workflowTaskPeople, computeWorkflowCardTimeline, getEntityScheduleMeta, classifyWorkflowHubStatusBucket } from '../src/lib/workflowHub.ts';
test('progress uses actual completion statuses; empty phases have no invented percentage', () => {
  assert.deepEqual(taskProgress([]), { total: 0, done: 0, percent: null });
  assert.deepEqual(taskProgress([{ status:'done' },{ status:'completed' },{ status:'todo' },{ status:'deleted' }]), { total:3,done:2,percent:67 });
});
test('workflow progress reconciles canonical stages, legacy values and canceled rows', () => {
  assert.deepEqual(taskProgress([
    {status:'active'},
    {status:'in_progress',workflow_status:'completed'},
    {status:'todo',workflow_status:'canceled'},
  ]), {total:2,done:1,percent:50});
});
test('source links address existing Workflow tab and preserve exact parent type/id', () => {
  assert.equal(workflowLink('project','abc'), '/workflow?project=abc');
  assert.equal(workflowLink('campaign','abc'), '/workflow?campaign=abc');
  assert.equal(workflowLink('project','abc', 'phase-1'), '/workflow?project=abc&phase=phase-1');
  assert.equal(projectsLink('campaign','abc'), '/projects?campaign=abc');
  assert.equal(inputDate('12/10/2026'),'2026-10-12');
});
test('parent task scope includes canonical and legacy tasks without mixing nested project and campaign phases', () => {
  const rows = [{id:'p1',project_id:'p'}, {id:'ps-1',project_id:'p'}, {id:'c1',campaign_id:'c'}, {id:'cs-1',campaign_id:'c'}, {id:'nested',project_id:'p',campaign_id:'c'}, {id:'other',project_id:'other'}];
  assert.deepEqual(parentTasks(rows,'project','p').map(t=>t.id), ['p1','ps-1','nested']);
  assert.deepEqual(parentTasks(rows,'campaign','c').map(t=>t.id), ['c1','cs-1']);
});
test('deadline countdown uses Vietnam calendar days, preserves overdue and no deadline', () => {
  const now = new Date('2026-10-13T23:59:00+07:00');
  assert.equal(daysUntil('2026-10-14',now), 1);
  assert.equal(daysUntil('2026-10-13',now), 0);
  assert.equal(daysUntil('2026-10-12',now), -1);
  assert.equal(daysUntil(null,now), null);
});
test('parent creator with server root access can assign themselves without phase membership', () => {
  const creator = {id:17,name:'Creator',avatar_url:null};
  const pic = {id:11,name:'Parent PIC'};
  const member = {id:22,name:'Phase PIC',role:'pic'};
  assert.deepEqual(workflowTaskPeople({root:true,pics:[pic]},{members:[member]},creator).map(person=>person.id), [22,11,17]);
});
test('phase/task-only users do not gain extra assignee eligibility from their session', () => {
  const participant = {id:17,name:'Task participant'};
  assert.deepEqual(workflowTaskPeople({root:false,pics:[{id:11,name:'Parent PIC'}]},{members:[{id:22,name:'Phase PIC'}]},participant).map(person=>person.id), [22,11]);
  assert.deepEqual(workflowTaskPeople(undefined,undefined,participant), []);
});
test('parent PIC remains a single task assignee option when also assigned to phase', () => {
  const pic = {id:11,name:'Parent PIC'};
  assert.deepEqual(workflowTaskPeople({root:true,pics:[pic]},{members:[{...pic,role:'pic'}]},pic), [{...pic,role:'pic'}]);
});
test('server-supplied creator is an eligible assignee for other workflow managers without becoming a parent PIC', () => {
  const creator = {id:17,name:'Creator'};
  const pics = [{id:11,name:'Parent PIC'}];
  const phase = {members:[{id:22,name:'Phase PIC',role:'pic'}]};
  assert.deepEqual(workflowTaskPeople({root:false,pics,creator},phase,{id:22,name:'Phase PIC'}).map(person=>person.id), [22,11,17]);
  assert.deepEqual(pics, [{id:11,name:'Parent PIC'}]);
  assert.deepEqual(phase.members, [{id:22,name:'Phase PIC',role:'pic'}]);
});

test('computeWorkflowCardTimeline tracks created_at -> due_date, positions phase dots proportionally, and enforces semantic tracking rules', () => {
  const now = new Date('2026-11-18T10:00:00+07:00');

  // 1. Active Phase ahead of timeline by > 2 days (+6d, like TUYEN DUNG / CHIEN DICH NOEL / Campaign 3): Green bar (emerald), Completed phase=emerald, In Progress=sky, Future todo=slate
  const aheadOfTimeline = computeWorkflowCardTimeline({
    status: 'in_progress',
    created_at: '2026-11-10T08:00:00Z',
    due_date: '2026-11-30',
    phases: [
      { id: 'p1', status: 'completed', due_date: '2026-11-16' },
      { id: 'p2', status: 'in_progress', due_date: '2026-11-24' }, // +6d > 2d ahead -> bar emerald, dot sky
      { id: 'p3', status: 'todo', due_date: '2026-11-26' },        // todo -> slate
    ],
  }, now);
  assert.equal(aheadOfTimeline.lineTone, 'emerald');
  assert.equal(aheadOfTimeline.progressFillPct, 40);
  assert.equal(aheadOfTimeline.phaseDots[0].tone, 'emerald');
  assert.equal(aheadOfTimeline.phaseDots[1].tone, 'sky');
  assert.equal(aheadOfTimeline.phaseDots[2].tone, 'slate');
  assert.ok(Math.abs(aheadOfTimeline.phaseDots[2].posPct - aheadOfTimeline.phaseDots[1].posPct) < 12);

  // 2. Timeline passed an unfinished phase by >= 1 day (parent NOT overdue): Amber timeline bar + Red overdue phase dot even if a later phase is active
  const passedPhase = computeWorkflowCardTimeline({
    status: 'in_progress',
    created_at: '2026-11-01T08:00:00Z',
    due_date: '2026-11-30',
    phases: [
      { id: 'p1', status: 'in_progress', due_date: '2026-11-17' }, // -1d (phase quá hạn) -> rose dot + amber line
      { id: 'p2', status: 'in_progress', due_date: '2026-11-28' }, // +10d active, but earlier overdue phase keeps bar amber
    ],
  }, now);
  assert.equal(passedPhase.lineTone, 'amber');
  assert.equal(passedPhase.phaseDots[0].tone, 'rose');
  assert.equal(passedPhase.phaseDots[1].tone, 'sky');

  // 3. Single Active Phase within 0..2 days of timeline (0d due today or +2d like MEGA CAMPAIGN P3): stays Blue (sky), NOT ahead-of-schedule emerald
  const dueTodaySingle = computeWorkflowCardTimeline({
    status: 'in_progress',
    created_at: '2026-10-20T08:00:00Z',
    due_date: '2026-11-30',
    phases: [
      { id: 'p1', status: 'completed', due_date: '2026-11-05' },
      { id: 'p2', status: 'in_progress', due_date: '2026-11-18' }, // due today (0d) -> sky
      { id: 'p3', status: 'todo', due_date: '2026-11-30' },        // chưa bắt đầu -> slate
    ],
  }, now);
  assert.equal(dueTodaySingle.lineTone, 'sky');
  assert.equal(dueTodaySingle.phaseDots[1].tone, 'sky');
  assert.equal(dueTodaySingle.phaseDots[2].tone, 'slate');

  const withinTwoDaysSingle = computeWorkflowCardTimeline({
    status: 'in_progress',
    created_at: '2026-10-20T08:00:00Z',
    due_date: '2026-11-30',
    phases: [
      { id: 'p1', status: 'completed', due_date: '2026-10-28' },
      { id: 'p2', status: 'completed', due_date: '2026-11-06' },
      { id: 'p3', status: 'in_progress', due_date: '2026-11-20' }, // +2d (không vượt > 2 ngày) -> sky
      { id: 'p4', status: 'todo', due_date: '2026-11-30' },        // chưa bắt đầu -> slate
    ],
  }, now);
  assert.equal(withinTwoDaysSingle.lineTone, 'sky');
  assert.equal(withinTwoDaysSingle.phaseDots[2].tone, 'sky');
  assert.equal(withinTwoDaysSingle.phaseDots[3].tone, 'slate');

  // 4. Parent Overdue (now > due_date): Red line (100%); completed phase=emerald, unfinished late phase=rose
  const overdue = computeWorkflowCardTimeline({
    status: 'in_progress',
    created_at: '2026-10-01T08:00:00Z',
    due_date: '2026-11-10',
    phases: [{ status: 'completed', due_date: '2026-10-15' }, { status: 'in_progress', due_date: '2026-11-05' }],
  }, now);
  assert.equal(overdue.lineTone, 'rose');
  assert.equal(overdue.progressFillPct, 100);
  assert.equal(overdue.phaseDots[0].tone, 'emerald');
  assert.equal(overdue.phaseDots[1].tone, 'rose');

  // 5. Parent Completed: Green line (100%) and all dots emerald
  const completed = computeWorkflowCardTimeline({
    status: 'completed',
    created_at: '2026-11-01T08:00:00Z',
    due_date: '2026-11-30',
    phases: [{ status: 'todo' }],
  }, now);
  assert.equal(completed.lineTone, 'emerald');
  assert.equal(completed.progressFillPct, 100);
  assert.equal(completed.phaseDots[0].tone, 'emerald');

  // 6. Missing Deadline: Gray (0%), fallback equal spacing, and task-level activity promotes todo phase to sky
  const noDeadline = computeWorkflowCardTimeline({
    status: 'in_progress',
    created_at: '2026-11-01T08:00:00Z',
    due_date: null,
    phases: [
      { id: 'p1', status: 'todo' },
      { id: 'p2', status: 'todo' },
    ],
    tasks: [
      { workflow_phase_id: 'p2', status: 'in_progress', workflow_status: 'in_progress' },
    ],
  }, now);
  assert.equal(noDeadline.lineTone, 'slate');
  assert.equal(noDeadline.progressFillPct, 0);
  assert.equal(noDeadline.phaseDots[0].posPct, 6);
  assert.equal(noDeadline.phaseDots[1].posPct, 94);
  assert.equal(noDeadline.phaseDots[0].tone, 'slate');
  assert.equal(noDeadline.phaseDots[1].tone, 'sky');
  assert.equal(noDeadline.lineTone, 'slate');

  // 7. Skipped unstarted phase before active/ahead phase (like TEST card: P1=slate, P2=sky, P3=slate, P4=sky): stays Amber, never Green
  const skippedEarlier = computeWorkflowCardTimeline({
    status: 'in_progress',
    created_at: '2026-11-11T08:00:00Z',
    due_date: '2026-11-30',
    phases: [
      { id: 'p1', status: 'todo', due_date: '2026-11-30' },
      { id: 'p2', status: 'in_progress', due_date: '2026-11-30' },
      { id: 'p3', status: 'todo', due_date: '2026-11-30' },
      { id: 'p4', status: 'todo', due_date: '2026-11-30' },
    ],
    tasks: [
      { workflow_phase_id: 'p4', status: 'in_progress', workflow_status: 'in_progress' },
    ],
  }, now);
  assert.equal(skippedEarlier.phaseDots[0].tone, 'slate');
  assert.equal(skippedEarlier.phaseDots[1].tone, 'sky');
  assert.equal(skippedEarlier.lineTone, 'amber');

  // 8a. 2 active phases where 1 is crossed by timeline fill (like XAY DUNG HE THONG: P4 at 82.8% < fill 87%, P5 +7d) -> Amber
  const twoActiveOneCrossed = computeWorkflowCardTimeline({
    status: 'in_progress',
    created_at: '2026-10-01T08:00:00Z',
    due_date: '2026-11-25',
    phases: [
      { id: 'p1', status: 'completed', due_date: '2026-10-12' },
      { id: 'p2', status: 'completed', due_date: '2026-10-24' },
      { id: 'p3', status: 'completed', due_date: '2026-11-08' },
      { id: 'p4', status: 'in_progress', due_date: '2026-11-18' },
      { id: 'p5', status: 'in_progress', due_date: '2026-11-25' },
    ],
  }, now);
  assert.equal(twoActiveOneCrossed.lineTone, 'amber');

  // 8b. 2 active phases with neither past timeline (P3=0d not crossed by 48% bar, P4=+10d) -> stays Blue (not Green since > 1 active phase)
  const twoActiveHealthy = computeWorkflowCardTimeline({
    status: 'in_progress',
    created_at: '2026-10-15T08:00:00Z',
    due_date: '2026-12-25',
    phases: [
      { id: 'p1', status: 'completed', due_date: '2026-10-25' },
      { id: 'p2', status: 'completed', due_date: '2026-11-05' },
      { id: 'p3', status: 'in_progress', due_date: '2026-11-18' },
      { id: 'p4', status: 'in_progress', due_date: '2026-11-28' },
    ],
  }, now);
  assert.equal(twoActiveHealthy.lineTone, 'sky');
});

test('computeWorkflowCardTimeline spreads all phases evenly when all share parent due_date and de-overlaps clustered phases', () => {
  const now = new Date('2026-11-18T10:00:00+07:00');

  // All 6 todo phases inherit parent due_date while timeline is running -> spread cleanly 6%..94%, amber warning line, all dots slate (Gray)
  const sameDue = computeWorkflowCardTimeline({
    status: 'in_progress',
    created_at: '2026-11-18T02:37:07Z',
    due_date: '2026-11-30',
    phases: Array.from({ length: 6 }, () => ({ status: 'todo', due_date: '2026-11-30' })),
  }, now);
  assert.equal(sameDue.phaseDots.length, 6);
  assert.equal(sameDue.phaseDots[0].posPct, 6);
  assert.equal(sameDue.phaseDots[5].posPct, 94);
  for (let i = 1; i < 6; i++) {
    assert.ok(sameDue.phaseDots[i].posPct - sameDue.phaseDots[i - 1].posPct > 15);
  }
  assert.equal(sameDue.lineTone, 'amber');
  assert.ok(sameDue.phaseDots.every((d) => d.tone === 'slate'));

  // 2 phases share the exact same deadline (Nov 25, +7d > 2d) -> clustered cleanly without overlap, active phase turns line emerald
  const clustered = computeWorkflowCardTimeline({
    status: 'in_progress',
    created_at: '2026-11-10T02:00:00Z',
    due_date: '2026-11-30',
    phases: [
      { status: 'in_progress', due_date: '2026-11-25' },
      { status: 'todo', due_date: '2026-11-25' },
      { status: 'todo', due_date: '2026-11-29' },
    ],
  }, now);
  assert.equal(clustered.lineTone, 'emerald');
  assert.ok(clustered.phaseDots[1].posPct > clustered.phaseDots[0].posPct);
  assert.ok(clustered.phaseDots[1].posPct - clustered.phaseDots[0].posPct >= 4);
  assert.ok(clustered.phaseDots[2].posPct > clustered.phaseDots[1].posPct);
  assert.equal(clustered.phaseDots[0].tone, 'sky');
  assert.equal(clustered.phaseDots[1].tone, 'slate');
});

test('computeWorkflowCardTimeline prefers explicit start_date over created_at and getEntityScheduleMeta unifies badge semantics', () => {
  const now = new Date('2026-11-18T11:30:00+07:00');
  const unphasedRunning = computeWorkflowCardTimeline({
    status: 'active',
    start_date: '2026-11-18',
    due_date: '2026-11-30',
    phases: [],
  }, now);
  assert.equal(unphasedRunning.progressFillPct, 6);
  assert.equal(unphasedRunning.lineTone, 'amber');

  const futureUnstarted = computeWorkflowCardTimeline({
    status: 'active',
    start_date: '2026-11-25',
    due_date: '2026-11-30',
    phases: [{ status: 'todo', due_date: '2026-11-30' }],
  }, now);
  assert.equal(futureUnstarted.progressFillPct, 0);
  assert.equal(futureUnstarted.lineTone, 'sky');

  const project3Like = computeWorkflowCardTimeline({
    status: 'active',
    created_at: '2026-11-18T02:00:00Z',
    start_date: '2026-11-01',
    due_date: '2026-11-30',
    phases: [{ status: 'todo', due_date: '2026-11-30' }],
  }, now);
  assert.equal(project3Like.effectiveStartDay, '2026-11-01');
  assert.equal(project3Like.progressFillPct, 59);
  assert.equal(project3Like.lineTone, 'amber'); // timeline running (59%) while all 4 phases are still unstarted (slate) -> amber

  const meta12d = getEntityScheduleMeta({ status: 'active', due_date: '2026-11-30' }, false, now);
  assert.equal(meta12d.daysLeftTone, 'sky');
  assert.equal(meta12d.daysLeftText, 'Còn 12 ngày');
  assert.equal(meta12d.statusTone, 'sky');
  assert.equal(meta12d.statusLabel, 'Đúng hạn');

  const metaDueSoon = getEntityScheduleMeta({ status: 'active', due_date: '2026-11-18' }, false, now);
  assert.equal(metaDueSoon.daysLeftTone, 'amber');
  assert.equal(metaDueSoon.daysLeftText, 'Hôm nay');
  assert.equal(metaDueSoon.statusTone, 'amber');
  assert.equal(metaDueSoon.statusLabel, 'Sắp hạn');

  const metaOverdue = getEntityScheduleMeta({ status: 'active', due_date: '2026-11-10' }, false, now);
  assert.equal(metaOverdue.daysLeftTone, 'rose');
  assert.equal(metaOverdue.daysLeftText, 'Trễ 8 ngày');
  assert.equal(metaOverdue.statusTone, 'rose');
  assert.equal(metaOverdue.statusLabel, 'Quá hạn');

  const metaDone = getEntityScheduleMeta({ status: 'completed', due_date: '2026-11-10' }, false, now);
  assert.equal(metaDone.daysLeftTone, 'emerald');
  assert.equal(metaDone.statusTone, 'emerald');
  assert.equal(metaDone.statusLabel, 'Hoàn thành');
});

test('classifyWorkflowHubStatusBucket aligns 5 filter boxes with card timeline line colors', () => {
  assert.equal(classifyWorkflowHubStatusBucket({ status: 'completed', phases: [] }, { lineTone: 'emerald' }), 'done');
  assert.equal(classifyWorkflowHubStatusBucket({ status: 'active', phases: [] }, { lineTone: 'amber' }, true), 'unphased');
  assert.equal(classifyWorkflowHubStatusBucket({ status: 'active', phases: [] }, { lineTone: 'amber' }, false), null);
  assert.equal(classifyWorkflowHubStatusBucket({ status: 'completed', phases: [] }, { lineTone: 'emerald' }, false), null);
  assert.equal(classifyWorkflowHubStatusBucket({ status: 'active', phases: [{}] }, { lineTone: 'rose' }), 'overdue');
  assert.equal(classifyWorkflowHubStatusBucket({ status: 'active', phases: [{}] }, { lineTone: 'amber' }), 'due_soon');
  assert.equal(classifyWorkflowHubStatusBucket({ status: 'active', phases: [{}] }, { lineTone: 'emerald' }), 'done');
  assert.equal(classifyWorkflowHubStatusBucket({ status: 'active', phases: [{}] }, { lineTone: 'sky' }), 'open');
  assert.equal(classifyWorkflowHubStatusBucket({ status: 'active', phases: [{}] }, { lineTone: 'slate' }), 'open');
});
