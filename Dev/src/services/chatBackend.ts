import { useEffect, useState } from 'react';
import { QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { readChatReadAtMap } from './chatLocalStore';
import toast from 'react-hot-toast';
import { supabase } from './supabase';
import { useAuthStore } from '../store/authStore';
import type { ChatMessageItem } from './chatLocalStore';

const cache = new QueryClient({ defaultOptions: { queries: {
  staleTime: 5000, gcTime: 0, retry: false, refetchOnWindowFocus: true,
  refetchInterval: 15000, refetchIntervalInBackground: false,
} } });
cache.mount();
if (import.meta.hot) import.meta.hot.dispose(()=>cache.unmount());
function useActor() {
  return useAuthStore(s => s.previewBusy ? null : s.profile?.id ?? null);
}
function report(error: {message: string}) {
  toast.error('Chat: ' + error.message, {id:'chat-backend-error'});
}
async function rpc(name: string, args: Record<string, unknown>) {
  const {error} = await supabase.rpc(name,args);
  if (error) { report(error); return false; }
  void cache.invalidateQueries({queryKey:['chat']});
  return true;
}
export function chatWrite(action: string, args: Record<string, unknown>) {
  return rpc('chat_write',{p_action:action,p_args:args});
}
export function channelChange(action: string,id: string,name?: string,description?: string) {
  return rpc('chat_channel_change',{p_action:action,p_id:id,p_name:name,p_description:description});
}
export function useChannels() {
  const actor=useActor();
  return useQuery({queryKey:['chat',actor,'channels'],enabled:!!actor,queryFn:async()=>{
    const {data,error}=await supabase.from('chat_channels').select('id,name,description').order('created_at').order('id');
    if(error){report(error);throw error;}
    return data as {id:string;name:string;description?:string}[];
  }},cache).data ?? [];
}
export function useDmLatest(enabled=true) {
  const actor=useActor();
  return useQuery({queryKey:['chat',actor,'inbox'],enabled:!!actor&&enabled,queryFn:async()=>{
    const {data,error}=await supabase.rpc('chat_dm_latest');
    if(error){report(error);throw error;}
    return Object.fromEntries((data as {peer_id:number;item:ChatMessageItem}[]).map(r=>['dm:'+r.peer_id,[r.item]])) as Record<string,ChatMessageItem[]>;
  }},cache).data ?? {};
}
export function useChatThread(key:string) {
  const actor=useActor();
  const size=80;
  const result=useInfiniteQuery({queryKey:['chat',actor,'thread',key],enabled:!!actor&&!!key,
    initialPageParam:null as null | {time:string;id:string},
    queryFn:async({pageParam})=>{
      const target=key.slice(key.indexOf(':')+1);
      let query=supabase.from('chat_messages').select('id,publish_at,item');
      if(key.startsWith('channel:')) query=query.eq('channel_id',target);
      else {
        if(!/^\d+$/.test(target)) throw new Error('Invalid recipient');
        query=query.or(`and(author_id.eq.${actor},recipient_id.eq.${target}),and(author_id.eq.${target},recipient_id.eq.${actor})`);
      }
      if(pageParam) query=query.or(`publish_at.lt.${pageParam.time},and(publish_at.eq.${pageParam.time},id.lt.${pageParam.id})`);
      const {data,error}=await query.order('publish_at',{ascending:false}).order('id',{ascending:false}).limit(size);
      if(error){report(error);throw error;}
      return data as {id:string;publish_at:string;item:ChatMessageItem}[];
    },getNextPageParam:last=>last.length===size?{time:last[size-1].publish_at,id:last[size-1].id}:undefined
  },cache);
  return {messages:result.data?.pages.flat().map(r=>r.item).reverse()??[],older:result.hasNextPage,loadOlder:result.fetchNextPage};
}

export function useChatUnreadCounts() {
  const actor = useActor();
  const [, setSyncTick] = useState(0);
  useEffect(() => {
    const onSync = () => setSyncTick((v) => v + 1);
    window.addEventListener('kcoffee:chat-sync', onSync);
    return () => window.removeEventListener('kcoffee:chat-sync', onSync);
  }, []);

  const rows = useQuery({
    queryKey: ['chat', actor, 'unread-feed'],
    enabled: !!actor,
    queryFn: async () => {
      const nowIso = new Date().toISOString();
      const { data, error } = await supabase
        .from('chat_messages')
        .select('id,channel_id,author_id,recipient_id,publish_at')
        .lte('publish_at', nowIso)
        .neq('author_id', actor!)
        .order('publish_at', { ascending: false })
        .limit(500);
      if (error) { console.warn('[chat] unread feed error:', error.message); return []; }
      return (data || []) as Array<{
        id: string;
        channel_id: string | null;
        author_id: number;
        recipient_id: number | null;
        publish_at: string;
      }>;
    },
  }, cache).data ?? [];

  const readMap = readChatReadAtMap(actor);
  const byChannel: Record<string, number> = {};
  const byDm: Record<string, number> = {};
  let total = 0;

  for (const row of rows) {
    if (row.channel_id) {
      const key = 'channel:' + row.channel_id;
      const lastRead = readMap[key];
      if (!lastRead || row.publish_at > lastRead) {
        byChannel[row.channel_id] = (byChannel[row.channel_id] || 0) + 1;
        total += 1;
      }
    } else if (row.recipient_id && String(row.recipient_id) === String(actor)) {
      const peerId = String(row.author_id);
      const key = 'dm:' + peerId;
      const lastRead = readMap[key];
      if (!lastRead || row.publish_at > lastRead) {
        byDm[peerId] = (byDm[peerId] || 0) + 1;
        total += 1;
      }
    }
  }

  return { byChannel, byDm, total };
}
