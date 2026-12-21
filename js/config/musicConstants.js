export const DEFAULT_BPM = 120;

export const CHORD_QUALITIES = [
  ['Major', 'major'],
  ['Minor', 'minor'],
  ['Diminished', 'dim'],
  ['Augmented', 'aug'],
  ['Major 7th', 'maj7'],
  ['Minor 7th', 'min7'],
  ['Dominant 7th', 'dom7'],
];

export const CHORD_INTERVALS = {
  major: [0, 4, 7],
  minor: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  dom7: [0, 4, 7, 10],
};

export const DYNAMICS_OPTIONS = [
  ['pp (Very Soft)', '0.25'],
  ['p (Soft)', '0.4'],
  ['mp (Medium Soft)', '0.55'],
  ['mf (Medium Loud)', '0.75'],
  ['f (Loud)', '0.9'],
  ['ff (Very Loud)', '1.0'],
];

export const INSTRUMENTS = [
  { id: 'acoustic_grand_piano', label: 'Piano', engine: 'soundfont' },
  { id: 'acoustic_guitar_nylon', label: 'Guitar', engine: 'soundfont' },
  { id: 'church_organ', label: 'Organ', engine: 'soundfont' },
  { id: 'violin', label: 'Violin', engine: 'soundfont' },
  { id: 'trumpet', label: 'Trumpet', engine: 'soundfont' },
  { id: 'clarinet', label: 'Clarinet', engine: 'soundfont' },
  { id: 'flute', label: 'Flute', engine: 'soundfont' },
  { id: 'cello', label: 'Cello', engine: 'soundfont' },
  { id: 'synth_analog', label: 'Analog Synth', engine: 'tone' },
  { id: 'synth_fm', label: 'FM Bell Synth', engine: 'tone' },
];

export const DEFAULT_TRACK_INSTRUMENTS = [
  'acoustic_grand_piano',
  'violin',
  'acoustic_guitar_nylon',
];

export const RANDOM_NOTE_DEFAULTS = ['C4', 'E4', 'G4', 'A4', 'B4', 'D4', 'F4'];

/**
 * Snaps any numeric beat input to the nearest whole number, .25, or .5 (never .75).
 * Enforces a minimum duration of 0.25 beats.
 */
export function snapBeatValue(raw, fallback = 1) {
  const num = parseFloat(raw);
  if (!Number.isFinite(num)) return fallback;
  if (num <= 0) return 0.25;

  const whole = Math.floor(num);
  const frac = num - whole;
  let snapped;

  if (frac < 0.125) {
    snapped = whole;
  } else if (frac < 0.375) {
    snapped = whole + 0.25;
  } else if (frac < 0.75) {
    snapped = whole + 0.5;
  } else {
    snapped = whole + 1;
  }

  return snapped < 0.25 ? 0.25 : Number(snapped.toFixed(2));
}

/**
 * Snaps any numeric repeat count to a whole number greater than 0.
 */
export function snapRepeatValue(raw, fallback = 1) {
  const num = parseFloat(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.round(num));
}

/**
 * Returns every valid beat value (.0, .25, .5) within [minVal, maxVal].
 */
export function getBeatCandidatesInRange(minVal, maxVal) {
  const a = snapBeatValue(minVal, 0.25);
  const b = snapBeatValue(maxVal, 4);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);

  const candidates = [];
  for (let w = Math.floor(lo); w <= Math.floor(hi); w++) {
    for (const frac of [0, 0.25, 0.5]) {
      const val = Number((w + frac).toFixed(2));
      if (val >= 0.25 && val >= lo - 1e-9 && val <= hi + 1e-9) {
        candidates.push(val);
      }
    }
  }
  return candidates.length ? candidates : [lo];
}

export function pickRandomBeat(minVal, maxVal) {
  const candidates = getBeatCandidatesInRange(minVal, maxVal);
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function pickRandomInt(minVal, maxVal) {
  const a = snapRepeatValue(minVal, 1);
  const b = snapRepeatValue(maxVal, 4);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

export function expandChord(rootNote, quality = 'major') {
  const intervals = CHORD_INTERVALS[quality] || CHORD_INTERVALS.major;
  const rootMidi = Tone.Frequency(rootNote || 'C4').toMidi();
  return intervals.map((semi) => Tone.Frequency(rootMidi + semi, 'midi').toNote());
}