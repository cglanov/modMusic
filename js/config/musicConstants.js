export const DEFAULT_BPM = 120;

export const BEAT_OPTIONS = [
  ['Sixteenth (0.25)', '0.25'],
  ['Eighth (0.5)', '0.5'],
  ['Dotted Eighth (0.75)', '0.75'],
  ['Quarter (1)', '1'],
  ['Dotted Quarter (1.5)', '1.5'],
  ['Half (2)', '2'],
  ['Dotted Half (3)', '3'],
  ['Whole (4)', '4'],
];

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
  { id: 'drum_kit', label: 'Drum Kit (C=Kick, D=Snare, E=Hat)', engine: 'drum' },
];

export const DEFAULT_TRACK_INSTRUMENTS = [
  'acoustic_grand_piano',
  'violin',
  'drum_kit',
];
