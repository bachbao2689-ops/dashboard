import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from '../../common/icons';
import type { BorrowRequest } from '../../../hooks/useBorrowRequests';
import { useTranslation } from '../../../i18n/translations';
import { displayDate } from '../../../lib/workflowHub';

interface BorrowRequestDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  request: BorrowRequest | null;
  canManage: boolean;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
  onReturn: () => void;
}

const formatDate = (value?: string | null) => displayDate(value);

export const BorrowRequestDetailModal: React.FC<BorrowRequestDetailModalProps> = ({
  isOpen, onClose, request, canManage, busy, onApprove, onReject, onReturn,
}) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, busy, onClose]);

  if (typeof document === 'undefined') return null;

  const getStatusLabel = (status: string, returnedAt?: string | null) => {
    if (returnedAt) return t('borrow.statusReturned');
    if (status === 'pending') return t('borrow.statusPending');
    if (status === 'approved') return t('borrow.statusApproved');
    if (status === 'rejected') return t('borrow.statusRejected');
    return status;
  };

  const statusBadgeClass = !request
    ? ''
    : request.returned_at
    ? 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
    : request.approval_status === 'approved'
    ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/35 dark:text-blue-300'
    : request.approval_status === 'rejected'
    ? 'bg-red-100 text-red-700 dark:bg-red-900/35 dark:text-red-300'
    : 'bg-amber-100 text-amber-700 dark:bg-amber-900/35 dark:text-amber-300';

  const fields = request
    ? [
        [t('assets.col.borrower'), request.requester?.name || t('common.unassigned')],
        [t('common.department'), request.department?.name || t('borrow.noDepartment')],
        [t('assets.col.asset'), request.asset?.name || t('common.unassigned')],
        [t('assets.col.code'), request.asset?.asset_code || '—'],
        [t('borrow.assetCondition'), request.asset?.condition || t('borrow.notRecorded')],
        [t('borrow.requestedDate'), formatDate(request.requested_at)],
        [t('borrow.borrowDate'), formatDate(request.borrow_date)],
        [t('borrow.returnDate'), formatDate(request.due_date)],
        [t('borrow.actualReturnDate'), formatDate(request.returned_at)],
      ]
    : [];

  const hasPendingActions = Boolean(request && canManage && request.approval_status === 'pending');
  const hasReturnAction = Boolean(request && canManage && request.approval_status === 'approved' && !request.returned_at);

  return createPortal(
    <>
      {isOpen && request && (
        <div
          data-drawer-backdrop="true"
          className="fixed inset-0 bg-slate-900/30 dark:bg-slate-900/60 z-[65] xl:bg-transparent xl:backdrop-blur-none transition-opacity"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('borrow.detailTitle')}
        className={`dashboard-detail-drawer bg-white dark:bg-[#0a192f] border border-gray-200/80 dark:border-slate-700/80 shadow-drawer-task shrink-0 ${
          isOpen && request
            ? 'w-full max-w-full sm:w-[480px] sm:max-w-[calc(100vw-32px)] opacity-100 pointer-events-auto drawer-slide-in'
            : 'w-0 min-w-0 border-0 shadow-none opacity-0 pointer-events-none'
        } z-[75] transition-[width,opacity] duration-300 ease-out`}
      >
        {isOpen && request && (
          <div className="grid grid-rows-[auto_minmax(0,1fr)_auto] min-h-0 h-full overflow-hidden">
            {/* Header */}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 xl:px-6 xl:py-4 border-b border-gray-200 dark:border-slate-700 shrink-0">
              <div className="inline-grid grid-flow-col auto-cols-max items-center gap-2.5 min-w-0">
                <h2 className="text-lg font-bold text-gray-900 dark:text-white truncate">
                  {t('borrow.detailTitle')}
                </h2>
                <span className={`px-2.5 py-0.5 rounded-[6px] text-[11px] font-semibold whitespace-nowrap ${statusBadgeClass}`}>
                  {getStatusLabel(request.approval_status, request.returned_at)}
                </span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                aria-label={t('common.close')}
                className="p-2 rounded-[8px] text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="min-h-0 min-w-0 overflow-y-auto custom-scrollbar p-4 xl:p-6 space-y-5">
              <div className="divide-y divide-gray-100 dark:divide-slate-800/80">
                {fields.map(([label, value]) => (
                  <div
                    key={label}
                    className="grid grid-cols-[120px_1fr] sm:grid-cols-[140px_1fr] gap-3 py-2.5 text-xs sm:text-sm"
                  >
                    <span className="text-gray-500 dark:text-gray-400">{label}</span>
                    <span className="font-semibold text-gray-900 dark:text-white break-words">{value}</span>
                  </div>
                ))}
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5">
                  {t('borrow.purpose')}
                </p>
                <p className="text-sm text-gray-900 dark:text-slate-100 bg-slate-50/80 dark:bg-slate-900/50 border border-gray-200/80 dark:border-slate-700/80 rounded-[8px] p-3.5 leading-relaxed">
                  {request.purpose || t('borrow.notRecorded')}
                </p>
              </div>
            </div>

            {/* Footer Actions (only when manager has actionable buttons) */}
            {(hasPendingActions || hasReturnAction) && (
              <div
                className="px-4 xl:px-6 pt-3 border-t border-gray-100 dark:border-slate-800/80 shrink-0"
                style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
              >
                {hasPendingActions ? (
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onReject}
                      className="w-full px-4 py-2.5 rounded-[8px] text-sm font-semibold bg-red-50 hover:bg-red-100 text-red-700 dark:bg-red-900/25 dark:hover:bg-red-900/40 dark:text-red-300 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {t('borrow.reject')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onApprove}
                      className="w-full px-4 py-2.5 rounded-[8px] text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {t('borrow.approve')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onReturn}
                    className="w-full px-4 py-2.5 rounded-[8px] text-sm font-semibold bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-600 dark:hover:bg-sky-500 text-white disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {t('borrow.confirmReturn')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </>,
    document.body
  );
};
