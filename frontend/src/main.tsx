import React, { useState, useEffect, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { api, type User } from './api';
import { Login, Loading, ErrorBox } from './components/UI';
import { Dashboard } from './Dashboard';
import './style.css';
import './figma-polish.css';
import './ui-enhancements.css';
function App() {
    const [user, setUser] = useState<User | null>(null), [admin, setAdmin] = useState(false), [loading, setLoading] = useState(true), [error, setError] = useState('');
    const load = useCallback(async () => { setLoading(true); try { const data = await api<{ user: User | null; admin: boolean }>('/auth/me'); setUser(data.user); setAdmin(data.admin); setError(new URLSearchParams(location.search).has('auth') ? 'Google sign-in failed. Check your OAuth setup and try again.' : ''); } catch (e) { setError((e as Error).message) } finally { setLoading(false) } }, []);
    useEffect(() => { void load() }, [load]);
    const logout = async () => { try { await api('/auth/logout', { method: 'POST' }); setUser(null); setAdmin(false); history.replaceState(null, '', location.pathname) } catch (e) { setError((e as Error).message) } };
    return loading ? <div className="login"><Loading label="Checking session…" /></div> : !user ? <Login error={error} onRetry={load} /> : <><ErrorBox message={error} /><Dashboard user={user} admin={admin} onLogout={() => void logout()} /></>
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
