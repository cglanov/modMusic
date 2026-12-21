import {
  CHORD_QUALITIES,
  DYNAMICS_OPTIONS,
  RANDOM_NOTE_DEFAULTS,
  snapBeatValue,
  snapRepeatValue,
} from '../config/musicConstants.js';
import { FieldPiano } from './fieldPiano.js';

const PLUS_ICON =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">' +
      '<circle cx="10" cy="10" r="9" fill="rgba(255,255,255,0.25)" stroke="#ffffff" stroke-width="1.5"/>' +
      '<path d="M10 5.5v9M5.5 10h9" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>' +
      '</svg>'
  );

const MINUS_ICON =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">' +
      '<circle cx="10" cy="10" r="9" fill="rgba(255,255,255,0.18)" stroke="#ffffff" stroke-width="1.5"/>' +
      '<path d="M5.5 10h9" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>' +
      '</svg>'
  );

function getPickRandomMode(block) {
  const targetConn = block?.outputConnection?.targetConnection;
  if (!targetConn) return 'beat';
  const parentBlock = targetConn.getSourceBlock();
  const parentInput = parentBlock?.inputList?.find((inp) => inp.connection === targetConn);
  if (parentBlock?.type === 'repeat_times' && parentInput?.name === 'TIMES') {
    return 'repeat';
  }
  return 'beat';
}

function makeBeatValidator() {
  return (newValue) => {
    if (newValue === null || newValue === undefined || newValue === '') return null;
    const num = Number(newValue);
    if (!Number.isFinite(num)) return null;
    return snapBeatValue(num);
  };
}

function makeRepeatValidator() {
  return (newValue) => {
    if (newValue === null || newValue === undefined || newValue === '') return null;
    const num = Number(newValue);
    if (!Number.isFinite(num)) return null;
    return snapRepeatValue(num);
  };
}

function makePickRandomValidator(block) {
  return (newValue) => {
    if (newValue === null || newValue === undefined || newValue === '') return null;
    const num = Number(newValue);
    if (!Number.isFinite(num)) return null;
    return getPickRandomMode(block) === 'repeat' ? snapRepeatValue(num) : snapBeatValue(num);
  };
}

function attachShadow(ws, parentBlock, inputName, shadowType, fieldName, value) {
  const input = parentBlock.getInput(inputName);
  if (!input?.connection) return;

  const shadow = ws.newBlock(shadowType);
  shadow.setShadow(true);
  shadow.setFieldValue(value, fieldName);
  shadow.initSvg();
  shadow.render();
  input.connection.connect(shadow.outputConnection);
  input.connection.setShadowState({
    type: shadowType,
    fields: { [fieldName]: value },
  });
}

export function createBlockWithShadows(workspace, blockType) {
  const block = workspace.newBlock(blockType);
  block.initSvg();

  if (blockType === 'hold_note') {
    attachShadow(workspace, block, 'PITCH', 'note_input', 'PITCH', 'C4');
    attachShadow(workspace, block, 'BEATS', 'beat_input', 'NUM', 1);
  } else if (blockType === 'hold_chord') {
    attachShadow(workspace, block, 'ROOT', 'note_input', 'PITCH', 'C4');
    block.setFieldValue('major', 'QUALITY');
    attachShadow(workspace, block, 'BEATS', 'beat_input', 'NUM', 4);
  } else if (blockType === 'hold_rest') {
    attachShadow(workspace, block, 'BEATS', 'beat_input', 'NUM', 1);
  } else if (blockType === 'repeat_times') {
    attachShadow(workspace, block, 'TIMES', 'repeat_input', 'NUM', 2);
  } else if (blockType === 'set_dynamics') {
    block.setFieldValue('0.75', 'DYNAMICS');
  }

  block.render();
  return block;
}

export function registerMusicBlocks(onPreviewNote) {
  // Shadow / Pill Helper Blocks
  Blockly.Blocks['note_input'] = {
    init() {
      this.appendDummyInput().appendField(new FieldPiano('C4', onPreviewNote), 'PITCH');
      this.setOutput(true, 'Note');
      this.setColour(245);
    },
  };

  Blockly.Blocks['beat_input'] = {
    init() {
      this.appendDummyInput().appendField(
        new Blockly.FieldNumber(1, 0.25, 64, 0, makeBeatValidator()),
        'NUM'
      );
      this.setOutput(true, ['Beat', 'Number']);
      this.setColour(245);
    },
  };

  Blockly.Blocks['repeat_input'] = {
    init() {
      this.appendDummyInput().appendField(
        new Blockly.FieldNumber(2, 1, 64, 1, makeRepeatValidator()),
        'NUM'
      );
      this.setOutput(true, ['Repeat', 'Number']);
      this.setColour(35);
    },
  };

  // Main Blocks
  Blockly.Blocks['forever_loop'] = {
    init() {
      this.appendDummyInput().appendField('forever');
      this.appendStatementInput('DO').setCheck(null);
      this.setColour(210);
      this.setDeletable(false);
      this.setMovable(false);
      this.setTooltip('Repeats all blocks inside continuously.');
    },
  };

  Blockly.Blocks['hold_note'] = {
    init() {
      this.appendValueInput('PITCH').setCheck('Note').appendField('Hold note');
      this.appendValueInput('BEATS').setCheck(['Beat', 'Number']).appendField('for');
      this.appendDummyInput().appendField('beats');
      this.setInputsInline(true);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(245);
      this.setTooltip('Hold a note for a number of beats (snaps to .0, .25, or .5).');
    },
  };

  Blockly.Blocks['hold_chord'] = {
    init() {
      this.appendValueInput('ROOT').setCheck('Note').appendField('Hold chord');
      this.appendDummyInput().appendField(new Blockly.FieldDropdown(CHORD_QUALITIES), 'QUALITY');
      this.appendValueInput('BEATS').setCheck(['Beat', 'Number']).appendField('for');
      this.appendDummyInput().appendField('beats');
      this.setInputsInline(true);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(265);
      this.setTooltip(
        'Hold a chord with the selected quality for a number of beats (snaps to .0, .25, or .5).'
      );
    },
  };

  Blockly.Blocks['hold_rest'] = {
    init() {
      this.appendValueInput('BEATS').setCheck(['Beat', 'Number']).appendField('Hold rest for');
      this.appendDummyInput().appendField('beats');
      this.setInputsInline(true);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(170);
      this.setTooltip('Stay silent for a number of beats (snaps to .0, .25, or .5).');
    },
  };

  Blockly.Blocks['repeat_times'] = {
    init() {
      this.appendValueInput('TIMES').setCheck(['Repeat', 'Number']).appendField('repeat');
      this.appendDummyInput().appendField('times');
      this.appendStatementInput('DO').setCheck(null);
      this.setInputsInline(true);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(35);
      this.setTooltip('Repeat the enclosed blocks a whole number of times (> 0).');
    },
  };

  Blockly.Blocks['set_dynamics'] = {
    init() {
      this.appendDummyInput()
        .appendField('set dynamics to')
        .appendField(new Blockly.FieldDropdown(DYNAMICS_OPTIONS), 'DYNAMICS');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(330);
      this.setTooltip('Change the loudness for all following notes and chords.');
    },
  };

  // Random Reporter Blocks
  Blockly.Blocks['pick_random'] = {
    init() {
      const validator = makePickRandomValidator(this);
      this.appendDummyInput()
        .appendField('pick random')
        .appendField(new Blockly.FieldNumber(1, 0.25, 64, 0, validator), 'MIN')
        .appendField('to')
        .appendField(new Blockly.FieldNumber(4, 0.25, 64, 0, validator), 'MAX');
      this.setInputsInline(true);
      this.setOutput(true, ['Beat', 'Repeat', 'Number']);
      this.setColour(120);
      this.setTooltip('Pick a random number of beats (.0, .25, or .5) or whole repeats (> 0).');
    },

    onchange(event) {
      if (
        !this.workspace ||
        this.isInFlyout ||
        this.workspace.options.readOnly ||
        this.isDeadOrDying()
      ) {
        return;
      }
      if (!event || event.isUiEvent) return;
      if (
        event.type === Blockly.Events.BLOCK_MOVE ||
        event.type === Blockly.Events.BLOCK_CREATE ||
        event.type === Blockly.Events.BLOCK_CHANGE
      ) {
        this.enforceModeConstraints_();
      }
    },

    enforceModeConstraints_() {
      const mode = getPickRandomMode(this);
      const minLimit = mode === 'repeat' ? 1 : 0.25;
      const precision = mode === 'repeat' ? 1 : 0;
      const snapFn = mode === 'repeat' ? snapRepeatValue : snapBeatValue;

      const minField = this.getField('MIN');
      const maxField = this.getField('MAX');
      if (!minField || !maxField) return;

      minField.setConstraints(minLimit, 64, precision);
      maxField.setConstraints(minLimit, 64, precision);

      const curMin = Number(minField.getValue());
      const curMax = Number(maxField.getValue());
      const nextMin = snapFn(curMin, 1);
      const nextMax = snapFn(curMax, 4);

      if (curMin !== nextMin) minField.setValue(nextMin);
      if (curMax !== nextMax) maxField.setValue(nextMax);

      this.setTooltip(
        mode === 'repeat'
          ? 'Pick a random whole number of repeats (> 0).'
          : 'Pick a random number of beats (.0, .25, or .5).'
      );
    },
  };

  Blockly.Blocks['choose_random_note'] = {
    init() {
      this.itemCount_ = 0;
      this.onPreviewNote_ = onPreviewNote;
      this.appendDummyInput('MAIN').appendField('choose random');
      this.setInputsInline(true);
      this.setOutput(true, 'Note');
      this.setColour(295);
      this.setTooltip('Chooses one note at random on each iteration. Click + to add options.');
      this.setItemCount_(2);
    },

    refreshControls_() {
      const input = this.getInput('MAIN');
      if (!input) return;

      input.removeField('MINUS', true);
      input.removeField('PLUS', true);

      if (this.itemCount_ > 1) {
        input.appendField(
          new Blockly.FieldImage(MINUS_ICON, 20, 20, '−', () => this.onMinusClick_()),
          'MINUS'
        );
      }

      input.appendField(
        new Blockly.FieldImage(PLUS_ICON, 20, 20, '+', () => this.onPlusClick_()),
        'PLUS'
      );
    },

    setItemCount_(targetCount) {
      const input = this.getInput('MAIN');
      if (!input) return;

      const clamped = Math.max(1, targetCount);
      input.removeField('MINUS', true);
      input.removeField('PLUS', true);

      while (this.itemCount_ < clamped) {
        const defaultPitch = RANDOM_NOTE_DEFAULTS[this.itemCount_ % RANDOM_NOTE_DEFAULTS.length];
        input.appendField(
          new FieldPiano(defaultPitch, this.onPreviewNote_),
          `NOTE_${this.itemCount_}`
        );
        this.itemCount_++;
      }

      while (this.itemCount_ > clamped) {
        this.itemCount_--;
        input.removeField(`NOTE_${this.itemCount_}`, true);
      }

      this.refreshControls_();
      if (this.rendered) this.render();
    },

    onPlusClick_() {
      if (!this.workspace || this.workspace.options.readOnly || this.isInFlyout) return;
      const oldState = this.saveExtraState();
      this.setItemCount_(this.itemCount_ + 1);
      const newState = this.saveExtraState();
      this.emitMutationChange_(oldState, newState);
    },

    onMinusClick_() {
      if (
        !this.workspace ||
        this.workspace.options.readOnly ||
        this.isInFlyout ||
        this.itemCount_ <= 1
      ) {
        return;
      }
      const oldState = this.saveExtraState();
      this.setItemCount_(this.itemCount_ - 1);
      const newState = this.saveExtraState();
      this.emitMutationChange_(oldState, newState);
    },

    emitMutationChange_(oldState, newState) {
      if (!Blockly.Events.isEnabled()) return;
      Blockly.Events.fire(
        new Blockly.Events.BlockChange(
          this,
          'mutation',
          null,
          JSON.stringify(oldState),
          JSON.stringify(newState)
        )
      );
    },

    saveExtraState() {
      const notes = [];
      for (let i = 0; i < this.itemCount_; i++) {
        notes.push(this.getFieldValue(`NOTE_${i}`) || 'C4');
      }
      return { itemCount: this.itemCount_, notes };
    },

    loadExtraState(state) {
      const parsed = typeof state === 'string' ? JSON.parse(state) : state;
      const targetCount = Math.max(1, parseInt(parsed?.itemCount ?? 2, 10) || 2);
      this.setItemCount_(targetCount);
      if (Array.isArray(parsed?.notes)) {
        parsed.notes.forEach((pitch, i) => {
          if (i < this.itemCount_ && pitch) {
            this.setFieldValue(pitch, `NOTE_${i}`);
          }
        });
      }
    },
  };
}