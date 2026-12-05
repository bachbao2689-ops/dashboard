import { useEffect, useRef, useState } from 'react';
import { ConfirmDeleteModal } from '../../common/ConfirmDeleteModal';
import { captureAnchorRect, type AnchorRectSnapshot } from '../../../lib/anchoredPopoverPosition';
import { Edit3, Trash2, Reply, Loader2 } from '../../common/icons';
import toast from 'react-hot-toast';
import { Avatar } from '../../common/Avatar';
import { RichCommentBody } from './RichCommentBody';
import { ownsComment } from '../../../lib/commentDeletion';
import { useTranslation } from '../../../i18n/translations';
import { useMobileReadOnly } from '../../../hooks/useMobileReadOnly';

export interface CommentMessageProps {
  id: string;
  authorId: number | string;
  authorName: string;
  avatarUrl?: string | null;
  actorId?: number | string;
  body: string;
  createdAt?: string;
  editedAt?: string | null;
  readOnly?: boolean;
  allowMobileEditing?: boolean;
  variant?: 'project' | 'task';
  onEdit: (id: string, body: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  onReply?: () => void;
  highlighted?: boolean;
}

export function useCommentJumpHighlight<T extends { id: string }>(
  comments: T[],
  getAuthorId: (item: T) => string | number | null | undefined,
  actorId: string | number | null | undefined,
  triggerKey: string | null | undefined
): string | null {
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const handledKeyRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!triggerKey || comments.length === 0) return;
    if (handledKeyRef.current === triggerKey) return;
    handledKeyRef.current = triggerKey;

    const myId = actorId != null ? String(actorId) : '';
    const reversed = [...comments].reverse();
    const target =
      reversed.find((c) => {
        const aid = getAuthorId(c);
        return aid != null && String(aid) !== myId;
      }) || reversed[0];
    if (!target) return;

    let delayTimer: number | null = null;
    const raf = window.requestAnimationFrame(() => {
      delayTimer = window.setTimeout(() => {
        const el = document.getElementById(`comment-msg-${target.id}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedId(target.id);
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          setHighlightedId((cur) => (cur === target.id ? null : cur));
        }, 3200);
      }, 180);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      if (delayTimer) window.clearTimeout(delayTimer);
    };
  }, [triggerKey, comments, actorId]);

  return highlightedId;
}

/** One comment UX for Task, Subtask, Project, Campaign and Workflow panels. */
export function CommentMessage({id,authorId,authorName,avatarUrl,actorId,body,createdAt,editedAt,
  readOnly=false,allowMobileEditing=false,variant='project',onEdit,onDelete,onReply,highlighted=false}: CommentMessageProps) {
  const { t, lang } = useTranslation();
  const en = lang === 'en';
  const mine = ownsComment(actorId,authorId);
  const [editing,setEditing] = useState(false);
  const [draft,setDraft] = useState(body);
  const [busy,setBusy] = useState(false);
  const [confirmDelete,setConfirmDelete] = useState(false);
  const [deleteAnchorRect,setDeleteAnchorRect] = useState<AnchorRectSnapshot | null>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const lock = useRef(false);
  const mobileReadOnly=useMobileReadOnly(!allowMobileEditing);
  const viewOnly=readOnly||mobileReadOnly;
  const canManage = mine && !viewOnly;
  const save = async () => {
    if (!canManage || !draft.trim() || lock.current) return;
    if (draft.trim() === body.trim()) { setEditing(false); return; }
    lock.current=true; setBusy(true);
    try {
      if (await onEdit(id,draft)) {
        setEditing(false);
        toast.success(en ? 'Comment updated' : 'Đã chỉnh sửa bình luận');
      }
    } catch {
      toast.error(en ? 'Could not save. Your draft has been kept.' : 'Không thể lưu. Nội dung chỉnh sửa vẫn được giữ.');
    } finally { lock.current=false; setBusy(false); }
  };
  const remove = async () => {
    if (!canManage || lock.current) return;
    setConfirmDelete(false);
    lock.current=true; setBusy(true);
    try {
      if (await onDelete(id)) toast.success(en ? 'Comment deleted' : 'Đã xóa bình luận');
    } catch {
      toast.error(en ? 'Could not delete comment.' : 'Không thể xóa bình luận.');
    } finally { lock.current=false; setBusy(false); }
  };
  const bubble = variant === 'task' ? `task-comment-bubble ${mine ? '!rounded-bl-2xl !rounded-br-sm chat-bubble-mine' : 'chat-bubble-other'}`
    : `rounded-2xl px-3 py-2.5 text-sm shadow-sm ${mine ? 'rounded-br-md chat-bubble-mine' : 'rounded-bl-md chat-bubble-other'}`;
  const avatar = <Avatar name={authorName} src={avatarUrl || undefined} className="w-7 h-7 text-[10px] shadow-sm mb-1" />;
  return (<>
    <article id={`comment-msg-${id}`} className={`group grid ${mine ? 'grid-cols-[minmax(0,1fr)] justify-items-end' : 'grid-cols-[auto_minmax(0,1fr)] justify-items-start'} items-end gap-2`}>
      {!mine && avatar}
      <div className={`grid min-w-0 max-w-[85%] items-end gap-1.5 ${mine ? 'grid-cols-[auto_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)_auto]'}`}>
        <div data-highlighted={highlighted ? 'true' : undefined} className={`${bubble} ${mine ? 'order-2' : 'order-1'}`}>
          <div className="grid grid-flow-col auto-cols-max items-center gap-2 mb-1">
            <span className={`text-[11px] font-extrabold tracking-tight ${mine ? 'text-[#002e6d] dark:text-sky-200' : 'text-gray-900 dark:text-white'}`}>{authorName}</span>
            {createdAt && <span className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[9px] ${mine ? 'text-slate-500 dark:text-sky-200/75' : 'text-gray-400'}`}>
              <time dateTime={createdAt}>{new Date(createdAt).toLocaleString(en ? 'en-GB' : 'vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}</time>
              {editedAt && <span title={`${en ? 'Edited' : 'Đã chỉnh sửa'} · ${new Date(editedAt).toLocaleString(en ? 'en-GB' : 'vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}`} aria-label={en ? 'Edited' : 'Đã chỉnh sửa'} className="inline-grid grid-flow-col auto-cols-max items-center gap-0.5">
                <Edit3 size={10} /><span>{en ? 'Edited' : 'Đã chỉnh sửa'}</span>
              </span>}
            </span>}
          </div>
          {canManage && editing ? <form onSubmit={event => {event.preventDefault();void save();}}>
            <textarea autoFocus aria-label={en ? 'Edit comment' : 'Chỉnh sửa bình luận'} value={draft}
              onChange={event => setDraft(event.target.value)} disabled={busy} rows={2}
              onKeyDown={event => {if(event.key==='Escape'&&!busy){event.preventDefault();setEditing(false);}}}
              className="w-full min-w-0 sm:min-w-56 rounded-lg border border-blue-200 dark:border-slate-600 bg-white dark:bg-slate-800 p-2 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary/50 transition-colors" />
            <div className="mt-1 grid grid-flow-col auto-cols-max justify-end gap-2">
              <button type="button" disabled={busy} onClick={()=>setEditing(false)} className="text-xs">{t('common.cancel')}</button>
              <button type="submit" disabled={busy || !draft.trim()} className="text-xs font-bold disabled:opacity-50">{busy ? <Loader2 size={13} className="animate-spin" /> : t('common.save')}</button>
            </div>
          </form> : <RichCommentBody body={body} isMineBubble={mine} />}
        </div>
        {!viewOnly && <div className={`grid grid-flow-col auto-cols-max items-center transition-opacity ${mine ? 'order-1' : 'order-2'} ${confirmDelete ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 group-focus-within:opacity-100'} pb-2`}>
          {onReply && <button type="button" onClick={onReply} disabled={busy}
            title={en ? 'Reply' : 'Trả lời'} aria-label={en ? 'Reply' : 'Trả lời'}
            className="rounded-lg p-2 sm:p-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 grid place-items-center text-gray-400 hover:bg-gray-100 hover:text-primary dark:hover:bg-slate-700 cursor-pointer"><Reply size={14}/></button>}
          {canManage && <>
            <button type="button" disabled={busy || editing} onClick={()=>{setDraft(body);setEditing(true);}}
              title={en ? 'Edit comment' : 'Chỉnh sửa bình luận'} aria-label={en ? 'Edit comment' : 'Chỉnh sửa bình luận'}
              className="rounded-lg p-2 sm:p-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 grid place-items-center text-gray-400 hover:text-primary disabled:opacity-50 cursor-pointer"><Edit3 size={14}/></button>
            <button ref={deleteButtonRef} type="button" disabled={busy} onClick={(e)=>{e.stopPropagation(); setDeleteAnchorRect(captureAnchorRect(e.currentTarget)); setConfirmDelete(true);}}
              title={en ? 'Delete comment' : 'Xóa bình luận'} aria-label={en ? 'Delete comment' : 'Xóa bình luận'}
              className="rounded-lg p-2 sm:p-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 grid place-items-center text-gray-400 hover:text-red-500 disabled:opacity-50 cursor-pointer"><Trash2 size={14}/></button>
          </>}
        </div>}
      </div>
      {mine && avatar}
    </article>
    {canManage && confirmDelete && <ConfirmDeleteModal isOpen title={en ? 'Delete comment' : 'Xóa bình luận'}
      message={en ? 'Delete your comment?' : 'Bạn có chắc muốn xóa bình luận của mình?'}
      anchorEl={deleteButtonRef.current} anchorRect={deleteAnchorRect}
      onConfirm={()=>void remove()} onCancel={()=>setConfirmDelete(false)}/>}
  </>);
}
