import { resolveUpgradeProfile } from './upgrade-catalog.js';

export function getAiUpgradeCandidates(profile, resolved) {
  const trustedPi = new Set(['exact_observed', 'exact_calibrated', 'calibrated_model']);
  return (resolved.slots || []).map(slot => ({
    id: slot.id,
    label: slot.label,
    options: (slot.options || []).filter(option => option.id === 'stock' || (
      option.aiEligible === true && option.engineNameStatus !== 'ambiguous' && trustedPi.has(option.piConfidence) && (
        option.piConfidence === 'exact_observed' ||
        profile.slots?.some(entry => entry.id === slot.id && entry.options?.some(item => item.id === option.id)) ||
        profile.commonSlotOverrides?.[slot.id]?.allowedOptions?.includes(option.id)
      )
    )).map(option => ({
      id: option.id,
      label: option.label,
      performanceScore: option.performanceScore ?? null,
      piEstimate: option.piEstimate ?? null,
      piConfidence: option.piConfidence
    }))
  })).filter(slot => slot.options.length > 1);
}

export function checkAiUpgradePlan(profile, compactSlots, aiPlan, targetPi, driveType, installed = {}) {
  if (!aiPlan?.parts || typeof aiPlan.parts !== 'object' || Array.isArray(aiPlan.parts)) return { error: 'AI 方案缺少配件清单。' };
  const requestedParts = aiPlan.parts;
  const allowed = new Map(compactSlots.map(slot => [slot.id, new Set((slot.options || []).map(option => option.id))]));
  const normalizedParts = Object.fromEntries(Object.entries(installed).filter(([,part])=>(part?.optionId || part?.tier) && (part.optionId || part.tier)!=='stock'));

  for (const [slotId, selection] of Object.entries(requestedParts)) {
    const optionId = selection?.optionId || selection?.tier;
    if (normalizedParts[slotId] && (normalizedParts[slotId].optionId || normalizedParts[slotId].tier)!==optionId) return {error:'方案试图更换已锁定配件。'};
    if (!allowed.has(slotId) || !allowed.get(slotId).has(optionId)) {
      return { error: `AI 选择了车辆不可用的配件：${slotId}/${optionId || '空值'}。` };
    }
    if (optionId !== 'stock') normalizedParts[slotId] = { optionId };
  }
  const finalResolved = resolveUpgradeProfile(profile, normalizedParts, { driveType });
  if (finalResolved.invalidated?.length) return { error: '所选配件依赖不满足，请重新生成方案。' };
  const predictedPi = Number(finalResolved.prediction?.totalPi);
  const upperPi = Number(finalResolved.prediction?.maxPi ?? predictedPi);
  if (!Number.isFinite(predictedPi) || !Number.isFinite(upperPi) || upperPi > targetPi) {
    return { error: `AI 方案未满足目标 PI：预测 ${predictedPi}，保守上限 ${upperPi}，目标 ${targetPi}。请重新生成或降低目标。` };
  }
  return { finalResolved };
}
