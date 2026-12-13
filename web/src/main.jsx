import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, Eye, EyeOff, FlaskConical, LoaderCircle, LockKeyhole, UserRound } from 'lucide-react';
import { request, errorMessage } from './api';
import Dashboard from './Dashboard';
import papers from './papers.svg';
import './style.css';

function Brand() {
  return <div className="brand"><img src="/notedesk.svg" width="40" height="40" alt="" />NoteDesk</div>;
}

function SignIn({ onLogin }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function login(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      onLogin(await request('login', null, 'POST', body));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <main id="top">
      <section className="hero sign-in" data-enter="">
        <div className="wrap">
          <div className="hero-text">
            <div className="intro">
              <Brand />
              <div className="intro-copy">
                <h1>Healthcare<br /><span>administration</span></h1>
                <p>Route office notes by priority and keep a record of every review.</p>
              </div>
              <img className="papers" src={papers} width="600" height="364" alt="" />
            </div>
            <form className="login-panel" aria-labelledby="login-title" onSubmit={login} aria-busy={busy}>
              <div className="login-title" id="login-title">Sign in</div>
              <p>Use your staff or administrator account.</p>
              <span className="sr-only" role="status">{busy && 'Signing in…'}</span>
              <div className="field">
                <label htmlFor="username">Username</label>
                <div className="input-icon">
                  <UserRound />
                  <input id="username" name="username" required autoComplete="username"
                    placeholder="Enter your username" readOnly={busy} autoCapitalize="none" />
                </div>
              </div>
              <div className="field">
                <label htmlFor="password">Password</label>
                <div className="input-icon">
                  <LockKeyhole />
                  <input id="password" name="password" required autoComplete="current-password"
                    placeholder="Enter your password" type={visible ? 'text' : 'password'} readOnly={busy} />
                  <button type="button" className="reveal" onClick={() => setVisible(!visible)}
                    title={visible ? 'Hide password' : 'Show password'}>
                    {visible ? <EyeOff /> : <Eye />}
                    <span className="sr-only">{visible ? 'Hide password' : 'Show password'}</span>
                  </button>
                </div>
              </div>
              {error && <p className="error" role="alert">{error}</p>}
              <button className="btn primary" disabled={busy}>
                {busy ? <><LoaderCircle className="spin" />Signing in…</> : <>Sign in <ArrowRight /></>}
              </button>
              <div className="demo"><FlaskConical />Synthetic notes only</div>
            </form>
          </div>
        </div>
      </section>
    </main>
  );
}

function App() {
  const [session, setSession] = useState(null);
  return <>
    <a href="#top" className="skip-link">Skip to content</a>
    {session
      ? <Dashboard session={session} onLogout={() => setSession(null)}><Brand /></Dashboard>
      : <SignIn onLogin={setSession} />}
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
