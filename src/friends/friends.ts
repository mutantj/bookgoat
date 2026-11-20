// Friends, hot-seat version: two players on one phone take turns on one shared board, passing the phone between
// words. Each word hurts the other player's goat; the first goat out of health loses. The board works like Adventure's
// (pick any tiles; used tiles leave and the columns drop), and a long word leaves a gem only its player gets the bonus
// from. Rules are in rules.ts, numbers in tuning.ts. The match is saved after every word, so it carries on later.
import '../adventure/adventure.css';
import './friends.css';
import gearSvg from '../../art/gear.svg?raw';
import type { Pos, Tile } from '../engine/board';
import type { GemKind } from '../engine/rules';
import { dict } from '../modes/mode';
import { Goat } from '../ui/goat';
import { num } from '../adventure/rules';
import { TUNING, letterValue } from '../adventure/tuning';
import { damageFor, newMatch, other, ownGem, playWord, swapLetters, tileForLetter, type Match, type Seat } from './rules';
import { FRIENDS } from './tuning';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const inlineSvg = (svg: string) => svg.replace(/<\?xml[^>]*\?>|<!--[\s\S]*?-->/g, '').trim();
const same = (a: Pos, b: Pos) => a.c === b.c && a.r === b.r;

const SAVE_KEY = 'bookgoat.friends.hotseat.v1';
const NAMES = ['Player 1', 'Player 2'];

export interface FriendsHost {
  /** Back to the home screen. */
  home(): void;
  tileSelected(): void;
  /** Called with the word whenever the tray is redrawn, or '' when it isn't a valid word. */
  wordFormed(word: string): void;
  gemSpawned(kind: GemKind): void;
  boardDropped(): void;
}

function load(): Match | null {
  try {
    const m = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Match | null;
    return m && Array.isArray(m.board) && m.board.length === FRIENDS.cols && m.board[0]?.length === FRIENDS.rows ? m : null;
  } catch {
    return null;
  }
}

function store(m: Match | null) {
  try {
    if (m) localStorage.setItem(SAVE_KEY, JSON.stringify(m));
    else localStorage.removeItem(SAVE_KEY);
  } catch {
    // Private browsing or full storage: the match just won't carry on later.
  }
}

export function createFriends(host: FriendsHost) {
  const screen = $('friends');
  const boardEl = $('fr-board');
  const goats = [new Goat($('fr-goat-0')), new Goat($('fr-goat-1'))];
  screen.style.setProperty('--cols', String(FRIENDS.cols));
  $('fr-fighter-1').style.setProperty('--hue', `${FRIENDS.rivalHue}deg`);

  let match: Match = newMatch(seed());
  let selection: Pos[] = [];
  let busy = false;

  function seed() {
    return (Math.random() * 2 ** 32) >>> 0;
  }

  const at = (p: Pos) => match.board[p.c][p.r];
  const word = () => selection.map((p) => at(p).letter.toLowerCase()).join('');
  const isWord = () => word().length >= TUNING.minWordLength && dict.has(word());
  const damage = () => damageFor(selection.map(at), match.seat);

  /* ---------- Board ---------- */

  const tileFace = (t: Tile) => {
    const v = letterValue(t.letter, 'easy');
    return `<div class="tile-face"><span class="tile-letter${t.letter === 'Qu' ? ' qu' : ''}">${t.letter}</span><span class="tile-value">${v !== 1 ? num(v) : ''}</span></div>`;
  };

  /** A gem's owner shows as a ring in that player's colour; the other player's gems look dimmer on your turn. */
  function markGem(el: HTMLElement, t: Tile) {
    el.classList.toggle('gem', t.kind !== 'normal');
    el.dataset.kind = t.kind;
    if (t.kind !== 'normal' && t.owner !== undefined) {
      el.dataset.owner = String(t.owner);
      el.classList.toggle('fr-theirs', !ownGem(t, match.seat));
    }
  }

  const gemLabel = (t: Tile) => (t.kind === 'normal' ? '' : ` (${NAMES[t.owner ?? 0]}'s ${t.kind} gem)`);

  /** Draw the board; tiles listed in `fresh` drop in. */
  function renderBoard(fresh = new Set<number>()) {
    boardEl.innerHTML = '';
    for (let r = 0; r < FRIENDS.rows; r++)
      for (let c = 0; c < FRIENDS.cols; c++) {
        const t = match.board[c][r];
        const el = document.createElement('div');
        el.dataset.c = String(c);
        el.dataset.r = String(r);
        el.className = 'tile adv-tile';
        if (fresh.has(t.id)) el.classList.add('drop');
        markGem(el, t);
        el.setAttribute('role', 'gridcell');
        el.setAttribute('aria-label', `${t.letter}${gemLabel(t)}`);
        el.innerHTML = tileFace(t);
        boardEl.appendChild(el);
      }
    renderSelection();
  }

  function renderSelection() {
    for (const el of boardEl.querySelectorAll<HTMLElement>('.adv-tile')) {
      const p = { c: Number(el.dataset.c), r: Number(el.dataset.r) };
      el.classList.toggle('taken', selection.some((q) => same(q, p)));
    }
    const tray = $('fr-word');
    const grew = selection.length > tray.children.length;
    tray.innerHTML = '';
    selection.forEach((p, i) => {
      const t = at(p);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `tile adv-tray-tile${grew && i === selection.length - 1 ? ' new' : ''}`;
      markGem(b, t);
      b.setAttribute('aria-label', i === selection.length - 1 ? `Put back ${t.letter}` : `Put back ${t.letter} and the letters after it`);
      b.innerHTML = tileFace(t);
      b.addEventListener('click', () => unpick(i));
      tray.appendChild(b);
    });
    const w = word();
    host.wordFormed(isWord() ? w : '');
    const bar = $('fr-word-bar');
    bar.classList.toggle('valid', isWord());
    bar.classList.toggle('invalid', !!w && !isWord());
    const dmgEl = $('fr-damage');
    if (isWord()) {
      const d = damage();
      const breaks = selection.some((p) => at(p).kind !== 'normal' && !ownGem(at(p), match.seat));
      dmgEl.innerHTML = `<span class="adv-math">${d.math}${breaks ? ', breaks their gem' : ''}</span> <b>⚔ ${d.total}</b>`;
    } else if (w.length && w.length < TUNING.minWordLength) dmgEl.textContent = `${TUNING.minWordLength}+ letters`;
    else dmgEl.textContent = w ? 'Not a word' : 'Tap letters to spell a word';
    $<HTMLButtonElement>('fr-attack').disabled = busy || !isWord() || match.winner !== undefined;
  }

  function pick(p: Pos) {
    if (busy || match.winner !== undefined || selection.some((q) => same(q, p))) return;
    selection.push(p);
    host.tileSelected();
    renderSelection();
  }

  function unpick(i: number) {
    if (busy) return;
    selection = selection.slice(0, i);
    renderSelection();
  }

  boardEl.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.adv-tile');
    if (el) pick({ c: Number(el.dataset.c), r: Number(el.dataset.r) });
  });

  /* ---------- Turns ---------- */

  const say = (text: string) => ($('fr-bubble').textContent = text);

  /** Health bars, the turn chip, and which goat is up. */
  function renderStatus() {
    for (const s of [0, 1] as Seat[]) {
      const hp = match.hp[s];
      $(`fr-hp-${s}`).style.width = `${(hp / FRIENDS.hp) * 100}%`;
      $(`fr-hp-text-${s}`).textContent = `${hp}/${FRIENDS.hp}`;
      const up = match.winner === undefined && match.seat === s;
      $(`fr-fighter-${s}`).classList.toggle('fr-active', up);
      $(`fr-bar-${s}`).classList.toggle('fr-active', up);
      goats[s].setWorried(hp > 0 && hp <= FRIENDS.hp * 0.3);
    }
    screen.dataset.seat = String(match.seat);
    $('fr-turn').textContent = match.winner !== undefined ? 'Game over' : `${NAMES[match.seat]}'s turn`;
  }

  function pop(seat: Seat, text: string) {
    const el = document.createElement('span');
    el.className = 'adv-pop';
    el.textContent = text;
    $(`fr-fighter-${seat}`).appendChild(el);
    window.setTimeout(() => el.remove(), 1000);
  }

  function hurt(seat: Seat) {
    const el = $(`fr-fighter-${seat}`);
    el.classList.remove('hurt');
    void el.offsetWidth; // restart the animation
    el.classList.add('hurt');
  }

  /** What the player whose turn it is hears: the last word played, then that it's their go. */
  function turnLine() {
    const l = match.last;
    const go = `${NAMES[match.seat]}, your turn.`;
    if (!l) return go;
    return `${NAMES[l.seat]} played ${l.word.toUpperCase()} for ${l.damage}${l.gem ? ` and made a ${l.gem} gem` : ''}. ${go}`;
  }

  async function attack() {
    if (busy || !isWord() || match.winner !== undefined) return;
    busy = true;
    const seat = match.seat;
    const foe = other(seat);
    const w = word();
    const used = selection;
    $<HTMLButtonElement>('fr-attack').disabled = true;
    goats[seat].react('chew');
    const fighter = $(`fr-fighter-${seat}`);
    fighter.classList.add('lunge');
    await wait(220);
    fighter.classList.remove('lunge');

    const { damage: dealt, created, gem } = playWord(match, used);
    selection = [];
    store(match);
    hurt(foe);
    pop(foe, `−${dealt}`);
    if (gem) host.gemSpawned(gem.kind);
    say(`${w.toUpperCase()}! ${dealt} damage${gem ? `, and a ${gem.kind} gem for ${NAMES[seat]}` : ''}.`);
    renderStatus();
    renderBoard(new Set(created.map((t) => t.id)));
    await wait(900);
    busy = false;
    if (match.winner !== undefined) return finish();
    handOver();
  }

  /** Pass the phone: a card saying whose turn it is, so the next player is ready before the board is theirs. */
  function handOver() {
    renderSelection();
    card(`${NAMES[match.seat]}'s turn`, turnLine(), [{ label: "I'm ready", run: closeCard }]);
  }

  function finish() {
    const w = match.winner!;
    goats[w].react('cheer');
    goats[other(w)].setSad(true);
    say(`${NAMES[w]} wins!`);
    renderSelection();
    window.setTimeout(
      () =>
        card(`${NAMES[w]} wins!`, `${NAMES[other(w)]} is out of health. The last word was ${match.last!.word.toUpperCase()}, for ${match.last!.damage}.`, [
          { label: 'Go home', run: goHome },
          { label: 'New match', run: start },
        ]),
      700,
    );
  }

  /** A new match, with Player 1 to go first. */
  function start() {
    closeCard();
    match = newMatch(seed());
    store(match);
    show();
    say(turnLine());
  }

  /** Draw the match as it stands. */
  function show() {
    busy = false;
    selection = [];
    for (const g of goats) g.setSad(false);
    renderStatus();
    renderBoard(new Set(match.board.flat().map((t) => t.id)));
    host.boardDropped();
  }

  /* ---------- Cards and menu ---------- */

  /** Fill the card over the match: a title, a line of text and a column of buttons (the last one highlighted). */
  function card(title: string, text: string, actions: { label: string; run: () => void }[]) {
    $('fr-card-title').textContent = title;
    $('fr-card-text').textContent = text;
    const box = $('fr-card-actions');
    box.innerHTML = '';
    actions.forEach((a, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn ${i === actions.length - 1 ? 'btn-feed' : 'btn-quiet'}`;
      b.textContent = a.label;
      b.addEventListener('click', a.run);
      box.appendChild(b);
    });
    $('fr-card').hidden = false;
    box.querySelector<HTMLElement>('.btn-feed')?.focus();
  }
  const closeCard = () => ($('fr-card').hidden = true);

  function goHome() {
    closeCard();
    screen.hidden = true;
    host.home();
  }

  function openMenu() {
    if (busy) return;
    const playing = match.winner === undefined;
    card('Menu', playing ? `${NAMES[match.seat]}'s turn. ${NAMES[0]} ${match.hp[0]}, ${NAMES[1]} ${match.hp[1]}.` : 'This match is over.', [
      ...(playing
        ? [
            {
              label: 'Swap letters',
              run: () =>
                card('Swap letters?', `Every letter that isn't a gem gets replaced, and ${NAMES[match.seat]} skips this turn.`, [
                  { label: 'Cancel', run: openMenu },
                  { label: 'Swap and skip', run: swap },
                ]),
            },
          ]
        : []),
      {
        label: 'New match',
        run: () =>
          card('Start a new match?', 'This match ends here and both goats start again with full health.', [
            { label: 'Cancel', run: openMenu },
            { label: 'New match', run: start },
          ]),
      },
      { label: 'Go home', run: goHome },
      { label: 'Keep playing', run: closeCard },
    ]);
  }

  function swap() {
    closeCard();
    const skipped = match.seat;
    selection = [];
    const created = swapLetters(match);
    store(match);
    renderStatus();
    renderBoard(new Set(created.map((t) => t.id)));
    host.boardDropped();
    say(`${NAMES[skipped]} swapped the letters. ${NAMES[match.seat]}, your turn.`);
    card(`${NAMES[match.seat]}'s turn`, `${NAMES[skipped]} swapped the letters and skipped a turn.`, [{ label: "I'm ready", run: closeCard }]);
  }

  $('fr-attack').addEventListener('click', () => void attack());
  $('fr-menu-open').innerHTML = inlineSvg(gearSvg);
  $('fr-menu-open').addEventListener('click', openMenu);
  window.addEventListener('keydown', (e) => {
    if (screen.hidden || busy) return;
    if (!$('fr-card').hidden) return void (e.key === 'Escape' && closeCard());
    if (e.key === 'Enter') void attack();
    else if (e.key === 'Escape') {
      selection = [];
      renderSelection();
    } else if (e.key === 'Backspace' && selection.length) {
      e.preventDefault();
      unpick(selection.length - 1);
    } else if (/^[a-z]$/i.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // Type a letter to pick a matching tile ("q" picks Qu), keeping the other player's gems for last.
      const k = e.key.toLowerCase();
      const p = tileForLetter(match.board, k === 'q' ? 'qu' : k, match.seat, selection);
      if (p) pick(p);
    }
  });

  return {
    /** Show the screen, carrying on the saved match or starting a new one. */
    open() {
      screen.hidden = false;
      closeCard();
      const saved = load();
      if (saved) {
        match = saved;
        show();
        say(match.winner !== undefined ? `${NAMES[match.winner]} won this one.` : turnLine());
        if (match.winner !== undefined) finish();
      } else start();
    },
    isOpen: () => !screen.hidden,
  };
}
