import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import pg from 'pg';

const runtimeFile = process.env.DASHBOARD_LOCAL_RUNTIME;
const tables = [
  {table: 'tasks', kind: 'task', parent: 'project'},
  {table: 'project_subtasks', kind: 'project_subtask', parent: 'project'},
  {table: 'campaign_subtasks', kind: 'campaign_subtask', parent: 'campaign'},
];
const denial = 'Only Admin, Manager, Leader, or Phase PIC can complete or cancel a task';

test('Ver 1.03 closed statuses and phase advance enforce database actor scope', {skip: !runtimeFile}, async () => {
  const {env} = JSON.parse(fs.readFileSync(runtimeFile, 'utf8'));
  const url = new URL(env.DB_URL);
  assert.ok(['postgres:', 'postgresql:'].includes(url.protocol));
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
  assert.equal(url.search, '');
  assert.equal(url.hash, '');
  const db = new pg.Client({connectionString: env.DB_URL, ssl: false, connectionTimeoutMillis: 5000});
  let checks = 0;
  const eq = (value, expected, label) => {assert.deepEqual(value, expected, label); checks++;};
  let savepointId = 0;
  const isolated = async (fn) => {
    const point = 'ver103_' + ++savepointId;
    await db.query('savepoint ' + point);
    try {return await fn();}
    finally {
      await db.query('rollback to savepoint ' + point);
      await db.query('release savepoint ' + point);
    }
  };
  const actors = {};
  const as = async (key) => {
    await db.query('reset role');
    await db.query("select set_config('request.jwt.claims', $1, true)", [key ? JSON.stringify({sub: actors[key].auth, role: 'authenticated'}) : '{}']);
    if (key) await db.query('set local role authenticated');
  };
  const denied = (fn, code, label, message) => isolated(async () => {
    let error;
    try {await fn();} catch (caught) {error = caught;}
    eq(error?.code, code, label + (error ? ' (' + error.message + ')' : ''));
    if (message) eq(error?.message, message, label + ' uses the expected guard');
  });
  const dbRows = async (q, args) => (await db.query(q, args)).rows;
  const update = (x, id, column, status) =>
    db.query(`update public.${x.table} set ${column}=$2 where id=$1 returning status,workflow_status`, [id, status]);
  const oneUpdate = async (x, id, column, status, label) => {
    const result = await update(x, id, column, status);
    eq(result.rowCount, 1, label);
    return result.rows[0];
  };
  const batch = (...items) => dbRows('select public.complete_tracked_tasks($1::jsonb) as count', [JSON.stringify(items)]);
  const single = (x, id) => dbRows('select public.complete_tracked_task($1,$2) as completed', [x.kind, id]);
  const advance = (id, version) => dbRows('select public.workflow_advance_phase($1,$2) as next', [id,version]);

  await db.connect();
  try {
    await db.query('begin');
    await db.query("set local statement_timeout = '15s'");
    const [space] = await dbRows('select id from public.workspaces order by id limit 1');
    assert.ok(space, 'Need a local workspace to attach rollback fixtures');
    const dept = randomUUID(), otherDept = randomUUID();
    await db.query("insert into public.departments(id,workspace_id,name) values($1,$3,'Ver103 fixture A'),($2,$3,'Ver103 fixture B')", [dept,otherDept,space.id]);
    let userId = -Math.floor(Date.now() / 10);
    for (const [key, role, level, department] of [
      ['root','member','Staff',dept], ['staff','member','Staff',dept],
      ['sub','member','Staff',dept], ['pic','member','Staff',dept],
      ['co','member','Staff',dept], ['leader','leader','Leader',dept],
      ['foreign','leader','Leader',otherDept], ['manager','manager','Manager',null],
      ['admin','admin','ADMIN',null],
    ]) {
      const id = userId--, auth = randomUUID();
      await db.query('insert into public.users(id,email,name,role,employment_level,department_id,is_active,auth_id) values($1,$2,$3,$4,$5,$6,true,$7)',
        [id, auth+'@ver103.invalid', 'Ver 1.03 fixture '+key,role,level,department,auth]);
      actors[key] = {id, auth};
    }
    const makeParent = async (kind) => {
      const table = kind === 'project' ? 'projects' : 'campaigns';
      const id = randomUUID();
      await db.query(`insert into public.${table}(id,workspace_id,name,created_by,department_id) values($1,$2,'Ver103 parent',$3,$4)`,
        [id,space.id,actors.root.id,dept]);
      await db.query('insert into public.workflow_tracks(entity_type,entity_id) values($1,$2) on conflict do nothing', [kind,id]);
      const [track] = await dbRows('select id from public.workflow_tracks where entity_type=$1 and entity_id=$2', [kind,id]);
      return {id,track:track.id};
    };
    const makePhase = async (parent, position, status = 'in_progress', criteria = []) => {
      const id = randomUUID();
      await db.query(`insert into public.workflow_phases(id,workflow_id,position,title,created_by,status,gate_criteria,updated_at)
        values($1,$2,$3,'Ver103 phase',$4,$5,$6,'2026-01-01')`,
      [id,parent.track,position,actors.root.id,status,JSON.stringify(criteria)]);
      await db.query(`insert into public.workflow_phase_members(phase_id,user_id,role)
        values($1,$2,'pic'),($1,$3,'sub_pic')`, [id,actors.pic.id,actors.sub.id]);
      return id;
    };
    const project = await makeParent('project'), campaign = await makeParent('campaign');
    const parents = {project, campaign};
    const phases = {project:await makePhase(project,1),campaign:await makePhase(campaign,1)};
    const nextProject = await makePhase(project,2,'todo',[{weight:100,checked:true}]);
    const canceledProject = await makePhase(project,3,'cancelled',[{weight:100,checked:true}]);
    const addTask = async (x, assignee='staff', creator='root') => {
      const id = randomUUID(), parent = parents[x.parent].id, phase = phases[x.parent];
      const custom = JSON.stringify({assignee_ids:[actors.co.id]});
      if (x.table==='tasks') {
        await db.query(`insert into public.tasks(id,workspace_id,title,created_by,assignee_id,department_id,${x.parent}_id,workflow_phase_id,custom_fields)
          values($1,$2,'Ver103 task',$3,$4,$5,$6,$7,$8)`, [id,space.id,actors[creator].id,actors[assignee].id,dept,parent,phase,custom]);
      } else {
        await db.query(`insert into public.${x.table}(id,title,assignee_id,${x.parent}_id,workflow_phase_id,custom_fields)
          values($1,'Ver103 task',$2,$3,$4,$5)`, [id,actors[assignee].id,parent,phase,custom]);
      }
      return id;
    };
    const ids = {};
    for (const x of tables) ids[x.kind] = await addTask(x);
    const creatorTask = await addTask(tables[0], 'root', 'staff');

    for (const x of tables) {
      const id = ids[x.kind];
      for (const role of ['staff','sub','co']) {
        await isolated(async () => {
          await as(role);
          await oneUpdate(x,id,'status','in_progress',`${role} ${x.table} in_progress`);
          await oneUpdate(x,id,'workflow_status','in_qa',`${role} ${x.table} in_qa`);
          for (const [column,value] of [['status','completed'],['status','canceled'],['workflow_status','completed'],['workflow_status','canceled']]) {
            await denied(() => update(x,id,column,value),'42501',`${role} ${x.table} ${column}=${value}`,denial);
          }
          await denied(() => batch({kind:x.kind,id}),'42501',`${role} ${x.table} batch`,denial);
          await denied(() => single(x,id),'42501',`${role} ${x.table} single`,denial);
          if (role !== 'staff') {
            await denied(() => db.query(`update public.${x.table} set title='unexpected write', status='in_progress' where id=$1`,[id]),
              '42501',`${role} ${x.table} status grant confers no title write`);
          }
        });
      }
      for (const role of ['pic','root','leader','manager','admin']) {
        await isolated(async () => {
          await as(role);
          const completed = await oneUpdate(x,id,'workflow_status','completed',`${role} ${x.table} completed`);
          eq(completed.workflow_status,'completed','Completion persisted in workflow status');
          await oneUpdate(x,id,'status','in_progress',`${role} ${x.table} reopens completed`);
          const canceled = await oneUpdate(x,id,'status','canceled',`${role} ${x.table} canceled`);
          eq(canceled.workflow_status,'canceled','Cancel persisted in workflow status');
          await oneUpdate(x,id,'workflow_status','in_qa',`${role} ${x.table} reopens canceled`);
          eq((await single(x,id))[0].completed,true,`${role} ${x.table} single`);
          await oneUpdate(x,id,'status','in_progress',`${role} ${x.table} reopens after RPC`);
          eq((await batch({kind:x.kind,id}))[0].count,1,`${role} ${x.table} batch`);
        });
      }
      for (const state of ['completed','canceled']) await isolated(async () => {
        await as('pic');
        await oneUpdate(x,id,'workflow_status',state,'Close fixture as PIC');
        for (const role of ['staff','sub']) {
          await as(role);
          await denied(() => update(x,id,'status','in_progress'),'42501',`${role} ${x.table} cannot reopen ${state}`,denial);
        }
      });
      await isolated(async () => {
        await as('foreign');
        eq((await update(x,id,'status','completed')).rowCount,0,'Foreign Leader outside row scope');
        await denied(() => batch({kind:x.kind,id}),'42501','Foreign Leader cannot batch close',denial);
      });
    }
    await isolated(async () => {
      await as('staff');
      await oneUpdate(tables[0],creatorTask,'status','in_progress','Task creator retains open status edit');
      await denied(() => update(tables[0],creatorTask,'status','complete'),'42501','Individual task creator cannot close',denial);
      await denied(() => db.query(`insert into public.tasks(workspace_id,title,created_by,assignee_id,department_id,status)
        values($1,'Do not create closed',$2,$2,$3,'done')`,[space.id,actors.staff.id,dept]),'42501','Staff cannot insert closed task',denial);
    });
    const otherTask = randomUUID();
    await db.query(
      "insert into public.tasks(id,workspace_id,title,created_by,assignee_id,department_id) values($1,$2,'Outside PIC scope',$3,$3,$4)",
      [otherTask,space.id,actors.root.id,dept]);
    await isolated(async () => {
      await as('pic');
      await denied(() => batch(
        {kind:'project_subtask',id:ids.project_subtask}, {kind:'task',id:otherTask}
      ),'42501','Mixed-authority batch fails atomically',denial);
      const [saved] = await dbRows('select workflow_status from public.project_subtasks where id=$1',[ids.project_subtask]);
      eq(saved.workflow_status,'backlog','Batch failure leaves its earlier in-scope item open');
    });
    for (const role of ['staff','sub','foreign']) await isolated(async () => {
      await as(role);
      await denied(() => advance(phases.project,1),'42501',`${role} cannot advance a phase they do not own`);
    });
    for (const role of ['root','leader','admin','manager']) await isolated(async () => {
      await as('pic');
      for (const x of tables.slice(0,2)) await oneUpdate(x,ids[x.kind],'status','done','Set gate fixture done');
      await oneUpdate(tables[0],creatorTask,'status','done','Set additional task done');
      await as(role);
      eq((await advance(phases.project,1))[0].next,nextProject,`${role} advances a valid gate`);
    });
    await isolated(async () => {
      await as('pic');
      await denied(() => advance(nextProject,1),'40000','Previous open phase blocks advance');
      await denied(() => advance(canceledProject,1),'40000','Canceled phase cannot advance again');
      await denied(() => advance(phases.project,null),'40001','Missing expected version');
      await denied(() => advance(phases.project,99),'40001','Stale expected version');
      await denied(() => advance(phases.project,1),'40000','Condition B requires all active rows');
      await oneUpdate(tables[0],ids.task,'status','done','Complete task');
      await oneUpdate(tables[0],creatorTask,'status','done','Complete additional task');
      await denied(() => advance(phases.project,1),'40000','Open project subtask blocks advance');
      await oneUpdate(tables[1],ids.project_subtask,'status','done','Complete project subtask');
      eq((await advance(phases.project,1))[0].next,nextProject,'PIC advances directly');
      const revisions = await dbRows('select id,status,version,updated_at=now() as touched from public.workflow_phases where id=any($1::uuid[]) order by position',[ [phases.project,nextProject] ]);
      eq(revisions,[
        {id:phases.project,status:'completed',version:2,touched:true},
        {id:nextProject,status:'in_progress',version:2,touched:true},
      ],'Current and next phase status, version and updated_at');
      await denied(() => advance(phases.project,2),'40000','Completed phase cannot advance again');
      eq((await advance(nextProject,2))[0].next,null,'Checklist condition passes and skips already closed next phase');
      await denied(() => advance(phases.campaign,1),'40000','Open campaign subtask blocks advance');
      await oneUpdate(tables[2],ids.campaign_subtask,'status','done','Complete campaign subtask');
      eq((await advance(phases.campaign,1))[0].next,null,'Campaign subtask is counted by Condition B');
    });
    console.log(`Ver 1.03: ${checks} assertions; transaction rolled back.`);
  } finally {
    await db.query('rollback');
    await db.end();
  }
});
