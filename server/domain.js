export const priorities = ['critical', 'urgent', 'routine'];
export const profile = process.env.NOTE_PROFILE || 'administrative';
if (!['administrative','research'].includes(profile)) throw Error('Unknown NOTE_PROFILE');
export const categories = profile==='research' ? ['cardiology','respiratory','general'] : ['records','scheduling','results'];
export function validLabels(p, c) {
  return priorities.includes(p) && categories.includes(c);
}
export function cleanText(value) {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t && t.length <= 2000 ? t : null;
}
export function isPrediction(p) {
  if (!p || typeof p.version !== 'string' || !p.version || typeof p.flagged !== 'boolean') return false;
  if (p.priority === null || p.category === null) {
    return p.priority === null && p.category === null && p.flagged && p.score === null;
  }
  return validLabels(p.priority,p.category) && Number.isFinite(p.score) && p.score >= 0 && p.score <= 1;
}
// Unknown predictions require attention in the same band as the highest demo priority.
export function rank(p) {
  return p.flagged ? 0 : priorities.indexOf(p.priority);
}
