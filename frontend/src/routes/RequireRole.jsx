import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { loginUrl, roleHome } from '../auth/returnTo.js';
export default function RequireRole({ role }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate replace to={loginUrl(location.pathname + location.search)} />;
  if (user.role !== role) return <Navigate replace to={roleHome[user.role] || '/'} />;
  return <Outlet />;
}
