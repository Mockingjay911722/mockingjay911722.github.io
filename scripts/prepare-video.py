#!/usr/bin/env python3
"""Prepare short travel video clips safely for mockingjay911722.github.io.

What it does:
  1. Compresses a raw phone/camera video clip into a lightweight web-ready MP4
     (H.264 yuv420p, +faststart, <=1280px wide, muted by default for ambient banners).
  2. Strips ALL GPS, camera, and creation metadata (-map_metadata -1 -map_chapters -1).
  3. Extracts a matching poster image + 640px map thumbnail with zero EXIF metadata.
  4. Prints ready-to-paste YAML snippets for _data/places.yml (gallery:) and _posts/*.md (cover_video:).

Requires ffmpeg on PATH (macOS: brew install ffmpeg).

Usage:
  python3 scripts/prepare-video.py ~/Downloads/kyoto_walk.mov --slug kyoto-dawn --duration 10
  python3 scripts/prepare-video.py ~/Downloads/fjord.mov --slug fjord-ferry --start 3 --duration 12 --keep-audio
"""

import argparse
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path


def run(cmd):
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if res.returncode != 0:
        print(res.stderr, file=sys.stderr)
        sys.exit(res.returncode)


def main():
    parser = argparse.ArgumentParser(description="Compress and strip metadata from a short travel video.")
    parser.add_argument("input", help="Source video path (.mov/.mp4/.mkv)")
    parser.add_argument("--slug", required=True, help="Output filename slug (e.g. kyoto-dawn)")
    parser.add_argument("--start", default="0", help="Start timestamp in seconds or HH:MM:SS (default: 0)")
    parser.add_argument("--duration", type=float, default=10.0, help="Clip length in seconds (default: 10)")
    parser.add_argument("--width", type=int, default=1280, help="Max video width in pixels (default: 1280)")
    parser.add_argument("--crf", type=int, default=26, help="H.264 CRF quality 22-30 (higher=smaller, default: 26)")
    parser.add_argument("--keep-audio", action="store_true", help="Keep AAC audio (for lightbox clips; omit for silent banners)")
    args = parser.parse_args()

    if not shutil.which("ffmpeg"):
        print("Error: ffmpeg not found on PATH. Install it first (e.g. macOS: brew install ffmpeg).", file=sys.stderr)
        sys.exit(1)

    slug = re.sub(r"[^a-z0-9-]+", "-", args.slug.lower()).strip("-")
    if not slug:
        print("Error: invalid --slug", file=sys.stderr)
        sys.exit(1)

    repo_root = Path(__file__).resolve().parent.parent
    vid_out = repo_root / "assets" / "video" / f"{slug}.mp4"
    poster_out = repo_root / "assets" / "img" / "travel" / f"{slug}-poster.jpg"
    thumb_out = repo_root / "assets" / "img" / "travel" / "thumb" / f"{slug}-poster.jpg"
    vid_out.parent.mkdir(parents=True, exist_ok=True)
    poster_out.parent.mkdir(parents=True, exist_ok=True)
    thumb_out.parent.mkdir(parents=True, exist_ok=True)

    # Scale preserving aspect ratio, ensuring even dimensions required by yuv420p.
    vf = f"scale='min({args.width},iw)':-2"
    cmd = [
        "ffmpeg", "-y",
        "-ss", str(args.start),
        "-i", args.input,
        "-t", str(args.duration),
        "-vf", vf,
        "-c:v", "libx264",
        "-preset", "slow",
        "-crf", str(args.crf),
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        "-map_metadata", "-1",
        "-map_chapters", "-1",
    ]
    if args.keep_audio:
        cmd += ["-c:a", "aac", "-b:a", "96k"]
    else:
        cmd += ["-an"]
    cmd.append(str(vid_out))
    run(cmd)

    # Extract clean metadata-free poster and thumbnail frames.
    run([
        "ffmpeg", "-y", "-i", str(vid_out),
        "-frames:v", "1", "-q:v", "3",
        "-map_metadata", "-1",
        str(poster_out)
    ])
    run([
        "ffmpeg", "-y", "-i", str(poster_out),
        "-vf", "scale='min(640,iw)':-2", "-q:v", "4",
        "-map_metadata", "-1",
        str(thumb_out)
    ])

    mb = os.path.getsize(vid_out) / (1024 * 1024)
    print("Saved (metadata/GPS stripped):")
    print(f"  Video : {vid_out.relative_to(repo_root)} ({mb:.2f} MB)")
    print(f"  Poster: {poster_out.relative_to(repo_root)} ({os.path.getsize(poster_out) // 1024} KB)")
    print(f"  Thumb : {thumb_out.relative_to(repo_root)} ({os.path.getsize(thumb_out) // 1024} KB)")
    if mb > 10:
        print("Warning: clip is >10 MB. Consider shorter --duration or higher --crf (e.g. --crf 28) for fast GitHub Pages loading.", file=sys.stderr)

    print("\n--- Option 1: Ambient video banner in a journal post (_posts/*.md) ---")
    print(f"cover: /assets/img/travel/{slug}-poster.jpg")
    print(f"cover_video: /assets/video/{slug}.mp4")

    print("\n--- Option 2: Add into a place's gallery in _data/places.yml ---")
    print("  gallery:")
    print(f"    - video: /assets/video/{slug}.mp4")
    print(f"      poster: /assets/img/travel/{slug}-poster.jpg")
    print('      caption: ""')
    print('      caption_zh: ""')


if __name__ == "__main__":
    main()
