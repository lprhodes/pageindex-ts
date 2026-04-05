'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, Lock } from 'lucide-react';

export default function LoginPage() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        // Store in sessionStorage for API calls
        sessionStorage.setItem('auth-token', password);
        router.push('/');
        router.refresh();
      } else {
        setError('Invalid password');
      }
    } catch {
      setError('Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{
      position: 'relative', zIndex: 1,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      minHeight: '100vh', padding: 24,
    }}>
      <div style={{ width: '100%', maxWidth: 360, textAlign: 'center' }}>
        <div style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 48, height: 48, borderRadius: 16,
          backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
          boxShadow: '0 8px 32px var(--accent-light)',
          marginBottom: 20,
        }}>
          <BookOpen color="var(--accent-main)" size={24} />
        </div>
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.02em' }}>
          Diolog PageIndex
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14, margin: '0 0 32px' }}>
          Enter password to continue
        </p>

        <form onSubmit={handleSubmit}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '4px 4px 4px 16px', borderRadius: 12,
            backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
            marginBottom: 16,
          }}>
            <Lock size={16} color="var(--text-tertiary)" />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoFocus
              style={{
                flex: 1, padding: '12px 0',
                backgroundColor: 'transparent', border: 'none',
                color: 'var(--text-primary)', fontSize: 15, outline: 'none',
              }}
            />
            <button
              type="submit"
              disabled={loading || !password}
              style={{
                padding: '10px 20px', borderRadius: 8,
                backgroundColor: loading ? 'var(--bg-elevated)' : 'var(--text-primary)',
                color: loading ? 'var(--text-secondary)' : 'var(--bg-base)',
                border: 'none', fontSize: 14, fontWeight: 600,
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            >
              {loading ? '...' : 'Enter'}
            </button>
          </div>
          {error && (
            <p style={{ color: 'var(--status-error)', fontSize: 13, margin: 0 }}>{error}</p>
          )}
        </form>
      </div>
    </div>
  );
}
