// Friends, hot-seat version: two players on one phone share one board. Each round Player 1 picks a word, passes the
// phone, and Player 2 picks one from the same board without seeing it. The word worth more points wins, and the other
// goat loses the difference; the first goat out of health loses. The board works like Adventure's (pick any tiles;
// used tiles leave and the columns drop), and a long word leaves a gem only its player gets the bonus from.
// Rules are in rules.ts, numbers in tuning.ts. The match is saved after every word, so it carries on later.
import '../adventure/adventure.css';
import './friends.css';
import gearSvg from '../../art/gear.svg?raw';
import type { Pos, Tile } from '../engine/board';
import type { GemKind } from '../engine/rules';
import { dict } from '../modes/mode';
import { Goat } from '../ui/goat';
import { num } from '../adventure/rules';
import { TUNING, letterValue } from '../adventure/tuning';
import { damageFor, lockIn, newMatch, other, ownGem, swapLetters, tileForLetter, type Match, type RoundResult, type Seat } from './rules';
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
      dmgEl.innerHTML = `<span class="adv-math">${d.math}${breaks ? ', breaks their gem' : ''}</span> <b>= ${d.total} points</b>`;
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
    $('fr-turn').textContent = match.winner !== undefined ? 'Game over' : `Round ${match.round + 1} · ${NAMES[match.seat]}`;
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

  /** What the player picking now hears. */
  const pickLine = () =>
    match.seat === 0 ? `${NAMES[0]}, pick your word. ${NAMES[1]}, no peeking!` : `${NAMES[1]}, pick your word. ${NAMES[0]} has picked theirs.`;

  /** A round in one line: both words and their points. */
  const versus = (r: RoundResult) => `${r.words[0].toUpperCase()} ${r.points[0]} vs ${r.words[1].toUpperCase()} ${r.points[1]}`;

  /** What happened: who lost how much health, or why nobody did. */
  function outcome(r: RoundResult) {
    if (r.hurt !== null) return `${NAMES[other(r.hurt)]} wins the round: ${NAMES[r.hurt]} loses ${r.damage}.`;
    return r.words[0] === r.words[1] ? 'Same word! No damage.' : 'Even! No damage.';
  }

  /** Lock in the word being picked. After Player 1 the phone passes; after Player 2 the round plays out. */
  async function lockInWord() {
    if (busy || !isWord() || match.winner !== undefined) return;
    busy = true;
    const seat = match.seat;
    const used = selection;
    $<HTMLButtonElement>('fr-attack').disabled = true;
    goats[seat].react('chew');
    const round = lockIn(match, used);
    selection = [];
    store(match);
    if (!round) {
      busy = false;
      renderStatus();
      renderSelection();
      say(pickLine());
      card(`${NAMES[1]}'s turn`, `${NAMES[0]} has picked a word. Pass the phone to ${NAMES[1]}. No peeking!`, [{ label: "I'm ready", run: closeCard }]);
      return;
    }

    const { result: r, created } = round;
    say(versus(r));
    renderSelection();
    await wait(700);
    if (r.hurt !== null) {
      const winner = $(`fr-fighter-${other(r.hurt)}`);
      winner.classList.add('lunge');
      await wait(220);
      winner.classList.remove('lunge');
      hurt(r.hurt);
      pop(r.hurt, `−${r.damage}`);
    }
    say(`${versus(r)}. ${outcome(r)}`);
    for (const g of r.gems) if (g) host.gemSpawned(g);
    renderStatus();
    renderBoard(new Set(created.map((t) => t.id)));
    host.boardDropped();
    await wait(900);
    busy = false;
    if (match.winner !== undefined) return finish();
    roundCard(r);
  }

  /** After a round: both words, who lost health, and any new gems. Then Player 1 picks again. */
  function roundCard(r: RoundResult) {
    const gems = r.gems.flatMap((g, s) => (g ? [`${NAMES[s]} made a ${g} gem.`] : [])).join(' ');
    card(`Round ${match.round}`, `${versus(r)}. ${outcome(r)}${gems ? ` ${gems}` : ''}`, [
      {
        label: 'Next round',
        run: () => {
          closeCard();
          say(pickLine());
        },
      },
    ]);
  }

  function finish() {
    const w = match.winner!;
    goats[w].react('cheer');
    goats[other(w)].setSad(true);
    say(`${NAMES[w]} wins!`);
    renderSelection();
    window.setTimeout(
      () =>
        card(`${NAMES[w]} wins!`, `${NAMES[other(w)]} is out of health. Last round: ${versus(match.last!)}.`, [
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
    say(pickLine());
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
    card('Menu', playing ? `Round ${match.round + 1}. ${NAMES[0]} ${match.hp[0]}, ${NAMES[1]} ${match.hp[1]}.` : 'This match is over.', [
      ...(playing
        ? [
            {
              label: 'Swap letters',
              run: () =>
                card('Swap letters?', "Every letter that isn't a gem gets replaced, and this round starts again with no damage.", [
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
    const swapped = NAMES[match.seat];
    selection = [];
    const created = swapLetters(match);
    store(match);
    renderStatus();
    renderBoard(new Set(created.map((t) => t.id)));
    host.boardDropped();
    say(pickLine());
    card('New letters', `${swapped} swapped the letters. The round starts again: ${NAMES[0]} picks first.`, [{ label: "I'm ready", run: closeCard }]);
  }

  $('fr-attack').addEventListener('click', () => void lockInWord());
  $('fr-menu-open').innerHTML = inlineSvg(gearSvg);
  $('fr-menu-open').addEventListener('click', openMenu);
  window.addEventListener('keydown', (e) => {
    if (screen.hidden || busy) return;
    if (!$('fr-card').hidden) return void (e.key === 'Escape' && closeCard());
    if (e.key === 'Enter') void lockInWord();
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
        say(match.winner !== undefined ? `${NAMES[match.winner]} won this one.` : pickLine());
        if (match.winner !== undefined) finish();
        // Coming back while Player 2 still has to pick: pass the phone again before showing the board.
        else if (match.seat === 1) card(`${NAMES[1]}'s turn`, `${NAMES[0]} has picked a word. No peeking!`, [{ label: "I'm ready", run: closeCard }]);
      } else start();
    },
    isOpen: () => !screen.hidden,
  };
}
