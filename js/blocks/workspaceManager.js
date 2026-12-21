import {
  expandChord,
  pickRandomBeat,
  pickRandomInt,
  snapBeatValue,
  snapRepeatValue,
} from '../config/musicConstants.js';
import { createBlockWithShadows } from './blockDefinitions.js';

function readBeatInput(block, fallback = 1) {
  const target = block.getInputTargetBlock('BEATS');
  if (!target) {
    return { value: fallback, min: fallback, max: fallback, isRandom: false };
  }
  if (target.type === 'pick_random') {
    const a = snapBeatValue(target.getFieldValue('MIN'), 1);
    const b = snapBeatValue(target.getFieldValue('MAX'), 4);
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    return {
      value: pickRandomBeat(lo, hi),
      min: lo,
      max: hi,
      isRandom: lo !== hi,
    };
  }
  const value = snapBeatValue(target.getFieldValue('NUM'), fallback);
  return { value, min: value, max: value, isRandom: false };
}

function readRepeatInput(block) {
  const target = block.getInputTargetBlock('TIMES');
  if (!target) {
    return { value: 1, min: 1, max: 1, isRandom: false };
  }
  if (target.type === 'pick_random') {
    const a = snapRepeatValue(target.getFieldValue('MIN'), 1);
    const b = snapRepeatValue(target.getFieldValue('MAX'), 4);
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    return {
      value: pickRandomInt(lo, hi),
      min: lo,
      max: hi,
      isRandom: lo !== hi,
    };
  }
  const value = snapRepeatValue(target.getFieldValue('NUM'), 1);
  return { value, min: value, max: value, isRandom: false };
}

function readNoteInput(block, inputName) {
  const target = block.getInputTargetBlock(inputName);
  if (!target) {
    return { pitch: 'C4', noteOptions: null };
  }
  if (target.type === 'choose_random_note') {
    const count = target.itemCount_ || 0;
    const options = [];
    for (let i = 0; i < count; i++) {
      const val = target.getFieldValue(`NOTE_${i}`);
      if (val) options.push(val);
    }
    if (!options.length) return { pitch: 'C4', noteOptions: null };
    return { pitch: options[0], noteOptions: options };
  }
  return { pitch: target.getFieldValue('PITCH') || 'C4', noteOptions: null };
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

  addBlockFromToolbox(trackIndex, blockType, clientX, clientY) {
    const ws = this.workspaces[trackIndex];
    const loop = this.loopBlocks[trackIndex];
    if (!ws || !loop) return;

    const block = createBlockWithShadows(ws, blockType);

    if (block.previousConnection) {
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
    } else if (block.outputConnection) {
      if (typeof clientX === 'number' && typeof clientY === 'number') {
        const wsCoords = Blockly.utils.svgMath.screenToWsCoordinates(
          ws,
          new Blockly.utils.Coordinate(clientX, clientY)
        );
        block.moveBy(Math.max(16, wsCoords.x - 60), Math.max(16, wsCoords.y - 20));
      } else {
        block.moveBy(24, 180);
      }
    }

    this.onSequenceChange(trackIndex, this.compileTrack(trackIndex));
  }

  compileTrack(trackIndex) {
    const loop = this.loopBlocks[trackIndex];
    const firstBlock = loop?.getInputTargetBlock('DO');
    const ctx = { events: [], currentBeat: 0, dynamics: 0.75 };

    const measureRange = (startBlock) => {
      let min = 0;
      let max = 0;
      let hasRandom = false;
      let block = startBlock;

      while (block) {
        if (block.type === 'repeat_times') {
          const rep = readRepeatInput(block);
          const inner = measureRange(block.getInputTargetBlock('DO'));
          min += inner.min * rep.min;
          max += inner.max * rep.max;
          if (rep.isRandom || inner.hasRandom) hasRandom = true;
        } else if (block.type === 'hold_note' || block.type === 'hold_rest') {
          const beat = readBeatInput(block, 1);
          min += beat.min;
          max += beat.max;
          if (beat.isRandom) hasRandom = true;
        } else if (block.type === 'hold_chord') {
          const beat = readBeatInput(block, 4);
          min += beat.min;
          max += beat.max;
          if (beat.isRandom) hasRandom = true;
        }
        block = block.getNextBlock();
      }

      return {
        min: Number(min.toFixed(2)),
        max: Number(max.toFixed(2)),
        hasRandom,
      };
    };

    const walkChain = (startBlock) => {
      let block = startBlock;
      while (block) {
        if (block.type === 'repeat_times') {
          const rep = readRepeatInput(block);
          const inner = block.getInputTargetBlock('DO');
          for (let r = 0; r < rep.value; r++) {
            walkChain(inner);
          }
        } else if (block.type === 'set_dynamics') {
          ctx.dynamics = parseFloat(block.getFieldValue('DYNAMICS') || '0.75');
        } else if (block.type === 'hold_note') {
          const beat = readBeatInput(block, 1);
          const note = readNoteInput(block, 'PITCH');
          ctx.events.push({
            blockId: block.id,
            type: 'hold_note',
            pitch: note.pitch,
            noteOptions: note.noteOptions,
            durationBeats: beat.value,
            startBeat: ctx.currentBeat,
            velocity: ctx.dynamics,
          });
          ctx.currentBeat += beat.value;
        } else if (block.type === 'hold_chord') {
          const beat = readBeatInput(block, 4);
          const note = readNoteInput(block, 'ROOT');
          const quality = block.getFieldValue('QUALITY') || 'major';
          ctx.events.push({
            blockId: block.id,
            type: 'hold_chord',
            root: note.pitch,
            quality,
            noteOptions: note.noteOptions,
            notes: note.noteOptions ? null : expandChord(note.pitch, quality),
            durationBeats: beat.value,
            startBeat: ctx.currentBeat,
            velocity: ctx.dynamics,
          });
          ctx.currentBeat += beat.value;
        } else if (block.type === 'hold_rest') {
          const beat = readBeatInput(block, 1);
          ctx.events.push({
            blockId: block.id,
            type: 'hold_rest',
            durationBeats: beat.value,
            startBeat: ctx.currentBeat,
            velocity: 0,
          });
          ctx.currentBeat += beat.value;
        }
        block = block.getNextBlock();
      }
    };

    const range = measureRange(firstBlock);
    walkChain(firstBlock);

    return {
      events: ctx.events,
      totalBeats: Number(ctx.currentBeat.toFixed(2)),
      minBeats: range.min,
      maxBeats: range.max,
      hasRandomDuration: range.hasRandom,
    };
  }

  compileAll() {
    return this.workspaces.map((_, i) => this.compileTrack(i));
  }

  highlightBlock(trackIndex, blockId) {
    const ws = this.workspaces[trackIndex];
    if (ws) ws.highlightBlock(blockId);
  }
}