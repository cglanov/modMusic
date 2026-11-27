import { DEFAULT_BPM, DEFAULT_TRACK_INSTRUMENTS } from '../config/musicConstants.js';

export const projectState = {
  bpm: DEFAULT_BPM,
  isPlaying: false,
  tracks: DEFAULT_TRACK_INSTRUMENTS.map((instrumentId, index) => ({
    index,
    instrumentId,
    muted: false,
    totalBeats: 0,
  })),
};
