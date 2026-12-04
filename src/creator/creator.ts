// The goat creator: pick horns, eyes, mouth, ears, hair, fur, an extra and a voice, and give the goat a name. Opened from
// the home screen. Every pick is saved straight away (src/ui/look.ts), and every goat on the page redraws to match.
import './creator.css';
import sampleUrl from '../../audio/export/welcometobookgoat.wav';
import sampleJaw from '../../audio/export/welcometobookgoat.jaw.json';
import { FUR, PARTS, SLOTS, type Slot } from '../ui/goatParts';
import { Goat } from '../ui/goat';
import { DEFAULT_LOOK, VOICES, loadLook, saveLook, type GoatLook } from '../ui/look';
import { speak } from '../ui/voice';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Tab = Slot | 'fur' | 'voice';
const TABS: { id: Tab; label: string }[] = [
  { id: 'horns', label: 'Horns' },
  { id: 'eyes', label: 'Eyes' },
  { id: 'mouth', label: 'Mouth' },
  { id: 'ears', label: 'Ears' },
  { id: 'hair', label: 'Hair' },
  { id: 'fur', label: 'Fur' },
  { id: 'accessory', label: 'Extras' },
  { id: 'voice', label: 'Voice' },
];

/** Eye and mouth tiles zoom in on that part (a viewBox on the 124×116 goat, the same shape so tiles line up); the rest show the whole goat. */
const ZOOM: Partial<Record<Tab, string>> = { eyes: '30 32 60 56', mouth: '33 62 53 50' };

export function createCreator(home: { closed: () => void }) {
  const preview = new Goat($('cr-goat'));
  const sample = new Audio(sampleUrl);
  sample.preload = 'auto';
  let tab: Tab = 'horns';

  const choices = (t: Tab) => (t === 'fur' ? FUR : t === 'voice' ? VOICES : PARTS[t]).map((c) => ({ id: c.id, label: c.label }));

  /** The big goat says the greeting in its voice, so you can hear it. */
  function sayHello() {
    sample.pause();
    speak($('cr-goat'), sample, sampleJaw);
  }

  function pick(change: Partial<GoatLook>) {
    saveLook({ ...loadLook(), ...change });
    preview.react('cheer');
    renderOptions();
  }

  function renderTabs() {
    $('cr-tabs').innerHTML = TABS.map(
      (t) => `<button class="cr-tab" type="button" role="tab" data-tab="${t.id}" aria-selected="${t.id === tab}">${t.label}</button>`,
    ).join('');
  }

  /** One tile per choice, each a little goat wearing it on top of the current look. */
  function renderOptions() {
    const look = loadLook();
    const box = $('cr-options');
    box.setAttribute('aria-label', TABS.find((t) => t.id === tab)!.label);
    box.innerHTML = '';
    for (const c of choices(tab)) {
      const on = look[tab] === c.id;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cr-option';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(on));
      b.dataset.id = c.id;
      b.innerHTML = `<div class="goat cr-mini" aria-hidden="true"></div><span>${c.label}</span>`;
      const mini = b.querySelector<HTMLElement>('.goat')!;
      new Goat(mini, { ...look, [tab]: c.id });
      if (tab === 'voice') mini.classList.add('mouth-open'); // voice tiles show the goat talking
      const zoom = ZOOM[tab];
      if (zoom) b.querySelector('svg')!.setAttribute('viewBox', zoom);
      box.append(b);
    }
  }

  function showName() {
    $<HTMLInputElement>('cr-name').value = loadLook().name;
  }

  $('cr-tabs').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.cr-tab');
    if (!b) return;
    tab = b.dataset.tab as Tab;
    renderTabs();
    renderOptions();
  });
  $('cr-options').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.cr-option');
    if (!b) return;
    if (b.getAttribute('aria-checked') !== 'true') pick({ [tab]: b.dataset.id });
    if (tab === 'voice') sayHello(); // tapping the chosen voice again plays it again
  });
  const name = $<HTMLInputElement>('cr-name');
  name.addEventListener('input', () => saveLook({ ...loadLook(), name: name.value }));
  name.addEventListener('change', showName); // show the tidied name (or Rapunzel, if it was left empty)
  name.addEventListener('keydown', (e) => e.key === 'Enter' && name.blur());

  $('cr-random').addEventListener('click', () => {
    const any = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
    const look = loadLook();
    const change: Partial<GoatLook> = { fur: any(FUR).id, voice: any(VOICES).id };
    for (const slot of SLOTS) change[slot] = any(PARTS[slot]).id;
    if (SLOTS.every((s) => change[s] === look[s]) && change.fur === look.fur) change.fur = FUR.find((f) => f.id !== look.fur)!.id;
    pick(change);
  });
  $('cr-reset').addEventListener('click', () => {
    pick(DEFAULT_LOOK);
    showName();
  });

  function close() {
    sample.pause();
    $('creator').hidden = true;
    home.closed();
  }
  $('cr-done').addEventListener('click', close);
  $('creator').addEventListener('keydown', (e) => e.key === 'Escape' && close());

  return {
    open() {
      tab = 'horns';
      showName();
      renderTabs();
      renderOptions();
      $('creator').hidden = false;
      $('cr-done').focus();
    },
  };
}
