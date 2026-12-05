import React, { useRef } from 'react';
import { FileText, Paperclip, Plus, X } from './icons';
import type { EntityAttachmentItem } from '../../hooks/useEntityAttachments';

interface EntityAttachmentsSectionProps {
  attachments: EntityAttachmentItem[];
  loading?: boolean;
  uploading?: boolean;
  canManage?: boolean;
  lang?: string;
  onUploadFiles: (files: FileList | File[]) => Promise<unknown> | void;
  onRemoveAttachment: (id: string) => Promise<unknown> | void;
}

export const EntityAttachmentsSection: React.FC<EntityAttachmentsSectionProps> = ({
  attachments,
  loading = false,
  uploading = false,
  canManage = false,
  lang = 'vi',
  onUploadFiles,
  onRemoveAttachment,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!canManage && !loading && attachments.length === 0) {
    return null;
  }

  return (
    <section>
      <div className="grid grid-flow-col auto-cols-max items-center gap-2 mb-3">
        <Paperclip size={15} className="text-slate-500 dark:text-slate-400" />
        <h3 className="font-bold text-sm text-gray-900 dark:text-white">
          {lang === 'en' ? 'Attachments' : 'Đính kèm'}
        </h3>
        <span className="px-1.5 py-0.5 rounded-[5px] text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          {attachments.length}
        </span>
        {canManage && (
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            title={lang === 'en' ? 'Add attachment' : 'Thêm đính kèm'}
            aria-label={lang === 'en' ? 'Add attachment' : 'Thêm đính kèm'}
            className="w-6 h-6 rounded-[6px] grid place-items-center text-slate-500 dark:text-slate-400 hover:text-primary border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Plus size={14} />
          </button>
        )}
      </div>

      {loading && attachments.length === 0 ? (
        <p className="text-xs text-slate-400 dark:text-slate-500 italic">
          {lang === 'en' ? 'Loading attachments...' : 'Đang tải tệp đính kèm...'}
        </p>
      ) : attachments.length > 0 ? (
        <div className="grid grid-cols-[repeat(auto-fill,64px)] gap-2.5 items-center">
          {attachments.map((att) => {
            const isImage = Boolean(
              att.mime_type?.startsWith('image/') ||
                /\.(png|jpe?g|gif|webp|svg|bmp)(\?|$)/i.test(att.url || att.name)
            );
            return (
              <div
                key={att.id}
                className="relative group w-16 h-16 rounded-[8px] border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071325]/60 overflow-hidden"
              >
                <a
                  href={att.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={att.name}
                  className="block w-full h-full"
                >
                  {isImage ? (
                    <img
                      src={att.url}
                      alt={att.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full grid place-content-center justify-items-center p-1.5 text-center text-slate-500 dark:text-slate-400">
                      <FileText size={18} />
                      <span className="block w-12 truncate text-[9px] font-medium mt-0.5">
                        {att.name}
                      </span>
                    </div>
                  )}
                </a>
                {canManage && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void onRemoveAttachment(att.id);
                    }}
                    title={lang === 'en' ? 'Remove attachment' : 'Xóa đính kèm'}
                    aria-label={lang === 'en' ? 'Remove attachment' : 'Xóa đính kèm'}
                    className="absolute top-1 right-1 w-5 h-5 rounded-[5px] bg-slate-900/75 text-white opacity-0 group-hover:opacity-100 transition-opacity grid place-items-center hover:bg-rose-600 cursor-pointer"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      {canManage && (
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void onUploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
      )}
    </section>
  );
};
