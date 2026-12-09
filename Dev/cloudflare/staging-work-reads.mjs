import { readWorkflow } from './workflow-read.mjs';

const fixturePattern = '90000000-0000-4000-8000-0000000000[0-9a-f][0-9a-f]';
const isFixtureRecord = value => typeof value === 'string' && /^90000000-0000-4000-8000-0000000000[0-9a-f]{2}$/.test(value);
const isFixtureUser = id => Number.isSafeInteger(id) && id >= -9099 && id <= -9001;

const workQueries = {
  projects: ['SELECT id, workspace_id, created_by, assets_url FROM projects WHERE id GLOB ?1', 'project'],
  campaigns: ['SELECT id, workspace_id, created_by, lead_id FROM campaigns WHERE id GLOB ?1', 'campaign'],
  project_members: ['SELECT project_id, user_id, workflow_role, created_at FROM project_members WHERE project_id GLOB ?1', 'project'],
  campaign_members: ['SELECT campaign_id, user_id, workflow_role, created_at FROM campaign_members WHERE campaign_id GLOB ?1', 'campaign'],
  project_subtasks: [`SELECT id, project_id, title, assignee_id, due_date, status, created_at, workflow_phase_id,
    workflow_status, start_date, updated_at, completed_at, description, priority, custom_fields
    FROM project_subtasks WHERE id GLOB ?1`, 'project'],
  campaign_subtasks: [`SELECT id, campaign_id, title, assignee_id, due_date, status, created_at, workflow_phase_id,
    workflow_status, start_date, updated_at, completed_at, description, priority, custom_fields
    FROM campaign_subtasks WHERE id GLOB ?1`, 'campaign'],
  tasks: [`SELECT t.id, t.workspace_id, t.project_id, t.campaign_id, t.title, t.task_ref, t.description, t.department_id,
    t.assignee_id, t.priority, t.status, t.start_date, t.due_date, t.completed_at, t.column_id, t.position, t.created_by,
    t.created_at, t.updated_at, t.workflow_phase_id, t.workflow_status, t.custom_fields, t.parent_task_id, c.name column_name
    FROM tasks t LEFT JOIN columns c ON c.id = t.column_id AND c.id GLOB ?1 AND c.workspace_id = t.workspace_id
    WHERE t.id GLOB ?1`],
};

const inventoryQueries = {
  asset_categories: `SELECT id, workspace_id, name, icon, created_at FROM asset_categories
    WHERE id GLOB ?1 AND workspace_id GLOB ?1`,
  assets: `SELECT a.id, a.workspace_id, a.asset_code, a.name, a.category_id, a.condition, a.location,
    a.status, a.is_available, a.description, a.purchase_date, a.purchase_price, a.serial_number,
    a.maintenance_scheduled, a.maintenance_notes, a.created_at, a.updated_at, c.name category_name, c.icon category_icon
    FROM assets a LEFT JOIN asset_categories c ON c.id = a.category_id AND c.id GLOB ?1 AND c.workspace_id = a.workspace_id
    WHERE a.id GLOB ?1 AND a.workspace_id GLOB ?1 AND a.added_by BETWEEN -9099 AND -9001`,
  borrow_requests: `SELECT b.id, b.workspace_id, b.asset_id, b.requester_id, b.department_id, b.requested_at,
    b.borrow_date, b.due_date, b.returned_at, b.purpose, b.condition_at_borrow, b.approval_status,
    b.approved_at, b.return_condition, b.return_confirmed_at, b.notes, b.created_at,
    a.name asset_name, a.asset_code, a.condition asset_condition, a.status asset_status,
    u.name requester_name, d.name department_name
    FROM borrow_requests b JOIN assets a ON a.id = b.asset_id AND a.workspace_id = b.workspace_id
    JOIN users u ON u.id = b.requester_id
    LEFT JOIN departments d ON d.id = b.department_id AND d.id GLOB ?1
    WHERE b.id GLOB ?1 AND b.asset_id GLOB ?1 AND b.workspace_id GLOB ?1
      AND a.added_by BETWEEN -9099 AND -9001 AND u.id BETWEEN -9099 AND -9001
      AND (b.requester_id = ?2 OR ?3 = 1)`,
  columns: `SELECT id, workspace_id, name, color, position, is_default FROM columns
    WHERE id GLOB ?1 AND workspace_id GLOB ?1`,
};

const filterKeys = new Set([
  'id', 'workspace_id', 'project_id', 'campaign_id', 'department_id', 'user_id', 'workflow_role',
  'task_ref', 'title', 'name', 'status', 'priority', 'assignee_id', 'created_by', 'lead_id', 'asset_id',
  'requester_id', 'category_id', 'approval_status', 'is_available', 'workflow_phase_id', 'workflow_status',
  'column_id', 'parent_task_id', 'created_at', 'updated_at', 'requested_at', 'returned_at', 'due_date',
  'start_date', 'end_date', 'completed_at', 'position', 'asset_code',
  'entity_id', 'entity_type', 'action', 'is_active', 'is_read', 'workflow_id', 'phase_id', 'author_id', 'code',
  'role', 'task_id', 'email', 'employment_level', 'job_title', 'auth_id', 'slug', 'owner_id', 'head_id',
  'is_default', 'is_edited', 'location', 'condition', 'serial_number', 'channel_id', 'recipient_id', 'publish_at', 'type', 'read_at',
]);

async function selectRows(db, query, ...bindings) {
  return (await db.prepare(query).bind(...bindings).all()).results;
}

export function narrowRows(rows, params) {
  const makeFilter = (key, expression) => {
    const assignee = key === 'custom_fields->assignee_ids' && /^cs\.\[(-?\d+)\]$/.exec(expression);
    if (assignee) return row => Array.isArray(row.custom_fields?.assignee_ids)
      && row.custom_fields.assignee_ids.some(id => String(id) === assignee[1]);
    const [, negated, operator, operand] = /^(not\.)?(eq|neq|is|in|gt|gte|lt|lte)\.(.*)$/.exec(expression) ?? [];
    if (!filterKeys.has(key) || !operator) return null;
    const value = operand.replace(/^"|"$/g, '');
    const members = operator === 'in' && /^\(.*\)$/.test(operand)
      ? operand.slice(1, -1).split(',').map(item => item.replace(/^"|"$/g, '')) : [];
    if (operator === 'in' && !members.length) return null;
    return row => {
      const actual = row[key];
      const expected = typeof actual === 'number' ? Number(value) : value;
      const matches = operator === 'eq' ? actual != null && String(actual) === value
        : operator === 'neq' ? (actual == null || String(actual) !== value)
        : operator === 'is' ? value === 'null' ? actual == null : String(actual) === value
        : operator === 'in' ? actual != null && members.includes(String(actual))
        : actual != null && (operator === 'gt' ? actual > expected : operator === 'gte' ? actual >= expected
          : operator === 'lt' ? actual < expected : actual <= expected);
      return negated ? !matches : matches;
    };
  };
  const filters = [];
  for (const [key, value] of params) {
    if (['select', 'order', 'offset', 'limit'].includes(key)) continue;
    if (key === 'or' && /^\(.*\)$/.test(value)) {
      const alternatives = value.slice(1, -1).split(',').map(expression => {
        const dot = expression.indexOf('.');
        return dot > 0 ? makeFilter(expression.slice(0, dot), expression.slice(dot + 1)) : null;
      });
      if (alternatives.some(filter => !filter)) return null;
      filters.push(row => alternatives.some(filter => filter(row)));
      continue;
    }
    const filter = makeFilter(key, value);
    if (!filter) return null;
    filters.push(filter);
  }
  const order = (params.get('order') || 'id.asc').split(',').map(expression => expression.split('.'));
  if (order.some(([key, direction]) => !filterKeys.has(key) || (direction && !['asc', 'desc'].includes(direction)))) return null;
  const offset = Number(params.get('offset') ?? 0);
  const limit = Number(params.get('limit') ?? 500);
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 0) return null;
  return rows.filter(row => filters.every(filter => filter(row))).sort((a, b) => {
    for (const [key, direction = 'asc', nulls] of order) {
      if (a[key] === b[key]) continue;
      if (a[key] == null || b[key] == null) {
        const nullFirst = nulls ? nulls === 'nullsfirst' : direction === 'desc';
        return (a[key] == null) === nullFirst ? -1 : 1;
      }
      const cmp = a[key] < b[key] ? -1 : 1;
      return direction === 'desc' ? -cmp : cmp;
    }
    return String(a.id ?? '').localeCompare(String(b.id ?? ''));
  }).slice(offset, offset + Math.min(limit, 500));
}

function readInventory(db, resource, actor) {
  if (resource !== 'borrow_requests') return selectRows(db, inventoryQueries[resource], fixturePattern);
  const role = actor.role?.trim().toLowerCase();
  const level = actor.employment_level?.trim().toLowerCase();
  const leader = level !== 'manager' && (role === 'leader' || level === 'leader');
  const approval = role === 'admin' || (leader && actor.department_name?.trim().toLowerCase() === 'design');
  return selectRows(db, inventoryQueries[resource], fixturePattern, actor.id, Number(approval));
}

function inventoryRow(resource, row) {
  if (resource === 'assets') {
    const { category_name, category_icon, ...asset } = row;
    return { ...asset, is_available: Boolean(row.is_available), notes: row.maintenance_notes,
      category: category_name ? { name: category_name, icon: category_icon } : null };
  }
  if (resource === 'borrow_requests') {
    const { asset_name, asset_code, asset_condition, asset_status, requester_name, department_name, ...request } = row;
    return { ...request, asset: { id: row.asset_id, name: asset_name, asset_code, condition: asset_condition, status: asset_status },
      requester: { name: requester_name }, department: department_name ? { name: department_name } : null };
  }
  return resource === 'columns' ? { ...row, is_default: Boolean(row.is_default) } : row;
}

async function readWork(db, resource, actor, fixtureActor) {
  const [query, kind] = workQueries[resource];
  const [rows, tracks, people, departments] = await Promise.all([
    selectRows(db, query, fixturePattern), readWorkflow(db, actor),
    selectRows(db, `SELECT id, name, avatar_url FROM users WHERE id BETWEEN -9099 AND -9001`),
    selectRows(db, `SELECT id, name FROM departments WHERE id GLOB ?1`, fixturePattern),
  ]);
  const trackByParent = new Map(tracks.filter(track => isFixtureRecord(track.entity_id))
    .map(track => [`${track.entity_type}:${track.entity_id}`, track]));
  const peopleById = new Map(people.map(person => [person.id, person]));
  const departmentsById = new Map(departments.map(department => [department.id, department]));
  const person = id => peopleById.get(id) ?? null;
  const department = id => departmentsById.get(id) ?? null;
  const parent = (track, workspaceId) => track ? {
    id: track.entity_id, name: track.name, status: track.status, priority: track.priority,
    department_id: track.department_id, department: department(track.department_id), workspace_id: workspaceId,
  } : null;

  if (resource === 'projects' || resource === 'campaigns') return rows.flatMap(row => {
    const track = trackByParent.get(`${kind}:${row.id}`);
    if (!track || (row.workspace_id !== null && !isFixtureRecord(row.workspace_id))) return [];
    return [{ ...row, ...parent(track, row.workspace_id), created_at: track.created_at,
      start_date: track.start_date, description: track.description, creator: person(row.created_by),
      ...(kind === 'project' ? { due_date: track.due_date, campaign_id: track.campaign_id }
        : { end_date: track.due_date, objective: track.description, budget: track.budget, channels: track.channels, lead: person(row.lead_id) }),
    }];
  });

  if (resource === 'project_members' || resource === 'campaign_members') {
    return rows.filter(row => fixtureActor(row.user_id) && trackByParent.has(`${kind}:${row[`${kind}_id`]}`))
      .map(row => ({ ...row, user: person(row.user_id) }));
  }

  const workspaces = new Map((await selectRows(db, `SELECT 'project' kind, id, workspace_id FROM projects WHERE id GLOB ?1
    UNION ALL SELECT 'campaign', id, workspace_id FROM campaigns WHERE id GLOB ?1`, fixturePattern))
    .map(row => [`${row.kind}:${row.id}`, isFixtureRecord(row.workspace_id) ? row.workspace_id : null]));
  return rows.flatMap(row => {
    if (row.workspace_id !== undefined && !isFixtureRecord(row.workspace_id)) return [];
    const project = trackByParent.get(`project:${row.project_id}`);
    const campaign = trackByParent.get(`campaign:${row.campaign_id}`);
    const track = row.project_id ? project : campaign;
    const phase = track?.phases.find(item => item.id === row.workflow_phase_id && isFixtureRecord(item.id));
    const customFields = JSON.parse(row.custom_fields ?? '{}');
    const coAssignees = Array.isArray(customFields.assignee_ids) ? customFields.assignee_ids : [];
    const personal = row.assignee_id === actor.id || row.created_by === actor.id || coAssignees.some(id => String(id) === String(actor.id));
    const manageable = row.workflow_phase_id ? phase?.can_edit_tasks : track?.root;
    if ((!personal && !manageable) || (row.workflow_phase_id && !phase)) return [];
    const { column_name, ...fields } = row;
    const record = {
      ...fields, project_id: project?.entity_id ?? null, campaign_id: campaign?.entity_id ?? null,
      column_id: column_name ? row.column_id : null, column: column_name ? { name: column_name } : null,
      parent_task_id: isFixtureRecord(row.parent_task_id) ? row.parent_task_id : null,
      custom_fields: customFields, assignee: person(row.assignee_id), department: department(row.department_id),
    };
    const projectInfo = parent(project, workspaces.get(`project:${row.project_id}`));
    const campaignInfo = parent(campaign, workspaces.get(`campaign:${row.campaign_id}`));
    return [{ ...record, project: projectInfo, campaign: campaignInfo,
      ...(kind === 'project' ? { projects: projectInfo } : kind === 'campaign' ? { campaigns: campaignInfo } : {}),
    }];
  });
}

export async function readStagingWork(db, actor, resource, searchParams = new URLSearchParams(), fixtureActor = isFixtureUser) {
  const work = Object.hasOwn(workQueries, resource);
  if (!work && !Object.hasOwn(inventoryQueries, resource)) return null;
  if (!fixtureActor(actor?.id)) return [];
  const current = await db.prepare(`SELECT u.id, u.role, u.employment_level, d.name department_name
    FROM users u LEFT JOIN departments d ON d.id = u.department_id AND d.id GLOB ?1
    WHERE u.id = ?2 AND u.is_active = 1`).bind(fixturePattern, actor.id).first();
  if (!current) return [];
  const rows = work ? await readWork(db, resource, current, fixtureActor)
    : (await readInventory(db, resource, current)).map(row => inventoryRow(resource, row));
  return narrowRows(rows, searchParams);
}
