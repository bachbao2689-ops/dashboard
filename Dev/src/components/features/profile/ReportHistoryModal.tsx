import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, Edit3, FileText, FolderKanban, History, ImagePlus, RefreshCcw, Save, X } from '../../common/icons';
import toast from 'react-hot-toast';
import {readAll,readWorkspaceTasks} from '../../../services/workspaceTasks';
import {taskKey} from '../../../lib/taskTracking';
import {checklistTaskKey} from '../../../lib/taskChecklist';
import { supabase } from '../../../services/supabase';
import { useAuthStore } from '../../../store/authStore';
import { notifyTaskParticipants } from '../../../services/taskNotifications';
import { displayDate } from '../../../lib/workflowHub';

type ReportLog = {
  id: string;
  entity_id: string;
  entity_type: string;
  action: string;
  created_at: string;
  metadata?: { body?: string; blocker?: string | null; next_step?: string | null; image_url?: string | null; unchanged?: boolean; week_start?: string; week_end?: string; checklist_item_id?: string; task_title?: string } | null;
  taskTitle?: string;
  taskRef?: string | null;
};
type DeletedTaskLog = { id: string; entity_id: string; entity_type: string; created_at: string; metadata?: { task_title?: string; parent_name?: string; parent_type?: string } | null };
type ArchivedProject = { id: string; name: string; status: 'archived' | 'deleted'; description?: string | null };

const dateLabel = (date?: string) => displayDate(date, 'Chưa xác định');
const workspaceId = '9000eae0-528c-47a2-b6f3-eba019d4edca';
const reportKey = (log: ReportLog) => `${log.entity_type}:${log.entity_id}:${log.metadata?.checklist_item_id || ''}:${log.metadata?.week_start || ''}:${log.metadata?.week_end || ''}`;

export const ReportHistoryModal: React.FC<{ isOpen?: boolean; onClose?: () => void; variant?: 'modal' | 'inline' }> = ({ isOpen = true, onClose, variant = 'modal' }) => {
  const profile = useAuthStore(state => state.profile);
  const profileId = profile?.id;
  const [logs, setLogs] = useState<ReportLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [deletedLoading, setDeletedLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [showOlder, setShowOlder] = useState(false);
  const [activeLogTab, setActiveLogTab] = useState<'reports' | 'deletedTasks' | 'projects'>('reports');
  const [deletedLogs, setDeletedLogs] = useState<DeletedTaskLog[]>([]);
  const [archivedProjects, setArchivedProjects] = useState<ArchivedProject[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);

  const loadLogs = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    try {
      const [data,tasks]=await Promise.all([
        readAll(supabase.from('activity_log').select('id,entity_id,entity_type,action,created_at,metadata').eq('user_id', profileId).in('entity_type',['task','project_subtask','campaign_subtask']).in('action',['weekly_report','checklist_weekly_report']).order('created_at', { ascending: false }).order('id',{ascending:false})),
        readWorkspaceTasks(),
      ]);
      const taskMap=new Map(tasks.map(task=>[task.id,task]));
      setLogs(data.map(row=>{
        const parent=taskKey(row.entity_type,row.entity_id);
        const key=row.metadata?.checklist_item_id?checklistTaskKey(parent,row.metadata.checklist_item_id):parent;
        const task=taskMap.get(key);
        return {...row,taskTitle:task?.title||row.metadata?.task_title||'Task đã bị xoá',taskRef:task?.task_ref};
      }));
    } catch { toast.error('Không thể tải lịch sử report'); }
    setLoading(false);
  }, [profileId]);

  const loadDeletedLogs = useCallback(async () => {
    if (!profileId) return;
    setDeletedLoading(true);
    const { data, error } = await supabase.from('activity_log').select('id,entity_id,entity_type,created_at,metadata').eq('user_id', profileId).eq('action', 'task_deleted').order('created_at', { ascending: false });
    if (error) { setDeletedLoading(false); return toast.error('Không thể tải log task đã xóa'); }
    setDeletedLogs((data || []) as DeletedTaskLog[]);
    setDeletedLoading(false);
  }, [profileId]);

  const loadArchivedProjects = useCallback(async () => {
    setProjectsLoading(true);
    const { data, error } = await supabase.from('projects').select('id,name,status,description').in('status', ['archived', 'deleted']).order('created_at', { ascending: false });
    if (error) { setProjectsLoading(false); return toast.error('Không thể tải Projects đã ẩn/xóa'); }
    setArchivedProjects((data || []) as ArchivedProject[]);
    setProjectsLoading(false);
  }, []);

  useEffect(() => { if (isOpen) { void loadLogs(); void loadDeletedLogs(); void loadArchivedProjects(); } }, [isOpen, loadLogs, loadDeletedLogs, loadArchivedProjects]);

  const restoreProject = async (project: ArchivedProject) => {
    const { error } = await supabase.from('projects').update({ status: 'active' }).eq('id', project.id);
    if (error) return toast.error('Không thể khôi phục Project');
    setArchivedProjects(items => items.filter(item => item.id !== project.id));
    window.dispatchEvent(new Event('projects:changed'));
    toast.success('Đã khôi phục Project');
  };
  const latestIds = useMemo(() => {
    const keys = new Set<string>();
    return new Set(logs.filter(log => {
      const key = reportKey(log);
      if (keys.has(key)) return false;
      keys.add(key);
      return true;
    }).map(log => log.id));
  }, [logs]);
  const visibleLogs = showOlder ? logs : logs.filter(log => latestIds.has(log.id));
  const olderCount = logs.length - latestIds.size;

  const startEditing = (log: ReportLog) => {
    setEditingId(log.id);
    setBody(log.metadata?.body || '');
    setImageUrl(log.metadata?.image_url || '');
  };

  const save = async (log: ReportLog) => {
    if (!body.trim() && !log.metadata?.unchanged) return toast.error('Nội dung report không được để trống');
    if (!profileId || !latestIds.has(log.id)) return;
    const { error } = await supabase.from('activity_log').insert({
      workspace_id: workspaceId,
      user_id: profileId,
      action: log.action || 'weekly_report',
      entity_type: log.entity_type || 'task',
      entity_id: log.entity_id,
      metadata: { ...log.metadata, body: body.trim(), image_url: imageUrl.trim() || null },
    });
    if (error) return toast.error('Không thể cập nhật report');
    void notifyTaskParticipants({ id: taskKey(log.entity_type,log.entity_id), title: log.taskTitle, task_ref: log.taskRef }, { id: profileId, name: profile?.name, department_id: profile?.department_id }, 'weekly_report');
    toast.success('Đã cập nhật report');
    setEditingId(null);
    await loadLogs();
  };

  if (!isOpen) return null;
  const panel = <div data-modal-surface={variant !== 'inline' ? 'true' : undefined} onClick={variant !== 'inline' ? (event => event.stopPropagation()) : undefined} className={`flex w-full min-w-0 flex-col overflow-hidden rounded-2xl ${variant === 'inline' ? 'card-hub min-h-[360px] max-h-[min(75vh,820px)] shadow-sm' : 'modal-liquid-glass border border-white/95 dark:border-slate-700/80 max-h-[85vh] max-w-3xl shadow-xl'}`}>
      <header className="flex items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-slate-700"><div><p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Log</p><h2 className="flex items-center gap-2 text-lg font-bold text-gray-900 dark:text-white"><History className="h-5 w-5 text-primary" />Lịch sử hoạt động</h2></div>{variant === 'modal' && <button aria-label="Đóng lịch sử hoạt động" onClick={onClose} className="rounded-xl p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-700"><X className="h-5 w-5" /></button>}</header>
      <main className="custom-scrollbar flex-1 space-y-3 overflow-y-auto p-5 md:p-6"><div className="flex flex-wrap gap-2"><button type="button" onClick={() => setActiveLogTab('reports')} className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeLogTab === 'reports' ? 'bg-primary text-white' : 'border border-gray-200 text-gray-600 dark:border-slate-700 dark:text-slate-300'}`}>Weekly reports</button><button type="button" onClick={() => setActiveLogTab('deletedTasks')} className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeLogTab === 'deletedTasks' ? 'bg-primary text-white' : 'border border-gray-200 text-gray-600 dark:border-slate-700 dark:text-slate-300'}`}>Task đã xóa ({deletedLogs.length})</button><button type="button" onClick={() => setActiveLogTab('projects')} className={`rounded-xl px-3 py-2 text-xs font-semibold ${activeLogTab === 'projects' ? 'bg-primary text-white' : 'border border-gray-200 text-gray-600 dark:border-slate-700 dark:text-slate-300'}`}>Project đã ẩn/xóa ({archivedProjects.length})</button></div>{activeLogTab === 'deletedTasks' ? (deletedLoading ? <p className="py-10 text-center text-sm text-gray-500">Đang tải log…</p> : deletedLogs.length ? deletedLogs.map(log => <article key={log.id} className="rounded-xl border border-gray-100 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/30"><p className="text-sm font-bold text-gray-900 dark:text-white"><FileText className="mr-1 inline h-4 w-4 text-red-500" />{log.metadata?.task_title || 'Task đã xóa'}</p><p className="mt-1 text-xs text-gray-500">{log.metadata?.parent_type === 'campaign' ? 'Campaign' : log.metadata?.parent_type === 'project' ? 'Project' : 'Task cá nhân'}{log.metadata?.parent_name ? ` · ${log.metadata.parent_name}` : ''} · {new Date(log.created_at).toLocaleString('vi-VN')}</p><p className="mt-2 text-xs font-semibold text-red-600">Đã chuyển vào thùng rác</p></article>) : <p className="py-12 text-center text-sm text-gray-500">Chưa có task nào được xóa kể từ khi bật lịch sử hoạt động.</p>) : activeLogTab === 'projects' ? (projectsLoading ? <p className="py-10 text-center text-sm text-gray-500">Đang tải Projects…</p> : archivedProjects.length ? archivedProjects.map(project => <article key={project.id} className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/30"><div className="min-w-0"><p className="truncate text-sm font-bold text-gray-900 dark:text-white"><FolderKanban className="mr-1 inline h-4 w-4 text-primary" />{project.name}</p><p className="mt-1 text-xs text-gray-500">{project.status === 'archived' ? 'Đã ẩn' : 'Đã xóa'}{project.description ? ` · ${project.description}` : ''}</p></div>{(profile?.role === 'admin' || profile?.role === 'manager' || profile?.employment_level === 'Leader') && <button type="button" onClick={() => void restoreProject(project)} className="shrink-0 rounded-lg px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/30" title="Khôi phục Project"><RefreshCcw className="mr-1 inline h-3.5 w-3.5" />Khôi phục</button>}</article>) : <p className="py-12 text-center text-sm text-gray-500">Không có Project nào đang ẩn hoặc đã xóa.</p>) : <>{olderCount > 0 && <button type="button" onClick={() => setShowOlder(value => !value)} className="rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/5 dark:border-slate-700">{showOlder ? 'Ẩn' : 'Xem'} {olderCount} phiên bản cũ</button>}{loading ? <p className="py-10 text-center text-sm text-gray-500">Đang tải history report…</p> : visibleLogs.map(log => { const editing = editingId === log.id; const latest = latestIds.has(log.id); return <article key={log.id} className="rounded-xl border border-gray-100 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/30"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-bold text-gray-900 dark:text-white"><FileText className="mr-1 inline h-4 w-4 text-primary" />{log.taskTitle}</p><p className="mt-1 text-xs text-gray-500">{log.taskRef || 'Task'} · <CalendarDays className="mx-1 inline h-3.5 w-3.5" />{dateLabel(log.metadata?.week_start)} – {dateLabel(log.metadata?.week_end)} · {latest ? 'Bản mới nhất' : 'Phiên bản cũ'}</p></div>{latest && !editing && <button onClick={() => startEditing(log)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/5"><Edit3 className="mr-1 inline h-3.5 w-3.5" />Chỉnh sửa</button>}</div>{editing ? <div className="mt-3 space-y-2"><label className="block text-xs font-semibold text-gray-600">{log.metadata?.unchanged ? 'Ghi chú (tùy chọn)' : 'Kết quả tuần này'}<textarea value={body} onChange={event => setBody(event.target.value)} rows={4} className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white p-3 text-sm font-normal outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-800" /></label><input value={imageUrl} onChange={event => setImageUrl(event.target.value)} placeholder="Dán link hình report…" className="w-full rounded-xl border border-gray-200 bg-white p-3 text-sm outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-800" /><div className="flex justify-end gap-2"><button onClick={() => setEditingId(null)} className="rounded-xl px-3 py-2 text-xs font-semibold text-gray-500 hover:bg-gray-100">Hủy</button><button onClick={() => void save(log)} className="rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white"><Save className="mr-1 inline h-3.5 w-3.5" />Lưu thay đổi</button></div></div> : <><p className="mt-3 text-xs font-semibold text-gray-500">{log.metadata?.unchanged ? 'Không thay đổi' : 'Có cập nhật'} · {new Date(log.created_at).toLocaleString('vi-VN')}</p>{log.metadata?.body && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-600 dark:text-gray-300">{log.metadata.body}</p>}{log.metadata?.blocker && <p className="mt-2 text-sm text-gray-600 dark:text-gray-300"><b>Vướng mắc: </b>{log.metadata.blocker}</p>}{log.metadata?.next_step && <p className="mt-2 text-sm text-gray-600 dark:text-gray-300"><b>Việc tiếp theo: </b>{log.metadata.next_step}</p>}{log.metadata?.image_url && <a href={log.metadata.image_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center text-xs font-semibold text-primary hover:underline"><ImagePlus className="mr-1 h-3.5 w-3.5" />Mở hình report</a>}</>}</article>})}{!loading && logs.length === 0 && <div className="py-12 text-center text-sm text-gray-500">Chưa có report nào được lưu.</div>}</>}</main>
    </div>;
  return variant === 'inline' ? panel : (typeof document !== 'undefined' ? createPortal(<div role="dialog" aria-modal="true" onClick={onClose} className="fixed inset-0 z-[10050] grid place-items-center bg-slate-950/45 dark:bg-black/75 p-4 backdrop-blur-sm">{panel}</div>, document.body) : null);
};
