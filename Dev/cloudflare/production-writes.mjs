import { isAdmin, isGlobalManager, isDepartmentLeader, isAssetApprover, isRestrictedClosingStatus, canCloseOrCancelTaskRow } from './production-role-scope.mjs';
const dataPrefix = '/api/data/';
const defaultWorkspace = '9000eae0-528c-47a2-b6f3-eba019d4edca';


const TABLES = {
  tasks: {
    cols: ['id','workspace_id','project_id','task_ref','title','description','department_id','assignee_id','priority','status','start_date','due_date','completed_at','attachments_count','comments_count','column_id','position','created_by','created_at','updated_at','source_row_key','source_data','campaign_id','workflow_phase_id','workflow_status','custom_fields','parent_task_id'],
    json: ['source_data','custom_fields'],
    bool: [],
    int: ['assignee_id','attachments_count','comments_count','created_by'],
    pk: ['id'],
    uuidId: true,
    defaultWorkspace: true,
    setCreator: 'created_by',
    touchUpdatedAt: true,
  },
  projects: {
    cols: ['id','workspace_id','name','description','status','start_date','due_date','created_by','created_at','priority','campaign_id','department_id','assets_url'],
    json: [],
    bool: [],
    int: ['created_by'],
    pk: ['id'],
    uuidId: true,
    defaultWorkspace: true,
    setCreator: 'created_by',
  },
  campaigns: {
    cols: ['id','workspace_id','name','objective','start_date','end_date','budget','channels','lead_id','department_id','status','created_by','created_at'],
    json: ['channels'],
    bool: [],
    int: ['lead_id','created_by'],
    pk: ['id'],
    uuidId: true,
    defaultWorkspace: true,
    setCreator: 'created_by',
  },
  project_subtasks: {
    cols: ['id','project_id','title','assignee_id','due_date','status','created_at','workflow_phase_id','workflow_status','start_date','updated_at','completed_at','description','priority','custom_fields'],
    json: ['custom_fields'],
    bool: [],
    int: ['assignee_id'],
    pk: ['id'],
    uuidId: true,
    touchUpdatedAt: true,
  },
  campaign_subtasks: {
    cols: ['id','campaign_id','title','assignee_id','due_date','status','created_at','workflow_phase_id','workflow_status','start_date','updated_at','completed_at','description','priority','custom_fields'],
    json: ['custom_fields'],
    bool: [],
    int: ['assignee_id'],
    pk: ['id'],
    uuidId: true,
    touchUpdatedAt: true,
  },
  project_members: {
    cols: ['project_id','user_id','created_at','workflow_role'],
    json: [],
    bool: [],
    int: ['user_id'],
    pk: ['project_id','user_id'],
  },
  campaign_members: {
    cols: ['campaign_id','user_id','created_at','workflow_role'],
    json: [],
    bool: [],
    int: ['user_id'],
    pk: ['campaign_id','user_id'],
  },
  comments: {
    cols: ['id','task_id','author_id','body','mentions','is_edited','created_at','updated_at'],
    json: ['mentions'],
    bool: ['is_edited'],
    int: ['author_id'],
    pk: ['id'],
    uuidId: true,
    setCreator: 'author_id',
    touchUpdatedAt: true,
  },
  project_comments: {
    cols: ['id','project_id','author_id','body','created_at','edited_at'],
    json: [],
    bool: [],
    int: ['author_id'],
    pk: ['id'],
    uuidId: true,
    setCreator: 'author_id',
  },
  notifications: {
    cols: ['id','user_id','type','entity_type','entity_id','message','metadata','is_read','read_at','created_at'],
    json: ['metadata'],
    bool: ['is_read'],
    int: ['user_id'],
    pk: ['id'],
    uuidId: true,
  },
  user_preferences: {
    cols: ['user_id','email_new_task','email_due_task','notif_new_borrow','notif_borrow_result','language','timezone','updated_at','ui_state'],
    json: ['ui_state'],
    bool: ['email_new_task','email_due_task','notif_new_borrow','notif_borrow_result'],
    int: ['user_id'],
    pk: ['user_id'],
    touchUpdatedAt: true,
  },
  activity_log: {
    cols: ['id','workspace_id','user_id','action','entity_type','entity_id','old_value','new_value','metadata','created_at'],
    json: ['old_value','new_value','metadata'],
    bool: [],
    int: ['user_id'],
    pk: ['id'],
    uuidId: true,
    defaultWorkspace: true,
    setCreator: 'user_id',
  },
  assets: {
    cols: ['id','workspace_id','asset_code','name','category_id','condition','location','status','is_available','description','purchase_date','purchase_price','serial_number','image_url','maintenance_scheduled','maintenance_notes','added_by','created_at','updated_at','source_row_key','source_data'],
    json: ['source_data'],
    bool: ['is_available'],
    int: ['added_by'],
    pk: ['id'],
    uuidId: true,
    defaultWorkspace: true,
    setCreator: 'added_by',
    touchUpdatedAt: true,
  },
  asset_categories: {
    cols: ['id','workspace_id','name','icon','created_at'],
    json: [],
    bool: [],
    int: [],
    pk: ['id'],
    uuidId: true,
    defaultWorkspace: true,
  },
  borrow_requests: {
    cols: ['id','workspace_id','asset_id','requester_id','department_id','requested_at','borrow_date','due_date','returned_at','purpose','condition_at_borrow','approval_status','approved_by','approved_at','return_condition','return_confirmed_by','return_confirmed_at','notes','created_at'],
    json: [],
    bool: [],
    int: ['requester_id','approved_by','return_confirmed_by'],
    pk: ['id'],
    uuidId: true,
    defaultWorkspace: true,
    setCreator: 'requester_id',
  },
  columns: {
    cols: ['id','workspace_id','name','color','position','is_default'],
    json: [],
    bool: ['is_default'],
    int: ['position'],
    pk: ['id'],
    uuidId: true,
    defaultWorkspace: true,
  },
  departments: {
    cols: ['id','workspace_id','name','code','head_id','created_at'],
    json: [],
    bool: [],
    int: ['head_id'],
    pk: ['id'],
    uuidId: true,
    defaultWorkspace: true,
  },
  workflow_tracks: {
    cols: ['id','entity_type','entity_id','created_at'],
    json: [],
    bool: [],
    int: [],
    pk: ['id'],
    uuidId: true,
  },
  workflow_phases: {
    cols: ['id','workflow_id','position','title','start_date','due_date','status','opportunity','opportunity_note','version','created_by','updated_at','description','gate_criteria'],
    json: ['gate_criteria'],
    bool: [],
    int: ['position','version','created_by'],
    pk: ['id'],
    uuidId: true,
    setCreator: 'created_by',
    touchUpdatedAt: true,
  },
  workflow_phase_members: {
    cols: ['phase_id','user_id','role'],
    json: [],
    bool: [],
    int: ['user_id'],
    pk: ['phase_id','user_id'],
  },
  workspaces: {
    cols: ['id','name','slug','logo_url','tagline','owner_id','created_at'],
    json: [],
    bool: [],
    int: ['owner_id'],
    pk: ['id'],
  },
  users: {
    cols: ['name','avatar_url','initials','role','department_id','is_active','last_sign_in_at','employment_level','job_title'],
    json: [],
    bool: ['is_active'],
    int: [],
    pk: ['id'],
  },
};

const nowIso = () => new Date().toISOString();

function serializeValue(cfg, col, val) {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (cfg.bool.includes(col)) return val === true || val === 1 || val === 'true' ? 1 : 0;
  if (cfg.json.includes(col)) return typeof val === 'string' ? val : JSON.stringify(val);
  if (cfg.int.includes(col)) {
    const n = Number(val);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function normalizeRow(cfg, row) {
  if (!row) return row;
  const out = { ...row };
  for (const col of cfg.json) {
    if (typeof out[col] === 'string') {
      try { out[col] = JSON.parse(out[col]); } catch {}
    }
  }
  for (const col of cfg.bool) {
    if (out[col] != null) out[col] = Boolean(out[col]);
  }
  return out;
}

function parseFilterParam(cfg, key, expr) {
  if (!cfg.cols.includes(key) && key !== 'id' && key !== 'auth_id') return null;
  if (expr === 'is.null') return { sql: `"${key}" IS NULL`, params: [] };
  if (expr === 'not.is.null') return { sql: `"${key}" IS NOT NULL`, params: [] };
  if (expr.startsWith('eq.')) {
    const raw = expr.slice(3);
    const val = cfg.bool.includes(key) ? (raw === 'true' || raw === '1' ? 1 : 0) : (cfg.int.includes(key) || key === 'id' && cfg.pk.includes('id') && !cfg.uuidId ? (Number.isFinite(Number(raw)) ? Number(raw) : raw) : raw);
    return { sql: `"${key}" = ?`, params: [val] };
  }
  if (expr.startsWith('neq.')) {
    const raw = expr.slice(4);
    const val = cfg.bool.includes(key) ? (raw === 'true' || raw === '1' ? 1 : 0) : raw;
    return { sql: `"${key}" <> ?`, params: [val] };
  }
  if (expr.startsWith('in.(') && expr.endsWith(')')) {
    const items = expr.slice(4, -1).split(',').filter(Boolean).map(v => v.replace(/^"|"$/g, ''));
    if (!items.length) return { sql: '0 = 1', params: [] };
    const vals = cfg.int.includes(key) ? items.map(Number) : items;
    return { sql: `"${key}" IN (SELECT value FROM json_each(?))`, params: [JSON.stringify(vals)] };
  }
  return null;
}

function buildWhere(cfg, searchParams) {
  const clauses = [];
  const params = [];
  for (const [key, expr] of searchParams.entries()) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(key)) continue;
    const parsed = parseFilterParam(cfg, key, expr);
    if (!parsed) return null;
    clauses.push(parsed.sql);
    params.push(...parsed.params);
  }
  return { clauses, params };
}

async function enrichRows(db, table, rows) {
  if (!rows.length) return rows;
  if (table === 'projects' || table === 'campaigns' || table === 'tasks' || table === 'comments' || table === 'project_comments' || table === 'project_subtasks' || table === 'campaign_subtasks') {
    const ids = rows.map(r => r.id).filter(Boolean);
    if (!ids.length) return rows;
    const ph = "SELECT value FROM json_each(?)";
    const person = col => `(SELECT json_object('id',u.id,'name',u.name,'avatar_url',u.avatar_url) FROM users u WHERE u.id=t.${col})`;
    const dept = `(SELECT json_object('id',d.id,'name',d.name) FROM departments d WHERE d.id=t.department_id)`;
    let sql = null;
    if (table === 'projects') sql = `SELECT t.*, ${person('created_by')} AS creator, ${dept} AS department FROM projects t WHERE t.id IN (${ph})`;
    else if (table === 'campaigns') sql = `SELECT t.*, ${person('created_by')} AS creator, ${person('lead_id')} AS lead, ${dept} AS department FROM campaigns t WHERE t.id IN (${ph})`;
    else if (table === 'tasks') sql = `SELECT t.*, ${person('assignee_id')} AS assignee, ${dept} AS department, (SELECT json_object('name',c.name) FROM columns c WHERE c.id=t.column_id) AS "column" FROM tasks t WHERE t.id IN (${ph})`;
    else if (table === 'comments') sql = `SELECT t.*, ${person('author_id')} AS author FROM comments t WHERE t.id IN (${ph})`;
    else if (table === 'project_comments') sql = `SELECT t.*, ${person('author_id')} AS author FROM project_comments t WHERE t.id IN (${ph})`;
    else if (table === 'project_subtasks') sql = `SELECT t.*, ${person('assignee_id')} AS assignee FROM project_subtasks t WHERE t.id IN (${ph})`;
    else if (table === 'campaign_subtasks') sql = `SELECT t.*, ${person('assignee_id')} AS assignee FROM campaign_subtasks t WHERE t.id IN (${ph})`;
    if (sql) {
      const { results } = await db.prepare(sql).bind(JSON.stringify(ids)).all();
      const cfg = TABLES[table];
      return results.map(r => {
        const norm = normalizeRow(cfg, r);
        for (const k of ['creator','lead','department','assignee','column','author']) {
          if (typeof norm[k] === 'string') { try { norm[k] = JSON.parse(norm[k]); } catch {} }
        }
        return norm;
      });
    }
  }
  return rows;
}

export async function handleProductionWrites(request, env, actor, url) {
  if (!url.pathname.startsWith(dataPrefix)) return null;
  if (!['POST', 'PATCH', 'DELETE', 'PUT'].includes(request.method)) return null;
  const table = url.pathname.slice(dataPrefix.length);
  if (table.startsWith('rpc/')) return null;
  const cfg = TABLES[table];
  if (!cfg) return null;

  if (request.headers.get('Origin') !== url.origin) return { error: 'Yêu cầu không hợp lệ.', status: 403 };
  if (!Number.isSafeInteger(actor?.id) || actor.id <= 0 || actor.is_active !== true) {
    return { error: 'Cần đăng nhập.', status: 401 };
  }

  const db = env.PRODUCTION_DB;

  // Table-level role guards
  if (['departments', 'workspaces'].includes(table) && !isAdmin(actor)) {
    return { error: 'Chỉ Admin được chỉnh sửa danh mục này.', status: 403 };
  }
  if (['assets', 'asset_categories'].includes(table) && !(await isAssetApprover(db, actor))) {
    return { error: 'Chỉ Admin hoặc Leader Design được chỉnh sửa tài sản.', status: 403 };
  }
  if (table === 'columns' && !isGlobalManager(actor) && !isDepartmentLeader(actor)) {
    return { error: 'Bạn không có quyền chỉnh sửa cột công việc.', status: 403 };
  }
  if (table === 'users' && !isAdmin(actor)) {
    return { error: 'Chỉ Admin được cập nhật hồ sơ thành viên.', status: 403 };
  }

  // INSERT / UPSERT
  if (request.method === 'POST' || request.method === 'PUT') {
    const raw = await request.json().catch(() => null);
    if (!raw || (typeof raw !== 'object')) return { error: 'Dữ liệu không hợp lệ.', status: 400 };
    const items = Array.isArray(raw) ? raw : [raw];
    if (!items.length) return { data: [] };

    const prefer = request.headers.get('Prefer') || '';
    const isUpsert = prefer.includes('resolution=merge-duplicates') || prefer.includes('resolution=ignore-duplicates') || request.method === 'PUT';
    const isIgnore = prefer.includes('resolution=ignore-duplicates');
    const conflictParam = url.searchParams.get('on_conflict');
    const conflictCols = conflictParam
      ? conflictParam.split(',').map(c => c.trim()).filter(c => cfg.cols.includes(c))
      : cfg.pk;

    const inserted = [];
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const row = {};
      for (const col of cfg.cols) {
        if (Object.hasOwn(item, col) && item[col] !== undefined) {
          row[col] = serializeValue(cfg, col, item[col]);
        }
      }
      // Map alias `notes` -> `maintenance_notes` on assets if sent
      if (table === 'assets' && item.notes !== undefined && row.maintenance_notes === undefined) {
        row.maintenance_notes = item.notes === null ? null : String(item.notes);
      }
      if (cfg.uuidId && !row.id) row.id = crypto.randomUUID();
      if (cfg.defaultWorkspace && !row.workspace_id) row.workspace_id = defaultWorkspace;
      if (cfg.setCreator && (!row[cfg.setCreator] || table === 'comments' || table === 'project_comments' || table === 'activity_log')) {
        row[cfg.setCreator] = actor.id;
      }
      if (table === 'user_preferences') row.user_id = actor.id;
      if (cfg.touchUpdatedAt && !row.updated_at) row.updated_at = nowIso();

      const cols = Object.keys(row);
      if (!cols.length) continue;
      const vals = cols.map(c => row[c]);
      const colList = cols.map(c => `"${c}"`).join(', ');
      const placeholders = cols.map(() => '?').join(', ');

      let conflictSql = '';
      if (isUpsert && conflictCols.length) {
        const conflictTarget = conflictCols.map(c => `"${c}"`).join(', ');
        if (isIgnore) {
          conflictSql = ` ON CONFLICT (${conflictTarget}) DO NOTHING`;
        } else {
          const updateCols = cols.filter(c => !conflictCols.includes(c));
          conflictSql = updateCols.length
            ? ` ON CONFLICT (${conflictTarget}) DO UPDATE SET ${updateCols.map(c => `"${c}" = excluded."${c}"`).join(', ')}`
            : ` ON CONFLICT (${conflictTarget}) DO NOTHING`;
        }
      }

      const sql = `INSERT INTO "${table}" (${colList}) VALUES (${placeholders})${conflictSql} RETURNING *`;
      const res = await db.prepare(sql).bind(...vals).all();
      for (const r of res.results) inserted.push(normalizeRow(cfg, r));
    }

    if (table === 'projects' || table === 'campaigns') {
      const entityType = table === 'projects' ? 'project' : 'campaign';
      for (const rec of inserted) {
        if (rec?.id) {
          await db.prepare("INSERT OR IGNORE INTO workflow_tracks (id, entity_type, entity_id) VALUES (?1, ?2, ?3)")
            .bind(crypto.randomUUID(), entityType, rec.id).run();
        }
      }
    }
    const enriched = await enrichRows(db, table, inserted);
    return { data: enriched, status: 201 };
  }

  // PATCH (UPDATE)
  if (request.method === 'PATCH') {
    const raw = await request.json().catch(() => null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'Dữ liệu cập nhật không hợp lệ.', status: 400 };
    const where = buildWhere(cfg, url.searchParams);
    if (!where || !where.clauses.length) return { error: 'Thiếu điều kiện cập nhật.', status: 400 };

    // Row-level ownership constraints
    if (table === 'notifications' || table === 'user_preferences') {
      where.clauses.push('"user_id" = ?');
      where.params.push(actor.id);
    } else if (table === 'comments' || table === 'project_comments') {
      where.clauses.push('"author_id" = ?');
      where.params.push(actor.id);
    }

    if (['tasks', 'project_subtasks', 'campaign_subtasks'].includes(table) && (isRestrictedClosingStatus(raw.status) || isRestrictedClosingStatus(raw.workflow_status))) {
      const kind = table === 'tasks' ? 'task' : table === 'project_subtasks' ? 'project_subtask' : 'campaign_subtask';
      const targets = await db.prepare(`SELECT * FROM "${table}" WHERE ${where.clauses.join(' AND ')}`).bind(...where.params).all();
      for (const row of targets.results) {
        if (!(await canCloseOrCancelTaskRow(db, actor, kind, row))) {
          return { error: 'Chỉ Admin, Manager, Leader đội sở hữu, Người tạo, PIC chính hoặc PIC Phase mới được Hoàn thành / Hủy công việc này.', status: 403 };
        }
      }
    }
    const sets = [];
    const setParams = [];
    for (const col of cfg.cols) {
      if (col === 'id' || col === 'created_at') continue;
      if (Object.hasOwn(raw, col) && raw[col] !== undefined) {
        sets.push(`"${col}" = ?`);
        setParams.push(serializeValue(cfg, col, raw[col]));
      }
    }
    if (table === 'assets' && raw.notes !== undefined && raw.maintenance_notes === undefined) {
      sets.push('"maintenance_notes" = ?');
      setParams.push(raw.notes === null ? null : String(raw.notes));
    }
    if (cfg.touchUpdatedAt && !Object.hasOwn(raw, 'updated_at')) {
      sets.push('"updated_at" = ?');
      setParams.push(nowIso());
    }
    if (!sets.length) return { data: [] };

    const sql = `UPDATE "${table}" SET ${sets.join(', ')} WHERE ${where.clauses.join(' AND ')} RETURNING *`;
    const { results } = await db.prepare(sql).bind(...setParams, ...where.params).all();
    const normalized = results.map(r => normalizeRow(cfg, r));
    const enriched = await enrichRows(db, table, normalized);
    return { data: enriched };
  }

  // DELETE
  if (request.method === 'DELETE') {
    const where = buildWhere(cfg, url.searchParams);
    if (!where || !where.clauses.length) return { error: 'Thiếu điều kiện xóa.', status: 400 };

    if (table === 'notifications' || table === 'user_preferences') {
      where.clauses.push('"user_id" = ?');
      where.params.push(actor.id);
    } else if (table === 'comments' || table === 'project_comments') {
      where.clauses.push('"author_id" = ?');
      where.params.push(actor.id);
    }

    const sql = `DELETE FROM "${table}" WHERE ${where.clauses.join(' AND ')} RETURNING *`;
    const { results } = await db.prepare(sql).bind(...where.params).all();
    return { data: results.map(r => normalizeRow(cfg, r)) };
  }

  return null;
}
