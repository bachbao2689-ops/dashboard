import { create } from 'zustand';
import { userCache } from '../lib/userCache';
import { useAuthStore } from './authStore';

interface UiState {
  theme: 'light' | 'dark';
  lang: 'en' | 'vi';
  isSidebarOpen: boolean;
  isSidebarCollapsed: boolean;
  introFinished: boolean;
  isScanMode: boolean;
  notificationsMuted: boolean;
  introDisabled: boolean;
  setIntroFinished: (finished: boolean) => void;
  setIsScanMode: (scan: boolean) => void;
  toggleTheme: () => void;
  setLang: (lang: 'en' | 'vi') => void;
  toggleSidebar: () => void;
  toggleSidebarCollapsed: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setNotificationsMuted: (muted: boolean) => void;
  toggleNotificationsMuted: () => void;
  setIntroDisabled: (disabled: boolean) => void;
  toggleIntroDisabled: () => void;
  syncWithUser: () => void;
}

const INTRO_DISABLED_BOOT_KEY = 'kcoffee_intro_disabled_v1';
const readBootIntroDisabled = () => {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(INTRO_DISABLED_BOOT_KEY) === 'true';
  } catch {
    return false;
  }
};
const writeBootIntroDisabled = (disabled: boolean) => {
  if (typeof window === 'undefined') return;
  try {
    if (disabled) window.localStorage.setItem(INTRO_DISABLED_BOOT_KEY, 'true');
    else window.localStorage.removeItem(INTRO_DISABLED_BOOT_KEY);
  } catch {
    // Ignore storage errors
  }
};

export const useUiStore = create<UiState>((set) => ({
  theme: 'light',
  lang: 'vi',
  isSidebarOpen: true,
  isSidebarCollapsed: false,
  introFinished: true,
  isScanMode: false,
  notificationsMuted: false,
  introDisabled: readBootIntroDisabled(),
  setIntroFinished: (introFinished) => set({ introFinished }),
  setIsScanMode: (isScanMode) => set({ isScanMode }),
  toggleTheme: () => {
    const profileId = useAuthStore.getState().profile?.id;
    set((state) => {
      const newTheme = state.theme === 'light' ? 'dark' : 'light';
      if (newTheme === 'dark') document.documentElement.classList.add('dark');
      else document.documentElement.classList.remove('dark');
      userCache.set(profileId, 'theme', newTheme);
      return { theme: newTheme };
    });
  },
  setLang: (lang) => {
    const profileId = useAuthStore.getState().profile?.id;
    userCache.set(profileId, 'lang', lang);
    set({ lang });
  },
  toggleSidebar: () => {
    const profileId = useAuthStore.getState().profile?.id;
    set((state) => {
      const newState = !state.isSidebarOpen;
      userCache.set(profileId, 'sidebar', newState);
      return { isSidebarOpen: newState };
    });
  },
  toggleSidebarCollapsed: () => {
    const profileId = useAuthStore.getState().profile?.id;
    set((state) => {
      const nextCollapsed = !state.isSidebarCollapsed;
      userCache.set(profileId, 'sidebar_collapsed', nextCollapsed);
      return { isSidebarCollapsed: nextCollapsed };
    });
  },
  setSidebarCollapsed: (collapsed: boolean) => {
    const profileId = useAuthStore.getState().profile?.id;
    userCache.set(profileId, 'sidebar_collapsed', collapsed);
    set({ isSidebarCollapsed: collapsed });
  },
  setNotificationsMuted: (muted: boolean) => {
    const profileId = useAuthStore.getState().profile?.id;
    userCache.set(profileId, 'notificationsMuted', muted);
    set({ notificationsMuted: muted });
  },
  toggleNotificationsMuted: () => {
    const profileId = useAuthStore.getState().profile?.id;
    set((state) => {
      const next = !state.notificationsMuted;
      userCache.set(profileId, 'notificationsMuted', next);
      return { notificationsMuted: next };
    });
  },
  setIntroDisabled: (disabled: boolean) => {
    const profileId = useAuthStore.getState().profile?.id;
    userCache.set(profileId, 'intro_disabled', disabled);
    writeBootIntroDisabled(disabled);
    set({ introDisabled: disabled });
  },
  toggleIntroDisabled: () => {
    const profileId = useAuthStore.getState().profile?.id;
    set((state) => {
      const next = !state.introDisabled;
      userCache.set(profileId, 'intro_disabled', next);
      writeBootIntroDisabled(next);
      return { introDisabled: next };
    });
  },
  syncWithUser: () => {
    const profileId = useAuthStore.getState().profile?.id;
    if (!profileId) {
      document.documentElement.classList.remove('dark');
      writeBootIntroDisabled(false);
      set({ theme: 'light', lang: 'vi', isSidebarOpen: true, notificationsMuted: false, introDisabled: false });
      return;
    }
    
    const cachedTheme = userCache.get<'light' | 'dark'>(profileId, 'theme', 'light');
    const cachedLang = userCache.get<'en' | 'vi'>(profileId, 'lang', 'vi');
    const cachedSidebar = userCache.get<boolean>(profileId, 'sidebar', true);
    const cachedCollapsed = userCache.get<boolean>(profileId, 'sidebar_collapsed', false);
    const cachedNotificationsMuted = userCache.get<boolean>(profileId, 'notificationsMuted', false);
    const cachedIntroDisabled = userCache.get<boolean>(profileId, 'intro_disabled', false);
    writeBootIntroDisabled(cachedIntroDisabled);
    
    if (cachedTheme === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    
    set({ theme: cachedTheme, lang: cachedLang, isSidebarOpen: cachedSidebar, isSidebarCollapsed: cachedCollapsed, notificationsMuted: cachedNotificationsMuted, introDisabled: cachedIntroDisabled });
  }
}));

// Automatically sync when profile changes
useAuthStore.subscribe((state, prevState) => {
  if (state.profile?.id !== prevState.profile?.id) {
    useUiStore.getState().syncWithUser();
  }
});

for (const key of ['theme', 'lang', 'sidebar', 'sidebar_collapsed', 'notificationsMuted', 'intro_disabled']) {
  let unsubscribe = () => {};
  const bind = (userId?: number) => {
    unsubscribe();
    if (userId == null) return;
    unsubscribe = userCache.subscribe(userId, key, () => useUiStore.getState().syncWithUser());
  };
  bind(useAuthStore.getState().profile?.id);
  useAuthStore.subscribe((state, previous) => {
    if (state.profile?.id !== previous.profile?.id) bind(state.profile?.id);
  });
}
