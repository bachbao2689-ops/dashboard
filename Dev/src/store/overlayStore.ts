import { create } from 'zustand';

interface OverlayState {
  taskDetails: number;
  mobileSearchOpen: boolean;
}

export const useOverlayStore = create<OverlayState>(() => ({
  taskDetails: 0,
  mobileSearchOpen: false,
}));

export function retainTaskDetail() {
  useOverlayStore.setState((state) => ({ taskDetails: state.taskDetails + 1 }));
  let retained = true;
  return () => {
    if (!retained) return;
    retained = false;
    useOverlayStore.setState((state) => ({ taskDetails: Math.max(0, state.taskDetails - 1) }));
  };
}

export function openMobileSearch() {
  useOverlayStore.setState({ mobileSearchOpen: true });
}

export function closeMobileSearch() {
  useOverlayStore.setState({ mobileSearchOpen: false });
}
