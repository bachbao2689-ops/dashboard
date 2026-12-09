import { lazy, StrictMode, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './index.css';
import './styles/theme.css';
import './styles/dashboard-motion.css';
import './styles/dashboard-liquid-glass-metal.css';
import { Login } from './pages/auth/Login';
import { SetCloudflarePassword } from './pages/auth/SetCloudflarePassword';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { DashboardToastHost } from './components/common/DashboardToastHost';
import { ActionButton } from './components/common/ActionButton';
import { LogOut } from './components/common/icons';
import { useAuthStore } from './store/authStore';

const WorkflowManagement = lazy(async () => ({
  default: (await import('./pages/WorkflowManagement')).WorkflowManagement,
}));

function TrialWorkflow() {
  const signOut = useAuthStore(state => state.signOut);
  return <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
    <header className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 text-sm text-slate-700 dark:text-slate-200">
      <p>Cloudflare staging · Dữ liệu mẫu · Xem Workflow và duyệt Phase</p>
      <ActionButton icon={<LogOut size={16} />} onClick={() => void signOut()}>Đăng xuất</ActionButton>
    </header>
    <main className="p-4">
      <Suspense fallback={<p role="status">Đang tải Workflow…</p>}><WorkflowManagement /></Suspense>
    </main>
  </div>;
}

function TrialApp() {
  useEffect(() => { void useAuthStore.getState().initialize(); }, []);
  return <BrowserRouter>
    <DashboardToastHost />
    <Routes>
      <Route path="/activate" element={<SetCloudflarePassword />} />
      <Route path="/login" element={<Login />} />
      <Route path="/workflow" element={<ProtectedRoute><TrialWorkflow /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/workflow" replace />} />
    </Routes>
  </BrowserRouter>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><TrialApp /></StrictMode>);
