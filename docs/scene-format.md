# Scene format

A project is a folder with a `scene.js` that does `export default { … }`. It is plain data: no imports, so the pipeline can validate and hash it. See [`examples/meadow-film/scene.js`](../examples/meadow-film/scene.js) for a complete film and [`examples/meadow-game/scene.js`](../examples/meadow-game/scene.js) for a game.

Units are metres and seconds. The ground is the x–z plane, y is up, and the camera usually looks toward −z (the sea in the examples).

```js
export default {
  meta:     { title, fps: 30, duration: 10, seed: 1 },
  world:    { … },          // ground, sky, water, grass, rocks, trees, platforms, hills, silhouettes
  cast:     { name: { … } },// characters: how they look and what they do over time
  poses:    { … },          // optional custom poses shared by the cast
  events:   [ … ],          // shockwaves, bursts, dust, sparkles, trails, splashes, footprints
  shots:    [ … ],          // back-to-back camera shots covering the whole duration
  captions: [ … ], titles: [ … ],
  grade:    { warm, bloom, contrast, vignette, exposure },
  fade:     { in: 0.6, out: 0.6 },
  letterbox: true,
  audio:    { file, start, volume, fadeIn, fadeOut },
  music:    { key, bpm, swell: [t0, t1], hits: [t…], lift: [t0, t1] },   // used by `splatkit score`
  game:     { player, speed, jump, cameraDistance, bounds: [x0, z0, x1, z1] }
}
```

## Targets

Many fields take a **target**:

| Form | Meaning |
|---|---|
| `'juno'` | that character's head |
| `'juno.torso'` | a bone: `root hips torso head eyes jaw lSh lEl rSh rEl lHip lKnee rHip rKnee tail0…` |
| `[x, y, z]` | a point |
| `[x, z]` | a point on the ground (y = 1.2 for looking) |

## Tracks

Characters animate through tracks. There are two kinds.

**Value tracks** (`move`, `lift`, `scale`, `squash`, `glow`, `eyesClosed`) are `[[time, value], …]`. The value eases smoothly from one key to the next, and holds before the first key and after the last.

**Switch tracks** (`pose`, `face`, `look`) are `[[time, value, blendSeconds = 0.6], …]`. At `time` the character starts blending from the previous value to this one over `blendSeconds`.

## World

```js
world: {
  sky: 'sunset' | 'day' | 'dawn' | 'night',          // or { stops: [5 css colours], sun, sunCol, amb, fill, fog }
  sun: { dir: [x, y, z], color: [r, g, b] },          // optional overrides
  fog: { color, near, far },
  ground: { type: 'sand' | 'grass' | 'snow' | 'stone' | 'dirt', color, size: [w, d], center: [x, z], bumps: 0.04 },
  water: { shore: -3, level: -0.32, color },          // sea for z < shore, with waves and foam
  hills: [{ at: [x, z], r, h }],
  platforms: [{ box: [x0, z0, x1, z1], h, color }],   // flat-topped rock ledges characters can stand or sit on
  rocks: [{ at: [x, z], r, color }],
  trees: [{ at: [x, z], h, trunk, leaf }],
  grass: [{ area: [x0, z0, x1, z1], density: 10, height: 0.1, colors: [a, b] }],
  silhouettes: [{ type: 'hills' | 'forest' | 'city', at: [x, z], width, color }],
  stars: true
}
```

Ground marks are recorded inside `ground.size` (centred on `ground.center`). Keep the action within it.

## Cast

```js
cast: {
  fern: {
    build: { … },                    // appearance, see below
    start: { at: [x, z], face: 'pip' | yawRadians },
    move:  [[0.4, [-6, 2]], [3, [0.6, 1.7]]],       // walks automatically when moving
    face:  [[3, 'juno', 0.5]],                       // yaw: a target or radians (default: direction of travel)
    pose:  [[0, 'sit'], [5.7, 'fallBack', 0.3]],
    look:  [[0, 'pip'], [6.4, null]],                // null = idle glances
    say:   [[1.0, 2.6]],                             // jaw moves during these spans
    reach: [[t0, t1, 'l' | 'r', target]],            // hand reaches the target (two-bone IK)
    lift:  [[7.3, 0], [7.75, 0.9], [8.2, 0]],        // metres above the ground (jumps, flight)
    squash:[[6.7, 0], [7.2, 0.12], [7.3, -0.1]],     // + squash, − stretch
    scale: [[4, 1], [6, 2.5]],
    glow:  [[4.3, 0], [5.6, 0.35]],
    poses: { myPose: { … } },                        // poses only this character uses
    footprints: true
  }
}
```

Characters are planted automatically. Whichever of their feet, knees or seat is lowest rests on the ground or platform under it, so sitting on a ledge, kneeling and standing all work without manual heights.

### Build options

| Option | Values |
|---|---|
| `style` | `'creature'` (default, soft) or `'robot'` (hard, boxy) |
| `detail` | `'hero'`, `'normal'`, `'crowd'` (splat spacing 16, 19, 24 mm) |
| `height` | overall scale; 1 ≈ 1.8 m adult, 0.6 ≈ small animal |
| `body` | `{ color, belly, build: 'slim' \| 'normal' \| 'stocky', fur: true }` |
| `head` | `{ color, size, muzzle, snout: 0–1, ears: 'pointy' \| 'round' \| 'long' \| 'none', earColor, hair, blush, eyes: 'oval' \| 'glow', eyeColor }` |
| `outfit` | `{ top, bottom, trim, sleeves: true, trousers: true, buttons }` |
| `tail` | `{ segments: 7, thickness, bushy: true, color, tip }` |
| `hands`, `feet` | colours |
| `accessories` | `[{ type: 'antenna' \| 'scarf' \| 'backpack' \| 'hat', color }]` |
| `custom` | `(kit, add) => { add('head', [kit.S(0, 0.4, 0, 0.05, '#ff0')], [x0,y0,z0,x1,y1,z1]) }` adds shapes to any bone |

Eyes are simple black ovals that blink on their own (or glowing ovals for robots).

### Poses

Built in: `stand idle relaxed sit sitEdge slump hug kneel crouch jump fly power wave cheer point think pray gasp cover fallBack bow shrug`.

A custom pose maps bones to `[x, y, z]` rotations in radians, plus `tail: [base, curl, wave]`:

```js
poses: { salute: { torso: [0.02], head: [-0.05], rSh: [-2.2, 0, 0.9], rEl: [-2.3], lSh: [0.1, 0, -0.12], tail: [-0.5, 0.3, 0.05] } }
```

Signs: a negative hip x swings the thigh forward; a positive knee x bends the shin back; a negative shoulder x raises the arm forward; a negative head x looks up.

## Events

| Type | Fields |
|---|---|
| `shockwave` | `t, at, strength` — ring across sand, water and grass, with dust (max 4) |
| `burst` | `t, at, count, speed, color, gravity` |
| `dust` | `t, at, count, size, color` |
| `sparkle` | `from, to, at, count, spread, radius, color, size` — motes rising around a target |
| `trail` | `from, to, at, density, width, color, size` — particles left behind a moving target |
| `splash` | `t, at, count, radius` — spray from the water |
| `footprint` | `t, at, rx, rz, depth, rot` — a manual mark (automatic ones come from contacts) |

## Shots

Shots are back to back and must cover `0 … meta.duration`.

```js
{ id: 'glow', from: 3.5, to: 6.5, note: 'what the reviewer should look for',
  camera: {
    pos:  [[x, y, z], [x, y, z]],          // start → end (or a single point)
    look: 'pip.torso' | [[x,y,z],[x,y,z]] | ['pip', 'juno'],   // target, moving point, or pan between targets
    lookOffset: [x, y, z],
    follow: 'pip', offset: [x, y, z],      // alternative to pos/look: ride along with a character
    fov: 42 | [40, 34],                    // degrees, or a zoom
    ease: 'smooth' | 'linear',
    shake: 0.5, shakeAt: 5.6
  },
  stills: [4.0, 5.2, 6.0],                 // frames to show at the stills stage (default: start, middle, end)
  grade: { warm: 0.4 }                     // per-shot grade override
}
```

## Captions and titles

```js
captions: [{ from: 1, to: 3.3, who: 'Juno', text: 'Pip! You made it.' }],
titles:   [{ from: 8.5, to: 10, title: 'THE SPARK', subtitle: 'a SplatKit short' }],
style:    { font: 'Inter, sans-serif', titleFont: 'Georgia, serif', accent: '#f5b84a' }
```
