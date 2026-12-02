import rsvpStore from '../lib/rsvpStore.js';

export default async function retryRsvpMakeDelivery() {
  await rsvpStore.deliverMake();
  return new Response(null, { status: 204 });
}
