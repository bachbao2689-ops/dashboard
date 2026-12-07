import {notificationPayload} from '../_shared/notificationPayload.ts';
// Deployed with verify_jwt=false: drain uses a private webhook secret; test uses
// Supabase Auth.getUser and derives the recipient, never a client-supplied ID.
import {createClient} from 'npm:@supabase/supabase-js@2.117.2';
import webpush from 'npm:web-push@3.6.7';

const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const allowedEndpoint=(value:string)=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&( ['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com'].includes(url.hostname)||/^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname));}catch{return false;}};

const STATUS_LABELS:Record<string,string>={todo:'Cần làm',in_progress:'Đang làm',review:'Chờ duyệt',done:'Hoàn thành',completed:'Hoàn thành',cancelled:'Đã hủy',blocked:'Bị chặn'};
const PRIORITY_LABELS:Record<string,string>={urgent:'Khẩn cấp',high:'Cao',medium:'Trung bình',low:'Thấp'};

function formatDateVi(val:unknown):string{
 const s=String(val||'').trim();
 const m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
 return m?`${m[3]}/${m[2]}/${m[1]}`:s;
}

function buildUpdateDetail(act:any):string{
 if(!act)return '';
 const action=String(act.action||'').toLowerCase();
 const meta=(act.metadata&&typeof act.metadata==='object'?act.metadata:{}) as Record<string,any>;
 const oldVal=(act.old_value&&typeof act.old_value==='object'?act.old_value:{}) as Record<string,any>;
 const newVal=(act.new_value&&typeof act.new_value==='object'?act.new_value:{}) as Record<string,any>;

 if(action==='subtask_item_added'&&meta.item_title){
  return `thêm checklist "${String(meta.item_title).trim()}"`;
 }
 if(action==='subtask_item_updated'&&meta.item_title){
  const itemTitle=String(meta.item_title).trim();
  return meta.completed===true?`hoàn thành checklist "${itemTitle}"`:`cập nhật checklist "${itemTitle}"`;
 }
 if(action==='details_updated'){
  const items=Array.isArray(meta.checklist_items)?meta.checklist_items:[];
  if(items.length>0){
   const latest=items[items.length-1];
   if(latest?.title)return `chi tiết & checklist "${String(latest.title).trim()}"`;
  }
  if(meta.target_department_name)return `phòng ban phụ trách (${String(meta.target_department_name).trim()})`;
  return 'chi tiết công việc';
 }

 const fields:string[]=Array.isArray(meta.changed_fields)?meta.changed_fields:Object.keys(newVal);
 const parts:string[]=[];
 for(const f of fields){
  if(f==='status'||f==='workflow_status'){
   const raw=String(newVal[f]||'').trim();
   if(raw){parts.push(`trạng thái → ${STATUS_LABELS[raw.toLowerCase()]||raw}`);}
  }else if(f==='due_date'){
   if(newVal.due_date)parts.push(`hạn chót → ${formatDateVi(newVal.due_date)}`);
   else parts.push('xóa hạn chót');
  }else if(f==='start_date'){
   if(newVal.start_date)parts.push(`ngày bắt đầu → ${formatDateVi(newVal.start_date)}`);
  }else if(f==='priority'){
   const raw=String(newVal.priority||'').trim();
   if(raw)parts.push(`độ ưu tiên → ${PRIORITY_LABELS[raw.toLowerCase()]||raw}`);
  }else if(f==='assignee_id'){
   parts.push('người phụ trách');
  }else if(f==='title'){
   if(newVal.title)parts.push(`tiêu đề "${String(newVal.title).trim()}"`);
  }else if(f==='description'){
   parts.push('mô tả');
  }else if(f==='quantity'){
   if(newVal.quantity!==undefined&&newVal.quantity!==null)parts.push(`số lượng → ${newVal.quantity}`);
  }else if(f==='progress'){
   if(newVal.progress!==undefined&&newVal.progress!==null)parts.push(`tiến độ → ${newVal.progress}%`);
  }else if(f==='completed_at'&&newVal.completed_at&&!oldVal.completed_at){
   parts.push('hoàn thành');
  }
  if(parts.length>=3)break;
 }
 return parts.join(', ');
}

async function enrichNotificationMetadata(notification:any){
 const meta={...(notification.metadata||{})};
 const et=String(notification.entity_type||'').toLowerCase();
 const eid=notification.entity_id?String(notification.entity_id):'';
 const tp=String(notification.type||'').toLowerCase();

 // 1) Resolve entity title & parent_id/parent_kind if missing
 if(eid&&et&&(!meta.task_title&&!meta.entity_title||(!meta.parent_name&&!meta.campaign&&!meta.project))){
  try{
   if(et==='task'){
    const {data:r}=await db.from('tasks').select('title,campaign_id,project_id').eq('id',eid).maybeSingle();
    if(r?.title&&!meta.task_title&&!meta.entity_title)meta.entity_title=r.title;
    if(r?.campaign_id&&!meta.parent_id){meta.parent_id=r.campaign_id;meta.parent_kind='campaign';}
    else if(r?.project_id&&!meta.parent_id){meta.parent_id=r.project_id;meta.parent_kind='project';}
   }else if(et==='project_subtask'){
    const {data:r}=await db.from('project_subtasks').select('title,project_id').eq('id',eid).maybeSingle();
    if(r?.title&&!meta.task_title&&!meta.entity_title)meta.entity_title=r.title;
    if(r?.project_id&&!meta.parent_id){meta.parent_id=r.project_id;meta.parent_kind='project';}
   }else if(et==='campaign_subtask'){
    const {data:r}=await db.from('campaign_subtasks').select('title,campaign_id').eq('id',eid).maybeSingle();
    if(r?.title&&!meta.task_title&&!meta.entity_title)meta.entity_title=r.title;
    if(r?.campaign_id&&!meta.parent_id){meta.parent_id=r.campaign_id;meta.parent_kind='campaign';}
   }else if(!meta.entity_title&&!meta.task_title){
    if(et==='project'){const {data:r}=await db.from('projects').select('name').eq('id',eid).maybeSingle();if(r?.name)meta.entity_title=r.name;}
    else if(et==='campaign'){const {data:r}=await db.from('campaigns').select('name').eq('id',eid).maybeSingle();if(r?.name)meta.entity_title=r.name;}
    else if(et==='asset'){const {data:r}=await db.from('assets').select('name').eq('id',eid).maybeSingle();if(r?.name)meta.entity_title=r.name;}
   }
  }catch{}
 }

 // 2) Resolve parent_name from parent_id + parent_kind
 if(meta.parent_id&&!meta.parent_name&&!meta.campaign&&!meta.project){
  try{
   const pk=String(meta.parent_kind||'').toLowerCase();
   const pid=String(meta.parent_id);
   if(pk==='campaign'){
    const {data:c}=await db.from('campaigns').select('name').eq('id',pid).maybeSingle();
    if(c?.name)meta.parent_name=c.name;
   }else if(pk==='project'){
    const {data:p}=await db.from('projects').select('name').eq('id',pid).maybeSingle();
    if(p?.name)meta.parent_name=p.name;
   }
  }catch{}
 }

 // 3) Enrich comment_preview or update_detail from activity_log (exact event_key) or latest comment
 const eventKey=typeof meta.event_key==='string'?meta.event_key:'';
 const actMatch=eventKey.match(/^activity_log:([0-9a-f-]{36}):/i);
 if(actMatch){
  try{
   const {data:act}=await db.from('activity_log').select('action,old_value,new_value,metadata').eq('id',actMatch[1]).maybeSingle();
   if(act){
    if(!meta.comment_preview&&typeof act.metadata?.body==='string'&&act.metadata.body.trim()){
     meta.comment_preview=act.metadata.body.trim();
    }
    if(tp==='task_updated'&&!meta.update_detail){
     const detail=buildUpdateDetail(act);
     if(detail)meta.update_detail=detail;
    }
   }
  }catch{}
 }

 const isCommentType=tp.includes('comment')||tp==='mention'||tp==='task_mention';
 if(isCommentType&&!meta.comment_preview&&eid){
  try{
   if(et==='task'){
    const {data:c}=await db.from('comments').select('body').eq('task_id',eid).order('created_at',{ascending:false}).limit(1).maybeSingle();
    if(c?.body)meta.comment_preview=String(c.body).trim();
   }else if(et){
    const {data:act}=await db.from('activity_log').select('metadata').eq('entity_type',et).eq('entity_id',eid).eq('action','comment').order('created_at',{ascending:false}).limit(1).maybeSingle();
    if(typeof act?.metadata?.body==='string'&&act.metadata.body.trim()){
     meta.comment_preview=act.metadata.body.trim();
    }
   }
  }catch{}
 }

 notification.metadata=meta;
 return notification;
}

Deno.serve(async request=>{
 const {data:cfg,error:configError}=await db.from('dashboard_push_config').select('*').eq('id',true).single();
 const origin=request.headers.get('origin');
 const headers={'Content-Type':'application/json','Cache-Control':'no-store',...(origin&&cfg?.allowed_origins?.includes(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'authorization,apikey,x-client-info,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'}:{})};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(configError||!cfg?.enabled)return reply(503,{error:'Push is not configured'});
 if(origin&&!cfg.allowed_origins.includes(origin))return reply(403,{error:'Origin not enabled'});
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(request.method!=='POST')return reply(405,{error:'POST required'});
 try{
  const body=await request.json();
  if(body.action==='test'){
   if(!origin)return reply(403,{error:'Origin required'});
   const jwt=(request.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');
   const {data:{user},error}=await db.auth.getUser(jwt);
   if(error||!user)return reply(401,{error:'Sign in required'});
   const {data:staff}=await db.from('users').select('id').eq('auth_id',user.id).eq('is_active',true).single();
   if(!staff)return reply(403,{error:'Staff account unavailable'});
   // Rate-limit test notifications to one per minute, across all devices.
   const {count,error:countError}=await db.from('notifications').select('id',{head:true,count:'exact'}).eq('user_id',staff.id).eq('type','push_test').gte('created_at',new Date(Date.now()-60000).toISOString());
   if(countError)throw countError;
   if(count)return reply(429,{error:'Vui lòng chờ một phút rồi thử lại.'});
   const {error:insertError}=await db.from('notifications').insert({user_id:staff.id,type:'push_test',entity_type:'profile',message:'Thiết bị đã kết nối thông báo Phuc Sinh Consumers. Bấm để mở Dashboard.'});
   if(insertError)throw insertError;
   return reply(200,{queued:true});
  }
  if(body.action!=='drain'||request.headers.get('x-push-secret')!==cfg.webhook_secret)return reply(401,{error:'Unauthorized'});
  webpush.setVapidDetails(cfg.subject,cfg.public_key,cfg.private_key);
  const {data:deliveries,error}=await db.rpc('claim_dashboard_push');if(error)throw error;
  let sent=0;
  // Bounded concurrency protects both the Edge runtime and push providers.
  for(let offset=0;offset<(deliveries||[]).length;offset+=5){
   await Promise.all(deliveries.slice(offset,offset+5).map(async (item:any)=>{
    let status=400;
    if(allowedEndpoint(item.subscription.endpoint)&&cfg.allowed_origins.includes(item.origin)){
     const notification=await enrichNotificationMetadata(item.notification||{});
     try{
      const response=await webpush.sendNotification(item.subscription,JSON.stringify(notificationPayload(notification)),{TTL:3600,urgency:'normal',timeout:10000});
      status=response.statusCode;sent++;
     }catch(error:any){status=Number(error.statusCode)||503;}
    }
    const {error:finishError}=await db.rpc('finish_dashboard_push',{p_id:item.id,p_status:status});
    if(finishError)console.error('Could not acknowledge push delivery',item.id);
   }));
  }
  return reply(200,{claimed:(deliveries||[]).length,sent});
 }catch{console.error('Push dispatch failed; pending deliveries will retry');return reply(500,{error:'Unable to process notifications'});}
});
