# Pipeline and review

SplatKit renders in three stages. Each stage is cheaper than the next, and each is locked until a person approves the stage before it, shot by shot. Problems are caught on stills that take seconds, not on a final render.

| Stage | Output | Size | Locked until |
|---|---|---|---|
| **stills** | 1–3 key frames per shot plus `contact-sheet.jpg` | 1280×720 | never |
| **preview** | `preview.mp4` with shot name and timecode burned in | 854×480 | every shot's stills are approved |
| **final** | `<title>-1080p.mp4` with music | 720p to 4K | every shot's preview is approved |

Output goes to `<project>/out/<stage>/`. Review records go to `<project>/review/`.

## Shot hashes

Every shot gets a content hash built from:

- the engine and runtime source files
- everything shared by the scene: world, cast, poses, grade, audio settings
- the shot itself (camera, stills, timing)
- captions and titles that overlap the shot
- effects that start before the shot ends (their marks and particles can reach into it)

The hash does two jobs:

1. **Caching.** A stage skips any shot whose hash and render settings match its last render. Change one caption and only that shot re-renders.
2. **Approvals.** A decision is stored with the hash it was made against. If the shot changes, the decision becomes **stale** and the shot needs review again. An approval can never silently carry over to content nobody has seen.

Changing a character (the `cast` section) changes every shot, because a pose keyframe late in the film still affects how earlier frames blend toward it.

## Reviewing

`splatkit review <project>` opens a local page (served on 127.0.0.1 only) with four tabs:

- **Stills.** Key frames per shot with time stamps. Click a frame to enlarge it and use the arrow keys to step through. Approve the shot, or write a note and request changes.
- **Preview.** The clip with a shot lane under the player. Click a shot to jump to it. Approve each shot or request changes.
- **Final.** The finished film and a download link. Locked until the preview is approved.
- **Activity.** The audit log.

The reviewer name comes from the field at the top of the page, which defaults to `git config user.name`. Decisions can also be recorded from the terminal:

```bash
splatkit approve projects/my-film --stage stills --shot intro
splatkit approve projects/my-film --stage preview --shot intro --reject --notes "Camera move feels rushed"
```

## Records

| File | Contents |
|---|---|
| `review/review.json` | The latest decision per shot and stage: status, hash, reviewer, time, notes |
| `review/audit.jsonl` | Append-only log of every decision, render (with timings and hashes) and gate override |
| `review/notes.md` | Open change requests, written for whoever edits the scene next |

Commit `review/` alongside `scene.js` to keep a full history of who approved what. `out/` is ignored by git.

## Gate overrides

`--force` lets a stage run with unapproved shots. Use it in an emergency or in CI. Every override is written to the audit log with the shots that were not approved.

## Rendering

Rendering runs in headless Chrome (Puppeteer) on the GPU. SplatKit chooses the newest working Chrome for Testing in the Puppeteer cache; set `SPLATKIT_CHROME` to use a specific binary.

If Chrome falls back to software rendering (SwiftShader), the render stops rather than loading the CPU. Pass `--allow-cpu` on machines without a GPU.

Frames are JPEG (quality 0.9–0.95) and are stitched with ffmpeg into H.264 (CRF 16 for final, 26 for preview).

## Determinism

The same scene renders the same pixels every time:

- **Randomness.** Every asset is built from its own seed (`meta.seed` plus the asset name), so adding a character never changes how the world was scattered.
- **Ground and particles.** Contacts (footprints, dust) are worked out once at load time and stored on the GPU, not simulated live.
- **Springs.** Tails and other springs are stepped at a fixed rate with a 2-second pre-roll, so a frame looks the same whether it is rendered alone (stills) or in sequence (preview, final).
