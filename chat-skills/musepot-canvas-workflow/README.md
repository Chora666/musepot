# MusePot Canvas Workflow & Smart Long Video (Optional Chat Skill)

An optional, standalone English Skill (`SKILL.md` + complete English translations of the Workbench core specs + modular chat add-ons) that brings **MusePot's infinite-canvas video workflow** and **Smart Long Video standards (`> 10s` One-Take & AI Director)** into a regular Muse chat thread—whether or not you have the MusePot Workbench open.

## When to Install / Use (Opt-In)

Install or invoke this optional skill whenever you want:
- **Videos longer than Muse's 10-second single-clip cap (`> 10s`, up to `30s`, or auto-paced)** — gives Muse the strict **One-Take (`LV12`–`LV19`)** and **AI Director (`LV7`–`LV11`)** multi-clip production, net-frame accounting, and continuity acceptance standards inside main chat.
- **Long continuous visual/action continuity across multiple clips** — locks character turnarounds, lighting/color palettes, ordered `@Ref1/@Ref2/@Ref3` dependencies, and seam-by-seam continuity review before chaining downstream clips.
- **Canvas-grade creative discipline in regular chat** — even for short `≤ 10s` clips, keeps story beats, reference assets, prompts, and pre-generation approval gates cleanly organized.

## Layered File Structure (Core vs. Add-ons)

The skill is intentionally split into two decoupled layers so the Core layer can be re-synced whenever the MusePot Workbench's built-in `skills/` (the source of truth) change, while chat-specific add-ons can be trimmed or removed independently:

### 1. Entry Router
- [`SKILL.md`](SKILL.md) — 5-stage infinite-canvas chat workflow (`Text Nodes` → `Reference Asset Pack` → `Node Wiring & Ordered @Refs` → `Duration Routing` → `Mandatory Generation Gate`), `LV20` auto-duration pacing, and layered router.

### 2. Core Layer (`references/` — Complete English Translations of the Built-In Workbench Specs)

These files are complete, section-by-section translations of `skills/` 1.12.0: every rule kept in the original order, nothing condensed. Only the loading trigger is adapted for chat, and steps the original assigns to the Workbench are done by the assistant or marked `Unverified`. Where they differ, the Chinese originals in `skills/` win.

- [`references/common-rules.md`](references/common-rules.md) — The shared **Common Execution Rules for Long Video** (task verification, working backward from net frames, reference choice, review and rework, evidence and delivery) plus **`LV20`** auto-duration pacing. Load it with whichever mode spec is used.

- [`references/long-take-spec.md`](references/long-take-spec.md) — Complete **One-Take (`LV12`–`LV19`)** production & acceptance spec: pre-dispatch candidate seam & net-frame deficit ledger, verbatim prompt/image audit, 1× playback scan, audio/video sync ledger, long-shot detail & anti-drift verification, zonal motion/luma/chroma audit, and 3-round non-generative repair ladder.
- [`references/director-spec.md`](references/director-spec.md) — Complete **AI Director (`LV7`–`LV11`)** production & acceptance spec: per-shot character identity audit, long-shot & re-entry check, post-rework seam re-verification, action causality audit, key-object trajectory tracking, and low-to-high cost rework ladder.

### 3. Modular Add-on Layer (`addons/` — Standalone Chat Extras, Removable Without Breaking Core)
- [`addons/lv-index.md`](addons/lv-index.md) (`#lv-index` `#lv-strict` `#lv-light`) — Slim `LV7`–`LV20` routing index defaulting to **Strict** (all core anti-failure gates `LV7`–`LV11` / `LV12`–`LV17` always on; only conditional stages `LV18`–`LV20` & blind audit load on demand) plus an explicit user-requested **Light Draft** mode (`DRAFT` label mandatory).
- [`addons/prompt-template.md`](addons/prompt-template.md) (`#six-part-shot-prompt`) — Original six-part cinematic shot prompt blueprint (Single Clip, One-Take Seg 1 & Seg 2+, AI Director Shot) with a strict **User-Draft Preservation Rule** (explicit polish only; never auto-injected at generation time).
- [`addons/continuation-routing.md`](addons/continuation-routing.md) (`#continuation-routing` `#local-scripts`) — Silent tool-capability routing (`resume_from_snapshot_id` vs. clean-seam reference frames, without nagging the user) and local script usage guide.
- [`addons/scripts/extract_frames.py`](addons/scripts/extract_frames.py) — Zero-dependency Python 3 + local `ffmpeg`/`ffprobe` script for overview sampling, seam-window consecutive frame extraction, exact frame index dumps, optional labeled contact sheets, and JSON metadata/SHA-256 output.
- [`addons/scripts/stitch_and_audit.py`](addons/scripts/stitch_and_audit.py) — Zero-dependency Python 3 + local `ffmpeg`/`ffprobe` script for deterministic `[in, out)` net-frame math (`--dry-run` supported), lossless concat or frame-accurate synchronized A/V trim+stitch, and post-encode `ffprobe` + SHA-256 verification.

All add-ons and `LV7`–`LV20` gates are also tag-indexed in [`../../docs/agent-skill-index.json`](../../docs/agent-skill-index.json) for on-demand lookup by the MusePot Sidebar Agent.

## Quick Local Script Usage (Optional)

Both scripts run 100% locally using Python 3 standard library and local `ffmpeg`/`ffprobe` (zero pip packages, zero network calls):

```bash
# Extract 8 overview frames + metadata & SHA-256
python3 addons/scripts/extract_frames.py seg1.mp4 --mode overview --count 8 --out ./audit/seg1

# Extract every frame ±18 frames around a seam at frame 180 (+ optional contact sheet)
python3 addons/scripts/extract_frames.py final.mp4 --mode seam --center-frame 180 --radius 18 --contact-sheet --out ./audit/seam1

# Verify [in, out) net-frame budget before rendering (LV12 dry run)
python3 addons/scripts/stitch_and_audit.py --plan edl.json --dry-run

# Stitch clips with synchronized A/V trimming and re-decode the output MP4 (LV14/LV15 audit)
python3 addons/scripts/stitch_and_audit.py --plan edl.json --out final.mp4 --audit-json final_audit.json
```

## Optional Installation

Attach or install `chat-skills/musepot-canvas-workflow/` (keeping `SKILL.md`, `references/`, and `addons/` together—or omit any file inside `addons/` if you only want the Core layer) as an optional chat skill in your Muse environment.

## Strict Isolation From Built-In Workbench Rules

- **`skills/`** holds MusePot's **workbench-inline long-video rule pack** (`delivery: workbench-inline`), loaded exclusively inside the MusePot Workbench server and never registered as a global chat skill.
- **`chat-skills/musepot-canvas-workflow/`** is a **standalone optional chat skill** for Muse main-chat conversations. Keep both directories separate.
