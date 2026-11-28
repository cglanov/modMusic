import { CHORD_INTERVALS } from '../config/musicConstants.js';

function expandChord(rootNote, quality) {
  const intervals = CHORD_INTERVALS[quality] || [0, 4, 7];
  const rootMidi = Tone.Frequency(rootNote).toMidi();
  return intervals.map((semi) => Tone.Frequency(rootMidi + semi, 'midi').toNote());
}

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
    const ctx = { events: [], currentBeat: 0, dynamics: 0.75 };

    const walkChain = (firstBlock) => {
      let block = firstBlock;
      while (block) {
        if (block.type === 'repeat_times') {
          const times = Math.max(1, parseInt(block.getFieldValue('TIMES') || '1', 10));
          const inner = block.getInputTargetBlock('DO');
          for (let r = 0; r < times; r++) {
            walkChain(inner);
          }
        } else if (block.type === 'set_dynamics') {
          ctx.dynamics = parseFloat(block.getFieldValue('DYNAMICS') || '0.75');
        } else if (block.type === 'hold_note') {
          const beats = parseFloat(block.getFieldValue('BEATS') || '1');
          ctx.events.push({
            blockId: block.id,
            type: 'hold_note',
            pitch: block.getFieldValue('PITCH'),
            durationBeats: beats,
            startBeat: ctx.currentBeat,
            velocity: ctx.dynamics,
          });
          ctx.currentBeat += beats;
        } else if (block.type === 'hold_chord') {
          const beats = parseFloat(block.getFieldValue('BEATS') || '2');
          const root = block.getFieldValue('ROOT');
          const quality = block.getFieldValue('QUALITY');
          ctx.events.push({
            blockId: block.id,
            type: 'hold_chord',
            notes: expandChord(root, quality),
            durationBeats: beats,
            startBeat: ctx.currentBeat,
            velocity: ctx.dynamics,
          });
          ctx.currentBeat += beats;
        } else if (block.type === 'hold_rest') {
          const beats = parseFloat(block.getFieldValue('BEATS') || '1');
          ctx.events.push({
            blockId: block.id,
            type: 'hold_rest',
            durationBeats: beats,
            startBeat: ctx.currentBeat,
            velocity: 0,
          });
          ctx.currentBeat += beats;
        }
        block = block.getNextBlock();
      }
    };

    walkChain(loop?.getInputTargetBlock('DO'));
    return { events: ctx.events, totalBeats: ctx.currentBeat };
  }

  compileAll() {
    return this.workspaces.map((_, i) => this.compileTrack(i));
  }

  highlightBlock(trackIndex, blockId) {
    const ws = this.workspaces[trackIndex];
    if (ws) ws.highlightBlock(blockId);
  }
}
