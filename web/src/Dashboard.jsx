import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle, CheckCheck, CircleAlert, CircleMinus, Flag, Inbox, LogOut,
  RefreshCw, Search, SearchX, ShieldCheck, UserRound,
} from 'lucide-react';
import { request, errorMessage } from './api';
import NoteForm from './NoteForm';
import NoteCard from './NoteCard';

const filters = [
  ['all', Inbox], ['critical', CircleAlert], ['urgent', ArrowUpCircle],
  ['routine', CircleMinus], ['flagged', Flag],
];

function matches(note, filter) {
  if (filter === 'all') return true;
  if (filter === 'flagged') return note.prediction.flagged;
  return (note.review || note.prediction).priority === filter;
}

function QueueFilters({ notes, selected, onSelect }) {
  return (
    <div className="filters" role="group" aria-label="Filter notes">
      {filters.map(([name, Icon]) => (
        <button key={name} className="filter" data-tone={name} aria-pressed={selected === name}
          onClick={() => onSelect(name)}>
          <span className="symbol"><Icon /></span>
          <span className="filter-name">{name}<span>{name === 'all' ? ' notes' : ''}</span></span>
          <strong>{notes ? notes.filter(note => matches(note, name)).length : '–'}</strong>
        </button>
      ))}
    </div>
  );
}

function EmptyState({ reviewed, filtered, reset }) {
  return (
    <div className="panel empty">
      {filtered ? <SearchX /> : reviewed ? <CheckCheck /> : <Inbox />}
      <h2>{filtered ? 'No matching notes' : reviewed ? 'No reviews yet' : 'No open notes'}</h2>
      {filtered
        ? <button className="btn btn--secondary" onClick={reset}>Clear filters</button>
        : <p>{reviewed ? 'Saved reviews and their audit history will appear here.'
          : 'Submit a synthetic note to add it to this queue.'}</p>}
    </div>
  );
}

export default function Dashboard({ session, onLogout, children }) {
  const [tab, setTab] = useState('open');
  const [revision, setRevision] = useState(0);
  const [notes, setNotes] = useState(null);
  const [queueError, setQueueError] = useState('');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(null);
  const [message, setMessage] = useState('');
  const title = useRef(null);
  const reviewed = tab === 'reviewed';
  const admin = session.role === 'admin';
  const loading = !notes && !queueError;
  const busy = saving !== null;
  const term = query.trim().toLowerCase();
  const visible = notes?.filter(note => matches(note, filter) && note.text.toLowerCase().includes(term));

  useEffect(() => { title.current.focus(); }, []);

  useEffect(() => {
    let active = true;
    request('notes?status=' + tab, session.token)
      .then(rows => { if (active) setNotes(rows); })
      .catch(err => { if (active) setQueueError(errorMessage(err)); });
    return () => { active = false; };
  }, [session.token, tab, revision]);

  function resetFilters() {
    setFilter('all');
    setQuery('');
  }

  function refresh() {
    setNotes(null);
    setQueueError('');
    setRevision(value => value + 1);
  }

  function switchQueue(next) {
    setTab(next);
    setMessage('');
    resetFilters();
    refresh();
  }

  async function review(id, labels) {
    setSaving(id);
    setMessage('');
    try {
      await request('notes/' + id + '/review', session.token, 'PATCH', labels);
      setMessage('Review saved. See the decision in Reviewed.');
      title.current.focus();
      refresh();
    } finally {
      setSaving(null);
    }
  }

  return <>
    <header className="topbar">
      <div className="wrap">
        {children}
        <nav aria-label="Note queues">
          {['open', 'reviewed'].map(name =>
            <button key={name} aria-label={name} aria-pressed={tab === name} disabled={busy}
              onClick={() => switchQueue(name)}>
              {name === 'open' ? <Inbox /> : <CheckCheck />}{name}
            </button>)}
        </nav>
        <div className="account">
          <span>{admin ? <ShieldCheck /> : <UserRound />}{admin ? 'Admin' : 'Staff'}</span>
          <button className="btn btn--secondary" disabled={busy} onClick={onLogout}
            aria-label="Sign out" title="Sign out"><LogOut /><span>Sign out</span></button>
        </div>
      </div>
    </header>

    <main className="wrap dashboard" id="top">
      <div className="toolbar">
        <div>
          <h1 ref={title} tabIndex="-1">{reviewed ? 'Review history' : 'Review queue'}</h1>
          <p>{session.profile === 'research' ? 'Clinical routing research demo' : 'Healthcare administration'}
            <span className="dot">·</span>Synthetic notes only</p>
        </div>
        <div className="tools">
          <div className="field input-icon">
            <label className="sr-only" htmlFor="search">Search note text</label>
            <Search />
            <input id="search" type="search" placeholder="Search notes" value={query}
              onChange={event => setQuery(event.target.value)} />
          </div>
          <button className="btn btn--secondary" onClick={refresh} disabled={busy || loading}>
            <RefreshCw className={loading ? 'spin' : ''} />Refresh
          </button>
        </div>
      </div>

      <QueueFilters notes={notes} selected={filter} onSelect={setFilter} />
      <div className="workspace">
        <NoteForm session={session} busy={busy} saving={saving === 'draft'}
          onStart={() => { setSaving('draft'); setMessage(''); }}
          onFinish={() => setSaving(null)} onSaved={() => switchQueue('open')} />

        <section aria-label={reviewed ? 'Reviewed notes' : 'Open notes'} className="queue">
          <p className="order">{reviewed
            ? 'Latest decisions first. Expand a review to see its audit history.'
            : 'Flagged and critical first, then urgent and routine. Oldest first within each group.'}</p>
          <div role="status">
            {message && <p className="success">{message}</p>}
            <span className="sr-only">{loading ? 'Loading queue…' : notes && visible.length + ' notes shown'}</span>
          </div>
          {loading ? <div className="panel loading"><RefreshCw className="spin" />Loading queue…</div>
            : queueError ? <p className="error" role="alert">Queue unavailable. {queueError} Use Refresh to retry.</p>
            : !visible.length ? <EmptyState reviewed={reviewed} filtered={filter !== 'all' || term} reset={resetFilters} />
            : visible.map(note =>
              <NoteCard key={note._id} note={note} categories={session.categories}
                canReview={admin} busy={busy} saving={saving === note._id} onReview={review} />)}
        </section>
      </div>
    </main>
  </>;
}
