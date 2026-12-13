import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle, CheckCheck, CheckCircle2, CircleAlert, CircleMinus, Flag, Folder,
  Inbox, LogOut, RefreshCw, Search, SearchX, ShieldCheck, SlidersHorizontal, UserRound, X,
} from 'lucide-react';
import { request, errorMessage } from './api';
import NoteForm from './NoteForm';
import NoteCard from './NoteCard';
import { defaults, selectQueue } from './queue';

const metrics = [
  ['all', Inbox], ['critical', CircleAlert], ['urgent', ArrowUpCircle],
  ['routine', CircleMinus], ['flagged', Flag],
];

function Summary({ counts, selected, onSelect }) {
  return (
    <div className="filters" role="group" aria-label="Filter notes by priority or flag">
      {metrics.map(([name, Icon]) => (
        <button key={name} className="filter" data-tone={name} aria-pressed={selected === name}
          onClick={() => onSelect(selected === name ? 'all' : name)}>
          <span className="filter-name"><Icon />
            <span>{name === 'all' ? <>All<span className="suffix"> notes</span></>
              : name[0].toUpperCase() + name.slice(1)}</span>
          </span>
          <strong>{counts ? counts[name] : '–'}</strong>
          {name !== 'all' && <span className="meter" aria-hidden="true">
            <span style={{ width: counts?.all ? 100 * counts[name] / counts.all + '%' : 0 }} />
          </span>}
        </button>
      ))}
    </div>
  );
}

function Categories({ categories, value, onChange }) {
  return (
    <div className="categories">
      <div role="group" aria-label="Filter by category">
        <p>Categories</p>
        {categories.map(category => (
          <button key={category} aria-pressed={category === value}
            onClick={() => onChange(value === category ? 'all' : category)}>
            <Folder />{category}{value === category && <X />}
          </button>
        ))}
      </div>
      <select aria-label="Filter by category" value={value} onChange={e => onChange(e.target.value)}>
        <option value="all">All categories</option>
        {categories.map(category => <option key={category}>{category}</option>)}
      </select>
    </div>
  );
}

function EmptyState({ reviewed, filtered, reset }) {
  return (
    <div className="panel empty">
      {filtered ? <SearchX /> : reviewed ? <CheckCheck /> : <Inbox />}
      <h2>{filtered ? 'No matching notes' : reviewed ? 'No reviews yet' : 'No open notes'}</h2>
      {filtered
        ? <button className="btn secondary" onClick={reset}>Clear filters</button>
        : <p>{reviewed ? 'Decisions and audit history will appear here.'
          : 'Submit a synthetic note to add it to the queue.'}</p>}
    </div>
  );
}

export default function Dashboard({ session, onLogout, children }) {
  const [tab, setTab] = useState('open');
  const [revision, setRevision] = useState(0);
  const [notes, setNotes] = useState(null);
  const [queueError, setQueueError] = useState('');
  const [filters, setFilters] = useState(defaults);
  const [saving, setSaving] = useState(null);
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState('');
  const [edits, setEdits] = useState({});
  const search = useRef(null);
  const title = useRef(null);
  const reviewed = tab === 'reviewed';
  const admin = session.role === 'admin';
  const loading = !notes && !queueError;
  const busy = saving !== null;
  const dirty = Boolean(draft.trim() || Object.keys(edits).length);
  const { rows, counts } = selectQueue(notes || [], filters);
  const filtered = filters.search || filters.category !== 'all' || filters.priority !== 'all' || filters.changed;

  useEffect(() => {
    title.current.focus();
    function shortcut(event) {
      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey &&
          !event.target.matches('input, textarea, select')) {
        event.preventDefault();
        search.current.focus();
      }
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);

  useEffect(() => {
    if (!dirty) return;
    function warn(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 8000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    let active = true;
    request('notes?status=' + tab, session.token)
      .then(data => {
        if (!active) return;
        setNotes(data);
        if (tab === 'open') {
          const ids = new Set(data.map(note => note._id));
          setEdits(previous => Object.fromEntries(Object.entries(previous).filter(([id]) => ids.has(id))));
        }
      })
      .catch(err => { if (active) setQueueError(errorMessage(err)); });
    return () => { active = false; };
  }, [session.token, tab, revision]);

  function update(changes) {
    setFilters(current => ({ ...current, ...changes }));
  }

  function refresh() {
    setNotes(null);
    setQueueError('');
    setRevision(value => value + 1);
  }

  function switchQueue(next) {
    setTab(next);
    setMessage('');
    setFilters(defaults);
    refresh();
  }

  function editReview(id, labels) {
    setEdits(previous => {
      const next = { ...previous };
      if (labels) next[id] = labels;
      else delete next[id];
      return next;
    });
  }

  async function review(id, labels) {
    setSaving(id);
    setMessage('');
    try {
      await request('notes/' + id + '/review', session.token, 'PATCH', labels);
      editReview(id, null);
      setMessage('Review saved');
      // Keep other notes mounted so the next review stays in reach.
      setNotes(current => current.filter(note => note._id !== id));
      setRevision(value => value + 1);
    } finally {
      setSaving(null);
    }
  }

  return <div className="shell">
    <header className="sidebar">
      {children}
      <nav aria-label="Workspace">
        <button aria-pressed={!reviewed} disabled={busy} onClick={() => switchQueue('open')}>
          <Inbox />Open queue
        </button>
        <button aria-label="reviewed" aria-pressed={reviewed} disabled={busy} onClick={() => switchQueue('reviewed')}>
          <CheckCheck />Reviewed
        </button>
      </nav>
      <Categories categories={reviewed ? session.categories : [...session.categories, 'unassigned']}
        value={filters.category} onChange={category => update({ category })} />
      <div className="account">
        <span>{admin ? <ShieldCheck /> : <UserRound />}</span>
        <div>{admin ? 'Administrator' : 'Staff'}<small>{admin ? 'Reviewer' : 'Contributor'}</small></div>
        <button className="icon-btn" disabled={busy} aria-label="Sign out" title="Sign out"
          onClick={() => { if (!dirty || window.confirm('Discard your unsaved changes and sign out?')) onLogout(); }}>
          <LogOut />
        </button>
      </div>
    </header>

    <main className="dashboard" id="top">
      <div className="toolbar">
        <div>
          <p>{session.profile === 'research' ? 'Clinical routing research demo' : 'Healthcare administration'}</p>
          <h1 ref={title} tabIndex="-1">{reviewed ? 'Review history' : 'Review queue'}</h1>
        </div>
        <button className="btn secondary" onClick={refresh} disabled={busy || loading}>
          <RefreshCw className={loading ? 'spin' : ''} />Refresh
        </button>
      </div>
      <Summary counts={notes && counts} selected={filters.priority} onSelect={priority => update({ priority })} />

      <div className="workspace">
        <NoteForm session={session} busy={busy} saving={saving === 'draft'} text={draft} setText={setDraft}
          onStart={() => { setSaving('draft'); setMessage(''); }}
          onFinish={() => setSaving(null)} onSaved={() => switchQueue('open')} />

        <section aria-label={reviewed ? 'Reviewed notes' : 'Open notes'} className="queue">
          <div className="tools">
            <div className="input-icon">
              <Search />
              <input ref={search} type="search" aria-label="Search note text" aria-keyshortcuts="/"
                placeholder="Search notes" value={filters.search} onChange={e => update({ search: e.target.value })} />
              {!filters.search && <kbd>/</kbd>}
            </div>
            <div className="input-icon">
              <SlidersHorizontal />
              <select aria-label="Sort notes" value={filters.sort} onChange={e => update({ sort: e.target.value })}>
                <option value="default">{reviewed ? 'Last reviewed' : 'Priority first'}</option>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </div>
          </div>
          <div className="results">
            <span role="status">{notes && rows.length + (rows.length === 1 ? ' note' : ' notes')}</span>
            {reviewed && <label><input type="checkbox" checked={filters.changed}
              onChange={e => update({ changed: e.target.checked })} />Corrections only</label>}
            {filtered && rows.length > 0 &&
              <button onClick={() => setFilters(defaults)}><X />Clear filters</button>}
          </div>
          {message && <div className="toast" role="status"><CheckCircle2 />{message}
            <button onClick={() => switchQueue('reviewed')}>View history</button>
            <button className="icon-btn" aria-label="Dismiss" onClick={() => setMessage('')}><X /></button>
          </div>}
          {loading ? <div className="panel loading" role="status"><RefreshCw className="spin" />Loading queue…</div>
            : queueError ? <p className="error" role="alert">Queue unavailable. {queueError} Use Refresh to retry.</p>
            : !rows.length ? <EmptyState reviewed={reviewed} filtered={filtered} reset={() => setFilters(defaults)} />
            : rows.map(note =>
              <NoteCard key={note._id} note={note} categories={session.categories}
                labels={edits[note._id]} onChange={editReview} canReview={admin}
                busy={busy} saving={saving === note._id} onReview={review} />)}
        </section>
      </div>
    </main>
  </div>;
}
