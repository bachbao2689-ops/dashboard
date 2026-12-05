import React, { useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { useTranslation } from '../i18n/translations';
import { useWorkspaceDirectory } from '../hooks/useWorkspaceData';
import { isAdmin, isGlobalManager, isDepartmentLeader } from '../lib/roleScope';
import { Avatar } from '../components/common/Avatar';
import { DepartmentFilterDropdown, SearchInput } from '../components/common/filters';
import { Building2, Mail, Network, ShieldCheck, Users, X } from '../components/common/icons';

interface OrgMember {
  id: string;
  name: string;
  email?: string | null;
  avatar_url?: string | null;
  role?: string | null;
  employment_level?: string | null;
  job_title?: string | null;
  department_id?: string | null;
  is_active?: boolean | null;
}

interface OrgDept {
  id: string;
  name: string;
}

export const OrgChartPage: React.FC = () => {
  const { lang } = useTranslation();
  const isEn = lang === 'en';
  const profile = useAuthStore((s) => s.profile);
  const directory = useWorkspaceDirectory();

  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [deptDropdownOpen, setDeptDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMember, setSelectedMember] = useState<OrgMember | null>(null);

  const departments = useMemo<OrgDept[]>(
    () => (directory.data?.departments || []) as OrgDept[],
    [directory.data?.departments]
  );

  const activeUsers = useMemo<OrgMember[]>(() => {
    const raw = (directory.data?.users || []) as OrgMember[];
    return raw.filter((u) => u.is_active !== false);
  }, [directory.data?.users]);

  const deptNameById = useMemo(() => {
    const map = new Map<string, string>();
    departments.forEach((d) => map.set(String(d.id), d.name));
    return map;
  }, [departments]);

  const matchesSearch = (u: OrgMember) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const deptName = u.department_id ? deptNameById.get(String(u.department_id)) || '' : '';
    return (
      (u.name || '').toLowerCase().includes(q) ||
      (u.job_title || '').toLowerCase().includes(q) ||
      (u.role || '').toLowerCase().includes(q) ||
      deptName.toLowerCase().includes(q)
    );
  };

  const executives = useMemo(
    () =>
      activeUsers.filter(
        (u) => (isAdmin(u as any) || isGlobalManager(u as any)) && matchesSearch(u)
      ),
    [activeUsers, searchQuery, deptNameById]
  );

  const departmentBranches = useMemo(() => {
    const visibleDepts =
      deptFilter === 'all'
        ? departments
        : departments.filter((d) => String(d.id) === String(deptFilter));

    return visibleDepts
      .map((dept) => {
        const members = activeUsers.filter(
          (u) =>
            String(u.department_id || '') === String(dept.id) &&
            !isAdmin(u as any) &&
            !isGlobalManager(u as any) &&
            matchesSearch(u)
        );
        const leaders = members.filter((u) => isDepartmentLeader(u as any));
        const staff = members.filter((u) => !isDepartmentLeader(u as any));
        return { dept, leaders, staff, total: members.length };
      })
      .filter((branch) => branch.total > 0 || (deptFilter === 'all' && !searchQuery.trim()));
  }, [departments, deptFilter, activeUsers, searchQuery, deptNameById]);

  const roleBadgeLabel = (u: OrgMember) => {
    if (isAdmin(u as any)) return 'Admin';
    if (isGlobalManager(u as any)) return 'Manager';
    if (isDepartmentLeader(u as any)) return isEn ? 'Team Leader' : 'Trưởng bộ phận';
    return u.job_title || u.employment_level || (isEn ? 'Staff' : 'Nhân sự');
  };

  if (profile && !isAdmin(profile)) {
    return <Navigate to="/members" replace />;
  }

  return (
    <div className="w-full grid grid-cols-1 gap-5 pb-12">
      {/* Header 0px flush-left */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_auto] items-center gap-3 min-h-[36px] pb-3 border-b border-slate-200/70 dark:border-slate-800/80 relative z-30">
        <div className="grid grid-flow-col auto-cols-max items-center gap-2.5">
          <Network size={22} className="text-[#002e6d] dark:text-sky-400 shrink-0" />
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-none">
            {isEn ? 'Org Chart' : 'Sơ đồ Tổ chức'}
          </h1>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#002e6d] dark:bg-sky-500/15 dark:text-sky-300 border border-blue-200/70 dark:border-sky-500/30 tabular-nums">
            {activeUsers.length} {isEn ? 'members' : 'nhân sự'}
          </span>
        </div>

        <div className="grid grid-flow-col auto-cols-max items-center gap-2 justify-self-start xl:justify-self-end">
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={isEn ? 'Search member, role...' : 'Tìm nhân sự, chức vụ...'}
            className="!h-9 [&>div]:!h-9 [&>div]:!rounded-[8px]"
          />
          <DepartmentFilterDropdown
            align="right"
            value={deptFilter}
            onChange={setDeptFilter}
            departments={departments}
            isOpen={deptDropdownOpen}
            onToggle={() => setDeptDropdownOpen((prev) => !prev)}
            onClose={() => setDeptDropdownOpen(false)}
          />
        </div>
      </div>

      {/* Main Content Grid (Tree + Optional Right Detail Panel) */}
      <div
        className={`grid gap-5 items-start ${
          selectedMember ? 'grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px]' : 'grid-cols-1'
        }`}
      >
        <div className="grid grid-cols-1 gap-0 min-w-0">
          {/* LEVEL 1: Root Company + Executive Leadership */}
          <div className="grid justify-items-center">
            <div className="card-hub rounded-[14px] p-4 w-full max-w-[680px] border border-blue-200/80 dark:border-sky-500/30 grid gap-3">
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 pb-2.5 border-b border-slate-200/70 dark:border-slate-700/60">
                <span className="w-8 h-8 rounded-[9px] bg-[#002e6d] dark:bg-sky-600 text-white grid place-items-center">
                  <Building2 size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                    PHÚC SINH GROUP
                  </p>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    K COFFEE · {isEn ? 'Executive Board' : 'Ban Lãnh Đạo'}
                  </h2>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {executives.length} {isEn ? 'Leads' : 'Quản lý'}
                </span>
              </div>

              {executives.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-2">
                  {isEn ? 'No matching executives' : 'Không có lãnh đạo phù hợp bộ lọc'}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {executives.map((exec) => (
                    <button
                      key={exec.id}
                      type="button"
                      onClick={() => setSelectedMember(exec)}
                      className={`text-left p-2.5 rounded-[10px] border transition-colors cursor-pointer grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 ${
                        selectedMember?.id === exec.id
                          ? 'bg-blue-50/90 border-blue-400 dark:bg-sky-950/50 dark:border-sky-400'
                          : 'bg-white/75 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/70 hover:border-blue-300 dark:hover:border-sky-500/40'
                      }`}
                    >
                      <Avatar
                        name={exec.name}
                        src={exec.avatar_url || undefined}
                        className="w-9 h-9 rounded-full text-xs font-bold shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {exec.name}
                        </p>
                        <p className="text-[10.5px] font-semibold text-[#002e6d] dark:text-sky-400 truncate">
                          {roleBadgeLabel(exec)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Vertical Trunk Connector */}
            {departmentBranches.length > 0 && (
              <div className="w-px h-7 bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
            )}
          </div>

          {/* Horizontal Connector Bar */}
          {departmentBranches.length > 1 && (
            <div className="hidden md:block h-px bg-slate-300 dark:bg-slate-700 mx-12" aria-hidden="true" />
          )}

          {/* LEVEL 2: Department Branches */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
            {departmentBranches.map(({ dept, leaders, staff, total }) => (
              <div key={dept.id} className="grid justify-items-stretch">
                {/* Vertical Branch Stem */}
                <div className="hidden md:block w-px h-5 bg-slate-300 dark:bg-slate-700 justify-self-center" aria-hidden="true" />

                <div className="card-hub rounded-[14px] p-4 grid gap-3 border border-slate-200/80 dark:border-slate-700/80">
                  {/* Department Header */}
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <div className="grid grid-flow-col auto-cols-max items-center gap-2 min-w-0">
                      <Users size={15} className="text-violet-500 shrink-0" />
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100 truncate">
                        {dept.name}
                      </h3>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
                      {total}
                    </span>
                  </div>

                  {/* Department Leaders */}
                  {leaders.length > 0 && (
                    <div className="grid gap-2">
                      {leaders.map((leader) => (
                        <button
                          key={leader.id}
                          type="button"
                          onClick={() => setSelectedMember(leader)}
                          className={`text-left p-2.5 rounded-[10px] border transition-colors cursor-pointer grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 ${
                            selectedMember?.id === leader.id
                              ? 'bg-violet-50/90 border-violet-400 dark:bg-violet-950/40 dark:border-violet-400'
                              : 'bg-violet-50/50 dark:bg-violet-950/20 border-violet-200/80 dark:border-violet-800/50 hover:border-violet-400'
                          }`}
                        >
                          <Avatar
                            name={leader.name}
                            src={leader.avatar_url || undefined}
                            className="w-8 h-8 rounded-full text-xs font-bold shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {leader.name}
                            </p>
                            <p className="text-[10.5px] font-semibold text-violet-700 dark:text-violet-300 truncate">
                              {roleBadgeLabel(leader)}
                            </p>
                          </div>
                          <ShieldCheck size={14} className="text-violet-500 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Connector between Leader and Staff */}
                  {leaders.length > 0 && staff.length > 0 && (
                    <div className="w-px h-3 bg-slate-200 dark:bg-slate-700 justify-self-center" aria-hidden="true" />
                  )}

                  {/* Department Staff */}
                  {staff.length > 0 ? (
                    <div className="grid gap-1.5">
                      {staff.map((member) => (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => setSelectedMember(member)}
                          className={`text-left p-2 rounded-[9px] border transition-colors cursor-pointer grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 ${
                            selectedMember?.id === member.id
                              ? 'bg-blue-50/90 border-blue-400 dark:bg-sky-950/40 dark:border-sky-400'
                              : 'bg-white/70 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-700/60 hover:border-blue-300 dark:hover:border-sky-500/40'
                          }`}
                        >
                          <Avatar
                            name={member.name}
                            src={member.avatar_url || undefined}
                            className="w-7 h-7 rounded-full text-[10px] font-bold shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {member.name}
                            </p>
                            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                              {member.job_title || member.employment_level || (isEn ? 'Staff' : 'Nhân sự')}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : leaders.length === 0 ? (
                    <p className="text-[11px] text-slate-400 py-2 text-center">
                      {isEn ? 'No active members' : 'Chưa có nhân sự'}
                    </p>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Quick-View Member Detail Panel */}
        {selectedMember && (
          <aside className="card-hub rounded-[14px] p-4 grid gap-3 border border-slate-200/80 dark:border-slate-700/80 xl:sticky xl:top-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400">
                {isEn ? 'Member Details' : 'Thông tin nhân sự'}
              </span>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                aria-label={isEn ? 'Close' : 'Đóng'}
                className="p-1 rounded-[6px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="grid justify-items-center text-center gap-2 py-2">
              <Avatar
                name={selectedMember.name}
                src={selectedMember.avatar_url || undefined}
                className="w-16 h-16 rounded-full text-lg font-bold ring-2 ring-white dark:ring-slate-800 shadow-sm"
              />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {selectedMember.name}
                </h3>
                <p className="text-xs font-semibold text-[#002e6d] dark:text-sky-400">
                  {roleBadgeLabel(selectedMember)}
                </p>
              </div>
            </div>

            <div className="grid gap-2 text-xs bg-slate-50/80 dark:bg-slate-900/40 rounded-[10px] p-3 border border-slate-200/70 dark:border-slate-700/50">
              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                <Building2 size={13} className="text-slate-400" />
                <span className="text-slate-700 dark:text-slate-200 truncate">
                  {selectedMember.department_id
                    ? deptNameById.get(String(selectedMember.department_id)) || '—'
                    : isEn
                    ? 'Executive / All'
                    : 'Ban Lãnh Đạo'}
                </span>
              </div>
              {selectedMember.email && (
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                  <Mail size={13} className="text-slate-400" />
                  <span className="text-slate-600 dark:text-slate-300 truncate">
                    {selectedMember.email}
                  </span>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
