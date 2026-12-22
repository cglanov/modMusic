import { createBlockWithShadows } from './blockDefinitions.js';
import { addVariable, getVariableNames } from '../state/projectState.js';

const TOOLBOX_SCALE = 0.66;
const TOOLBOX_PAD = 4;

function renderToolboxBlock(container, blockType, options = {}) {
  const prevMainWorkspace = Blockly.getMainWorkspace();

  const host = document.createElement('div');
  host.className = 'toolbox-block-host';
  host.style.width = '500px';
  host.style.height = '220px';

  container.innerHTML = '';
  container.appendChild(host);

  const ws = Blockly.inject(host, {
    readOnly: true,
    renderer: 'zelos',
    scrollbars: false,
    sounds: false,
    move: { scrollbars: false, drag: false, wheel: false },
    zoom: { controls: false, wheel: false, startScale: TOOLBOX_SCALE },
  });

  const block = createBlockWithShadows(ws, blockType, options);
  const bbox = block.getSvgRoot().getBBox();

  block.moveBy(TOOLBOX_PAD - bbox.x, TOOLBOX_PAD - bbox.y);

  const width = Math.ceil((bbox.width + TOOLBOX_PAD * 2) * TOOLBOX_SCALE);
  const height = Math.ceil((bbox.height + TOOLBOX_PAD * 2) * TOOLBOX_SCALE);
  host.style.width = `${width}px`;
  host.style.height = `${height}px`;

  Blockly.svgResize(ws);

  if (prevMainWorkspace && Blockly.common?.setMainWorkspace) {
    Blockly.common.setMainWorkspace(prevMainWorkspace);
  }
}

function bindPaletteBlockDrag(el, workspaceManager, trackPanels, updateDropIndicator) {
  el.addEventListener('pointerdown', (startEvent) => {
    startEvent.preventDefault();
    const blockType = el.dataset.blockType;
    const varName = el.dataset.varName;
    const options = varName ? { varName } : {};

    const ghost = el.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.style.left = `${startEvent.clientX}px`;
    ghost.style.top = `${startEvent.clientY}px`;
    document.body.appendChild(ghost);

    const getTargetTrackIndex = (x, y) => {
      for (const panel of trackPanels) {
        if (panel.hidden) continue;
        const rect = panel.getBoundingClientRect();
        if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
          return parseInt(panel.dataset.trackIndex, 10);
        }
      }
      return -1;
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      ghost.remove();
      trackPanels.forEach((p) => p.classList.remove('drop-target'));
      updateDropIndicator(null);
    };

    const onMove = (moveEvent) => {
      ghost.style.left = `${moveEvent.clientX}px`;
      ghost.style.top = `${moveEvent.clientY}px`;

      const idx = getTargetTrackIndex(moveEvent.clientX, moveEvent.clientY);
      trackPanels.forEach((p, i) => p.classList.toggle('drop-target', i === idx));

      if (idx !== -1) {
        const target = workspaceManager.findDropTarget(
          idx,
          blockType,
          moveEvent.clientX,
          moveEvent.clientY
        );
        updateDropIndicator(target);
      } else {
        updateDropIndicator(null);
      }
    };

    const onUp = (upEvent) => {
      const targetIndex = getTargetTrackIndex(upEvent.clientX, upEvent.clientY);
      const dropTarget =
        targetIndex !== -1
          ? workspaceManager.findDropTarget(
              targetIndex,
              blockType,
              upEvent.clientX,
              upEvent.clientY
            )
          : null;

      cleanup();

      if (targetIndex !== -1) {
        workspaceManager.addBlockFromToolbox(
          targetIndex,
          blockType,
          upEvent.clientX,
          upEvent.clientY,
          dropTarget,
          options
        );
      }
    };

    const onCancel = () => {
      cleanup();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });
}

export function initToolboxBridge(workspaceManager) {
  const paletteBlocks = document.querySelectorAll('.palette-block');
  const trackPanels = document.querySelectorAll('.track-panel');
  const pillsContainer = document.getElementById('variable-pills');
  const newVarInput = document.getElementById('new-var-name');
  const addVarBtn = document.getElementById('add-var-btn');
  const varFeedback = document.getElementById('var-feedback');

  const insertMarker = document.createElement('div');
  insertMarker.className = 'block-insert-marker';
  document.body.appendChild(insertMarker);

  const slotHighlight = document.createElement('div');
  slotHighlight.className = 'value-slot-highlight';
  document.body.appendChild(slotHighlight);

  const updateDropIndicator = (target) => {
    if (target?.kind === 'command') {
      insertMarker.style.display = 'block';
      insertMarker.style.left = `${target.left}px`;
      insertMarker.style.top = `${target.top}px`;
      insertMarker.style.width = `${target.width}px`;
      slotHighlight.style.display = 'none';
    } else if (target?.kind === 'value') {
      slotHighlight.style.display = 'block';
      slotHighlight.style.left = `${target.rect.left - 3}px`;
      slotHighlight.style.top = `${target.rect.top - 3}px`;
      slotHighlight.style.width = `${target.rect.right - target.rect.left + 6}px`;
      slotHighlight.style.height = `${target.rect.bottom - target.rect.top + 6}px`;
      insertMarker.style.display = 'none';
    } else {
      insertMarker.style.display = 'none';
      slotHighlight.style.display = 'none';
    }
  };

  const appendVariablePill = (name) => {
    if (!pillsContainer) return;
    const pill = document.createElement('div');
    pill.className = 'palette-block';
    pill.dataset.blockType = 'var_get';
    pill.dataset.varName = name;
    pill.title = `Drag "${name}" into any note, chord, beat, repeat, operator, or variable slot`;
    pillsContainer.appendChild(pill);
    renderToolboxBlock(pill, 'var_get', { varName: name });
    bindPaletteBlockDrag(pill, workspaceManager, trackPanels, updateDropIndicator);
  };

  paletteBlocks.forEach((el) => {
    const blockType = el.dataset.blockType;
    if (blockType) {
      renderToolboxBlock(el, blockType);
      bindPaletteBlockDrag(el, workspaceManager, trackPanels, updateDropIndicator);
    }
  });

  const refreshVariablePills = () => {
    if (!pillsContainer) return;
    pillsContainer.innerHTML = '';
    getVariableNames().forEach((name) => appendVariablePill(name));
  };

  refreshVariablePills();

  const handleCreateVariable = () => {
    if (!newVarInput) return;
    const result = addVariable(newVarInput.value);
    if (!result.ok) {
      if (varFeedback) varFeedback.textContent = result.reason;
      return;
    }
    if (varFeedback) varFeedback.textContent = '';
    newVarInput.value = '';
    appendVariablePill(result.name);
  };

  addVarBtn?.addEventListener('click', handleCreateVariable);
  newVarInput?.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCreateVariable();
    } else if (e.key === 'Escape') {
      newVarInput.blur();
    }
  });
  newVarInput?.addEventListener('input', () => {
    if (varFeedback) varFeedback.textContent = '';
  });

  return { refreshVariablePills };
}
