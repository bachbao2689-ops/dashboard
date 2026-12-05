import { useTaskDetailVisibility } from '../../../hooks/useTaskDetailVisibility';
import {useTrackingAvailability} from '../../../hooks/useTrackingAvailability';
import { WeeklyReportPreview } from './WeeklyReportPreview';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, CalendarDays, ChevronDown, ExternalLink, ImagePlus, Layers3, Send, X, CheckSquare , } from '../../common/icons';
import toast from 'react-hot-toast';
import { supabase } from '../../../services/supabase';
import {readWeeklyReports,saveWeeklyReports,weeklyUserActivity} from '../../../services/weeklyReports';
import {readAll} from '../../../services/workspaceTasks';
import {useWorkspaceRealtime} from '../../../hooks/useWorkspaceRealtime';
import { notifyTaskParticipants } from '../../../services/taskNotifications';
import { useAuthStore } from '../../../store/authStore';
import type { WeekSelection } from '../../../lib/weeklyReport';
import { displayDate } from '../../../lib/workflowHub';

export type WeeklyReportTask = {
  id: string;
  task_ref?: string | null;
  title: string;
  status?: string | null;
  description?: string | null;
  project?: { id?: string; name?: string | null } | null;
  created_at?: string | null;
  updated_at?: string | null;
  completed_at?: string | null;
  workflow_status?: string | null;
  assignee_id?: string;
  campaign?: {id?:string;name?:string|null}|null;
  due_date?: string | null;
};
export type ReportReference = { id: string; name: string; status?: string | null; description?: string | null; kind: 'project' | 'campaign' };
type ReportMetadata = {
  body?: string;
  blocker?: string | null;
  next_step?: string | null;
  image_url?: string | null;
  unchanged?: boolean;
  week_start?: string;
  week_end?: string;
};
type ReportRow = { id: string; entity_id: string; created_at: string; metadata?: ReportMetadata | null };
type ReportMode = 'progress' | 'unchanged';
type ReportTab = 'pending' | 'reported';

interface WeeklyReportDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  ownerName: string;
  userId?: number | null;
  canEdit?: boolean;
  weekStart: string;
  weekEnd: string;
  weekSelection?: WeekSelection;
  onWeekSelectionChange?: (selection: WeekSelection) => void;
  tasks: WeeklyReportTask[];
  references?: ReportReference[];
  onOpenTask?: (taskId: string) => void;
  onRemindTask?: (task: WeeklyReportTask) => void;
  onRemindMember?: () => void;
  onReportSaved?: () => void;
  reminding?: boolean;
  variant?: 'drawer' | 'inline';
  showWeekSelection?: boolean;
  showHeader?: boolean;
}

const dateLabel = (date: string) => displayDate(date);

export const WeeklyReportDrawer: React.FC<WeeklyReportDrawerProps> = ({
  isOpen, onClose, ownerName, userId, canEdit = false, weekStart, weekEnd,
  weekSelection, onWeekSelectionChange, tasks, references = [], onOpenTask,
  onRemindTask, onRemindMember, onReportSaved, reminding = false, variant = 'drawer', showWeekSelection = true, showHeader = true,
}) => {
  useTaskDetailVisibility(isOpen);
  const profile = useAuthStore(state => state.profile);
  const [reports, setReports] = useState<Record<string, ReportRow>>({});
  const [loadingReports, setLoadingReports] = useState(false);
  const [tab, setTab] = useState<ReportTab>('pending');
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
    const [summaryImage, setSummaryImage] = useState<string | null>(null);
  const [selectedTasks, setSelectedTasks] = useState<Set<string>>(new Set());
  const [reportedThisSession, setReportedThisSession] = useState<Set<string>>(new Set());
  const [leftWidth, setLeftWidth] = useState(50);
  const [drawerWidth, setDrawerWidth] = useState(900);
  const [isResizingDrawer, setIsResizingDrawer] = useState(false);

  useEffect(() => {
    if (!isResizingDrawer) return;
    const move = (e: MouseEvent) => setDrawerWidth(Math.max(400, Math.min(window.innerWidth - e.clientX, 1200)));
    const up = () => setIsResizingDrawer(false);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    return () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
  }, [isResizingDrawer]);
  const [isResizing, setIsResizing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isResizing) return;
    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const newWidth = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftWidth(Math.max(30, Math.min(70, newWidth)));
    };
    const handleMouseUp = () => setIsResizing(false);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  const canComplete=useTrackingAvailability();
  const editable=canEdit&&profile?.id===userId;
  const savingLock=useRef(false);
  const [reportError,setReportError]=useState('');
  const removeSummaryImage=async()=>{
    if(!editable||!userId||savingLock.current)return;
    try{await weeklyUserActivity(userId,'weekly_summary_image',weekStart,weekEnd,{image_url:null});setSummaryImage(null);}catch{toast.error('Không thể xóa hình tổng kết.');}
  };
  const submitFinalReport=async()=>{
    if(!editable||!userId||savingLock.current)return;
    if(tasks.some(t=>!reports[t.id]))return toast.error('Hãy cập nhật các công việc còn thiếu report trước khi gửi.');
    savingLock.current=true;setSaving(true);
    try{await weeklyUserActivity(userId,'weekly_report_submitted',weekStart,weekEnd,{task_keys:tasks.map(t=>t.id),reported:tasks.length});toast.success('Đã lưu báo cáo tuần.');onReportSaved?.();}catch{toast.error('Chưa gửi được báo cáo tuần.');}finally{savingLock.current=false;setSaving(false);}
  };

  const summaryUploadRef = useRef<HTMLInputElement>(null);


  const [mode, setMode] = useState<ReportMode | null>(null);
  const [body, setBody] = useState('');
  const [blocker, setBlocker] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [referenceSearch, setReferenceSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const requestId = useRef(0);
  const uploadRef = useRef<HTMLInputElement>(null);

  const loadReports = useCallback(async () => {
    const currentRequest = ++requestId.current;
    if(!isOpen)return;
    setLoadingReports(true);
    try{
      const rows=await readWeeklyReports(tasks.map(t=>t.id),weekStart,weekEnd,userId?[userId]:undefined);
      const images=userId?await readAll(supabase.from('activity_log').select('metadata,created_at').eq('user_id',userId).eq('action','weekly_summary_image').eq('metadata->>week_start',weekStart).eq('metadata->>week_end',weekEnd).order('created_at',{ascending:false}).order('id',{ascending:false})):[];
      if(currentRequest!==requestId.current)return;
      const latest:Record<string,ReportRow>={};rows.forEach(row=>{if(!latest[row.task_key])latest[row.task_key]=row;});setReports(latest);setSummaryImage(images[0]?.metadata?.image_url||null);setReportError('');
    }catch{if(currentRequest===requestId.current)setReportError('Chưa tải được trạng thái report. Vui lòng thử lại.');}
    finally{if(currentRequest===requestId.current)setLoadingReports(false);}
  }, [tasks, userId, weekEnd, weekStart,isOpen]);

  useEffect(() => {
    setReports({});
    setTab('pending');
    setActiveTaskId(null);setSelectedTasks(new Set());setReportedThisSession(new Set());setSummaryImage(null);setReportError('');requestId.current++;
  }, [weekStart, weekEnd, userId]);
  useEffect(() => { if (isOpen) void loadReports(); }, [isOpen, loadReports]);
  useEffect(() => {
    const metadata = activeTaskId ? reports[activeTaskId]?.metadata : null;
    setMode(metadata ? (metadata.unchanged ? 'unchanged' : 'progress') : null);
    setBody(metadata?.body || '');
    setBlocker(metadata?.blocker || '');
    setNextStep(metadata?.next_step || '');
    setImageUrl(metadata?.image_url || '');
    setShowMore(Boolean(metadata?.blocker || metadata?.next_step || metadata?.image_url));
  }, [activeTaskId,weekStart,weekEnd,userId]);

  useWorkspaceRealtime(['activity_log','tasks','project_subtasks','campaign_subtasks'],()=>{if(isOpen)void loadReports();},profile?.id);
  const pendingTasks = useMemo(() => tasks.filter(task => !reports[task.id] || reportedThisSession.has(task.id)), [tasks, reports, reportedThisSession]);
  const reportedTasks = useMemo(() => tasks.filter(task => Boolean(reports[task.id])), [tasks, reports]);
  const visibleTasks = tab === 'pending' ? pendingTasks : reportedTasks;
  // @ts-ignore
  const imageReports = useMemo(() => reportedTasks.flatMap(task => {
    const report = reports[task.id];
    return report?.metadata?.image_url ? [{ task, report }] : [];
  }), [reportedTasks, reports]);
  const reportProgress = tasks.length ? Math.round((reportedTasks.length / tasks.length) * 100) : 0;
  const referenceGroups = useMemo(() => ({
    project: references.filter(item => item.kind === 'project'),
    campaign: references.filter(item => item.kind === 'campaign'),
  }), [references]);
  const visibleReferences = useMemo(() => references.filter(item => item.name.toLocaleLowerCase().includes(referenceSearch.trim().toLocaleLowerCase())), [references, referenceSearch]);
  const selectedTask = tasks.find(task => task.id === activeTaskId);

  const saveReport = async (reportMode: ReportMode, noteOverride?: string) => {
    if(!selectedTask||!userId||!editable||savingLock.current)return;
    const content=(noteOverride??body).trim();if(reportMode==='progress'&&!content)return toast.error('Hãy ghi kết quả của task trong tuần');
    savingLock.current=true;setSaving(true);
    try{
      await saveWeeklyReports([{id:selectedTask.id,metadata:{body:content,blocker:reportMode==='progress'?blocker.trim()||null:null,next_step:reportMode==='progress'?nextStep.trim()||null:null,image_url:reportMode==='progress'?imageUrl.trim()||null:null,unchanged:reportMode==='unchanged'}}],weekStart,weekEnd);
      void notifyTaskParticipants(selectedTask,{id:userId,name:ownerName,department_id:profile?.department_id},'weekly_report').catch(()=>{});
      toast.success('Đã lưu report');onReportSaved?.();setReportedThisSession(prev=>new Set(prev).add(selectedTask.id));await loadReports();
    }catch(e){toast.error(e instanceof Error?e.message:'Không thể lưu weekly report');}
    finally{savingLock.current=false;setSaving(false);}
  };
  const uploadSummaryImage=async(file?:File)=>{
    if(!file||!userId||!editable||savingLock.current)return;
    savingLock.current=true;setSaving(true);
    try{
      const cleanName=file.name.replace(/[^a-zA-Z0-9._-]/g,'-');
      const {data,error}=await supabase.storage.from('attachments').upload(`weekly-reports/${Date.now()}-${cleanName}`,file,{upsert:false});if(error)throw error;
      const url=supabase.storage.from('attachments').getPublicUrl(data.path).data.publicUrl;
      await weeklyUserActivity(userId,'weekly_summary_image',weekStart,weekEnd,{image_url:url});setSummaryImage(url);toast.success('Đã lưu hình tổng kết tuần');
    }catch(e){toast.error(e instanceof Error?e.message:'Không thể lưu hình tổng kết');}
    finally{savingLock.current=false;setSaving(false);}
  };
  const completeAndReport=async(ids:string[])=>{
    if(!editable||!userId||!ids.length||savingLock.current)return;
    savingLock.current=true;setSaving(true);
    try{
      await saveWeeklyReports(ids.map(id=>({id,complete:true,metadata:{body:'Đã hoàn thành',unchanged:false}})),weekStart,weekEnd);
      toast.success(`Đã hoàn thành và lưu report cho ${ids.length} công việc`);onReportSaved?.();setSelectedTasks(new Set());setReportedThisSession(prev=>new Set([...prev,...ids]));await loadReports();
    }catch(e){toast.error(e instanceof Error?e.message:'Chưa lưu được trạng thái và report');}
    finally{savingLock.current=false;setSaving(false);}
  };
  const bulkCompleteTasks=()=>completeAndReport([...selectedTasks].filter(id=>tasks.some(t=>t.id===id)));
  const quickCompleteTask=(id:string)=>completeAndReport([id]);

  const toggleSelectAll = () => {
    if (selectedTasks.size === pendingTasks.length) setSelectedTasks(new Set());
    else setSelectedTasks(new Set(pendingTasks.map(t => t.id)));
  };
  const toggleSelectTask = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(selectedTasks);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedTasks(next);
  };

  const uploadImage = async (file?: File) => {
    if (!file) return;
    setSaving(true);
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-');
    const { data, error } = await supabase.storage.from('attachments').upload(`weekly-reports/${Date.now()}-${cleanName}`, file, { upsert: false });
    setSaving(false);
    if (error || !data) return toast.error('Chưa thể tải ảnh. Bạn có thể dán link ảnh.');
    setImageUrl(supabase.storage.from('attachments').getPublicUrl(data.path).data.publicUrl);
    setShowMore(true);
  };

  if (!isOpen) return null;

  const renderTask = (task: WeeklyReportTask) => {
    const report = reports[task.id];
    const expanded = activeTaskId === task.id;
    return <article key={task.id} className={`overflow-hidden rounded-xl border transition-colors ${expanded ? 'border-primary/30 bg-primary/[0.02]' : 'border-gray-100 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-900/30'}`}>
      <div className={`group grid ${!report && editable ? 'grid-cols-[auto_auto_minmax(0,1fr)]' : 'grid-cols-[auto_minmax(0,1fr)]'} w-full items-center gap-3 p-3 text-left hover:bg-primary/[0.03] relative cursor-pointer`} onClick={() => setActiveTaskId(expanded ? null : task.id)}>
        {!report && editable && <input type="checkbox" checked={selectedTasks.has(task.id)} onClick={(e) => toggleSelectTask(task.id, e)} className="w-4 h-4 rounded border-gray-300 text-primary cursor-pointer" />}
        <ChevronDown size={16} className={`text-gray-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        <span className="min-w-0 pr-24"><b className="block truncate text-sm text-gray-900 dark:text-white">{task.title}</b><span className="mt-1 block truncate text-[11px] text-gray-500">{task.project?.name || 'Task lẻ'} · {(task.status || 'todo').replaceAll('_', ' ')}</span></span>
        <div className="absolute right-3 inline-grid grid-flow-col auto-cols-max items-center gap-2">
          {!report && editable && canComplete && <button onClick={(e) => { e.stopPropagation(); quickCompleteTask(task.id); }} className="opacity-0 group-hover:opacity-100 transition-opacity bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-400 px-2.5 py-1 rounded-md text-[11px] font-bold shadow-sm hover:bg-emerald-200">Hoàn thành</button>}
          <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${report ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400' : 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400'}`}>{report ? (report.metadata?.unchanged ? 'Không thay đổi' : 'Đã report') : 'Chưa report'}</span>
        </div>
      </div>
      {expanded && <div className="space-y-3 border-t border-gray-100 p-3 dark:border-slate-700">
        {editable ? <>
          <div className="inline-grid grid-flow-col auto-cols-max gap-2">
            <button type="button" onClick={() => { if (mode !== 'progress' && report?.metadata?.unchanged) setBody(''); setMode('progress'); }} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${mode === 'progress' ? 'border-primary bg-primary/5 text-primary' : 'border-gray-200 text-gray-600 hover:border-primary/30 dark:border-slate-700 dark:text-gray-300'}`}>Có cập nhật</button>
            <button type="button" disabled={saving} onClick={() => { if (mode !== 'unchanged' && !report?.metadata?.unchanged) setBody(''); setMode('unchanged'); if (!report) void saveReport('unchanged', ''); }} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${mode === 'unchanged' ? 'border-emerald-400 bg-emerald-50 text-emerald-700' : 'border-gray-200 text-gray-600 hover:border-emerald-300 dark:border-slate-700 dark:text-gray-300'}`}>Không thay đổi</button>
          </div>
          {mode === 'progress' && <>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">Kết quả tuần này <span className="text-red-500">*</span><textarea value={body} onChange={event => setBody(event.target.value)} rows={3} placeholder="Đã làm được gì? Tiến độ hiện tại?" className="mt-1.5 w-full resize-y rounded-xl border border-gray-200 bg-white p-3 text-sm font-normal text-gray-900 outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-900 dark:text-white" /></label>
            <button type="button" aria-expanded={showMore} onClick={() => setShowMore(value => !value)} className="inline-grid grid-flow-col auto-cols-max items-center gap-1 text-xs font-semibold text-primary hover:underline">{showMore ? 'Ẩn' : 'Thêm'} vướng mắc, bước tiếp theo và minh chứng <ChevronDown size={14} className={`transition-transform ${showMore ? 'rotate-180' : ''}`} /></button>
            {showMore && <div className="space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-900/40">
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">Vướng mắc / cần hỗ trợ<textarea value={blocker} onChange={event => setBlocker(event.target.value)} rows={2} placeholder="Tùy chọn" className="mt-1.5 w-full resize-y rounded-xl border border-gray-200 bg-white p-2.5 text-sm font-normal outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-800" /></label>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">Việc tiếp theo<textarea value={nextStep} onChange={event => setNextStep(event.target.value)} rows={2} placeholder="Tùy chọn" className="mt-1.5 w-full resize-y rounded-xl border border-gray-200 bg-white p-2.5 text-sm font-normal outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-800" /></label>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">Link minh chứng<input value={imageUrl} onChange={event => setImageUrl(event.target.value)} placeholder="Dán link ảnh hoặc tài liệu" className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white p-2.5 text-sm font-normal outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-800" /></label>
              <input ref={uploadRef} type="file" accept="image/*" className="sr-only" onChange={event => void uploadImage(event.target.files?.[0])} />
              <button type="button" onClick={() => uploadRef.current?.click()} className="inline-grid grid-flow-col auto-cols-max items-center gap-1 rounded-lg border border-primary/20 px-2.5 py-1.5 text-xs font-semibold text-primary"><ImagePlus size={14} />Tải ảnh</button>
            </div>}
            <button type="button" disabled={saving || !body.trim()} onClick={() => void saveReport('progress')} className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50"><Send size={14} />{report ? 'Lưu chỉnh sửa' : 'Lưu report'}</button>
          </>}
          {mode === 'unchanged' && <div className="space-y-2"><label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">Ghi chú (tùy chọn)<textarea value={body} onChange={event => setBody(event.target.value)} rows={2} placeholder="Ví dụ: Đang chờ phản hồi từ đối tác" className="mt-1.5 w-full resize-y rounded-xl border border-gray-200 bg-white p-3 text-sm font-normal outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-900" /></label>{report && <button type="button" disabled={saving || (report.metadata?.unchanged && body.trim() === (report.metadata?.body || ''))} onClick={() => void saveReport('unchanged')} className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Lưu ghi chú</button>}</div>}
          {onOpenTask && <button type="button" onClick={() => onOpenTask(task.id)} className="inline-grid grid-flow-col auto-cols-max items-center gap-1 text-xs font-semibold text-primary hover:underline">Mở task <ExternalLink size={13} /></button>}
        </> : <>
          {report ? <div className="space-y-2 rounded-xl bg-white p-3 text-sm leading-6 text-gray-700 dark:bg-slate-800 dark:text-gray-200"><p className="font-semibold text-gray-900 dark:text-white">{report.metadata?.unchanged ? 'Không thay đổi trong tuần' : 'Kết quả tuần này'}</p>{report.metadata?.body && <p className="whitespace-pre-wrap">{report.metadata.body}</p>}{report.metadata?.blocker && <p><b>Vướng mắc: </b>{report.metadata.blocker}</p>}{report.metadata?.next_step && <p><b>Việc tiếp theo: </b>{report.metadata.next_step}</p>}{report.metadata?.image_url && <div className="space-y-2"><a href={report.metadata.image_url} target="_blank" rel="noreferrer" className="inline-grid grid-flow-col auto-cols-max items-center gap-1 font-semibold text-primary hover:underline"><ImagePlus size={14} />Mở minh chứng</a><a href={report.metadata.image_url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-gray-100 dark:border-slate-700"><img src={report.metadata.image_url} alt={`Minh chứng report: ${task.title}`} loading="lazy" className="max-h-72 w-full bg-slate-50 object-contain dark:bg-slate-900" /></a></div>}</div> : <p className="rounded-xl bg-white p-3 text-sm text-gray-500 dark:bg-slate-800">Task này chưa được report trong tuần.</p>}
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-3">{onOpenTask && <button type="button" onClick={() => onOpenTask(task.id)} className="text-xs font-semibold text-primary hover:underline">Mở task</button>}{!report && onRemindTask && <button type="button" disabled={reminding} onClick={() => onRemindTask(task)} className="inline-grid grid-flow-col auto-cols-max items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50"><BellRing size={14} />Nhắc report task</button>}</div>
        </>}
      </div>}
    </article>;
  };

  const leftColumn = <>
    {showHeader && <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-gray-100 px-5 py-3 dark:border-slate-700 md:px-6 bg-white dark:bg-slate-800 z-10">
      <div className="grid grid-cols-1 min-w-0">
        <h2 className="truncate text-lg font-bold text-gray-900 dark:text-white">{ownerName}</h2>
        <p className="inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-semibold uppercase text-gray-500 tracking-wider mt-0.5"><CalendarDays size={12} />{dateLabel(weekStart)} – {dateLabel(weekEnd)}</p>
      </div>
      
      <div className="grid grid-flow-col auto-cols-max items-center gap-2">
        {showWeekSelection && weekSelection && onWeekSelectionChange && (
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-2 mr-2">
            <div className="inline-grid grid-flow-col auto-cols-max rounded-lg bg-slate-100 p-1 dark:bg-slate-900/50">
              {(['current', 'previous'] as const).map(option => <button key={option} type="button" aria-pressed={weekSelection === option} onClick={() => onWeekSelectionChange(option)} className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${weekSelection === option ? 'bg-white text-primary shadow-sm dark:bg-slate-700 dark:text-white' : 'text-gray-500 hover:text-primary'}`}>{option === 'current' ? 'Tuần này' : 'Tuần trước'}</button>)}
            </div>
            {editable && (
              <>
                <input ref={summaryUploadRef} type="file" accept="image/*" className="sr-only" onChange={event => void uploadSummaryImage(event.target.files?.[0])} />
                <button type="button" onClick={() => summaryUploadRef.current?.click()} className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-gray-200 shadow-sm transition-all"><ImagePlus size={14}/> Thêm Hình</button>
              </>
            )}
          </div>
        )}
        
        {onRemindMember && pendingTasks.length > 0 && <button type="button" disabled={reminding || loadingReports} onClick={onRemindMember} className="inline-grid grid-flow-col auto-cols-max items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50"><BellRing size={14} />Nhắc PIC</button>}
        
        {variant !== 'inline' && <button type="button" aria-label="Đóng báo cáo" onClick={onClose} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-700"><X size={19} /></button>}
      </div>
    </header>}
    <main className="min-h-0 custom-scrollbar space-y-5 overflow-y-auto p-5 md:p-6">
      {reportError && <p role="alert">{reportError}</p>}

      <section className="rounded-xl border border-blue-100 bg-blue-50/50 p-4 dark:border-blue-900/40 dark:bg-blue-950/20"><div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Tiến độ report</p><p className="mt-1 text-sm font-bold text-gray-900 dark:text-white">{loadingReports ? 'Đang tải…' : `${reportedTasks.length}/${tasks.length} task đã cập nhật`}</p></div><span className="text-lg font-bold text-primary">{reportProgress}%</span></div><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-blue-100 dark:bg-slate-700"><div style={{ '--bar-w': `${reportProgress}%` } as React.CSSProperties} className="h-full w-[var(--bar-w)] rounded-full bg-primary transition-all" /></div></section>
      {!editable && variant === 'inline' && imageReports.length > 0 && <section className="space-y-3"><h3 className="text-sm font-bold text-gray-900 dark:text-white">Hình ảnh report của PIC</h3><div className="grid grid-cols-1 gap-3 xl:grid-cols-2">{imageReports.map(({ task, report }) => <a key={report.id} href={report.metadata?.image_url || '#'} target="_blank" rel="noreferrer" className="group overflow-hidden rounded-xl border border-gray-100 bg-white transition-colors hover:border-primary/30 dark:border-slate-700 dark:bg-slate-800"><img src={report.metadata?.image_url || ''} alt={`Minh chứng report: ${task.title}`} loading="lazy" className="h-44 w-full bg-slate-50 object-contain dark:bg-slate-900" /><span className="block truncate px-3 py-2 text-xs font-semibold text-gray-700 group-hover:text-primary dark:text-gray-200">{task.title}</span></a>)}</div></section>}
      <section>
        <div className="mb-3 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-900/50"><button type="button" aria-pressed={tab === 'pending'} onClick={() => { setTab('pending'); setActiveTaskId(null); }} className={`rounded-lg px-2 py-2 text-xs font-semibold ${tab === 'pending' ? 'bg-white text-primary shadow-sm dark:bg-slate-700 dark:text-white' : 'text-gray-500'}`}>Cần cập nhật ({pendingTasks.length})</button><button type="button" aria-pressed={tab === 'reported'} onClick={() => { setTab('reported'); setActiveTaskId(null); }} className={`rounded-lg px-2 py-2 text-xs font-semibold ${tab === 'reported' ? 'bg-white text-primary shadow-sm dark:bg-slate-700 dark:text-white' : 'text-gray-500'}`}>Đã cập nhật ({reportedTasks.length})</button></div>
        
        {tab === 'pending' && editable && canComplete && pendingTasks.length > 0 && (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center bg-blue-50/50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-900/50 rounded-xl p-2 mb-3">
            <label className="inline-grid grid-flow-col auto-cols-max items-center gap-2 px-2 text-xs font-semibold text-gray-700 dark:text-gray-200 cursor-pointer">
              <input type="checkbox" checked={selectedTasks.size === pendingTasks.length} onChange={toggleSelectAll} className="w-4 h-4 rounded border-gray-300 text-primary cursor-pointer" />
              Chọn tất cả
            </label>
            {selectedTasks.size > 0 && (
              <button type="button" onClick={bulkCompleteTasks} disabled={saving} className="bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-sm transition-all disabled:opacity-50 inline-grid grid-flow-col auto-cols-max items-center gap-1">
                <CheckSquare size={14}/> Hoàn thành {selectedTasks.size} task
              </button>
            )}
          </div>
        )}

        <div className="space-y-2">{loadingReports ? <p className="rounded-xl p-5 text-center text-sm text-gray-500">Đang tải task report…</p> : visibleTasks.length ? visibleTasks.map(renderTask) : <p className="rounded-xl border border-dashed border-gray-200 p-5 text-center text-sm text-gray-500 dark:border-slate-700">{tasks.length === 0 ? 'Không có task cần report trong tuần này.' : tab === 'pending' ? 'Đã cập nhật đủ task trong tuần.' : 'Chưa có task nào được cập nhật.'}</p>}</div>
      </section>
      <section className="overflow-hidden rounded-xl border border-gray-100 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-900/30"><button type="button" aria-expanded={referenceOpen} onClick={() => setReferenceOpen(value => !value)} className="grid grid-cols-[minmax(0,1fr)_auto] w-full items-center gap-3 p-3 text-left"><span className="inline-grid grid-flow-col auto-cols-max items-center gap-2 text-sm font-semibold text-gray-800 dark:text-white"><Layers3 size={16} className="text-primary" />Projects/Campaigns <span className="text-xs font-medium text-gray-400">{referenceGroups.project.length}/{referenceGroups.campaign.length}</span></span><ChevronDown size={16} className={`text-gray-400 transition-transform ${referenceOpen ? 'rotate-180' : ''}`} /></button>{referenceOpen && <div className="space-y-2 border-t border-gray-100 p-3 dark:border-slate-700"><p className="text-xs text-gray-500">Danh sách tham chiếu, không cần report lại tại đây.</p><input type="search" value={referenceSearch} onChange={event => setReferenceSearch(event.target.value)} placeholder="Tìm Project hoặc Campaign..." className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-800" /><div className="max-h-56 space-y-1 overflow-y-auto">{visibleReferences.map(item => <div key={`${item.kind}-${item.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg bg-white px-3 py-2 text-xs dark:bg-slate-800"><span className="min-w-0 truncate font-medium text-gray-700 dark:text-gray-200">{item.name}</span><span className="text-gray-400">{item.kind === 'project' ? 'Project' : 'Campaign'} · {item.status || 'active'}</span></div>)}{visibleReferences.length === 0 && <p className="py-3 text-center text-xs text-gray-500">Không có mục phù hợp.</p>}</div></div>}</section>
    </main>
  </>;

  const rightColumn = (
    <WeeklyReportPreview
      weekStart={weekStart}
      weekEnd={weekEnd}
      reportProgress={reportProgress}
      reportedTasks={reportedTasks}
      totalTasks={tasks.length}
      summaryImage={summaryImage}
      reports={reports}
      onRemoveSummaryImage={editable?removeSummaryImage:undefined}
      onSubmitReport={editable?submitFinalReport:undefined}
      onClose={onClose}
      onEditTask={(taskId) => {
        setActiveTaskId(taskId);
        const el = document.getElementById(`task-item-${taskId}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }}
    />
  );

  const content = (
    <div
      ref={containerRef}
      style={{ '--wr-left-w': `${leftWidth}%` } as React.CSSProperties}
      className={`grid grid-cols-1 lg:grid-cols-[var(--wr-left-w,50%)_auto_minmax(0,1fr)] h-full w-full min-h-0 ${isResizing ? 'select-none pointer-events-none' : ''}`}
    >
      <div className={`min-w-0 h-full grid grid-rows-[auto_minmax(0,1fr)] min-h-0 ${isResizing ? 'pointer-events-auto' : ''}`}>{leftColumn}</div>
      <div 
        onMouseDown={() => setIsResizing(true)}
        className="hidden lg:grid h-full w-1.5 cursor-col-resize hover:bg-primary/50 bg-gray-100 dark:bg-slate-700 transition-colors z-20 pointer-events-auto"
      />
      <div className={`hidden lg:grid min-w-0 h-full grid-rows-[minmax(0,1fr)] min-h-0 ${isResizing ? 'pointer-events-auto' : ''}`}>{rightColumn}</div>
    </div>
  );


  if (variant === 'inline') return showHeader
    ? <section className="mt-5 h-[calc(100vh-80px)] min-h-[700px] grid grid-rows-[minmax(0,1fr)] overflow-hidden rounded-xl border border-gray-100 bg-white dark:border-slate-700 dark:bg-slate-800 shadow-sm">{content}</section>
    : <div className="h-[calc(100vh-80px)] min-h-[700px] grid grid-rows-[minmax(0,1fr)] overflow-hidden">{content}</div>;
    return (
    <>
      <button type="button" aria-label="Đóng báo cáo" onClick={onClose} className="fixed inset-0 z-[105] cursor-default bg-slate-900/30 dark:bg-slate-900/60 backdrop-blur-xs transition-opacity" />
      <aside 
        style={{ '--panel-width': `${drawerWidth}px` } as React.CSSProperties}
        className={`dashboard-detail-drawer opacity-100 bg-white dark:bg-slate-800 shrink-0 w-full max-w-full xl:max-w-[calc(100vw-32px)] xl:w-[var(--panel-width)] xl:max-w-[min(var(--panel-width),75vw)] border border-primary/20 shadow-drawer-task z-[110] drawer-slide-in ${!isResizingDrawer ? 'transition-[width] duration-300' : ''}`}
      >
        <div onMouseDown={() => setIsResizingDrawer(true)} className="hidden xl:block absolute left-0 inset-y-0 w-2 -translate-x-1/2 cursor-col-resize z-[120]" />
        {content}
      </aside>
    </>
  );
};
