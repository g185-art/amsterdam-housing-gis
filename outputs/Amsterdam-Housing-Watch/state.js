// Stable opportunity deduplication ignores changing UI labels and nonce URLs.
// An unknown observation preserves the last confirmed availability.
export function transition(previous = {}, plan) {
  const confirmed=previous.lastConfirmedStatus || (previous.status==='unknown'?null:previous.status);
  const seenUnitIds=[...new Set([...(previous.seenUnitIds || []),previous.providerListingId].filter(Boolean))];
  const newUnit=!!plan.providerListingId && !seenUnitIds.includes(plan.providerListingId);
  let event=null;
  if(plan.status==='available' && (confirmed!=='available'||newUnit))event='available';
  if(plan.status==='unknown' && previous.status!=='unknown')event='unknown';
  if(plan.providerListingId && !seenUnitIds.includes(plan.providerListingId))seenUnitIds.push(plan.providerListingId);
  return {next:{...plan,seenUnitIds,lastConfirmedStatus:plan.status==='unknown'?confirmed:plan.status},event};
}
