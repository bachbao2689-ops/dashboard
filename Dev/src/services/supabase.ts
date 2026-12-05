import { createClient } from '@supabase/supabase-js';
import { isLoopbackHost, validateBackendTarget } from '../lib/backendTarget';
import {createBackendFetch} from '../lib/backendRequest';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

declare const __DASHBOARD_BACKEND_MODE__: 'local' | 'main';
export const backendMode = __DASHBOARD_BACKEND_MODE__;
validateBackendTarget(typeof window !== 'undefined' ? window.location.hostname : 'localhost', supabaseUrl, backendMode);

const clientSupabaseUrl =
  import.meta.env.DEV &&
  backendMode === 'local' &&
  typeof window !== 'undefined' &&
  !isLoopbackHost(window.location.hostname)
    ? `${window.location.origin}/_local-supabase`
    : supabaseUrl;

const backendFetch=createBackendFetch();
export const resetSupabaseRecoveryCooldown=()=>backendFetch.resetCooldown(['auth','data']);
export const supabase = createClient(clientSupabaseUrl, supabaseAnonKey,{global:{fetch:backendFetch}});
