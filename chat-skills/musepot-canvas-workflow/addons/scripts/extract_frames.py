#!/usr/bin/env python3
"""MusePot Standalone Chat Add-on: Zero-dependency video frame extractor.

Uses Python 3 standard library + local ffmpeg/ffprobe only.
Zero network calls, zero third-party packages, zero modification of source media.

Modes:
  - overview : Evenly spaced frames across [0, frame_count - 1] (always includes first & last).
  - seam     : Every consecutive frame in [center - radius, center + radius] at native resolution.
  - frames   : Explicit comma-separated zero-indexed frame numbers (e.g. 0,48,179,180).
"""

import argparse
import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
from fractions import Fraction
from typing import Any, Dict, List, Optional, Tuple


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


def probe_video(path: str) -> Dict[str, Any]:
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
        raise RuntimeError(f"Could not determine exact decoded frame count for {path}")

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
    audio_info = None
    if a_streams:
        as0 = a_streams[0]
        audio_info = {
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
        "fps": round(float(fps_frac), 6),
        "frame_count": frame_count,
        "video_duration_sec": round(v_dur, 6),
        "container_duration_sec": round(c_dur, 6),
        "has_audio": audio_info is not None,
        "audio": audio_info,
    }


def select_indices(meta: Dict[str, Any], args: argparse.Namespace) -> List[int]:
    n = meta["frame_count"]
    fps = meta["fps"]
    if n <= 0:
        raise ValueError("Video has 0 decoded frames.")

    if args.mode == "overview":
        count = max(1, min(args.count, n))
        if count == 1:
            return [0]
        if count == n:
            return list(range(n))
        indices = sorted({int(round(i * (n - 1) / (count - 1))) for i in range(count)})
        return indices

    if args.mode == "seam":
        if args.center_frame is not None:
            center = args.center_frame
        elif args.center_time is not None:
            center = int(round(args.center_time * fps))
        else:
            raise ValueError("--mode seam requires --center-frame or --center-time.")
        if args.radius_sec is not None:
            radius = max(0, int(round(args.radius_sec * fps)))
        else:
            radius = max(0, args.radius)
        start = max(0, center - radius)
        end = min(n - 1, center + radius)
        if start > end:
            raise ValueError(f"Center frame {center} is outside valid frame range [0, {n - 1}].")
        return list(range(start, end + 1))

    if args.mode == "frames":
        if not args.frames:
            raise ValueError("--mode frames requires --frames (e.g. --frames 0,48,179,180).")
        parsed = []
        for token in args.frames.split(","):
            token = token.strip()
            if not token:
                continue
            idx = int(token)
            if idx < 0 or idx >= n:
                raise ValueError(f"Frame index {idx} out of range [0, {n - 1}].")
            parsed.append(idx)
        indices = sorted(set(parsed))
        if not indices:
            raise ValueError("No valid frame indices parsed from --frames.")
        return indices

    raise ValueError(f"Unsupported mode: {args.mode}")


def build_select_expr(indices: List[int]) -> str:
    if len(indices) >= 2 and indices == list(range(indices[0], indices[-1] + 1)):
        return f"between(n\\,{indices[0]}\\,{indices[-1]})"
    return "+".join(f"eq(n\\,{i})" for i in indices)


def ffmpeg_has_filter(name: str) -> bool:
    proc = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        return False
    return f" {name} " in proc.stdout


def extract_frames(
    video_path: str,
    meta: Dict[str, Any],
    indices: List[int],
    out_dir: str,
    img_format: str,
    contact_sheet: bool,
    tile_width: int,
) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    os.makedirs(out_dir, exist_ok=True)
    ext = "png" if img_format == "png" else "jpg"
    tmp_pattern = os.path.join(out_dir, f"_raw_%06d.{ext}")

    # Clean any stale temporary files
    for fname in os.listdir(out_dir):
        if fname.startswith("_raw_") and fname.endswith(f".{ext}"):
            os.remove(os.path.join(out_dir, fname))

    select_expr = build_select_expr(indices)
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel", "error",
        "-y",
        "-i", video_path,
        "-vf", f"select='{select_expr}'",
        "-fps_mode", "passthrough",
        "-frame_pts", "0",
    ]
    if ext == "jpg":
        cmd.extend(["-q:v", "2"])
    cmd.append(tmp_pattern)

    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg frame extraction failed: {proc.stderr.strip()}")

    raw_files = sorted(
        f for f in os.listdir(out_dir) if f.startswith("_raw_") and f.endswith(f".{ext}")
    )
    if len(raw_files) != len(indices):
        raise RuntimeError(
            f"Frame extraction count mismatch: requested {len(indices)} frames, got {len(raw_files)}."
        )

    fps = meta["fps"]
    records: List[Dict[str, Any]] = []
    for raw_name, frame_idx in zip(raw_files, indices):
        ts = frame_idx / fps
        final_name = f"frame_{frame_idx:06d}_{ts:06.3f}s.{ext}"
        src = os.path.join(out_dir, raw_name)
        dst = os.path.join(out_dir, final_name)
        os.replace(src, dst)
        records.append({
            "frame": frame_idx,
            "time_sec": round(ts, 4),
            "file": os.path.abspath(dst),
            "filename": final_name,
        })

    sheet_path: Optional[str] = None
    if contact_sheet and records:
        cols = min(4, len(records))
        rows = int(math.ceil(len(records) / float(cols)))
        sheet_path = os.path.abspath(os.path.join(out_dir, "contact_sheet.png"))

        # Build concat list of extracted frames to preserve exact order in tile grid
        list_file = os.path.join(out_dir, "_sheet_inputs.txt")
        with open(list_file, "w", encoding="utf-8") as f:
            for rec in records:
                escaped = rec["file"].replace("'", "'\\''")
                f.write(f"file '{escaped}'\n")

        vf_parts = [f"scale={tile_width}:-2"]
        if ffmpeg_has_filter("drawtext"):
            vf_parts.append(
                "drawtext=text='#%{n}':x=8:y=8:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=4"
            )
        vf_parts.append(f"tile={cols}x{rows}:padding=6:margin=6:color=0x18181b")

        sheet_cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel", "error",
            "-y",
            "-f", "concat",
            "-safe", "0",
            "-i", list_file,
            "-vf", ",".join(vf_parts),
            "-frames:v", "1",
            sheet_path,
        ]
        s_proc = subprocess.run(sheet_cmd, capture_output=True, text=True, check=False)
        if os.path.exists(list_file):
            os.remove(list_file)
        if s_proc.returncode != 0:
            sheet_path = None

    return records, sheet_path


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Zero-dependency local frame extractor for MusePot video continuity & seam audits."
    )
    parser.add_argument("video", help="Input video file path")
    parser.add_argument(
        "--mode",
        choices=("overview", "seam", "frames"),
        default="overview",
        help="Extraction mode (default: overview)",
    )
    parser.add_argument("--count", type=int, default=8, help="Number of frames for overview mode (default: 8)")
    parser.add_argument("--center-frame", type=int, default=None, help="0-indexed center frame for seam mode")
    parser.add_argument("--center-time", type=float, default=None, help="Center timestamp in seconds for seam mode")
    parser.add_argument("--radius", type=int, default=12, help="Half-window in frames for seam mode (default: 12)")
    parser.add_argument("--radius-sec", type=float, default=None, help="Half-window in seconds for seam mode (overrides --radius)")
    parser.add_argument("--frames", type=str, default=None, help="Comma-separated 0-indexed frames for frames mode")
    parser.add_argument("--format", choices=("png", "jpg"), default="png", help="Output image format (default: png)")
    parser.add_argument("--contact-sheet", action="store_true", help="Also generate a tiled contact_sheet.png")
    parser.add_argument("--tile-width", type=int, default=360, help="Tile width in pixels for contact sheet (default: 360)")
    parser.add_argument("--out", required=True, help="Output directory for extracted frames and manifest.json")
    args = parser.parse_args()

    try:
        require_binaries()
        if not os.path.isfile(args.video):
            raise FileNotFoundError(f"Input video not found: {args.video}")
        meta = probe_video(args.video)
        indices = select_indices(meta, args)
        records, sheet_path = extract_frames(
            args.video, meta, indices, args.out, args.format, args.contact_sheet, args.tile_width
        )
        manifest = {
            "mode": args.mode,
            "source": meta,
            "extracted_count": len(records),
            "frames": records,
            "contact_sheet": sheet_path,
        }
        manifest_path = os.path.abspath(os.path.join(args.out, "manifest.json"))
        with open(manifest_path, "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=2, ensure_ascii=False)
        print(json.dumps(manifest, indent=2, ensure_ascii=False))
        return 0
    except Exception as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
