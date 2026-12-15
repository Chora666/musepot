<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/covers/musepot-cover-en-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/covers/musepot-cover-en-light.png" />
  <img alt="Send Muse the repo link. Get your own film studio. No API keys to supply and no model setup." src="docs/covers/musepot-cover-en-light.png" />
</picture>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

# MusePot

**Send Muse the repo link. Get your own private film studio.**

Write a script, connect characters and scenes on an infinite canvas, then turn your storyboard into a longer film. MusePot uses the tools already available in Muse. **No external API keys or tokens to supply. No individual language, image or video models to configure.**

Paste a repository link Muse can read into your main chat and add the message below. If Muse cannot read the link, attach the matching release ZIP.

[Feature map](docs/feature-map.md) · [Ten-step implementation and verification guide](MUSE.md#十步复现与验收对照)

> Open one private side chat to install MusePot. Reuse it for this task. If already in a private side chat, continue here. Start with MUSE.md in this repository. Build MusePot in my private space, visible only to me. Check the feature map before each round, use sample data only in an isolated copy, and report the checks before handing it over. Ask separately before generating or spending credits.

Available tools and credits depend on your Muse account. Installation does not authorize generation, sharing or automatic updates. See the [detailed handoff](#hand-musepot-to-your-muse) for the full instructions. **MusePot V1.0** tracks its internal revision in [version.json](version.json).

**Explore the sample film** · [Character references](screenshots/desktop/library-detail.png) · [Project cover](screenshots/mobile/projects-grid.png) · [Storyboard](screenshots/en/desktop/shots.png) · [Smart long video](screenshots/mobile/long-video.png)

**Edit existing footage**　Choose **+ → Edit node** on the canvas. Connect clips and notes or select them with @ below the card. Drag to reorder, describe the cut and set a duration or leave it on Auto. Select **Start edit** to review and confirm. The sidebar can create a linked draft from your request. Play, download or reuse the result on the same node. Originals and prior cuts stay available. See the [desktop](screenshots/desktop/editing.png) and [mobile](screenshots/mobile/editing.png) layouts and [built-in editing Skill](skills/musepot-editor/SKILL.md). Your Muse workspace needs access to the footage, editing tools and permission to save the result.

## Optional local web prototype

From the repository root with **Node 22.5+** and **FFmpeg**, run `npm ci` and `npm run prototype`, then open [http://127.0.0.1:5196/](http://127.0.0.1:5196/). The primary reference implementation is [prototype/](prototype/README.md); on first launch it initializes an isolated `prototype/data/` directory and preserves your work across restarts.

1. **Break the 10-second cap**: In the [canvas video card bar](screenshots/en/mobile/composer.png), quick-generate video settings, or [storyboard](screenshots/en/desktop/shots.png) target duration, enter a duration between `> 10s` and `30s` to automatically enable **Smart Long Video** — or leave duration blank for **Auto** (enabled by default, toggleable). `<= 10s` stays on standard single-clip generation.
2. **One confirmation for the full pipeline**: Enable Smart Long Video, click Generate, and in the [confirmation modal](screenshots/mobile/long-video.png) pick either **One-Take (Continuous Shot)** or [**Smart Director**](screenshots/mobile/long-director.png), optionally enabling **Auto Review & Fix**. Verify references and quota, then click **Confirm Generate**. In [**Auto Duration**](screenshots/mobile/long-auto.png), Muse plans pacing and target length from the story before generating.
3. **Background chaining, editing, and QC**: Multi-segment generation, frame-accurate stitching, and continuity audits run in the background and deliver the final cut back to the originating card or shot. Generation services are bound by Muse during installation; when disconnected, inputs are preserved with an honest connection error. Running the standalone prototype locally does not grant access to your Muse account.
4. **Ask Muse sidebar**: Click **Ask Muse** in the left sidebar or press `M` to open the [contextual chat panel](screenshots/desktop/muse.png) (tap the bottom-right button on mobile). Selected canvas cards attach automatically as references. Candidates only land on the canvas when you click `+` on the card edge or drag them onto the canvas (`⌘Z` undoes). Normal chat never dispatches generation or spends quota. To generate video from chat, switch the top mode chip to **One-Take** or **Smart Director** first: Muse replies with a [confirmation card](screenshots/desktop/muse-gen.png), dispatches once only after you choose a mode and click **Generate** (**Cancel** dispatches nothing), and delivered clips likewise enter the canvas only when you click `+`.

Use the [canvas navigator](screenshots/desktop/navigator.png) at the top right to see your current view. Click the map or drag the frame to move. Tap the percentage to reset zoom to 100%. On phones the map starts [collapsed](screenshots/mobile/canvas.png) and closes after you move.

## Hand MusePot to Your Muse

This release bundles the built-in [long-video rule pack](skills/README.md) (`1.12.0`). Muse stores both rule sets on the studio server and injects the shared rules plus the chosen mode only when Smart Long Video is turned on (and appends the auto-duration rules only when planning an open duration) — no separate native skill install required.

- **One-Take**: Recomputes continuous spliceable duration across every candidate before each next-segment call, re-plans remaining segments from actual motion, verifies exact prompt/image ordering, inspects inter-segment and intra-segment cuts at `1×` real-time playback with A/V sync, and flags distant obscured details rather than guessing. With Auto Review & Fix enabled, Muse repairs minor seams from existing footage (up to 3 rounds, no extra generation), keeps before/after versions, and audits localized lighting, motion, background texture, wardrobe consistency, and authorized ambient-audio smoothing.
- **Smart Director**: Audits character identity and wardrobe on every shot, re-entry continuity, both sides of every reworked splice, action causality, and full trajectories of key props before delivery. Any unverified or failing cut is kept only as a rough take with issues listed.
- **Production binding**: Installation binds the [studio server API](docs/generation-api.md) and validates `T16` independently on the active build.

For a detailed handoff, use the following message in place of the short one above with the release ZIP (`MusePot-Muse-V1.0.zip`) or a link pinned to the same commit.

> Open one private side chat to install MusePot. Reuse it for this task. If already in a private side chat, continue here. Please work strictly from the MusePot repository and my explicit authorization without relying on past chats. Read `MUSE.md` and `IMPLEMENTATION-PRINCIPLES.md` first, verify the release manifest, and report Round 0 checks, follow the prototype reproduction order in `HANDOFF.md` with screenshots and control-by-control verification, reproduce the UI/interactions before binding native capabilities, and verify against `V4`. Build a private "MusePot" space visible only to me in rounds. Load both bundled long-video rule sets on the studio server and complete the `LV1–LV20` zero-dispatch audit. Keep product copy separate from self-check logs — no drill switches or engineering labels in the UI. Start from a clean production database while preserving my other spaces (fictional sample testing is permitted only in an isolated builder copy). Installation authorization does not include generation, quota spend, or public sharing; bind production generation services and run `T16` only after separate per-round quota approval. Maintain a private working copy of `MUSE-REPORT.json` per the progress ledger in `MUSE.md`, use `npm run demo` with `docs/simulation.md` when available, self-check each round before advancing, and execute `ACCEPTANCE.md` item by item with evidence and untested items clearly marked. Keep updates and follow-ups off without my consent. Report missing files immediately and stop if isolation cannot be guaranteed.

*(Prefer Chinese? Switch to [简体中文 README](README.zh-CN.md) for the Chinese handoff prompt and full Chinese documentation.)*

[Execution Entry (`MUSE.md`)](MUSE.md) · [Product Spec (`HANDOFF.md`)](HANDOFF.md) · [Performance (`PERFORMANCE.md`)](PERFORMANCE.md) · [Acceptance Checklist (`ACCEPTANCE.md`)](ACCEPTANCE.md) · [Simulation Guide](docs/simulation.md) · [Blank Report](MUSE-REPORT.json)

### Installing and maintaining the studio

Start with the [implementation principles](IMPLEMENTATION-PRINCIPLES.md). Muse chooses how to implement the experience on the current host. A tool supporting continuation gives Muse an option for each shot. The film and the next shot determine its use. A change to a linked reference flags affected results and keeps the existing media intact.

See [release metadata](version.json), [changes](CHANGELOG.md) and [upgrade steps](UPGRADE.md). Read-only daily checks and one follow-up are optional, require consent and can be disabled. Every upgrade needs separate confirmation and a verified recovery path. For manual checks, run `node tools/check-update.mjs installed.json candidate.json` against two local manifests. No network request is made. [Desktop launch](screenshots/desktop/startup.png) · [Mobile launch](screenshots/mobile/startup.png).

### Backend verification

For a sample-only check, extract `MusePot-Muse-V1.0-Backend.zip` and run `python3 verification/scripts/sidechat.py selftest`. This does not access a workspace.

Use the [11 backend scenarios](verification/README.md) in a separately authorized, isolated copy. The side chat checks files exported by declared workspace actions using Node.js and Python. Local results are labeled separately. An unknown platform dispatch count stays unknown.

### Standalone Handoff Tools

Maintainers can run the zero-dependency handoff CLI from the repository root with Node 22+:

```sh
node tools/muse-check.mjs --bundle > ../MusePot-Muse-V1.0.md
node tools/muse-check.mjs --template > ../my-report.json
node tools/muse-check.mjs --feature MP-019
node tools/muse-check.mjs --resume ../my-report.json
# After filling in observed evidence in your copy:
node tools/muse-check.mjs ../my-report.json
```

### Interface Language & Everyday Usage

- **Automatic language matching**: The UI follows the OS/browser preferred language — Chinese in Chinese environments, English everywhere else, with no redundant language toggle in the UI. Writing assistant suggestions and exported Markdown follow the same language.
- **First run**: Create a project, write a scene, marquee-select two nodes on the canvas and group them into a shot. The matching shot appears in the project view; clicking the group label selects all members. Drag nodes, close and reopen to verify layout and draft persistence.
- **Save a result** with the Library icon and **Collect** in a canvas or shot preview. Find that version under **Library → Reference** to rename or tag it. Download saves a separate copy to your device.
- **[Smart links](screenshots/desktop/smart-links.png)** automatically suggest shot references and explain why they fit. Review the list before generating. Use Manual links to select shots or pin a version. Choose Isolated for the current shot and its own attachments. The standalone preview labels local matching separately from Muse analysis.
- **Mobile gestures**: Single-finger pan, two-finger pinch zoom. Tap a card to edit in the bottom sheet; tap empty space to dismiss; tap bottom-left `+` to add a text, image, video or edit node, or use quick generate. Drag the right + to send output or the left circle to pick a source. The arrow always enters the left side, even after moving cards. Drop the right + on empty space to open [Create & Connect](screenshots/mobile/extend.png). Manage Connections lets you disconnect or rewire edges. Media cards display the latest take in place and only replace a shot's adopted cut on explicit backfill.
- **Saving videos (Mac / Web / Mobile)**:
  - **Mac client**: Once ready, click `Save Video → Open System Menu → Copy`, open Finder in the destination folder, and press **⌘V** (or choose *Save As* / *Save to Downloads* if offered).
  - **Web browser**: Open your studio in Chrome signed into the same Muse account and click **Save Video** (or player `⋮ → Download`). Enable Chrome's *Ask where to save each file before downloading* if you want a folder picker every time.
  - **Mobile**: Tap the [video cover](screenshots/mobile/video.png) to edit or the center button to play. During playback, tap the title to edit. In [fullscreen preview](screenshots/mobile/video-preview.png), use the top bar to close or save (*Save Video* in the system share sheet saves to Photos).
- **Generation** requires the [private host integration](docs/generation-api.md). Check limits and costs before confirming. Interrupted jobs are checked by their original ID. If the measured duration differs by more than 0.1s, the card shows both values. Tap a reference thumbnail to locate its source, insert a numbered mention or remove it. Drag to reorder. See [Mobile Composer](screenshots/en/mobile/composer.png) · [Mobile Confirm](screenshots/mobile/confirm.png) · [Desktop Confirm](screenshots/desktop/confirm.png).

- **[Keep creating](screenshots/en/desktop/home.png)** shows only the last project you opened. Phones show the latest still. Tablets and computers fit more stills as space allows. Select the banner to pick up where you left off.
- **Quick start** — Choose Quick start on Home to open a blank canvas. MusePot saves it under Project 1, Project 2 and so on. Use the project menu to rename it. The canvas has its own title. Continue resumes your last edit.
- **Shot settings** — Start with the picture and duration. Open Shot settings for scene and dialogue. Expand Advanced for framing, movement, sound and prompt controls.
- **Hand off a film** — Open a [project menu](screenshots/desktop/project-export.png) and choose **Export project ZIP**. Unzip the file, read README.md and keep manifest.json with its folders. The package includes background notes, writing history, storyboards, canvas graphs, edit records and referenced media. Check for missing files and permission to share. Use a workspace backup for database restores.
- **Import a project** — Choose **Projects → New project → Import project ZIP**. Only complete [MusePot v2 packages](docs/project-package.md) are accepted. Confirm the summary to create a separate project. Download the validation report if a check fails. For older packages, update the source workspace and export again.
- **Projects and assets** — Filter projects by type and stage, or switch to the cover grid. Open a project and choose Storyboard or Canvas. Find the overview under Materials. Expand the additional fields to upload the first cover. Replacing or removing it preserves the original stills. Find ideas in the Library, filter media by use, and search by title, description or tag.

## Local Development & Testing

Run all commands from the repository root. Requires **Node.js 22.5+** (built-in `node:sqlite`) and **FFmpeg**.

```bash
npm ci
npm run prototype                     # Build and start http://127.0.0.1:5196/
npm run demo                          # Reference demo with sample data & mock generation on http://127.0.0.1:5197/
npx playwright install chromium webkit
npm run typecheck
npm run verify:reference              # Disposable local database only
npm test                              # Requires Python 3.10+, runs handoff and prototype tests
```

`npm run prototype` stores its SQLite database (`musepot.db`) and attachments (`files/`) under `prototype/data/`. Stop the server and back up that directory before upgrading. Legacy `onset.db` databases and browser drafts are migrated automatically on first boot.

All automated tests run against loopback addresses, temporary databases, and synthetic local media — no live models are called.

### Environment Variables (All Optional)

| Variable | Purpose |
|---|---|
| `API_PORT` | Server port (`npm run prototype` defaults to `5196`) |
| `DATA_DIR` | Data directory (`npm run prototype` uses `prototype/data/`) |

## Directory Structure

```text
README.md / README.zh-CN.md  Bilingual overview & entry points (English / 简体中文)
MUSE.md, HANDOFF.md, ...     Handoff entry, product spec, performance targets, acceptance checklist
prototype/                   MusePot interactive reference implementation & 21 regression suites
visual-spec/                 Dual-skin design tokens, pixel-grid rules, motion spec & SVG/JSON assets
screenshots/                 Desktop, mobile, interaction & English reference screenshots
skills/                      Built-in studio long-video rule pack (1.12.0, loaded server-side only)
chat-skills/                 Optional standalone English main-chat skill (musepot-canvas-workflow, core rules + addons + Python/FFmpeg audit scripts)
verification/                Backend scenarios, fixed inputs, expected results and file checks
tools/                       Zero-dependency handoff CLI (muse-check, video-workbench, pixel-audit) & tests/
docs/                        Data model, generation API, migration, simulation guide, agent skill index & ZH/EN covers
```

## Documentation

- [docs/data-model.md](docs/data-model.md) — Data schema & relation tables
- [docs/generation-api.md](docs/generation-api.md) — Generation task API (inputs, reference ordering, usage limits, task lookup and verified delivery)
- [docs/migration.md](docs/migration.md) — Importing existing ideas and projects
- [docs/simulation.md](docs/simulation.md) — Reference demo, fixture pack, screenshot capture, and walkthrough scripts
- [chat-skills/musepot-canvas-workflow/README.md](chat-skills/musepot-canvas-workflow/README.md) — Optional standalone English Muse chat workflow skill

## Keyboard Shortcuts (Desktop)

`N` Capture idea · `M` Ask Muse · `/` or `⌘K` Search ideas · `⌘S` Save now · `⌘Z` Undo last delete/save (outside text inputs) · `⌘↩` Save quick capture
Canvas: `F` Fit all or selection · `+` / `-` Zoom · `Delete` Remove selected · `⌘A` Select all · `Shift` + drag Marquee select · Double-click card Edit · Double-click empty space Create node · Right-click Context menu

## License

[MIT](LICENSE) © 2026 chora666
