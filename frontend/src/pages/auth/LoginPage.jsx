import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { login } from '../../api/authApi.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { loginDestination, safeReturnTo } from '../../auth/returnTo.js';
import '../../styles/auth.css';
export default function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [query] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const returnTo = query.getAll('return_to').length === 1 ? query.get('return_to') : null;
  const registerReturn = safeReturnTo(returnTo,'STUDENT');
  if (user) return <Navigate replace to={loginDestination(returnTo, user.role)} />;
  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true; setBusy(true); setError('');
    try {
      const { data } = await login({ email, password });
      setPassword(''); signIn(data);
      navigate(loginDestination(returnTo, data.user.role), { replace: true });
    } catch (failure) {
      setError(failure.code === 'INVALID_CREDENTIALS' ? 'Email hoặc mật khẩu không đúng.' : failure.code === 'ACCOUNT_LOCKED' ? 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.' : failure.code === 'VALIDATION_ERROR' ? 'Vui lòng kiểm tra email và mật khẩu.' : 'Chưa thể đăng nhập. Vui lòng thử lại.');
    } finally { pending.current = false; setBusy(false); }
  }
  return <main id="main-content" className="site-container auth-page"><section className="auth-intro"><p className="section-kicker">VIỆC LÀM SINH VIÊN</p><h1>Chào mừng <br />bạn trở lại<span className="green-dot">.</span></h1><p>Đăng nhập để tiếp tục hành trình của bạn.</p><Link to="/">← Khám phá cơ hội việc làm</Link></section><section className="auth-card" aria-labelledby="login-title"><span className="auth-symbol" aria-hidden="true">↗</span><h2 id="login-title">Đăng nhập</h2><p>Dùng tài khoản sinh viên, nhà tuyển dụng hoặc quản trị viên đã được cấp.</p>{returnTo && <p className="auth-return-note">Sinh viên sẽ được quay lại trang đã chọn sau khi đăng nhập.</p>}<form onSubmit={submit} aria-busy={busy}>
    <label htmlFor="login-email">Email</label><input id="login-email" name="email" type="email" autoComplete="username" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} disabled={busy} />
    <label htmlFor="login-password">Mật khẩu</label><div className="password-input"><input id="login-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} disabled={busy} /><button type="button" aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? 'Ẩn' : 'Hiện'}</button></div>
    {error && <p className="auth-error" role="alert">{error}</p>}<button type="submit" className="primary-button auth-submit" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập →'}</button>
    </form>{location.state?.registered && <p className="auth-return-note" role="status">Đăng ký thành công. Vui lòng đăng nhập để tiếp tục.</p>}<p>Chưa có tài khoản? <Link to={'/register'+(registerReturn ? '?'+new URLSearchParams({return_to:registerReturn}) : '')}>Đăng ký</Link></p><p className="auth-footnote">Thông tin đăng nhập của bạn được giữ riêng tư.</p></section></main>;
}
