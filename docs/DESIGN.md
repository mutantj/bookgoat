# Bookgoat design

A browser word game in the spirit of Bookworm, starring Rapunzel, an original goat with a long golden braid. It plays in portrait on a phone first, and works on desktop too. The live site is https://mutantj.github.io/bookgoat/.

There are three modes: **Classic**, **Blitz** and **Adventure**. Adventure is behind a feature flag. Every number worth tuning lives in one file per area: `src/engine/rules.ts` for Classic and Blitz, `src/adventure/tuning.ts` for Adventure (including every enemy's health, hit and power numbers).

## Classic

- The board has 7 columns and 8 rows. Odd columns sit half a tile lower, so each tile touches up to six others.
- Drag across touching letters, or tap them one by one, to spell a word of 3+ letters. Tap the last letter again, or press **Feed**, to feed it to Rapunzel. The tiles fly into her mouth, and new tiles fall in from the top.
- **Scoring:** letter values × a length multiplier × gem multipliers, × 10. Letter values are whole numbers, and rare letters are worth more: B C F H M P 3, V W Y 4, J K 6, X Z Qu 7, the rest 1. Adventure and Friends use the same values. **Qu** is one tile that counts as two letters.
- **Gems:** long words leave a gem tile in the refill: green at 6 letters, gold at 7, sapphire at 8, diamond at 9, crystal at 10+. Using a gem multiplies that word's score.
- **Fire:** short words (3 to 5 letters) can start a burning tile, and so does **Scramble**. Each turn, every fire burns the tile beneath it and drops a row. This starts on the very next turn after the fire appears.
  - Using a burning tile in a word puts it out.
  - If a fire is on the bottom row with nothing left to burn, the game ends.
  - Fires get more likely as the level goes up, and the board can hold 1 fire plus 1 more every 3 levels.
- **Levels:** fill the hay bar to reach the next level; the target grows each level. Each level has a **bonus word** worth extra points.
- The game is saved after every word, so Classic can be continued later. High scores are kept on the device.
- **One screen, like Adventure:** the top bar has the score (and Blitz's clock) with a gear button at the end, and the level, its points and the hay bar in a row under it. Its menu shows the game's longest word, best word, words played and recent words, then **How to play**, **Leaderboard** (when the online boards are on), **New game**, **Go home** and **Keep playing**. Cards opened from the menu go back to it.

## Blitz

The same board and rules against a one-minute clock, after a 3-2-1 countdown. Settings are in `BLITZ` in `src/modes/blitz.ts`.

- Reaching a level adds 10 seconds × the new level number.
- Gems come 2 letters sooner (a 4-letter word earns green).
- Only 3-letter words can start a fire.
- **Gem blasts:** a gem used in a word explodes and destroys the tiles around it. Blasted tiles score their letter values, gems caught in a blast explode too, and blasts put out fires. Green and gold reach 1 step, sapphire and diamond 2, crystal 3. Classic gems don't explode.
- A round is never saved.
- Opening the menu pauses the clock, and the board's letters (and the word being spelled) are hidden until she goes back to the game, so pausing can't be used to hunt for words. The gear does nothing during the 3-2-1 countdown.

## Online leaderboards

- There's one board each for Classic and Blitz, showing the top 10. There are no accounts: a score is 3 initials (A–Z), the score, the level and the best word.
- The service is a Cloudflare Worker with a D1 database, in `server/` (see `server/README.md`). The game finds it through the `VITE_LEADERBOARD_URL` build setting. Without that setting, the leaderboard is hidden and only local scores show.
- **Game over** shows the online top 10 straight away. A score that makes it is slotted in at its place, highlighted, with a box for initials. **Post** sits in the bottom row with Home and Play again, and stays disabled until 3 letters are typed.
- **Offline**, scores wait in a queue on the device (up to 10) and post when the game is back online. The game remembers each board's 10th-place score so it can tell, offline, whether a score would qualify.
- The service checks initials (3 letters, plus a short blocklist), board names and a score cap per board, and rate-limits posts. It doesn't check that scores are real; replaying games on the server is a possible later fix.

## Adventure (feature flag `VITE_FEATURE_ADVENTURE`, on by default)

Rapunzel fights enemies above a 4×4 board, on one portrait screen.

**Screen layout, top to bottom:**
- the top bar: the stage label and name, the battle chip, the menu (gear) button top right, and both health bars;
- the arena: Rapunzel facing the enemy, with a speech bubble;
- the word bar: the picked tiles, with the damage working underneath;
- three artifact slots, the board with **Attack!** centred under it, and an enemy notes panel (next hit and powers). The slots and the notes run the full height, down past the board.

**The board is not like Classic's:**
- Tap tiles **anywhere**, in any order; they don't have to touch. Each tapped tile moves up into the word bar and leaves an empty slot.
- Tap a tile in the word bar to return it and every tile after it.
- When you attack, the used tiles are gone for good: the columns fall and new tiles drop in on top. The only thing Adventure shares with Classic is the dictionary (plus the tile, random and goat helpers).

**Battle:**
- Every word is an attack. Damage is letter values × a length multiplier × gem multipliers × any artifact boost, and then the enemy's powers change it. The enemy hits back after every word.
- There's no Scramble in Adventure. New tiles lean toward vowels, so the board should always have a word.
- A word of 5+ letters leaves a gem in the refill.
- **Overkill:** damage past an enemy's last point of health heals Rapunzel, up to full health (`overkillHeal` in tuning). A glowing "+N" arcs from the enemy into her. This is the only healing.
- Health carries from one battle to the next within a stage. Losing restarts that battle with the health and artifacts she had when it began.

**Difficulty (`DIFFICULTY` in `tuning.ts`):** a new run (the first time, **Restart game**, or **Play again** after winning) asks for Easy, Medium or Hard. Only Easy is open at first: Medium unlocks by winning the adventure on Easy, and Hard by winning on Medium. Locked ones show a 🔒 and say what unlocks them, won ones say "Won!", and the hardest open one is highlighted. The difficulties won are kept for good on the device (`bookgoat.adventure.beaten.v1`). Easy is `TUNING.enemies` as it is and starts with the Hay Dummy tutorial. Medium and Hard skip the dummy (the Tower Road, labelled Prologue instead of Tutorial, starts at the Moss Troll) and multiply every enemy's health and hit (×1.25 and ×1.5 to start with, rounded). On Hard every Murky Swamp (Chapter 1) enemy also has the Swamp Hag's **Shield** on top of its own powers (`extraPowers`); the Swamp Hag, who has one already, doesn't get a second. Likewise every Stone Pass (Chapter 2) enemy has the Stone Giant's **Bash** (Smash), and the Giant keeps just his own. Letter values are the same on every difficulty. Each difficulty can also override single enemies' numbers or powers. On every difficulty (`carryGems`), the gem tiles left on the board when she wins a fight stay in their places, letters and all, for the next fight, into the next chapter too (on Easy, from the tutorial dummy into the first troll as well; **Skip tutorial** starts with none). A carried gem whose letter the new enemy hexes or freezes gets a fresh letter. A retry or Restart chapter brings back the gems she had when that battle or chapter began; Play again starts fresh. The run's difficulty is saved with it (older saves are Easy) and shown in the menu; Restart chapter keeps it.

**Stages (`STAGES` in `enemies.ts`):**

| Stage | Label | Rapunzel starts at | Enemies (health) | Clearing it |
|---|---|---|---|---|
| The Tower Road | Tutorial | 30/30 | Hay Dummy (30), Moss Troll (24), Frost Troll (30), Ember Troll (38) | wins the Golden Troll Horn |
| The Murky Swamp | Chapter 1 | whatever the Tower Road left her | Mire Toad (40), Bog Lurker (52), Swamp Hag (66) | wins the Swamp Shield |
| The Stone Pass | Chapter 2 | whatever the swamp left her | Pebble Golem (50), Boulder Brute (62), Stone Giant (80) | wins the Stone Hammer |
| The Troll King's Lair | Final battle | 30/30 | Troll King (100), the boss | wins the adventure (and unlocks the next difficulty); Play again picks a difficulty for a new run |

- **Tutorial:** the Hay Dummy is a scripted lesson (`tutorial.ts`) with a fixed board and fixed refills: spell CAT, HORSE, then GOAT using the gem, then any word. The dummy can't drop below 1 health until the steps are done. **Skip tutorial** jumps to the first troll.
- Each enemy has powers that change damage or hits, e.g. "words with an S do 2 less damage" or "every third hit does double". The powers are listed in the notes panel.
- The kinds of power, and every enemy's numbers, are set in `TUNING.enemies`: short words, a marked letter, no gem, every nth hit, enraged below some health, ramp up, **shield** and **smash**.
- **Shield** (the Swamp Hag): up for Rapunzel's first word and every third word after; that word does 5 less damage. While it's up, the shield part of the enemy's drawing pulses bright white (the `adv-guard` group: the bog beast's lily pad, or the lily pad the Troll King holds); a drawing without one pulses all over. The notes panel says "up now"; the damage line under the word names it.
- **Smash** (the Stone Giant's Bash): every second hit also smashes a random tile, gems included, into **rubble** (`art/rubble.svg`): grey stone with no letter that can't be used in a word or typed. Rubble falls with its column, and only the Stone Hammer clears it. At most 6 rubble tiles at once. A new battle starts with a fresh board.
- A power can **mark** the letters it affects (`marks` on the power), shown on the board and in the word bar. A **hex** is light red with a small ✶ (the Swamp Hag hexes E). **Frost** is icy teal with a ❄ (the Frost Troll freezes S); its teal is kept clear of the sapphire and diamond gem blues. A gem is never placed on a marked letter.
- Each stage has its own scenery (`data-biome` on the screen: `mountain`, `swamp`, `peaks` or `lair`). A stage with `carryHp` starts Rapunzel with the health she ended the previous stage on.
- **The final boss:** the Troll King (`art/trollking.svg`, a placeholder, holding a lily pad shield) has one power from the last enemy of each chapter: the Ember Troll's Thick skin (hexed O), the Swamp Hag's Shield and the Stone Giant's Bash. Whenever his fight starts fresh (arriving, a retry, Restart chapter), an **A boss approaches!** card shows him with his taunt and every power; resuming a fight under way skips it. The battle chip says "Boss", and his lair has its own dark purple scenery (`lair`).
- **Best word:** each chapter's cleared card shows the chapter's best word, and the final **The adventure is won!** card the best word of the whole game. "Best" is the most damage done (horn and enemy powers included; the tutorial dummy doesn't count, and a tie keeps the earlier word). The word is drawn as the tiles that were played, gems in their colours, with a small icon for each artifact that boosted it (the horn), and its damage. A retry forgets words from the lost fight, and Restart chapter those from the chapter; both are saved with the run.
- Clearing a stage that awards an artifact shows the cleared card, then an **Artifact discovered!** card: the artifact drawn large, its name, its power and how it charges.

**Artifacts (`artifacts.ts`, numbers in `tuning.ts`):**
- Rapunzel has 3 slots, which start as empty dashed holders. Artifacts are kept for good, across runs.
- Tap a charged artifact to switch it on; tap it again to put it away unused. Charge shows as dots on the slot, and a charged artifact glows. Switched-on artifacts show beside Rapunzel's name.
- **Golden Troll Horn** (Tower Road): the next word does ×2 damage. Recharges after 2 words of 6+ letters.
- **Swamp Shield** (Murky Swamp): the enemy's next hit does 5 less damage. Charged at the start of every battle.
- **Stone Hammer** (Stone Pass): tap it, then a tile, and the tile breaks; its column drops and a new tile falls in. It doesn't use a turn and won't break gems. Charged at the start of every battle.
- The old consumable power-ups (apple, hay bale, braid) were removed in favour of artifacts.

**Menu:** the gear button in the top bar opens a menu: **Restart chapter** (back to the first battle of the current stage, with the health and artifacts she arrived with; an artifact won by clearing that stage, when replaying it, is taken away until she clears it again), **Restart game** (back to the Tower Road tutorial, losing all progress and artifacts), **Go home** and **Keep playing**. Both restarts ask for confirmation. On the dev server only (`npm run dev`, never in a build), the menu also has **Skip to boss (debug)**: the final boss at full health with all three artifacts, charged.

**Saving (`save.ts`):** the run is saved after every turn: the stage, battle, health, board, tutorial step and artifacts. Reopening Adventure carries on. Closing on a victory card resumes at the next battle, and closing after a loss resumes at the start of the lost battle.

**Art:** the enemy drawings are placeholders. The Moss and Frost Trolls share `art/troll.svg` and swamp enemies share `art/bogbeast.svg` and the stone people share `art/stonefolk.svg`, each tinted with a CSS hue. The Ember Troll has its own drawing, `art/embertroll.svg`, with gold horns; the Golden Troll Horn (`art/goldenhorn.svg`) is one of them. The other artifacts are `art/shield.svg` and `art/hammer.svg`.

## Goat creator (feature flag `VITE_FEATURE_CREATOR`, off by default)

Players make their own goat, and it replaces Rapunzel everywhere: on the home screen and in Classic, Blitz, Adventure and Friends. In Friends, the second seat's goat keeps its colour shift, so the two seats still look different. Rapunzel is the starting look.

- **Opening it:** tap the goat on the home screen, or press **Customise your goat** under the mode buttons.
- **Choices:** horns, eyes, mouth, ears, hair, fur colour, one extra (a hat, glasses and so on) and a voice. Each choice is a tile showing a little goat wearing it. Eye and mouth tiles zoom in on that part.
- **Voice:** High, Normal (Rapunzel's) or Low. A voice plays her lines faster and higher, or slower and deeper (`VOICES` in `src/ui/look.ts`: 1.25×, 1× and 0.8×), and her jaw keeps in step. Picking a voice, or tapping the chosen one again, makes the big goat say the greeting in it. Every line a goat says is in its own voice, so in Friends the bot (High) sounds different from you.
- **Cost:** every part is free from the start. Nothing to unlock.
- **Name:** up to 12 characters. An empty name means Rapunzel. The name replaces "Rapunzel" in the game's text: the Feed button, the word list, the help screen, the end-of-game summary and Adventure's health bar and messages. The voice lines and app icons stay Rapunzel's.
- **Buttons:** **Surprise me** picks random parts, fur and voice (the name stays). **Reset to Rapunzel** puts everything back, name included. **Done** returns home.
- **Saving:** every pick is saved straight away (`bookgoat.goat.look.v1`, in `src/ui/look.ts`). A part that no longer exists falls back to Rapunzel's.

**Art:** each choice is an SVG in `art/goat/<slot>/`, and a new file shows up in the creator by itself. `replacegraphics.md` explains layers, the animated parts and fur colours. The code is `src/ui/goatParts.ts` (stacking the parts) and `src/creator/` (the screen).

## Look and sound

- The palette is night teal with marigold, birch-wood tiles and gem colours. The goat is put together from SVG parts in `art/goat/` (Rapunzel's by default) with animated parts; see `replacegraphics.md` for how to redraw her.
- Sounds are in `audio/export/*.wav`, made in Audacity (`.aup3` project files are not committed):

| Sound | When it plays |
|---|---|
| `welcometobookgoat` | the greeting on the home screen; her jaw follows its loudness |
| `tileselect` | picking a tile |
| `word_power` | the selection becomes a valid word; pitched up a semitone per letter past 3 (up to +9) |
| `gemspawn` | a gem appears; a semitone higher for each better gem |
| `boardreset` | a new board drops in, and Scramble (Classic and Blitz) |
| `good` / `prettygood` | Rapunzel's praise when the selection becomes a valid 6-letter word (one of the two at random) |
| `nice` | praise for a valid 7-letter word |
| `excellent` | praise for a valid 8+ letter word |

All sounds are evened out to the same loudness (−18 LUFS) by `npm run normalize-audio` (`scripts/normalize-audio.mjs`, using ffmpeg). A limiter trims up to 6 dB off sharp peaks, so very spiky sounds (like "excellent") end up a little quieter than the rest. The tile click is left at the volume it was exported at (`KEEP_AS_EXPORTED` in the script). Finished files are fingerprinted in `audio/export/normalized.json`, so reruns only touch new exports.

Voice lines move Rapunzel's jaw with the sound. `npm run lipsync` (`scripts/make-lipsync.mjs`) reads each voice line's WAV and saves its jaw positions, 30 a second, as `audio/export/<name>.jaw.json`. `lipSync` in `src/ui/voice.ts` plays them back in time with the clip. The praise lines play in every mode, from whichever Rapunzel is on screen. A line that's still playing is never cut off: if the next long word comes too soon, its line is skipped. The word lengths are `PRAISE` in `src/main.ts`.

## Ideas not built yet

- Real enemy art (the stone people especially look alike: grey doesn't tint well), a real drawing for the Troll King, and more chapters before the boss.
- Server-side score checking, and daily boards (scores are already stored per board id, so a daily board is just a new id).
- Whether "Play again" after the Tower Road should skip the dummy once the horn is owned.
