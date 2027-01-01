import React, { useState } from 'react';
import { apiFetch } from '../api/client';
import { LoginResponse } from '@coaching360/shared';

export const LoginPage: React.FC<{ onSuccess: (data: LoginResponse) => void }> = ({ onSuccess }) => {
  const [email, setEmail] = useState('owner@coaching360.local');
  const [password, setPassword] = useState('Owner@1234');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<LoginResponse>('/auth/login', null, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onSuccess(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mx-auto mt-16 max-w-sm space-y-4 rounded-2xl border bg-white p-6 shadow">
      <h1 className="text-xl font-bold text-slate-900">COACHING360 PRO</h1>
      {error && <p className="rounded bg-red-50 p-2 text-xs text-red-700">{error}</p>}
      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="w-full rounded-lg border p-2.5 text-sm"
        required
      />
      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="w-full rounded-lg border p-2.5 text-sm"
        required
      />
      <button disabled={loading} className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white">
        {loading ? 'Signing in...' : 'Sign In'}
      </button>
    </form>
  );
};