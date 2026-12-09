import { create } from 'zustand';
import { userCache } from '../lib/userCache';
import { useAuthStore } from './authStore';

export type LiquidGlassPreset = 'smooth' | 'balanced' | 'deep';
export type LiquidGlassStyle = 'base' | 'metal-blue';

export interface LiquidGlassSettings {
  opacity: number;
  blur: number;
  saturation: number;
  displacement: number;
  lightAngle?: number;
  rimAngle?: number;
  rimWidth?: number;
  preset?: LiquidGlassPreset;
  style?: LiquidGlassStyle;
}

export const LIQUID_GLASS_PRESETS: Record<LiquidGlassPreset, Omit<LiquidGlassSettings, 'preset' | 'style'>> = {
  smooth: { opacity: 0.9, blur: 0, saturation: 100, displacement: 20 },
  balanced: { opacity: 0.72, blur: 10, saturation: 135, displacement: 35 },
  deep: { opacity: 0.74, blur: 16, saturation: 160, displacement: 56 },
};

export const DEFAULT_LIQUID_GLASS: LiquidGlassSettings = {
  opacity: 0.74,
  blur: 17,
  saturation: 185,
  displacement: 52,
  lightAngle: 0,
  rimAngle: 57,
  rimWidth: 0.5,
  preset: 'deep',
  style: 'metal-blue',
};

const LIQUID_GLASS_KEY = 'kcoffee.ui.liquid_glass';

function applyLiquidGlassCssVars(lg: LiquidGlassSettings) {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  const root = el.style;
  const mode: LiquidGlassPreset = lg.preset || (lg.blur === 0 ? 'smooth' : lg.blur >= 14 ? 'deep' : 'balanced');
  const style: LiquidGlassStyle = lg.style === 'base' ? 'base' : 'metal-blue';
  el.setAttribute('data-lg-mode', mode);
  if (style === 'metal-blue') {
    el.setAttribute('data-material', 'metal');
  } else {
    el.removeAttribute('data-material');
  }
  root.setProperty('--lg-opacity', String(lg.opacity));
  root.setProperty('--lg-blur', `${lg.blur}px`);
  root.setProperty('--lg-saturation', `${lg.saturation}%`);
  const glowStrength = Math.max(0.2, Math.min(2.2, 0.25 + ((lg.saturation - 100) / 120) * 1.75));
  root.setProperty('--lg-bg-glow-strength', glowStrength.toFixed(3));
  const metalIntensity = Math.max(0, Math.min(1, lg.displacement / 80));
  root.setProperty('--lg-rim-opacity', String(metalIntensity));
  root.setProperty('--lg-metal-intensity', metalIntensity.toFixed(3));
  const lightAngle = typeof lg.lightAngle === 'number' && Number.isFinite(lg.lightAngle)
    ? Math.max(0, Math.min(360, Math.round(lg.lightAngle)))
    : 45;
  const rimAngle = typeof lg.rimAngle === 'number' && Number.isFinite(lg.rimAngle)
    ? Math.max(0, Math.min(360, Math.round(lg.rimAngle)))
    : 45;
  root.setProperty('--lg-light-angle', `${lightAngle}deg`);
  root.setProperty('--lg-rim-angle', `${rimAngle}deg`);
  root.setProperty('--lg-sheen-angle', `${rimAngle}deg`);
  const lightRad = ((lightAngle - 90) * Math.PI) / 180;
  const cos = Math.cos(lightRad);
  const sin = Math.sin(lightRad);
  // Project onto the exact outer viewport perimeter/corners so both ambient glows always radiate inward from the corners/edges
  const edgeScale = 50 / Math.max(Math.abs(cos), Math.abs(sin), 0.0001);
  root.setProperty('--lg-light-x', `${(50 + cos * edgeScale).toFixed(1)}%`);
  root.setProperty('--lg-light-y', `${(50 + sin * edgeScale).toFixed(1)}%`);
  root.setProperty('--lg-light-x-opp', `${(50 - cos * edgeScale).toFixed(1)}%`);
  root.setProperty('--lg-light-y-opp', `${(50 - sin * edgeScale).toFixed(1)}%`);
  root.setProperty('--lg-bevel-x', `${(-cos * 1.6).toFixed(2)}px`);
  root.setProperty('--lg-bevel-y', `${(-sin * 1.6).toFixed(2)}px`);
  root.setProperty('--lg-bevel-x-neg', `${(cos * 1.3).toFixed(2)}px`);
  root.setProperty('--lg-bevel-y-neg', `${(sin * 1.3).toFixed(2)}px`);
  root.setProperty('--lg-bounce-x', `${(-cos * 4.5).toFixed(2)}px`);
  root.setProperty('--lg-bounce-y', `${(-sin * 4.5).toFixed(2)}px`);
  root.setProperty('--lg-shadow-x', `${(-cos * 5).toFixed(2)}px`);
  root.setProperty('--lg-shadow-y', `${(-sin * 5 + 6).toFixed(2)}px`);
  const rimWidth = typeof lg.rimWidth === 'number' && Number.isFinite(lg.rimWidth)
    ? Math.max(0, Math.min(4, Math.round(lg.rimWidth * 4) / 4))
    : (DEFAULT_LIQUID_GLASS.rimWidth ?? 0);
  root.setProperty('--lg-rim-width', `${rimWidth}px`);
}

function normalizeLiquidGlass(p: Partial<LiquidGlassSettings>): LiquidGlassSettings {
  const blur = typeof p.blur === 'number' ? Math.max(0, Math.min(32, p.blur)) : DEFAULT_LIQUID_GLASS.blur;
  return {
    opacity: typeof p.opacity === 'number' ? Math.max(0.1, Math.min(0.96, p.opacity)) : DEFAULT_LIQUID_GLASS.opacity,
    blur,
    saturation: typeof p.saturation === 'number' ? Math.max(100, Math.min(220, p.saturation)) : DEFAULT_LIQUID_GLASS.saturation,
    displacement: typeof p.displacement === 'number' ? Math.max(0, Math.min(80, p.displacement)) : DEFAULT_LIQUID_GLASS.displacement,
    lightAngle: typeof p.lightAngle === 'number' && Number.isFinite(p.lightAngle) ? Math.max(0, Math.min(360, Math.round(p.lightAngle))) : DEFAULT_LIQUID_GLASS.lightAngle,
    rimAngle: typeof p.rimAngle === 'number' && Number.isFinite(p.rimAngle) ? Math.max(0, Math.min(360, Math.round(p.rimAngle))) : DEFAULT_LIQUID_GLASS.rimAngle,
    rimWidth: typeof p.rimWidth === 'number' && Number.isFinite(p.rimWidth) ? Math.max(0, Math.min(4, Math.round(p.rimWidth * 4) / 4)) : DEFAULT_LIQUID_GLASS.rimWidth,
    preset: p.preset === 'smooth' || p.preset === 'balanced' || p.preset === 'deep'
      ? p.preset
      : blur === 0 ? 'smooth' : blur >= 14 ? 'deep' : 'balanced',
    style: p.style === 'base' ? 'base' : 'metal-blue',
  };
}

function readLiquidGlass(): LiquidGlassSettings {
  if (typeof window === 'undefined') return DEFAULT_LIQUID_GLASS;
  try {
    const raw = window.localStorage.getItem(LIQUID_GLASS_KEY);
    if (raw) {
      return normalizeLiquidGlass(JSON.parse(raw) as Partial<LiquidGlassSettings>);
    }
    const reduced =
      window.matchMedia?.('(prefers-reduced-transparency: reduce)').matches ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return { ...LIQUID_GLASS_PRESETS.smooth, preset: 'smooth', style: 'metal-blue' };
  } catch {
    // ignore
  }
  return DEFAULT_LIQUID_GLASS;
}

function writeLiquidGlass(lg: LiquidGlassSettings) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LIQUID_GLASS_KEY, JSON.stringify(lg));
  } catch {
    // ignore
  }
}

const initialLiquidGlass = readLiquidGlass();
applyLiquidGlassCssVars(initialLiquidGlass);

interface UiState {
  theme: 'light' | 'dark';
  lang: 'en' | 'vi';
  isSidebarOpen: boolean;
  isSidebarCollapsed: boolean;
  introFinished: boolean;
  isScanMode: boolean;
  notificationsMuted: boolean;
  introDisabled: boolean;
  liquidGlass: LiquidGlassSettings;
  setLiquidGlass: (patch: Partial<LiquidGlassSettings>) => void;
  setLiquidGlassPreset: (preset: LiquidGlassPreset) => void;
  setLiquidGlassStyle: (style: LiquidGlassStyle) => void;
  resetLiquidGlass: () => void;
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
  liquidGlass: initialLiquidGlass,
  setLiquidGlass: (patch) => {
    set((state) => {
      const nextBlur = patch.blur !== undefined ? Math.max(0, Math.min(32, patch.blur)) : state.liquidGlass.blur;
      const derivedPreset: LiquidGlassPreset =
        patch.preset !== undefined
          ? patch.preset
          : patch.blur !== undefined
            ? (nextBlur === 0 ? 'smooth' : nextBlur >= 14 ? 'deep' : 'balanced')
            : (state.liquidGlass.preset || (nextBlur === 0 ? 'smooth' : nextBlur >= 14 ? 'deep' : 'balanced'));
      const next: LiquidGlassSettings = {
        opacity: patch.opacity !== undefined ? Math.max(0.1, Math.min(0.96, patch.opacity)) : state.liquidGlass.opacity,
        blur: nextBlur,
        saturation: patch.saturation !== undefined ? Math.max(100, Math.min(220, patch.saturation)) : state.liquidGlass.saturation,
        displacement: patch.displacement !== undefined ? Math.max(0, Math.min(80, patch.displacement)) : state.liquidGlass.displacement,
        lightAngle: patch.lightAngle !== undefined && Number.isFinite(patch.lightAngle) ? Math.max(0, Math.min(360, Math.round(patch.lightAngle))) : (state.liquidGlass.lightAngle ?? 45),
        rimAngle: patch.rimAngle !== undefined && Number.isFinite(patch.rimAngle) ? Math.max(0, Math.min(360, Math.round(patch.rimAngle))) : (state.liquidGlass.rimAngle ?? 45),
        rimWidth: patch.rimWidth !== undefined && Number.isFinite(patch.rimWidth) ? Math.max(0, Math.min(4, Math.round(patch.rimWidth * 4) / 4)) : (state.liquidGlass.rimWidth ?? DEFAULT_LIQUID_GLASS.rimWidth ?? 0),
        preset: derivedPreset,
        style: patch.style !== undefined ? patch.style : (state.liquidGlass.style || 'metal-blue'),
      };
      applyLiquidGlassCssVars(next);
      writeLiquidGlass(next);
      const profileId = useAuthStore.getState().profile?.id;
      if (profileId != null) userCache.set(profileId, 'liquidGlass', next);
      return { liquidGlass: next };
    });
  },
  setLiquidGlassPreset: (preset) => {
    set((state) => {
      const next: LiquidGlassSettings = {
        ...LIQUID_GLASS_PRESETS[preset],
        preset,
        style: state.liquidGlass.style || 'metal-blue',
      };
      applyLiquidGlassCssVars(next);
      writeLiquidGlass(next);
      const profileId = useAuthStore.getState().profile?.id;
      if (profileId != null) userCache.set(profileId, 'liquidGlass', next);
      return { liquidGlass: next };
    });
  },
  setLiquidGlassStyle: (style) => {
    set((state) => {
      const next: LiquidGlassSettings = {
        ...state.liquidGlass,
        style,
      };
      applyLiquidGlassCssVars(next);
      writeLiquidGlass(next);
      const profileId = useAuthStore.getState().profile?.id;
      if (profileId != null) userCache.set(profileId, 'liquidGlass', next);
      return { liquidGlass: next };
    });
  },
  resetLiquidGlass: () => {
    const next = { ...DEFAULT_LIQUID_GLASS };
    applyLiquidGlassCssVars(next);
    writeLiquidGlass(next);
    const profileId = useAuthStore.getState().profile?.id;
    if (profileId != null) userCache.set(profileId, 'liquidGlass', next);
    set({ liquidGlass: next });
  },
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
    const cachedLiquidGlass = userCache.get<Partial<LiquidGlassSettings> | null>(profileId, 'liquidGlass', null);
    const nextLiquidGlass = cachedLiquidGlass ? normalizeLiquidGlass(cachedLiquidGlass) : readLiquidGlass();
    writeBootIntroDisabled(cachedIntroDisabled);
    applyLiquidGlassCssVars(nextLiquidGlass);
    writeLiquidGlass(nextLiquidGlass);
    
    if (cachedTheme === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    
    set({ theme: cachedTheme, lang: cachedLang, isSidebarOpen: cachedSidebar, isSidebarCollapsed: cachedCollapsed, notificationsMuted: cachedNotificationsMuted, introDisabled: cachedIntroDisabled, liquidGlass: nextLiquidGlass });
  }
}));

// Automatically sync when profile changes
useAuthStore.subscribe((state, prevState) => {
  if (state.profile?.id !== prevState.profile?.id) {
    useUiStore.getState().syncWithUser();
  }
});

for (const key of ['theme', 'lang', 'sidebar', 'sidebar_collapsed', 'notificationsMuted', 'intro_disabled', 'liquidGlass']) {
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
