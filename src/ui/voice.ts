// Voice lines move Rapunzel's jaw with the sound. Each one has a jaw track made ahead of time (src/ui/jaw.ts);
// while the clip plays, the frame for its current time sets --jaw on the goat, and style.css opens the jaw that far.
// She also hops as she starts a line (the same hop as Goat.react('cheer')), so her head moves while she talks.
import type { JawTrack } from './jaw';
import { settleMouth } from './goat';
import { voiceRate } from './look';

/** Play `audio` in `goatEl`'s voice: sped up and higher, or slowed down and deeper (VOICES in look.ts). */
function useVoice(goatEl: HTMLElement, audio: HTMLAudioElement) {
  const a = audio as HTMLAudioElement & { webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };
  a.preservesPitch = a.webkitPreservesPitch = a.mozPreservesPitch = false; // let the pitch move with the speed
  a.playbackRate = voiceRate(goatEl.dataset.voice);
}

/**
 * The goat hops once, using the `cheer` class like Goat.react. It lasts until the hop ends, not as long as the line, because a
 * short line would otherwise cut the hop off mid-air. A hop already under way (the creator cheers as it speaks) is left alone.
 */
function hop(goatEl: HTMLElement) {
  if (goatEl.classList.contains('cheer')) return;
  void goatEl.offsetWidth; // start the animation fresh
  goatEl.classList.add('cheer');
  // Wait for the hop to finish rather than a fixed time: Goat.react may restart it meanwhile, and a timer would cut that short.
  const done = (e?: AnimationEvent) => {
    if (e && e.animationName !== 'hop') return;
    clearTimeout(fallback);
    goatEl.removeEventListener('animationend', done);
    goatEl.classList.remove('cheer');
  };
  const fallback = window.setTimeout(done, 3000); // in case the hop never runs (the goat is hidden)
  goatEl.addEventListener('animationend', done);
}

/** Move `goatEl`'s jaw along `track` while `audio` plays, until it ends, pauses or fails. */
function driveJaw(goatEl: HTMLElement, audio: HTMLAudioElement, track: JawTrack) {
  let frame = 0;
  const tick = () => {
    const open = (track.jaw[Math.floor(audio.currentTime * track.fps)] ?? 0) / 100;
    goatEl.style.setProperty('--jaw', open.toFixed(2));
    frame = requestAnimationFrame(tick);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    const open = parseFloat(goatEl.style.getPropertyValue('--jaw')) > 0;
    goatEl.classList.remove('speaking');
    goatEl.style.setProperty('--jaw', '0');
    if (open) settleMouth(goatEl); // the line ended mid-word: shut her mouth smoothly
    for (const type of ['pause', 'ended', 'error']) audio.removeEventListener(type, stop);
  };
  for (const type of ['pause', 'ended', 'error']) audio.addEventListener(type, stop);
  goatEl.classList.add('speaking');
  hop(goatEl);
  tick();
}

/** Drive the goat's jaw from `track` whenever `audio` plays (used for the home-screen greeting). */
export function lipSync(goatEl: HTMLElement, audio: HTMLAudioElement, track: JawTrack) {
  audio.addEventListener('play', () => useVoice(goatEl, audio));
  audio.addEventListener('playing', () => driveJaw(goatEl, audio, track));
}

let current: HTMLAudioElement | null = null;

/** Is a line started by speak() still playing? */
export const isSpeaking = () => !!current && !current.paused && !current.ended;

/** The goat says a line from the start, in its voice, with `goatEl`'s jaw following it. */
export function speak(goatEl: HTMLElement, audio: HTMLAudioElement, track: JawTrack) {
  current = audio;
  audio.currentTime = 0;
  useVoice(goatEl, audio);
  audio.addEventListener('playing', () => driveJaw(goatEl, audio, track), { once: true });
  audio.play().catch(() => {}); // a voice line is a nice-to-have; never block the game on it
}
