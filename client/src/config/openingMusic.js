import { OPENING_CLIMAX_MS } from '../components/WeddingEnvelope/openingTiming';
import openingMusicCues from './openingMusicCues.json';

// Cues describe the actual files, including local tracks used as fallbacks.
export function getOpeningClimax(source) {
  const match = /^\/audio\/([^/?#]+)\.m4a(?:[?#]|$)/i.exec(source || '');
  if (!match) return null;
  return openingMusicCues[match[1]] ?? OPENING_CLIMAX_MS / 1000;
}
