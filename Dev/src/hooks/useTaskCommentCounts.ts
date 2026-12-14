import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from '../services/supabase';
import {commentTarget} from '../services/taskComments';
import {useWorkspaceRealtime} from './useWorkspaceRealtime';
import {getKnownServerEpoch} from '../lib/workspaceEpoch';

type CommentCount={count:number;lastAt:string|null};
const STORAGE_PREFIX='kcoffee_ws_cache_v1:comment_counts:';
const memoryCache=new Map<string,{epoch:number|null;counts:Record<string,CommentCount>}>();

function readCache(actorId:number,epoch:number|null):Record<string,CommentCount>{
 const key=String(actorId);
 const mem=memoryCache.get(key);
 if(mem&&((epoch!==null&&mem.epoch===epoch)||(epoch===null&&mem.epoch===null)))return mem.counts;
 try{
  if(typeof window!=='undefined'&&window.localStorage){
   const raw=window.localStorage.getItem(STORAGE_PREFIX+key);
   if(raw){
    const parsed=JSON.parse(raw) as {epoch?:number|null;counts?:Record<string,CommentCount>};
    if(parsed?.counts&&((epoch!==null&&parsed.epoch===epoch)||(epoch===null&&parsed.epoch===null))){
     memoryCache.set(key,{epoch,counts:parsed.counts});
     return parsed.counts;
    }
   }
  }
 }catch{}
 const empty:Record<string,CommentCount>={};
 memoryCache.set(key,{epoch,counts:empty});
 return empty;
}

function writeCache(actorId:number,epoch:number|null,counts:Record<string,CommentCount>){
 const key=String(actorId);
 memoryCache.set(key,{epoch,counts});
 try{
  if(typeof window!=='undefined'&&window.localStorage){
   window.localStorage.setItem(STORAGE_PREFIX+key,JSON.stringify({epoch,counts}));
  }
 }catch{}
}

function clearCache(actorId?:number){
 if(actorId==null){memoryCache.clear();return;}
 const key=String(actorId);
 memoryCache.delete(key);
 try{if(typeof window!=='undefined'&&window.localStorage)window.localStorage.removeItem(STORAGE_PREFIX+key);}catch{}
}

export function useTaskCommentCounts(ids:string[],actorId?:number) {
  const key=[...new Set(ids)].sort().join(',');
  const current=useRef('');current.current=`${actorId}:${key}`;
  const [state,setState]=useState<{key:string;counts:Record<string,CommentCount>;error:boolean}>({key:'',counts:{},error:false});
  const request=useRef(0);
  const refresh=useCallback(async(force=false)=>{
    const scope=`${actorId}:${key}`,token=++request.current;
    const keys=key?key.split(','):[];
    if(!actorId||!keys.length){setState({key:scope,counts:{},error:false});return;}
    const ep=getKnownServerEpoch();
    if(force)clearCache(actorId);
    const cachedMap=readCache(actorId,ep);
    const missing=force?keys:keys.filter(id=>!(id in cachedMap));
    if(!missing.length){
      const picked:Record<string,CommentCount>={};
      for(const id of keys)picked[id]=cachedMap[id];
      if(current.current===scope&&request.current===token)setState({key:scope,counts:picked,error:false});
      return;
    }
    try {
      const nextCache:Record<string,CommentCount>={...cachedMap};
      for(let offset=0;offset<missing.length;offset+=200){
        const slice=missing.slice(offset,offset+200);
        const batch=slice.map(commentTarget);
        const {data,error}=await supabase.rpc('workflow_task_comment_counts',{
          p_tasks:batch.filter(t=>t.kind==='task').map(t=>t.id),
          p_project_subtasks:batch.filter(t=>t.kind==='project_subtask').map(t=>t.id),
          p_campaign_subtasks:batch.filter(t=>t.kind==='campaign_subtask').map(t=>t.id)
        });
        if(error)throw error;
        for(const id of slice)nextCache[id]={count:0,lastAt:null};
        for(const row of data||[])nextCache[row.task_key]={count:Number(row.comment_count),lastAt:row.last_comment_at};
      }
      writeCache(actorId,getKnownServerEpoch(),nextCache);
      const picked:Record<string,CommentCount>={};
      for(const id of keys)picked[id]=nextCache[id]||{count:0,lastAt:null};
      if(current.current===scope&&request.current===token)setState({key:scope,counts:picked,error:false});
    }catch{if(current.current===scope&&request.current===token)setState({key:scope,counts:{},error:true});}
  },[key,actorId]);
  useEffect(()=>{void refresh(false);const changed=()=>void refresh(true);window.addEventListener('task-comments:changed',changed);return()=>{request.current++;window.removeEventListener('task-comments:changed',changed);};},[refresh]);
  useWorkspaceRealtime(['comments','activity_log'],()=>void refresh(true),actorId);
  return {counts:state.key===current.current?state.counts:{},error:state.key===current.current&&state.error};
}
