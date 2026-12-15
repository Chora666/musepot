# Standalone Chat Add-on · Silent Continuation Routing & Script Execution

> **Modular Add-on (`addons/`)**: This file extends the Core Workbench specs (`references/long-take-spec.md`, `references/director-spec.md`) for standalone Muse chat execution. It never weakens or replaces any `LV7`–`LV20` gate, and can be removed independently without breaking Core.

---

## 1. Silent Continuation Capability Routing (Never Ask the User)

Do **not** ask the user whether their Muse environment supports snapshot continuation (`resume_from_snapshot_id`). Inspect the active video tool's parameter schema and the prior clip's actual response payload **silently** before drafting Segment `N+1`, then weigh the next shot's purpose, motion, identity, scene, trim and reference constraints. These are options to evaluate for each segment. Capability alone never decides the cut or requires continuation.

| Active Mode | Tool & Prior-Clip Condition (Verified Silently) | Continuation Strategy |
|---|---|---|
| **One-Take** (`long-take-spec.md`) | Tool schema exposes `resume_from_snapshot_id` **AND** prior clip returned a valid `snapshot_id` **AND** prior clip's tail is clean (no bad-tail truncation required) | **Consider `resume_from_snapshot_id` when it serves the next shot** (alongside fixed `@Ref` anchors if the tool accepts both). Still decode and run full `LV12`–`LV17` checks on the returned clip—especially checking Frame 0 for duplicate frames or startup stall. |
| **One-Take** (`long-take-spec.md`) | Prior clip's tail has defects and must be trimmed mid-clip (meaning `snapshot_id` points to a corrupted tail) **OR** tool schema has no `resume_from_snapshot_id` | **Do NOT use `resume_from_snapshot_id`.** Trim defective frames if needed. Choose clean motion references around the seam and original `@Ref` anchors as the shot requires. Use `addons/scripts/extract_frames.py --mode seam` when appropriate. |
| **AI Director** (`director-spec.md`) | Intentionally cutting to a new camera angle, framing, or shot size | **Do NOT chain `resume_from_snapshot_id`** (it tends to lock the previous camera setup and fight the cut). Use explicit ordered `@Ref` identity/location anchors per `LV7`. Only consider `resume_from_snapshot_id` when two consecutive clips intentionally keep the exact same camera setup and the prior tail is clean. |

Record the decision and the exact continuation mechanism used (`resume_from_snapshot_id` vs. `clean-seam @Ref frames`) and verified tool receipt in the `LV13` input log.

---

## 2. Progressive Stage Loading (`addons/lv-index.md`)

To keep context focused without ever weakening `LV7`–`LV20`, use **[addons/lv-index.md](lv-index.md)** (`#lv-index`):
- **Strict tier (`#lv-strict`, default)**: Keeps **all** core anti-failure gates active (`AI Director`: `LV7`–`LV11`; `One-Take`: `LV12`–`LV17`), loading only conditional branches (`LV20` auto-duration planning, `LV18`–`LV19` repair when `Auto Review & Repair: On`, and Read-Only Blind Audit) when their stage is actually entered.
- **Light draft tier (`#lv-light`, explicit user request only)**: Never auto-selected. Runs baseline gates (`LV7`/`LV9`/`LV10` or `LV12`–`LV15`) with mandatory escalation on glaring defects, and stamps output `DRAFT (Light tier)`.

---

## 3. Local Zero-Dependency Helper Scripts (`addons/scripts/`)

Both scripts use **Python 3 standard library + local `ffmpeg`/`ffprobe` only**—zero pip installs, zero network access, zero credential reads. If the chat environment lacks shell/FFmpeg access, fall back cleanly to honest manual reporting and mark unverifiable checks `Unverified`.

### A. Frame Extraction for Inspection (`addons/scripts/extract_frames.py`)

Use after **every** clip arrives (before dispatching the next clip) and on the **final delivered MP4**:

```bash
# 1. Overview audit (evenly spaced frames including frame 0 & last frame + metadata/SHA-256)
python3 addons/scripts/extract_frames.py seg1.mp4 --mode overview --count 8 --out ./audit/seg1_overview

# 2. Seam-window frame-by-frame inspection (±18 frames around frame 180, exact native resolution)
python3 addons/scripts/extract_frames.py final.mp4 --mode seam --center-frame 180 --radius 18 --out ./audit/seam_01

# 3. Extract exact frame indices (e.g., for LV7/LV8/LV16 native-pixel comparison or clean-seam @Ref)
python3 addons/scripts/extract_frames.py seg1.mp4 --mode frames --frames 0,96,178,179 --out ./audit/seg1_refs
```

Pass `--contact-sheet` to additionally render a labeled frame grid PNG for quick visual review (never altering the raw native PNG frames).

### B. Frame-Exact Stitch & Delivery Audit (`addons/scripts/stitch_and_audit.py`)

Replaces error-prone mental frame math and ad-hoc FFmpeg commands with deterministic `[in, out)` net-frame validation (`LV12`), synchronized A/V trimming (`LV15`), and post-encode `ffprobe` + SHA-256 verification (`LV14`):

```bash
# 1. Dry-run LV12 net-frame & seam math before rendering (zero files written)
python3 addons/scripts/stitch_and_audit.py --plan edl.json --dry-run

# 2. Render single MP4 and immediately re-decode & audit the actual output file
python3 addons/scripts/stitch_and_audit.py --plan edl.json --out final.mp4 --audit-json final_audit.json
```

Minimal `edl.json` schema (half-open `[in_frame, out_frame)`, zero-indexed):

```json
{
  "target_fps": 24,
  "target_frames": 360,
  "allow_lossless_concat": true,
  "clips": [
    { "path": "seg1.mp4", "in_frame": 0, "out_frame": 180 },
    { "path": "seg2.mp4", "in_frame": 12, "out_frame": 192 }
  ]
}
```

> **Honesty Reminder (`LV14`)**: `stitch_and_audit.py` proves file integrity, exact decoded frame count, seam mapping, audio/video duration alignment (`≤ 1 frame`), and SHA-256. It does **not** substitute for human or real-time 1× playback inspection—the audit JSON explicitly marks `human_playback_1x` as `UNVERIFIED` until 1× playback is actually completed.
