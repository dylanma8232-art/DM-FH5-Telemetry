import { resolveUpgradeProfile } from './upgrade-catalog.js';

export function equipmentKey(parts = {}) {
  return Object.entries(parts).map(([slot, part]) => [slot, part?.optionId || part?.tier || 'stock'])
    .filter(([, id]) => id !== 'stock').sort(([a], [b]) => a.localeCompare(b));
}

// Evaluate additions against the installed build, including zero-PI unlocks.
export function planLocalBuild(profile, installed, target, race) {
  const parts = Object.fromEntries(equipmentKey(installed).map(([slot, optionId]) => [slot, {optionId}]));
  let resolved = resolveUpgradeProfile(profile, parts);
  if (resolved.invalidated.length) throw new Error('当前已选配件有冲突，请核对游戏构型。');
  const priority = ['dirt','rally','cross_country'].includes(race) ? ['suspension','tires_compound','differential'] : race === 'drift' ? ['differential','suspension','transmission'] : ['tires_compound','brakes','suspension'];
  const added = [];
  while (resolved.prediction.maxPi <= target) {
    let best;
    for (const slot of resolved.slots) {
      if (parts[slot.id]) continue;
      for (const opt of slot.options) {
        if (opt.id === 'stock' || ['ambiguous','unknown'].includes(opt.engineNameStatus) || opt.confidence === 'category_only') continue;
        const observed = opt.piConfidence === 'exact_observed';
        if (!observed && !profile.slots?.find(s => s.id === slot.id)?.options.some(o => o.id === opt.id) && !profile.commonSlotOverrides?.[slot.id]?.allowedOptions?.includes(opt.id)) continue;
        if (!observed && !['exact_calibrated','calibrated_model'].includes(opt.piConfidence)) continue;
        if (slot.id === 'tires_compound' && !({road:['street','sport','semi_slick','slick'],street:['street','sport','semi_slick'],dirt:['rally','offroad'],rally:['rally'],cross_country:['offroad'],drift:['drift']}[race] || []).includes(opt.id)) continue;
        const next = resolveUpgradeProfile(profile, {...parts, [slot.id]: {optionId:opt.id}});
        if (next.invalidated.length || next.prediction.maxPi > target) continue;
        const unlocks = next.tuneParameters.filter(p => !resolved.tuneParameters.some(old => old.id === p.id)).length;
        const gain = next.prediction.totalPi - resolved.prediction.totalPi;
        const rank = priority.indexOf(slot.id);
        if (gain <= 0 && !unlocks && rank < 0) continue;
        const score = (rank < 0 ? 0 : (3-rank)*12) + unlocks*2 + gain - next.prediction.uncertainty;
        if (!best || score > best.score) best = {slot:slot.id, optionId:opt.id, next, score};
      }
    }
    if (!best) break;
    parts[best.slot] = {optionId:best.optionId}; added.push(best.slot); resolved = best.next;
  }
  return {parts:resolved.effectiveSelections,prediction:resolved.prediction,withinTarget:resolved.prediction.maxPi <= target,added};
}
