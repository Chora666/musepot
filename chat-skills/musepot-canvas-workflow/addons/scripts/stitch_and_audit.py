#!/usr/bin/env python3
"""MusePot Standalone Chat Add-on: Frame-exact video stitcher & delivery auditor.

Uses Python 3 standard library + local ffmpeg/ffprobe only.
Zero network calls, zero third-party packages.

Capabilities:
  - Validates half-open zero-indexed intervals [in_frame, out_frame) against decoded frame counts (LV12).
  - Supports --dry-run to audit net-frame budget and seam map before rendering.
  - Uses lossless stream-copy concat ONLY when all clips are untrimmed & stream-identical;
    otherwise runs frame-exact video trim + synchronized audio trim (preventing LV15 A/V desync).
  - Independently re-decodes the actual written MP4 via ffprobe to verify exact frame count,
    video/audio/container durations (<= 1 frame tolerance), byte size, and SHA-256 (LV14/LV15).
"""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from fractions import Fraction
from typing import Any, Dict, List, Optional


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def parse_rate(rate_str: Optional[str]) -> Optional[Fraction]:
    if not rate_str or rate_str in ("0/0", "N/A"):
        return None
    try:
        val = Fraction(rate_str)
        return val if val > 0 else None
    except (ValueError, ZeroDivisionError):
        return None


def require_binaries() -> None:
    for tool in ("ffmpeg", "ffprobe"):
        if shutil.which(tool) is None:
            raise RuntimeError(f"Required local binary '{tool}' not found in PATH.")


def probe_media(path: str) -> Dict[str, Any]:
    v_cmd = [
        "ffprobe",
        "-v", "error",
        "-select_streams", "v:0",
        "-count_frames",
        "-show_entries",
        "stream=codec_name,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_read_frames,nb_frames,duration:format=duration,size",
        "-of", "json",
        path,
    ]
    v_proc = subprocess.run(v_cmd, capture_output=True, text=True, check=False)
    if v_proc.returncode != 0:
        raise RuntimeError(f"ffprobe failed on {path}: {v_proc.stderr.strip()}")
    v_data = json.loads(v_proc.stdout)
    v_streams = v_data.get("streams") or []
    if not v_streams:
        raise RuntimeError(f"No video stream found in {path}")
    vs = v_streams[0]
    fmt = v_data.get("format") or {}

    fps_frac = parse_rate(vs.get("avg_frame_rate")) or parse_rate(vs.get("r_frame_rate"))
    if fps_frac is None:
        raise RuntimeError(f"Could not determine FPS for {path}")

    nb_read = vs.get("nb_read_frames")
    nb_hdr = vs.get("nb_frames")
    if nb_read and str(nb_read).isdigit():
        frame_count = int(nb_read)
    elif nb_hdr and str(nb_hdr).isdigit():
        frame_count = int(nb_hdr)
    else:
        raise RuntimeError(f"Could not determine decoded frame count for {path}")

    a_cmd = [
        "ffprobe",
        "-v", "error",
        "-select_streams", "a:0",
        "-show_entries", "stream=codec_name,sample_rate,channels,duration",
        "-of", "json",
        path,
    ]
    a_proc = subprocess.run(a_cmd, capture_output=True, text=True, check=False)
    a_streams = json.loads(a_proc.stdout).get("streams", []) if a_proc.returncode == 0 else []
    audio = None
    if a_streams:
        as0 = a_streams[0]
        audio = {
            "codec": as0.get("codec_name"),
            "sample_rate": int(as0["sample_rate"]) if as0.get("sample_rate") else None,
            "channels": int(as0["channels"]) if as0.get("channels") else None,
            "duration_sec": float(as0["duration"]) if as0.get("duration") not in (None, "N/A") else None,
        }

    v_dur = float(vs["duration"]) if vs.get("duration") not in (None, "N/A") else (frame_count / float(fps_frac))
    c_dur = float(fmt["duration"]) if fmt.get("duration") not in (None, "N/A") else v_dur

    return {
        "path": os.path.abspath(path),
        "size_bytes": os.path.getsize(path),
        "sha256": sha256_file(path),
        "codec": vs.get("codec_name"),
        "pix_fmt": vs.get("pix_fmt"),
        "width": int(vs["width"]),
        "height": int(vs["height"]),
        "fps_fraction": f"{fps_frac.numerator}/{fps_frac.denominator}",
        "fps": float(fps_frac),
        "frame_count": frame_count,
        "video_duration_sec": round(v_dur, 6),
        "container_duration_sec": round(c_dur, 6),
        "has_audio": audio is not None,
        "audio": audio,
    }


def resolve_clip_path(plan_path: str, raw_clip_path: str) -> str:
    if os.path.isabs(raw_clip_path):
        return raw_clip_path
    rel_to_plan = os.path.join(os.path.dirname(os.path.abspath(plan_path)), raw_clip_path)
    if os.path.exists(rel_to_plan):
        return os.path.abspath(rel_to_plan)
    return os.path.abspath(raw_clip_path)


def can_lossless_concat(entries: List[Dict[str, Any]], target_fps: float) -> bool:
    if not entries:
        return False
    first = entries[0]["probe"]
    for item in entries:
        p = item["probe"]
        if item["in_frame"] != 0 or item["out_frame"] != p["frame_count"]:
            return False
        if abs(p["fps"] - target_fps) > 0.01:
            return False
        if (p["codec"], p["width"], p["height"], p["pix_fmt"], p["has_audio"]) != (
            first["codec"], first["width"], first["height"], first["pix_fmt"], first["has_audio"]
        ):
            return False
        if p["has_audio"]:
            a1 = p["audio"]
            a0 = first["audio"]
            if (a1["codec"], a1["sample_rate"], a1["channels"]) != (
                a0["codec"], a0["sample_rate"], a0["channels"]
            ):
                return False
    return True


def run_lossless_concat(entries: List[Dict[str, Any]], out_path: str) -> None:
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as tf:
        list_path = tf.name
        for item in entries:
            escaped = item["probe"]["path"].replace("'", "'\\''")
            tf.write(f"file '{escaped}'\n")
    try:
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel", "error",
            "-y",
            "-f", "concat",
            "-safe", "0",
            "-i", list_path,
            "-c", "copy",
            "-movflags", "+faststart",
            out_path,
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            raise RuntimeError(f"Lossless concat failed: {proc.stderr.strip()}")
    finally:
        if os.path.exists(list_path):
            os.remove(list_path)


def run_frame_exact_stitch(
    entries: List[Dict[str, Any]],
    target_fps: float,
    out_path: str,
    crf: int,
) -> Dict[str, Any]:
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    ref_w = entries[0]["probe"]["width"]
    ref_h = entries[0]["probe"]["height"]
    any_audio = any(item["probe"]["has_audio"] for item in entries)

    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]
    for item in entries:
        cmd.extend(["-i", item["probe"]["path"]])

    filters: List[str] = []
    concat_inputs: List[str] = []
    synthesized_silence_clips: List[int] = []

    for idx, item in enumerate(entries):
        p = item["probe"]
        in_f = item["in_frame"]
        out_f = item["out_frame"]
        fps = p["fps"]
        in_sec = in_f / fps
        out_sec = out_f / fps
        seg_dur = (out_f - in_f) / fps

        v_chain = [f"[{idx}:v]trim=start_frame={in_f}:end_frame={out_f}", "setpts=PTS-STARTPTS"]
        if p["width"] != ref_w or p["height"] != ref_h:
            v_chain.append(f"scale={ref_w}:{ref_h}:force_original_aspect_ratio=decrease")
            v_chain.append(f"pad={ref_w}:{ref_h}:(ow-iw)/2:(oh-ih)/2")
        v_chain.append("setsar=1")
        if abs(fps - target_fps) > 0.01:
            v_chain.append(f"fps={target_fps}")
        filters.append(",".join(v_chain) + f"[v{idx}]")

        if any_audio:
            if p["has_audio"]:
                filters.append(
                    f"[{idx}:a]atrim=start={in_sec:.9f}:end={out_sec:.9f},"
                    f"asetpts=PTS-STARTPTS,aresample=48000,"
                    f"aformat=sample_fmts=fltp:channel_layouts=stereo[a{idx}]"
                )
            else:
                synthesized_silence_clips.append(idx)
                filters.append(
                    f"anullsrc=r=48000:cl=stereo:d={seg_dur:.9f}[a{idx}]"
                )
            concat_inputs.append(f"[v{idx}][a{idx}]")
        else:
            concat_inputs.append(f"[v{idx}]")

    n = len(entries)
    if any_audio:
        filters.append(f"{''.join(concat_inputs)}concat=n={n}:v=1:a=1[vout][aout]")
    else:
        filters.append(f"{''.join(concat_inputs)}concat=n={n}:v=1:a=0[vout]")

    cmd.extend(["-filter_complex", ";".join(filters), "-map", "[vout]"])
    if any_audio:
        cmd.extend(["-map", "[aout]"])

    cmd.extend([
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", str(crf),
        "-pix_fmt", "yuv420p",
        "-fps_mode", "cfr",
        "-r", str(target_fps),
    ])
    if any_audio:
        cmd.extend(["-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2"])
    cmd.extend(["-movflags", "+faststart", out_path])

    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"Frame-exact stitch failed: {proc.stderr.strip()}")

    return {
        "any_audio": any_audio,
        "synthesized_silence_clip_indices": synthesized_silence_clips,
        "output_resolution": f"{ref_w}x{ref_h}",
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Zero-dependency [in, out) frame-exact video stitcher & LV12/LV14/LV15 auditor."
    )
    parser.add_argument("--plan", required=True, help="Path to JSON Edit Decision List (EDL)")
    parser.add_argument("--out", default=None, help="Output MP4 path (required unless --dry-run)")
    parser.add_argument("--audit-json", default=None, help="Optional path to save full audit report JSON")
    parser.add_argument("--dry-run", action="store_true", help="Validate [in, out) ledger and seams without rendering")
    parser.add_argument("--no-strict", action="store_true", help="Allow kept_frames != target_frames during stitch")
    parser.add_argument("--crf", type=int, default=18, help="H.264 CRF quality for re-encoded stitches (default: 18)")
    args = parser.parse_args()

    try:
        require_binaries()
        if not args.dry_run and not args.out:
            raise ValueError("--out is required unless --dry-run is set.")

        with open(args.plan, "r", encoding="utf-8") as f:
            plan = json.load(f)

        clips_spec = plan.get("clips")
        if not isinstance(clips_spec, list) or not clips_spec:
            raise ValueError("EDL 'clips' must be a non-empty array.")

        entries: List[Dict[str, Any]] = []
        for idx, c in enumerate(clips_spec):
            clip_path = resolve_clip_path(args.plan, c["path"])
            if not os.path.isfile(clip_path):
                raise FileNotFoundError(f"Clip #{idx} not found: {clip_path}")
            p = probe_media(clip_path)
            in_f = int(c.get("in_frame", 0))
            out_f = int(c.get("out_frame", p["frame_count"]))
            if in_f < 0 or out_f > p["frame_count"] or in_f >= out_f:
                raise ValueError(
                    f"Clip #{idx} ({os.path.basename(clip_path)}) invalid half-open interval "
                    f"[{in_f}, {out_f}) for decoded frame_count={p['frame_count']}."
                )
            entries.append({
                "clip_index": idx,
                "in_frame": in_f,
                "out_frame": out_f,
                "kept_frames": out_f - in_f,
                "last_kept_frame": out_f - 1,
                "probe": p,
            })

        target_fps = float(plan.get("target_fps") or entries[0]["probe"]["fps"])
        target_frames = int(plan["target_frames"]) if plan.get("target_frames") is not None else None
        kept_frames = sum(e["kept_frames"] for e in entries)
        deficit_frames = (target_frames - kept_frames) if target_frames is not None else 0

        # Build delivered timeline and seam table
        cursor = 0
        timeline: List[Dict[str, Any]] = []
        seams: List[Dict[str, Any]] = []
        for i, e in enumerate(entries):
            seg_start = cursor
            seg_end = cursor + e["kept_frames"]
            timeline.append({
                "clip_index": i,
                "source_path": e["probe"]["path"],
                "source_sha256": e["probe"]["sha256"],
                "source_interval": [e["in_frame"], e["out_frame"]],
                "source_last_kept_frame": e["last_kept_frame"],
                "delivered_interval": [seg_start, seg_end],
                "kept_frames": e["kept_frames"],
                "source_has_audio": e["probe"]["has_audio"],
            })
            if i > 0:
                prev = entries[i - 1]
                seams.append({
                    "seam_index": i,
                    "delivered_frame": seg_start,
                    "delivered_time_sec": round(seg_start / target_fps, 4),
                    "prev_clip_index": i - 1,
                    "prev_source_last_frame": prev["last_kept_frame"],
                    "next_clip_index": i,
                    "next_source_first_frame": e["in_frame"],
                })
            cursor = seg_end

        strict_mismatch = (target_frames is not None and kept_frames != target_frames)
        report: Dict[str, Any] = {
            "dry_run": args.dry_run,
            "target_fps": target_fps,
            "target_frames": target_frames,
            "kept_frames": kept_frames,
            "frame_deficit": max(0, deficit_frames),
            "frame_surplus": max(0, -deficit_frames),
            "expected_duration_sec": round(kept_frames / target_fps, 6),
            "timeline": timeline,
            "seams": seams,
        }

        if strict_mismatch and not args.no_strict:
            report["verdict"] = "FAIL"
            report["failure_reasons"] = [
                f"LV12 frame budget mismatch: kept_frames={kept_frames} != target_frames={target_frames} "
                f"(deficit={max(0, deficit_frames)}, surplus={max(0, -deficit_frames)})."
            ]
            if args.audit_json:
                with open(args.audit_json, "w", encoding="utf-8") as f:
                    json.dump(report, f, indent=2, ensure_ascii=False)
            print(json.dumps(report, indent=2, ensure_ascii=False))
            return 2

        if args.dry_run:
            report["verdict"] = "DRY_RUN_PASS" if not strict_mismatch else "DRY_RUN_MISMATCH"
            if args.audit_json:
                with open(args.audit_json, "w", encoding="utf-8") as f:
                    json.dump(report, f, indent=2, ensure_ascii=False)
            print(json.dumps(report, indent=2, ensure_ascii=False))
            return 0

        allow_lossless = bool(plan.get("allow_lossless_concat", True))
        if allow_lossless and can_lossless_concat(entries, target_fps):
            run_lossless_concat(entries, args.out)
            report["stitch_mode"] = "lossless_concat"
        else:
            stitch_meta = run_frame_exact_stitch(entries, target_fps, args.out, args.crf)
            report["stitch_mode"] = "frame_exact_reencode"
            report["stitch_details"] = stitch_meta

        # Independent post-encode re-decode audit on actual delivered file
        delivered = probe_media(args.out)
        report["delivered"] = delivered

        frame_tol_sec = (1.0 / target_fps) + 0.005
        av_tol_sec = (1.0 / target_fps) + 0.015
        expected_dur = kept_frames / target_fps
        failures: List[str] = []

        if delivered["frame_count"] != kept_frames:
            failures.append(
                f"Delivered frame count {delivered['frame_count']} != planned kept_frames {kept_frames}."
            )
        if abs(delivered["video_duration_sec"] - expected_dur) > frame_tol_sec:
            failures.append(
                f"Video duration {delivered['video_duration_sec']}s deviates from expected {expected_dur:.4f}s "
                f"by more than 1 frame ({frame_tol_sec:.4f}s)."
            )
        if abs(delivered["container_duration_sec"] - expected_dur) > av_tol_sec:
            failures.append(
                f"Container duration {delivered['container_duration_sec']}s deviates from expected {expected_dur:.4f}s."
            )

        av_delta_sec: Optional[float] = None
        if delivered["has_audio"] and delivered["audio"] and delivered["audio"]["duration_sec"] is not None:
            av_delta_sec = round(delivered["audio"]["duration_sec"] - delivered["video_duration_sec"], 6)
            if abs(av_delta_sec) > av_tol_sec:
                failures.append(
                    f"LV15 A/V duration mismatch: audio - video = {av_delta_sec:+.4f}s (tolerance +/-{av_tol_sec:.4f}s)."
                )

        report["checks"] = {
            "exact_frame_count_match": delivered["frame_count"] == kept_frames,
            "av_duration_delta_sec": av_delta_sec,
            "human_playback_1x": "UNVERIFIED (automated file/frame/A-V check only; 1x visual & audio review still required)",
        }
        report["failure_reasons"] = failures
        report["verdict"] = "PASS" if not failures else "FAIL"

        if args.audit_json:
            os.makedirs(os.path.dirname(os.path.abspath(args.audit_json)), exist_ok=True)
            with open(args.audit_json, "w", encoding="utf-8") as f:
                json.dump(report, f, indent=2, ensure_ascii=False)

        print(json.dumps(report, indent=2, ensure_ascii=False))
        return 0 if not failures else 2
    except Exception as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
