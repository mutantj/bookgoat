# Friends mode: plan

A new mode where you battle a friend instead of an enemy. It plays like Adventure, but the other goat is a real person, and you each play your word for a round whenever you open the game. This is a plan, not a finished design: the numbers and some choices are open (see the end).

## How a match plays

- **Starting:** tap **Friends → New match**. You get a 4-character code like `K7QM` and a link with the code in it. Send either to your friend.
- **Joining:** your friend taps **Friends → Join** and types the code, or opens the link. The match starts.
- **Names:** each player shows as 3 initials, the same as the leaderboard (with the same blocklist).
- **Rounds:** each round, both players spell a word from the same board, and neither sees the other's until both are in. The word worth more points wins the round, and the other player loses the difference in health (HORSE for 8 against CAT for 3 takes 5). If the words are worth the same, nobody loses health. The same word can still do damage when one player's gem makes their copy worth more. The first goat to reach 0 health loses.
- **One shared board:** a 4×4 board, Adventure-style: pick any tiles, and the columns drop. After a round, every tile either word used leaves (a tile both words used leaves once) and new ones drop in. Both players see the whole board all the time, so part of the game is guessing what your friend will go for.
- **Points:** the Adventure damage formula: letter values × length multiplier × your own gems. There are no enemy powers. Each player starts with 20 health.
- **Gems belong to their maker:** every word of 5+ letters leaves a gem among the new tiles, win or lose, and that gem is yours. Gems are made after the words are compared, so a new gem only counts from the next round. It has a ring in your colour (the same tint as your goat). Only you get its bonus. Your friend can still use it, but only as a plain letter: they get no bonus, and your gem is gone. So every gem is a choice. Do you cash it in now, or save it for a bigger word and risk your friend breaking it?
- **Artifacts** (added in step 4, not in the first version): each player chooses one artifact when the match starts. The player who starts the match chooses when making it, and the friend chooses when joining. The choices come from Adventure's artifacts:
  - **Golden Troll Horn:** your next word does ×2 damage.
  - **Swamp Shield:** your friend's next word does 5 less damage to you.
  - **Stone Hammer:** smash a tile on the board and get a new one before you pick your word. On the shared board it can also smash your friend's gem.

  Each player sees both artifacts in the match. Using one works as in Adventure: tap it, then play. How they recharge in a match is an open question.
- **What you see after a round:** both words, their points, and who lost how much health. Online, you see this when you open the game after your friend has played their word.
- **Finding your turn:** the Friends screen lists your matches, marked **Your turn**, **Waiting** or **Finished**. The home screen's Friends button shows a badge when a match is waiting on you. There are no push notifications; you can nudge a friend by sending the link again.
- **Timeouts:** a code nobody joins expires after 3 days. A match with no move for 7 days ends, and the player who didn't move loses.
- **Resigning:** you can resign from the match menu.

## The code

- 4 characters from an alphabet without look-alikes (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`: no 0/O, 1/I/L). That's about 920,000 codes, plenty because only matches that are still running hold one. A finished or expired match frees its code.
- The link is `https://mutantj.github.io/bookgoat/#join=K7QM`. Opening it goes straight to the join screen with the code filled in.
- Typed codes are case-insensitive, and a space or dash is ignored.

## No accounts: how the server knows who you are

- On first use, the device makes a random secret player token and keeps it in `localStorage`. Every request about a match sends it.
- The server stores a hash of each seat's token, so a match can only be played from the two devices in it.
- **Catch:** clearing the browser's data, or switching phones, loses your matches. That's fine for a first version; a "move to another device" code could come later.

## Server (the existing Cloudflare Worker in `server/`)

Friends goes in the same Worker and D1 database as the leaderboard: one service, one deploy, and the game already knows its address (`VITE_LEADERBOARD_URL`).

**A match is a seed plus a list of moves.** The shared board is rebuilt from the seed by replaying every round in order, so the server never stores the board. The same goes for the game when it resumes, and a move can be checked by replaying it. Each gem on the rebuilt board records the seat that made it. **Rounds online:** a round needs both words before anything is shown, so the server keeps the first word hidden until the second one arrives, then settles the round. The `moves` table below keeps one row per word, and a round is settled when both of its rows are in.

**Tables** (added to `server/schema.sql`):
```sql
CREATE TABLE matches (
  code TEXT PRIMARY KEY,             -- K7QM, while the match is open or running
  seed INTEGER NOT NULL,
  status TEXT NOT NULL,              -- waiting | playing | finished
  round INTEGER NOT NULL DEFAULT 0,  -- rounds settled so far
  p1_name TEXT NOT NULL, p1_token TEXT NOT NULL, p1_hp INTEGER NOT NULL,
  p2_name TEXT, p2_token TEXT, p2_hp INTEGER,
  p1_artifact TEXT, p2_artifact TEXT, -- from step 4: the artifact each player chose
  winner INTEGER,                    -- 1 or 2 when finished
  version TEXT NOT NULL,             -- game version that made it, for rule changes
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE moves (
  code TEXT NOT NULL, round INTEGER NOT NULL, seat INTEGER NOT NULL,
  word TEXT NOT NULL, tiles TEXT NOT NULL,   -- JSON list of board positions used
  damage INTEGER NOT NULL,
  used TEXT,                         -- from step 4: artifacts used this round, e.g. the horn, or the hammer and its tile
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (code, round, seat)    -- one word per player per round; hidden from the other until both are in
);
```
Finished matches move their code to an archive key (e.g. `K7QM-2611180915`), so the 4-character code can be used again.

**Endpoints:**
| Request | What it does |
|---|---|
| `POST /matches` `{ name, token }` | New match: picks a free code and a seed. Returns the match. From step 4 it also takes `artifact`. |
| `POST /matches/:code/join` `{ name, token }` | Takes seat 2 and starts the match. From step 4 it also takes `artifact`. |
| `POST /matches/:code` `{ token }` | The match and its moves, for a player in it. |
| `POST /matches/mine` `{ token }` | Your matches, with whose turn it is (for the list and the badge). |
| `POST /matches/:code/moves` `{ token, round, word, tiles }` | Plays your word for this round. `round` must match the server's, and each player gets one word a round, so a double tap or a second device can't play twice. The second word in settles the round. Returns the new state. |
| `POST /matches/:code/resign` `{ token }` | Resign. |

These are POSTs so the token stays out of URLs and logs. Rate limits work like the score posts.

**Checking moves**, in two steps:
1. **First version:** the server checks the shape: you haven't played this round yet, the word is 3–16 letters, the tile positions are on the board, and the damage is under a cap. It trusts the damage the game sends. Good enough between friends.
2. **Later:** the server replays the move. It rebuilds the board from the seed and all the earlier moves, checks the tiles spell the word and that the word is in the dictionary, and works out the damage itself. This needs the board, random and damage code shared with the Worker (it can import from `src/`). It also needs the word list in the Worker: about 1.7 MB, roughly 0.5 MB compressed, under the free plan's 3 MB limit.

The client should still compute damage the same way, so the first version and the later one agree. Artifacts must be recorded in the moves too: the horn and shield change damage, and a hammer smash changes the board, so replaying a board needs every smash in order. Damage counts a gem's bonus only when the gem belongs to the player using it.

## Client

- **Folder:** `src/friends/`, loaded like Adventure: behind a feature flag (`__FEATURE_FRIENDS__` from `VITE_FEATURE_FRIENDS`, off by default until it's ready) and with a dynamic `import()`, so a build without it carries none of its code.
  - `friends.ts`: the screens.
  - `rules.ts`: rebuild a board from a seed and moves.
  - `tuning.ts`: health and damage numbers.
  - `api.ts`: talks to the Worker.
- **Shared pieces:** the board rules (`src/adventure/rules.ts`: `makeBoard`, `refill`, `tilesFor`, `damageFor`) and letter values carry straight over. The battle screen itself is all in `adventure.ts`. The plan is to pull the board, word bar and health bars into a shared piece both modes use, instead of copying them.
- **The rival goat:** a second Rapunzel, facing left and tinted a different colour, with the friend's initials over the health bar.
- **Gem owners:** a gem tile needs an owner (the seat that made it), and the board draws a ring in that player's colour. Adventure's tiles have no owner, so this is a new field that Adventure leaves empty.
- **Seeded board:** the board must come only from the seed and the moves, never `Math.random()`. Adventure's `TileFactory` already takes an `Rng`, so this is mostly a matter of not mixing in other randomness (the gem placement uses the same `rng`).
- **Offline:** a turn needs the network. If posting fails, the word stays in the word bar with a "Couldn't send, try again" message. The match list shows what it last knew.

## Steps

1. **Hot-seat prototype, no server.** Two players on one phone, passing it back and forth, to tune health and damage and to build the shared battle screen. It's cheap, playable on day one, and everything after it reuses it.
   - **Built:** `src/friends/` behind `__FEATURE_FRIENDS__` (off by default; `VITE_FEATURE_FRIENDS=on` turns it on). A 4×4 shared board and 20 health each. Each round Player 1 picks a word and passes the phone, then Player 2 picks one; the higher score wins the difference. Gems are made after the comparison, and only their maker gets the bonus. **Swap letters** in the menu starts a round again with new letters, for a stuck board. The match is saved after every word. The numbers are in `src/friends/tuning.ts`.
   - **Several matches:** Friends opens on a list of saved matches (`src/friends/save.ts`, `bookgoat.friends.matches.v1`), with the ones waiting on you first, then the latest played. **New match** asks who you're playing. Tap a match to carry on, and delete a finished one with its ✕ (a running one from its menu). Up to 20 are kept; a new one past that drops the oldest finished match. The first version's single save moves into the list. Online matches will join the same list, so you can play one while another waits on a friend.
   - **Playing the bot:** "Play Bot" puts a bot in Player 2's seat (`src/friends/bot.ts`). You lock in first, and the bot picks its word from the board without seeing yours, then spells it into the word bar so you can watch. It plays like someone learning words:
     - **Its vocabulary** is `src/data/botwords.txt`, built by `npm run bot-words` (`scripts/make-botwords.mjs`) from the SCOWL word-frequency lists in sections from everyday words (size 10) to rare ones (size 50). The words must also be in ENABLE, and a blocklist (`scripts/blocklist.mjs`) keeps rude or grim words out.
     - **Its steps** (`FRIENDS.bot.steps` in `tuning.ts`) set the longest word it plays, the sections it knows, and how many of its best words it picks from at random. The first step plays everyday 3-letter words; the last plays up to 8 letters from every section, always its best.
     - **Within a match** it moves up a step every 2 rounds.
     - **Across matches** it has 5 levels (`bookgoat.friends.bot.v1`). A match at level L starts at step L. Beat it and the next match is a level harder. Losing keeps the level, and each match keeps the level it started at.
     - It uses its own gems first and breaks yours only when it has to. Its random pick is seeded from the match, so it never changes how the board refills. If it knows no word the board can spell, it reaches for rarer words, then longer ones, and if there's still nothing, it swaps the letters.
     - Its goat is built from the goat creator's parts (`FRIENDS.bot.look`), so it never looks like yours.
   - **Not yet:** the battle screen is still separate from Adventure's. Friends has its own `friends.ts` and reuses Adventure's rules and CSS. Pulling a shared piece out of both can wait until the Friends layout settles. Artifacts come in step 4.
2. **Server:** the tables, codes, tokens and endpoints, with tests. Run it locally with `npm run dev` in `server/`.
3. **Online client:** the Friends screen (match list, New match, Join, the `#join=` link), playing a turn, refreshing when the screen opens, and the home badge.
4. **Artifacts:** choose one when making or joining a match, show both players' choices, use them on your turn, and record them in the moves. This can be tried in the hot-seat version first.
5. **Move checking on the server** (step 2 of "Checking moves"), including artifacts.
6. **Later:** rematch with one tap, arena powers, push notifications, a permanent per-player code with a friends list, and moving matches to a new device.

## Open questions

- **Which artifacts can you choose:** all three, or only the ones you've won in Adventure? Only the won ones rewards playing Adventure, but someone new to the game would have nothing to pick (and Adventure can be turned off with its feature flag).
- **How do artifacts recharge in a match?** Adventure's rules are per battle (the shield and hammer once a battle), and a match is one long battle. Options: once per match, or again every few turns.
- **Can you change your artifact** for a rematch, or between matches only?

- **Health and damage:** a round's damage is the gap between two words, often 1–8, so 20 health is several rounds. Is that the right length?
- **Ties:** a round where both words are worth the same does nothing. Should a tie do something, such as both players taking 1?
- **If breaking gems feels too easy:** a gem could be locked for its first 2 rounds (your friend can't use it at all), then usable as a plain letter. This is a fallback if the hot-seat prototype shows gems never survive. Locking gems for good was ruled out because they would clog the board.
- **What happens when the board hits a dead end?** Adventure leans new tiles toward vowels, so it's rare, but a "swap 3 tiles, skip your attack" move would cover it.
