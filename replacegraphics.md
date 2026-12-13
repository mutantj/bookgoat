# Redrawing the goat

The goat is built from parts. Each part is a vector drawing in `art/goat/`, and the game stacks the chosen parts into one goat, in the goat creator and everywhere else. Rapunzel is the starting set of parts.

| Folder | What's in it | Rapunzel's |
|---|---|---|
| `art/goat/base.svg` | the head, cheeks, muzzle and sweat drop; every goat has these | |
| `art/goat/horns/` | one file per choice of horns | `curled.svg` |
| `art/goat/eyes/` | eyes | `bright.svg` |
| `art/goat/mouth/` | mouth and chin | `smile.svg` |
| `art/goat/ears/` | ears | `floppy.svg` |
| `art/goat/hair/` | hair | `braid.svg` |
| `art/goat/accessory/` | the "Extras" tab: hats, glasses and so on | `none.svg` |

`art/rapunzel.svg` is Rapunzel as one drawing. The game no longer uses it, but `scripts/make-icons.mjs` still builds the app icons from it.

## Which program

**Inkscape** (free, on the Steam Deck's Discover store). It draws vector graphics, so the goat stays sharp at any size, and it keeps her animations: chewing, talking, the open mouth, blinking, the ear twitch and the worried sweat drop.

## Changing a part, or adding a new one

1. Open the part in Inkscape (**File → Open**). For a new choice, copy one from the same folder and rename it. The file name is its id, so use lowercase letters, like `curly.svg`.
2. Every part uses the same canvas (`viewBox="0 0 124 116"`), so it lines up with the head. Open `art/goat/base.svg` too if you want to see where the head is.
3. Draw inside the part's layer groups (see below).
4. Set the name players see: select the outer `<svg>` in the XML Editor (**Ctrl+Shift+X**) and change its `data-label`, for example `Curly`.
5. Save with **File → Save As → Plain SVG**.
6. A new file shows up in the creator by itself. Nothing in the code needs to change.

## Layers: what goes in front of what

Each part draws inside one or more groups with a `data-layer` attribute. The game stacks these from back to front:

`behind` → `neck` → `horns` → `ears` → `head` → `fringe` → `eyes` → `muzzle` → `mouth` → `face` → `hat` → `sweat`

A part can use more than one layer. The golden braid has a `behind` group (the braid, which hangs behind the head) and a `fringe` group (the fringe, over the top of the head). The bell collar is in `neck`, so the head hides all of it but the bit below her chin. Glasses are in `face`, and hats are in `hat`.

Anything outside a `data-layer` group isn't drawn. Groups can sit inside an Inkscape layer, but don't move the Inkscape layer itself: the game doesn't carry that move over.

## Naming the moving parts

The game finds each moving part by its class. To set one, select the part, open the XML Editor (**Ctrl+Shift+X**) and add an attribute called `class`. Every choice in a folder needs the same classes as the one you copied.

| Class | In | What it is | What it does |
|---|---|---|---|
| `jaw` | mouth | mouth and chin, as one group | wobbles when she chews or talks, drops when she opens wide. A beard goes inside it, so it moves too |
| `mouth` | mouth | the open mouth (dark inside, pink tongue), behind the jaw | appears when tiles fly at her; the tiles aim for it |
| `talk-hide` | mouth, optional | lip extras inside the jaw, like a tongue poking out or a grin's teeth | hidden while she talks or opens wide, so they don't slide down onto her chin. Put a plain lip under a grin so she still has one (see `grin.svg`) |
| `teeth` | mouth, optional | teeth that hang from the upper lip, outside the jaw | jump to the top edge of the open mouth when she talks or opens wide, hidden while it opens or closes |
| `top-lip` | mouth, optional | a top lip the teeth hang from, outside the jaw | only shown while her mouth is shut; slides down into place with the teeth as her mouth shuts |
| `lid` | eyes | one closed eyelid per eye | hidden, briefly shown so she blinks |
| `pupil` | eyes | one per eye | shrinks when she's worried |
| `ear-l` | ears | the left ear, as a group | twitches now and then |
| `sweat` | base | a sweat drop | only shown when she's in trouble |

Teeth that hang from the upper lip, like `buck.svg`'s, go in their own group with class `teeth`, after the jaw instead of inside it. When she opens her mouth, the game moves them up 3.1 units to the top edge of the open mouth, hiding them while it opens or closes, so draw them with their tops at y=83.6 like the buck teeth, or ask Claude to change the lift.

The tests (`npx vitest run`) check every choice still has one `jaw`, one `mouth`, two `lid`, two `pupil`, one `ear-l` and one `sweat`.

## Fur colour

Shapes in the goat's fur take the colour picked in the creator. Give them one of these classes (a shape can have two, like `class="fur fur-line"`):

| Class | Colours its | Used for |
|---|---|---|
| `fur` | fill | the head |
| `fur-shade` | fill | ears, eyelids |
| `fur-line` | outline | the head's, the ears' and the chin's outlines |
| `muzzle` / `muzzle-line` | fill / outline | the muzzle |
| `chin` | fill | the chin, the beard |

Draw them in Rapunzel's cream. The game swaps in the chosen colour. The colours themselves are `FUR` in `src/ui/goatParts.ts`.

## Things that will look wrong in Inkscape

The eyelids are drawn closed and the open mouth and sweat drop are showing. The game hides them until they're needed, so in Inkscape her eyes look shut and her mouth looks open.

To work with her eyes open, use **Object → Layers and Objects** and click the eye icon next to the eyelids, the sweat drop and the open mouth to hide them.

**Turn them back on before you save.** If they're hidden when you save, they stay hidden in the game, and she'll never blink or open her mouth.

## Things to tell Claude about

The jaw and the ear swing around fixed points set in `src/style.css`, in the canvas's own units:

- the jaw pivots at `60px 78px`
- the left ear pivots at `38px 44px`

If a new mouth or ear needs a different pivot, ask Claude.

In the creator, the eye and mouth tiles zoom in on that part (`ZOOM` in `src/creator/creator.ts`). If you draw eyes or mouths well outside where Rapunzel's are, ask Claude to widen the zoom.

Gradients, masks and clip paths are fine: put them in `<defs>`. The game renames their ids for each copy of the goat on the page, so the copies don't clash.

## Seeing your changes

- **While working:** run `VITE_FEATURE_CREATOR=on npm run dev` and open the address it prints. Tap the goat on the home screen to open the creator. Each time you save in Inkscape, the page updates.
- **For the live site:** commit and push. The GitHub Action deploys it to https://mutantj.github.io/bookgoat/ a minute or two later.

## Checklist before you commit

- [ ] Saved as **Plain SVG**
- [ ] Eyelids, sweat drop and open mouth switched back **on**
- [ ] The moving parts keep their classes, and `npx vitest run` passes
- [ ] `data-label` set to the name players should see
- [ ] Looks right in the creator, on the start screen and in a game, at phone size
