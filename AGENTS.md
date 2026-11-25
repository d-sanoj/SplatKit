# Working on SplatKit projects as an AI agent

SplatKit is built so a person directs and approves, and an agent (or a person) edits the scene. Follow this loop.

## The loop

1. Read `docs/scene-format.md` once. A project is `projects/<name>/scene.js`, plain data with no imports.
2. Make or edit the scene, then run `splatkit check <project>`. Fix every error it prints.
3. Run `splatkit stills <project>` and look at `out/stills/contact-sheet.jpg` (or the files in `out/stills/shots/<id>/`) before telling anyone it is ready. Fix framing problems you can see yourself: characters cut off, a camera inside a rock, someone facing away.
4. Hand over for review: `splatkit review <project>` opens the page for the person.
5. When they request changes, read `review/notes.md`. Each note names the shot, its time range and what to change. Edit only what the notes ask for, then run `splatkit stills` again. Only the edited shots re-render, and their old decisions show as stale.
6. Once every shot's stills are approved, `splatkit preview` renders the clip. The same note loop applies.
7. `splatkit final` renders the film once every shot's preview is approved.

## Rules

- **Never record approvals yourself.** `splatkit approve` and the review page are for the human reviewer. Approving your own work defeats the point of the pipeline.
- **Do not use `--force`** to get past a gate unless the person explicitly asks you to. Overrides are logged.
- **Keep shot ids stable.** Renaming a shot discards its review history.
- **Prefer small, targeted edits.** Changing `cast` re-renders every shot. Changing one shot's camera, its captions, or an effect late in the film re-renders only the shots it touches.
- **Timing changes:** shots must stay back to back and end at `meta.duration`.
- **Missing audio:** if `audio.file` does not exist, generate one with `splatkit score <project>`.

## Where things are

| Path | What |
|---|---|
| `engine/` | Browser engine: `core.js` (shapes, sampler), `render.js` (GPU shaders, particles, bloom), `rig.js` (skeletons, poses, IK), `world.js`, `director.js` (scene runtime) |
| `runtime/` | The player page used by `dev`, `play` and the renderer |
| `cli/` | Command line, pipeline stages, review server and page |
| `examples/` | Sample film and game |
| `tests/` | `npm test` (unit), `npm run test:e2e` (full pipeline on a temp copy) |
