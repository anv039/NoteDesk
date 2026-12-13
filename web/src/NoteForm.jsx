import React, { useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, FilePenLine, Info, LoaderCircle, Send } from 'lucide-react';
import { request } from './api';

const examples = [
  ['Records · Critical', 'Critical administrative priority. A duplicate records request is blocking the archive task.'],
  ['Scheduling · Urgent', 'Urgent administrative priority. The scheduling desk needs to move a booking.'],
  ['Results · Routine', 'Routine administrative priority. A results letter needs filing.'],
];
const researchExamples = [
  ['Specialty review', 'Fictional note: follow-up correspondence awaiting specialty review.'],
];

export default function NoteForm({ session, busy, saving, text, setText, onStart, onFinish, onSaved }) {
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const pending = useRef(null);
  const length = text.trim().length;
  const administrative = session.profile === 'administrative';

  function edit(value) {
    setText(value);
    setError('');
    setSaved(false);
    setExpanded(true);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || !length || length > 2000) return;
    onStart();
    setError('');
    const draft = text.trim();
    try {
      // A retry after a lost response must reuse the original idempotency key.
      if (pending.current?.text !== draft) {
        pending.current = { text: draft, key: crypto.randomUUID() };
      }
      await request('notes', session.token, 'POST', { text: draft }, pending.current.key);
      pending.current = null;
      setText('');
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err instanceof TypeError || err instanceof SyntaxError || err.message.startsWith('Unable to confirm')
        ? 'Save unconfirmed. Retry this draft when connected.' : err.message);
    } finally {
      onFinish();
    }
  }

  return (
    <aside className="panel composer" data-expanded={expanded}>
      <h2><FilePenLine />New note</h2>
      <button className="toggle" aria-expanded={expanded} aria-controls="new-note" disabled={saving}
        onClick={() => setExpanded(!expanded)}>
        <FilePenLine />New note {text && <span>Draft</span>}<ChevronDown />
      </button>
      <form id="new-note" onSubmit={submit} aria-busy={saving} onKeyDown={event => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          event.currentTarget.requestSubmit();
        }
      }}>
        <div className="field">
          <label htmlFor="example">Example <span>(optional)</span></label>
          <select id="example" disabled={busy} value="" onChange={event => edit(event.target.value)}>
            <option value="" disabled>Choose sample text</option>
            {(administrative ? examples : researchExamples).map(([label, value]) =>
              <option key={label} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="draft">Synthetic note</label>
          <textarea id="draft" aria-describedby="length" aria-invalid={length > 2000}
            placeholder="Describe the fictional task…" disabled={busy} rows="5"
            value={text} onChange={event => edit(event.target.value)} />
          <p id="length" className={length > 2000 ? 'over-limit' : ''} aria-live="polite">
            {length > 2000 ? 'Remove ' + (length - 2000) + ' characters before submitting.'
              : length + ' / 2000 characters'}
          </p>
        </div>
        {error && <p className="error" role="alert">{error} Your text is still here.</p>}
        <button className="btn primary" aria-keyshortcuts="Control+Enter Meta+Enter" disabled={busy || !length || length > 2000}>
          {saving ? <><LoaderCircle className="spin" />Submitting…</> : <><Send />Submit note <kbd aria-hidden="true">Ctrl ↵</kbd></>}
        </button>
        {saved && <p className="success" role="status"><CheckCircle2 />Note saved.</p>}
        {administrative && <details className="guide">
          <summary><Info />How routing works<ChevronDown /></summary>
          <p>In rules mode, use one priority (critical, urgent or routine) and one category
            (records, scheduling or results). A score of 1 means both matched.
            Missing or conflicting tags need manual review.</p>
          <p>Priority order puts flagged and critical notes first, then urgent and routine.
            Within each group, the oldest note comes first.</p>
        </details>}
        <p className="notice"><b>Synthetic notes only.</b> {administrative && 'Priority applies to office work only. '}Never enter real patient information.</p>
      </form>
    </aside>
  );
}
