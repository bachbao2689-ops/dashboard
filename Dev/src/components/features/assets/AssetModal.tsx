import { createPortal } from 'react-dom';
import toast from "react-hot-toast";
import React, { useState, useEffect } from 'react';
import { X } from '../../common/icons';
import { supabase } from '../../../services/supabase';
import { useTranslation } from '../../../i18n/translations';
import { useAuthStore } from '../../../store/authStore';

interface AssetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AssetModal: React.FC<AssetModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { t } = useTranslation();
  const [assetCode, setAssetCode] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [condition, setCondition] = useState('Tốt 100%');
  const [location, setLocation] = useState('Kho Công Ty');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [description, setDescription] = useState('');
  
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<any[]>([]);

  useEffect(() => {
    if (isOpen) fetchCategories();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, loading, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const el = document.getElementById('asset-purchase-date');
    const handleChange = (e: any) => setPurchaseDate(e.target.value);
    el?.addEventListener('change', handleChange);
    return () => el?.removeEventListener('change', handleChange);
  }, [isOpen]);

  const fetchCategories = async () => {
    const { data } = await supabase.from('asset_categories').select('*');
    if (data && data.length > 0) {
      setCategories(data);
    } else {
      setCategories([
        { id: '1', name: 'Laptop' },
        { id: '2', name: 'Camera' },
        { id: '3', name: 'Lens' },
        { id: '4', name: 'Equipment' }
      ]);
    }
  };

  const parseLocal = (s: string) => {
    if (!s) return null;
    const p = s.split(/[-/]/);
    if (p.length === 3) return `${p[2]}-${p[1]}-${p[0]}`;
    return s;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !assetCode || !categoryId) return;
    
    setLoading(true);
    try {
      const actorId = useAuthStore.getState().profile?.id;
      if (!actorId) throw new Error('Vui lòng đăng nhập để thêm thiết bị.');

      const { data: wsData, error: workspaceError } = await supabase.from('workspaces').select('id').limit(1).single();
      if (workspaceError) throw workspaceError;
      if (!wsData) throw new Error("No workspace");

      let validCatId = null;
      if (categoryId.length > 10) validCatId = categoryId; // uuid check

      const { error } = await supabase.from('assets').insert([{
         asset_code: assetCode.toUpperCase(),
         name,
         category_id: validCatId,
         condition,
         location,
         purchase_date: parseLocal(purchaseDate),
         purchase_price: purchasePrice ? parseFloat(purchasePrice) : null,
         serial_number: serialNumber || null,
         description: description || null,
         status: 'available',
         workspace_id: wsData.id,
         added_by: actorId
      }]);
      if (error) throw error;
      
      onSuccess();
      toast.success('Asset created successfully');
      onClose();
      // Reset
      setAssetCode('');
      setName('');
      setCategoryId('');
      setCondition('Tốt 100%');
      setLocation('Kho Công Ty');
      setPurchaseDate('');
      setPurchasePrice('');
      setSerialNumber('');
      setDescription('');
    } catch (err) {
      console.error(err);
      toast.error('Failed to add asset');
    } finally {
      setLoading(false);
    }
  };

  const openCal = (id: string, e: React.MouseEvent) => {
    // @ts-ignore
    if (window.openCalendar) {
      // @ts-ignore
      window.openCalendar({ displayId: id, mode: 'single' }, e);
    }
  };

  const inputCls =
    'w-full px-3.5 py-2.5 border border-gray-200 dark:border-slate-700 rounded-[8px] bg-white dark:bg-[#0a192f] text-gray-900 dark:text-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/50 placeholder-gray-400 dark:placeholder-gray-500 shadow-2xs';

  const canSubmitAsset = Boolean(assetCode.trim() && name.trim() && categoryId);

  const drawerNode = (
    <>
      {isOpen && (
        <div
          data-drawer-backdrop="true"
          className="xl:hidden fixed inset-0 bg-slate-900/40 dark:bg-slate-900/60 z-[65] transition-opacity xl:backdrop-blur-xs"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('assets.modal.title')}
        className={`dashboard-detail-drawer bg-white dark:bg-[#0a192f] border border-gray-200/80 dark:border-slate-700/80 shadow-drawer-task shrink-0 ${
          isOpen
            ? 'w-full max-w-full sm:w-[500px] sm:max-w-[calc(100vw-32px)] opacity-100 pointer-events-auto drawer-slide-in'
            : 'w-0 min-w-0 border-0 shadow-none opacity-0 pointer-events-none'
        } z-[75] transition-[width,opacity] duration-300 ease-out`}
      >
        {isOpen && (
          <div className="grid grid-rows-[auto_minmax(0,1fr)] min-h-0 h-full overflow-hidden relative">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 xl:px-6 xl:py-4 border-b border-gray-200 dark:border-slate-700 shrink-0">
              <h3 className="font-bold text-xl text-gray-900 dark:text-white truncate">{t('assets.modal.title')}</h3>
              <button
                type="button"
                disabled={loading}
                aria-label={t('common.close')}
                onClick={onClose}
                className="p-2 rounded-[8px] hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <form onSubmit={handleSubmit} aria-busy={loading} className="grid grid-rows-[minmax(0,1fr)_auto] min-h-0 h-full overflow-hidden">
              <div className="min-h-0 min-w-0 overflow-y-auto custom-scrollbar p-4 xl:p-6 space-y-4">
                <fieldset disabled={loading} className="min-w-0 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">
                        {t('assets.modal.code')} <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        pattern="^[A-Za-z0-9]{6,20}$"
                        title="6-20 alphanumeric characters"
                        value={assetCode}
                        onChange={e => setAssetCode(e.target.value)}
                        className={`${inputCls} uppercase`}
                        placeholder="e.g. LENCANON01"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">
                        {t('assets.modal.name')} <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={e => setName(e.target.value)}
                        className={inputCls}
                        placeholder="e.g. Lens Canon 24-70mm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">
                        {t('assets.col.category')} <span className="text-red-500">*</span>
                      </label>
                      <select
                        required
                        value={categoryId}
                        onChange={e => setCategoryId(e.target.value)}
                        className={inputCls}
                      >
                        <option value="">{t('assets.modal.selectCategory')}</option>
                        {categories.map(c => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">
                        {t('assets.modal.condition')}
                      </label>
                      <select
                        value={condition}
                        onChange={e => setCondition(e.target.value)}
                        className={inputCls}
                      >
                        <option value="Tốt 100%">{t('assets.condGood100')}</option>
                        <option value="Tốt 80%">{t('assets.condGood80')}</option>
                        <option value="Cần sửa">{t('assets.condNeedRepair')}</option>
                        <option value="N/A">N/A</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">
                        {t('assets.modal.location')}
                      </label>
                      <input
                        type="text"
                        value={location}
                        onChange={e => setLocation(e.target.value)}
                        className={inputCls}
                        placeholder="e.g. Kho Công Ty"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">
                        {t('assets.modal.serialNumber')}
                      </label>
                      <input
                        type="text"
                        value={serialNumber}
                        onChange={e => setSerialNumber(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="tw-calendar-picker relative">
                      <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">
                        {t('assets.modal.purchaseDate')}
                      </label>
                      <input
                        type="text"
                        id="asset-purchase-date"
                        readOnly
                        onClick={(e) => openCal('asset-purchase-date', e)}
                        value={purchaseDate}
                        placeholder="dd/mm/yyyy"
                        className={`${inputCls} cursor-pointer`}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">
                        {t('assets.modal.purchasePrice')}
                      </label>
                      <input
                        type="number"
                        value={purchasePrice}
                        onChange={e => setPurchasePrice(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">
                      {t('assets.modal.description')}
                    </label>
                    <textarea
                      value={description}
                      onChange={e => setDescription(e.target.value)}
                      className={`${inputCls} min-h-[88px]`}
                      placeholder={t('assets.modal.descriptionPlaceholder')}
                    />
                  </div>
                </fieldset>
              </div>

              <div
                aria-hidden={!canSubmitAsset}
                className={`grid transition-all duration-200 ease-out shrink-0 ${
                  canSubmitAsset
                    ? 'grid-rows-[1fr] opacity-100 translate-y-0'
                    : 'grid-rows-[0fr] opacity-0 translate-y-2 pointer-events-none'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="px-4 xl:px-6 pt-2" style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
                    <button
                      type="submit"
                      disabled={loading || !canSubmitAsset}
                      tabIndex={canSubmitAsset ? 0 : -1}
                      className="w-full px-4 py-2.5 bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-50 text-white font-bold text-sm rounded-[8px] shadow-sm cursor-pointer transition-colors"
                    >
                      {loading ? t('assets.modal.saving') : t('assets.modal.submit')}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        )}
      </div>
    </>
  );

  return typeof document !== 'undefined' ? createPortal(drawerNode, document.body) : drawerNode;
};
