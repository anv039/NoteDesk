export const defaults = { priority: 'all', category: 'all', search: '', sort: 'default', changed: false };

export function corrected({ review, prediction }) {
  return Boolean(review && (review.priority !== prediction.priority || review.category !== prediction.category));
}

// Counts reflect the search and category, before selecting a priority.
// A flagged prediction can also have a priority, so the two totals may overlap.
export function selectQueue(notes, filters) {
  const term = filters.search.trim().toLowerCase();
  const counts = { all: 0, critical: 0, urgent: 0, routine: 0, flagged: 0 };
  const rows = notes.filter(note => {
    const { priority, category } = note.review || note.prediction;
    if (filters.category !== 'all' && filters.category !== (category || 'unassigned')) return false;
    if (filters.changed && !corrected(note)) return false;
    if (term && !note.text.toLowerCase().includes(term)) return false;

    counts.all++;
    if (priority) counts[priority]++;
    if (note.prediction.flagged) counts.flagged++;
    return filters.priority === 'all' || (filters.priority === 'flagged'
      ? note.prediction.flagged : priority === filters.priority);
  });

  if (filters.sort !== 'default') {
    const direction = filters.sort === 'oldest' ? 1 : -1;
    rows.sort((a, b) => direction * a.createdAt.localeCompare(b.createdAt));
  }
  return { rows, counts };
}
