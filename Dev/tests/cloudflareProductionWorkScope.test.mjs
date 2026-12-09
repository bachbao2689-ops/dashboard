import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { readProductionBusiness } from '../cloudflare/production-reads.mjs';

const origin = 'https://dashboard.example.invalid';
const schema = readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8');

function harness(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(schema);
  sqlite.exec(`
    INSERT INTO users (id,email,name,role,employment_level,is_active) VALUES
      (1,'admin@example.invalid','Fixture Admin','admin','Admin',1),
      (2,'lead@example.invalid','Fixture Design Lead','manager' || char(10),'Leader' || char(9),1),
      (3,'peer@example.invalid','Fixture Design Peer','leader','Leader',1),
      (4,'staff@example.invalid','Fixture Design Staff','member','Staff',1),
      (5,'other@example.invalid','Fixture Operations Staff','member','Staff',1),
      (6,'manager@example.invalid','Fixture Global Manager','manager','Manager',1),
      (7,'disabled@example.invalid','Fixture Disabled Lead','leader','Leader',0);
    INSERT INTO workspaces (id,name,slug,owner_id) VALUES ('workspace','Fixture Workspace','fixture',1);
    INSERT INTO departments (id,workspace_id,name) VALUES
      ('design','workspace','Design'), ('ops','workspace','Operations');
    UPDATE users SET department_id='design' WHERE id IN (2,3,4,7);
    UPDATE users SET department_id='ops' WHERE id=5;
    INSERT INTO projects (id,workspace_id,name,created_by,department_id,status) VALUES
      ('team','workspace','Design project with a foreign label',3,'ops','active'),
      ('only-task','workspace','Private parent with an individual task',5,'design','active'),
      ('foreign-subpic','workspace','Personal outside invite',5,'ops','active'),
      ('foreign-phase','workspace','Personal Phase invite',5,'ops','active'),
      ('owner-evidence','workspace','Admin project with team owner history',1,'ops','active'),
      ('archived','workspace','Archived design project',3,'design','archived');
    INSERT INTO campaigns (id,workspace_id,name,created_by,department_id,status,lead_id) VALUES
      ('campaign-foreign','workspace','An unrelated campaign',5,'design','active',5),
      ('campaign-team','workspace','Team campaign',1,'ops','active',4);
    INSERT INTO project_members (project_id,user_id,workflow_role) VALUES ('foreign-subpic',2,'sub_pic');
    INSERT INTO workflow_tracks (id,entity_type,entity_id) VALUES
      ('w-team','project','team'),('w-task','project','only-task'),('w-subpic','project','foreign-subpic'),
      ('w-phase','project','foreign-phase'),('w-evidence','project','owner-evidence'),('w-archived','project','archived'),
      ('w-campaign-team','campaign','campaign-team'),('w-campaign-foreign','campaign','campaign-foreign');
    INSERT INTO workflow_phases (id,workflow_id,position,title,status,created_by) VALUES
      ('phase-team','w-team',1,'Team Phase','in_progress',3),
      ('phase-foreign','w-task',1,'Foreign Phase','in_progress',5),
      ('phase-invite','w-phase',1,'Only Assigned Phase','in_progress',5),
      ('phase-hidden','w-phase',2,'Hidden Phase','todo',5);
    INSERT INTO workflow_phase_members (phase_id,user_id,role) VALUES ('phase-invite',2,'pic');
    INSERT INTO tasks (id,workspace_id,project_id,department_id,assignee_id,created_by,title,workflow_phase_id,custom_fields) VALUES
      ('team-task','workspace','team','ops',4,3,'Team task','phase-team','{}'),
      ('foreign-mine','workspace','only-task','design',2,5,'Personal outside task','phase-foreign','{}'),
      ('foreign-co','workspace','only-task','design',5,5,'Personally co-assigned','phase-foreign','{"assignee_ids":["2"]}'),
      ('foreign-peer','workspace','only-task','design',5,5,'Other person outside team','phase-foreign','{}'),
      ('subpic-mine','workspace','foreign-subpic','ops',2,5,'Task assigned to Sub-PIC',NULL,'{}'),
      ('subpic-peer','workspace','foreign-subpic','ops',5,5,'Unassigned to Sub-PIC',NULL,'{}'),
      ('phase-mine','workspace','foreign-phase','ops',5,5,'Task in assigned Phase','phase-invite','{}'),
      ('phase-peer','workspace','foreign-phase','ops',5,5,'Task in another Phase','phase-hidden','{}'),
      ('legacy-team','workspace',NULL,'design',NULL,1,'Unassigned legacy team task',NULL,'{}');
    UPDATE tasks SET parent_task_id='foreign-peer' WHERE id='foreign-mine';
    INSERT INTO project_subtasks (id,project_id,title,assignee_id,custom_fields) VALUES
      ('old-team','team','Team legacy subtask',4,'{}'),
      ('old-foreign','only-task','Foreign legacy subtask',5,'{}'),
      ('old-co','only-task','Personally co-assigned legacy subtask',5,'{"assignee_ids":[2]}');
    INSERT INTO campaign_subtasks (id,campaign_id,title,assignee_id) VALUES
      ('old-campaign-team','campaign-team','Team campaign legacy subtask',4),
      ('old-campaign-foreign','campaign-foreign','Foreign campaign legacy subtask',5);
    INSERT INTO activity_log (id,workspace_id,user_id,entity_type,entity_id,action,metadata) VALUES
      ('evidence','workspace',1,'project','owner-evidence','creation_details','{"primary_owner_id":3,"allow_phase_creation":false,"private_extra":"hidden"}'),
      ('event-foreign-parent','workspace',5,'project','only-task','comment','{"body":"Parent-only conversation"}'),
      ('event-my-task','workspace',5,'task','foreign-mine','details_updated','{"quantity":3,"private_extra":"hidden"}'),
      ('event-foreign-task','workspace',5,'task','foreign-peer','details_updated','{"quantity":4}');
  `);

  const db = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      const run = (...params) => ({
        all: () => ({ results: statement.all(...params) }),
        first: () => statement.get(...params) ?? null,
      });
      return {
        ...run(),
        bind(...params) {
          if (!/\?\d/.test(sql)) return run(...params);
          return run(Object.fromEntries(params.map((value, index) => [index + 1, value])));
        },
      };
    },
  };
  const read = (resource, actor, { method = 'GET', params = '', body } = {}) => {
    const url = new URL('/api/data/' + resource + params, origin);
    const request = new Request(url, { method, headers: { Origin: origin }, body: body && JSON.stringify(body) });
    return readProductionBusiness(request, { PRODUCTION_DB: db }, { role: 'member', is_active: true, ...actor }, url);
  };
  return { read, sqlite };
}

async function ids(result) {
  return (await result).data.map(row => row.id).sort();
}

test('Leader scopes by owning team and personal invitation, ignoring a foreign department label', async t => {
  const { read } = harness(t);
  const leader = { id: 2, role: 'manager', employment_level: 'Leader' };
  assert.deepEqual(await ids(read('projects', leader)), ['archived','foreign-phase','foreign-subpic','owner-evidence','team']);
  assert.deepEqual(await ids(read('campaigns', leader)), ['campaign-team']);
  assert.deepEqual(await ids(read('project_subtasks', leader)), ['old-co','old-team']);
  assert.deepEqual(await ids(read('campaign_subtasks', leader)), ['old-campaign-team']);
  const index = (await read('rpc/workflow_hub_index', leader, { method: 'POST' })).data;
  const byParent = new Map(index.map(row => [row.entity_id, row]));
  assert.equal(byParent.has('archived'), false);
  assert.equal(byParent.has('only-task'), false);
  assert.equal(byParent.get('team').root, true);
  assert.equal(byParent.get('team').phases[0].can_edit_tasks, true);
  assert.equal(byParent.get('foreign-subpic').root, false);
  assert.equal(byParent.get('foreign-phase').root, false);
  assert.deepEqual(byParent.get('foreign-phase').phases.map(phase => [phase.id, phase.can_edit_tasks]), [['phase-invite', true]]);
  assert.equal((await read('rpc/workflow_root', leader, { method: 'POST', body: { k: 'project', e: 'foreign-subpic' } })).data, false);
  assert.equal((await read('rpc/workflow_root', leader, { method: 'POST', body: { k: 'project', e: 'team' } })).data, true);
});

test('Direct and co-assigned outside tasks cannot reveal embedded parent or other work', async t => {
  const { read } = harness(t);
  const leader = { id: 2, role: 'leader' };
  assert.deepEqual(await ids(read('tasks', leader)), [
    'foreign-co','foreign-mine','legacy-team','phase-mine','subpic-mine','team-task',
  ]);
  for (const id of ['foreign-mine','foreign-co']) {
    const [task] = (await read('tasks', leader, { params: '?id=eq.' + id })).data;
    assert.equal(task.project, null);
    assert.equal(task.parent_task_id, null);
  }
  assert.deepEqual((await read('projects', leader, { params: '?id=eq.only-task' })).data, []);
  assert.deepEqual((await read('workflow_phases', leader, { params: '?id=eq.phase-hidden' })).data, []);
  assert.deepEqual(await ids(read('activity_log', leader)), ['event-my-task','evidence']);
  const [event] = (await read('activity_log', leader, { params: '?id=eq.event-my-task' })).data;
  assert.equal(event.metadata.quantity, 3);
  assert.equal(Object.hasOwn(event.metadata, 'private_extra'), false);
  assert.equal(Object.hasOwn(event.metadata, 'base_quantity'), false);
  const [ownerEvent] = (await read('activity_log', leader, { params: '?id=eq.evidence' })).data;
  assert.equal(ownerEvent.metadata.allow_phase_creation, false);
});

test('Inactive actors and missing roles fail closed; global Manager and Admin retain work visibility', async t => {
  const { read, sqlite } = harness(t);
  assert.deepEqual((await read('tasks', { id: 7, role: 'admin' })).data, []);
  assert.deepEqual((await read('tasks', { id: 99, role: 'admin' })).data, []);
  assert.equal(await read('tasks', { id: -9001 }), null);
  assert.equal(await read('tasks', { id: 2 }, { method: 'PATCH', body: { id: 'team-task' } }), null);
  assert.deepEqual((await read('tasks', { id: 4 }, { params: '?id=eq.foreign-peer' })).data, []);
  assert.equal((await read('tasks', { id: 6 })).data.length, 9);
  const admin = { id: 1, role: 'admin' };
  assert.equal((await read('tasks', admin)).data.length, 9);
  const [task] = (await read('tasks', admin, { params: '?id=eq.foreign-mine' })).data;
  assert.equal(task.project.id, 'only-task');
  assert.equal(task.parent_task_id, 'foreign-peer');
  assert.equal((await read('rpc/workflow_hub_index', admin, { method: 'POST' })).data.length, 7);
  sqlite.exec("UPDATE users SET role='admin' || char(10) WHERE id=1");
  assert.equal((await read('rpc/workflow_hub_index', admin, { method: 'POST' })).data.length, 7);
});

test('Revocation and scoped pagination re-evaluate active database memberships', async t => {
  const { read, sqlite } = harness(t);
  const leader = { id: 2, role: 'leader' };
  assert.deepEqual(await ids(read('projects', leader, { params: '?id=in.(foreign-subpic,only-task)&limit=1' })), ['foreign-subpic']);
  sqlite.exec("DELETE FROM project_members WHERE project_id='foreign-subpic' AND user_id=2");
  assert.deepEqual(await ids(read('projects', leader, { params: '?id=in.(foreign-subpic,only-task)&limit=1' })), []);
  sqlite.exec('UPDATE users SET is_active=0 WHERE id=2');
  assert.deepEqual(await ids(read('tasks', leader)), []);
});
