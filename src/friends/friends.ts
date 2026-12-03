// Friends: two goats share one board. You play the bot (bot.ts), or two players pass one phone. Each round Player 1
// picks a word, then Player 2 (or the bot) picks one from the same board without seeing it. The word worth more points
// wins, and the other goat loses the difference; the first goat out of health loses. The board works like Adventure's
// (pick any tiles; used tiles leave and the columns drop), and a long word leaves a gem only its player gets the bonus
// from. Several matches are kept at once (save.ts), listed on Friends' first screen, so one can wait while you play
// another. Rules are in rules.ts, numbers in tuning.ts. Each match is saved after every word.
import '../adventure/adventure.css';
import './friends.css';
import gearSvg from '../../art/gear.svg?raw';
import type { Pos, Tile } from '../engine/board';
import type { GemKind } from '../engine/rules';
import { dict } from '../modes/mode';
import { Goat } from '../ui/goat';
import { goatName, type GoatLook } from '../ui/look';
import { num } from '../adventure/rules';
import { TUNING, letterValue } from '../adventure/tuning';
import { botStep, botWord } from './bot';
import { damageFor, lockIn, newMatch, other, ownGem, swapLetters, tileForLetter, type Match, type RoundResult, type Seat } from './rules';
import { botLevel, bumpBotLevel, createMatch, listMatches, removeMatch, saveMatch, statusOf, type MatchKind, type SavedMatch } from './save';
import { FRIENDS } from './tuning';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const inlineSvg = (svg: string) => svg.replace(/<\?xml[^>]*\?>|<!--[\s\S]*?-->/g, '').trim();
const same = (a: Pos, b: Pos) => a.c === b.c && a.r === b.r;
const escape = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

export interface FriendsHost {
  /** Back to the home screen. */
  home(): void;
  tileSelected(): void;
  /** Called with the word whenever the tray is redrawn, or '' when it isn't a valid word. */
  wordFormed(word: string): void;
  gemSpawned(kind: GemKind): void;
  boardDropped(): void;
}

export function createFriends(host: FriendsHost) {
  const screen = $('friends');
  const boardEl = $('fr-board');
  const goats = [new Goat($('fr-goat-0')), new Goat($('fr-goat-1'))];
  screen.style.setProperty('--cols', String(FRIENDS.cols));
  $('fr-fighter-1').style.setProperty('--hue', `${FRIENDS.rivalHue}deg`);

  /** The match on screen, as saved. A placeholder until one is opened. */
  let current: SavedMatch = { id: '', kind: 'hotseat', createdAt: 0, updatedAt: 0, match: newMatch(seed()) };
  let selection: Pos[] = [];
  let busy = false;

  function seed() {
    return (Math.random() * 2 ** 32) >>> 0;
  }

  const match = () => current.match;
  const vsBot = () => current.kind === 'bot';
  /** Seat names: against the bot, your goat and the bot; on one phone, Player 1 and Player 2. */
  const names = (): [string, string] => (vsBot() ? [goatName(), FRIENDS.bot.name] : ['Player 1', 'Player 2']);
  const store = () => current.id && saveMatch(current);
  /** Still showing this match? An await can outlast it (the player went back to the list). */
  const still = (id: string) => current.id === id && !screen.hidden && !screen.classList.contains('fr-listing');

  const at = (p: Pos) => match().board[p.c][p.r];
  const word = () => selection.map((p) => at(p).letter.toLowerCase()).join('');
  const isWord = () => word().length >= TUNING.minWordLength && dict.has(word());
  const damage = () => damageFor(selection.map(at), match().seat);

  /* ---------- Board ---------- */

  const tileFace = (t: Tile) => {
    const v = letterValue(t.letter);
    return `<div class="tile-face"><span class="tile-letter${t.letter === 'Qu' ? ' qu' : ''}">${t.letter}</span><span class="tile-value">${v !== 1 ? num(v) : ''}</span></div>`;
  };

  /** A gem's owner shows as a ring in that player's colour; the other player's gems look dimmer on your turn. */
  function markGem(el: HTMLElement, t: Tile) {
    el.classList.toggle('gem', t.kind !== 'normal');
    el.dataset.kind = t.kind;
    if (t.kind !== 'normal' && t.owner !== undefined) {
      el.dataset.owner = String(t.owner);
      el.classList.toggle('fr-theirs', !ownGem(t, match().seat));
    }
  }

  const gemLabel = (t: Tile) => (t.kind === 'normal' ? '' : ` (${names()[t.owner ?? 0]}'s ${t.kind} gem)`);

  /** Draw the board; tiles listed in `fresh` drop in. */
  function renderBoard(fresh = new Set<number>()) {
    boardEl.innerHTML = '';
    for (let r = 0; r < FRIENDS.rows; r++)
      for (let c = 0; c < FRIENDS.cols; c++) {
        const t = match().board[c][r];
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
      const breaks = selection.some((p) => at(p).kind !== 'normal' && !ownGem(at(p), match().seat));
      dmgEl.innerHTML = `<span class="adv-math">${d.math}${breaks ? ', breaks their gem' : ''}</span> <b>= ${d.total} points</b>`;
    } else if (w.length && w.length < TUNING.minWordLength) dmgEl.textContent = `${TUNING.minWordLength}+ letters`;
    else dmgEl.textContent = w ? 'Not a word' : 'Tap letters to spell a word';
    $<HTMLButtonElement>('fr-attack').disabled = busy || !isWord() || match().winner !== undefined;
  }

  function pick(p: Pos) {
    if (busy || match().winner !== undefined || selection.some((q) => same(q, p))) return;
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

  /** Names, goats and the header for this match's two seats. */
  function setupSeats() {
    const n = names();
    for (const s of [0, 1] as Seat[]) {
      $(`fr-name-${s}`).textContent = n[s];
      $(`fr-hp-bar-${s}`).setAttribute('aria-label', `${n[s]}'s health`);
    }
    goats[1].wear(vsBot() ? (FRIENDS.bot.look as GoatLook) : undefined);
    $('fr-kind').textContent = vsBot() ? `Vs ${FRIENDS.bot.name}` : 'Hot seat';
  }

  /**
   * Health bars, the turn chip, and which goat is up. The goat whose turn it isn't keeps its eyes shut, no peeking,
   * unless `reveal` (both words are being shown).
   */
  function renderStatus(reveal = false) {
    const m = match();
    for (const s of [0, 1] as Seat[]) {
      const hp = m.hp[s];
      $(`fr-hp-${s}`).style.width = `${(hp / FRIENDS.hp) * 100}%`;
      $(`fr-hp-text-${s}`).textContent = `${hp}/${FRIENDS.hp}`;
      const up = m.winner === undefined && m.seat === s;
      $(`fr-fighter-${s}`).classList.toggle('fr-active', up);
      $(`fr-bar-${s}`).classList.toggle('fr-active', up);
      goats[s].setWorried(hp > 0 && hp <= FRIENDS.hp * 0.3);
      goats[s].closeEyes(!reveal && m.winner === undefined && m.seat !== s);
    }
    screen.dataset.seat = String(m.seat);
    const who = m.bot ? `${FRIENDS.bot.name} level ${m.bot.level}` : names()[m.seat];
    $('fr-turn').textContent = m.winner !== undefined ? 'Game over' : `Round ${m.round + 1} · ${who}`;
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
  function pickLine() {
    const [a, b] = names();
    if (vsBot()) return `Pick a word and I'll take on ${b}!`;
    return match().seat === 0 ? `${a}, pick your word. ${b}, no peeking!` : `${b}, pick your word. ${a} has picked theirs.`;
  }

  /** A round in one line: both words and their points. */
  const versus = (r: RoundResult) => `${r.words[0].toUpperCase()} ${r.points[0]} vs ${r.words[1].toUpperCase()} ${r.points[1]}`;

  /** What happened: who lost how much health, or why nobody did. */
  function outcome(r: RoundResult) {
    const n = names();
    if (r.hurt !== null) return `${n[other(r.hurt)]} wins the round: ${n[r.hurt]} loses ${r.damage}.`;
    return r.words[0] === r.words[1] ? 'Same word! No damage.' : 'Even! No damage.';
  }

  /** Lock in the word being picked. After Player 1 the phone passes (or the bot plays); after Player 2 the round plays out. */
  async function lockInWord() {
    if (busy || !isWord() || match().winner !== undefined) return;
    busy = true;
    const seat = match().seat;
    $<HTMLButtonElement>('fr-attack').disabled = true;
    goats[seat].react('chew');
    const round = lockIn(match(), selection);
    selection = [];
    store();
    if (round) return playRound(round);
    renderStatus();
    renderSelection();
    if (vsBot()) return botTurn();
    busy = false;
    say(pickLine());
    const [a, b] = names();
    card(`${b}'s turn`, `${a} has picked a word. Pass the phone to ${b}. No peeking!`, [{ label: "I'm ready", run: closeCard }]);
  }

  /** The bot thinks, spells its word into the word bar a letter at a time, and locks it in. */
  async function botTurn() {
    const id = current.id;
    const m = match();
    busy = true;
    renderStatus();
    say(`${FRIENDS.bot.name} is thinking…`);
    await wait(FRIENDS.bot.thinkMs);
    if (!still(id)) return;
    const choice = botWord(m, botStep(m.bot!.level, m.round));
    if (!choice) {
      // Nothing it knows fits the board: new letters, and the round starts again.
      const created = swapLetters(m);
      store();
      busy = false;
      renderStatus();
      renderBoard(new Set(created.map((t) => t.id)));
      host.boardDropped();
      say(`${FRIENDS.bot.name} couldn't find a word, so it swapped the letters. ${pickLine()}`);
      return;
    }
    for (const p of choice.tiles) {
      selection.push(p);
      host.tileSelected();
      renderSelection();
      await wait(FRIENDS.bot.letterMs);
      if (!still(id)) return;
    }
    await wait(FRIENDS.bot.letterMs * 2);
    if (!still(id)) return;
    goats[1].react('chew');
    const round = lockIn(m, selection)!;
    selection = [];
    store();
    await playRound(round);
  }

  /** Both words are in: show them, hurt the lower one, drop new tiles, then the round card (or the end). */
  async function playRound({ result: r, created }: NonNullable<ReturnType<typeof lockIn>>) {
    const id = current.id;
    say(versus(r));
    renderStatus(true); // eyes open to see both words
    renderSelection();
    await wait(700);
    if (!still(id)) return;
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
    renderStatus(true);
    renderBoard(new Set(created.map((t) => t.id)));
    host.boardDropped();
    // Beating the bot makes the next match against it harder.
    const levelUp = vsBot() && match().winner === 0 ? bumpBotLevel(match().bot!.level) : 0;
    await wait(900);
    if (!still(id)) return;
    busy = false;
    if (match().winner !== undefined) return finish(levelUp);
    roundCard(r);
  }

  /** After a round: both words, who lost health, and any new gems. Then Player 1 picks again. */
  function roundCard(r: RoundResult) {
    const n = names();
    const gems = r.gems.flatMap((g, s) => (g ? [`${n[s]} made a ${g} gem.`] : [])).join(' ');
    card(`Round ${match().round}`, `${versus(r)}. ${outcome(r)}${gems ? ` ${gems}` : ''}`, [
      {
        label: 'Next round',
        run: () => {
          closeCard();
          renderStatus();
          say(pickLine());
        },
      },
    ]);
  }

  /** The match is over. `levelUp` is the bot's new level if this win just raised it. */
  function finish(levelUp = 0) {
    const m = match();
    const w = m.winner!;
    const n = names();
    goats[w].react('cheer');
    goats[other(w)].setSad(true);
    say(`${n[w]} wins!`);
    renderSelection();
    let text = `${n[other(w)]} is out of health. Last round: ${versus(m.last!)}.`;
    if (levelUp) text += levelUp > m.bot!.level ? ` I beat it! Next time I'll face a level ${levelUp} ${FRIENDS.bot.name}.` : ` That's ${FRIENDS.bot.name} at its strongest!`;
    const kind = current.kind;
    window.setTimeout(
      () =>
        current.match === m &&
        card(`${n[w]} wins!`, text, [
          { label: 'All matches', run: showList },
          { label: kind === 'bot' ? `Rematch (level ${botLevel()})` : 'Rematch', run: () => startMatch(kind) },
        ]),
      700,
    );
  }

  /** Show a saved match and carry on from where it was. */
  function openMatch(saved: SavedMatch) {
    current = saved;
    closeCard();
    screen.classList.remove('fr-listing');
    selection = [];
    busy = false;
    for (const g of goats) g.setSad(false);
    setupSeats();
    renderStatus();
    renderBoard(new Set(match().board.flat().map((t) => t.id)));
    host.boardDropped();
    const m = match();
    if (m.winner !== undefined) return finish();
    if (m.seat === 1 && vsBot()) return void botTurn(); // saved between your word and the bot's
    say(pickLine());
    // Coming back while Player 2 still has to pick: pass the phone again before showing the board.
    if (m.seat === 1) card(`${names()[1]}'s turn`, `${names()[0]} has picked a word. No peeking!`, [{ label: "I'm ready", run: closeCard }]);
  }

  /** Start a new match against `kind` and open it. */
  function startMatch(kind: MatchKind) {
    const saved = createMatch(kind, newMatch(seed(), kind === 'bot' ? { level: botLevel() } : undefined));
    if (!saved)
      return card('Too many matches', `You can keep ${FRIENDS.maxMatches} matches. Finish or delete one to start another.`, [{ label: 'All matches', run: showList }]);
    openMatch(saved);
  }

  /** Who to play: the bot (at its level) or a friend on this phone. */
  function chooseOpponent(back?: () => void) {
    card('New match', 'Who are you playing?', [
      ...(back ? [{ label: 'Cancel', run: back }] : []),
      { label: 'Two players, one phone', run: () => startMatch('hotseat') },
      { label: `Play ${FRIENDS.bot.name} (level ${botLevel()})`, run: () => startMatch('bot') },
    ]);
  }

  /* ---------- The match list ---------- */

  /** Friends' first screen: every saved match, the ones waiting on you first. */
  function showList() {
    closeCard();
    busy = false;
    selection = [];
    current = { ...current, id: '' }; // no match open: anything still playing out stops
    screen.classList.add('fr-listing');
    host.wordFormed('');
    const list = listMatches();
    const box = $('fr-matches');
    box.innerHTML = list.length ? '' : '<li class="fr-empty">No matches yet. Start one!</li>';
    for (const s of list) {
      const m = s.match;
      const { label, yourMove } = statusOf(s);
      const who = s.kind === 'bot' ? `${FRIENDS.bot.name} · level ${m.bot?.level ?? 1}` : 'Two players';
      const hp = s.kind === 'bot' ? `${goatName()} ${m.hp[0]} · ${FRIENDS.bot.name} ${m.hp[1]}` : `P1 ${m.hp[0]} · P2 ${m.hp[1]}`;
      const li = document.createElement('li');
      li.className = `fr-row${yourMove ? ' your-move' : ''}`;
      li.innerHTML =
        `<button class="fr-row-open" type="button"><span class="fr-row-who">${escape(who)}</span>` +
        `<span class="fr-row-status">${escape(label)}</span><span class="fr-row-detail">Round ${m.round + (m.winner === undefined ? 1 : 0)} · ${escape(hp)}</span></button>` +
        (m.winner !== undefined ? `<button class="btn fr-row-delete" type="button" aria-label="Delete this match">✕</button>` : '');
      li.querySelector('.fr-row-open')!.addEventListener('click', () => openMatch(s));
      li.querySelector('.fr-row-delete')?.addEventListener('click', () => {
        removeMatch(s.id);
        showList();
      });
      box.appendChild(li);
    }
    if (!list.length) chooseOpponent();
    else box.querySelector<HTMLElement>('.fr-row-open')?.focus();
  }

  $('fr-new').addEventListener('click', () => chooseOpponent(closeCard));
  $('fr-list-home').addEventListener('click', goHome);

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
    current = { ...current, id: '' };
    screen.hidden = true;
    host.home();
  }

  function openMenu() {
    if (busy) return;
    const m = match();
    const n = names();
    const playing = m.winner === undefined;
    card('Menu', playing ? `Round ${m.round + 1}. ${n[0]} ${m.hp[0]}, ${n[1]} ${m.hp[1]}.` : 'This match is over.', [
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
      { label: 'New match', run: () => chooseOpponent(openMenu) },
      {
        label: 'Delete this match',
        run: () =>
          card('Delete this match?', 'It will be gone for good.', [
            { label: 'Cancel', run: openMenu },
            {
              label: 'Delete',
              run: () => {
                removeMatch(current.id);
                showList();
              },
            },
          ]),
      },
      { label: 'Go home', run: goHome },
      { label: 'All matches', run: showList },
      { label: 'Keep playing', run: closeCard },
    ]);
  }

  function swap() {
    const swapped = vsBot() ? 'You' : names()[match().seat];
    selection = [];
    const created = swapLetters(match());
    store();
    renderStatus();
    renderBoard(new Set(created.map((t) => t.id)));
    host.boardDropped();
    say(pickLine());
    const again = vsBot() ? 'The round starts again.' : `The round starts again: ${names()[0]} picks first.`;
    card('New letters', `${swapped} swapped the letters. ${again}`, [{ label: vsBot() ? 'OK' : "I'm ready", run: closeCard }]);
  }

  $('fr-attack').addEventListener('click', () => void lockInWord());
  $('fr-menu-open').innerHTML = inlineSvg(gearSvg);
  $('fr-menu-open').addEventListener('click', openMenu);
  window.addEventListener('keydown', (e) => {
    if (screen.hidden || busy || screen.classList.contains('fr-listing')) return;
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
      const p = tileForLetter(match().board, k === 'q' ? 'qu' : k, match().seat, selection);
      if (p) pick(p);
    }
  });

  return {
    /** Show the screen at the match list. */
    open() {
      screen.hidden = false;
      showList();
    },
    isOpen: () => !screen.hidden,
  };
}
