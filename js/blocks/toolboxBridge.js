export function initToolboxBridge(workspaceManager) {
  const paletteBlocks = document.querySelectorAll('.palette-block');
  const trackPanels = document.querySelectorAll('.track-panel');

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
          workspaceManager.addBlockToLoop(targetIndex, blockType);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  });
}
