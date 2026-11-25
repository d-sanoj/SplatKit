# SplatKit

Make short films and small games in a soft Gaussian-splat style, from one scene file, with a person approving every stage before anything expensive is rendered.

```
scene.js ──► stills ──► review ──► preview ──► review ──► final film
              ~3 s       approve    ~10 s       approve    1080p / 4K
                         or note                or note
```

- **Splat look.** Characters and worlds are made of thousands of small oriented ovals, lit on the GPU.
- **Rigged characters.** One builder makes animals, people and robots with skinned joints, blinks, talking jaws, tail springs, look-at, reaching arms and feet that plant on the ground.
- **A world that reacts.** Footprints and sitting marks press into the sand, dust kicks up on landings, grass bends around characters, and shockwaves ripple across sand, grass and water.
- **Review stages.** Stills, then a low-res preview, then the final film. Each stage is locked until the previous one is approved, shot by shot.
- **Only changed shots re-render.** Every shot has a content hash, so editing one shot never re-renders the others, and editing an approved shot sends it back for review.
- **Audit trail.** Every decision, render and gate override is logged in `review/audit.jsonl`. Change requests are collected in `review/notes.md`, ready for a person or an AI agent to act on.
- **Games too.** The same scene file runs as a playable game with `splatkit play`.

## Quick start

Requires Node 20+, ffmpeg, and a machine with a GPU (any Mac with Apple silicon works).

```bash
git clone <this repo> splatkit && cd splatkit
npm install
npx puppeteer browsers install chrome   # headless Chrome used for rendering
node cli/splatkit.mjs doctor            # checks Node, ffmpeg, Chrome and GPU rendering
```

To use the short `splatkit` command, run `npm link` once. The examples below use it.

Try the sample film:

```bash
splatkit dev examples/meadow-film       # live player: scrub, jump between shots
splatkit stills examples/meadow-film    # key frames of every shot (a few seconds)
splatkit review examples/meadow-film    # approve each shot, or request changes with a note
splatkit preview examples/meadow-film   # full clip at 480p with timecode (needs approved stills)
splatkit final examples/meadow-film     # 1080p film with music (needs approved preview)
```

And the sample game:

```bash
splatkit play examples/meadow-game      # WASD to move, Shift to run, Space to jump, drag to look
```

Start your own project:

```bash
splatkit new my-film                    # copies the sample into projects/my-film
splatkit new my-game --template game
```

## Commands

| Command | What it does |
|---|---|
| `splatkit stills <project> [--shot a,b]` | Renders key frames per shot and a contact sheet |
| `splatkit review <project>` | Opens the review page (stills, preview, final, activity) |
| `splatkit preview <project> [--fps N]` | Renders the whole film at 854×480 with timecode. Needs every shot's stills approved |
| `splatkit final <project> [--res 720\|1080\|1440\|2160]` | Renders the film. Needs every shot's preview approved |
| `splatkit status <project>` | Shows where every shot stands |
| `splatkit approve <project> --stage stills\|preview [--shot id] [--reject --notes "…"]` | Records a decision from the terminal |
| `splatkit dev <project>` / `splatkit play <project>` | Live player / game |
| `splatkit check <project>` | Validates the scene with readable errors |
| `splatkit score <project>` | Generates music timed to the scene's `music` cues |
| `splatkit new <name> [--template film\|game]` | Starts a project |
| `splatkit doctor` | Checks the toolchain |

`--force` bypasses an approval gate and is recorded in the audit log. `--rerender` ignores the render cache.

## Docs

- [Scene format](docs/scene-format.md): characters, poses, tracks, cameras, effects, world
- [Pipeline and review](docs/pipeline.md): stages, hashing, caching, approvals, audit
- [Working with AI agents](AGENTS.md): how an agent should edit scenes and respond to review notes

## How it stays fast

Everything per frame happens on the GPU: skinning, lighting, water waves, ground marks, grass bending and particles. The CPU only uploads a few bone matrices per character. Contacts (footprints, dust) are worked out once when the scene loads and stored in a texture and a particle buffer, so any frame can be rendered in any order. A 10-second 1080p film renders in well under a minute on a laptop.

## License

MIT. See [LICENSE](LICENSE).
