const levels = new Map([['admin','ADMIN'],['manager','Manager'],['leader','Leader'],['member','Nhân viên']]);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const reply = (body, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store' },
});

const admin = "EXISTS (SELECT 1 FROM users a WHERE a.id=? AND a.is_active=1 AND lower(a.role)='admin')";

export async function memberAdmin(request, db, actor, url) {
  const permissions = url.pathname === '/api/data/rpc/account_set_member_permissions';
  const lookup = request.method === 'GET' && url.pathname === '/api/data/users' && url.searchParams.has('email');
  if (!(permissions || lookup || url.pathname === '/api/data/users' && request.method === 'POST')) return null;
  if (actor.role?.toLowerCase() !== 'admin' || !actor.is_active) return reply({message:'Chỉ Admin được quản lý thành viên.'},403);
  if (lookup) {
    const pattern = url.searchParams.get('email');
    if (!pattern?.startsWith('ilike.')) return reply({message:'Bộ lọc không hợp lệ.'},400);
    const email = pattern.slice(6).replace(/\\([\\%_])/g,'$1').trim().toLowerCase();
    if (email.length > 254 || !emailPattern.test(email)) return reply({message:'Email không hợp lệ.'},400);
    const {results} = await db.prepare('SELECT id,is_active FROM users WHERE lower(trim(email))=? LIMIT 2').bind(email).all();
    return reply(results.map(row=>({...row,is_active:Boolean(row.is_active)})));
  }
  if (request.method !== 'POST' || request.headers.get('Origin') !== url.origin) return reply({message:'Yêu cầu không hợp lệ.'},403);
  const raw = await request.text();
  if (raw.length > 4096) return reply({message:'Yêu cầu quá lớn.'},413);
  let input;
  try { input = JSON.parse(raw); } catch { return reply({message:'Dữ liệu không hợp lệ.'},400); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return reply({message:'Dữ liệu không hợp lệ.'},400);

  if (permissions) {
    const id = input.p_member_id;
    const role = typeof input.p_role === 'string' ? input.p_role.trim().toLowerCase() : '';
    const department = input.p_department_id;
    const title = typeof input.p_job_title === 'string' ? input.p_job_title.trim() || null : null;
    if (!Number.isSafeInteger(id) || id <= 0 || !levels.has(role) || (title?.length ?? 0)>120 ||
        ((role === 'leader' || role === 'member') && !department) ||
        (department != null && typeof department !== 'string')) return reply({message:'Vai trò hoặc phòng ban không hợp lệ.'},400);
    if (id === actor.id) return reply({message:'Bạn không thể thay đổi quyền tài khoản của mình.'},403);
    const result = await db.prepare(`UPDATE users SET role=?1,employment_level=?2,department_id=?3,job_title=?4
      WHERE id=?5 AND (?3 IS NULL OR EXISTS (SELECT 1 FROM departments WHERE id=?3))
      AND EXISTS (SELECT 1 FROM users a WHERE a.id=?6 AND a.is_active=1 AND lower(a.role)='admin')
      RETURNING id`).bind(role,levels.get(role),department??null,title,id,actor.id).first();
    return result ? reply(result.id) : reply({message:'Không lưu được quyền. Kiểm tra thành viên và phòng ban.'},409);
  }

  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length>120 || email.length>254 || !emailPattern.test(email)) return reply({message:'Vui lòng nhập tên và email hợp lệ.'},400);
  const initials=name.split(/\s+/).map(word=>Array.from(word)[0]).join('').toUpperCase().slice(0,2);
  const subject=crypto.randomUUID();
  const [created] = await db.batch([
    db.prepare(`INSERT INTO users (name,email,initials,role,employment_level,auth_id,is_active)
      SELECT ?,?,?,'member','Nhân viên',?,1 WHERE ${admin}
      AND NOT EXISTS (SELECT 1 FROM users WHERE lower(trim(email))=?)
      RETURNING id`).bind(name,email,initials,subject,actor.id,email),
    db.prepare(`INSERT INTO dashboard_auth_accounts (user_id, source_subject, source_email_verified,captured_at)
      SELECT id,auth_id,0,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM users WHERE auth_id=?`).bind(subject),
    db.prepare('INSERT INTO dashboard_auth_local_profiles SELECT id FROM users WHERE auth_id=?').bind(subject),
  ]);
  if (created.results?.length !== 1) return reply({message:'Email đã tồn tại hoặc phiên Admin đã thay đổi.'},409);
  return reply(created.results[0],201);
}
