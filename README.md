# Creature Strategy Lab

Teach a creature a rule. Watch it make a decision. Rewind to the moment that changed the battle.

A rules-and-replay strategy game for children (designed with an 8-year-old in mind), built from
the *Creature Strategy Lab* field guide. You don't battle with quick taps. You write a small plan
of IF cards for your companion, Pip, run it, and then step through the replay to find the turn
that mattered.

**Play it:** https://weilidai2001.github.io/creature-strategy-lab/
— add `?eink` to the address for the black-and-white e-ink version.

Everything runs in the browser: no account, no server, nothing sent anywhere. It works offline
once it has loaded, and can be added to the home screen.

## How it plays

1. **Plan.** Cards read like sentences: *IF the horns glow → Guard*. Up to four cards, then the
   fixed *Otherwise, Strike*.
2. **Predict.** Before each run, say what will happen (optional, never scored).
3. **Run.** The plan is locked and the battle plays out on its own. The same plan always gives
   the same run.
4. **Replay.** Step through each turn: reveal → decide → act → respond. Each card shows
   *YES / USED*, *YES / CAN'T USE*, *NO* or *NOT CHECKED*, with the values it checked. Drag the
   timeline, slow it down, jump to the bookmarked turn.
5. **Change one thing.** Edit makes a new draft (the recorded run never changes). Compare any two
   runs turn by turn: the first different choice is highlighted.

Pip reads the cards from the top at the start of every turn. The first card that fits **and**
whose move can be used right now wins. Mend with no berries, Focus at full charge and Blast without
charge are skipped; Strike into a closed shell is allowed but bounces.

## The six islands

| # | Island | Lesson | Ram's moves | Moves unlocked | Reference win |
| --- | --- | --- | --- | --- | --- |
| 1 | Pebble Bridge | Read a warning | Q2 G8 Q2 G8 Q2 | Guard | turn 5, 6 HP |
| 2 | Fog Bank | Transfer the rule | G8 Q2 G8 Q2 Q2 | Guard | turn 5, 6 HP |
| 3 | Berry Wood | Choose a threshold | Q3 ×6 | Mend (1 berry) | turn 6, 1 HP |
| 4 | Twin Falls | Order two rules | Q3 Q3 G8 Q3 Q3 Q3 Q3 | Guard, Mend | turn 7, 1 HP |
| 5 | Shell Cove | Count to two | Q2C ×3 | Focus, Blast | turn 3, 6 HP |
| 6 | Beacon Rock | Combine rules | Q2C G8C Q2C Q2C Q2 | Guard, Focus, Blast | turn 5, 4 HP |

Q = horns quiet, G = horns glowing, the number is the damage, C = shell closed.

After a win, each island offers a **surprise test**: the same plan against a changed script
(the storm comes first, two storms in a row, uneven hits, Pip starts with 1 charge, the first two
moves swap). Every reference plan passes its surprise test.

The puzzles were checked by enumerating every plan of up to two single-check cards
(`npm run check`):

| Island | Short plans | Win | One card or fewer that win |
| --- | --- | --- | --- |
| Pebble Bridge | 21 | 5 | 1 (*IF horns glow, Guard*) |
| Fog Bank | 21 | 5 | 1 (the same card: the rule transfers) |
| Berry Wood | 13,111 | 17% | 14 (all HP thresholds) |
| Twin Falls | 40,603 | 21 plans | 0 (needs two cards, in the right order) |
| Shell Cove | 49,507 | 3% | 0 (needs Focus and Blast) |
| Beacon Rock | 405,133 | 0 | 0 (needs three cards) |

*Always Strike* loses five islands and times out on Shell Cove; nothing wins without the lesson.

## Also in the box

- **Hint ladder** the child controls: a pointer, then the turn that mattered with the card that
  actually ran, then two ideas to test, then a worked plan with the reason and a variation.
- **Field notes** that fill in as cues are seen, and only explain them once a winning plan has
  used them, so the discovery stays the child's.
- **Field notebook**: name a winning plan (*Storm dodger*), keep a tiny replay of it, and load it
  on another island. Cards the island doesn't understand are left out, with a note.
- **Code view**: the same plan as read-only code, for when a child asks.
- **Backup**: save and restore a JSON file. Imports are validated first and added as copies.
- Rename your companion; every card and replay uses the name.

## Music and sound

Three pieces of music and a sound for everything Pip does, all original and all made by the page
as it plays (Web Audio): there are no audio files, so nothing to license, credit or download, and
the offline copy stays small.

- **Island hopping** on the islands page, **Thinking it over** (slow, no drums) while you plan,
  and **The encounter** while you watch a replay. Switching screens crossfades between them.
- Every step of the replay has its sound: the ram's horns glowing or quiet, the shell snapping
  shut, the card Pip picks (a higher chime for each card further down), then Strike, Guard, Mend,
  Focus or Blast, and the ram's hit back. A run ends with a short jingle: a fanfare for a first
  rescue, a gentle "try again" for a loss. Stepping back or scrubbing only ticks.
- **Music** and **Sounds** switch separately on the islands page; the speaker button on an island
  turns both off or on. Nothing plays until the first tap (browsers require one), and sound
  pauses while the page is hidden.
- [`tools/sounds.html`](tools/sounds.html) is a sound board: play any piece, jingle or effect,
  and measure their levels. The effects are set to sit a few dB above the music.


- **iPad Pro 11"**: landscape puts the encounter on the left and the plan on the right; portrait
  stacks them. Touch targets are at least 48 px, and everything works with a keyboard too
  (← → step the replay, Space plays, Ctrl/⌘ Z undoes, the timeline is a slider).
- **E-ink (Boox Note Air 2 and similar)**: tap *E-ink* on the home page, or open the page with
  `?eink`. Black and white only, outlined sprites, no animation, no autoplay: the replay steps
  one frame per tap. The CSS avoids flex `gap`, `inset`, `aspect-ratio` and `min()`/`max()`, and the
  JavaScript avoids `?.` and `??`, so older Android WebViews lay it out the same.
- `prefers-reduced-motion` turns off the animations in colour mode as well.

## Running it locally

No build step: plain ES modules.

```bash
npm start        # http://127.0.0.1:8672
npm test         # engine fixtures from the field guide, replay, compare, storage, backups, music
npm run check    # enumerate short plans for every island
```

## Publishing to GitHub Pages

The site is static and uses relative paths, so it can be served from the repository root:
push to GitHub, then *Settings → Pages → Deploy from a branch → main / (root)*. `.nojekyll` is
included. The service worker only clears its own caches, so it is safe on a shared
`username.github.io` origin.

## Files

- `js/engine.js`: the deterministic battle (`simulate(mission, plan)`), the rule evaluator
  (`decide(snapshot, plan)`), validation and plan transfer. No clock, no randomness, no DOM.
- `js/missions.js`: the six islands as data, with reference plans, hints and surprise tests
- `js/replay.js`: frames and snapshots by index, and turn-by-turn comparison. It never calls the
  engine.
- `js/explain.js`: cards as sentences, narration, outcome explanations, the code view
- `js/store.js`: the notebook in `localStorage`, run pruning, backup and restore
- `js/sprites.js`: the pixel-art creatures and icons, in colour and black and white
- `js/app.js`: screens, the card editor, the replay player, compare, the notebook
- `js/sound.js`: the synthesiser, the sound effects and the music player
- `js/tracks.js`: the music, written out bar by bar
- `tools/enumerate.mjs`: the puzzle check; `tools/make-icon.mjs`: the app icon;
  `tools/sounds.html`: the sound board

## Differences from the field guide

- Plain JavaScript modules instead of TypeScript and React, and `node:test` instead of Jest, to
  match the other games here and keep it build-free for GitHub Pages.
- The notebook uses `localStorage` (with a schema version) instead of IndexedDB: the data is
  small and it is more reliable on older e-ink WebViews. If storage fails, play continues and the
  app says *This session is not saved* and offers a backup file.
- Restoring a backup brings back saved plans and island progress, not the recent-run history.
- The expansions (Team Lab, Expedition Lab, family challenge, Research Lab) are not built yet,
  as the guide suggests: the one-creature loop comes first.

All characters and islands are original. MIT licence.
