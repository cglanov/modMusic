import { createBlockWithShadows } from './blockDefinitions.js';

const TOOLBOX_SCALE = 0.88;
const TOOLBOX_PAD = 4;

function renderToolboxBlock(container, blockType) {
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

  const block = createBlockWithShadows(ws, blockType);
  const bbox = block.getSvgRoot().getBBox();

  block.moveBy(TOOLBOX_PAD - bbox.x, TOOLBOX_PAD - bbox.y);

  const width = Math.ceil((bbox.width + TOOLBOX_PAD * 2) * TOOLBOX_SCALE);
  const height = Math.ceil((bbox.height + TOOLBOX_PAD * 2) * TOOLBOX_SCALE);
  host.style.width = `${width}px`;
  host.style.height = `${height}px`;

  Blockly.svgResize(ws);
}

export function initToolboxBridge(workspaceManager) {
  const paletteBlocks = document.querySelectorAll('.palette-block');
  const trackPanels = document.querySelectorAll('.track-panel');

  const prevMainWorkspace = Blockly.getMainWorkspace();
  paletteBlocks.forEach((el) => {
    const blockType = el.dataset.blockType;
    if (blockType) {
      renderToolboxBlock(el, blockType);
    }
  });
  if (prevMainWorkspace && Blockly.common?.setMainWorkspace) {
    Blockly.common.setMainWorkspace(prevMainWorkspace);
  }

  paletteBlocks.forEach((el) => {
    el.addEventListener('pointerdown', (startEvent) => {
      startEvent.preventDefault();
      const blockType = el.dataset.blockType;

      const ghost = el.cloneNode(true);
      ghost.classList.add('drag-ghost');
      ghost.style.left = `${startEvent.clientX}px`;
      ghost.style.top = `${startEvent.clientY}px`;
      document.body.appendChild(ghost);

      const getTargetTrackIndex = (x, y) => {
        for (const panel of trackPanels) {
          const rect = panel.getBoundingClientRect();
          if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
            return parseInt(panel.dataset.trackIndex, 10);
          }
        }
        return -1;
      };

      const onMove = (moveEvent) => {
        ghost.style.left = `${moveEvent.clientX}px`;
        ghost.style.top = `${moveEvent.clientY}px`;

        const idx = getTargetTrackIndex(moveEvent.clientX, moveEvent.clientY);
        trackPanels.forEach((p, i) => p.classList.toggle('drop-target', i === idx));
      };

      const onUp = (upEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        ghost.remove();
        trackPanels.forEach((p) => p.classList.remove('drop-target'));

        const targetIndex = getTargetTrackIndex(upEvent.clientX, upEvent.clientY);
        if (targetIndex !== -1) {
          workspaceManager.addBlockFromToolbox(
            targetIndex,
            blockType,
            upEvent.clientX,
            upEvent.clientY
          );
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  });
}