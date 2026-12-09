import { useEffect, useState } from 'react';
import { QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { readChatReadAtMap } from './chatLocalStore';
import toast from 'react-hot-toast';
import { supabase } from './supabase';
import { useAuthStore } from '../store/authStore';
import type { ChatMessageItem } from './chatLocalStore';

export interface ChatChannelRecord {
  id: string;
  name: string;
  description?: string;
  creator?: number | null;
  is_private?: boolean;
  is_locked?: boolean;
  icon?: string | null;
}

export interface ChatChannelMember {
  channel_id: string;
  user_id: number;
  role: 'host' | 'member';
  added_by?: number | null;
  added_at?: string;
}

const cache = new QueryClient({ defaultOptions: { queries: {
  staleTime: 30000, gcTime: 60000, retry: false, refetchOnWindowFocus: false,
  refetchIntervalInBackground: false,
} } });
cache.mount();
if (import.meta.hot) import.meta.hot.dispose(()=>cache.unmount());
function useActor() {
  return useAuthStore(s => s.previewBusy ? null : s.profile?.id ?? null);
}
function report(error: {message: string}) {
  toast.error('Chat: ' + error.message, {id:'chat-backend-error'});
}
type ChatRead = 'channels' | 'inbox' | 'thread' | 'unread-feed' | 'members' | 'media-log';

async function rpc(name: string, args: Record<string, unknown>, changedReads: ChatRead[]) {
  const actor = useAuthStore.getState().profile?.id ?? null;
  const { error } = await supabase.rpc(name, args);
  if (error) {
    report(error);
    return false;
  }
  for (const read of changedReads) {
    void cache.invalidateQueries({ queryKey: ['chat', actor, read] });
  }
  return true;
}

export function chatWrite(action: string, args: Record<string, unknown>) {
  const changedReads: ChatRead[] = ['thread', 'media-log'];
  const publishedReply = action === 'reply' && args.outside === true;
  if ((action === 'send' && args.peer != null) || action === 'edit' || action === 'delete' || publishedReply) {
    changedReads.push('inbox');
  }
  if (action === 'send' || action === 'delete' || publishedReply) {
    changedReads.push('unread-feed');
  }
  return rpc('chat_write', { p_action: action, p_args: args }, changedReads);
}

export function channelChange(
  action: string,
  id: string,
  name?: string,
  description?: string,
  options?: { isPrivate?: boolean; isLocked?: boolean; memberIds?: number[]; icon?: string | null }
) {
  const changedReads: ChatRead[] =
    action === 'delete'
      ? ['channels', 'thread', 'unread-feed', 'members']
      : action === 'add_members' || action === 'remove_member' || action === 'create'
        ? ['channels', 'members']
        : ['channels'];
  return rpc(
    'chat_channel_change',
    {
      p_action: action,
      p_id: id,
      p_name: name ?? null,
      p_description: description ?? null,
      p_is_private: options?.isPrivate ?? null,
      p_is_locked: options?.isLocked ?? null,
      p_member_ids: options?.memberIds ?? null,
      p_icon: options?.icon ?? null,
    },
    changedReads
  );
}

export function useChannels(enabled = true) {
  const actor=useActor();
  return useQuery({queryKey:['chat',actor,'channels'],enabled:!!actor&&enabled,refetchInterval:1200000,queryFn:async({signal})=>{
    const {data,error}=await supabase.from('chat_channels').select('id,name,description,creator,is_private,is_locked,icon').order('created_at').order('id').abortSignal(signal);
    if(error){if(!signal.aborted) report(error);throw error;}
    return (data ?? []) as ChatChannelRecord[];
  }},cache).data ?? [];
}

export function useChannelMembers(channelId: string | null, enabled = true) {
  const actor = useActor();
  return useQuery({
    queryKey: ['chat', actor, 'members', channelId],
    enabled: !!actor && !!channelId && enabled,
    refetchInterval: 300000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from('chat_channel_members')
        .select('channel_id,user_id,role,added_by,added_at')
        .eq('channel_id', channelId!)
        .order('added_at')
        .abortSignal(signal);
      if (error) {
        if (!signal.aborted) report(error);
        throw error;
      }
      return (data ?? []) as ChatChannelMember[];
    },
  }, cache).data ?? [];
}

export function useChatMediaLog(
  target: { type: 'channel'; id: string } | { type: 'dm'; id: string } | null,
  enabled = false
) {
  const actor = useActor();
  const targetKey = target ? `${target.type}:${target.id}` : '';
  const result = useQuery({
    queryKey: ['chat', actor, 'media-log', targetKey],
    enabled: !!actor && !!target && enabled,
    staleTime: 10000,
    queryFn: async ({ signal }) => {
      const args =
        target!.type === 'channel'
          ? { p_channel_id: target!.id, p_peer_id: null }
          : { p_channel_id: null, p_peer_id: Number(target!.id) };
      const { data, error } = await supabase.rpc('chat_thread_media_log', args).abortSignal(signal);
      if (error) {
        if (!signal.aborted) report(error);
        throw error;
      }
      return ((data ?? []) as { id: string; publish_at: string; item: ChatMessageItem }[]).map((r) => r.item);
    },
  }, cache);
  return { items: result.data ?? [], loading: result.isLoading };
}

export function useDmLatest(enabled=true) {
  const actor=useActor();
  return useQuery({queryKey:['chat',actor,'inbox'],enabled:!!actor&&enabled,refetchInterval:30000,queryFn:async({signal})=>{
    const {data,error}=await supabase.rpc('chat_dm_latest').abortSignal(signal);
    if(error){if(!signal.aborted) report(error);throw error;}
    return Object.fromEntries((data as {peer_id:number;item:ChatMessageItem}[]).map(r=>['dm:'+r.peer_id,[r.item]])) as Record<string,ChatMessageItem[]>;
  }},cache).data ?? {};
}
export function useChatThread(key:string) {
  const actor=useActor();
  const size=80;
  const result=useInfiniteQuery({queryKey:['chat',actor,'thread',key],enabled:!!actor&&!!key,
    initialPageParam:null as null | {time:string;id:string},
    refetchInterval:45000,
    queryFn:async({pageParam,signal})=>{
      const target=key.slice(key.indexOf(':')+1);
      let query=supabase.from('chat_messages').select('id,publish_at,item');
      if(key.startsWith('channel:')) query=query.eq('channel_id',target);
      else {
        if(!/^\d+$/.test(target)) throw new Error('Invalid recipient');
        query=query.or(`and(author_id.eq.${actor},recipient_id.eq.${target}),and(author_id.eq.${target},recipient_id.eq.${actor})`);
      }
      if(pageParam) query=query.or(`publish_at.lt.${pageParam.time},and(publish_at.eq.${pageParam.time},id.lt.${pageParam.id})`);
      const {data,error}=await query.order('publish_at',{ascending:false}).order('id',{ascending:false}).limit(size).abortSignal(signal);
      if(error){if(!signal.aborted) report(error);throw error;}
      return data as {id:string;publish_at:string;item:ChatMessageItem}[];
    },getNextPageParam:last=>last.length===size?{time:last[size-1].publish_at,id:last[size-1].id}:undefined
  },cache);
  return {messages:result.data?.pages.flat().map(r=>r.item).reverse()??[],older:result.hasNextPage,loadOlder:result.fetchNextPage};
}

export function useChatUnreadCounts(enabled = true) {
  const actor = useActor();
  const [, setSyncTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const onSync = () => setSyncTick((v) => v + 1);
    window.addEventListener('kcoffee:chat-sync', onSync);
    return () => window.removeEventListener('kcoffee:chat-sync', onSync);
  }, [enabled]);

  const rows = useQuery({
    queryKey: ['chat', actor, 'unread-feed'],
    enabled: !!actor && enabled,
    refetchInterval: 120000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('chat_unread_feed').abortSignal(signal);
      if (error) {
        if (!signal.aborted) console.warn('[chat] unread feed error:', error.message);
        throw error;
      }
      return (data || []) as Array<{
        channel_id: string | null;
        author_id: number;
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
    } else {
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
