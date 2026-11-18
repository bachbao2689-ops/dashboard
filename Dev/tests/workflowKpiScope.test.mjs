import test from 'node:test';
import assert from 'node:assert/strict';
import { selectKpiTasksForActor } from '../src/lib/workflowKpiScope.ts';

const tasks = [
  { id: 't1', assignee_id: 10, workflow_phase_id: 'p1', department_id: 'd1' }, // phase 1 (actor 10)
  { id: 't2', assignee_id: 11, workflow_phase_id: 'p1', department_id: 'd1' }, // phase 1 (actor 11, dept d1)
  { id: 't3', assignee_id: 12, workflow_phase_id: 'p2', department_id: 'd2' }, // phase 2 (actor 12, dept d2)
  { id: 't4', assignee_id: 10, workflow_phase_id: 'p2', department_id: 'd2' }, // phase 2 (actor 10)
  { id: 't5', assignee_id: 13, custom_fields: { assignee_ids: [10] }, workflow_phase_id: 'p3', department_id: 'd3' }, // co-assignee 10
];

const phases = [
  { id: 'p1', members: [{ id: 10, role: 'pic' }, { id: 11, role: 'sub_pic' }] },
  { id: 'p2', members: [{ id: 12, role: 'pic' }, { id: 10, role: 'sub_pic' }] },
  { id: 'p3', members: [{ id: 13, role: 'pic' }] },
];

test('selectKpiTasksForActor: Admin/Manager/Parent PIC (isFullAccess) tracks all tasks', () => {
  const res = selectKpiTasksForActor({
    tasks,
    actorId: '99',
    isFullAccess: true,
    isLeader: false,
    resolvedDeptId: 'd1',
    teamMemberIds: new Set(['10', '11']),
    phases,
  });
  assert.equal(res.scopeRole, 'full');
  assert.deepEqual(res.tasks.map((t) => t.id), ['t1', 't2', 't3', 't4', 't5']);
});

test('selectKpiTasksForActor: Department Leader tracks team tasks + own phases + assigned tasks', () => {
  const res = selectKpiTasksForActor({
    tasks,
    actorId: '20',
    isFullAccess: false,
    isLeader: true,
    resolvedDeptId: 'd1',
    teamMemberIds: new Set(['10', '11', '20']),
    phases,
  });
  assert.equal(res.scopeRole, 'leader');
  // t1 (d1, assignee 10), t2 (d1, assignee 11), t4 (assignee 10 in teamMemberIds), t5 (co-assignee 10 in teamMemberIds); excludes t3 (d2, assignee 12)
  assert.deepEqual(res.tasks.map((t) => t.id), ['t1', 't2', 't4', 't5']);
});

test('selectKpiTasksForActor: Staff as Phase PIC tracks PIC phase tasks + own assigned tasks, not teammates in Sub-PIC phase', () => {
  const res = selectKpiTasksForActor({
    tasks,
    actorId: '10',
    isFullAccess: false,
    isLeader: false,
    resolvedDeptId: 'd1',
    teamMemberIds: new Set(['10', '11']),
    phases,
  });
  assert.equal(res.scopeRole, 'phase_pic');
  // t1 & t2 (in p1 where 10 is PIC), t4 (assigned to 10 in p2), t5 (co-assignee 10); excludes t3 (teammate in p2 where 10 is only sub_pic)
  assert.deepEqual(res.tasks.map((t) => t.id), ['t1', 't2', 't4', 't5']);
});

test('selectKpiTasksForActor: Staff as Sub-PIC only (actor 11) tracks ONLY personal assigned tasks', () => {
  const res = selectKpiTasksForActor({
    tasks,
    actorId: '11',
    isFullAccess: false,
    isLeader: false,
    resolvedDeptId: 'd1',
    teamMemberIds: new Set(['10', '11']),
    phases,
  });
  assert.equal(res.scopeRole, 'personal');
  // Only t2 is assigned to actor 11; t1 in p1 (where 11 is sub_pic) is excluded!
  assert.deepEqual(res.tasks.map((t) => t.id), ['t2']);
});
