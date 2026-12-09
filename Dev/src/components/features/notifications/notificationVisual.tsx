import type {CSSProperties,ReactNode} from 'react';
import {AtSign,Bell,CheckSquare,FolderKanban,Megaphone,MessageSquare} from '../../common/icons';
import {useWorkspaceDirectory} from '../../../hooks/useWorkspaceData';
import type {NotificationItem} from '../../../store/notificationStore';
import type {DetailChip,DetailChipTone} from '../../../lib/activityDetailFormatter';
import '../../../styles/notification-popup.css';

// Track colors match the Profile calendar filters: Task blue, Project violet, Campaign amber, Internal violet, Update sky.
export const TONES={task:{label:'Task',rgb:'37,99,235'},project:{label:'Project',rgb:'124,58,237'},campaign:{label:'Campaign',rgb:'217,119,6'},internal:{label:'Nội bộ',rgb:'139,92,246'},other:{label:'Thông báo',rgb:'37,99,235'},update:{label:'Bản mới',rgb:'14,165,233'}};
export type Tone=keyof typeof TONES;
export const toneOf=(n:Pick<NotificationItem,'entity_type'>):Tone=>{
 const k=n.entity_type||'';
 if(k==='task')return 'task';
 if(k==='project'||k==='project_subtask')return 'project';
 if(k==='campaign'||k==='campaign_subtask')return 'campaign';
 if(k==='internal'||k==='weekly_report')return 'internal';
 return 'other';
};
export const toneStyle=(n:Pick<NotificationItem,'entity_type'>):CSSProperties=>({['--tone' as string]:TONES[toneOf(n)].rgb});
export const formatNotificationTimestamp=(value:string,_lang:'vi'|'en'='vi')=>{
 const date=new Date(value);
 return Number.isNaN(date.getTime())?'':date.toLocaleString('vi-VN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
};

// PIC = leading person name of "<Name> đã/giao/nhắc …". "đã" is non-ASCII so \b cannot be used.
const PIC=/^(.+?)(?=\s(?:đã|giao|nhắc)(?:\s|$))/;
export const picName=(message:string)=>message.match(PIC)?.[1]||null;
// Bold the PIC (real staff only) with strong contrast.
export function PicText({message,metadata}:{message:string;metadata?:NotificationItem['metadata']}):ReactNode{
 const name=picName(message),{known}=usePic(name,metadata);
 if(!name||!known)return <>{message}</>;
 return <><b className="notif-pic">{name}</b>{message.slice(name.length)}</>;
}

// Prefer the server event's stable actor identity; legacy messages use the shared directory.
function usePic(name:string|null,metadata?:NotificationItem['metadata']){
 const actor=metadata?.origin==='dashboard:v2'?metadata:null;
 const directory=useWorkspaceDirectory(Boolean(name&&!actor));
 const matches=name?(directory.data?.users||[]).filter(user=>user.name.trim().toLowerCase()===name.trim().toLowerCase()):[];
 const known=Boolean(name&&(actor?.actor_name===name||matches.length===1));
 return {known,src:known?(actor?.actor_avatar_url||matches[0]?.avatar_url||null):null};
}

function resolveNotificationBadgeIcon(entityType?:string|null,isMention=false){
 if(isMention)return AtSign;
 if(entityType==='project'||entityType==='project_subtask')return FolderKanban;
 if(entityType==='campaign'||entityType==='campaign_subtask')return Megaphone;
 if(entityType==='task')return CheckSquare;
 if(entityType&&(entityType.includes('chat')||entityType.includes('comment')))return MessageSquare;
 return Bell;
}

// Left slot: PIC avatar ringed and glowing in the track color, with a small function badge. Falls back to the function icon.
export function NotificationIcon({dim=false,message='',metadata,entityType,isMention=false}:{dim?:boolean;message?:string;metadata?:NotificationItem['metadata'];entityType?:string|null;isMention?:boolean;}){
 const name=picName(message),{known,src}=usePic(name,metadata);
 const isReadCls=dim?' is-read':'';
 const BadgeIcon=resolveNotificationBadgeIcon(entityType,isMention);
 if(!name||!known){
  return (
   <span className={`notif-icon notif-icon-standalone grid place-items-center h-10 w-10 shrink-0 rounded-full${isReadCls}`}>
    <BadgeIcon size={18}/>
   </span>
  );
 }
 return (
  <span className="notif-avatar-wrap">
   <span className={`notif-avatar grid place-items-center h-10 w-10 shrink-0 rounded-full${isReadCls}`}>
    {src ? (
     <img src={src} alt={name} className="h-full w-full rounded-full object-cover"/>
    ) : (
     <span className="notif-avatar-initial">{name.charAt(0).toUpperCase()}</span>
    )}
   </span>
   <span className="notif-badge"><BadgeIcon size={9}/></span>
  </span>
 );
}

const DETAIL_CHIP_CLASSES:Record<DetailChipTone,string>={
 emerald:'bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60',
 blue:'bg-blue-50/90 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-800/60',
 amber:'bg-amber-50/90 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60',
 rose:'bg-rose-50/90 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/60',
 violet:'bg-violet-50/90 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200/80 dark:border-violet-800/60',
 slate:'bg-slate-100/90 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/70',
};

export function NotificationDetailMeta({
 detail,
}:{
 detail:{
  taskRef?:string|null;
  parentLabel?:string|null;
  chips:DetailChip[];
  excerpt?:string|null;
 };
}){
 const hasContext=Boolean(detail.taskRef||detail.parentLabel);
 const hasExcerpt=Boolean(detail.excerpt);
 const hasChips=detail.chips.length>0;
 if(!hasContext&&!hasExcerpt&&!hasChips)return null;

 return (
  <div className="mt-1 grid grid-cols-1 gap-1 min-w-0">
   {hasContext&&(
    <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0 text-[10px] text-slate-500 dark:text-slate-400">
     {detail.taskRef&&(
      <span className="px-1 py-px rounded-[4px] bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 font-mono text-[9.5px] font-bold shrink-0">
       {detail.taskRef}
      </span>
     )}
     {detail.parentLabel&&(
      <span className="truncate min-w-0">{detail.parentLabel}</span>
     )}
    </div>
   )}
   {hasExcerpt&&(
    <p className="text-[10.5px] italic text-slate-600 dark:text-slate-300 line-clamp-2 leading-snug">
     {detail.excerpt}
    </p>
   )}
   {hasChips&&(
    <div className="block leading-relaxed">
     {detail.chips.map((chip,idx)=>(
      <span
       key={`${chip.label}-${idx}`}
       className={`inline-grid grid-flow-col auto-cols-max items-center mr-1 mb-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-[5px] border leading-tight ${DETAIL_CHIP_CLASSES[chip.tone]}`}
      >
       {chip.label}: {chip.from?`${chip.from} → `:''}{chip.to}
      </span>
     ))}
    </div>
   )}
  </div>
 );
}
