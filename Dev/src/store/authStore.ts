import { create } from 'zustand';
import type { Session, User } from '@supabase/supabase-js';
import { resetSupabaseRecoveryCooldown, supabase } from '../services/supabase';
import {disablePush} from '../services/pushNotifications';
import {retainWorkspaceRealtime} from '../services/workspaceRealtime';
import {readAdminPreview,startAdminPreview,stopAdminPreview,authSessionIdentity,hasAdminPreviewHint,rememberAdminPreview} from '../services/adminPreview';
import type { AdminPreview } from '../services/adminPreview';
import { authFailureMessage, isInvalidAuthSession, SESSION_EXPIRED_MESSAGE, withDeadline } from '../lib/backendRequest';

export interface StaffProfile {
  id: number;
  auth_id: string | null;
  email: string | null;
  name: string;
  avatar_url: string | null;
  role: 'admin' | 'member' | string;
  department_id: string | null;
  department_name: string | null;
  employment_level: string | null;
  job_title: string | null;
  is_active: boolean;
}

interface AuthState {
  session: Session | null;
  user: User | null;
  profile: StaffProfile | null;
  originalProfile: StaffProfile | null;
  previewExpiresAt: string | null;
  previewBusy: boolean;
  scopeRevision: number;
  setTestActor: (id:number)=>Promise<void>;
  restoreAdmin: ()=>Promise<void>;
  loading: boolean;
  authError: string | null;
  acceptSession: (session:Session)=>Promise<void>;
  retrySession: ()=>Promise<void>;
  initialize: () => Promise<void>;
  signOut: () => Promise<void>;
  devLogin: (rememberMe?: boolean) => void;
  updateUserMetadata: (data: { full_name?: string; avatar_url?: string | null }) => Promise<void>;
}

let authListenerStarted = false;
let staffValidationStarted = false;
let initializing=false;

const initialsFromName = (name: string) => name.trim().split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase();
const nameFromEmail = (email?: string | null) => (email || 'Staff').split('@')[0];

async function loadStaffProfile(authUser: User, markSignedIn = false): Promise<StaffProfile | null> {
  // department_id is imported data, not a PostgREST foreign-key relation.
  // Query it directly so a failed embedded relation never blocks login.
  const fields = 'id, auth_id, email, name, avatar_url, role, department_id, employment_level, job_title, is_active';
  let { data: row, error } = await supabase.from('users').select(fields).eq('auth_id', authUser.id).maybeSingle();
  if (error) throw error;

  // Imported staff records exist before their Supabase Auth accounts. On first login,
  // link the matching email to the account so the proper staff profile is retained.
  if (!row && authUser.email) {
    const byEmail = await supabase.from('users').select(fields).ilike('email', authUser.email).maybeSingle();
    if (byEmail.error) throw byEmail.error;
    if (byEmail.data) {
      const linked = await supabase.from('users')
        .update({ auth_id: authUser.id, last_sign_in_at: new Date().toISOString() })
        .eq('id', byEmail.data.id).select(fields).single();
      if (linked.error) throw linked.error;
      row = linked.data;
    }
  }

  // New authenticated staff members get an empty, correctly-owned profile instead
  // of inheriting demo data from a different person.
  if (!row) {
    const displayName = String(authUser.user_metadata?.full_name || nameFromEmail(authUser.email)).trim();
    const created = await supabase.from('users').insert({
      auth_id: authUser.id, email: authUser.email || null, name: displayName,
      initials: initialsFromName(displayName), role: 'member', is_active: true,
      last_sign_in_at: new Date().toISOString(),
    }).select(fields).single();
    if (created.error) throw created.error;
    row = created.data;
  } else if (markSignedIn) {
    // This audit timestamp is useful, but it must not hold up permission loading.
    void Promise.resolve(supabase.from('users')
      .update({ last_sign_in_at: new Date().toISOString() }).eq('id', row.id)
    ).then(({ error: signInError }) => {
        if (signInError) console.warn('Could not record staff sign-in:', signInError.message);
      })
      .catch(error => console.warn('Could not record staff sign-in:', error));
  }

  // department_name is display metadata. The authoritative department_id and
  // role are already present, so do not serialize login on another REST roundtrip.
  const departmentName = 'department_name' in row && typeof row.department_name === 'string' ? row.department_name : null;
  return { ...row, department_name: departmentName } as StaffProfile;
}

function enrichUser(authUser: User, profile: StaffProfile | null): User {
  return {
    ...authUser,
    user_metadata: {
      ...authUser.user_metadata,
      full_name: profile?.name || authUser.user_metadata?.full_name || nameFromEmail(authUser.email),
      role: profile?.role || 'member',
      department_id: profile?.department_id || null,
      department_name: profile?.department_name || null,
      employment_level: profile?.employment_level || null,
      job_title: profile?.job_title || null,
      profile_id: profile?.id || null,
    },
  } as User;
}

export const useAuthStore = create<AuthState>((set, get) => {
  let sessionEpoch=0;
  let authEventVersion=0;
  let observedAuthSession:Session|null|undefined;
  let recoveringSession: { epoch: number; userId: string } | undefined;
  let identityFlight:{key:string;promise:Promise<void>}|undefined;
  const applySession = (session: Session | null, markSignedIn = false):Promise<void> => {
    const key=JSON.stringify([authSessionIdentity(session),get().scopeRevision]);
    if(identityFlight?.key===key)return identityFlight.promise;
    const promise=applySessionImpl(session,markSignedIn).finally(()=>{if(identityFlight?.promise===promise)identityFlight=undefined;});
    identityFlight={key,promise};return promise;
  };
  const clearSession = (authError: string | null = null) => {
    set(s => ({
      session: null, user: null, profile: null, originalProfile: null,
      previewExpiresAt: null, previewBusy: false, authError, loading: false,
      scopeRevision: s.scopeRevision + (s.session || s.profile ? 1 : 0),
    }));
  };
  const applySessionImpl = async (session: Session | null, markSignedIn = false) => {
    const epoch = ++sessionEpoch;
    if (!session?.user) {
      clearSession(get().authError === SESSION_EXPIRED_MESSAGE ? SESSION_EXPIRED_MESSAGE : null);
      return;
    }
    if (session.user.id === 'dev-admin-id') return;
    if (get().session && authSessionIdentity(get().session) !== authSessionIdentity(session)) {
      set(s => ({ profile: null, originalProfile: null, previewExpiresAt: null, previewBusy: false, scopeRevision: s.scopeRevision + 1 }));
    }

    const verifyIdentity = async (candidate: Session, recordSignIn: boolean) => {
      const original = await withDeadline(loadStaffProfile(candidate.user, recordSignIn));
      if (epoch !== sessionEpoch) return null;
      if (original?.is_active === false) return { original, preview: { active: false } as AdminPreview };
      const previous = get().originalProfile;
      const departmentName = original?.department_id && previous?.department_id === original.department_id
        && previous.id === original.id ? previous.department_name : null;
      const resolvedOriginal = original && !original.department_name && departmentName
        ? { ...original, department_name: departmentName }
        : original;
      const verifyPreview = resolvedOriginal?.role === 'admin' || previous?.role === 'admin'
        || Boolean(get().previewExpiresAt) || hasAdminPreviewHint(candidate);
      set({ originalProfile: resolvedOriginal });
      const preview = resolvedOriginal && verifyPreview
        ? await withDeadline(readAdminPreview(supabase))
        : { active: false } as AdminPreview;
      return { original: resolvedOriginal, preview };
    };

    let candidate = session;
    try {
      let verified;
      try {
        verified = await verifyIdentity(candidate, markSignedIn);
      } catch (error) {
        if (epoch !== sessionEpoch || !isInvalidAuthSession(error)) throw error;
        // getSession() can return an unexpired cached JWT whose server session was revoked.
        // Verify once with an SDK-refreshed token before asking the user to sign in again.
        recoveringSession = { epoch, userId: candidate.user.id };
        set({ profile: null, loading: true, authError: null });
        const { data, error: refreshError } = await withDeadline(supabase.auth.refreshSession());
        if (epoch !== sessionEpoch) return;
        if (refreshError) throw refreshError;
        if (!data.session) {
          clearSession(SESSION_EXPIRED_MESSAGE);
          return;
        }
        if (data.session.user.id !== candidate.user.id) {
          // Another tab signed in while we were recovering. Verify that session separately.
          await applySession(data.session);
          return;
        }
        candidate = data.session;
        verified = await verifyIdentity(candidate, false);
      }

      if (!verified || epoch !== sessionEpoch) return;
      const { original, preview } = verified;
      if (original?.is_active === false) {
        await supabase.auth.signOut({ scope: 'local' });
        if (epoch === sessionEpoch) clearSession();
        return;
      }

      rememberAdminPreview(candidate, preview.active);
      const effective = preview.active ? preview.actor! : original;
      set({
        session: candidate, profile: effective, originalProfile: original,
        previewExpiresAt: preview.active ? preview.expires_at! : null,
        user: enrichUser(candidate.user, effective), authError: null, loading: false,
      });
      if (original?.department_id && !original.department_name) {
        const profileId = original.id;
        const departmentId = original.department_id;
        const identity = authSessionIdentity(candidate);
        void Promise.resolve(supabase.from('departments').select('name').eq('id', departmentId).maybeSingle())
          .then(({ data, error }) => {
            const departmentName = data?.name;
            const current = get();
            if (error || !departmentName || !identity || authSessionIdentity(current.session) !== identity
              || current.originalProfile?.id !== profileId || current.originalProfile.department_id !== departmentId) return;
            const nextOriginal = { ...current.originalProfile, department_name: departmentName };
            const nextProfile = current.profile?.id === profileId ? { ...current.profile, department_name: departmentName } : current.profile;
            set({ originalProfile: nextOriginal, profile: nextProfile, user: current.user ? enrichUser(current.user, nextProfile || nextOriginal) : current.user });
          })
          .catch(error => console.warn('Could not load department display name:', error));
      }
    } catch (error) {
      if (epoch !== sessionEpoch) return;
      if (isInvalidAuthSession(error)) {
        clearSession(SESSION_EXPIRED_MESSAGE);
        return;
      }
      console.error('Could not confirm account/test context:', error);
      // A failed switch may already be committed server-side. Never substitute Admin data.
      set({ session: candidate, profile: null, previewExpiresAt: null, user: enrichUser(candidate.user, null), authError: authFailureMessage(error), loading: false });
    } finally {
      if (recoveringSession?.epoch === epoch) recoveringSession = undefined;
    }
  };

  return {
    session: null,
    user: null,
    profile: null,
    originalProfile: null,
    previewExpiresAt: null,
    previewBusy: false,
    scopeRevision: 0,
    setTestActor: async(id:number)=>{
      if(get().previewBusy)return;
      const original=get().originalProfile;
      if(original?.role!=='admin'||!get().session||get().session?.access_token==='dev-token')throw new Error('Đăng nhập Admin thật để thử thao tác theo cấp bậc.');
      if(id===original.id)return get().restoreAdmin();
      const epoch=++sessionEpoch;
      set(state=>({previewBusy:true,profile:null,scopeRevision:state.scopeRevision+1}));
      rememberAdminPreview(get().session,true);
      try{
        const next=await startAdminPreview(supabase,id);
        if(epoch!==sessionEpoch)throw new Error('Phiên đăng nhập đã thay đổi. Tải lại trước khi thử tiếp.');
        set({profile:next.actor!,previewExpiresAt:next.expires_at!,user:enrichUser(get().session!.user,next.actor!),authError:null});
      }
      catch(error){if(get().originalProfile?.auth_id===original.auth_id)set({profile:null});throw error;}
      finally{set({previewBusy:false});}
    },
    restoreAdmin: async()=>{
      if(get().previewBusy)return;
      const epoch=++sessionEpoch;const original=get().originalProfile;
      if(!original||!get().session||get().session?.access_token==='dev-token')throw new Error('Đăng nhập Admin thật để khôi phục phiên.');
      set(state=>({previewBusy:true,profile:null,scopeRevision:state.scopeRevision+1}));
      try{
        await stopAdminPreview(supabase);
        rememberAdminPreview(get().session,false);
        if(epoch!==sessionEpoch)throw new Error('Phiên đăng nhập đã thay đổi. Tải lại trước khi thử tiếp.');
        // Reload rank/department rather than resurrecting a stale Admin profile.
        await applySession(get().session);
        if(!get().profile)throw new Error('Chưa xác nhận được scope tài khoản gốc. Tải lại để thử lại.');
      }
      catch(error){if(get().originalProfile?.auth_id===original?.auth_id)set({profile:null});throw error;}
      finally{set({previewBusy:false});}
    },
    loading: true,
    authError: null,
    acceptSession: async(session)=>{
      await applySession(session,true);
      if(get().authError||!get().profile)throw new Error(get().authError||'Chưa xác nhận được hồ sơ nhân sự.');
    },
    retrySession: async()=>{
      // A user-initiated recovery clears only Auth/profile cooldowns. Other
      // Supabase services keep their own backoff, so their failures cannot
      // block sign-in and retrying here does not replay any business write.
      resetSupabaseRecoveryCooldown();
      await get().initialize();
    },

    initialize: async () => {
      if(initializing)return;initializing=true;
      const startingEventVersion=authEventVersion;
      set({loading:true,authError:null});
      // Install before awaiting token refresh/profile: otherwise SIGNED_IN may
      // be missed while initial refresh is slow or fails.
      if (!authListenerStarted) {
        authListenerStarted = true;
        supabase.auth.onAuthStateChange((event,nextSession)=>{
          if (event === 'INITIAL_SESSION' || get().user?.id === 'dev-admin-id') return;
          const recovering = recoveringSession?.epoch === sessionEpoch;
          if (event === 'TOKEN_REFRESHED' && recoveringSession && nextSession?.user.id === recoveringSession.userId) return;
          if (get().authError === SESSION_EXPIRED_MESSAGE && nextSession && event !== 'SIGNED_IN') return;

          const eventVersion = ++authEventVersion;
          observedAuthSession = nextSession;
          if (event === 'SIGNED_OUT') {
            sessionEpoch++;
            identityFlight = undefined;
            clearSession(recovering || get().authError === SESSION_EXPIRED_MESSAGE ? SESSION_EXPIRED_MESSAGE : null);
            return;
          }
          const profile = get().profile;
          if (nextSession && profile && !get().authError && authSessionIdentity(get().session) === authSessionIdentity(nextSession)) {
            set({ session: nextSession, user: enrichUser(nextSession.user, profile) });
            return;
          }
          setTimeout(() => {
            if (eventVersion === authEventVersion) void applySession(nextSession, event === 'SIGNED_IN');
          }, 0);
        });
      }
      // Install identity watchers even if the first token refresh fails; a later
      // successful sign-in must still receive permission and account changes.
      if (!staffValidationStarted) {
          if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('storage',event=>{
              if(event.key==='kcoffee_admin_test_changed'&&get().session){
                set(state=>({profile:null,scopeRevision:state.scopeRevision+1}));
                void applySession(get().session);
              }
            });
          }
          staffValidationStarted = true;
          let release: (() => void) | undefined;
          let bindingKey: string | undefined;
          let expiryTimer: ReturnType<typeof setTimeout> | undefined;
          let expiry: string | null = null;
          let refreshedAt=0;
          const refreshIdentity = (change?:{table?:string}) => {
            if(!change?.table&&Date.now()-refreshedAt<10000)return;
            if (document.visibilityState === 'visible' && !get().previewBusy && get().session && get().user?.id !== 'dev-admin-id') {
              refreshedAt=Date.now();
              return applySession(get().session);
            }
          };
          const bindIdentity = () => {
            const state=get();
            if(state.previewExpiresAt!==expiry){
              clearTimeout(expiryTimer);expiry=state.previewExpiresAt;
              if(expiry)expiryTimer=setTimeout(()=>{
                set(s=>({profile:null,scopeRevision:s.scopeRevision+1}));
                if(get().session)void applySession(get().session);
              },Math.max(0,Date.parse(expiry)-Date.now())+50);
            }
            const next = state.session && state.user?.id !== 'dev-admin-id'
              ? state.originalProfile?.id : undefined;
            const effective=state.profile?.id;
            const key=next?`${next}:${effective}`:undefined;
            if (key === bindingKey) return;
            release?.(); bindingKey=key;
            release = next ? retainWorkspaceRealtime(next, ['users','departments'], refreshIdentity, () => {}, change =>
              !change.table || change.table === 'departments' || !change.new?.id && !change.old?.id
                || [next,effective].includes(Number(change.new?.id || change.old?.id))) : undefined;
          };
          useAuthStore.subscribe(bindIdentity);
          bindIdentity();

      }
      try {
        if (typeof window !== 'undefined') {
          localStorage.removeItem('kcoffee_dev_session');
        }
        const {data:{session},error}=await withDeadline(supabase.auth.getSession());
        if(error&&authEventVersion===startingEventVersion)throw error;
        await applySession(authEventVersion===startingEventVersion?session:observedAuthSession||null);
      } catch (error) {
        if(authEventVersion!==startingEventVersion){await applySession(observedAuthSession||null);return;}
        if (isInvalidAuthSession(error)) {
          clearSession(SESSION_EXPIRED_MESSAGE);
          return;
        }
        console.error('Error initializing auth:', error);
        set({loading:false,profile:null,authError:authFailureMessage(error)});
      }
      finally{initializing=false;}
    },

    devLogin: (rememberMe = true) => {
      const isAllowed = Boolean(import.meta.env.DEV && typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'));
      if (!isAllowed) {
        console.warn('devLogin is restricted to local development environment.');
        return;
      }
      localStorage.setItem('kcoffee_dev_session', 'true');
      localStorage.setItem('kcoffee_auth_remember', rememberMe ? 'true' : 'false');
      sessionStorage.setItem('kcoffee_session_active', 'true');
      const devProfile: StaffProfile = {
        id: 999999,
        auth_id: 'dev-admin-id',
        email: 'admin@local',
        name: 'Local Admin',
        avatar_url: null,
        role: 'admin',
        department_id: null,
        department_name: 'Local',
        employment_level: 'Manager',
        job_title: 'Administrator',
        is_active: true,
      };
      set({
        user: { id: 'dev-admin-id', email: 'admin@local', user_metadata: { full_name: 'Local Admin', role: 'admin', department_name: 'Local' } } as unknown as User,
        profile: devProfile, originalProfile: devProfile, session: { access_token: 'dev-token', refresh_token: 'dev-token' } as Session, authError:null, loading: false,
      });
    },

    updateUserMetadata: async (data) => {
      const epoch=sessionEpoch;
      const { user, profile, originalProfile } = get();
      if(!profile||get().previewBusy||originalProfile&&profile.id!==originalProfile.id)throw new Error('Khôi phục tài khoản gốc trước khi chỉnh sửa hồ sơ.');
      const fullName = data.full_name?.trim() || profile?.name;
      if (!user || !fullName) throw new Error('Full name is required');
      if (user.id === 'dev-admin-id') {
        set({ user: { ...user, user_metadata: { ...user.user_metadata, full_name: fullName, avatar_url: 'avatar_url' in data ? data.avatar_url : user.user_metadata?.avatar_url } } as User });
        return;
      }

      let updatedUser = user;
      if (import.meta.env.VITE_DASHBOARD_UNUSED_DRAFT_ACTIVATION !== 'true') {
        const { data: updatedAuth, error: authError } = await supabase.auth.updateUser({ data: { full_name: fullName, ...('avatar_url' in data ? { avatar_url: data.avatar_url } : {}) } });
        if (authError) throw authError;
        updatedUser = updatedAuth.user || user;
      }
      const fields = 'id, auth_id, email, name, avatar_url, role, department_id, employment_level, job_title, is_active';
      const { data: updatedProfile, error: profileError } = await supabase.from('users')
        .update({ name: fullName, initials: initialsFromName(fullName), ...('avatar_url' in data ? { avatar_url: data.avatar_url } : {}) }).eq('auth_id', user.id).select(fields).maybeSingle();
      if (profileError) throw profileError;
      if (!updatedProfile && import.meta.env.VITE_DASHBOARD_UNUSED_DRAFT_ACTIVATION === 'true') {
        throw new Error('Không tìm thấy hồ sơ đang đăng nhập.');
      }
      const departmentName = updatedProfile && 'department_name' in updatedProfile
        ? typeof updatedProfile.department_name === 'string' ? updatedProfile.department_name : null
        : profile?.department_name ?? null;
      const nextProfile = updatedProfile ? { ...updatedProfile, department_name: departmentName } as StaffProfile : profile;
      if(epoch===sessionEpoch)set({ profile: nextProfile, originalProfile: nextProfile, user: enrichUser(updatedUser, nextProfile) });
    },

    signOut: async () => {
      sessionEpoch++;
      try { if(get().originalProfile?.role==='admin')await stopAdminPreview(supabase); } catch { /* Logout still revokes the real Auth session. */ }
      try { await disablePush(); } catch { /* Auth session revocation also stops queued push. */ }
      try { await supabase.auth.signOut(); }
      catch (error) { console.error('Error signing out:', error); }
      finally {
        localStorage.removeItem('kcoffee_dev_session');
        localStorage.removeItem('kcoffee_auth_remember');
        sessionStorage.removeItem('kcoffee_session_active');
        set({ session: null, user: null, profile: null, originalProfile: null,previewExpiresAt:null,previewBusy:false,authError:null,loading:false });
      }
    },
  };
});

/** Auth/password/avatar operations still belong to the signed-in identity. */
export function assertOwnAuthAccount(){
 const {profile,originalProfile,previewBusy,previewExpiresAt}=useAuthStore.getState();
 if(!profile||!originalProfile||profile.id!==originalProfile.id||previewBusy||previewExpiresAt)throw new Error('Khôi phục tài khoản gốc trước khi chỉnh sửa hồ sơ hoặc mật khẩu.');
}
