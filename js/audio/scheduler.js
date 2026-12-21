import { projectState, isTrackAudible } from '../state/projectState.js';
import { instrumentBank } from './instrumentBank.js';
import { expandChord } from '../config/musicConstants.js';

class PolymetricScheduler {
  constructor() {
    this.scheduledIds = new Set();
    this.sessionId = 0;
  }

  async start(compileTrackFn, onHighlight, onStatus) {
    this.stop(onHighlight);
    const sessionId = ++this.sessionId;

    await Tone.start();
    if (sessionId !== this.sessionId) return;

    await Promise.all(
      projectState.tracks.map((t) => instrumentBank.ensureLoaded(t.instrumentId, onStatus))
    );
    if (sessionId !== this.sessionId) return;

    Tone.Transport.bpm.value = projectState.bpm;
    const ppq = Tone.Transport.PPQ;

    const scheduleIteration = (trackIndex, startTick) => {
      if (!projectState.isPlaying || sessionId !== this.sessionId) return;

      const seq = compileTrackFn(trackIndex);
      if (!seq || !seq.events.length || seq.totalBeats <= 0) return;

      const loopTicks = Math.max(1, Math.round(seq.totalBeats * ppq));

      seq.events.forEach((ev) => {
        const eventTick = startTick + Math.round(ev.startBeat * ppq);
        const eventId = Tone.Transport.scheduleOnce((time) => {
          this.scheduledIds.delete(eventId);
          if (!projectState.isPlaying || sessionId !== this.sessionId) return;

          const track = projectState.tracks[trackIndex];
          const secondsPerBeat = 60 / Tone.Transport.bpm.value;
          const durationSec = Math.max(0.05, ev.durationBeats * secondsPerBeat * 0.95);
          const finalVelocity = (ev.velocity ?? 0.75) * track.volume;

          if (isTrackAudible(trackIndex)) {
            if (ev.type === 'hold_note') {
              const pitch = ev.noteOptions?.length
                ? ev.noteOptions[Math.floor(Math.random() * ev.noteOptions.length)]
                : ev.pitch;
              instrumentBank.playNote(track.instrumentId, pitch, durationSec, time, finalVelocity);
            } else if (ev.type === 'hold_chord') {
              const hasRandom = Boolean(ev.noteOptions?.length);
              const root = hasRandom
                ? ev.noteOptions[Math.floor(Math.random() * ev.noteOptions.length)]
                : ev.root;
              const notes = hasRandom || !ev.notes?.length
                ? expandChord(root, ev.quality || 'major')
                : ev.notes;
              instrumentBank.playChord(track.instrumentId, notes, durationSec, time, finalVelocity);
            }
          }

          Tone.Draw.schedule(() => {
            if (projectState.isPlaying && sessionId === this.sessionId) {
              onHighlight(trackIndex, ev.blockId);
            }
          }, time);
        }, `${eventTick}i`);

        this.scheduledIds.add(eventId);
      });

      const nextStartTick = startTick + loopTicks;
      const lookaheadLead = Math.min(Math.round(loopTicks * 0.5), Math.round(ppq * 0.25));
      const planNextTick = Math.max(startTick + 1, nextStartTick - lookaheadLead);

      const planId = Tone.Transport.scheduleOnce(() => {
        this.scheduledIds.delete(planId);
        scheduleIteration(trackIndex, nextStartTick);
      }, `${planNextTick}i`);

      this.scheduledIds.add(planId);
    };

    projectState.isPlaying = true;
    projectState.tracks.forEach((_, trackIndex) => {
      scheduleIteration(trackIndex, 0);
    });

    Tone.Transport.start('+0.05');
  }

  stop(onHighlight) {
    this.sessionId++;
    Tone.Transport.stop();
    Tone.Transport.cancel();
    this.scheduledIds.forEach((id) => Tone.Transport.clear(id));
    this.scheduledIds.clear();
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