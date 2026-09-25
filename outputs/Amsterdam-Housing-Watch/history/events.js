export const EVENT_TYPES = Object.freeze({
  BOOKING_URL_CHANGED:'BOOKING_URL_CHANGED',ROOM_TYPE_DISCOVERED:'ROOM_TYPE_DISCOVERED',SOURCE_ENTRY_MISSING:'SOURCE_ENTRY_MISSING',
  NEW_LISTING:'NEW_LISTING', LISTING_REMOVED:'LISTING_REMOVED',
  PRICE_CHANGED:'PRICE_CHANGED', AVAILABILITY_DATE_CHANGED:'AVAILABILITY_DATE_CHANGED',
  LISTING_RETURNED:'LISTING_RETURNED'
});
// These events describe OBSERVED availability, not a completed rental transaction.
export function eventRecord(sequence, type, listing, observedAt, before, after) {
  return {schema_version:1,event_id:`${listing.monitor_id || listing.provider}:${sequence}`,sequence,type,
    provider:listing.provider,listing_id:listing.listing_id,entity_type:listing.entity_type,
    observed_at:observedAt,before,after};
}
