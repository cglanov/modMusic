import {
  expandChord,
  pickRandomBeat,
  pickRandomInt,
  snapBeatValue,
  snapRepeatValue,
} from '../config/musicConstants.js';
import { createBlockWithShadows } from './blockDefinitions.js';

const WORKSPACE_SCALE = 0.85;
const INPUT_VALUE_TYPE = Blockly.ConnectionType?.INPUT_VALUE ?? Blockly.INPUT_VALUE ?? 1;

const VALUE_OUTPUT_CHECKS = {
  pick_random: ['Beat', 'Repeat', 'Number'],
  choose_random_note: ['Note'],
};

let stackContextMenuRegistered = false;

function countNonShadowDescendants(block) {
  if (!block) return 0;
  return block.getDescendants(false).filter((b) => !b.isShadow()).length;
}

function registerStackContextMenuItems() {
  if (stackContextMenuRegistered) return;
  stackContextMenuRegistered = true;

  const registry = Blockly.ContextMenuRegistry?.registry;
  if (!registry) return;

  const existingDuplicate = registry.getItem('blockDuplicate');
  const duplicateWeight = existingDuplicate?.weight ?? 1;
  if (existingDuplicate) {
    registry.unregister('blockDuplicate');
  }

  registry.register({
    id: 'blockDuplicate',
    scopeType: Blockly.ContextMenuRegistry.ScopeType.BLOCK,
    weight: duplicateWeight,
    displayText(scope) {
      const count = countNonShadowDescendants(scope.block);
      return count > 1 ? `Duplicate ${count} Blocks` : 'Duplicate Block';
    },
    preconditionFn(scope) {
      const block = scope.block;
      if (!block || block.isInFlyout || block.workspace?.options?.readOnly || block.isShadow()) {
        return 'hidden';
      }
      const duplicatable =
        typeof block.isDuplicatable === 'function' ? block.isDuplicatable() : true;
      if (block.type === 'forever_loop' || !duplicatable) {
        return 'disabled';
      }
      return 'enabled';
    },
    callback(scope) {
      const block = scope.block;
      const ws = block?.workspace;
      if (!block || !ws || block.isShadow() || block.type === 'forever_loop') return;
      if (typeof block.isDeadOrDying === 'function' && block.isDeadOrDying()) return;

      const state = Blockly.serialization.blocks.save(block, {
        addCoordinates: true,
        addInputBlocks: true,
        addNextBlocks: true,
        saveIds: false,
      });
      if (!state) return;

      const origPos = block.getRelativeToSurfaceXY();
      state.x = Math.round(origPos.x + 28);
      state.y = Math.round(origPos.y + 28);

      Blockly.Events.setGroup(true);
      let duplicated = null;
      try {
        duplicated = Blockly.serialization.blocks.append(state, ws);
      } finally {
        Blockly.Events.setGroup(false);
      }

      if (duplicated) {
        if (Blockly.common?.setSelected) {
          Blockly.common.setSelected(duplicated);
        } else {
          duplicated.select?.();
        }
      }
    },
  });

  const existingDelete = registry.getItem('blockDelete');
  const deleteWeight = existingDelete?.weight ?? 6;
  if (existingDelete) {
    registry.unregister('blockDelete');
  }

  registry.register({
    id: 'blockDelete',
    scopeType: Blockly.ContextMenuRegistry.ScopeType.BLOCK,
    weight: deleteWeight,
    displayText(scope) {
      const count = countNonShadowDescendants(scope.block);
      return count > 1 ? `Delete ${count} Blocks` : 'Delete Block';
    },
    preconditionFn(scope) {
      const block = scope.block;
      if (!block || block.isInFlyout || block.workspace?.options?.readOnly || block.isShadow()) {
        return 'hidden';
      }
      if (block.type === 'forever_loop' || !block.isDeletable()) {
        return 'disabled';
      }
      return 'enabled';
    },
    callback(scope) {
      const block = scope.block;
      if (!block || block.isShadow() || block.type === 'forever_loop' || !block.isDeletable()) {
        return;
      }
      if (typeof block.isDeadOrDying === 'function' && block.isDeadOrDying()) return;

      Blockly.Events.setGroup(true);
      try {
        block.dispose(false);
      } finally {
        Blockly.Events.setGroup(false);
      }
    },
  });
}

function isValueCompatible(outputChecks, inputCheck) {
  if (!outputChecks) return false;
  if (!inputCheck || inputCheck.length === 0) return true;
  const accepted = Array.isArray(inputCheck) ? inputCheck : [inputCheck];
  return outputChecks.some((t) => accepted.includes(t));
}

function getConnectionScreenPos(ws, conn) {
  const block = conn.getSourceBlock();
  let wx = conn.x;
  let wy = conn.y;
  if (typeof conn.getOffsetInBlock === 'function' && block?.getRelativeToSurfaceXY) {
    const blockXY = block.getRelativeToSurfaceXY();
    const off = conn.getOffsetInBlock();
    if (off && blockXY) {
      wx = blockXY.x + off.x;
      wy = blockXY.y + off.y;
    }
  }
  return Blockly.utils.svgMath.wsToScreenCoordinates(
    ws,
    new Blockly.utils.Coordinate(wx, wy)
  );
}

function pointToSegmentDist(px, py, x1, x2, y) {
  const clampedX = Math.max(x1, Math.min(x2, px));
  return Math.hypot(px - clampedX, py - y);
}

function pointToRectDist(px, py, rect) {
  const dx = Math.max(rect.left - px, 0, px - rect.right);
  const dy = Math.max(rect.top - py, 0, py - rect.bottom);
  return Math.hypot(dx, dy);
}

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
    this.activeDrag = null;
    this.lastPointer = { x: 0, y: 0 };
    this.pendingDropOverToolbox = null;
    this.dragHandlersBound = false;
    this.defaultTrashText = 'Drag blocks here or press Delete to remove';
  }

  initAll(trackCount = 3) {
    registerStackContextMenuItems();
    this.initDeleteDragHandlers();

    for (let i = 0; i < trackCount; i++) {
      const host = document.getElementById(`workspace-${i}`);
      const ws = Blockly.inject(host, {
        scrollbars: true,
        trashcan: false,
        move: { scrollbars: true, drag: false, wheel: true },
        zoom: { controls: false, wheel: false, startScale: WORKSPACE_SCALE },
        renderer: 'zelos',
      });

      const loop = ws.newBlock('forever_loop');
      loop.initSvg();
      loop.render();
      loop.moveBy(16, 16);

      ws.addChangeListener((event) => {
        if (event.type === Blockly.Events.BLOCK_DRAG) {
          this.handleBlockDragEvent(i, ws, event);
          return;
        }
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

  initDeleteDragHandlers() {
    if (this.dragHandlersBound) return;
    this.dragHandlersBound = true;

    const trashZone = document.getElementById('trash-zone');
    if (trashZone?.textContent?.trim()) {
      this.defaultTrashText = trashZone.textContent.trim();
    }

    window.addEventListener(
      'pointerdown',
      (e) => {
        this.pendingDropOverToolbox = null;
        this.lastPointer = { x: e.clientX, y: e.clientY };
      },
      true
    );

    window.addEventListener(
      'pointermove',
      (e) => {
        this.lastPointer = { x: e.clientX, y: e.clientY };
        if (this.activeDrag) {
          this.updateToolboxDeleteHighlight();
        }
      },
      true
    );

    window.addEventListener(
      'pointerup',
      (e) => {
        this.lastPointer = { x: e.clientX, y: e.clientY };
        if (this.activeDrag) {
          this.pendingDropOverToolbox = this.isPointInToolbox(e.clientX, e.clientY);
        }
      },
      true
    );

    window.addEventListener(
      'pointercancel',
      () => {
        this.pendingDropOverToolbox = false;
        this.activeDrag = null;
        this.clearDragVisuals();
      },
      true
    );

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.activeDrag) {
        this.activeDrag.cancelled = true;
        this.pendingDropOverToolbox = false;
        this.clearDragVisuals();
      }
    });
  }

  isPointInToolbox(x, y) {
    const toolbox = document.getElementById('toolbox-panel');
    if (!toolbox) return false;
    const rect = toolbox.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  updateToolboxDeleteHighlight() {
    const toolbox = document.getElementById('toolbox-panel');
    const trashZone = document.getElementById('trash-zone');
    const overToolbox =
      Boolean(this.activeDrag && !this.activeDrag.cancelled) &&
      this.isPointInToolbox(this.lastPointer.x, this.lastPointer.y);

    toolbox?.classList.toggle('delete-target', overToolbox);
    if (trashZone) {
      trashZone.classList.toggle('active', overToolbox);
      trashZone.textContent = overToolbox
        ? 'Release to delete block(s)'
        : this.defaultTrashText;
    }
  }

  clearDragVisuals() {
    document.querySelectorAll('.track-panel').forEach((panel) => {
      panel.classList.remove('dragging-out', 'dragging-svg-fallback');
    });
    const toolbox = document.getElementById('toolbox-panel');
    toolbox?.classList.remove('delete-target');

    const trashZone = document.getElementById('trash-zone');
    if (trashZone) {
      trashZone.classList.remove('active');
      trashZone.textContent = this.defaultTrashText;
    }
  }

  handleBlockDragEvent(trackIndex, ws, event) {
    const draggedBlockId = event.blockId || event.blocks?.[0]?.id;

    if (event.isStart) {
      this.pendingDropOverToolbox = null;
      this.activeDrag = {
        trackIndex,
        ws,
        blockId: draggedBlockId,
        cancelled: false,
      };

      const panel = document.querySelector(`.track-panel[data-track-index="${trackIndex}"]`);
      if (panel) {
        panel.classList.add('dragging-out');
        const block = draggedBlockId ? ws.getBlockById(draggedBlockId) : null;
        if (block && !block.getSvgRoot()?.closest('.blocklyBlockDragSurface')) {
          panel.classList.add('dragging-svg-fallback');
        }
      }

      this.updateToolboxDeleteHighlight();
      return;
    }

    const dragInfo = this.activeDrag;
    const shouldDelete =
      this.pendingDropOverToolbox ??
      this.isPointInToolbox(this.lastPointer.x, this.lastPointer.y);

    this.activeDrag = null;
    this.pendingDropOverToolbox = null;
    this.clearDragVisuals();

    if (dragInfo && !dragInfo.cancelled && dragInfo.trackIndex === trackIndex && shouldDelete) {
      const targetId = dragInfo.blockId || draggedBlockId;
      const block = targetId ? ws.getBlockById(targetId) : null;
      if (block && !block.isShadow() && block.isDeletable()) {
        Blockly.Events.setGroup(true);
        try {
          block.dispose(false);
        } finally {
          Blockly.Events.setGroup(false);
        }
        this.onSequenceChange(trackIndex, this.compileTrack(trackIndex));
      }
    }
  }

  findDropTarget(trackIndex, blockType, clientX, clientY) {
    const ws = this.workspaces[trackIndex];
    const loop = this.loopBlocks[trackIndex];
    const hostEl = document.getElementById(`workspace-${trackIndex}`);
    if (!ws || !loop || !hostEl) return null;

    const hostRect = hostEl.getBoundingClientRect();
    const outputChecks = VALUE_OUTPUT_CHECKS[blockType];

    // Value / reporter blocks snap directly into compatible value slots
    if (outputChecks) {
      let best = null;
      const maxDist = 40;

      for (const block of ws.getAllBlocks(false)) {
        if (block.isShadow()) continue;
        for (const input of block.inputList) {
          if (!input.connection || input.connection.type !== INPUT_VALUE_TYPE) continue;
          if (!isValueCompatible(outputChecks, input.connection.getCheck())) continue;

          const targetBlock = input.connection.targetBlock();
          let rect;
          if (targetBlock?.getSvgRoot()) {
            const r = targetBlock.getSvgRoot().getBoundingClientRect();
            rect = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
          } else {
            const p = getConnectionScreenPos(ws, input.connection);
            rect = { left: p.x, right: p.x + 48, top: p.y - 16, bottom: p.y + 16 };
          }

          if (
            rect.bottom < hostRect.top ||
            rect.top > hostRect.bottom ||
            rect.right < hostRect.left ||
            rect.left > hostRect.right
          ) {
            continue;
          }

          const dist = pointToRectDist(clientX, clientY, rect);
          const centerDist = Math.hypot(
            clientX - (rect.left + rect.right) / 2,
            clientY - (rect.top + rect.bottom) / 2
          );

          if (
            dist <= maxDist &&
            (!best ||
              dist < best.dist - 0.5 ||
              (Math.abs(dist - best.dist) <= 0.5 && centerDist < best.centerDist))
          ) {
            best = { connection: input.connection, rect, dist, centerDist };
          }
        }
      }

      if (!best) return null;
      return {
        kind: 'value',
        trackIndex,
        connection: best.connection,
        rect: best.rect,
      };
    }

    // Command blocks snap to any seam inside forever_loop, repeat_times, or standalone stacks
    const candidates = [];

    for (const block of ws.getAllBlocks(false)) {
      if (block.isShadow() || block.outputConnection) continue;
      const svgRoot = block.getSvgRoot();
      if (!svgRoot) continue;
      const blockRect = svgRoot.getBoundingClientRect();

      // Statement mouth (top inner slot of forever_loop or repeat_times)
      const doInput = block.getInput('DO');
      if (doInput?.connection) {
        const conn = doInput.connection;
        const pos = getConnectionScreenPos(ws, conn);
        const firstChild = conn.targetBlock();
        const barWidth = firstChild?.getSvgRoot()
          ? Math.max(140, Math.min(260, firstChild.getSvgRoot().getBoundingClientRect().width))
          : Math.max(140, Math.min(240, blockRect.width - 16));
        candidates.push({
          mode: 'after',
          connection: conn,
          x: pos.x,
          y: pos.y,
          width: barWidth,
        });
      }

      // Seam immediately below this command block
      if (block.nextConnection) {
        const conn = block.nextConnection;
        const pos = getConnectionScreenPos(ws, conn);
        candidates.push({
          mode: 'after',
          connection: conn,
          x: pos.x,
          y: pos.y,
          width: Math.max(140, Math.min(260, blockRect.width)),
        });
      }

      // Seam immediately above a standalone top-level command block
      if (block.previousConnection && !block.previousConnection.isConnected()) {
        const conn = block.previousConnection;
        const pos = getConnectionScreenPos(ws, conn);
        candidates.push({
          mode: 'before',
          connection: conn,
          x: pos.x,
          y: pos.y,
          width: Math.max(140, Math.min(260, blockRect.width)),
        });
      }
    }

    let best = null;
    const maxDist = 52;

    for (const c of candidates) {
      if (c.y < hostRect.top - 8 || c.y > hostRect.bottom + 8) continue;
      const x1 = c.x - 16;
      const x2 = c.x + c.width + 16;
      if (x2 < hostRect.left || x1 > hostRect.right) continue;

      const dist = pointToSegmentDist(clientX, clientY, x1, x2, c.y);
      if (dist <= maxDist && (!best || dist < best.dist)) {
        best = { ...c, dist };
      }
    }

    // Empty forever_loop: snap cleanly into it when hovering anywhere over the track panel
    if (!best && !loop.getInputTargetBlock('DO')) {
      const conn = loop.getInput('DO')?.connection;
      if (conn) {
        const pos = getConnectionScreenPos(ws, conn);
        if (pos.y >= hostRect.top - 8 && pos.y <= hostRect.bottom + 8) {
          best = {
            mode: 'after',
            connection: conn,
            x: pos.x,
            y: pos.y,
            width: 160,
          };
        }
      }
    }

    if (!best) return null;

    const left = Math.max(hostRect.left + 4, best.x - 10);
    const right = Math.min(hostRect.right - 4, best.x + best.width);
    return {
      kind: 'command',
      trackIndex,
      mode: best.mode,
      connection: best.connection,
      left,
      top: best.y,
      width: Math.max(40, right - left),
    };
  }

  getTrackIndexForWorkspace(workspace) {
    return this.workspaces.indexOf(workspace);
  }

  addBlockFromToolbox(trackIndex, blockType, clientX, clientY, dropTarget = null) {
    const ws = this.workspaces[trackIndex];
    const loop = this.loopBlocks[trackIndex];
    const hostEl = document.getElementById(`workspace-${trackIndex}`);
    if (!ws || !loop) return;

    const hostRect = hostEl?.getBoundingClientRect();

    Blockly.Events.setGroup(true);
    try {
      const block = createBlockWithShadows(ws, blockType);

      if (dropTarget?.kind === 'value' && block.outputConnection) {
        const targetConn = dropTarget.connection;
        const existingTarget = targetConn.targetBlock();

        if (existingTarget && !existingTarget.isShadow()) {
          targetConn.disconnect();
          const parentPos = targetConn.getSourceBlock().getRelativeToSurfaceXY();
          const existingPos = existingTarget.getRelativeToSurfaceXY();
          existingTarget.moveBy(
            parentPos.x - existingPos.x + 24,
            parentPos.y - existingPos.y + 64
          );
        }

        targetConn.connect(block.outputConnection);
        if (typeof block.enforceModeConstraints_ === 'function') {
          block.enforceModeConstraints_();
        }
      } else if (dropTarget?.kind === 'command' && block.previousConnection) {
        const targetConn = dropTarget.connection;

        if (dropTarget.mode === 'after') {
          const existingNext = targetConn.targetBlock();
          if (existingNext) {
            targetConn.disconnect();
          }
          targetConn.connect(block.previousConnection);
          if (existingNext && block.nextConnection) {
            block.nextConnection.connect(existingNext.previousConnection);
          }
        } else if (dropTarget.mode === 'before' && block.nextConnection) {
          const targetBlock = targetConn.getSourceBlock();
          const targetPos = targetBlock.getRelativeToSurfaceXY();
          const curPos = block.getRelativeToSurfaceXY();
          const offsetY =
            block.nextConnection.getOffsetInBlock?.()?.y ||
            block.getHeightWidth?.().height ||
            48;
          block.moveBy(targetPos.x - curPos.x, targetPos.y - curPos.y - offsetY);
          block.nextConnection.connect(targetConn);
        }
      } else if (
        typeof clientX === 'number' &&
        typeof clientY === 'number' &&
        (!hostRect || clientY >= hostRect.top)
      ) {
        const wsCoords = Blockly.utils.svgMath.screenToWsCoordinates(
          ws,
          new Blockly.utils.Coordinate(clientX, clientY)
        );
        const size = block.getHeightWidth?.() || { width: 120, height: 40 };
        block.moveBy(
          Math.max(8, wsCoords.x - size.width / 2),
          Math.max(8, wsCoords.y - size.height / 2)
        );
      } else {
        block.moveBy(24, 180);
      }
    } finally {
      Blockly.Events.setGroup(false);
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