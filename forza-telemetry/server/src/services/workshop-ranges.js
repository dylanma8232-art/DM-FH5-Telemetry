import { sqliteDb } from '../storage/sqlite-db.js';

export function rangeScope(vehicleId, parts, capabilities, driveType) {
  const selected = Object.entries(parts || {}).map(([slot,p]) => [slot,p?.optionId || p?.tier || 'stock']).filter(([,id]) => id !== 'stock').sort(([a],[b]) => a.localeCompare(b));
  return JSON.stringify([String(vehicleId),selected,Object.entries(capabilities || {}).sort(([a],[b])=>a.localeCompare(b)),driveType]);
}
export function validGameRange(range) {
  if (!range || ![range.min,range.max,range.step].every(Number.isFinite) || range.max <= range.min || range.step <= 0) return false;
  const steps = (range.max-range.min)/range.step;
  return steps >= 1 && steps <= 1e7 && Math.abs(steps-Math.round(steps)) < 1e-5;
}
export function applyGameRanges(parameters, scope) {
  const known = new Map(sqliteDb.readGameRanges(scope).map(row => [row.parameter,row]));
  return parameters.map(p => known.has(p.id) ? {...p,range:{min:known.get(p.id).min,max:known.get(p.id).max,step:known.get(p.id).step},rangeConfidence:'player_confirmed'} : p);
}
