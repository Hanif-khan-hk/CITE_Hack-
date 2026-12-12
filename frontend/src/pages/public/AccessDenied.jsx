import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Brand } from '../../components/Layout';

export default function AccessDenied() {
  const { user, logout } = useAuth();
  return (
    <div className="grid min-h-screen place-items-center p-4">
      <div className="panel max-w-md p-8 text-center">
        <div className="mb-6 flex justify-center"><Brand /></div>
        <p className="stamp text-bad">403 · No entry</p>
        <h1 className="mt-6 text-2xl font-extrabold">This page belongs to another portal</h1>
        <p className="mt-2 text-sm text-muted">
          You are signed in as a <b>{user?.role || 'guest'}</b>. Admin pages are locked for students, and the API refuses the same requests with
          a <span className="mono">403</span>, so typing the URL does not help.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3"><Link to={user ? (user.role === 'admin' ? '/admin' : '/student') : '/login'} className="btn btn-ink">Back to my portal</Link>
          {user && <Link to="/login" onClick={logout} className="btn btn-signal">Switch account</Link>}</div>
      </div>
    </div>
  );
}
