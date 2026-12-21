import { INSTRUMENTS } from './config/musicConstants.js';
import { projectState } from './state/projectState.js';
import { instrumentBank } from './audio/instrumentBank.js';
import { scheduler } from './audio/scheduler.js';
import { registerMusicBlocks } from './blocks/blockDefinitions.js';
import { WorkspaceManager } from './blocks/workspaceManager.js';
import { initToolboxBridge } from './blocks/toolboxBridge.js';

const runBtn = document.getElementById('run-btn');
const stopBtn = document.getElementById('stop-btn');
const bpmSlider = document.getElementById('bpm-slider');
const bpmValue = document.getElementById('bpm-value');
const audioStatus = document.getElementById('audio-status');

const setStatus = (text) => {
  audioStatus.textContent = text;
};

let workspaceManager;

registerMusicBlocks((pitch, workspace) => {
  const trackIdx = workspaceManager.getTrackIndexForWorkspace(workspace);
  const instrumentId =
    trackIdx >= 0 ? projectState.tracks[trackIdx].instrumentId : 'acoustic_grand_piano';
  instrumentBank.previewNote(instrumentId, pitch);
});

workspaceManager = new WorkspaceManager((trackIndex, seq) => {
  projectState.tracks[trackIndex].totalBeats = seq.totalBeats;
  const readout = document.getElementById(`beats-${trackIndex}`);
  if (readout) {
    if (seq.hasRandomDuration && seq.minBeats !== seq.maxBeats) {
      readout.textContent = `${seq.minBeats}–${seq.maxBeats} beats`;
    } else {
      readout.textContent = `${seq.totalBeats} ${seq.totalBeats === 1 ? 'beat' : 'beats'}`;
    }
  }
});
workspaceManager.initAll(3);

initToolboxBridge(workspaceManager);

// Instrument dropdowns
document.querySelectorAll('.instrument-select').forEach((select) => {
  const trackIdx = parseInt(select.dataset.trackIndex, 10);
  INSTRUMENTS.forEach((inst) => {
    const opt = document.createElement('option');
    opt.value = inst.id;
    opt.textContent = inst.label;
    select.appendChild(opt);
  });

  select.value = projectState.tracks[trackIdx].instrumentId;
  select.addEventListener('change', () => {
    projectState.tracks[trackIdx].instrumentId = select.value;
    instrumentBank.ensureLoaded(select.value, setStatus);
  });
});

// Mute buttons
document.querySelectorAll('.btn-mute').forEach((btn) => {
  const trackIdx = parseInt(btn.dataset.trackIndex, 10);
  btn.addEventListener('click', () => {
    const track = projectState.tracks[trackIdx];
    track.muted = !track.muted;
    btn.classList.toggle('muted', track.muted);
  });
});

// Solo buttons
document.querySelectorAll('.btn-solo').forEach((btn) => {
  const trackIdx = parseInt(btn.dataset.trackIndex, 10);
  btn.addEventListener('click', () => {
    const track = projectState.tracks[trackIdx];
    track.solo = !track.solo;
    btn.classList.toggle('soloed', track.solo);
  });
});

// Volume sliders
document.querySelectorAll('.volume-slider').forEach((slider) => {
  const trackIdx = parseInt(slider.dataset.trackIndex, 10);
  slider.addEventListener('input', () => {
    projectState.tracks[trackIdx].volume = parseInt(slider.value, 10) / 100;
  });
});

// Transport controls
runBtn.addEventListener('click', async () => {
  runBtn.disabled = true;
  stopBtn.disabled = false;
  await scheduler.start(
    (trackIdx, trackVars) => workspaceManager.compileTrack(trackIdx, trackVars),
    (trackIdx, blockId) => workspaceManager.highlightBlock(trackIdx, blockId),
    setStatus
  );
});

stopBtn.addEventListener('click', () => {
  scheduler.stop((trackIdx, blockId) => workspaceManager.highlightBlock(trackIdx, blockId));
  runBtn.disabled = false;
  stopBtn.disabled = true;
  setStatus('Ready');
});

bpmSlider.addEventListener('input', () => {
  const bpm = parseInt(bpmSlider.value, 10);
  bpmValue.textContent = bpm;
  scheduler.setBpm(bpm);
});