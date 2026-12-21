import { Soundfont } from 'https://unpkg.com/smplr/dist/index.mjs';
import { INSTRUMENTS } from '../config/musicConstants.js';

class InstrumentBank {
  constructor() {
    this.loaded = new Map();
    this.loading = new Map();
  }

  getAudioContext() {
    return Tone.getContext().rawContext;
  }

  async ensureLoaded(instrumentId, onStatus) {
    if (this.loaded.has(instrumentId)) return this.loaded.get(instrumentId);
    if (this.loading.has(instrumentId)) return this.loading.get(instrumentId);

    const spec = INSTRUMENTS.find((i) => i.id === instrumentId);
    if (!spec) return this.createToneFallback();

    const loadPromise = (async () => {
      if (spec.engine === 'tone') {
        const synth = this.createToneInstrument(instrumentId);
        const entry = { engine: 'tone', instance: synth };
        this.loaded.set(instrumentId, entry);
        return entry;
      }

      try {
        onStatus?.(`Loading ${spec.label}...`);
        const sf = new Soundfont(this.getAudioContext(), { instrument: instrumentId });
        await sf.load;
        const entry = { engine: 'soundfont', instance: sf };
        this.loaded.set(instrumentId, entry);
        onStatus?.('Ready');
        return entry;
      } catch (err) {
        console.warn(`Soundfont failed for ${instrumentId}, using synth fallback.`, err);
        onStatus?.('Ready (Synth Fallback)');
        const fallback = { engine: 'tone', instance: this.createToneFallback() };
        this.loaded.set(instrumentId, fallback);
        return fallback;
      } finally {
        this.loading.delete(instrumentId);
      }
    })();

    this.loading.set(instrumentId, loadPromise);
    return loadPromise;
  }

  createToneInstrument(id) {
    if (id === 'synth_fm') {
      return new Tone.PolySynth(Tone.FMSynth).toDestination();
    }
    return new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.02, decay: 0.1, sustain: 0.6, release: 0.4 },
    }).toDestination();
  }

  createToneFallback() {
    return new Tone.PolySynth(Tone.Synth).toDestination();
  }

  playNote(instrumentId, note, durationSec, time, velocity = 0.75) {
    const entry = this.loaded.get(instrumentId);
    if (!entry || velocity <= 0) return;

    const clampedVel = Math.max(0.05, Math.min(1, velocity));

    if (entry.engine === 'soundfont') {
      entry.instance.start({
        note,
        time,
        duration: durationSec,
        velocity: Math.round(clampedVel * 127),
      });
    } else {
      entry.instance.triggerAttackRelease(note, durationSec, time, clampedVel);
    }
  }

  playChord(instrumentId, notes, durationSec, time, velocity = 0.75) {
    // Slightly scale per-note velocity so chords don't clip
    const chordVel = velocity * 0.8;
    notes.forEach((n) => this.playNote(instrumentId, n, durationSec, time, chordVel));
  }

  async previewNote(instrumentId, note) {
    await Tone.start();
    await this.ensureLoaded(instrumentId);
    this.playNote(instrumentId, note, 0.4, Tone.now(), 0.75);
  }

  stopAll() {
    for (const entry of this.loaded.values()) {
      if (entry.engine === 'soundfont') {
        entry.instance.stop();
      } else if (entry.engine === 'tone') {
        entry.instance.releaseAll();
      }
    }
  }
}

export const instrumentBank = new InstrumentBank();