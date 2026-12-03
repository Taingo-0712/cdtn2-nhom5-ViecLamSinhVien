import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { roleHome } from '../auth/returnTo.js';
import { getProfile } from '../api/profileApi.js';

const roleLabels = { STUDENT: 'Sinh viên', EMPLOYER: 'Nhà tuyển dụng', ADMIN: 'Quản trị viên' };

export default function AccountDropdown() {
  const { user, token, signOut } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const container = useRef(null);
  const trigger = useRef(null);
  const displayName = name || user.email.split('@')[0];
  const words = displayName.trim().split(/\s+/u);
  const initials = (words.length > 1 ? words[0][0] + words.at(-1)[0] : displayName.slice(0, 2)).toLocaleUpperCase('vi');

  useEffect(() => { setOpen(false); }, [location.key]);
  useEffect(() => {
    if (user.role === 'ADMIN') return;
    const controller = new AbortController();
    getProfile(user.role, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setName((data.full_name || data.display_name || '').trim());
    }).catch(() => { /* Keep the login name available if the profile cannot load. */ });
    return () => controller.abort();
  }, [user.role, token, location.pathname]);
  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!container.current?.contains(event.target)) setOpen(false);
    }
    function escape(event) {
      if (event.key === 'Escape') {
        event.preventDefault(); setOpen(false); trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return <div className="account-dropdown" ref={container} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button type="button" className="account-trigger" ref={trigger} aria-label={'Tài khoản của ' + displayName}
      aria-expanded={open} aria-controls="account-dropdown-panel" onClick={() => setOpen(value => !value)}>
      <span className="account-avatar" aria-hidden="true">{initials}</span>
      <span className="account-trigger-name">{displayName}</span>
      <span className="account-chevron" aria-hidden="true">{open ? '▴' : '▾'}</span>
    </button>
    {open && <section id="account-dropdown-panel" className="account-panel" aria-label="Menu tài khoản">
      <div className="account-summary">
        <span className="account-role">{roleLabels[user.role]}</span>
        <strong className="account-name">{displayName}</strong>
        <span className="account-email">{user.email}</span>
      </div>
      <div className="account-links" onClick={() => setOpen(false)}>
        {user.role !== 'ADMIN' && <Link to={roleHome[user.role] + '/profile'}>Hồ sơ cá nhân</Link>}
        <button type="button" className="account-signout" onClick={signOut}>Đăng xuất</button>
      </div>
    </section>}
  </div>;
}
