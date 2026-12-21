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

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/**
 * Converts a note string (e.g. "C4", "c#4", "Db4", "Bb3") to a MIDI number, or null if invalid.
 */
export function noteToMidi(raw) {
  if (typeof raw !== 'string') return null;
  const match = raw.trim().match(/^([A-Ga-g])([#b]?)(-?\d+)$/);
  if (!match) return null;

  const letter = match[1].toUpperCase();
  const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  const octave = parseInt(match[3], 10);
  const midi = (octave + 1) * 12 + NOTE_SEMITONES[letter] + accidental;
  if (midi < 0 || midi > 127) return null;
  return midi;
}

/**
 * Converts a MIDI number to canonical sharp note notation (e.g. 61 -> "C#4").
 */
export function midiToNote(midi) {
  const clamped = Math.max(12, Math.min(108, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const name = NOTE_NAMES_SHARP[((clamped % 12) + 12) % 12];
  return `${name}${octave}`;
}

/**
 * Parses a raw value as either a finite number or a canonical note string.
 * Returns { kind: 'number', value } | { kind: 'note', value, midi } | null.
 */
export function parseNoteOrNumber(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return { kind: 'number', value: raw };
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) ? { kind: 'number', value: num } : null;
  }

  const midi = noteToMidi(trimmed);
  if (midi !== null) {
    return { kind: 'note', value: midiToNote(midi), midi };
  }

  return null;
}

/**
 * Applies + or - across numbers and notes (1 step = 1 semitone, so C4 + 1 -> C#4).
 */
export function applyMusicOperator(op, rawLeft, rawRight) {
  const left = parseNoteOrNumber(rawLeft);
  const right = parseNoteOrNumber(rawRight);

  if (!left && !right) return 0;
  if (!left) return right.value;
  if (!right) return left.value;

  if (op === '+') {
    if (left.kind === 'number' && right.kind === 'number') {
      return Number((left.value + right.value).toFixed(4));
    }
    if (left.kind === 'note' && right.kind === 'number') {
      return midiToNote(left.midi + Math.round(right.value));
    }
    if (left.kind === 'number' && right.kind === 'note') {
      return midiToNote(right.midi + Math.round(left.value));
    }
    return left.value;
  }

  // '-'
  if (left.kind === 'number' && right.kind === 'number') {
    return Number((left.value - right.value).toFixed(4));
  }
  if (left.kind === 'note' && right.kind === 'number') {
    return midiToNote(left.midi - Math.round(right.value));
  }
  if (left.kind === 'note' && right.kind === 'note') {
    return left.midi - right.midi;
  }
  return right.value;
}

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
  return Math.max(1, Math.min(64, Math.round(num)));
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

/**
 * General numeric random picker (integers when both bounds are whole numbers, 0.25 steps otherwise).
 * Supports 0 and negative values for note transposition offsets and variables.
 */
export function pickRandomNumber(minVal, maxVal) {
  const a = Number.isFinite(Number(minVal)) ? Number(minVal) : 1;
  const b = Number.isFinite(Number(maxVal)) ? Number(maxVal) : 4;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);

  if (Number.isInteger(lo) && Number.isInteger(hi)) {
    return lo + Math.floor(Math.random() * (hi - lo + 1));
  }

  const start = Math.round(lo * 4);
  const end = Math.round(hi * 4);
  if (end <= start) return Number((start / 4).toFixed(2));
  const picked = start + Math.floor(Math.random() * (end - start + 1));
  return Number((picked / 4).toFixed(2));
}

export function expandChord(rootNote, quality = 'major') {
  const intervals = CHORD_INTERVALS[quality] || CHORD_INTERVALS.major;
  const rootMidi = noteToMidi(rootNote) ?? Tone.Frequency(rootNote || 'C4').toMidi();
  return intervals.map((semi) => midiToNote(rootMidi + semi));
}