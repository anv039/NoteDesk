import React, { useState } from 'react';
import {
  ArrowUpCircle, Check, CheckCircle2, ChevronDown, CircleAlert, CircleDashed,
  CircleMinus, Clock3, Flag, History, LoaderCircle, RotateCcw,
} from 'lucide-react';
import { errorMessage } from './api';
import { corrected } from './queue';

const priorities = { critical: CircleAlert, urgent: ArrowUpCircle, routine: CircleMinus };
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function Time({ value }) {
  return <time dateTime={value} title={new Date(value).toLocaleString()}>{dateFormat.format(new Date(value))}</time>;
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

function ReviewForm({ note, categories, onReview, busy, saving, labels, onChange }) {
  const { priority, category } = labels || note.prediction;
  const [error, setError] = useState('');

  function change(values) {
    const next = { priority, category, ...values };
    const original = note.prediction;
    onChange(note._id, next.priority === original.priority && next.category === original.category ? null : next);
  }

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
        <select id={'priority-' + note._id} value={priority || ''} disabled={busy} required
          onChange={event => change({ priority: event.target.value || null })}>
          <option value="">Select priority</option>
          {Object.keys(priorities).map(value => <option key={value}>{value}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor={'category-' + note._id}>Reviewed category</label>
        <select id={'category-' + note._id} value={category || ''} disabled={busy} required
          onChange={event => change({ category: event.target.value || null })}>
          <option value="">Select category</option>
          {categories.map(value => <option key={value}>{value}</option>)}
        </select>
      </div>
      <button className="btn primary" disabled={busy || !priority || !category}>
        {saving ? <><LoaderCircle className="spin" />Saving…</> : <><Check />Save review</>}
      </button>
      {labels && <button type="button" className="reset" onClick={() => onChange(note._id, null)} disabled={busy}>
        <RotateCcw />Reset to suggestion
      </button>}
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
    <article className="panel note" data-tone={priority || 'unassigned'}>
      <header>
        <span className="badge">
          <PriorityIcon />{priority ? priority + ' · ' + category : 'Unassigned'}
        </span>
        {prediction.flagged && <span className="badge" data-tone="flagged">
          <Flag />{review ? 'Originally flagged' : 'Manual review'}
        </span>}
        <span className="status">{review ? <><CheckCircle2 />{corrected(note) ? 'Corrected' : 'Confirmed'}</> : <><Clock3 />Open</>}</span>
      </header>
      <p className="note-text">{note.text}</p>
      <p className="metadata">By {note.author} · <Time value={note.createdAt} /></p>
      <div className="suggestion">
        {review && <span>Suggested <b>{prediction.priority ? prediction.priority + ' · ' + prediction.category : 'Unassigned'}</b></span>}
        <span>{prediction.score === null ? 'Score unavailable' : scoreLabel + ' ' + prediction.score.toFixed(2)}</span>
        <code>{prediction.version}</code>
      </div>
      {canReview && note.status === 'open' && <ReviewForm note={note} {...reviewProps} />}
      {review && <Audit review={review} audit={note.audit} />}
    </article>
  );
}
