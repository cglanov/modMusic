import { BEAT_OPTIONS } from '../config/musicConstants.js';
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
}
