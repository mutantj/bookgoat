// The player's goat, put together from the parts in art/goat/ (see goatParts.ts); Rapunzel unless changed in the goat
// creator. Parts with class jaw, mouth, lid, pupil, ear-l and sweat are animated in style.css.
import { buildGoatSvg } from './goatParts';
import { loadLook, onLookChange, type GoatLook } from './look';

let instances = 0;
/** Ids must be unique per page, so each copy of the goat gets its own prefix on ids and #references. */
function withUniqueIds(svg: string): string {
  const prefix = `goat${++instances}-`;
  return svg.replace(/\bid="([^"]+)"/g, `id="${prefix}$1"`).replace(/(url\(#|href="#)([^)"]+)/g, `$1${prefix}$2`);
}

/** The goat's SVG markup for a look, ready to put on the page. */
export function goatMarkup(look: GoatLook): string {
  return withUniqueIds(buildGoatSvg(look, `${look.name} the goat`));
}

/** Her open mouth has just shut: slide the top lip and any teeth on it down into place (the closing class in style.css). */
export function settleMouth(goatEl: HTMLElement) {
  goatEl.classList.remove('closing');
  void goatEl.offsetWidth; // restart the animation
  goatEl.classList.add('closing');
  window.setTimeout(() => goatEl.classList.remove('closing'), 200);
}

export type GoatMood = 'idle' | 'chew' | 'cheer' | 'worried' | 'sad';

export class Goat {
  private timer = 0;
  private fixed?: GoatLook;
  /** With a look, this goat always wears it (the creator's choice tiles); without one, it follows the player's goat. */
  constructor(private el: HTMLElement, look?: GoatLook) {
    this.wear(look);
    if (!look) onLookChange((l) => !this.fixed && this.draw(l));
  }
  /** Change into a fixed look (another player's goat), or with none, back to following the player's goat. */
  wear(look?: GoatLook) {
    this.fixed = look;
    this.draw(look ?? loadLook());
  }
  private draw(look: GoatLook) {
    this.el.innerHTML = goatMarkup(look);
    this.el.dataset.voice = look.voice; // voice lines spoken by this goat play in its voice (src/ui/voice.ts)
  }
  /** Short one-off reaction. */
  react(mood: 'chew' | 'cheer') {
    this.el.classList.remove('chew', 'cheer');
    void this.el.offsetWidth; // restart the animation
    this.el.classList.add(mood);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.el.classList.remove(mood), 1100);
  }
  /** Mouth wide open, waiting for tiles to fly in. */
  openMouth(on: boolean) {
    const wasOpen = this.el.classList.contains('mouth-open');
    this.el.classList.toggle('mouth-open', on);
    if (!on) this.el.classList.remove('bite');
    if (wasOpen && !on) settleMouth(this.el);
  }
  /** One quick chomp on whatever just arrived. */
  bite() {
    this.el.classList.remove('bite');
    void this.el.offsetWidth; // restart the animation
    this.el.classList.add('bite');
  }
  /** Ongoing state driven by the board. */
  setWorried(on: boolean) {
    this.el.classList.toggle('worried', on);
  }
  setSad(on: boolean) {
    this.el.classList.toggle('sad', on);
  }
  /** Eyes shut and kept shut, like a player looking away while the other one picks. */
  closeEyes(on: boolean) {
    this.el.classList.toggle('eyes-closed', on);
  }
}
