import { INSTRUMENTS } from './config/musicConstants.js';
import { projectState, setVariables } from './state/projectState.js';
import {
  deleteSavedProject,
  generateRandomTitle,
  getSavedProject,
  listSavedProjects,
  saveProject,
} from './state/projectStorage.js';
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

const resetTransportUI = () => {
  runBtn.disabled = false;
  stopBtn.disabled = true;
  setStatus('Ready');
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
workspaceManager.initAll(projectState.visibleTrackCount);

const toolboxBridge = initToolboxBridge(workspaceManager);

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
  try {
    await scheduler.start(
      (trackIdx, trackVars) => workspaceManager.compileTrack(trackIdx, trackVars),
      (trackIdx, blockId) => workspaceManager.highlightBlock(trackIdx, blockId),
      setStatus,
      resetTransportUI
    );
    if (projectState.isPlaying) {
      setStatus('Playing');
    }
  } catch (err) {
    console.error('Failed to start playback:', err);
    resetTransportUI();
  }
});

stopBtn.addEventListener('click', () => {
  scheduler.stop((trackIdx, blockId) => workspaceManager.highlightBlock(trackIdx, blockId));
  resetTransportUI();
});

bpmSlider.addEventListener('input', () => {
  const bpm = parseInt(bpmSlider.value, 10);
  bpmValue.textContent = bpm;
  scheduler.setBpm(bpm);
});

// Per-track zoom controls
const updateZoomButtons = (trackIdx) => {
  const state = workspaceManager.getZoomState(trackIdx);
  if (!state) return;
  document.querySelectorAll(`.btn-zoom[data-track-index="${trackIdx}"]`).forEach((btn) => {
    const dir = parseInt(btn.dataset.zoomDir, 10);
    btn.disabled = dir < 0 ? state.atMin : state.atMax;
  });
};

document.querySelectorAll('.btn-zoom').forEach((btn) => {
  const trackIdx = parseInt(btn.dataset.trackIndex, 10);
  const dir = parseInt(btn.dataset.zoomDir, 10);
  btn.addEventListener('click', () => {
    workspaceManager.zoomTrack(trackIdx, dir);
    updateZoomButtons(trackIdx);
  });
});

// Track 3 open/hide toggle
const workspaceGrid = document.querySelector('.workspace-grid');
const trackPanel2 = document.querySelector('.track-panel[data-track-index="2"]');
const addTrackBtn = document.getElementById('add-track-btn');
const closeTrack2Btn = document.getElementById('close-track-2-btn');

function setThirdTrackOpen(isOpen) {
  projectState.visibleTrackCount = isOpen ? 3 : 2;
  if (trackPanel2) trackPanel2.hidden = !isOpen;
  workspaceGrid?.classList.toggle('three-tracks', isOpen);
  if (addTrackBtn) addTrackBtn.hidden = isOpen;

  if (isOpen) {
    workspaceManager.initTrack(2);
    updateZoomButtons(2);
  } else {
    workspaceManager.highlightBlock(2, null);
  }

  workspaceManager.resizeAll();
  requestAnimationFrame(() => workspaceManager.resizeAll());
}

addTrackBtn?.addEventListener('click', () => setThirdTrackOpen(true));
closeTrack2Btn?.addEventListener('click', () => setThirdTrackOpen(false));

// Save & Load Projects (localStorage)
const saveProjectBtn = document.getElementById('save-project-btn');
const loadProjectBtn = document.getElementById('load-project-btn');
const saveModal = document.getElementById('save-modal');
const saveTitleInput = document.getElementById('save-title-input');
const saveCancelBtn = document.getElementById('save-cancel-btn');
const saveConfirmBtn = document.getElementById('save-confirm-btn');
const loadModal = document.getElementById('load-modal');
const loadCloseBtn = document.getElementById('load-close-btn');
const savedProjectsList = document.getElementById('saved-projects-list');

let pendingRandomTitle = '';

function buildProjectSnapshot() {
  return {
    version: 1,
    bpm: projectState.bpm,
    visibleTrackCount: projectState.visibleTrackCount,
    variables: [...projectState.variables],
    tracks: projectState.tracks.map((t) => ({
      instrumentId: t.instrumentId,
      muted: t.muted,
      solo: t.solo,
      volume: t.volume,
    })),
    workspaces: workspaceManager.serializeWorkspaces(),
  };
}

function applyProjectSnapshot(snapshot) {
  if (!snapshot) return;

  if (projectState.isPlaying) {
    scheduler.stop((trackIdx, blockId) => workspaceManager.highlightBlock(trackIdx, blockId));
    resetTransportUI();
  }

  // 1. BPM
  const bpm = Number.isFinite(snapshot.bpm) ? snapshot.bpm : 120;
  bpmSlider.value = bpm;
  bpmValue.textContent = bpm;
  scheduler.setBpm(bpm);

  // 2. Variables (must be restored before loading Blockly workspaces so variable dropdowns resolve)
  setVariables(snapshot.variables);
  toolboxBridge.refreshVariablePills();

  // 3. Active track count (initialize Track 3 synchronously if needed before loading its blocks)
  const shouldOpenThird = Number(snapshot.visibleTrackCount) >= 3;
  setThirdTrackOpen(shouldOpenThird);

  // 4. Track mixer & instruments
  if (Array.isArray(snapshot.tracks)) {
    snapshot.tracks.forEach((savedTrack, idx) => {
      const track = projectState.tracks[idx];
      if (!track || !savedTrack) return;

      track.instrumentId = savedTrack.instrumentId || track.instrumentId;
      track.muted = Boolean(savedTrack.muted);
      track.solo = Boolean(savedTrack.solo);
      track.volume = typeof savedTrack.volume === 'number' ? savedTrack.volume : 0.85;

      const select = document.querySelector(`.instrument-select[data-track-index="${idx}"]`);
      if (select) select.value = track.instrumentId;

      const muteBtn = document.querySelector(`.btn-mute[data-track-index="${idx}"]`);
      muteBtn?.classList.toggle('muted', track.muted);

      const soloBtn = document.querySelector(`.btn-solo[data-track-index="${idx}"]`);
      soloBtn?.classList.toggle('soloed', track.solo);

      const volSlider = document.querySelector(`.volume-slider[data-track-index="${idx}"]`);
      if (volSlider) volSlider.value = Math.round(track.volume * 100);

      if (idx < projectState.visibleTrackCount) {
        instrumentBank.ensureLoaded(track.instrumentId, setStatus);
      }
    });
  }

  // 5. Blockly workspaces (runs inside Blockly.Events.disable()/enable() and recalculates beats)
  const workspaces = Array.isArray(snapshot.workspaces) ? snapshot.workspaces : [];
  workspaceManager.loadWorkspaces(workspaces);

  // 6. Refresh SVG metrics and zoom controls after deserialization
  for (let i = 0; i < projectState.visibleTrackCount; i++) {
    updateZoomButtons(i);
  }
  workspaceManager.resizeAll();
  requestAnimationFrame(() => workspaceManager.resizeAll());
}

function openSaveModal() {
  pendingRandomTitle = generateRandomTitle();
  saveTitleInput.value = '';
  saveTitleInput.placeholder = `Leave blank for: ${pendingRandomTitle}`;
  saveModal.hidden = false;
  saveTitleInput.focus();
}

function closeSaveModal() {
  saveModal.hidden = true;
}

function confirmSave() {
  const chosenTitle = saveTitleInput.value.trim() || pendingRandomTitle;
  const saved = saveProject(chosenTitle, buildProjectSnapshot());
  closeSaveModal();
  setStatus(`Saved "${saved.title}"`);
}

function renderSavedProjectsList() {
  const projects = listSavedProjects();
  savedProjectsList.innerHTML = '';

  if (!projects.length) {
    const empty = document.createElement('div');
    empty.className = 'saved-projects-empty';
    empty.textContent = 'No saved projects yet.';
    savedProjectsList.appendChild(empty);
    return;
  }

  projects.forEach((proj) => {
    const item = document.createElement('div');
    item.className = 'saved-project-item';

    const info = document.createElement('div');
    info.className = 'saved-project-info';

    const titleEl = document.createElement('div');
    titleEl.className = 'saved-project-title';
    titleEl.textContent = proj.title;

    const dateStr = proj.savedAt ? new Date(proj.savedAt).toLocaleString() : '';
    const bpmStr = proj.data?.bpm ? `${proj.data.bpm} BPM` : '';
    const trackCount = proj.data?.visibleTrackCount || 2;
    const metaEl = document.createElement('div');
    metaEl.className = 'saved-project-meta';
    metaEl.textContent = [bpmStr, `${trackCount} tracks`, dateStr].filter(Boolean).join(' • ');

    info.append(titleEl, metaEl);

    const actions = document.createElement('div');
    actions.className = 'saved-project-actions';

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'btn btn-primary';
    loadBtn.textContent = 'Load';
    loadBtn.addEventListener('click', () => {
      const full = getSavedProject(proj.id);
      if (full?.data) {
        applyProjectSnapshot(full.data);
        loadModal.hidden = true;
        setStatus(`Loaded "${full.title}"`);
      }
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-secondary';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => {
      deleteSavedProject(proj.id);
      renderSavedProjectsList();
    });

    actions.append(loadBtn, delBtn);
    item.append(info, actions);
    savedProjectsList.appendChild(item);
  });
}

saveProjectBtn?.addEventListener('click', openSaveModal);
saveCancelBtn?.addEventListener('click', closeSaveModal);
saveConfirmBtn?.addEventListener('click', confirmSave);
saveTitleInput?.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter') {
    e.preventDefault();
    confirmSave();
  } else if (e.key === 'Escape') {
    closeSaveModal();
  }
});
saveModal?.addEventListener('click', (e) => {
  if (e.target === saveModal) closeSaveModal();
});

loadProjectBtn?.addEventListener('click', () => {
  renderSavedProjectsList();
  loadModal.hidden = false;
});
loadCloseBtn?.addEventListener('click', () => {
  loadModal.hidden = true;
});
loadModal?.addEventListener('click', (e) => {
  if (e.target === loadModal) loadModal.hidden = true;
});
