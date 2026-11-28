import { projectState, isTrackAudible } from '../state/projectState.js';
import { instrumentBank } from './instrumentBank.js';

class PolymetricScheduler {
  constructor() {
    this.parts = [];
  }

  async start(trackSequences, onHighlight, onStatus) {
    this.stop(onHighlight);
    await Tone.start();

    await Promise.all(
      projectState.tracks.map((t) => instrumentBank.ensureLoaded(t.instrumentId, onStatus))
    );

    Tone.Transport.bpm.value = projectState.bpm;
    const ppq = Tone.Transport.PPQ;

    trackSequences.forEach((seq, trackIndex) => {
      if (!seq.events.length || seq.totalBeats <= 0) return;

      const partEvents = seq.events.map((ev) => ({
        time: `${Math.round(ev.startBeat * ppq)}i`,
        ...ev,
      }));

      const part = new Tone.Part((time, ev) => {
        const track = projectState.tracks[trackIndex];
        const secondsPerBeat = 60 / Tone.Transport.bpm.value;
        const durationSec = Math.max(0.05, ev.durationBeats * secondsPerBeat * 0.95);
        const finalVelocity = (ev.velocity ?? 0.75) * track.volume;

        if (isTrackAudible(trackIndex)) {
          if (ev.type === 'hold_note') {
            instrumentBank.playNote(track.instrumentId, ev.pitch, durationSec, time, finalVelocity);
          } else if (ev.type === 'hold_chord') {
            instrumentBank.playChord(track.instrumentId, ev.notes, durationSec, time, finalVelocity);
          }
        }

        Tone.Draw.schedule(() => {
          onHighlight(trackIndex, ev.blockId);
        }, time);
      }, partEvents);

      part.loop = true;
      part.loopEnd = `${Math.round(seq.totalBeats * ppq)}i`;
      part.start(0);
      this.parts.push(part);
    });

    projectState.isPlaying = true;
    Tone.Transport.start('+0.05');
  }

  stop(onHighlight) {
    Tone.Transport.stop();
    Tone.Transport.cancel();
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    instrumentBank.stopAll();
    projectState.isPlaying = false;

    if (onHighlight) {
      projectState.tracks.forEach((_, idx) => onHighlight(idx, null));
    }
  }

  setBpm(bpm) {
    projectState.bpm = bpm;
    Tone.Transport.bpm.value = bpm;
  }
}

export const scheduler = new PolymetricScheduler();
