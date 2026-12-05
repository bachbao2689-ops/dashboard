import {ActionButton} from '../components/common/ActionButton';
import { useState, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {useSearchParams} from 'react-router-dom';
import {memberPermissionId} from '../services/memberAccounts';
import { useMembers } from '../hooks/useMembers';
import type { Member } from '../hooks/useMembers';
import { useAuthStore } from '../store/authStore';
import { useResizableColumns } from '../hooks/useResizableColumns';
import { InviteMemberModal } from '../components/features/members/InviteMemberModal';
import { useTranslation } from '../i18n/translations';
import {isGlobalManager,isAdmin} from '../lib/roleScope';
import { Plus, User, ChevronDown, ChevronRight, Trash2, RotateCcw, Shield } from '../components/common/icons';
import { StatusFilterDropdown } from '../components/common/filters';
import { displayDate } from '../lib/workflowHub';

export function MemberManagement() {
  const { t } = useTranslation();
  const initialMemberColWidths = useMemo(() => [240, 200, 160, 160, 110, 130, 120, 120], []);
  const { tableRef: memberTableRef, widths: memberColWidths, startResize: startMemberColResize } = useResizableColumns({
    tableKey: 'members_table',
    initialWidths: initialMemberColWidths,
    minWidth: 80,
  });
  const { members, departments, loading, addMember, updateMemberAccess, setMemberRemoved } = useMembers();
  const profile = useAuthStore(state => state.profile);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [activeDropdown, setActiveDropdown] = useState<'role' | 'status' | null>(null);
  const [collapsedDepartments, setCollapsedDepartments] = useState<string[]>([]);
  const [memberToRemove, setMemberToRemove] = useState<Member | null>(null);
  const [savingMember, setSavingMember] = useState(false);
  const canManageAll = isGlobalManager(profile);
  const canDeleteMember = isAdmin(profile);
  const [searchParams,setSearchParams]=useSearchParams();
  const originalProfile=useAuthStore(state=>state.originalProfile);
  const canAdministerAccounts=isAdmin(profile) && (!originalProfile || originalProfile.id===profile?.id);
  const canEditAccess=canAdministerAccounts;
  const permissionId=memberPermissionId(searchParams.get('permissions'));
  const permissionMember=canEditAccess ? members.find(member=>member.id===permissionId && member.id!==profile?.id && (member.role!=='admin' || isAdmin(profile))) : undefined;
  const closePermissions=useCallback(()=>setSearchParams(current=>{const next=new URLSearchParams(current);next.delete('permissions');return next;},{replace:true}),[setSearchParams]);
  const closeInvite=useCallback(()=>setIsInviteModalOpen(false),[]);
  const openPermissions=(id:number)=>setSearchParams(current=>{const next=new URLSearchParams(current);next.set('permissions',String(id));return next;});


  const filteredMembers = useMemo(() => {
    return members.filter(member => {
      const matchesSearch = member.name?.toLowerCase().includes(searchTerm.toLowerCase()) || 
                            member.email?.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesRole = roleFilter ? member.role === roleFilter : true;
      const matchesStatus = statusFilter === 'all' || member.status === statusFilter;
      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [members, searchTerm, roleFilter, statusFilter]);

  const memberGroups = useMemo(() => {
    const isThaiDang = (m: any) => {
      if (!m) return false;
      if (Number(m.id) === 8) return true;
      const email = (m.email || '').toLowerCase();
      if (email.includes('louisdang') || email.includes('thai.dang') || email.includes('thaidang')) return true;
      const norm = (m.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return norm.includes('thai dang') || (norm.includes('thai') && norm.includes('dang'));
    };

    const isLeader = (m: any) => {
      const r = (m.role || '').toLowerCase();
      const lvl = (m.employment_level || '').toLowerCase();
      const job = (m.job_title || '').toLowerCase();
      return isThaiDang(m) ||
        ['team_lead', 'leader', 'manager', 'admin'].includes(r) ||
        ['team_lead', 'leader', 'manager'].includes(lvl) ||
        job.includes('lead');
    };

    const sortMembers = (a: any, b: any) => {
      const aThai = isThaiDang(a);
      const bThai = isThaiDang(b);
      if (aThai && !bThai) return -1;
      if (!aThai && bThai) return 1;

      const aLeader = isLeader(a);
      const bLeader = isLeader(b);
      if (aLeader && !bLeader) return -1;
      if (!aLeader && bLeader) return 1;

      const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return dateA - dateB;
    };
    return Object.entries(filteredMembers.reduce<Record<string, typeof filteredMembers>>((groups, member) => {
      const key = member.department?.name || t('members.unassigned');
      (groups[key] ||= []).push(member);
      return groups;
    }, {})).sort(([a], [b]) => a.localeCompare(b)).map(([dept, mbrs]) => [dept, mbrs.sort(sortMembers)] as [string, typeof filteredMembers]);
  }, [canManageAll, filteredMembers, profile?.department_name, t]);

  const getRoleColor = (role: string) => {
    switch (role) {
      case 'admin': return 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300';
      case 'manager': return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300';
      case 'team_lead':
      case 'leader': return 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-400 border border-orange-200 dark:border-orange-500/30 shadow-sm font-bold';
      case 'viewer': return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300';
      default: return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active': return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300';
      case 'pending': return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300';
      case 'removed': return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300';
    }
  };

  return (
    <div className="w-full pb-12 space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] md:items-center justify-between gap-3 min-h-[36px] pb-3 border-b border-gray-200/70 dark:border-slate-800/80 shrink-0 relative z-50">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white leading-none">{t('members.title')}</h1>
        </div>
        
        <div className="mobile-actions-row grid grid-flow-col auto-cols-max items-center gap-2 sm:gap-2.5 w-full sm:w-auto">

          <StatusFilterDropdown
            value={roleFilter}
            onChange={setRoleFilter}
            allKey=""
            label={t('members.allRoles')}
            icon={<Shield size={13} className={roleFilter ? 'text-primary dark:text-blue-400' : 'text-gray-400'} />}
            options={[
              { key: '', label: t('members.allRoles'), dot: 'bg-gray-400' },
              { key: 'admin', label: 'Admin', dot: 'bg-purple-500' },
              { key: 'manager', label: 'Manager', dot: 'bg-blue-500' },
              { key: 'leader', label: 'Leader', dot: 'bg-orange-500' },
              { key: 'member', label: t('members.roleMember'), dot: 'bg-emerald-500' }
            ]}
            isOpen={activeDropdown === 'role'}
            onToggle={() => setActiveDropdown(activeDropdown === 'role' ? null : 'role')}
            onClose={() => setActiveDropdown(null)}
          />

          <StatusFilterDropdown
            value={statusFilter}
            onChange={setStatusFilter}
            allKey="all"
            label={t('members.allStatus')}
            options={[
              { key: 'all', label: t('members.allStatus'), dot: 'bg-gray-400' },
              { key: 'active', label: t('members.active'), dot: 'bg-emerald-500' },
              { key: 'removed', label: t('members.removed'), dot: 'bg-rose-500' }
            ]}
            isOpen={activeDropdown === 'status'}
            onToggle={() => setActiveDropdown(activeDropdown === 'status' ? null : 'status')}
            onClose={() => setActiveDropdown(null)}
          />

          {(Boolean(searchTerm) || Boolean(roleFilter) || statusFilter !== 'active') && (
            <ActionButton icon={<RotateCcw size={13} />}
              type="button"
              onClick={() => {
                setSearchTerm('');
                setRoleFilter('');
                setStatusFilter('active');
              }}
              className="h-9 px-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-500 hover:text-gray-900 dark:hover:text-white text-xs font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
              title={t('projects.clearFilters')}
            >

              <span className="hidden sm:inline">{t('projects.clearFilters')}</span>
            </ActionButton>
          )}

          {canAdministerAccounts && (
            <ActionButton icon={<Plus size={15} />}
              type="button"
              onClick={() => setIsInviteModalOpen(true)}
              className="btn-add-new h-9 inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-3.5 rounded-[8px] font-medium text-xs shadow-2xs cursor-pointer"
            >

              <span className="hidden sm:inline">{t('members.invite')}</span>
            </ActionButton>
          )}
        </div>
      </div>

      {searchParams.has('permissions') && !loading && !permissionMember && <p role="alert" className="mb-4 rounded-[8px] border border-gray-200 p-3 text-sm text-gray-700 dark:border-slate-700 dark:text-gray-300">Không tìm thấy tài khoản hoặc bạn không có quyền phân quyền tài khoản này. <button type="button" onClick={closePermissions} className="font-semibold text-primary dark:text-blue-300">Đóng</button></p>}
      <section className="metal-fullbleed-list card-hub overflow-hidden">
        {/* Mobile & Tablet List (< xl) - Zero Flexbox */}
        <div className="xl:hidden divide-y divide-black/5 dark:divide-white/5">
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-gray-500">{t('common.loading')}</div>
          ) : filteredMembers.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-gray-500">{t('members.noMembers')}</div>
          ) : (
            memberGroups.map(([departmentName, departmentMembers]) => {
              const isCollapsed = collapsedDepartments.includes(departmentName);
              return (
                <div key={`mobile-dept-${departmentName}`} className="divide-y divide-black/5 dark:divide-white/5">
                  <div className="bg-gray-50/90 dark:bg-slate-800/70 px-3.5 py-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedDepartments(current =>
                          current.includes(departmentName)
                            ? current.filter(name => name !== departmentName)
                            : [...current, departmentName]
                        )
                      }
                      className="grid grid-flow-col auto-cols-max items-center gap-2 font-semibold text-sm text-gray-800 dark:text-gray-100 cursor-pointer text-left"
                    >
                      <span>{isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}</span>
                      <span>{departmentName}</span>
                      <span className="text-xs font-normal text-gray-500">({departmentMembers.length})</span>
                    </button>
                  </div>
                  {!isCollapsed &&
                    departmentMembers.map(member => (
                      <div key={`mobile-member-${member.id}`} className="p-3.5 grid gap-2.5 bg-white/40 dark:bg-transparent">
                        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-gray-200 dark:bg-gray-700 grid place-items-center overflow-hidden shrink-0">
                            {member.avatar_url ? (
                              <img src={member.avatar_url} alt={member.name} className="w-full h-full object-cover" />
                            ) : (
                              <User size={20} className="text-gray-500" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-gray-900 dark:text-white truncate">
                              {member.name || t('common.unassigned')}
                            </p>
                            <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                              {member.email || '—'}
                            </p>
                          </div>
                          <span className={`px-2 py-0.5 rounded-[6px] text-[10.5px] font-semibold shrink-0 ${getStatusColor(member.status || 'pending')}`}>
                            {member.status === 'active' ? t('members.active').toUpperCase() : t('members.removed').toUpperCase()}
                          </span>
                        </div>

                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center justify-between gap-2 pt-1 border-t border-black/5 dark:border-white/5 text-xs">
                          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0 overflow-hidden text-gray-600 dark:text-gray-300">
                            <span className="truncate font-medium text-gray-800 dark:text-gray-200">
                              {member.job_title || member.employment_level || '—'}
                            </span>
                            {member.employment_level && member.job_title && (
                              <span className="text-[11px] text-gray-400 shrink-0">· {member.employment_level}</span>
                            )}
                          </div>

                          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 shrink-0">
                            {canEditAccess && member.id !== profile?.id && (member.role !== 'admin' || isAdmin(profile)) ? (
                              <button
                                type="button"
                                onClick={() => openPermissions(member.id)}
                                aria-label={`Phân quyền ${member.name}`}
                                title="Phân quyền tài khoản"
                                className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-1 rounded-[6px] text-[11px] font-medium cursor-pointer ${getRoleColor(member.role)}`}
                              >
                                <Shield size={12} />
                                <span>{member.role?.replace('_', ' ').toUpperCase()}</span>
                              </button>
                            ) : (
                              <span className={`px-2.5 py-1 rounded-[6px] text-[11px] font-medium inline-block ${getRoleColor(member.role)}`}>
                                {member.role?.replace('_', ' ').toUpperCase()}
                              </span>
                            )}

                            {canDeleteMember && member.id !== profile?.id && (
                              member.status === 'active' ? (
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); setMemberToRemove(member); }}
                                  title={t('common.delete')}
                                  className="inline-grid grid-flow-col auto-cols-max items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-semibold text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-950/70 dark:text-red-300 dark:hover:bg-red-900/70 border border-red-200/80 dark:border-red-800/60 shadow-2xs cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                  <span>{t('common.delete')}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={savingMember}
                                  onClick={async (e) => { e.stopPropagation(); setSavingMember(true); await setMemberRemoved(member, false); setSavingMember(false); }}
                                  title={t('members.restore')}
                                  className="inline-grid grid-flow-col auto-cols-max items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs cursor-pointer"
                                >
                                  <RotateCcw size={12} />
                                  <span>{t('members.restore')}</span>
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              );
            })
          )}
        </div>

        <div className="hidden xl:block overflow-x-auto">
          <table ref={memberTableRef} className="w-full table-fixed text-left border-collapse">
            <colgroup>
              {memberColWidths.map((w, idx) => (
                <col key={idx} style={{ width: `${w}px` }} />
              ))}
            </colgroup>
            <thead className="bg-black/5 dark:bg-white/5 border-b border-white/10">
              <tr>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-300 relative">
                  <span className="truncate block">{t('members.col.member')}</span>
                  <div onMouseDown={(e) => startMemberColResize(0, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                </th>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-300 relative">
                  <span className="truncate block">{t('members.col.contact')}</span>
                  <div onMouseDown={(e) => startMemberColResize(1, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                </th>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-300 relative">
                  <span className="truncate block">{t('members.col.team')}</span>
                  <div onMouseDown={(e) => startMemberColResize(2, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                </th>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-300 relative">
                  <span className="truncate block">{t('members.col.title')}</span>
                  <div onMouseDown={(e) => startMemberColResize(3, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                </th>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-300 relative">
                  <span className="truncate block">{t('members.col.level')}</span>
                  <div onMouseDown={(e) => startMemberColResize(4, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                </th>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-300 relative">
                  <span className="truncate block">{t('members.col.role')}</span>
                  <div onMouseDown={(e) => startMemberColResize(5, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                </th>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-300 relative">
                  <span className="truncate block">{t('members.col.status')}</span>
                  <div onMouseDown={(e) => startMemberColResize(6, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                </th>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600 dark:text-gray-300 relative">
                  <span className="truncate block">{t('members.col.joined')}</span>
                  <div onMouseDown={(e) => startMemberColResize(7, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                </th>
                
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 dark:divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-gray-500">{t('common.loading')}</td>
                </tr>
              ) : filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-gray-500">{t('members.noMembers')}</td>
                </tr>
              ) : (
                memberGroups.flatMap(([departmentName, departmentMembers]) => [
                  ...([<tr key={`department-${departmentName}`} className="bg-gray-50 dark:bg-slate-800/70"><td colSpan={8} className="px-6 py-3"><button type="button" onClick={() => setCollapsedDepartments(current => current.includes(departmentName) ? current.filter(name => name !== departmentName) : [...current, departmentName])} className="flex items-center gap-2 font-semibold text-gray-800 dark:text-gray-100"><span>{collapsedDepartments.includes(departmentName) ? <ChevronRight size={16} /> : <ChevronDown size={16} />}</span>{departmentName}<span className="text-xs font-normal text-gray-500">({departmentMembers.length})</span></button></td></tr>]),
                  ...(collapsedDepartments.includes(departmentName) ? [] : departmentMembers.map((member) => (
                  <tr key={member.id} className="group relative hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                    <td className="px-6 py-4 overflow-hidden">
                      <div className="flex items-center gap-3 overflow-hidden min-w-0">
                        <div className="w-10 h-10 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center overflow-hidden flex-shrink-0">
                          {member.avatar_url ? (
                            <img src={member.avatar_url} alt={member.name} className="w-full h-full object-cover" />
                          ) : (
                            <User size={20} className="text-gray-500" />
                          )}
                        </div>
                        <span className="font-medium text-gray-900 dark:text-white truncate">{member.name || t('common.unassigned')}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-gray-600 dark:text-gray-300 overflow-hidden"><span className="truncate block">{member.email}</span></td>
                    <td className="px-6 py-4 text-gray-600 dark:text-gray-300 overflow-hidden"><span className="truncate block">{member.department?.name || '—'}</span></td>
                    <td className="px-6 py-4 text-gray-900 dark:text-white overflow-hidden"><span className="truncate block">{member.job_title || '—'}</span></td>
                    <td className="px-6 py-4 text-gray-600 dark:text-gray-300 overflow-hidden"><span className="truncate block">{member.employment_level || '—'}</span></td>
                    <td className="px-6 py-4 overflow-hidden">
                      {canEditAccess && member.id!==profile?.id && (member.role!=='admin' || isAdmin(profile)) ? <button type="button" onClick={()=>openPermissions(member.id)} aria-label={`Phân quyền ${member.name}`} title="Phân quyền tài khoản" className={`inline-grid grid-flow-col items-center gap-1 max-w-full px-2 py-1 rounded-[6px] text-xs font-medium ${getRoleColor(member.role)}`}>
                        <Shield size={12} /><span className="truncate">{member.role?.replace('_',' ').toUpperCase()}</span>
                      </button> : <span className={`px-3 py-1 rounded-[6px] text-xs font-medium truncate inline-block ${getRoleColor(member.role)}`}>{member.role?.replace('_',' ').toUpperCase()}</span>}
                    </td>
                    <td className="px-6 py-4 overflow-hidden">
                      <div className="truncate">
                        <span className={`px-3 py-1 rounded-[6px] text-xs font-medium truncate inline-block ${getStatusColor(member.status || 'pending')}`}>
                          {member.status === 'active' ? t('members.active').toUpperCase() : t('members.removed').toUpperCase()}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-gray-600 dark:text-gray-300 overflow-hidden relative">
                      <span className="truncate block">{member.created_at ? displayDate(member.created_at) : '-'}</span>
                      {canDeleteMember && member.id !== profile?.id && (
                        <div className="absolute right-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 max-md:opacity-100 transition-opacity flex items-center z-10">
                          {member.status === 'active' ? (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setMemberToRemove(member); }}
                              title={t('common.delete')}
                              className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-950/70 dark:text-red-300 dark:hover:bg-red-900/70 border border-red-200/80 dark:border-red-800/60 shadow-2xs cursor-pointer"
                            >
                              <Trash2 size={13} />
                              <span>{t('common.delete')}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={savingMember}
                              onClick={async (e) => { e.stopPropagation(); setSavingMember(true); await setMemberRemoved(member, false); setSavingMember(false); }}
                              title={t('members.restore')}
                              className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs cursor-pointer"
                            >
                              <RotateCcw size={13} />
                              <span>{t('members.restore')}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                  </tr>
                  )))
                ])
              )}
            </tbody>
          </table>
        </div>
      </section>

      <InviteMemberModal
        isOpen={isInviteModalOpen}
        onClose={closeInvite}
        onInvite={async input=>{
          const id=await addMember(input);
          if (!id) return false;
          setIsInviteModalOpen(false);
          openPermissions(id);
          return true;
        }}
        departments={departments}
        canAddAdmin={canAdministerAccounts}
      />
      {permissionMember && <InviteMemberModal
        key={`permissions-${permissionMember.id}`}
        isOpen={true}
        member={permissionMember}
        onClose={closePermissions}
        onSaveAccess={access=>updateMemberAccess(permissionMember,access)}
        departments={departments}
        canAddAdmin={isAdmin(profile)}
      />}
      {memberToRemove && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[10050] grid place-items-center bg-slate-950/45 dark:bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-150" onClick={() => !savingMember && setMemberToRemove(null)}>
          <div data-modal-surface="true" role="dialog" aria-modal="true" aria-labelledby="remove-member-title" className="modal-liquid-glass w-full max-w-md rounded-2xl border border-white/95 dark:border-slate-700/80 p-6 shadow-xl" onClick={event => event.stopPropagation()}>
            <h2 id="remove-member-title" className="text-lg font-bold text-[#002e6d] dark:text-white">{t('members.removeTitle')}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{t('members.removeConfirm', { name: memberToRemove.name })}</p>
            <div className="mt-6 grid grid-flow-col auto-cols-max justify-end gap-2.5">
              <button type="button" disabled={savingMember} onClick={() => setMemberToRemove(null)} className="rounded-xl border border-slate-200/80 bg-white/90 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer">{t('common.cancel')}</button>
              <button type="button" disabled={savingMember} onClick={async () => { if (!memberToRemove) return; setSavingMember(true); const success = await setMemberRemoved(memberToRemove, true); setSavingMember(false); if (success) setMemberToRemove(null); }} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 transition-colors cursor-pointer">{savingMember ? t('members.removing') : t('members.removeBtn')}</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
