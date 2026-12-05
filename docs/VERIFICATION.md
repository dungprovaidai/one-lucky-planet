# Verification report

## Where it was tested

A cloud Linux machine with 2 CPU cores and **no graphics card**: Chrome with
SwiftShader (software WebGL 2), driven by Playwright. Everything below was
observed there. See "Not verified" for what this cannot tell you.

## Results

### Generation and saving: `npm run test:world`

Run with `SEEDS=800 FULL=80`; all passed.

| Check | Seeds |
|---|---|
| Exactly one four-leaf clover, examined plant by plant (about 380,000 plants per planet) | 80 |
| The lucky plant is four-leaved, clear of trunks and rocks, not covered by a taller neighbour | 800 |
| Spawn is clear, level and at least 6 m from the clover (closest seen: 9 m) | 800 |
| Each hint region contains the clover, nests inside the previous one, and is not centred on the plant | 800 |
| Same seed gives byte-identical planets in any generation order | 6 |
| Pinned planets unchanged, and grown identically in Node and in the browser | 6 |
| One reward per planet; progress and notes survive reload; damaged, full or blocked storage is tolerated | n/a |

All six atmospheres appear across the sweep.

### Playing the built file: `npm run test:e2e`

Real mouse, keyboard and (emulated) touch events against `dist/index.html`.

- **Title and menus:** all six buttons; seed entry; archive month navigation and
  layout; settings apply and persist; quality does not move the clover; empty
  journal; random planet; pause and each of its buttons; hide and restore the
  interface; return to title.
- **Walking:** moves, rides at eye height (0.96 m), crouches (0.46 m), drag
  looks, 26 m of walking stays on the ground within 0.03 m.
- **Finding:** four hint levels and the view from above; kneeling; neighbouring
  plants and near misses collect nothing; the correct plant does; journal entry,
  postcard, postcard saving, 1 / 1, reload, revisit, no second reward.
- **Phone (390 x 780, touch):** layout, walking pad, drag look, tap to kneel,
  two-finger circle and zoom, pause.
- **Mouse capture:** kneeling releases it; Esc stands up.
- **Blocked storage:** the game still starts.
- No console errors in any scenario.

### Sound

Measured at the audio output: signal present while standing and walking (peak
about 0.08 of full scale), and complete silence with the three volumes at zero.

### Looks

Screenshots in `docs/screenshots` are unretouched captures of the built game at
High quality. All six atmospheres, close inspection, discovery, postcard,
journal and phone layouts were reviewed by eye.

## Performance

Frame rate could **not** be measured meaningfully without a GPU. What can be
measured is the work asked of one (960 x 540, shadow pass included):

| Quality | Title: draw calls / triangles | Walking: draw calls / triangles |
|---|---|---|
| Low | 198 / 2.2 M | 274 / 1.9 M |
| Medium | 216 / 2.2 M | 302 / 2.9 M |
| High | 216 / 2.2 M | 303 / 4.2 M |

- Download: one 0.93 MB file (0.33 MB gzipped), fonts included.
- Growing a planet's layout: median 25 ms, worst 102 ms in Node on this machine;
  clover patches then stream in at about 1.3 ms each.
- "Auto" quality starts at Medium on desktop and Low on touch devices, then
  lowers resolution and quality if frames run long.

Expectation, not measurement: a recent desktop or laptop GPU should hold a
comfortable rate at Medium. Phones and older integrated graphics are the risk.

## Problems found and fixed during testing

- Distant three-leaf clovers read as four-pointed shapes, which would have
  undermined the search. Far-detail leaves and markings were reshaped.
- Close-up leaves looked see-through (grey leaf shadows and a blur that blended
  a soft copy over sharp edges). Both were rewritten.
- The found clover was dull and backlit; it now has its own light.
- The title screen issued about 1,300 draw calls; now about 200.
- Hint circles could, rarely, be centred on the plant; they no longer can.
- A rare seed placed the clover under a taller neighbour.
- On-screen buttons were unreachable while the mouse was captured (keys added).

## Not verified, and known limitations

- **No real GPU.** Frame rate, heat, battery and driver-specific shader or
  colour behaviour are untested.
- **Chrome only.** Firefox, Safari and iOS were not run.
- **Touch is emulated.** No physical phone or tablet was used.
- **Nobody has listened to the sound.** It was measured, not judged: balance,
  loudness and whether the music is pleasant need your ears.
- **Feel is untested by a person:** mouse sensitivity, walking pace, motion
  comfort and how hard the search is.
- Finding a clover among tens of thousands is genuinely hard without hints.
- Choosing a plant needs a mouse or a finger; there is no keyboard-only or
  gamepad selection.
- WebGL 2 only; there is no WebGPU path.
- Saves live in one browser. There is no export, import or sync.
- Daily planets follow the player's local calendar date, and are computed on
  the device, so a technical player could look up the answer.

## Differences from the reference sheet

- The sheet's planet has bare rocky cliffs on one side. Here there are rocky
  outcrops, but the whole surface stays walkable, as the written brief asks.
- The menu adds Planet Archive, which the brief lists and the sheet omits.
- The rendering is a real-time interpretation: foliage, clouds and rocks are
  simpler than in the painted reference.
