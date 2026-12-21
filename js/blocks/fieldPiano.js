const WHITE_NOTES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const BLACK_NOTES = [
  { note: 'C#', leftPx: 19 },
  { note: 'D#', leftPx: 47 },
  { note: 'F#', leftPx: 103 },
  { note: 'G#', leftPx: 131 },
  { note: 'A#', leftPx: 159 },
];

export function renderPianoPopover(
  container,
  currentPitch,
  onSelect,
  { preventFocusLoss = false } = {}
) {
  container.className = 'piano-popover';

  const normalized = typeof currentPitch === 'string' ? currentPitch.trim() : '';
  const match = normalized.match(/^([A-G]#?)(\d)$/i);
  let octave = match ? Math.max(2, Math.min(6, parseInt(match[2], 10))) : 4;

  if (preventFocusLoss) {
    const keepFocus = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    container.addEventListener('pointerdown', keepFocus);
    container.addEventListener('mousedown', keepFocus);
  }

  const renderKeyboard = () => {
    container.innerHTML = '';

    const bar = document.createElement('div');
    bar.className = 'piano-octave-bar';

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'piano-octave-btn';
    downBtn.textContent = '◀';
    downBtn.onclick = (e) => {
      e.stopPropagation();
      if (octave > 2) {
        octave--;
        renderKeyboard();
      }
    };

    const label = document.createElement('span');
    label.textContent = `Octave ${octave}`;

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'piano-octave-btn';
    upBtn.textContent = '▶';
    upBtn.onclick = (e) => {
      e.stopPropagation();
      if (octave < 6) {
        octave++;
        renderKeyboard();
      }
    };

    bar.append(downBtn, label, upBtn);
    container.appendChild(bar);

    const keysDiv = document.createElement('div');
    keysDiv.className = 'piano-keys';

    WHITE_NOTES.forEach((n) => {
      const pitch = `${n}${octave}`;
      const key = document.createElement('div');
      key.className = 'piano-key-white' + (currentPitch === pitch ? ' selected' : '');
      key.textContent = n;
      key.onclick = (e) => {
        e.stopPropagation();
        onSelect(pitch);
      };
      keysDiv.appendChild(key);
    });

    BLACK_NOTES.forEach(({ note, leftPx }) => {
      const pitch = `${note}${octave}`;
      const key = document.createElement('div');
      key.className = 'piano-key-black' + (currentPitch === pitch ? ' selected' : '');
      key.style.left = `${leftPx}px`;
      key.onclick = (e) => {
        e.stopPropagation();
        onSelect(pitch);
      };
      keysDiv.appendChild(key);
    });

    container.appendChild(keysDiv);
  };

  renderKeyboard();
}

export class FieldPiano extends Blockly.Field {
  constructor(value = 'C4', onPreview = null) {
    super(value);
    this.SERIALIZABLE = true;
    this.onPreview = onPreview;
  }

  static fromJson(options) {
    return new FieldPiano(options.note || 'C4');
  }

  showEditor_() {
    const contentDiv = Blockly.DropDownDiv.getContentDiv();
    contentDiv.innerHTML = '';

    const container = document.createElement('div');
    renderPianoPopover(container, this.getValue() || 'C4', (pitch) => this.selectPitch(pitch));

    contentDiv.appendChild(container);
    Blockly.DropDownDiv.setColour('#1e293b', '#334155');
    Blockly.DropDownDiv.showPositionedByField(this, () => {});
  }

  selectPitch(pitch) {
    this.setValue(pitch);
    if (this.onPreview) {
      this.onPreview(pitch, this.getSourceBlock()?.workspace);
    }
    Blockly.DropDownDiv.hideIfOwner(this);
  }
}