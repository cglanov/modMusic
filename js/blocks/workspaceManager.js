import {
  applyMusicOperator,
  expandChord,
  midiToNote,
  parseNoteOrNumber,
  pickRandomBeat,
  pickRandomInt,
  pickRandomNumber,
  snapBeatValue,
  snapRepeatValue,
} from '../config/musicConstants.js';
import { createBlockWithShadows, getPickRandomMode } from './blockDefinitions.js';

const WORKSPACE_SCALE = 0.72;
const MIN_ZOOM_SCALE = 0.4;
const MAX_ZOOM_SCALE = 1.4;
const ZOOM_SCALE_SPEED = 1.15;
const MAX_REPEAT = 64;
const MAX_EVENTS = 2048;
const INPUT_VALUE_TYPE = Blockly.ConnectionType?.INPUT_VALUE ?? Blockly.INPUT_VALUE ?? 1;

const VALUE_OUTPUT_CHECKS = {
  pick_random: ['Number', 'Beat', 'Repeat'],
  choose_random_note: ['Note', 'Beat', 'Number'],
  operator_add: ['Number', 'Note', 'Beat', 'Repeat'],
  operator_subtract: ['Number', 'Note', 'Beat', 'Repeat'],
  var_get: ['Number', 'Note', 'Beat', 'Repeat'],
};

const DEFAULT_VALUE_SHADOWS = {
  hold_note: {
    PITCH: ['note_input', 'PITCH', 'C4'],
    BEATS: ['beat_input', 'NUM', 1],
  },
  hold_chord: {
    ROOT: ['note_input', 'PITCH', 'C4'],
    BEATS: ['beat_input', 'NUM', 4],
  },
  hold_rest: {
    BEATS: ['beat_input', 'NUM', 1],
  },
  repeat_times: {
    TIMES: ['repeat_input', 'NUM', 2],
  },
  pick_random: {
    MIN: ['random_bound_input', 'NUM', 1],
    MAX: ['random_bound_input', 'NUM', 4],
  },
  operator_add: {
    A: ['flex_value_input', 'VAL', 'C4'],
    B: ['flex_value_input', 'VAL', '1'],
  },
  operator_subtract: {
    A: ['flex_value_input', 'VAL', 'C4'],
    B: ['flex_value_input', 'VAL', '1'],
  },
  var_set: {
    VALUE: ['flex_value_input', 'VAL', 'C4'],
  },
  var_change: {
    DELTA: ['flex_value_input', 'VAL', '1'],
  },
};

let stackContextMenuRegistered = false;

function countNonShadowDescendants(block) {
  if (!block) return 0;
  return block.getDescendants(false).filter((b) => !b.isShadow()).length;
}

function getLastBlockInStack(block) {
  let cur = block;
  while (cur?.getNextBlock?.()) {
    cur = cur.getNextBlock();
  }
  return cur;
}

function getBlockDepth(block) {
  let depth = 0;
  let cur = block?.getParent?.();
  while (cur) {
    depth++;
    cur = cur.getParent?.();
  }
  return depth;
}

function formatShadowFieldValue(shadowType, value) {
  return shadowType === 'flex_value_input' ? String(value) : value;
}

function attachShadow(ws, parentBlock, inputName, shadowType, fieldName, value) {
  const input = parentBlock.getInput(inputName);
  if (!input?.connection) return null;

  const formattedValue = formatShadowFieldValue(shadowType, value);
  const existingTarget = input.connection.targetBlock();

  if (existingTarget && !existingTarget.isDeadOrDying?.()) {
    if (existingTarget.isShadow() && existingTarget.type === shadowType) {
      const currentVal = existingTarget.getFieldValue(fieldName);
      input.connection.setShadowState({
        type: shadowType,
        fields: { [fieldName]: currentVal ?? formattedValue },
      });
      if (ws.rendered && (!existingTarget.rendered || !existingTarget.getSvgRoot?.())) {
        existingTarget.initSvg();
      }
      return existingTarget;
    }

    if (!input.connection.getShadowState?.()) {
      input.connection.setShadowState({
        type: shadowType,
        fields: { [fieldName]: formattedValue },
      });
    }
    return existingTarget;
  }

  if (input.connection.isConnected()) {
    input.connection.disconnect();
  }

  const shadow = ws.newBlock(shadowType);
  shadow.setShadow(true);
  shadow.setFieldValue(formattedValue, fieldName);

  const resolvedVal = shadow.getFieldValue(fieldName);
  input.connection.setShadowState({
    type: shadowType,
    fields: { [fieldName]: resolvedVal ?? formattedValue },
  });

  if (ws.rendered) {
    shadow.initSvg();
  }

  input.connection.connect(shadow.outputConnection);

  if (ws.rendered) {
    shadow.render(false);
  }
  return shadow;
}

function normalizeWorkspaceShadows(ws) {
  if (!ws) return;

  for (const block of [...ws.getAllBlocks(false)]) {
    if (!block || block.isShadow() || block.isDeadOrDying?.()) continue;
    const defaults = DEFAULT_VALUE_SHADOWS[block.type];
    if (!defaults) continue;

    for (const input of block.inputList) {
      if (!input.connection || input.connection.type !== INPUT_VALUE_TYPE) continue;

      const spec = defaults[input.name];
      if (!spec) continue;

      const [shadowType, fieldName, defaultValue] = spec;
      const target = input.connection.targetBlock();

      if (!target || target.isDeadOrDying?.()) {
        const existingState = input.connection.getShadowState?.();
        const savedValue =
          existingState?.type === shadowType && existingState.fields?.[fieldName] !== undefined
            ? existingState.fields[fieldName]
            : defaultValue;
        attachShadow(ws, block, input.name, shadowType, fieldName, savedValue);
      } else if (target.isShadow()) {
        const targetVal =
          target.type === shadowType
            ? target.getFieldValue(fieldName)
            : formatShadowFieldValue(shadowType, defaultValue);
        input.connection.setShadowState({
          type: target.type || shadowType,
          fields: { [fieldName]: targetVal ?? formatShadowFieldValue(shadowType, defaultValue) },
        });
        if (ws.rendered && (!target.rendered || !target.getSvgRoot?.())) {
          target.initSvg();
        }
      } else {
        if (!input.connection.getShadowState?.()) {
          input.connection.setShadowState({
            type: shadowType,
            fields: { [fieldName]: formatShadowFieldValue(shadowType, defaultValue) },
          });
        }
        if (ws.rendered && (!target.rendered || !target.getSvgRoot?.())) {
          target.initSvg();
        }
      }
    }
  }
}

function enforcePickRandomConstraints(rootBlock) {
  if (!rootBlock?.getDescendants) return;
  for (const descendant of rootBlock.getDescendants(false)) {
    if (typeof descendant.enforceModeConstraints_ === 'function') {
      descendant.lastMode_ = null;
      descendant.enforceModeConstraints_();
    }
  }
}

function enforceAllPickRandomConstraints(ws) {
  if (!ws) return;
  for (const block of ws.getAllBlocks(false)) {
    if (!block || block.isDeadOrDying?.()) continue;
    if (typeof block.enforceModeConstraints_ === 'function') {
      block.lastMode_ = null;
      block.enforceModeConstraints_();
    }
  }
}

function rerenderWorkspaceBlocks(ws) {
  if (!ws || !ws.rendered) return;

  const blocks = ws
    .getAllBlocks(false)
    .filter((b) => b && !b.isDeadOrDying?.())
    .sort((a, b) => getBlockDepth(b) - getBlockDepth(a));

  for (const block of blocks) {
    if (!block.rendered || !block.getSvgRoot?.()) {
      block.initSvg();
    }
    block.render(false);
  }

  ws.render();
  if (typeof Blockly.renderManagement?.finishQueuedRenders === 'function') {
    Blockly.renderManagement.finishQueuedRenders();
  }
  Blockly.svgResize(ws);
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
      if (block.type === 'when_run' || !block.isDeletable() || !duplicatable) {
        return 'disabled';
      }
      return 'enabled';
    },
    callback(scope) {
      const block = scope.block;
      const ws = block?.workspace;
      if (!block || !ws || block.isShadow() || block.type === 'when_run' || !block.isDeletable()) {
        return;
      }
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
        if (duplicated) {
          normalizeWorkspaceShadows(ws);
          enforcePickRandomConstraints(duplicated);
          duplicated.render();
        }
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
      if (block.type === 'when_run' || !block.isDeletable()) {
        return 'disabled';
      }
      return 'enabled';
    },
    callback(scope) {
      const block = scope.block;
      if (!block || block.isShadow() || block.type === 'when_run' || !block.isDeletable()) {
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

function evaluateValue(block, vars, mode = 'number') {
  if (!block) return null;

  if (block.type === 'note_input') {
    return block.getFieldValue('PITCH') || 'C4';
  }
  if (block.type === 'beat_input') {
    return snapBeatValue(block.getFieldValue('NUM'), 1);
  }
  if (block.type === 'repeat_input') {
    return snapRepeatValue(block.getFieldValue('NUM'), 1);
  }
  if (block.type === 'random_bound_input') {
    const num = Number(block.getFieldValue('NUM'));
    return Number.isFinite(num) ? num : 1;
  }
  if (block.type === 'flex_value_input') {
    const parsed = parseNoteOrNumber(block.getFieldValue('VAL'));
    return parsed ? parsed.value : 'C4';
  }
  if (block.type === 'choose_random_note') {
    const count = block.itemCount_ || 0;
    const parsedOptions = [];
    for (let i = 0; i < count; i++) {
      const parsed = parseNoteOrNumber(block.getFieldValue(`NOTE_${i}`));
      if (parsed) parsedOptions.push(parsed);
    }
    if (!parsedOptions.length) {
      return mode === 'note' ? 'C4' : mode === 'repeat' ? 1 : 0.25;
    }

    let pool = parsedOptions;
    if (mode === 'beat' || mode === 'repeat') {
      const numeric = parsedOptions.filter((p) => p.kind === 'number');
      if (numeric.length) pool = numeric;
    } else if (mode === 'note') {
      const notes = parsedOptions.filter((p) => p.kind === 'note');
      if (notes.length) pool = notes;
    }

    return pool[Math.floor(Math.random() * pool.length)].value;
  }
  if (block.type === 'var_get') {
    const name = block.getFieldValue('VAR');
    if (vars.has(name)) {
      return vars.get(name);
    }
    if (mode === 'note') {
      vars.set(name, 'C4');
      return 'C4';
    }
    return 0;
  }
  if (block.type === 'operator_add' || block.type === 'operator_subtract') {
    const left = evaluateValue(block.getInputTargetBlock('A'), vars, 'number');
    const right = evaluateValue(block.getInputTargetBlock('B'), vars, 'number');
    const op = block.type === 'operator_add' ? '+' : '-';
    return applyMusicOperator(op, left, right);
  }
  if (block.type === 'pick_random') {
    const effectiveMode = mode === 'beat' || mode === 'repeat' ? mode : getPickRandomMode(block);
    const rawMin = evaluateValue(block.getInputTargetBlock('MIN'), vars, 'number');
    const rawMax = evaluateValue(block.getInputTargetBlock('MAX'), vars, 'number');
    const parsedMin = parseNoteOrNumber(rawMin);
    const parsedMax = parseNoteOrNumber(rawMax);
    const minNum = parsedMin?.kind === 'number' ? parsedMin.value : 1;
    const maxNum = parsedMax?.kind === 'number' ? parsedMax.value : 4;

    if (effectiveMode === 'repeat') {
      return pickRandomInt(minNum, maxNum);
    }
    if (effectiveMode === 'beat') {
      return pickRandomBeat(minNum, maxNum);
    }
    return pickRandomNumber(minNum, maxNum);
  }

  return null;
}

function readBeatInput(block, vars, fallback = 1) {
  const target = block.getInputTargetBlock('BEATS');
  if (!target) return fallback;
  const val = evaluateValue(target, vars, 'beat');
  const parsed = parseNoteOrNumber(val);
  if (parsed?.kind === 'number') {
    return snapBeatValue(parsed.value, fallback);
  }
  return fallback;
}

function readRepeatInput(block, vars) {
  const target = block.getInputTargetBlock('TIMES');
  if (!target) return 1;
  const val = evaluateValue(target, vars, 'repeat');
  const parsed = parseNoteOrNumber(val);
  if (parsed?.kind === 'number') {
    return Math.min(MAX_REPEAT, snapRepeatValue(parsed.value, 1));
  }
  return 1;
}

function readNoteInput(block, inputName, vars) {
  const target = block.getInputTargetBlock(inputName);
  if (!target) return { pitch: 'C4' };
  const val = evaluateValue(target, vars, 'note');
  const parsed = parseNoteOrNumber(val);
  if (parsed?.kind === 'note') {
    return { pitch: parsed.value };
  }
  if (parsed?.kind === 'number' && parsed.value >= 24 && parsed.value <= 108) {
    return { pitch: midiToNote(parsed.value) };
  }
  return { pitch: 'C4' };
}

function evaluateRangeValue(block, rangeVars, mode = 'number') {
  if (!block) return { kind: 'number', min: 0, max: 0, isRandom: false };

  if (block.type === 'beat_input') {
    const v = snapBeatValue(block.getFieldValue('NUM'), 1);
    return { kind: 'number', min: v, max: v, isRandom: false };
  }
  if (block.type === 'repeat_input') {
    const v = snapRepeatValue(block.getFieldValue('NUM'), 1);
    return { kind: 'number', min: v, max: v, isRandom: false };
  }
  if (block.type === 'random_bound_input') {
    const n = Number(block.getFieldValue('NUM'));
    const v = Number.isFinite(n) ? n : 1;
    return { kind: 'number', min: v, max: v, isRandom: false };
  }
  if (block.type === 'flex_value_input') {
    const parsed = parseNoteOrNumber(block.getFieldValue('VAL'));
    if (parsed?.kind === 'number') {
      return { kind: 'number', min: parsed.value, max: parsed.value, isRandom: false };
    }
    return { kind: 'note', min: 0, max: 0, isRandom: false };
  }
  if (block.type === 'note_input') {
    return { kind: 'note', min: 0, max: 0, isRandom: false };
  }
  if (block.type === 'choose_random_note') {
    const count = block.itemCount_ || 0;
    const nums = [];
    let hasNote = false;
    for (let i = 0; i < count; i++) {
      const parsed = parseNoteOrNumber(block.getFieldValue(`NOTE_${i}`));
      if (!parsed) continue;
      if (parsed.kind === 'number') {
        nums.push(parsed.value);
      } else {
        hasNote = true;
      }
    }

    if (nums.length && (mode === 'beat' || mode === 'repeat' || !hasNote)) {
      const normalized = nums.map((n) =>
        mode === 'beat'
          ? snapBeatValue(n, 0.25)
          : mode === 'repeat'
            ? snapRepeatValue(n, 1)
            : n
      );
      const lo = Math.min(...normalized);
      const hi = Math.max(...normalized);
      return {
        kind: 'number',
        min: lo,
        max: hi,
        isRandom: lo !== hi || (mode !== 'beat' && mode !== 'repeat' && hasNote),
      };
    }

    return { kind: 'note', min: 0, max: 0, isRandom: false };
  }
  if (block.type === 'var_get') {
    const name = block.getFieldValue('VAR');
    return rangeVars.get(name) || { kind: 'number', min: 0, max: 0, isRandom: false };
  }
  if (block.type === 'operator_add' || block.type === 'operator_subtract') {
    const left = evaluateRangeValue(block.getInputTargetBlock('A'), rangeVars, 'number');
    const right = evaluateRangeValue(block.getInputTargetBlock('B'), rangeVars, 'number');
    if (left.kind === 'number' && right.kind === 'number') {
      if (block.type === 'operator_add') {
        return {
          kind: 'number',
          min: Number((left.min + right.min).toFixed(4)),
          max: Number((left.max + right.max).toFixed(4)),
          isRandom: left.isRandom || right.isRandom,
        };
      }
      return {
        kind: 'number',
        min: Number((left.min - right.max).toFixed(4)),
        max: Number((left.max - right.min).toFixed(4)),
        isRandom: left.isRandom || right.isRandom,
      };
    }
    return { kind: 'note', min: 0, max: 0, isRandom: left.isRandom || right.isRandom };
  }
  if (block.type === 'pick_random') {
    const effectiveMode = mode === 'beat' || mode === 'repeat' ? mode : getPickRandomMode(block);
    const rMin = evaluateRangeValue(block.getInputTargetBlock('MIN'), rangeVars, 'number');
    const rMax = evaluateRangeValue(block.getInputTargetBlock('MAX'), rangeVars, 'number');
    const rawLo = Math.min(rMin.min, rMax.min);
    const rawHi = Math.max(rMin.max, rMax.max);

    if (effectiveMode === 'repeat') {
      const lo = snapRepeatValue(rawLo, 1);
      const hi = snapRepeatValue(rawHi, 4);
      return { kind: 'number', min: lo, max: hi, isRandom: lo !== hi || rMin.isRandom || rMax.isRandom };
    }
    if (effectiveMode === 'beat') {
      const lo = snapBeatValue(rawLo, 0.25);
      const hi = snapBeatValue(rawHi, 4);
      return { kind: 'number', min: lo, max: hi, isRandom: lo !== hi || rMin.isRandom || rMax.isRandom };
    }
    return {
      kind: 'number',
      min: rawLo,
      max: rawHi,
      isRandom: rawLo !== rawHi || rMin.isRandom || rMax.isRandom,
    };
  }

  return { kind: 'number', min: 0, max: 0, isRandom: false };
}

export class WorkspaceManager {
  constructor(onSequenceChange) {
    this.workspaces = [];
    this.rootBlocks = [];
    this.onSequenceChange = onSequenceChange;
    this.activeDrag = null;
    this.lastPointer = { x: 0, y: 0 };
    this.pendingDropOverToolbox = null;
    this.pendingDropTrackIndex = null;
    this.pendingDropTarget = null;
    this.pendingDropCoords = null;
    this.insertMarker = null;
    this.slotHighlight = null;
    this.dragHandlersBound = false;
    this.resizeHandlerBound = false;
    this.defaultTrashText = 'Drag blocks here or press Delete to remove';
  }

  initAll(trackCount = 2) {
    registerStackContextMenuItems();
    this.initDeleteDragHandlers();

    for (let i = 0; i < trackCount; i++) {
      this.initTrack(i);
    }

    if (!this.resizeHandlerBound) {
      this.resizeHandlerBound = true;
      window.addEventListener('resize', () => this.resizeAll());
    }
  }

  initTrack(trackIndex) {
    if (this.workspaces[trackIndex]) return this.workspaces[trackIndex];

    const host = document.getElementById(`workspace-${trackIndex}`);
    if (!host) return null;

    const ws = Blockly.inject(host, {
      scrollbars: true,
      trashcan: false,
      move: { scrollbars: true, drag: false, wheel: true },
      zoom: {
        controls: false,
        wheel: false,
        startScale: WORKSPACE_SCALE,
        minScale: MIN_ZOOM_SCALE,
        maxScale: MAX_ZOOM_SCALE,
        scaleSpeed: ZOOM_SCALE_SPEED,
      },
      renderer: 'zelos',
    });

    const rootBlock = ws.newBlock('when_run');
    rootBlock.initSvg();
    rootBlock.render();
    rootBlock.moveBy(16, 16);

    ws.addChangeListener((event) => {
      if (event.type === Blockly.Events.BLOCK_DRAG) {
        this.handleBlockDragEvent(trackIndex, ws, event);
        return;
      }
      if (
        event.type === Blockly.Events.BLOCK_MOVE ||
        event.type === Blockly.Events.BLOCK_CHANGE ||
        event.type === Blockly.Events.BLOCK_DELETE ||
        event.type === Blockly.Events.BLOCK_CREATE
      ) {
        this.onSequenceChange(trackIndex, this.compileTrack(trackIndex));
      }
    });

    this.workspaces[trackIndex] = ws;
    this.rootBlocks[trackIndex] = rootBlock;
    return ws;
  }

  resizeAll() {
    this.workspaces.forEach((ws) => {
      if (ws) Blockly.svgResize(ws);
    });
  }

  zoomTrack(trackIndex, direction) {
    const ws = this.workspaces[trackIndex];
    if (!ws) return null;

    ws.zoomCenter(direction > 0 ? 1 : -1);
    return this.getZoomState(trackIndex);
  }

  getZoomState(trackIndex) {
    const ws = this.workspaces[trackIndex];
    if (!ws) return null;

    return {
      scale: ws.scale,
      atMin: ws.scale <= MIN_ZOOM_SCALE + 0.001,
      atMax: ws.scale >= MAX_ZOOM_SCALE - 0.001,
    };
  }

  ensureDropIndicators() {
    if (!this.insertMarker || !this.insertMarker.isConnected) {
      this.insertMarker = document.querySelector('.block-insert-marker');
      if (!this.insertMarker) {
        this.insertMarker = document.createElement('div');
        this.insertMarker.className = 'block-insert-marker';
        document.body.appendChild(this.insertMarker);
      }
    }
    if (!this.slotHighlight || !this.slotHighlight.isConnected) {
      this.slotHighlight = document.querySelector('.value-slot-highlight');
      if (!this.slotHighlight) {
        this.slotHighlight = document.createElement('div');
        this.slotHighlight.className = 'value-slot-highlight';
        document.body.appendChild(this.slotHighlight);
      }
    }
  }

  setDropIndicator(target) {
    this.ensureDropIndicators();

    if (target?.kind === 'command') {
      this.insertMarker.style.display = 'block';
      this.insertMarker.style.left = `${target.left}px`;
      this.insertMarker.style.top = `${target.top}px`;
      this.insertMarker.style.width = `${target.width}px`;
      this.slotHighlight.style.display = 'none';
    } else if (target?.kind === 'value') {
      this.slotHighlight.style.display = 'block';
      this.slotHighlight.style.left = `${target.rect.left - 3}px`;
      this.slotHighlight.style.top = `${target.rect.top - 3}px`;
      this.slotHighlight.style.width = `${target.rect.right - target.rect.left + 6}px`;
      this.slotHighlight.style.height = `${target.rect.bottom - target.rect.top + 6}px`;
      this.insertMarker.style.display = 'none';
    } else {
      this.insertMarker.style.display = 'none';
      this.slotHighlight.style.display = 'none';
    }
  }

  clearPendingDrop() {
    this.pendingDropOverToolbox = null;
    this.pendingDropTrackIndex = null;
    this.pendingDropTarget = null;
    this.pendingDropCoords = null;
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
        this.clearPendingDrop();
        this.lastPointer = { x: e.clientX, y: e.clientY };
      },
      true
    );

    window.addEventListener(
      'pointermove',
      (e) => {
        this.lastPointer = { x: e.clientX, y: e.clientY };
        if (this.activeDrag) {
          this.updateDragTargets();
        }
      },
      true
    );

    window.addEventListener(
      'pointerup',
      (e) => {
        this.lastPointer = { x: e.clientX, y: e.clientY };
        if (this.activeDrag && !this.activeDrag.cancelled) {
          const overToolbox = this.isPointInToolbox(e.clientX, e.clientY);
          this.pendingDropOverToolbox = overToolbox;
          this.pendingDropCoords = { x: e.clientX, y: e.clientY };

          if (!overToolbox && this.activeDrag.canTransfer) {
            const targetIdx = this.getTrackIndexAtPoint(
              e.clientX,
              e.clientY,
              this.activeDrag.trackIndex
            );
            this.pendingDropTrackIndex = targetIdx;
            this.pendingDropTarget =
              targetIdx !== -1
                ? this.findDropTarget(targetIdx, this.activeDrag.blockType, e.clientX, e.clientY)
                : null;
          } else {
            this.pendingDropTrackIndex = -1;
            this.pendingDropTarget = null;
          }
        }
      },
      true
    );

    window.addEventListener(
      'pointercancel',
      () => {
        this.clearPendingDrop();
        this.activeDrag = null;
        this.clearDragVisuals();
      },
      true
    );

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.activeDrag) {
        this.activeDrag.cancelled = true;
        this.clearPendingDrop();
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

  getTrackIndexAtPoint(x, y, excludeTrackIndex = -1) {
    for (const panel of document.querySelectorAll('.track-panel')) {
      if (panel.hidden) continue;
      const idx = parseInt(panel.dataset.trackIndex, 10);
      if (idx === excludeTrackIndex || !this.workspaces[idx]) continue;
      const rect = panel.getBoundingClientRect();
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        return idx;
      }
    }
    return -1;
  }

  updateDragTargets() {
    const toolbox = document.getElementById('toolbox-panel');
    const trashZone = document.getElementById('trash-zone');
    const active = Boolean(this.activeDrag && !this.activeDrag.cancelled);
    const { x, y } = this.lastPointer;

    const overToolbox = active && this.isPointInToolbox(x, y);
    toolbox?.classList.toggle('delete-target', overToolbox);
    if (trashZone) {
      trashZone.classList.toggle('active', overToolbox);
      trashZone.textContent = overToolbox
        ? 'Release to delete block(s)'
        : this.defaultTrashText;
    }

    const targetTrackIdx =
      active && !overToolbox && this.activeDrag.canTransfer
        ? this.getTrackIndexAtPoint(x, y, this.activeDrag.trackIndex)
        : -1;

    document.querySelectorAll('.track-panel').forEach((panel) => {
      const idx = parseInt(panel.dataset.trackIndex, 10);
      panel.classList.toggle('drop-target', idx === targetTrackIdx);
    });

    if (targetTrackIdx !== -1) {
      const target = this.findDropTarget(targetTrackIdx, this.activeDrag.blockType, x, y);
      this.setDropIndicator(target);
    } else {
      this.setDropIndicator(null);
    }
  }

  clearDragVisuals() {
    document.querySelectorAll('.track-panel').forEach((panel) => {
      panel.classList.remove('dragging-out', 'dragging-svg-fallback', 'drop-target');
    });
    const toolbox = document.getElementById('toolbox-panel');
    toolbox?.classList.remove('delete-target');

    const trashZone = document.getElementById('trash-zone');
    if (trashZone) {
      trashZone.classList.remove('active');
      trashZone.textContent = this.defaultTrashText;
    }

    this.setDropIndicator(null);
  }

  handleBlockDragEvent(trackIndex, ws, event) {
    const draggedBlockId = event.blockId || event.blocks?.[0]?.id;

    if (event.isStart) {
      this.clearPendingDrop();
      const block = draggedBlockId ? ws.getBlockById(draggedBlockId) : null;
      const canTransfer = Boolean(
        block && !block.isShadow() && block.type !== 'when_run' && block.isDeletable()
      );

      let serializedState = null;
      let draggedIds = null;
      let grabOffset = null;

      if (canTransfer) {
        serializedState = Blockly.serialization.blocks.save(block, {
          addCoordinates: false,
          addInputBlocks: true,
          addNextBlocks: true,
          saveIds: false,
        });
        draggedIds = new Set(block.getDescendants(false).map((b) => b.id));

        const rect = block.getSvgRoot()?.getBoundingClientRect();
        const scale = ws.scale || WORKSPACE_SCALE;
        grabOffset = rect
          ? {
              x: Math.max(8, Math.min(200, (this.lastPointer.x - rect.left) / scale)),
              y: Math.max(8, Math.min(60, (this.lastPointer.y - rect.top) / scale)),
            }
          : { x: 40, y: 18 };
      }

      this.activeDrag = {
        trackIndex,
        ws,
        blockId: draggedBlockId,
        blockType: block?.type || null,
        canTransfer,
        serializedState,
        draggedIds,
        grabOffset,
        cancelled: false,
      };

      const panel = document.querySelector(`.track-panel[data-track-index="${trackIndex}"]`);
      if (panel) {
        panel.classList.add('dragging-out');
        if (block && !block.getSvgRoot()?.closest('.blocklyBlockDragSurface')) {
          panel.classList.add('dragging-svg-fallback');
        }
      }

      this.updateDragTargets();
      return;
    }

    const dragInfo = this.activeDrag;
    const dropCoords = this.pendingDropCoords || this.lastPointer;
    const hadCapturedTrack = this.pendingDropTrackIndex !== null;
    const shouldDelete =
      this.pendingDropOverToolbox ?? this.isPointInToolbox(dropCoords.x, dropCoords.y);
    const targetTrackIndex = hadCapturedTrack
      ? this.pendingDropTrackIndex
      : !shouldDelete
        ? this.getTrackIndexAtPoint(dropCoords.x, dropCoords.y, trackIndex)
        : -1;
    const dropTarget = hadCapturedTrack
      ? this.pendingDropTarget
      : targetTrackIndex !== -1 && dragInfo?.blockType
        ? this.findDropTarget(targetTrackIndex, dragInfo.blockType, dropCoords.x, dropCoords.y)
        : null;

    this.activeDrag = null;
    this.clearPendingDrop();
    this.clearDragVisuals();

    if (!dragInfo || dragInfo.cancelled || dragInfo.trackIndex !== trackIndex) {
      return;
    }

    if (shouldDelete) {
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
      return;
    }

    if (
      dragInfo.canTransfer &&
      targetTrackIndex >= 0 &&
      targetTrackIndex !== trackIndex &&
      this.workspaces[targetTrackIndex]
    ) {
      this.transferBlockToTrack(
        trackIndex,
        targetTrackIndex,
        { ...dragInfo, blockId: dragInfo.blockId || draggedBlockId },
        dropCoords.x,
        dropCoords.y,
        dropTarget
      );
    }
  }

  findDropTarget(trackIndex, blockType, clientX, clientY) {
    const ws = this.workspaces[trackIndex];
    const rootBlock = this.rootBlocks[trackIndex];
    const hostEl = document.getElementById(`workspace-${trackIndex}`);
    if (!ws || !rootBlock || !hostEl) return null;

    const hostRect = hostEl.getBoundingClientRect();
    const outputChecks = VALUE_OUTPUT_CHECKS[blockType];

    // Value / reporter blocks snap directly into compatible (innermost) rounded value slots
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
          const area = (rect.right - rect.left) * (rect.bottom - rect.top);
          const centerDist = Math.hypot(
            clientX - (rect.left + rect.right) / 2,
            clientY - (rect.top + rect.bottom) / 2
          );

          const isBetter =
            !best ||
            dist < best.dist - 0.5 ||
            (Math.abs(dist - best.dist) <= 0.5 && area < best.area - 4) ||
            (Math.abs(dist - best.dist) <= 0.5 &&
              Math.abs(area - best.area) <= 4 &&
              centerDist < best.centerDist);

          if (dist <= maxDist && isBetter) {
            best = { connection: input.connection, rect, dist, area, centerDist };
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

    // Command blocks snap to any seam under when_run, inside forever_loop or repeat_times, or standalone stacks
    const candidates = [];

    for (const block of ws.getAllBlocks(false)) {
      if (block.isShadow() || block.outputConnection) continue;
      const svgRoot = block.getSvgRoot();
      if (!svgRoot) continue;
      const blockRect = svgRoot.getBoundingClientRect();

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

    if (!best && !rootBlock.getNextBlock()) {
      const conn = rootBlock.nextConnection;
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

  insertBlockAtTarget(trackIndex, block, clientX, clientY, dropTarget = null, grabOffset = null) {
    const ws = this.workspaces[trackIndex];
    const hostEl = document.getElementById(`workspace-${trackIndex}`);
    if (!ws || !block) return;

    const hostRect = hostEl?.getBoundingClientRect();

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
      enforcePickRandomConstraints(block);
    } else if (dropTarget?.kind === 'command' && block.previousConnection) {
      const targetConn = dropTarget.connection;
      const tailBlock = getLastBlockInStack(block);

      if (dropTarget.mode === 'after') {
        const existingNext = targetConn.targetBlock();
        if (existingNext) {
          targetConn.disconnect();
        }
        targetConn.connect(block.previousConnection);
        if (existingNext && tailBlock?.nextConnection) {
          tailBlock.nextConnection.connect(existingNext.previousConnection);
        }
      } else if (dropTarget.mode === 'before' && tailBlock?.nextConnection) {
        const parentConn = targetConn.targetConnection;
        if (parentConn) {
          targetConn.disconnect();
          parentConn.connect(block.previousConnection);
        } else {
          const targetBlock = targetConn.getSourceBlock();
          const targetPos = targetBlock.getRelativeToSurfaceXY();
          const headPos = block.getRelativeToSurfaceXY();
          const tailPos = tailBlock.getRelativeToSurfaceXY();
          const tailOffsetY =
            tailBlock.nextConnection.getOffsetInBlock?.()?.y ||
            tailBlock.getHeightWidth?.().height ||
            48;
          const totalStackOffsetY = tailPos.y - headPos.y + tailOffsetY;
          block.moveBy(targetPos.x - headPos.x, targetPos.y - headPos.y - totalStackOffsetY);
        }
        tailBlock.nextConnection.connect(targetConn);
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
      const curPos = block.getRelativeToSurfaceXY();
      const offsetX = grabOffset ? grabOffset.x : Math.min(size.width, 240) / 2;
      const offsetY = grabOffset ? grabOffset.y : Math.min(block.height || size.height, 48) / 2;
      block.moveBy(
        Math.max(8, wsCoords.x - offsetX) - curPos.x,
        Math.max(8, wsCoords.y - offsetY) - curPos.y
      );
    } else {
      const curPos = block.getRelativeToSurfaceXY();
      block.moveBy(24 - curPos.x, 180 - curPos.y);
    }
  }

  addBlockFromToolbox(trackIndex, blockType, clientX, clientY, dropTarget = null, options = {}) {
    const ws = this.workspaces[trackIndex];
    const rootBlock = this.rootBlocks[trackIndex];
    if (!ws || !rootBlock) return;

    Blockly.Events.setGroup(true);
    try {
      const block = createBlockWithShadows(ws, blockType, options);
      this.insertBlockAtTarget(trackIndex, block, clientX, clientY, dropTarget);
    } finally {
      Blockly.Events.setGroup(false);
    }

    this.onSequenceChange(trackIndex, this.compileTrack(trackIndex));
  }

  transferBlockToTrack(srcTrackIndex, targetTrackIndex, dragInfo, clientX, clientY, dropTarget) {
    const srcWs = this.workspaces[srcTrackIndex];
    const targetWs = this.workspaces[targetTrackIndex];
    if (!srcWs || !targetWs) return false;

    const sourceBlock = dragInfo.blockId ? srcWs.getBlockById(dragInfo.blockId) : null;
    if (
      !sourceBlock ||
      sourceBlock.isShadow() ||
      sourceBlock.type === 'when_run' ||
      !sourceBlock.isDeletable() ||
      (typeof sourceBlock.isDeadOrDying === 'function' && sourceBlock.isDeadOrDying())
    ) {
      return false;
    }

    const state =
      dragInfo.serializedState ||
      Blockly.serialization.blocks.save(sourceBlock, {
        addCoordinates: false,
        addInputBlocks: true,
        addNextBlocks: true,
        saveIds: false,
      });
    if (!state) return false;

    // Append and snap in the target workspace before removing from the source workspace
    let inserted = null;
    Blockly.Events.setGroup(true);
    try {
      inserted = Blockly.serialization.blocks.append(state, targetWs);
      if (inserted) {
        this.insertBlockAtTarget(
          targetTrackIndex,
          inserted,
          clientX,
          clientY,
          dropTarget,
          dragInfo.grabOffset
        );
        normalizeWorkspaceShadows(targetWs);
        enforcePickRandomConstraints(inserted);
        inserted.render();
      }
    } finally {
      Blockly.Events.setGroup(false);
    }

    if (!inserted) return false;

    // Remove only the dragged sequence from the source track, healing if endDrag re-spliced it
    Blockly.Events.setGroup(true);
    try {
      let tail = sourceBlock;
      let trailingBlock = null;
      while (tail?.getNextBlock?.()) {
        const next = tail.getNextBlock();
        if (dragInfo.draggedIds && !dragInfo.draggedIds.has(next.id)) {
          trailingBlock = next;
          tail.nextConnection?.disconnect();
          break;
        }
        tail = next;
      }

      const prevConn = sourceBlock.previousConnection?.targetConnection || null;
      if (prevConn) {
        prevConn.disconnect();
      }
      if (
        prevConn &&
        trailingBlock?.previousConnection &&
        !trailingBlock.previousConnection.isConnected()
      ) {
        prevConn.connect(trailingBlock.previousConnection);
      }

      sourceBlock.dispose(false);
    } finally {
      Blockly.Events.setGroup(false);
    }

    if (Blockly.common?.setMainWorkspace) {
      Blockly.common.setMainWorkspace(targetWs);
    }
    if (Blockly.common?.setSelected) {
      Blockly.common.setSelected(inserted);
    } else {
      inserted.select?.();
    }

    this.onSequenceChange(srcTrackIndex, this.compileTrack(srcTrackIndex));
    this.onSequenceChange(targetTrackIndex, this.compileTrack(targetTrackIndex));
    return true;
  }

  serializeWorkspaces() {
    return this.workspaces.map((ws) =>
      ws ? Blockly.serialization.workspaces.save(ws) : null
    );
  }

  loadWorkspaces(serializedList = []) {
    for (let i = 0; i < this.workspaces.length; i++) {
      const ws = this.workspaces[i];
      if (!ws) continue;

      const state = serializedList[i];
      Blockly.Events.disable();
      try {
        for (const topBlock of [...ws.getTopBlocks(false)]) {
          topBlock.setDeletable(true);
          topBlock.dispose(false);
        }
        ws.clear();

        if (state && typeof state === 'object') {
          Blockly.serialization.workspaces.load(state, ws);
        }

        const roots = ws.getBlocksByType('when_run', false);
        let rootBlock = roots.find((b) => b.getNextBlock()) || roots[0];
        if (!rootBlock) {
          rootBlock = ws.newBlock('when_run');
          if (ws.rendered) {
            rootBlock.initSvg();
            rootBlock.render();
          }
          rootBlock.moveBy(16, 16);
        }
        rootBlock.setDeletable(false);
        rootBlock.setMovable(false);
        this.rootBlocks[i] = rootBlock;

        // 1. Restore missing shadow blocks & shadow states across all blocks (including nested ones)
        normalizeWorkspaceShadows(ws);

        // 2. Deeply re-apply pick_random mode constraints across all blocks in the workspace
        enforceAllPickRandomConstraints(ws);

        // 3. Force a bottom-up SVG init & full Zelos re-render so C-loops and pill slots size properly
        rerenderWorkspaceBlocks(ws);
      } finally {
        Blockly.Events.enable();
      }

      Blockly.svgResize(ws);
      this.onSequenceChange(i, this.compileTrack(i));
    }
  }

  compileTrack(trackIndex, runtimeVars = null) {
    const rootBlock = this.rootBlocks[trackIndex];
    const firstBlock = rootBlock?.getNextBlock();
    const vars = runtimeVars instanceof Map ? runtimeVars : new Map();

    const measureRange = (startBlock, rangeVars) => {
      let min = 0;
      let max = 0;
      let hasRandom = false;
      let enteredForever = false;
      let block = startBlock;

      while (block) {
        if (block.type === 'var_set') {
          const name = block.getFieldValue('VAR');
          const r = evaluateRangeValue(block.getInputTargetBlock('VALUE'), rangeVars, 'number');
          rangeVars.set(name, r);
          if (r.isRandom) hasRandom = true;
        } else if (block.type === 'var_change') {
          const name = block.getFieldValue('VAR');
          const cur = rangeVars.get(name) || { kind: 'number', min: 0, max: 0, isRandom: false };
          const d = evaluateRangeValue(block.getInputTargetBlock('DELTA'), rangeVars, 'number');
          if (cur.kind === 'number' && d.kind === 'number') {
            rangeVars.set(name, {
              kind: 'number',
              min: Number((cur.min + d.min).toFixed(4)),
              max: Number((cur.max + d.max).toFixed(4)),
              isRandom: cur.isRandom || d.isRandom,
            });
          } else {
            rangeVars.set(name, { kind: 'note', min: 0, max: 0, isRandom: cur.isRandom || d.isRandom });
          }
          if (d.isRandom) hasRandom = true;
        } else if (block.type === 'forever_loop') {
          const innerVars = new Map(rangeVars);
          const inner = measureRange(block.getInputTargetBlock('DO'), innerVars);
          min += inner.min;
          max += inner.max;
          if (inner.hasRandom) hasRandom = true;
          enteredForever = true;
          break;
        } else if (block.type === 'repeat_times') {
          const rep = evaluateRangeValue(block.getInputTargetBlock('TIMES'), rangeVars, 'repeat');
          const repMin = rep.kind === 'number' ? Math.min(MAX_REPEAT, snapRepeatValue(rep.min, 1)) : 1;
          const repMax = rep.kind === 'number' ? Math.min(MAX_REPEAT, snapRepeatValue(rep.max, 1)) : 1;
          const innerVars = new Map(rangeVars);
          const inner = measureRange(block.getInputTargetBlock('DO'), innerVars);
          if (inner.enteredForever) {
            min += inner.min;
            max += inner.max;
            if (inner.hasRandom) hasRandom = true;
            enteredForever = true;
            break;
          }
          min += inner.min * repMin;
          max += inner.max * repMax;
          if (rep.isRandom || repMin !== repMax || inner.hasRandom) hasRandom = true;
        } else if (block.type === 'hold_note' || block.type === 'hold_rest') {
          const b = evaluateRangeValue(block.getInputTargetBlock('BEATS'), rangeVars, 'beat');
          const bMin = b.kind === 'number' ? snapBeatValue(b.min, 1) : 1;
          const bMax = b.kind === 'number' ? snapBeatValue(b.max, 1) : 1;
          min += bMin;
          max += bMax;
          if (b.isRandom || bMin !== bMax) hasRandom = true;
        } else if (block.type === 'hold_chord') {
          const b = evaluateRangeValue(block.getInputTargetBlock('BEATS'), rangeVars, 'beat');
          const bMin = b.kind === 'number' ? snapBeatValue(b.min, 4) : 4;
          const bMax = b.kind === 'number' ? snapBeatValue(b.max, 4) : 4;
          min += bMin;
          max += bMax;
          if (b.isRandom || bMin !== bMax) hasRandom = true;
        }
        block = block.getNextBlock();
      }

      return {
        min: Number(min.toFixed(2)),
        max: Number(max.toFixed(2)),
        hasRandom,
        enteredForever,
      };
    };

    const compileFromBlock = (startBlock, initialDynamics = 0.75, defaultForeverId = null) => {
      const ctx = {
        events: [],
        currentBeat: 0,
        dynamics: initialDynamics,
        foreverBlockId: null,
      };

      const walkChain = (chainStart) => {
        let block = chainStart;
        while (block && ctx.events.length < MAX_EVENTS && !ctx.foreverBlockId) {
          if (block.type === 'var_set') {
            const name = block.getFieldValue('VAR');
            const val = evaluateValue(block.getInputTargetBlock('VALUE'), vars, 'number');
            vars.set(name, val ?? 0);
          } else if (block.type === 'var_change') {
            const name = block.getFieldValue('VAR');
            const current = vars.has(name) ? vars.get(name) : 0;
            const delta = evaluateValue(block.getInputTargetBlock('DELTA'), vars, 'number');
            vars.set(name, applyMusicOperator('+', current, delta ?? 0));
          } else if (block.type === 'forever_loop') {
            const inner = block.getInputTargetBlock('DO');
            if (inner) {
              walkChain(inner);
            }
            if (!ctx.foreverBlockId) {
              ctx.foreverBlockId = block.id;
            }
            break;
          } else if (block.type === 'repeat_times') {
            const rep = readRepeatInput(block, vars);
            const inner = block.getInputTargetBlock('DO');
            for (let r = 0; r < rep && ctx.events.length < MAX_EVENTS && !ctx.foreverBlockId; r++) {
              walkChain(inner);
            }
          } else if (block.type === 'set_dynamics') {
            ctx.dynamics = parseFloat(block.getFieldValue('DYNAMICS') || '0.75');
          } else if (block.type === 'hold_note') {
            const beats = readBeatInput(block, vars, 1);
            const note = readNoteInput(block, 'PITCH', vars);
            ctx.events.push({
              blockId: block.id,
              type: 'hold_note',
              pitch: note.pitch,
              durationBeats: beats,
              startBeat: ctx.currentBeat,
              velocity: ctx.dynamics,
            });
            ctx.currentBeat += beats;
          } else if (block.type === 'hold_chord') {
            const beats = readBeatInput(block, vars, 4);
            const note = readNoteInput(block, 'ROOT', vars);
            const quality = block.getFieldValue('QUALITY') || 'major';
            ctx.events.push({
              blockId: block.id,
              type: 'hold_chord',
              root: note.pitch,
              quality,
              notes: expandChord(note.pitch, quality),
              durationBeats: beats,
              startBeat: ctx.currentBeat,
              velocity: ctx.dynamics,
            });
            ctx.currentBeat += beats;
          } else if (block.type === 'hold_rest') {
            const beats = readBeatInput(block, vars, 1);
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

      walkChain(startBlock);

      const nextForeverId = ctx.foreverBlockId || defaultForeverId;
      const endDynamics = ctx.dynamics;

      return {
        events: ctx.events,
        totalBeats: Number(ctx.currentBeat.toFixed(2)),
        hasForeverLoop: Boolean(nextForeverId),
        compileNextLoop: nextForeverId
          ? () => {
              const liveWs = this.workspaces[trackIndex];
              const loopBlock = liveWs?.getBlockById(nextForeverId);
              if (
                !loopBlock ||
                loopBlock.isDeadOrDying?.() ||
                loopBlock.getRootBlock?.() !== this.rootBlocks[trackIndex]
              ) {
                return null;
              }
              const innerStart = loopBlock.getInputTargetBlock('DO');
              if (!innerStart) return null;
              return compileFromBlock(innerStart, endDynamics, loopBlock.id);
            }
          : null,
      };
    };

    const previewVars = new Map(vars);
    const range = measureRange(firstBlock, previewVars);
    const initial = compileFromBlock(firstBlock, 0.75, null);

    return {
      events: initial.events,
      totalBeats: initial.totalBeats,
      minBeats: range.min,
      maxBeats: range.max,
      hasRandomDuration: range.hasRandom,
      hasForeverLoop: initial.hasForeverLoop,
      compileNextLoop: initial.compileNextLoop,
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
