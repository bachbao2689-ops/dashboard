import {checkServerEpoch} from '../lib/workspaceEpoch';

export type WorkspaceChange={revision:number;table?:string;new?:Record<string,any>;old?:Record<string,any>;eventType?:string};
type Listener={tables:Set<string>;refresh:(change:WorkspaceChange)=>unknown;status:(connected:boolean)=>void;filter?:(change:WorkspaceChange)=>boolean;timer?:ReturnType<typeof setTimeout>;pending?:WorkspaceChange};
type Group={listeners:Set<Listener>;revision:number;stop?:ReturnType<typeof setTimeout>;dispose:()=>void};
const groups=new Map<number,Group>();
let revision=0;
const eventTables:Record<string,string[]|undefined>={
 'tasks:changed':['tasks','project_subtasks','campaign_subtasks'],
 'projects:changed':['projects','project_members','project_subtasks'],
 'campaigns:changed':['campaigns','campaign_members','campaign_subtasks'],
};
function schedule(group:Group,tables?:string[],payload:Partial<WorkspaceChange>={}){
 const change={...payload,revision:++revision};group.revision=change.revision;
 for(const listener of group.listeners){
  if(tables&&!tables.some(table=>listener.tables.has(table)))continue;
  if(listener.filter&&!listener.filter(change))continue;
  listener.pending=change;clearTimeout(listener.timer);
  if(document.visibilityState==='hidden')continue;
  listener.timer=setTimeout(()=>{if(group.listeners.has(listener)&&listener.pending){const latest=listener.pending;listener.pending=undefined;void listener.refresh(latest);}},300);
 }
}
export function retainWorkspaceRealtime(actor:number,tables:readonly string[],refresh:Listener['refresh'],status:Listener['status']=()=>{},filter?:Listener['filter']){
 let group=groups.get(actor);
 if(!group){
  group={listeners:new Set(),revision:0,dispose:()=>{}};groups.set(actor,group);
  const target=group;
  const local=(event:Event)=>{
   const detail=(event as CustomEvent<{tables?:string[]}>).detail;
   schedule(target,detail?.tables||eventTables[event.type]);
   void checkServerEpoch(0);
  };
  let lastAuto=Date.now();
  const visible=()=>{
   if(document.visibilityState!=='visible')return;
   void checkServerEpoch(5000).then(({supported,changed})=>{
    if(!groups.has(actor))return;
    if(supported){
     if(changed){lastAuto=Date.now();schedule(target);}
     return;
    }
    if(Date.now()-lastAuto>=30000){
     lastAuto=Date.now();
     schedule(target);
    }
   });
  };
  const events=['tasks:changed','projects:changed','campaigns:changed','workspace:changed'];
  events.forEach(event=>window.addEventListener(event,local));window.addEventListener('focus',visible);window.addEventListener('online',visible);document.addEventListener('visibilitychange',visible);
  target.dispose=()=>{events.forEach(event=>window.removeEventListener(event,local));window.removeEventListener('focus',visible);window.removeEventListener('online',visible);document.removeEventListener('visibilitychange',visible);};
 }
 clearTimeout(group.stop);
 const listener:Listener={tables:new Set(tables),refresh,status,filter};group.listeners.add(listener);status(false);
 const current=group;
 return()=>{clearTimeout(listener.timer);current.listeners.delete(listener);if(!current.listeners.size)current.stop=setTimeout(()=>{if(!current.listeners.size){current.dispose();groups.delete(actor);}},0);};
}
