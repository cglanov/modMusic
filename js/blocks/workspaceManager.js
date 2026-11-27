export class WorkspaceManager {
  constructor(onSequenceChange) {
    this.workspaces = [];
    this.loopBlocks = [];
    this.onSequenceChange = onSequenceChange;
  }

  initAll(trackCount = 3) {
    for (let i = 0; i < trackCount; i++) {
      const host = document.getElementById(`workspace-${i}`);
      const ws = Blockly.inject(host, {
        scrollbars: true,
        trashcan: false,
        move: { scrollbars: true, drag: false, wheel: true },
        zoom: { controls: false, wheel: false },
        renderer: 'zelos',
      });

      // Create the pinned forever container block
      const loop = ws.newBlock('forever_loop');
      loop.initSvg();
      loop.render();
      loop.moveBy(16, 16);

      ws.addChangeListener((event) => {
        if (
          event.type === Blockly.Events.BLOCK_MOVE ||
          event.type === Blockly.Events.BLOCK_CHANGE ||
          event.type === Blockly.Events.BLOCK_DELETE ||
          event.type === Blockly.Events.BLOCK_CREATE
        ) {
          this.onSequenceChange(i, this.compileTrack(i));
        }
      });

      this.workspaces.push(ws);
      this.loopBlocks.push(loop);
    }

    window.addEventListener('resize', () => {
      this.workspaces.forEach((ws) => Blockly.svgResize(ws));
    });
  }

  getTrackIndexForWorkspace(workspace) {
    return this.workspaces.indexOf(workspace);
  }

  addBlockToLoop(trackIndex, blockType) {
    const ws = this.workspaces[trackIndex];
    const loop = this.loopBlocks[trackIndex];
    if (!ws || !loop) return;

    const block = ws.newBlock(blockType);
    block.initSvg();
    block.render();

    // Append to the end of the forever loop's DO stack
    const doInput = loop.getInput('DO');
    let targetConn = doInput.connection;
    let current = doInput.connection.targetBlock();

    while (current && current.getNextBlock()) {
      current = current.getNextBlock();
    }
    if (current) {
      targetConn = current.nextConnection;
    }

    targetConn.connect(block.previousConnection);
    this.onSequenceChange(trackIndex, this.compileTrack(trackIndex));
  }

  compileTrack(trackIndex) {
    const loop = this.loopBlocks[trackIndex];
    const events = [];
    let currentBeat = 0;

    let block = loop?.getInputTargetBlock('DO');
    while (block) {
      const beats = parseFloat(block.getFieldValue('BEATS') || '1');
      events.push({
        blockId: block.id,
        type: block.type,
        pitch: block.type === 'hold_note' ? block.getFieldValue('PITCH') : null,
        durationBeats: beats,
        startBeat: currentBeat,
      });
      currentBeat += beats;
      block = block.getNextBlock();
    }

    return { events, totalBeats: currentBeat };
  }

  compileAll() {
    return this.workspaces.map((_, i) => this.compileTrack(i));
  }

  highlightBlock(trackIndex, blockId) {
    const ws = this.workspaces[trackIndex];
    if (ws) ws.highlightBlock(blockId);
  }
}
