import {
  CHORD_QUALITIES,
  DYNAMICS_OPTIONS,
  RANDOM_NOTE_DEFAULTS,
  midiToNote,
  noteToMidi,
  snapBeatValue,
  snapRepeatValue,
} from '../config/musicConstants.js';
import {
  getVariableDropdownOptions,
  getVariableNames,
} from '../state/projectState.js';
import { FieldPiano, renderPianoPopover } from './fieldPiano.js';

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

/**
 * Editable pill field accepting either a musical note (e.g. C4, C#4, Db4) or a number.
 * Opens both inline text entry and a clickable piano popup below the field.
 */
class FieldNoteOrNumber extends Blockly.FieldTextInput {
  constructor(value = 'C4', onPreview = null, normalizeNumber = null) {
    super(String(value));
    this.onPreview = onPreview;
    this.normalizeNumber = normalizeNumber;
    this.spellcheck_ = false;
  }

  doClassValidation_(newValue) {
    if (newValue === null || newValue === undefined) return null;
    const trimmed = String(newValue).trim();
    if (!trimmed) return null;

    if (/^-?(\d+(\.\d+)?|\.\d+)$/.test(trimmed)) {
      const num = Number(trimmed);
      if (!Number.isFinite(num)) return null;
      if (this.normalizeNumber) {
        const normalized = this.normalizeNumber(num);
        return normalized === null ? null : String(normalized);
      }
      return String(num);
    }

    const midi = noteToMidi(trimmed);
    if (midi !== null) {
      return midiToNote(midi);
    }

    return null;
  }

  showEditor_(e) {
    if (!this.sourceBlock_ || this.sourceBlock_.isInFlyout) return;
    super.showEditor_(e);

    const contentDiv = Blockly.DropDownDiv.getContentDiv();
    contentDiv.innerHTML = '';

    const container = document.createElement('div');
    renderPianoPopover(
      container,
      this.getValue() || 'C4',
      (pitch) => {
        if (this.htmlInput_) {
          this.htmlInput_.value = pitch;
        }
        this.setValue(pitch);
        if (this.onPreview) {
          this.onPreview(pitch, this.getSourceBlock()?.workspace);
        }
        Blockly.DropDownDiv.hideIfOwner(this);
        Blockly.WidgetDiv.hideIfOwner(this);
      },
      { preventFocusLoss: true }
    );

    contentDiv.appendChild(container);
    Blockly.DropDownDiv.setColour('#1e293b', '#334155');
    Blockly.DropDownDiv.showPositionedByField(this, () => {});
  }

  widgetDispose_() {
    super.widgetDispose_();
    Blockly.DropDownDiv.hideIfOwner(this);
  }
}

export function getPickRandomMode(block) {
  const targetConn = block?.outputConnection?.targetConnection;
  if (!targetConn) return 'number';
  const parentBlock = targetConn.getSourceBlock();
  const parentInput = parentBlock?.inputList?.find((inp) => inp.connection === targetConn);
  if (parentBlock?.type === 'repeat_times' && parentInput?.name === 'TIMES') {
    return 'repeat';
  }
  if (
    (parentBlock?.type === 'hold_note' ||
      parentBlock?.type === 'hold_chord' ||
      parentBlock?.type === 'hold_rest') &&
    parentInput?.name === 'BEATS'
  ) {
    return 'beat';
  }
  return 'number';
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

function normalizeBeatChoice(num) {
  return Math.min(64, snapBeatValue(num));
}

function attachShadow(ws, parentBlock, inputName, shadowType, fieldName, value) {
  const input = parentBlock.getInput(inputName);
  if (!input?.connection) return;

  const formattedValue = shadowType === 'flex_value_input' ? String(value) : value;

  const shadow = ws.newBlock(shadowType);
  shadow.setShadow(true);
  shadow.setFieldValue(formattedValue, fieldName);
  shadow.initSvg();
  shadow.render();

  input.connection.setShadowState({
    type: shadowType,
    fields: { [fieldName]: shadow.getFieldValue(fieldName) },
  });

  const existingTarget = input.connection.targetBlock();
  if (existingTarget && existingTarget.isShadow() && existingTarget !== shadow) {
    existingTarget.dispose(false);
  }

  input.connection.connect(shadow.outputConnection);
}

export function createBlockWithShadows(workspace, blockType, options = {}) {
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
  } else if (blockType === 'pick_random') {
    attachShadow(workspace, block, 'MIN', 'random_bound_input', 'NUM', 1);
    attachShadow(workspace, block, 'MAX', 'random_bound_input', 'NUM', 4);
    block.enforceModeConstraints_?.();
  } else if (blockType === 'operator_add' || blockType === 'operator_subtract') {
    attachShadow(workspace, block, 'A', 'flex_value_input', 'VAL', 'C4');
    attachShadow(workspace, block, 'B', 'flex_value_input', 'VAL', '1');
  } else if (blockType === 'var_set') {
    const varName = options.varName || getVariableNames()[0] || 'my variable';
    block.setFieldValue(varName, 'VAR');
    attachShadow(workspace, block, 'VALUE', 'flex_value_input', 'VAL', 'C4');
  } else if (blockType === 'var_change') {
    const varName = options.varName || getVariableNames()[0] || 'my variable';
    block.setFieldValue(varName, 'VAR');
    attachShadow(workspace, block, 'DELTA', 'flex_value_input', 'VAL', '1');
  } else if (blockType === 'var_get') {
    const varName = options.varName || getVariableNames()[0] || 'my variable';
    block.setFieldValue(varName, 'VAR');
  }

  block.render();
  return block;
}

export function registerMusicBlocks(onPreviewNote) {
  // Rounded Shadow / Pill Helper Blocks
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

  Blockly.Blocks['random_bound_input'] = {
    init() {
      this.appendDummyInput().appendField(
        new Blockly.FieldNumber(1, -64, 64, 0),
        'NUM'
      );
      this.setOutput(true, ['Number', 'Beat', 'Repeat']);
      this.setColour(120);
    },
  };

  Blockly.Blocks['flex_value_input'] = {
    init() {
      this.appendDummyInput().appendField(
        new FieldNoteOrNumber('C4', onPreviewNote),
        'VAL'
      );
      this.setOutput(true, ['Number', 'Note', 'Beat', 'Repeat']);
      this.setColour(15);
    },
  };

  // Event / Hat Block
  Blockly.Blocks['when_run'] = {
    init() {
      this.appendDummyInput().appendField('when run');
      this.setNextStatement(true, null);
      this.setColour(65);
      this.setDeletable(false);
      this.setMovable(false);
      this.setTooltip('Starts running the attached blocks when you press Run.');
    },
  };

  // Main Command Blocks
  Blockly.Blocks['forever_loop'] = {
    init() {
      this.appendDummyInput().appendField('forever');
      this.appendStatementInput('DO').setCheck(null);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(210);
      this.setTooltip('Repeats all blocks inside continuously.');
    },
  };

  Blockly.Blocks['hold_note'] = {
    init() {
      this.appendValueInput('PITCH')
        .setCheck('Note')
        .appendField('Hold note')
        .connection.setShadowState({
          type: 'note_input',
          fields: { PITCH: 'C4' },
        });
      this.appendValueInput('BEATS')
        .setCheck(['Beat', 'Number'])
        .appendField('for')
        .connection.setShadowState({
          type: 'beat_input',
          fields: { NUM: 1 },
        });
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
      this.appendValueInput('ROOT')
        .setCheck('Note')
        .appendField('Hold chord')
        .connection.setShadowState({
          type: 'note_input',
          fields: { PITCH: 'C4' },
        });
      this.appendDummyInput().appendField(new Blockly.FieldDropdown(CHORD_QUALITIES), 'QUALITY');
      this.appendValueInput('BEATS')
        .setCheck(['Beat', 'Number'])
        .appendField('for')
        .connection.setShadowState({
          type: 'beat_input',
          fields: { NUM: 4 },
        });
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
      this.appendValueInput('BEATS')
        .setCheck(['Beat', 'Number'])
        .appendField('Hold rest for')
        .connection.setShadowState({
          type: 'beat_input',
          fields: { NUM: 1 },
        });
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
      this.appendValueInput('TIMES')
        .setCheck(['Repeat', 'Number'])
        .appendField('repeat')
        .connection.setShadowState({
          type: 'repeat_input',
          fields: { NUM: 2 },
        });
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

  // Operators & Random Reporter Blocks
  Blockly.Blocks['operator_add'] = {
    init() {
      this.appendValueInput('A')
        .setCheck(['Number', 'Note', 'Beat', 'Repeat'])
        .connection.setShadowState({
          type: 'flex_value_input',
          fields: { VAL: 'C4' },
        });
      this.appendValueInput('B')
        .setCheck(['Number', 'Note', 'Beat', 'Repeat'])
        .appendField('+')
        .connection.setShadowState({
          type: 'flex_value_input',
          fields: { VAL: '1' },
        });
      this.setInputsInline(true);
      this.setOutput(true, ['Number', 'Note', 'Beat', 'Repeat']);
      this.setColour(120);
      this.setTooltip('Add numbers, or shift a note up by semitones (e.g. C4 + 1 = C#4).');
    },
  };

  Blockly.Blocks['operator_subtract'] = {
    init() {
      this.appendValueInput('A')
        .setCheck(['Number', 'Note', 'Beat', 'Repeat'])
        .connection.setShadowState({
          type: 'flex_value_input',
          fields: { VAL: 'C4' },
        });
      this.appendValueInput('B')
        .setCheck(['Number', 'Note', 'Beat', 'Repeat'])
        .appendField('−')
        .connection.setShadowState({
          type: 'flex_value_input',
          fields: { VAL: '1' },
        });
      this.setInputsInline(true);
      this.setOutput(true, ['Number', 'Note', 'Beat', 'Repeat']);
      this.setColour(120);
      this.setTooltip('Subtract numbers, or shift a note down by semitones (e.g. C4 − 1 = B3).');
    },
  };

  Blockly.Blocks['pick_random'] = {
    init() {
      this.lastMode_ = null;
      this.lastMinShadowId_ = null;
      this.lastMaxShadowId_ = null;
      this.appendValueInput('MIN')
        .setCheck(['Number', 'Beat', 'Repeat'])
        .appendField('pick random')
        .connection.setShadowState({
          type: 'random_bound_input',
          fields: { NUM: 1 },
        });
      this.appendValueInput('MAX')
        .setCheck(['Number', 'Beat', 'Repeat'])
        .appendField('to')
        .connection.setShadowState({
          type: 'random_bound_input',
          fields: { NUM: 4 },
        });
      this.setInputsInline(true);
      this.setOutput(true, ['Number', 'Beat', 'Repeat']);
      this.setColour(120);
      this.setTooltip('Pick a random value between two numbers or rounded blocks.');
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
      const minBlock = this.getInputTargetBlock('MIN');
      const maxBlock = this.getInputTargetBlock('MAX');

      const minShadowId =
        minBlock?.isShadow() && minBlock.type === 'random_bound_input' ? minBlock.id : null;
      const maxShadowId =
        maxBlock?.isShadow() && maxBlock.type === 'random_bound_input' ? maxBlock.id : null;

      if (
        this.lastMode_ === mode &&
        this.lastMinShadowId_ === minShadowId &&
        this.lastMaxShadowId_ === maxShadowId
      ) {
        return;
      }

      this.lastMode_ = mode;
      this.lastMinShadowId_ = minShadowId;
      this.lastMaxShadowId_ = maxShadowId;

      const applyShadowConstraint = (shadowBlock, fallback) => {
        if (!shadowBlock || !shadowBlock.isShadow() || shadowBlock.type !== 'random_bound_input') {
          return;
        }
        const field = shadowBlock.getField('NUM');
        if (!field) return;

        if (mode === 'repeat') {
          field.setConstraints(1, 64, 1);
          field.setValidator(makeRepeatValidator());
          const cur = Number(field.getValue());
          const next = snapRepeatValue(cur, fallback);
          if (cur !== next) field.setValue(next);
        } else if (mode === 'beat') {
          field.setConstraints(0.25, 64, 0);
          field.setValidator(makeBeatValidator());
          const cur = Number(field.getValue());
          const next = snapBeatValue(cur, fallback);
          if (cur !== next) field.setValue(next);
        } else {
          field.setConstraints(-64, 64, 0);
          field.setValidator(null);
        }
      };

      applyShadowConstraint(minBlock, 1);
      applyShadowConstraint(maxBlock, 4);

      if (mode === 'repeat') {
        this.setTooltip('Pick a random whole number of repeats (> 0).');
      } else if (mode === 'beat') {
        this.setTooltip('Pick a random number of beats (.0, .25, or .5).');
      } else {
        this.setTooltip('Pick a random value between two numbers or rounded blocks.');
      }
    },
  };

  Blockly.Blocks['choose_random_note'] = {
    init() {
      this.itemCount_ = 0;
      this.onPreviewNote_ = onPreviewNote;
      this.appendDummyInput('MAIN').appendField('choose random');
      this.setInputsInline(true);
      this.setOutput(true, ['Note', 'Beat', 'Number']);
      this.setColour(295);
      this.setTooltip(
        'Chooses one note or beat value (whole number, .25, or .5) at random on each iteration. Click + to add options.'
      );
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
          new FieldNoteOrNumber(defaultPitch, this.onPreviewNote_, normalizeBeatChoice),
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
          if (i < this.itemCount_ && pitch !== undefined && pitch !== null && pitch !== '') {
            this.setFieldValue(String(pitch), `NOTE_${i}`);
          }
        });
      }
    },
  };

  // Variable Blocks
  Blockly.Blocks['var_set'] = {
    init() {
      this.appendValueInput('VALUE')
        .setCheck(['Number', 'Note', 'Beat', 'Repeat'])
        .appendField('set')
        .appendField(new Blockly.FieldDropdown(() => getVariableDropdownOptions()), 'VAR')
        .appendField('to')
        .connection.setShadowState({
          type: 'flex_value_input',
          fields: { VAL: 'C4' },
        });
      this.setInputsInline(true);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(15);
      this.setTooltip('Set a variable to a note, number, or rounded block.');
    },
  };

  Blockly.Blocks['var_change'] = {
    init() {
      this.appendValueInput('DELTA')
        .setCheck(['Number', 'Note', 'Beat', 'Repeat'])
        .appendField('change')
        .appendField(new Blockly.FieldDropdown(() => getVariableDropdownOptions()), 'VAR')
        .appendField('by')
        .connection.setShadowState({
          type: 'flex_value_input',
          fields: { VAL: '1' },
        });
      this.setInputsInline(true);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(15);
      this.setTooltip('Add to a numeric variable, or shift a note variable by semitones.');
    },
  };

  Blockly.Blocks['var_get'] = {
    init() {
      this.appendDummyInput().appendField(
        new Blockly.FieldDropdown(() => getVariableDropdownOptions()),
        'VAR'
      );
      this.setOutput(true, ['Number', 'Note', 'Beat', 'Repeat']);
      this.setColour(15);
      this.setTooltip('Use the current value stored in this variable.');
    },
  };
}
