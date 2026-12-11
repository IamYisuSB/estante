import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api, queryClient } from '../lib/api';
import { Brand } from './Brand';

export function Login() {
  const status = useQuery({ queryKey: ['auth-status'], queryFn: api.auth.status });
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const register = mode === 'register';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { user } = register
        ? await api.auth.register(email, name, password)
        : await api.auth.login(email, password);
      queryClient.setQueryData(['me'], user);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-full place-items-center bg-[#fbfaf7] px-4">
      <form onSubmit={submit} className="paper w-full max-w-sm rounded-md border border-ink/15 p-7 shadow-[3px_3px_0_rgba(10,10,10,.08)]">
        <Brand size="lg" />
        <h1 className="mt-6 font-serif text-xl">{register ? 'Crea tu cuenta' : 'Entra en tu biblioteca'}</h1>

        <div className="mt-5 space-y-3.5">
          {register && (
            <div>
              <label className="label" htmlFor="name">Nombre</label>
              <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
            </div>
          )}
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
              autoFocus={!register}
            />
          </div>
          <div>
            <label className="label" htmlFor="password">Contraseña</label>
            <input
              id="password"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={register ? 'new-password' : 'current-password'}
              minLength={register ? 8 : undefined}
              required
            />
          </div>
        </div>

        {error && <p className="mt-3.5 text-[13px] text-danger">{error}</p>}

        <button className="btn btn-primary mt-5 h-9 w-full justify-center" disabled={busy}>
          {busy ? 'Un momento…' : register ? 'Crear cuenta' : 'Entrar'}
        </button>

        {status.data?.registrationOpen && (
          <p className="mt-4 text-center text-[13px] text-ink/55">
            {register ? '¿Ya tienes cuenta? ' : '¿Primera vez? '}
            <button
              type="button"
              className="font-medium text-ink underline decoration-accent decoration-2 underline-offset-2"
              onClick={() => {
                setMode(register ? 'login' : 'register');
                setError('');
              }}
            >
              {register ? 'Entrar' : 'Crear cuenta'}
            </button>
          </p>
        )}
      </form>
    </div>
  );
}
