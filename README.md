# Airborne! — six-minute browser defense slice

A lean Canvas 2D arcade-defense demo inspired by the gameplay grammar of Silicon Beach Software's early Macintosh **Airborne!**, with **Banzai!** as a secondary historical influence. The player holds one fixed bunker, aims with the mouse, switches between an anti-aircraft gun and mortar, manages independent heat, and survives a deterministic six-minute authored mission until relief arrives.

This slice has **no score, high score, leaderboard, campaign, upgrade economy, inventory, unlocks, or results screen**. It launches directly into the battlefield.

## Demo / GitHub Pages

The repository includes a GitHub Pages Actions workflow at `.github/workflows/pages.yml`. For the intended repository name, the public URL is:

`https://stevencasteel.github.io/airborne/`

The workflow uploads the committed `dist/` directory and attempts Pages enablement with GitHub Actions on pushes to `main`.

## Run locally

Requirements: a modern desktop browser, Node.js, npm, TypeScript (installed by `npm install`), and Python 3 for the included simple preview command.

```bash
npm install
npm run typecheck
npm run build
npm run preview
```

Then open `http://localhost:4173/`.

The deployable site is fully static under `dist/`.

## Controls

- Mouse move — aim the selected weapon
- Left mouse button / hold — fire at legal cadence
- Space — switch `AA` ↔ `MORTAR`
- `R` — fresh mission immediately
- `M` — toggle sound
- `H` — replay controls hint

The canvas owns keyboard play. Space scrolling is prevented while the canvas is focused. Held firing clears on blur, and simulation time does not advance while hidden/unfocused.

## Mission structure

The mission is exactly **360 seconds of active simulation time** with five authored phases:

1. **Contact, 0–72 s** — helicopters and first paratroopers; learn leading, bounded shell steering, and the first mortar switch.
2. **Banzai, 72–145 s** — denser paratrooper accumulation and rally pressure; three troops on one side can begin a cancelable 0.85 s assault windup.
3. **Heavy Drop, 145–226 s** — transports introduce air-dropped tanks; killing the carrier before release destroys its cargo.
4. **Air Alarm, 226–304 s** — jets arrive with 1.15 s edge warnings and one interruptible missile opportunity per pass.
5. **Hold the Line, 304–360 s** — mixed-arms crescendo using only mechanics already introduced.

At 00:00, new spawning stops. Existing hostile projectiles remain dangerous for 0.40 s, then remaining threats are neutralized, `RELIEF ARRIVED` appears, and a fresh run starts automatically after the victory beat. At bunker integrity 0, `POSITION LOST` appears and the game restarts automatically without a results screen.

## First-build tuning

**Tuning version:** 1  
**Gameplay seed:** 1984  
**Simulation:** fixed 60 Hz; max 5 catch-up ticks; excess accumulated time discarded  
**Logical composition:** 960×600; HUD 0–64; footer 560–600; ground y=468; bunker pivot (480,458)  
**Bunker integrity:** 3; spawn protection 1.0 s; post-hit grace 0.85 s

### AA

- Speed 600 u/s; collision radius 4; lifetime 1.65 s; active cap 10
- Fire interval 0.145 s; muzzle offset 28
- Aim clamp 12°–168°; mount rotation 540°/s
- Per-shell bounded steering 95°/s; no acceleration or prediction; no boomerang reversal
- Heat +0.095/shot; idle cooling 0.22/s; held/cadence-blocked cooling 0.09/s
- Warning 0.72; overheat at 1.0; minimum lock 0.72 s; re-enable at ≤0.38

### Mortar

- Gravity 760 u/s²; shell radius 5; active cap 4
- Target x clamp 56–904
- Solved flight time 0.55 s at 80 u to 1.05 s at 424 u
- Fire interval 0.58 s
- Infantry blast radii 36 inner / 62 outer; grounded tank damage radius 48
- Heat +0.28/shot; cooling 0.16/s; warning 0.65; minimum lock 0.90 s; re-enable at ≤0.32

### Threats

- Helicopter: 92–118 u/s by phase; 1 HP; lanes 145/190/235; 0.32 s drop tell
- Paratrooper: 0.28 s initial fall; parachute 74 u/s; ground run 54→72 u/s; banzai charge 112 u/s
- Transport: 145 u/s; 2 HP; 0.55 s cargo warning
- Tank cargo: parachute 58 u/s; 2 airborne AA hits; grounded tank 2 mortar hits; drive 38 u/s; aim 0.90 s; recovery 1.65 s; shell 250 u/s
- Jet: warning 1.15 s; speed 440 u/s; 2 HP; lock 0.42 s with final committed segment; missile 285 u/s with 38°/s fixed turn capability

### Resource ceilings

10 AA shells, 4 mortar shells, 12 enemy projectiles, 4 helicopters, 2 transports, 1 jet, 12 infantry, 3 tanks, 500 particles, 20 one-shot audio voices.

## Architecture

- `src/main.ts` — canvas lifecycle, CSS→logical pointer mapping, keyboard/pointer input, focus/visibility handling, fixed-step accumulator, interpolation
- `src/game.ts` — authoritative mission state, entities, schedule, AI/state machines, weapons, heat, bunker arbitration, reset/victory/failure
- `src/collision.ts` — math helpers, swept segment-circle collision, angular steering
- `src/render.ts` — procedural Canvas 2D battlefield, HUD, semantic palette, warnings, dynamic dusk arc, effects and controls hint
- `src/audio.ts` — native Web Audio synthesis, threat loops, positional panning, one-shots, mute/focus behavior
- `src/config.ts` — semantic colors, tuning constants, caps, controls-facing constants, authored schedule
- `src/rng.ts` — seeded gameplay PRNG
- `src/types.ts` — strict simulation/entity/event types

Rendering does not authoritatively mutate entity position, HP, heat, integrity, or warning state. Physics uses previous/current positions for interpolation while projectile collision uses swept segments in simulation space. World shake is presentation-only.

## Color system

The environment moves from cyan-blue late afternoon toward dusk indigo while semantic gameplay colors remain stable. Friendly interaction uses cool cyan/blue; hostile bodies use coral/rust/rose; warning/commitment uses amber; lethal hostile ordnance uses red-orange; overheat progresses amber→orange→red-orange; integrity damage uses brief magenta-red; relief uses mint-cyan.

The design also distinguishes allegiance/state by silhouette, motion, warning geometry, and audio rather than relying on hue alone. Near-white is reserved for projectile/impact cores and critical HUD information.

## Historical-reference boundary

High-confidence historical concepts retained: one fixed emplacement, mouse-centric aiming, AA + mortar weapon split, Space switching, mouse-steerable AA shell flavor, helicopters/transports/paratroopers/tanks, banzai-style infantry accumulation, tank drops, later jets, and Banzai!-style overheating discipline.

References supplied by the design handoff:

- Eli's Software Encyclopedia / Silicon Beach retail packaging transcription: https://elisoftware.org/w/index.php/Airborne%21_%28Mac%2C_3_1/2%22_Disk%29_Silicon_Beach_Software_-_1984_USA%2C_Canada_Release
- MacScene retrospective: https://macscene.net/d/4666-airborne
- MobyGames overview: https://www.mobygames.com/game/22097/airborne/
- Classic Mac Wiki Banzai! instructions: https://classic-mac.fandom.com/wiki/Banzai%21

No original graphics, sprite pixels, title art, recorded source-game audio, disk image, emulator, or proprietary source is included. All art is Canvas 2D geometry and all audio is generated with Web Audio.

## Deviations / conservative implementation choices

- **Direct browser ES modules + TypeScript compiler instead of Vite.** Vite was suggested rather than mandatory in the handoff. The build uses `tsc` plus a tiny static-copy script, keeping runtime dependencies at zero and allowing Pages to upload committed `dist/` without an install step.
- **Collision art/hulls are simplified to swept circles/radii.** Visual wings, rotors, canopies, smoke, and glow are not automatically collidable. This keeps earliest-hit logic stable and readable.
- **Infantry mortar outer radius is deterministic.** The handoff names a 36 lethal-center radius and 62 falloff kill radius but does not define a probability curve, so the first build treats 62 as the outer deterministic kill boundary rather than inventing RNG.
- **Continuous engine audio is aggregated by threat family.** One spatial loop per currently represented helicopter/transport/jet/tank family is used rather than one loop per entity. Gameplay cues and warning one-shots remain per event.
- **One-shot audio cap is bounded but not priority-preemptive.** New low-priority sounds are dropped after 20 active voices; already-playing sounds are not dynamically stolen by higher-priority arrivals.

## Known limitations

This implementation has **not been played or browser-driven by the implementation AI**. Compile success does not establish aiming feel, pacing, fairness, audio balance, readability under overlap, or final-phase tuning. Runtime feel explicitly awaits human playtest.

The first build intentionally has no touch/gamepad controls, no pause/settings screen, no replay/test harness, no telemetry, and no profiling overlay.

## Verification performed

Static/source review only, as required by the handoff. No automated gameplay simulation or browser test was run.

- `tsc -p tsconfig.json --noEmit` — **passes**
- `npm run build` — **passes** and emits the deployable static site under `dist/`

## Human playtest checklist

Begin with one uncoached run. Then make focused checks; natural observations are enough.

1. **First impression:** Is it obvious that the bunker is yours, enemies are hostile, the mouse aims, click fires, and `RELIEF` is the objective? Does the live hint disappear without blocking combat?
2. **Color hierarchy:** During the first two phases, is cool-friendly / warm-hostile immediately legible? Are warning amber and lethal red-orange distinct? Does anything important disappear into a similar-value background?
3. **Dynamic palette arc:** Does the shift into dusk make progress tangible without changing semantic color meaning? In the final phase, do projectiles/warnings still beat the horizon in saturation/contrast?
4. **AA aiming:** Track multiple helicopter altitudes, lead moving targets, then sweep the mouse after launch. Shells should curve usefully but never reverse, orbit, or behave like homing missiles.
5. **AA overheat:** Hold fire until the warning zone and overheat. Does overheat feel clearly telegraphed? Is the lock long enough to punish panic fire without becoming dead time?
6. **Mortar:** Switch under ground pressure and hit running infantry on both sides. Does target placement feel predictable? Does the blast read clearly enough to understand why units died or survived?
7. **Banzai pressure:** Allow three or more infantry to accumulate on one side. Is the warning readable and cancelable before commitment? After commitment, does the sudden speed-up feel dangerous rather than arbitrary?
8. **Tank drop:** Let a transport begin a drop, then destroy one transport before release and another after release. Confirm that pre-release cargo dies with the carrier and post-release tanks continue independently.
9. **Grounded tank:** Let one tank land and fire. Is its aim/lock state obvious enough to prioritize? Does mortar-only cleanup feel learnable rather than fussy?
10. **Jet warning / lock:** Observe multiple jet passes. The entry warning should point toward the threat; the 0.42 s missile lock should be visible/audio-readable and interruptible with AA fire before missile release.
11. **Bunker damage:** Take repeated hits. Confirm one-integrity arbitration, 0.85 s grace, strong but brief damage feedback, and no obvious same-instant multi-hit deletions.
12. **Relief:** Survive to 00:00. New spawns should stop immediately, hostile projectiles should remain dangerous only during the short grace, and `RELIEF ARRIVED` should be unmistakable before the fresh automatic run.
13. **Focus / visibility:** Alt-tab while firing and return. Held fire should be cleared, time should not have advanced, audio should not burst or stack, and the run should resume cleanly.
14. **Restart / mute / hint:** Verify `R`, `M`, and `H` repeatedly during combat, including after overheat and during warnings. No stale entity, heat, warning, input, or looped-audio state should survive a fresh run.
