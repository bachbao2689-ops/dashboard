import { isAssetApprover } from './production-role-scope.mjs';
import { narrowRows } from './staging-work-reads.mjs';
import { readWorkflow } from './workflow-read.mjs';
import { getActorWorkScope, getGlobalEpoch, readProductionWorkflow, resolveActiveActor } from './production-work-scope.mjs';

// Every query is fixed in code. Role is read from the server-side D1 session.
// Plain base queries avoid per-row correlated subqueries; relations are hydrated in JS from cached lookup maps.
const tableReads = new Map([
  ['workspaces', { table: 'workspaces', alias: '', sql: 'SELECT id,name,slug,logo_url,tagline,owner_id,created_at FROM workspaces', cols: ['id','slug','owner_id','created_at'], lookups: [] }],
  ['departments', { table: 'departments', alias: '', sql: 'SELECT id,workspace_id,name,code,head_id,created_at FROM departments', cols: ['id','workspace_id','name','code','head_id','created_at'], lookups: [] }],
  ['users', { table: 'users', alias: '', sql: 'SELECT id,name,email,created_at,avatar_url,role,employment_level,job_title,department_id,is_active FROM users', cols: ['id','email','role','department_id','is_active','auth_id','created_at','name'], lookups: [] }],
  ['projects', { table: 'projects', alias: 'p', sql: 'SELECT p.* FROM projects p', cols: ['id','workspace_id','status','department_id','created_by','campaign_id','priority','created_at','start_date','due_date','name'], lookups: ['users','departments'] }],
  ['campaigns', { table: 'campaigns', alias: 'c', sql: 'SELECT c.* FROM campaigns c', cols: ['id','workspace_id','status','department_id','created_by','lead_id','created_at','start_date','end_date','name'], lookups: ['users','departments'] }],
  ['tasks', { table: 'tasks', alias: 't', sql: `SELECT t.id,t.workspace_id,t.project_id,t.campaign_id,t.department_id,t.assignee_id,t.created_by,t.task_ref,t.title,t.description,
    t.status,t.priority,t.due_date,t.start_date,t.completed_at,t.created_at,t.updated_at,t.workflow_phase_id,t.workflow_status,
    t.attachments_count,t.comments_count,t.column_id,t.position,t.parent_task_id,t.custom_fields FROM tasks t`,
    cols: ['id','workspace_id','project_id','campaign_id','department_id','assignee_id','created_by','status','priority','workflow_phase_id','column_id','parent_task_id','created_at','updated_at','due_date','start_date','completed_at','position'],
    lookups: ['users','departments','projects','campaigns','columns'] }],
  ['project_subtasks', { table: 'project_subtasks', alias: 't', sql: 'SELECT t.* FROM project_subtasks t',
    cols: ['id','project_id','assignee_id','status','workflow_phase_id','priority','created_at','due_date','start_date','completed_at'],
    lookups: ['users','departments','projects'] }],
  ['campaign_subtasks', { table: 'campaign_subtasks', alias: 't', sql: 'SELECT t.* FROM campaign_subtasks t',
    cols: ['id','campaign_id','assignee_id','status','workflow_phase_id','priority','created_at','due_date','start_date','completed_at'],
    lookups: ['users','departments','campaigns'] }],
  ['project_members', { table: 'project_members', alias: 'm', sql: 'SELECT m.* FROM project_members m', cols: ['project_id','user_id','workflow_role','created_at'], lookups: ['users'] }],
  ['campaign_members', { table: 'campaign_members', alias: 'm', sql: 'SELECT m.* FROM campaign_members m', cols: ['campaign_id','user_id','workflow_role','created_at'], lookups: ['users'] }],
  ['comments', { table: 'comments', alias: 'c', sql: 'SELECT c.* FROM comments c', cols: ['id','task_id','author_id','created_at'], lookups: ['users'] }],
  ['project_comments', { table: 'project_comments', alias: 'c', sql: 'SELECT c.* FROM project_comments c', cols: ['id','project_id','author_id','created_at'], lookups: ['users'] }],
  ['asset_categories', { table: 'asset_categories', alias: '', sql: 'SELECT id,workspace_id,name,icon,created_at FROM asset_categories', cols: ['id','workspace_id','name','created_at'], lookups: [] }],
  ['assets', { table: 'assets', alias: 'a', sql: `SELECT a.id,a.workspace_id,a.asset_code,a.name,a.category_id,a.condition,a.location,a.status,a.is_available,a.description,
    a.purchase_date,a.purchase_price,a.serial_number,a.image_url,a.maintenance_notes,a.maintenance_notes AS notes,a.created_at,a.updated_at FROM assets a`, cols: ['id','workspace_id','category_id','status','is_available','asset_code','created_at','updated_at','name'], lookups: ['asset_categories'] }],
  ['borrow_requests', { table: 'borrow_requests', alias: 'b', sql: 'SELECT b.* FROM borrow_requests b', cols: ['id','workspace_id','asset_id','requester_id','department_id','approval_status','created_at','borrowed_at','returned_at'], lookups: ['users','departments','assets'] }],
  ['columns', { table: 'columns', alias: '', sql: 'SELECT id,workspace_id,name,color,position,is_default FROM columns', cols: ['id','workspace_id','is_default','position'], lookups: [] }],
  ['workflow_tracks', { table: 'workflow_tracks', alias: 'workflow_tracks', sql: 'SELECT id,entity_type,entity_id,created_at FROM workflow_tracks', cols: ['id','entity_type','entity_id','created_at'], lookups: [] }],
  ['workflow_phases', { table: 'workflow_phases', alias: 'workflow_phases', sql: 'SELECT * FROM workflow_phases', cols: ['id','workflow_id','status','position','created_at','due_date'], lookups: [] }],
  ['workflow_phase_members', { table: 'workflow_phase_members', alias: 'workflow_phase_members', sql: 'SELECT * FROM workflow_phase_members', cols: ['phase_id','user_id','role','created_at'], lookups: [] }],
  ['activity_log', { table: 'activity_log', alias: 'l', sql: `SELECT l.id,l.workspace_id,l.user_id,l.entity_id,l.entity_type,l.action,
    l.old_value,l.new_value,l.metadata,l.created_at FROM activity_log l`,
    cols: ['id','workspace_id','user_id','entity_id','entity_type','action','created_at'], lookups: ['users'] }],
]);

const EPOCH_CACHEABLE_RESOURCES = new Set([
  'projects','campaigns','tasks','project_subtasks','campaign_subtasks',
  'project_members','campaign_members','comments','project_comments',
  'columns','workflow_tracks','workflow_phases','workflow_phase_members','activity_log',
  'rpc/workflow_hub_index','rpc/workflow_root',
]);

const dbEpochState = new WeakMap();
const MAX_READ_CACHE = 120;

async function getIsolateEpochCache(db, useCache) {
  if (!useCache) return null;
  let state = dbEpochState.get(db);
  const gEpoch = getGlobalEpoch();
  const now = Date.now();
  if (state && state.globalEpoch === gEpoch && state.checkedAt + 1200 > now) {
    return state;
  }
  let dbEpoch = 0;
  try {
    const row = await db.prepare('SELECT epoch FROM scope_epoch WHERE id = 1').first();
    dbEpoch = Number(row?.epoch ?? 0);
  } catch {
    return null;
  }
  if (!state || state.dbEpoch !== dbEpoch || state.globalEpoch !== gEpoch) {
    state = { dbEpoch, globalEpoch: gEpoch, checkedAt: now, responses: new Map(), lookups: new Map() };
    dbEpochState.set(db, state);
  } else {
    state.checkedAt = now;
  }
  return state;
}

const lookupQueries = {
  users: 'SELECT id, name, avatar_url FROM users',
  departments: 'SELECT id, name FROM departments',
  projects: 'SELECT id, name, status, workspace_id, department_id, priority FROM projects',
  campaigns: 'SELECT id, name, status, workspace_id, department_id FROM campaigns',
  columns: 'SELECT id, name FROM columns',
  asset_categories: 'SELECT id, name, icon FROM asset_categories',
  assets: 'SELECT id, name, asset_code, status, condition FROM assets',
};

async function loadLookups(db, names, epochCache) {
  const out = {};
  if (!names?.length) return out;
  const missing = [];
  for (const name of names) {
    if (epochCache?.lookups.has(name)) {
      out[name] = epochCache.lookups.get(name);
    } else {
      missing.push(name);
    }
  }
  if (missing.length) {
    const loaded = await Promise.all(missing.map(async name => {
      const { results } = await db.prepare(lookupQueries[name]).all();
      const map = new Map();
      for (const row of results) map.set(row.id, row);
      if (epochCache) epochCache.lookups.set(name, map);
      return [name, map];
    }));
    for (const [name, map] of loaded) out[name] = map;
  }
  return out;
}

function hydrateRow(resource, row, lookups) {
  const pickUser = (id) => {
    if (id == null) return null;
    const u = lookups.users?.get(id);
    return u ? { id: u.id, name: u.name, avatar_url: u.avatar_url ?? null } : null;
  };
  const pickDept = (id) => {
    if (id == null) return null;
    const d = lookups.departments?.get(id);
    return d ? { id: d.id, name: d.name } : null;
  };
  const pickParent = (kind, id) => {
    if (id == null) return null;
    const src = kind === 'project' ? lookups.projects?.get(id) : lookups.campaigns?.get(id);
    if (!src) return null;
    return {
      id: src.id,
      name: src.name,
      status: src.status,
      workspace_id: src.workspace_id,
      department_id: src.department_id,
      priority: kind === 'project' ? src.priority : null,
      department: pickDept(src.department_id),
    };
  };

  switch (resource) {
    case 'projects':
      row.creator = pickUser(row.created_by);
      row.department = pickDept(row.department_id);
      break;
    case 'campaigns':
      row.creator = pickUser(row.created_by);
      row.lead = pickUser(row.lead_id);
      row.department = pickDept(row.department_id);
      break;
    case 'tasks':
      row.assignee = pickUser(row.assignee_id);
      row.department = pickDept(row.department_id);
      row.project = pickParent('project', row.project_id);
      row.campaign = pickParent('campaign', row.campaign_id);
      row.column = row.column_id != null && lookups.columns?.get(row.column_id)
        ? { name: lookups.columns.get(row.column_id).name }
        : null;
      break;
    case 'project_subtasks':
      row.assignee = pickUser(row.assignee_id);
      row.projects = pickParent('project', row.project_id);
      break;
    case 'campaign_subtasks':
      row.assignee = pickUser(row.assignee_id);
      row.campaigns = pickParent('campaign', row.campaign_id);
      break;
    case 'project_members':
    case 'campaign_members':
      row.user = pickUser(row.user_id);
      break;
    case 'comments':
    case 'project_comments':
      row.author = pickUser(row.author_id);
      break;
    case 'assets': {
      const cat = row.category_id != null ? lookups.asset_categories?.get(row.category_id) : null;
      row.category = cat ? { name: cat.name, icon: cat.icon } : null;
      break;
    }
    case 'borrow_requests': {
      row.requester = pickUser(row.requester_id);
      row.department = pickDept(row.department_id);
      const a = row.asset_id != null ? lookups.assets?.get(row.asset_id) : null;
      row.asset = a ? { id: a.id, name: a.name, asset_code: a.asset_code, status: a.status, condition: a.condition } : null;
      break;
    }
    case 'activity_log': {
      const u = pickUser(row.user_id);
      row.user = u;
      row.author = u;
      break;
    }
  }
}

function toVerifiedActiveActor(actor) {
  const role = String(actor.role || '').trim().toLowerCase();
  const level = String(actor.employment_level || '').trim().toLowerCase();
  const isGlobal = role === 'admin' || level === 'manager' || (role === 'manager' && level !== 'leader');
  return {
    id: actor.id,
    department_id: actor.department_id ?? null,
    role,
    employment_level: level,
    is_active: true,
    isGlobal,
  };
}

const jsonFields = ['creator','lead','department','assignee','project','campaign','projects','campaigns','column','user',
  'author','requester','asset','category','custom_fields','channels','gate_criteria','metadata','mentions','old_value','new_value'];
const booleanFields = ['is_active', 'is_default', 'is_available', 'is_edited'];
const intFilterCols = new Set(['id','user_id','assignee_id','created_by','lead_id','head_id','owner_id','author_id','requester_id']);
const boolFilterCols = new Set(['is_active','is_default','is_available']);
const metaParams = new Set(['select', 'order', 'limit', 'offset']);
const historyMetadataFields = new Map([
  ['creation_details', ['primary_owner_id', 'allow_phase_creation']],
  ['phase_permission_updated', ['allow_phase_creation']],
  ['comment', ['body', 'mentions']],
  ['details_updated', ['quantity', 'base_quantity', 'target_department_id', 'target_department_name', 'checklist_items', 'description']],
]);

function scopeHistoryMetadata(row, isGlobal) {
  if (isGlobal) return row;
  const fields = historyMetadataFields.get(row.action) ?? [];
  row.metadata = Object.fromEntries(fields
    .filter(key => row.metadata && Object.hasOwn(row.metadata, key))
    .map(key => [key, row.metadata[key]]));
  return row;
}

function coerceFilterVal(key, raw) {
  if (boolFilterCols.has(key)) return raw === 'true' || raw === '1' ? 1 : 0;
  if (intFilterCols.has(key) && /^-?\d+$/.test(raw)) return Number(raw);
  return raw;
}

function buildPushdown(entry, searchParams, startIndex) {
  const clauses = [];
  const params = [];
  const prefix = entry.alias ? `${entry.alias}.` : '';
  const allowed = new Set(entry.cols || []);
  let idx = startIndex;
  let allFiltersPushed = true;

  for (const [key, expr] of searchParams.entries()) {
    if (metaParams.has(key)) continue;
    if (!allowed.has(key)) {
      allFiltersPushed = false;
      continue;
    }
    const col = `${prefix}"${key}"`;
    if (expr === 'is.null') {
      clauses.push(`${col} IS NULL`);
    } else if (expr === 'not.is.null') {
      clauses.push(`${col} IS NOT NULL`);
    } else if (expr.startsWith('eq.')) {
      clauses.push(`${col} = ?${idx++}`);
      params.push(coerceFilterVal(key, expr.slice(3)));
    } else if (expr.startsWith('neq.')) {
      clauses.push(`${col} <> ?${idx++}`);
      params.push(coerceFilterVal(key, expr.slice(4)));
    } else if (expr.startsWith('gte.')) {
      clauses.push(`${col} >= ?${idx++}`);
      params.push(coerceFilterVal(key, expr.slice(4)));
    } else if (expr.startsWith('lte.')) {
      clauses.push(`${col} <= ?${idx++}`);
      params.push(coerceFilterVal(key, expr.slice(4)));
    } else if (expr.startsWith('gt.')) {
      clauses.push(`${col} > ?${idx++}`);
      params.push(coerceFilterVal(key, expr.slice(3)));
    } else if (expr.startsWith('lt.')) {
      clauses.push(`${col} < ?${idx++}`);
      params.push(coerceFilterVal(key, expr.slice(3)));
    } else if (expr.startsWith('in.(') && expr.endsWith(')')) {
      const items = expr.slice(4, -1).split(',').filter(Boolean).map(v => v.replace(/^"|"$/g, ''));
      if (!items.length) {
        clauses.push('0 = 1');
      } else {
        const vals = items.map(v => coerceFilterVal(key, v));
        clauses.push(`${col} IN (SELECT value FROM json_each(?${idx++}))`);
        params.push(JSON.stringify(vals));
      }
    } else {
      allFiltersPushed = false;
    }
  }

  let orderSql = '';
  let orderPushed = true;
  const orderExpr = searchParams.get('order');
  if (orderExpr) {
    const orderParts = [];
    for (const seg of orderExpr.split(',').map(s => s.trim()).filter(Boolean)) {
      const tokens = seg.split('.');
      const colName = tokens[0];
      const dir = tokens[1] === 'desc' ? 'DESC' : 'ASC';
      if (!allowed.has(colName) || tokens.some(t => t === 'nullsfirst' || t === 'nullslast')) {
        orderPushed = false;
        break;
      }
      orderParts.push(`${prefix}"${colName}" ${dir}`);
    }
    if (orderPushed && orderParts.length) {
      orderSql = ` ORDER BY ${orderParts.join(', ')}`;
    }
  }

  let limitSql = '';
  let limitPushed = false;
  const rawLimit = searchParams.get('limit');
  const rawOffset = searchParams.get('offset');
  if (allFiltersPushed && orderPushed && rawLimit != null && /^\d+$/.test(rawLimit)) {
    const lim = Math.min(Number(rawLimit), 5000);
    limitSql = ` LIMIT ?${idx++}`;
    params.push(lim);
    if (rawOffset != null && /^\d+$/.test(rawOffset)) {
      limitSql += ` OFFSET ?${idx++}`;
      params.push(Number(rawOffset));
    }
    limitPushed = true;
  }

  return { clauses, params, orderSql, limitSql, allFiltersPushed, limitPushed, nextIndex: idx };
}

// Build fast PK/indexed scope filter from cached actor work scope (zero CTE overhead!)
async function buildScopedFilter(db, actor, resource, searchParams) {
  if (resource === 'borrow_requests') {
    if (await isAssetApprover(db, actor)) return { empty: false, clauses: [], params: [] };
    return { empty: false, clauses: ['b.requester_id = ?1'], params: [actor.id] };
  }

  const scope = await getActorWorkScope(db, actor.id);
  const singleList = (col, ids) => ids.length
    ? { empty: false, clauses: [`${col} IN (SELECT value FROM json_each(?1))`], params: [JSON.stringify(ids)], scope }
    : { empty: true, clauses: [], params: [], scope };

  switch (resource) {
    case 'projects': return singleList('p.id', scope.projectIds);
    case 'campaigns': return singleList('c.id', scope.campaignIds);
    case 'tasks': return singleList('t.id', scope.taskIds);
    case 'project_subtasks': return singleList('t.id', scope.projectSubtaskIds);
    case 'campaign_subtasks': return singleList('t.id', scope.campaignSubtaskIds);
    case 'project_members': return singleList('m.project_id', scope.fullProjectIds);
    case 'campaign_members': return singleList('m.campaign_id', scope.fullCampaignIds);
    case 'comments': return singleList('c.task_id', scope.taskIds);
    case 'project_comments': return singleList('c.project_id', scope.fullProjectIds);
    case 'workflow_phases': return singleList('workflow_phases.id', scope.phaseIds);
    case 'workflow_phase_members': return singleList('workflow_phase_members.phase_id', scope.phaseIds);
    case 'workflow_tracks': {
      const parts = [];
      const params = [];
      let idx = 1;
      if (scope.projectIds.length) {
        parts.push(`(workflow_tracks.entity_type='project' AND workflow_tracks.entity_id IN (SELECT value FROM json_each(?${idx++})))`);
        params.push(JSON.stringify(scope.projectIds));
      }
      if (scope.campaignIds.length) {
        parts.push(`(workflow_tracks.entity_type='campaign' AND workflow_tracks.entity_id IN (SELECT value FROM json_each(?${idx++})))`);
        params.push(JSON.stringify(scope.campaignIds));
      }
      if (!parts.length) return { empty: true, clauses: [], params: [], scope };
      return { empty: false, clauses: [`(${parts.join(' OR ')})`], params, scope };
    }
    case 'activity_log': {
      if (!scope.activityEntityIds.length) return { empty: true, clauses: [], params: [], scope };
      const reqType = searchParams?.get('entity_type');
      const reqAction = searchParams?.get('action');
      const reqEntityId = searchParams?.get('entity_id');

      // Narrow allowed entity IDs by requested entity_type so SQLite doesn't scan 300+ mixed IDs
      let allowedIds = scope.activityEntityIds;
      if (reqType?.startsWith('eq.')) {
        const t = reqType.slice(3);
        if (t === 'project') allowedIds = scope.fullProjectIds;
        else if (t === 'campaign') allowedIds = scope.fullCampaignIds;
        else if (t === 'task') allowedIds = scope.taskIds;
        else if (t === 'project_subtask') allowedIds = scope.projectSubtaskIds;
        else if (t === 'campaign_subtask') allowedIds = scope.campaignSubtaskIds;
        else if (t === 'workflow_phase') allowedIds = scope.phaseIds;
        else return { empty: true, clauses: [], params: [], scope };
      }

      // If caller already filtered entity_id (eq. or in.(...)), intersect in JS!
      let skipEntityIdFilter = false;
      if (reqEntityId?.startsWith('eq.')) {
        const targetId = reqEntityId.slice(3);
        if (!new Set(allowedIds).has(targetId)) return { empty: true, clauses: [], params: [], scope };
        skipEntityIdFilter = true;
      } else if (reqEntityId?.startsWith('in.(') && reqEntityId.endsWith(')')) {
        const allowedSet = new Set(allowedIds);
        const rawItems = reqEntityId.slice(4, -1).split(',').map(v => v.replace(/^"|"$/g, '')).filter(Boolean);
        const requested = rawItems.filter(id => allowedSet.has(id));
        if (!requested.length) return { empty: true, clauses: [], params: [], scope };
        if (requested.length === rawItems.length) skipEntityIdFilter = true;
      }

      if (!allowedIds.length) return { empty: true, clauses: [], params: [], scope };
      const clauses = [];
      const params = [];
      if (!reqType?.startsWith('eq.')) {
        clauses.push("l.entity_type IN ('project','campaign','task','project_subtask','campaign_subtask','workflow_phase')");
      }
      if (!reqAction?.startsWith('eq.')) {
        clauses.push("l.action IN ('creation_details','details_updated','comment','phase_permission_updated')");
      }
      if (!skipEntityIdFilter) {
        clauses.push('l.entity_id IN (SELECT value FROM json_each(?1))');
        params.push(JSON.stringify(allowedIds));
      }
      return { empty: false, clauses, params, scope };
    }
    default:
      return null;
  }
}

export async function readProductionBusiness(request, env, actor, url) {
  if (!Number.isSafeInteger(actor?.id) || actor.id <= 0 || actor.is_active !== true) return null;
  const db = env.PRODUCTION_DB;
  const resource = url.pathname.slice('/api/data/'.length);
  const useIsolateCache = actor._verifiedByWorker === true;

  // Reuse actor already verified in productionActor/resolveEffectiveActor; fallback to DB check for direct test calls.
  const activeActor = useIsolateCache ? toVerifiedActiveActor(actor) : await resolveActiveActor(db, actor.id);
  const isGlobal = Boolean(activeActor?.isGlobal);
  const epochCache = await getIsolateEpochCache(db, useIsolateCache);
  const cacheable = Boolean(epochCache && EPOCH_CACHEABLE_RESOURCES.has(resource));
  const actorScopeKey = isGlobal ? 'G' : String(activeActor?.id ?? 0);

  if (request.method === 'POST' && ['rpc/workflow_hub_index', 'rpc/workflow_root'].includes(resource)) {
    if (request.headers.get('Origin') !== url.origin) return { error: 'Yêu cầu không hợp lệ.', status: 403 };
    if (!activeActor) return { data: resource === 'rpc/workflow_root' ? false : [] };
    if (resource === 'rpc/workflow_root') {
      if (isGlobal) return { data: true };
      const input = await request.json().catch(() => null);
      if (!['project', 'campaign'].includes(input?.k) || typeof input?.e !== 'string') {
        return { error: 'Yêu cầu không hợp lệ.', status: 400 };
      }
      const cacheKey = `POST:${actorScopeKey}:${resource}:${input.k}:${input.e}`;
      if (cacheable && epochCache.responses.has(cacheKey)) return epochCache.responses.get(cacheKey);
      const scope = await getActorWorkScope(db, activeActor.id);
      const allowed = input.k === 'project' ? scope.rootProjectSet.has(input.e) : scope.rootCampaignSet.has(input.e);
      const res = { data: allowed };
      if (cacheable) {
        if (epochCache.responses.size >= MAX_READ_CACHE) epochCache.responses.delete(epochCache.responses.keys().next().value);
        epochCache.responses.set(cacheKey, res);
      }
      return res;
    }
    const cacheKey = `POST:${actorScopeKey}:${resource}`;
    if (cacheable && epochCache.responses.has(cacheKey)) return epochCache.responses.get(cacheKey);
    let res;
    if (isGlobal) {
      const tracks = await readWorkflow(db, activeActor, { productionAdmin: true });
      res = tracks.length > 0 ? { data: tracks } : { data: await readProductionWorkflow(db, activeActor.id) };
    } else {
      res = { data: await readProductionWorkflow(db, activeActor.id) };
    }
    if (cacheable) {
      if (epochCache.responses.size >= MAX_READ_CACHE) epochCache.responses.delete(epochCache.responses.keys().next().value);
      epochCache.responses.set(cacheKey, res);
    }
    return res;
  }

  if (!['GET', 'HEAD'].includes(request.method)) return null;
  const entry = tableReads.get(resource);
  if (!entry) return null;

  if (!activeActor) return request.method === 'HEAD' ? { count: 0 } : { data: [] };

  const cacheKey = `${request.method}:${actorScopeKey}:${resource}:${url.search}`;
  if (cacheable && epochCache.responses.has(cacheKey)) {
    return epochCache.responses.get(cacheKey);
  }

  let scopeFilter = { empty: false, clauses: [], params: [], scope: null };
  if (!isGlobal) {
    const built = await buildScopedFilter(db, activeActor, resource, url.searchParams);
    if (!built) return null;
    if (built.empty) return request.method === 'HEAD' ? { count: 0 } : { data: [] };
    scopeFilter = built;
  }

  const pushed = buildPushdown(entry, url.searchParams, scopeFilter.params.length + 1);
  const whereParts = [...scopeFilter.clauses, ...pushed.clauses];
  const whereSql = whereParts.length ? ` WHERE ${whereParts.join(' AND ')}` : '';

  // Fast HEAD count without correlated subqueries when all filters are pushed down
  if (request.method === 'HEAD' && pushed.allFiltersPushed) {
    const countParams = [...scopeFilter.params, ...pushed.params.slice(0, pushed.limitPushed ? -((url.searchParams.get('offset') != null && /^d+$/.test(url.searchParams.get('offset'))) ? 2 : 1) : undefined)];
    const fromClause = entry.alias ? `${entry.table} ${entry.alias}` : entry.table;
    const countSql = `SELECT COUNT(*) AS cnt FROM ${fromClause}${whereSql}`;
    const countStmt = countParams.length ? db.prepare(countSql).bind(...countParams) : db.prepare(countSql);
    const countRow = await countStmt.first();
    const res = { count: Number(countRow?.cnt || 0) };
    if (cacheable) {
      if (epochCache.responses.size >= MAX_READ_CACHE) epochCache.responses.delete(epochCache.responses.keys().next().value);
      epochCache.responses.set(cacheKey, res);
    }
    return res;
  }

  const fullSql = `${entry.sql}${whereSql}${pushed.orderSql}${pushed.limitSql}`;
  const bindParams = [...scopeFilter.params, ...pushed.params];

  const statement = bindParams.length ? db.prepare(fullSql).bind(...bindParams) : db.prepare(fullSql);
  const [{ results }, lookups] = await Promise.all([
    statement.all(),
    resultsNeededLookups(db, entry.lookups, epochCache),
  ]);
  const scope = scopeFilter.scope;

  const normalized = results.map(row => {
    for (const key of jsonFields) if (typeof row[key] === 'string') row[key] = JSON.parse(row[key]);
    for (const key of booleanFields) if (row[key] != null) row[key] = Boolean(row[key]);
    hydrateRow(resource, row, lookups);
    // Mask parent/parent_task references outside actor's full parent scope (matches original scopedParent)
    if (!isGlobal && scope) {
      if (resource === 'tasks') {
        if (row.parent_task_id && !scope.taskSet.has(row.parent_task_id)) row.parent_task_id = null;
        if (row.project && !scope.fullProjectSet.has(row.project.id)) row.project = null;
        if (row.campaign && !scope.fullCampaignSet.has(row.campaign.id)) row.campaign = null;
      } else if (resource === 'project_subtasks') {
        if (row.projects && !scope.fullProjectSet.has(row.projects.id)) row.projects = null;
      } else if (resource === 'campaign_subtasks') {
        if (row.campaigns && !scope.fullCampaignSet.has(row.campaigns.id)) row.campaigns = null;
      }
    }
    return resource === 'activity_log' ? scopeHistoryMetadata(row, isGlobal) : row;
  });

  // If ORDER BY & LIMIT/OFFSET were already applied in SQL, don't re-apply offset/limit in JS
  let narrowParams = url.searchParams;
  if (pushed.limitPushed) {
    narrowParams = new URLSearchParams(url.searchParams);
    narrowParams.delete('limit');
    narrowParams.delete('offset');
  }
  const data = narrowRows(normalized, narrowParams);
  if (data === null) return { error: 'Bộ lọc này chưa được hỗ trợ trên D1.', status: 400 };
  const res = request.method === 'HEAD' ? { count: data.length } : { data };
  if (cacheable) {
    if (epochCache.responses.size >= MAX_READ_CACHE) epochCache.responses.delete(epochCache.responses.keys().next().value);
    epochCache.responses.set(cacheKey, res);
  }
  return res;
}

async function resultsNeededLookups(db, names, epochCache) {
  return loadLookups(db, names, epochCache);
}
