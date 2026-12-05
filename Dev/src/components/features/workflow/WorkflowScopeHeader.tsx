import { useEffect, useRef, useState } from 'react';
import type {WorkflowModel} from '../../../hooks/useWorkflowManagement';
import {FolderKanban, Megaphone, ChevronDown, ChevronUp, Search, Clock, ArrowLeft, X, Info, BarChart2} from '../../common/icons';
import {Avatar} from '../../common/Avatar';
import {FilterPopover} from '../../common/filters/FilterPopover';
import {getEntityScheduleMeta} from '../../../lib/workflowHub';
import {getStatusLabel, getStatusBadgeVisual} from '../../../utils/statusTheme';
import { InlineDatePopover, InlinePeoplePopover, InlineStatusPopover } from '../../common/QuickEditPopovers';
import { supabase } from '../../../services/supabase';
import { saveParentPicAndSubRoles } from '../../../services/parentRoles';
import toast from 'react-hot-toast';

export function WorkflowScopeHeader({
  model,
  showKpis = true,
  onToggleKpis,
}: {
  model: WorkflowModel;
  showKpis?: boolean;
  onToggleKpis?: () => void;
}) {
  const {isEn, entityFilter, isTitleDropdownOpen, setIsTitleDropdownOpen, searchEntityQuery, setSearchEntityQuery, currentEntity, selectedEntityId, isCampaign, filteredEntities, handleFilterChange, handleSelectEntity, handleBackToHub, entities, entityTimeline, subTeamMembers, leadInfo} = model;
  const dropdownAnchorRef = useRef<HTMLDivElement>(null);
  const dropdownPanelRef = useRef<HTMLDivElement>(null);
  const [headerQuickEdit, setHeaderQuickEdit] = useState<null | 'dates' | 'lead' | 'status'>(null);
  const timelineBtnRef = useRef<HTMLButtonElement>(null);
  const leadBtnRef = useRef<HTMLButtonElement>(null);
  const statusBtnRef = useRef<HTMLButtonElement>(null);
  const canManageHeader = Boolean(model.canManagePhases || model.isEntityPic);

  useEffect(() => {
    if (!isTitleDropdownOpen) return;
    const handleDocumentClick = (e: MouseEvent) => {
      if (
        dropdownAnchorRef.current &&
        !dropdownAnchorRef.current.contains(e.target as Node) &&
        !dropdownPanelRef.current?.contains(e.target as Node)
      ) {
        setIsTitleDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocumentClick);
  return () => document.removeEventListener('mousedown', handleDocumentClick);
  }, [isTitleDropdownOpen, setIsTitleDropdownOpen]);

  if (!currentEntity) return null;

  const scheduleMeta = getEntityScheduleMeta(currentEntity as any, isEn);
  const daysLeftToneClass =
    scheduleMeta.daysLeftTone === 'emerald'
      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/35'
      : scheduleMeta.daysLeftTone === 'rose'
      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/35'
      : scheduleMeta.daysLeftTone === 'amber'
      ? 'bg-amber-500/15 text-amber-700 dark:text-[#fbbf24] border-amber-500/35'
      : scheduleMeta.daysLeftTone === 'sky'
      ? 'bg-sky-500/12 text-sky-700 dark:text-sky-400 border-sky-500/35'
      : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30';
  const entityStatus = String((currentEntity as any).status || (isCampaign ? 'planning' : 'active'));
  const entityStatusLabel = getStatusLabel(entityStatus, isEn ? 'en' : 'vi');
  const statusToneClass = getStatusBadgeVisual(entityStatus).badgeClass;

  const primaryLeads = model.primaryLeads || [];
  const otherMembers = subTeamMembers;
  const applyEntityPatch = async (patch: Record<string, unknown>, successMsg: string) => {
    const table = isCampaign ? 'campaigns' : 'projects';
    const { data: updatedRow, error } = await supabase.from(table).update(patch).eq('id', currentEntity.entity_id).select('id').single();
    if (error || !updatedRow) {
      toast.error(isEn ? 'Failed to update' : 'Lỗi cập nhật');
      return;
    }
    await model.hub.refresh();
    window.dispatchEvent(new Event(isCampaign ? 'campaigns:changed' : 'projects:changed'));
    toast.success(successMsg);
  };
  return (
    <div className="grid content-between gap-2.5 w-full min-w-0">
      {/* Top Row: Button trên title scale nhỏ 20% (Projects / Campaigns) & Toggle KPI (Requirement 1 & 2) */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] xl:inline-grid xl:grid-flow-col xl:auto-cols-max items-center gap-2 min-w-0 w-full xl:w-auto">
        <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0 overflow-x-auto scrollbar-none">
            {/* Back to All Projects / Campaigns */}
            <button
              type="button"
              onClick={handleBackToHub}
              className="h-[30px] px-2.5 rounded-[8px] text-[11px] font-bold text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-gray-200/80 dark:border-slate-700/80 hover:bg-gray-50 dark:hover:bg-slate-700/60 shadow-2xs transition-all grid grid-flow-col auto-cols-max items-center gap-1.5 cursor-pointer"
              title={isEn ? "Back to All Projects & Campaigns" : "Quay lại danh sách Tất cả Dự án / Chiến dịch"}
            >
              <ArrowLeft size={12} className="text-gray-500 dark:text-slate-400" />
              <span>{isEn ? `All (${entities.length})` : `Tất cả (${entities.length})`}</span>
            </button>
        <div className="wf-scope-switcher inline-grid grid-flow-col auto-cols-max items-center p-[1px] gap-0.5 rounded-[8px] bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 shadow-2xs">
          <button
            type="button"
            data-scope-kind="project"
            aria-pressed={entityFilter === 'project'}
            onClick={() => handleFilterChange('project')}
            className={`wf-scope-btn h-[26px] px-2.5 rounded-[6px] text-[11.5px] font-bold transition-all duration-200 grid grid-flow-col auto-cols-max items-center gap-1.5 cursor-pointer ${
              entityFilter === 'project'
                ? 'bg-gradient-to-b from-blue-100/95 to-blue-200/80 text-blue-700 shadow-[inset_0_1px_0_rgba(255,255,255,.9),0_2px_6px_rgba(37,99,235,.18)] ring-1 ring-blue-300/80 dark:from-violet-500/35 dark:to-purple-500/20 dark:!text-violet-100 dark:ring-violet-400/40'
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
            }`}
          >
            <FolderKanban size={13} className="text-current" />
            <span>Projects</span>
          </button>
          <button
            type="button"
            data-scope-kind="campaign"
            aria-pressed={entityFilter === 'campaign'}
            onClick={() => handleFilterChange('campaign')}
            className={`wf-scope-btn h-[26px] px-2.5 rounded-[6px] text-[11.5px] font-bold transition-all duration-200 grid grid-flow-col auto-cols-max items-center gap-1.5 cursor-pointer ${
              entityFilter === 'campaign'
                ? 'bg-gradient-to-b from-blue-100/95 to-blue-200/80 text-blue-700 shadow-[inset_0_1px_0_rgba(255,255,255,.9),0_2px_6px_rgba(37,99,235,.18)] ring-1 ring-blue-300/80 dark:from-amber-500/35 dark:to-orange-500/20 dark:!text-amber-100 dark:ring-amber-300/40'
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
            }`}
          >
            <Megaphone size={13} className="text-current" />
            <span>Campaigns</span>
          </button>
        </div>
        </div>

        {/* Mobile-only Performance button góc trên phải */}
        {onToggleKpis && (
          <button
            type="button"
            onClick={onToggleKpis}
            className={`xl:hidden h-[30px] px-2 rounded-[8px] text-[11px] font-bold border shadow-2xs transition-all inline-grid grid-flow-col auto-cols-max items-center gap-1 cursor-pointer shrink-0 ${
              showKpis
                ? 'bg-[#002e6d] text-white border-[#002e6d] dark:bg-[#0055b8] dark:border-[#0055b8]'
                : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300 border-gray-200/80 dark:border-slate-700/80'
            }`}
            title={isEn ? (showKpis ? 'Collapse Performance cards' : 'Expand Performance cards') : (showKpis ? 'Đóng thẻ Performance' : 'Mở thẻ Performance')}
            aria-label={isEn ? 'Toggle KPIs' : 'Đóng mở thẻ Performance'}
          >
            <BarChart2 size={13} />
            <span className="hidden sm:inline">Performance</span>
            {showKpis ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        )}

        {onToggleKpis && (
          <button
            type="button"
            onClick={onToggleKpis}
            className="hidden xl:inline-grid h-[30px] px-2.5 rounded-[8px] text-[11px] font-bold text-gray-600 dark:text-slate-300 bg-white hover:bg-gray-50 dark:bg-slate-800 dark:hover:bg-slate-700 border border-gray-200/80 dark:border-slate-700/80 shadow-2xs transition-all grid-flow-col auto-cols-max items-center gap-1 cursor-pointer"
            title={isEn ? (showKpis ? 'Collapse Performance cards' : 'Expand Performance cards') : (showKpis ? 'Đóng thẻ Performance' : 'Mở thẻ Performance')}
            aria-label={isEn ? 'Toggle KPIs' : 'Đóng mở thẻ Performance'}
          >
            <span>{isEn ? 'Performance' : 'Performance'}</span>
            {showKpis ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        )}
      </div>

      {/* Main Title as Filter Dropdown */}
      <div ref={dropdownAnchorRef} className="relative my-0.5 min-w-0 max-w-full">
        <button
          type="button"
          onClick={() => setIsTitleDropdownOpen(!isTitleDropdownOpen)}
          aria-expanded={isTitleDropdownOpen}
          className={`inline-grid grid-cols-[auto_minmax(0,1fr)_auto] max-w-full min-w-0 items-center gap-2.5 px-3 py-2 ml-0 sm:-ml-1 rounded-[10px] border transition-all duration-200 group text-left focus:outline-none cursor-pointer w-full sm:w-fit shadow-2xs ${
            isTitleDropdownOpen
              ? isCampaign
                ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300/80 dark:border-amber-700/60 shadow-xs'
                : 'bg-violet-50/70 dark:bg-violet-950/30 border-violet-300/80 dark:border-violet-700/60 shadow-xs'
              : 'bg-gray-50/60 hover:bg-gray-100/80 dark:bg-slate-800/50 dark:hover:bg-slate-800 border-gray-200/80 dark:border-slate-700/80 hover:border-violet-300/70 dark:hover:border-violet-500/40'
          }`}
          title={isEn ? "Click to select and filter Project / Campaign" : "Bấm để chọn và lọc Project / Campaign"}
        >
          <div className={`p-1.5 rounded-[8px] shrink-0 transition-colors border ${
            isCampaign
              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/25 group-hover:bg-amber-500/25'
              : 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/25 group-hover:bg-violet-500/25'
          }`}>
            {isCampaign ? <Megaphone size={18} /> : <FolderKanban size={18} />}
          </div>
          <h1 className={`min-w-0 max-w-full 2xl:max-w-[min(560px,42vw)] truncate text-base sm:text-lg font-extrabold text-gray-900 dark:text-white tracking-tight transition-colors ${
            isCampaign ? 'group-hover:text-amber-600 dark:group-hover:text-amber-300' : 'group-hover:text-violet-600 dark:group-hover:text-violet-300'
          }`}>
            {currentEntity.name.startsWith('[Project]') || currentEntity.name.startsWith('[Campaign]') 
              ? currentEntity.name 
              : `[${isCampaign ? 'Campaign' : 'Project'}] ${currentEntity.name}`}
          </h1>
          <span className={`w-6 h-6 rounded-[6px] grid place-items-center shrink-0 border transition-all duration-200 ${
            isTitleDropdownOpen
              ? isCampaign
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-600 dark:text-amber-300'
                : 'bg-violet-500/20 border-violet-400/50 text-violet-600 dark:text-violet-300'
              : 'bg-white dark:bg-slate-900/80 border-gray-200/90 dark:border-slate-700 text-gray-500 dark:text-slate-400 group-hover:border-violet-300 dark:group-hover:border-violet-600 group-hover:text-violet-600 dark:group-hover:text-violet-300'
          }`}>
            <ChevronDown
              size={15}
              strokeWidth={2.4}
              className={`transition-transform duration-200 ${
                isTitleDropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        {/* Dropdown Menu to choose Project / Campaign */}
        {isTitleDropdownOpen && (
          <FilterPopover
            anchorRef={dropdownAnchorRef}
            panelRef={dropdownPanelRef}
            align="left"
            onClose={() => setIsTitleDropdownOpen(false)}
            className="w-[min(24rem,calc(100vw-24px))] p-2 rounded-[12px] grid grid-rows-[auto_1fr] gap-1 animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="space-y-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchEntityQuery}
                  onChange={e => setSearchEntityQuery(e.target.value)}
                  placeholder={isEn ? "Search project or campaign..." : "Tìm kiếm dự án hoặc chiến dịch..."}
                  className="w-full pl-8 pr-8 py-1.5 text-xs rounded-[8px] border border-gray-200/80 dark:border-slate-700/80 bg-white/75 dark:bg-slate-900/75 text-gray-900 dark:text-white outline-none focus:border-violet-500"
                  autoFocus
                />
                {searchEntityQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchEntityQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 cursor-pointer"
                    title={isEn ? "Clear search" : "Xóa tìm kiếm"}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {!model.canManagePhases && (
                <div className="p-2 rounded-[6px] bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-[11px] font-semibold text-amber-700 dark:text-amber-300 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5">
                  <Info size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>{isEn ? 'You are not authorized to create Phases' : 'Bạn không được phân quyền tạo Phase'}</span>
                </div>
              )}
            </div>

            <div className="max-h-60 min-h-0 overflow-y-auto custom-scrollbar space-y-1 pt-1">
              <div className="px-2 py-1 text-[10px] font-semibold text-gray-400 dark:text-slate-500 uppercase tracking-wide">
                {!model.isSearchingEntities
                  ? (isEn ? 'Recent • Active' : 'Gần đây • Đang hoạt động')
                  : (isEn ? 'Search results (including completed)' : 'Kết quả tìm kiếm (gồm cả mục đã xong)')}
              </div>
              {filteredEntities.length === 0 ? (
                <div className="p-3 text-center text-xs text-gray-400">
                  {isEn ? 'No matching projects found' : 'Không tìm thấy dự án phù hợp'}
                </div>
              ) : (
                filteredEntities.map(e => {
                  const isSelected = e.id === selectedEntityId;
                  const isCompleted = Boolean((e as any).isCompletedEntity);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => {
                        handleSelectEntity(e.id);
                        setIsTitleDropdownOpen(false);
                      }}
                      className={`w-full text-left p-2.5 rounded-[8px] text-xs grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 min-w-0 overflow-hidden transition-colors cursor-pointer ${
                        isSelected
                          ? e.type === 'campaign'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold'
                            : 'bg-violet-500/15 text-violet-700 dark:text-violet-300 font-bold'
                          : 'hover:bg-slate-900/5 dark:hover:bg-slate-800/70 text-gray-700 dark:text-gray-200'
                      }`}
                    >
                      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 min-w-0">
                        {e.type === 'campaign' ? (
                          <Megaphone size={14} className="shrink-0 text-amber-500" />
                        ) : (
                          <FolderKanban size={14} className="shrink-0 text-violet-500" />
                        )}
                        <span className="block min-w-0 truncate" title={e.name}>{e.name}</span>
                      </div>
                      <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 shrink-0">
                        {isCompleted && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-[6px] bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                            {isEn ? 'Done' : 'Hoàn thành'}
                          </span>
                        )}
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-[6px] ${
                          e.type === 'campaign' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300' : 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                        }`}>
                          {e.type === 'campaign' ? 'Campaign' : 'Project'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </FilterPopover>
        )}
      </div>

          {/* Time row: Timeline + Workload còn mấy ngày (Requirement 2) */}
          <div className="grid grid-flow-col auto-cols-max items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            {canManageHeader ? (
              <>
                <button
                  ref={timelineBtnRef}
                  type="button"
                  onClick={() => setHeaderQuickEdit(headerQuickEdit === 'dates' ? null : 'dates')}
                  title={isEn ? 'Click to quick-edit timeline' : 'Bấm để sửa nhanh thời gian'}
                  className="hover:text-primary dark:hover:text-blue-300 transition-colors cursor-pointer rounded-[5px] px-1.5 py-0.5 -mx-1.5 hover:bg-slate-100/80 dark:hover:bg-slate-800/70"
                >
                  {entityTimeline}
                </button>
                {headerQuickEdit === 'dates' && (
                  <InlineDatePopover
                    anchorRef={timelineBtnRef}
                    startDate={(currentEntity as any).start_date}
                    endDate={(currentEntity as any).due_date || (currentEntity as any).end_date}
                    mode="range"
                    onSave={(nextStart, nextEnd) => {
                      const patch = isCampaign
                        ? { start_date: nextStart || null, end_date: nextEnd || null }
                        : { start_date: nextStart || null, due_date: nextEnd || null };
                      return applyEntityPatch(patch, isEn ? 'Timeline updated' : 'Đã cập nhật thời gian');
                    }}
                    onClose={() => setHeaderQuickEdit(null)}
                  />
                )}
              </>
            ) : (
              <span>{entityTimeline}</span>
            )}
            <span className={`grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-0.5 rounded-[6px] text-[10px] font-semibold border ${daysLeftToneClass}`}>
              <Clock size={10} />
              <span>{scheduleMeta.daysLeftText}</span>
            </span>
          </div>

          {/* Lead chính ở dưới time, Sub track avatars, and Project/Campaign status (Requirement 2) */}
          <div className="grid grid-flow-col auto-cols-max items-center gap-2 pt-0.5">
            {/* Lead chính badge (đồng nhất 1-1 với card WorkflowHubView) */}
            <button
              ref={leadBtnRef}
              type="button"
              disabled={!canManageHeader}
              onClick={() => { if (canManageHeader) setHeaderQuickEdit(headerQuickEdit === 'lead' ? null : 'lead'); }}
              title={canManageHeader ? (isEn ? 'Click to change Lead / PIC' : 'Bấm để đổi Lead / PIC') : (primaryLeads.length > 0 ? primaryLeads.map(p => p.name).join(' · ') : leadInfo.name)}
              className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 pl-2 pr-0.5 py-0.5 rounded-full border shadow-2xs ${
                canManageHeader ? 'cursor-pointer hover:ring-2 hover:ring-primary/20 transition-all' : 'cursor-default'
              } ${
                isCampaign
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:bg-[#1f1610] dark:border-amber-600/40 dark:text-[#fbbf24]'
                  : 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:bg-violet-950/50 dark:border-violet-500/40 dark:text-violet-300'
              }`}>
              <span className="text-[10px] font-bold">Lead</span>
              {primaryLeads.length > 0 ? (
                <div className="grid grid-flow-col auto-cols-max items-center -space-x-1">
                  {primaryLeads.map(lead => (
                    <span key={lead.id} title={lead.name} className="rounded-full">
                      <Avatar
                        name={lead.name}
                        src={lead.avatar_url || undefined}
                        className="w-4 h-4 rounded-full text-[7.5px] ring-1 ring-white dark:ring-slate-900"
                      />
                    </span>
                  ))}
                </div>
              ) : (
                <Avatar
                  name={leadInfo.name || (isEn ? 'Unassigned' : 'Chưa giao')}
                  src={leadInfo.avatar || undefined}
                  className="w-4 h-4 rounded-full text-[7.5px] ring-1 ring-white dark:ring-slate-900"
                />
              )}
            </button>
            {headerQuickEdit === 'lead' && (
              <InlinePeoplePopover
                anchorRef={leadBtnRef}
                title={isEn ? 'PIC / Sub-PIC' : 'PIC / Sub-PIC'}
                multiple
                showPrimarySubRoles
                entityKind={isCampaign ? 'campaign' : 'project'}
                people={(model.taskPeople || []).map((person: any) => ({
                  id: person.id,
                  name: person.name,
                  avatar_url: person.avatar_url,
                  departmentName: person.departments?.name,
                }))}
                selectedIds={Array.from(new Set(primaryLeads.map((l) => String(l.id))))}
                subSelectedIds={Array.from(new Set(((currentEntity as any).sub_pics || []).map((sp: any) => String(sp.id))))}
                onSave={() => {}}
                onSaveRoles={async (picIds, subIds) => {
                  const { error } = await saveParentPicAndSubRoles(
                    isCampaign ? 'campaign' : 'project',
                    String(currentEntity.entity_id),
                    picIds,
                    subIds
                  );
                  if (error) {
                    toast.error(isEn ? 'Failed to update PIC / Sub-PIC' : 'Lỗi cập nhật PIC / Sub-PIC');
                    return;
                  }
                  await model.hub.refresh();
                  window.dispatchEvent(new Event(isCampaign ? 'campaigns:changed' : 'projects:changed'));
                  toast.success(isEn ? 'PIC & Sub-PIC updated' : 'Đã cập nhật PIC & Sub-PIC');
                }}
                onClose={() => setHeaderQuickEdit(null)}
              />
            )}

            {/* Sub track members: hiển thị đầy đủ và bấm mở chỉnh sửa PIC / Sub-PIC */}
            {otherMembers.length > 0 && (
              <div
                role={canManageHeader ? 'button' : undefined}
                tabIndex={canManageHeader ? 0 : undefined}
                onClick={() => { if (canManageHeader) setHeaderQuickEdit(headerQuickEdit === 'lead' ? null : 'lead'); }}
                onKeyDown={(e) => {
                  if (canManageHeader && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setHeaderQuickEdit(headerQuickEdit === 'lead' ? null : 'lead');
                  }
                }}
                title={canManageHeader ? (isEn ? 'Click to edit PIC / Sub-PIC' : 'Bấm để chỉnh sửa PIC / Sub-PIC') : undefined}
                className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 ${canManageHeader ? 'cursor-pointer hover:opacity-90' : ''}`}
              >
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-[5px] bg-sky-100/80 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300">
                  SUB ({otherMembers.length})
                </span>
                <div className="inline-grid grid-flow-col auto-cols-max items-center -space-x-1.5">
                  {otherMembers.map(sub => (
                    <div
                      key={sub.id}
                      title={`${sub.name} ${isEn ? '(Sub-PIC / Member)' : '(Sub-PIC / Thành viên)'}`}
                      className="w-5 h-5 rounded-full bg-gradient-to-tr from-blue-600 to-cyan-600 border-2 border-white dark:border-slate-900 grid place-items-center text-[8px] font-extrabold text-white shadow-2xs hover:scale-110 hover:z-10 transition-transform"
                    >
                      <Avatar name={sub.name} src={sub.avatar_url || undefined} className="w-full h-full text-[8px]" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Project / Campaign Status Pill */}
            {canManageHeader ? (
              <>
                <button
                  ref={statusBtnRef}
                  type="button"
                  onClick={() => setHeaderQuickEdit(headerQuickEdit === 'status' ? null : 'status')}
                  title={isEn ? 'Click to change status' : 'Bấm để đổi trạng thái'}
                  className={`grid grid-flow-col auto-cols-max items-center gap-1 px-2.5 py-0.5 rounded-[6px] text-[10px] font-bold border cursor-pointer hover:ring-2 hover:ring-primary/20 transition-all ${statusToneClass}`}
                >
                  <span>{entityStatusLabel}</span>
                </button>
                {headerQuickEdit === 'status' && (
                  <InlineStatusPopover
                    anchorRef={statusBtnRef}
                    value={(currentEntity as any).status || (isCampaign ? 'planning' : 'active')}
                    onSelect={(nextStatus) =>
                      applyEntityPatch(
                        { status: nextStatus },
                        isEn ? 'Status updated' : 'Đã cập nhật trạng thái'
                      )
                    }
                    onClose={() => setHeaderQuickEdit(null)}
                  />
                )}
              </>
            ) : (
              <span className={`grid grid-flow-col auto-cols-max items-center gap-1 px-2.5 py-0.5 rounded-[6px] text-[10px] font-bold border ${statusToneClass}`}>
                <span>{entityStatusLabel}</span>
              </span>
            )}

          </div>
        </div>
  );
}
