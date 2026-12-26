import { projectState, isTrackAudible } from '../state/projectState.js';
import { instrumentBank } from './instrumentBank.js';
import { expandChord } from '../config/musicConstants.js';

class PolymetricScheduler {
  constructor() {
    this.scheduledIds = new Set();
    this.sessionId = 0;
    this.trackVars = [];
  }

  async start(compileTrackFn, onHighlight, onStatus, onComplete = null) {
    this.stop(onHighlight);
    const sessionId = ++this.sessionId;

    await Tone.start();
    if (sessionId !== this.sessionId) return;

    const activeTracks = projectState.tracks.slice(0, projectState.visibleTrackCount);
    await Promise.all(
      activeTracks.map((t) => instrumentBank.ensureLoaded(t.instrumentId, onStatus))
    );
    if (sessionId !== this.sessionId) return;

    Tone.Transport.bpm.value = projectState.bpm;
    const ppq = Tone.Transport.PPQ;
    this.trackVars = projectState.tracks.map(() => new Map());

    const activeTrackIndices = new Set();

    const markTrackFinished = (trackIndex) => {
      activeTrackIndices.delete(trackIndex);
      if (
        activeTrackIndices.size === 0 &&
        projectState.isPlaying &&
        sessionId === this.sessionId &&
        typeof onComplete === 'function'
      ) {
        this.stop(onHighlight);
        onComplete();
      }
    };

    const scheduleTrackEnd = (trackIndex, endTick) => {
      const endId = Tone.Transport.scheduleOnce((time) => {
        this.scheduledIds.delete(endId);
        if (sessionId !== this.sessionId) return;

        Tone.Draw.schedule(() => {
          if (sessionId === this.sessionId) {
            onHighlight(trackIndex, null);
          }
        }, time);

        markTrackFinished(trackIndex);
      }, `${endTick}i`);

      this.scheduledIds.add(endId);
    };

    const scheduleSequence = (trackIndex, startTick, getSequenceFn) => {
      if (
        !projectState.isPlaying ||
        sessionId !== this.sessionId ||
        trackIndex >= projectState.visibleTrackCount
      ) {
        return;
      }

      const seq = getSequenceFn();
      if (!seq || !seq.events.length || seq.totalBeats <= 0) {
        if (startTick > 0) {
          scheduleTrackEnd(trackIndex, startTick);
        } else {
          markTrackFinished(trackIndex);
        }
        return;
      }

      const seqTicks = Math.max(1, Math.round(seq.totalBeats * ppq));

      seq.events.forEach((ev) => {
        const eventTick = startTick + Math.round(ev.startBeat * ppq);
        const eventId = Tone.Transport.scheduleOnce((time) => {
          this.scheduledIds.delete(eventId);
          if (
            !projectState.isPlaying ||
            sessionId !== this.sessionId ||
            trackIndex >= projectState.visibleTrackCount
          ) {
            return;
          }

          const track = projectState.tracks[trackIndex];
          const secondsPerBeat = 60 / Tone.Transport.bpm.value;
          const durationSec = Math.max(0.05, ev.durationBeats * secondsPerBeat * 0.95);
          const finalVelocity = (ev.velocity ?? 0.75) * track.volume;

          if (isTrackAudible(trackIndex)) {
            if (ev.type === 'hold_note') {
              instrumentBank.playNote(track.instrumentId, ev.pitch, durationSec, time, finalVelocity);
            } else if (ev.type === 'hold_chord') {
              const notes = ev.notes?.length ? ev.notes : expandChord(ev.root, ev.quality || 'major');
              instrumentBank.playChord(track.instrumentId, notes, durationSec, time, finalVelocity);
            }
          }

          Tone.Draw.schedule(() => {
            if (
              projectState.isPlaying &&
              sessionId === this.sessionId &&
              trackIndex < projectState.visibleTrackCount
            ) {
              onHighlight(trackIndex, ev.blockId);
            }
          }, time);
        }, `${eventTick}i`);

        this.scheduledIds.add(eventId);
      });

      const nextStartTick = startTick + seqTicks;

      if (seq.hasForeverLoop && typeof seq.compileNextLoop === 'function') {
        const lookaheadLead = Math.min(Math.round(seqTicks * 0.5), Math.round(ppq * 0.25));
        const planNextTick = Math.max(startTick + 1, nextStartTick - lookaheadLead);

        const planId = Tone.Transport.scheduleOnce(() => {
          this.scheduledIds.delete(planId);
          scheduleSequence(trackIndex, nextStartTick, () => seq.compileNextLoop());
        }, `${planNextTick}i`);

        this.scheduledIds.add(planId);
      } else {
        scheduleTrackEnd(trackIndex, nextStartTick);
      }
    };

    projectState.isPlaying = true;
    const visibleTrackIndices = [];
    projectState.tracks.forEach((_, trackIndex) => {
      if (trackIndex < projectState.visibleTrackCount) {
        visibleTrackIndices.push(trackIndex);
        activeTrackIndices.add(trackIndex);
      }
    });

    visibleTrackIndices.forEach((trackIndex) => {
      scheduleSequence(trackIndex, 0, () =>
        compileTrackFn(trackIndex, this.trackVars[trackIndex])
      );
    });

    if (projectState.isPlaying && sessionId === this.sessionId) {
      Tone.Transport.start('+0.05');
    }
  }

  stop(onHighlight) {
    this.sessionId++;
    Tone.Transport.stop();
    Tone.Transport.cancel();
    this.scheduledIds.forEach((id) => Tone.Transport.clear(id));
    this.scheduledIds.clear();
    this.trackVars = [];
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
