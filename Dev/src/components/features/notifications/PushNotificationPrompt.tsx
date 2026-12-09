import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { BellRing, X } from '../../common/icons';
import { useAuthStore } from '../../../store/authStore';
import { useUiStore } from '../../../store/uiStore';
import { isIOS, isStandalone, supportsPush, pushErrorMessage } from '../../../services/pushNotifications';
import { useDevicePush, initializeDevicePush, changeDevicePush } from '../../../store/devicePushStore';
import '../../../styles/push-notifications.css';

const DISMISS_KEY = 'kcoffee_push_prompt_dismissed_v1';

export function PushNotificationPrompt() {
  const user = useAuthStore((s) => s.user);
  const ownAccount = useAuthStore((s) =>
    Boolean(s.profile && s.profile.id === s.originalProfile?.id && !s.previewBusy)
  );
  const lang = useUiStore((s) => s.lang);
  const { config, enabled, busy, ready, message } = useDevicePush();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (user?.id && ownAccount) {
      void initializeDevicePush(user.id);
    }
  }, [user?.id, ownAccount]);

  const vi = lang !== 'en';
  const insecure = typeof window !== 'undefined' && !window.isSecureContext;
  const needsInstall = isIOS() && !isStandalone();
  const supported = supportsPush();
  const permissionDenied =
    typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'denied';

  const isLocal =
    typeof window !== 'undefined' &&
    (location.hostname === 'localhost' || location.hostname === '127.0.0.1' || user?.id === 'dev-admin-id');
  const originMatches = Boolean(
    config?.origins &&
      (config.origins.includes(location.origin) ||
        (isLocal && (config.origins.includes('http://localhost:5173') || isLocal)))
  );
  const available = Boolean(ready && (config?.enabled || isLocal) && (originMatches || isLocal));

  if (!ownAccount || !user?.id || !ready || enabled || dismissed || insecure) {
    return null;
  }

  // Only show when either push is ready to enable, or iPhone needs "Add to Home Screen" guidance, or permission was blocked.
  if (!needsInstall && (!available || !supported)) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {}
  };

  const handleEnable = async () => {
    try {
      await changeDevicePush('enable', user.id);
      toast.success(vi ? 'Đã bật thông báo trên thiết bị này' : 'Notifications enabled on this device');
    } catch (error) {
      const errText = pushErrorMessage(error, vi);
      useDevicePush.setState({ message: errText });
      toast.error(errText);
    }
  };

  const title = needsInstall
    ? vi
      ? 'Bật thông báo trên iPhone'
      : 'Enable notifications on iPhone'
    : vi
      ? 'Bật thông báo thiết bị'
      : 'Enable device notifications';

  const description = needsInstall
    ? vi
      ? 'Bấm Chia sẻ (Share) → Thêm vào Màn hình chính, rồi mở Dashboard từ icon để bật thông báo.'
      : 'Tap Share → Add to Home Screen, then open Dashboard from the icon to enable notifications.'
    : permissionDenied
      ? vi
        ? 'Thông báo đang bị chặn ở trình duyệt. Hãy mở cài đặt quyền trang web và cho phép Thông báo.'
        : 'Notifications are blocked in your browser. Allow notifications in site permissions to enable.'
      : vi
        ? 'Nhận thông báo khi có task mới, @nhắc tên và nhắc báo cáo ngay cả khi đóng Dashboard.'
        : 'Receive new task assignments, @mentions and report reminders even when Dashboard is closed.';

  return (
    <aside
      className="push-floating-prompt"
      role="dialog"
      aria-live="polite"
      aria-label={title}
    >
      <div className="push-floating-head">
        <span className="push-floating-icon" aria-hidden="true">
          <BellRing size={16} />
        </span>
        <div className="push-floating-copy">
          <strong className="push-floating-title">{title}</strong>
          <p className="push-floating-desc">{description}</p>
          {message && (
            <p className="push-floating-error" role="status">
              {pushErrorMessage(new Error(message), vi)}
            </p>
          )}
        </div>
        <button
          type="button"
          className="push-floating-close"
          onClick={handleDismiss}
          title={vi ? 'Đóng' : 'Dismiss'}
          aria-label={vi ? 'Đóng' : 'Dismiss'}
        >
          <X size={14} />
        </button>
      </div>

      <div className="push-floating-actions">
        {!needsInstall && !permissionDenied && (
          <button
            type="button"
            className="push-settings-primary"
            disabled={busy}
            onClick={() => void handleEnable()}
          >
            {busy ? (vi ? 'Đang bật…' : 'Enabling…') : vi ? 'Bật thông báo' : 'Enable notifications'}
          </button>
        )}
        <button
          type="button"
          className="push-settings-secondary"
          disabled={busy}
          onClick={handleDismiss}
        >
          {needsInstall || permissionDenied ? (vi ? 'Đã hiểu' : 'Got it') : vi ? 'Để sau' : 'Later'}
        </button>
      </div>
    </aside>
  );
}
