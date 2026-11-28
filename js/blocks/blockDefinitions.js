import {
  BEAT_OPTIONS,
  CHORD_QUALITIES,
  DYNAMICS_OPTIONS,
} from '../config/musicConstants.js';
import { FieldPiano } from './fieldPiano.js';

export function registerMusicBlocks(onPreviewNote) {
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
      this.appendDummyInput()
        .appendField('hold note')
        .appendField(new FieldPiano('C4', onPreviewNote), 'PITCH')
        .appendField('for')
        .appendField(new Blockly.FieldDropdown(BEAT_OPTIONS), 'BEATS');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(245);
      this.setTooltip('Play a note for the selected number of beats.');
    },
  };

  Blockly.Blocks['hold_chord'] = {
    init() {
      this.appendDummyInput()
        .appendField('hold chord')
        .appendField(new FieldPiano('C4', onPreviewNote), 'ROOT')
        .appendField(new Blockly.FieldDropdown(CHORD_QUALITIES), 'QUALITY')
        .appendField('for')
        .appendField(new Blockly.FieldDropdown(BEAT_OPTIONS), 'BEATS');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(265);
      this.setTooltip('Play a multi-note chord for the selected number of beats.');
    },
  };

  Blockly.Blocks['hold_rest'] = {
    init() {
      this.appendDummyInput()
        .appendField('hold rest for')
        .appendField(new Blockly.FieldDropdown(BEAT_OPTIONS), 'BEATS');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(170);
      this.setTooltip('Stay silent for the selected number of beats.');
    },
  };

  Blockly.Blocks['repeat_times'] = {
    init() {
      this.appendDummyInput()
        .appendField('repeat')
        .appendField(new Blockly.FieldNumber(2, 1, 32, 1), 'TIMES')
        .appendField('times');
      this.appendStatementInput('DO').setCheck(null);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(35);
      this.setTooltip('Repeat the enclosed blocks a set number of times.');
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
}
