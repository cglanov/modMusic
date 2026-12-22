import { DEFAULT_BPM, DEFAULT_TRACK_INSTRUMENTS } from '../config/musicConstants.js';

export const projectState = {
  bpm: DEFAULT_BPM,
  isPlaying: false,
  visibleTrackCount: 2,
  variables: ['my variable'],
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
  if (trackIndex >= projectState.visibleTrackCount) return false;
  const track = projectState.tracks[trackIndex];
  if (!track || track.muted) return false;
  const anySolo = projectState.tracks
    .slice(0, projectState.visibleTrackCount)
    .some((t) => t.solo);
  return anySolo ? track.solo : true;
}

export function getVariableNames() {
  return projectState.variables;
}

export function getVariableDropdownOptions() {
  if (!projectState.variables.length) {
    return [['my variable', 'my variable']];
  }
  return projectState.variables.map((name) => [name, name]);
}

export function addVariable(rawName) {
  const name = String(rawName ?? '').trim().replace(/\s+/g, ' ');
  if (!name) {
    return { ok: false, reason: 'Enter a variable name.' };
  }
  if (projectState.variables.some((v) => v.toLowerCase() === name.toLowerCase())) {
    return { ok: false, reason: `"${name}" already exists.` };
  }
  projectState.variables.push(name);
  return { ok: true, name };
}

export function setVariables(rawNames) {
  const cleaned = Array.isArray(rawNames)
    ? rawNames
        .map((n) => String(n ?? '').trim().replace(/\s+/g, ' '))
        .filter(Boolean)
    : [];
  projectState.variables = cleaned.length ? [...new Set(cleaned)] : ['my variable'];
}
