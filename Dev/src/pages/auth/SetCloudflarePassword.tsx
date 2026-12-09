import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import '../../styles/login-carousel.css';

export function SetCloudflarePassword() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '');
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const validLink = /^[0-9a-f]{64}$/.test(token);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validLink || saving.current) return;
    const password = new FormData(event.currentTarget).get('new-password');
    if (typeof password !== 'string') return;
    saving.current = true;
    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/auth/enroll', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setError(body?.error || 'Chưa lưu được mật khẩu. Vui lòng thử lại.');
        return;
      }
      window.history.replaceState(window.history.state, '', window.location.pathname);
      setComplete(true);
    } catch {
      setError('Chưa kết nối được máy chủ. Vui lòng thử lại.');
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return <div className="login-carousel-page">
    <div className="login-bg-layer is-active bg-[url('/login/concept-2.png')]" aria-hidden="true" />
    <main className="login-composition">
      <section className="login-card text-white">
        <h1 className="mb-4 text-2xl font-bold">Đặt mật khẩu Dashboard</h1>
        {complete ? <>
          <p role="status" className="mb-4">Đã lưu mật khẩu. Dùng Gmail hiện tại để đăng nhập.</p>
          <Link className="underline" to="/login">Đi tới đăng nhập</Link>
        </> : validLink ? <form className="grid gap-3" onSubmit={submit}>
          <label htmlFor="new-password">Mật khẩu mới</label>
          <input className="rounded-xl bg-white px-3 py-2 text-slate-950" id="new-password" name="new-password"
            type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={128}
            aria-describedby="password-hint" required />
          <p id="password-hint" className="text-sm">Dùng ít nhất 12 ký tự.</p>
          <button className="justify-self-start underline" type="button" aria-pressed={visible}
            onClick={() => setVisible(value => !value)}>Hiện mật khẩu</button>
          {error && <p role="alert">{error}</p>}
          <button className="rounded-xl bg-emerald-900 px-4 py-2 font-semibold" disabled={pending} type="submit">
            {pending ? 'Đang lưu…' : 'Lưu mật khẩu'}
          </button>
        </form> : <p role="alert">Mở link kích hoạt riêng được cấp cho tài khoản của bạn.</p>}
      </section>
    </main>
  </div>;
}
