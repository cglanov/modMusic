import { DEFAULT_BPM, DEFAULT_TRACK_INSTRUMENTS } from '../config/musicConstants.js';

export const projectState = {
  bpm: DEFAULT_BPM,
  isPlaying: false,
  tracks: DEFAULT_TRACK_INSTRUMENTS.map((instrumentId, index) => ({
    index,
    instrumentId,
    muted: false,
    solo: false,
    volume: 0.85,
    totalBeats: 0,
  })),
};

export function isTrackAudible(trackIndex) {
  const track = projectState.tracks[trackIndex];
  if (!track || track.muted) return false;
  const anySolo = projectState.tracks.some((t) => t.solo);
  return anySolo ? track.solo : true;
}
