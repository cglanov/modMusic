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
  'cello',
];
