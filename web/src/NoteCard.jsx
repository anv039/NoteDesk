import React, { useState } from 'react';
import {
  ArrowUpCircle, Check, CheckCircle2, ChevronDown, CircleAlert, CircleDashed,
  CircleMinus, Clock3, Flag, History, LoaderCircle, Tag,
} from 'lucide-react';
import { errorMessage } from './api';

const priorities = { critical: CircleAlert, urgent: ArrowUpCircle, routine: CircleMinus };
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' });

function Time({ value }) {
  return <time dateTime={value}>{dateFormat.format(new Date(value))}</time>;
}

function Audit({ review, audit }) {
  return (
    <details className="audit">
      <summary>
        <History />
        <span>Reviewed <b>{review.priority} · {review.category}</b></span>
        <span className="history-label">Audit history</span>
        <ChevronDown />
      </summary>
      <ol>
        {audit.map((event, index) =>
          <li key={index}>
            <span>{event.action} by {event.actor}</span>
            <Time value={event.at} />
          </li>)}
      </ol>
    </details>
  );
}

function ReviewForm({ note, categories, onReview, busy, saving }) {
  const [priority, setPriority] = useState(note.prediction.priority || '');
  const [category, setCategory] = useState(note.prediction.category || '');
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    setError('');
    try {
      await onReview(note._id, { priority, category });
    } catch (err) {
      setError(err.message === 'Already reviewed'
        ? 'Another reviewer saved this decision. Refresh the queue to see the update.'
        : errorMessage(err));
    }
  }

  return (
    <form className="review" onSubmit={save} aria-busy={saving}>
      <div className="field">
        <label htmlFor={'priority-' + note._id}>Reviewed priority</label>
        <select id={'priority-' + note._id} value={priority} disabled={busy} required
          onChange={event => setPriority(event.target.value)}>
          <option value="">Select priority</option>
          {Object.keys(priorities).map(value => <option key={value}>{value}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor={'category-' + note._id}>Reviewed category</label>
        <select id={'category-' + note._id} value={category} disabled={busy} required
          onChange={event => setCategory(event.target.value)}>
          <option value="">Select category</option>
          {categories.map(value => <option key={value}>{value}</option>)}
        </select>
      </div>
      <button className="btn btn--secondary" disabled={busy || !priority || !category}>
        {saving ? <><LoaderCircle className="spin" />Saving…</> : <><Check />Save review</>}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

export default function NoteCard({ note, canReview, ...reviewProps }) {
  const { prediction, review } = note;
  const { priority, category } = review || prediction;
  const PriorityIcon = priorities[priority] || CircleDashed;
  const scoreLabel = prediction.version === 'explicit-tags-v1' ? 'Rule-match score' : 'Routing score';

  return (
    <article className="panel note">
      <header>
        <span className="badge" data-tone={priority || 'unassigned'}>
          <PriorityIcon />{priority || 'Unassigned'}
        </span>
        {category && <span className="category"><Tag />{category}</span>}
        {prediction.flagged && <span className="badge" data-tone="flagged">
          <Flag />{review ? 'Originally flagged' : 'Needs manual attention'}
        </span>}
        <span className="status">{review ? <><CheckCircle2 />Reviewed</> : <><Clock3 />Open</>}</span>
      </header>
      <p className="note-text">{note.text}</p>
      <p className="metadata">Submitted by {note.author} <span>·</span> <Time value={note.createdAt} /></p>
      <div className="suggestion">
        <span>Suggested <b>{prediction.priority ? prediction.priority + ' · ' + prediction.category : 'Unassigned'}</b></span>
        <span>{prediction.score === null ? 'Score unavailable' : scoreLabel + ' ' + prediction.score.toFixed(2)}</span>
        <code>{prediction.version}</code>
      </div>
      {canReview && note.status === 'open' && <ReviewForm note={note} {...reviewProps} />}
      {review && <Audit review={review} audit={note.audit} />}
    </article>
  );
}
