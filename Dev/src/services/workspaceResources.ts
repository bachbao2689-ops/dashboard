import {createSharedResource} from '../lib/sharedResource';
import {supabase} from './supabase';
import {readAll,readWorkspaceTasks} from './workspaceTasks';
import {useAuthStore} from '../store/authStore';
import {retainWorkspaceRealtime,type WorkspaceChange} from './workspaceRealtime';
import type {HubTrack} from '../lib/workflowHub';
import {workspaceChangeRelevant} from '../lib/workspaceInvalidation';

export const workspaceScope=()=>{const {user,profile,scopeRevision}=useAuthStore.getState();return JSON.stringify([user?.id,profile?.id,profile?.role,profile?.employment_level,profile?.department_id,profile?.is_active,scopeRevision]);};
function scopedResource<T>(load:()=>Promise<T>,tables:string[],ttl=15000,filter?:(change:WorkspaceChange)=>boolean){
 const resource=createSharedResource<T>(async key=>{
  if(key!==workspaceScope())throw new Error('Phiên làm việc đã thay đổi.');
  const result=await load();if(key!==workspaceScope())throw new Error('Phiên làm việc đã thay đổi.');return result;
 },ttl);
 const bindings=new Map<string,{count:number;release:()=>void}>();
 return {...resource,subscribe:(key:string,listener:()=>void)=>{
  let binding=bindings.get(key);
  if(!binding){const actor=useAuthStore.getState().profile?.id;binding={count:0,release:actor?retainWorkspaceRealtime(actor,tables,change=>{if(key===workspaceScope())resource.invalidate(key,change.revision);},()=>{},filter):()=>{}};bindings.set(key,binding);}
  binding.count++;const release=resource.subscribe(key,listener);
  return()=>{release();if(binding&&--binding.count===0){binding.release();bindings.delete(key);}};
 }};
}
export const taskResource=scopedResource(readWorkspaceTasks,['tasks','project_subtasks','campaign_subtasks','projects','campaigns','project_members','campaign_members','workflow_phase_members','comments','activity_log','users'],15000,change=>workspaceChangeRelevant('tasks',change,useAuthStore.getState().profile));
export const directoryResource=scopedResource(async()=>{
 const [users,departments]=await Promise.all([
  readAll(supabase.from('users').select('id,name,avatar_url,role,employment_level,job_title,department_id,is_active').eq('is_active',true).order('name').order('id')),
  readAll(supabase.from('departments').select('id,name').order('name').order('id')),
 ]);
 const names=new Map(departments.map(department=>[department.id,department.name]));
 return {users:users.map(user=>({...user,id:String(user.id),department:user.department_id?{name:names.get(user.department_id)}:null})),departments};
},['users','departments'],60000);
export const assetSummaryResource=scopedResource(()=>readAll(supabase.from('assets').select('id,asset_code,name,status,is_available,category:category_id(name)').order('id')),['assets'],30000);
export const workflowResource=scopedResource(async()=>{
 const [{data,error},projects,campaigns]=await Promise.all([
  supabase.rpc('workflow_hub_index'),
  readAll(supabase.from('projects').select('id,created_at,start_date').order('id')).catch(()=>[]),
  readAll(supabase.from('campaigns').select('id,created_at,start_date').order('id')).catch(()=>[]),
 ]);
 if(error)throw error;
 const createdByKey=new Map<string,string|null>();
 for(const p of projects)createdByKey.set(`project:${p.id}`,p.created_at||p.start_date||null);
 for(const c of campaigns)createdByKey.set(`campaign:${c.id}`,c.created_at||c.start_date||null);
 // The RPC applies the authenticated actor's read scope. Rechecking against a
 // partially loaded directory can silently drop a peer Leader's team work.
 return ((data||[]) as HubTrack[]).map(track=>({
  ...track,
  created_at:track.created_at??createdByKey.get(`${track.entity_type}:${track.entity_id}`)??track.start_date??null,
 }));
},['workflow_tracks','workflow_phases','workflow_phase_members','projects','campaigns','project_members','campaign_members','tasks','project_subtasks','campaign_subtasks','comments','activity_log','users'],15000,change=>workspaceChangeRelevant('workflow',change,useAuthStore.getState().profile));
let scope=workspaceScope();
useAuthStore.subscribe(()=>{const next=workspaceScope();if(next!==scope){scope=next;[taskResource,directoryResource,assetSummaryResource,workflowResource].forEach(resource=>resource.reset());}});
