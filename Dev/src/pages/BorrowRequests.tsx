import {StatusFilterDropdown} from '../components/common/filters';
import {ActionButton} from '../components/common/ActionButton';
import {Avatar} from '../components/common/Avatar';
import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from '../components/common/icons';
import { useBorrowRequests } from '../hooks/useBorrowRequests';
import type { BorrowAction } from '../services/borrowWorkflow';
import { BorrowRequestDetailModal } from '../components/features/assets/BorrowRequestDetailModal';
import { useAuthStore } from '../store/authStore';
import { useTranslation } from '../i18n/translations';
import {canSubmitAssetRequest,isAssetApprover} from '../lib/roleScope';
import { useRememberedState } from '../hooks/useRememberedState';
import { displayDate } from '../lib/workflowHub';

const formatDate = (value: string) => displayDate(value);

export const BorrowRequests: React.FC = () => {
  const { t, lang } = useTranslation();
  const [filter, setFilter] = useRememberedState('assets.requestsFilter', 'all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const profile = useAuthStore(state => state.profile);
  const canManage = isAssetApprover(profile);
  const { requests, loading, error, busyId, updateStatus } = useBorrowRequests();
  const mine = !canManage || searchParams.get('scope') === 'mine';
  const selectedRequest = requests.find(request => request.id === selectedId) || null;

  if (profile && !canSubmitAssetRequest(profile)) return <div className="p-8 text-center text-gray-500">Bạn không có quyền xem hoặc gửi yêu cầu mượn thiết bị.</div>;

  const getStatusLabel = (status: string, returnedAt?: string | null) => {
    if (returnedAt) return t('borrow.statusReturned');
    if (status === 'pending') return t('borrow.statusPending');
    if (status === 'approved') return t('borrow.statusApproved');
    if (status === 'rejected') return t('borrow.statusRejected');
    return status;
  };

  const filtered = requests.filter(request => {
    if (mine && request.requester_id !== profile?.id) return false;
    if (filter === 'all') return true;
    if (filter === 'returned') return !!request.returned_at;
    return !request.returned_at && request.approval_status === filter;
  });

  const act = async (id: string, action: BorrowAction) => {
    const ok = await updateStatus(id, action);
    if (ok) setSelectedId(null);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] content-start z-10 relative">
      <BorrowRequestDetailModal
        isOpen={!!selectedRequest} request={selectedRequest} onClose={() => setSelectedId(null)}
        canManage={canManage} busy={busyId === selectedId}
        onApprove={() => selectedId && void act(selectedId, 'approve')}
        onReject={() => selectedId && void act(selectedId, 'reject')}
        onReturn={() => selectedId && void act(selectedId, 'return')}
      />
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] sm:items-center justify-between gap-3 min-h-[36px] pb-3 mb-4 border-b border-gray-200/70 dark:border-slate-800/80 shrink-0 relative z-50">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white leading-none">{t('borrow.title')}</h1>
                    {mine && <p className="text-xs text-primary mt-1">{t('borrow.viewingMine')}</p>}
        </div>
        <div className="mobile-actions-row grid grid-flow-col auto-cols-max items-center justify-start sm:justify-end gap-2 sm:gap-3">
          <StatusFilterDropdown value={filter} onChange={setFilter} isOpen={filterOpen} onToggle={() => setFilterOpen(value => !value)} onClose={() => setFilterOpen(false)}
            options={[{key: 'all', dot: 'bg-gray-400', label: t('common.all')}, {key: 'pending', dot: 'bg-amber-400', label: t('borrow.statusPending')}, {key: 'approved', dot: 'bg-blue-400', label: t('borrow.statusApproved')}, {key: 'returned', dot: 'bg-emerald-400', label: t('borrow.statusReturned')}, {key: 'rejected', dot: 'bg-red-400', label: t('borrow.statusRejected')}]} />
          <ActionButton icon={<Plus size={16} />} type="button" onClick={() => navigate('/assets?borrow=1')}
            className="btn-add-new h-10 inline-grid grid-flow-col auto-cols-max items-center gap-2 px-4 rounded-[8px] text-sm font-medium transition-all shadow-sm">
             <span>{t('borrow.newRequest')}</span>
          </ActionButton>
        </div>
      </div>

      <div className="metal-fullbleed-list overflow-x-auto custom-scrollbar pb-6">
        <table className="w-full text-left border-collapse task-list-table">
          <thead>
            <tr className="border-b border-gray-200/70 dark:border-slate-800/80">
                <th className="p-3.5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('assets.col.asset')}</th>
                <th className="p-3.5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('assets.col.borrower')}</th>
                <th className="p-3.5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('borrow.purpose')}</th>
                <th className="p-3.5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap">{lang === 'en' ? 'Timeframe' : 'Thời gian'}</th>
                <th className="p-3.5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('assets.col.status')}</th>
                {canManage && <th className="p-3.5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider text-right">{t('assets.col.actions')}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700/50">
              {loading ? (
                <tr><td colSpan={canManage ? 6 : 5} className="p-8 text-center text-gray-500">{t('borrow.loading')}</td></tr>
              ) : error ? (
                <tr><td colSpan={canManage ? 6 : 5} className="p-8 text-center text-red-600">{error}</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={canManage ? 6 : 5} className="p-8 text-center text-gray-500">{t('borrow.noRequests')}</td></tr>
              ) : filtered.map(request => {
                const status = getStatusLabel(request.approval_status, request.returned_at);
                const statusClass = request.returned_at
                  ? 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                  : request.approval_status === 'approved'
                  ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                  : request.approval_status === 'rejected'
                  ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                  : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400';
                const hasPendingActions = canManage && request.approval_status === 'pending';
                const hasReturnAction = canManage && request.approval_status === 'approved' && !request.returned_at;
                return (
                  <tr
                    key={request.id}
                    onClick={() => setSelectedId(request.id)}
                    className="border-b border-gray-200/70 dark:border-slate-800/80 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                  >
                    <td className="p-3.5 align-middle min-w-[180px]">
                      <div className="font-semibold text-[13px] text-gray-900 dark:text-white truncate max-w-[240px]" title={request.asset?.name || t('assets.col.asset')}>
                        {request.asset?.name || t('assets.col.asset')}
                      </div>
                      <div className="font-mono text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                        {request.asset?.asset_code || '—'}
                      </div>
                    </td>
                    <td className="p-3.5 align-middle whitespace-nowrap">
                      <div className="inline-grid grid-flow-col auto-cols-max items-center gap-2">
                        <Avatar name={request.requester?.name || t('common.unassigned')} className="w-6 h-6 text-[9px] shrink-0" />
                        <span className="text-[12.5px] font-medium text-gray-800 dark:text-gray-200">
                          {request.requester?.name || t('common.unassigned')}
                        </span>
                      </div>
                    </td>
                    <td className="p-3.5 align-middle">
                      <div className="text-[12.5px] text-gray-600 dark:text-gray-300 truncate max-w-[220px]" title={request.purpose || t('borrow.notRecorded')}>
                        {request.purpose || t('borrow.notRecorded')}
                      </div>
                    </td>
                    <td className="p-3.5 align-middle whitespace-nowrap">
                      <span className="tabular-nums text-[12px] text-gray-600 dark:text-gray-300">
                        {formatDate(request.requested_at)} → {formatDate(request.due_date)}
                      </span>
                    </td>
                    <td className="p-3.5 align-middle whitespace-nowrap">
                      <span className={`inline-block px-2.5 py-0.5 rounded-[6px] text-[11px] font-semibold ${statusClass}`}>
                        {status}
                      </span>
                    </td>
                    {canManage && (
                      <td className="p-3.5 align-middle whitespace-nowrap text-right">
                        {hasPendingActions ? (
                          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 justify-end">
                            <button
                              type="button"
                              disabled={busyId === request.id}
                              onClick={event => { event.stopPropagation(); void act(request.id, 'reject'); }}
                              className="px-2.5 py-1 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40 rounded-[6px] transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              {t('borrow.reject')}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === request.id}
                              onClick={event => { event.stopPropagation(); void act(request.id, 'approve'); }}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-[6px] transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              {t('borrow.approve')}
                            </button>
                          </div>
                        ) : hasReturnAction ? (
                          <button
                            type="button"
                            disabled={busyId === request.id}
                            onClick={event => { event.stopPropagation(); void act(request.id, 'return'); }}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-[6px] transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            {t('borrow.confirmReturn')}
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
      </div>
    </div>
  );
};
