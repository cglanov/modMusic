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

// 1. Register custom Blockly blocks with piano preview callback
registerMusicBlocks((pitch, workspace) => {
  const trackIdx = workspaceManager.getTrackIndexForWorkspace(workspace);
  const instrumentId =
    trackIdx >= 0 ? projectState.tracks[trackIdx].instrumentId : 'acoustic_grand_piano';
  instrumentBank.previewNote(instrumentId, pitch);
});

// 2. Initialize the 3 Blockly workspaces
workspaceManager = new WorkspaceManager((trackIndex, seq) => {
  projectState.tracks[trackIndex].totalBeats = seq.totalBeats;
  const readout = document.getElementById(`beats-${trackIndex}`);
  if (readout) {
    readout.textContent = `${seq.totalBeats} ${seq.totalBeats === 1 ? 'beat' : 'beats'}`;
  }
});
workspaceManager.initAll(3);

// 3. Wire the left toolbox drag-and-drop bridge
initToolboxBridge(workspaceManager);

// 4. Populate instrument dropdowns & mute buttons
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

document.querySelectorAll('.btn-mute').forEach((btn) => {
  const trackIdx = parseInt(btn.dataset.trackIndex, 10);
  btn.addEventListener('click', () => {
    const track = projectState.tracks[trackIdx];
    track.muted = !track.muted;
    btn.classList.toggle('muted', track.muted);
    btn.textContent = track.muted ? '🔇' : '🔊';
  });
});

// 5. Transport controls
runBtn.addEventListener('click', async () => {
  runBtn.disabled = true;
  stopBtn.disabled = false;
  const sequences = workspaceManager.compileAll();
  await scheduler.start(
    sequences,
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
