#!/usr/bin/env python3
"""Prepare travel photos safely for mockingjay911722.github.io.

What it does:
  1. Reads an exported photo (e.g. from Google Photos or Apple Photos).
  2. Auto-orients according to EXIF orientation, then strips ALL EXIF/GPS/XMP metadata.
  3. Saves a web-optimized full image (<=1600px long edge) to assets/img/travel/<slug>.jpg.
  4. Saves a fast map thumbnail (<=640px long edge) to assets/img/travel/thumb/<slug>.jpg.
  5. Prints a ready-to-paste YAML entry for _data/places.yml (and optional city-level GPS rounded
     to 2 decimals if EXIF GPS was present, never leaking exact street coordinates).

Usage:
  python3 scripts/prepare-photo.py ~/Downloads/IMG_1234.jpg --slug reykjavik --name "Reykjavik" --name-zh "雷克雅未克" --date 2027-08
"""

import argparse
import os
import re
import sys
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError:
    print("Error: Pillow is required. Install with: pip install pillow", file=sys.stderr)
    sys.exit(1)


def dms_to_deg(values, ref):
    d, m, s = [float(x) for x in values]
    deg = d + m / 60.0 + s / 3600.0
    if ref in ("S", "W"):
        deg = -deg
    return deg


def extract_city_level_gps(img):
    """Extract coarse 2-decimal (~1.1 km) city-level coordinates if present, before stripping EXIF."""
    try:
        exif = img.getexif()
        gps_ifd = exif.get_ifd(34853) if exif else None
        if not gps_ifd:
            return None
        lat = dms_to_deg(gps_ifd[2], gps_ifd[1])
        lng = dms_to_deg(gps_ifd[4], gps_ifd[3])
        return round(lat, 2), round(lng, 2)
    except Exception:
        return None


def save_stripped_jpeg(img, out_path, max_edge, quality):
    copy = img.copy()
    copy.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
    # Create a brand-new pixel buffer so zero EXIF/ICC/XMP/IPTC metadata survives.
    clean = Image.new("RGB", copy.size)
    clean.paste(copy)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    clean.save(out_path, format="JPEG", quality=quality, optimize=True, progressive=True)


def main():
    parser = argparse.ArgumentParser(description="Resize & strip EXIF/GPS from a travel photo.")
    parser.add_argument("input", help="Source image path (JPG/PNG/HEIC/WebP)")
    parser.add_argument("--slug", required=True, help="Output filename slug (e.g. iceland)")
    parser.add_argument("--name", default="", help="Place name in English")
    parser.add_argument("--name-zh", default="", help="Place name in Chinese")
    parser.add_argument("--date", default="2026-01", help="Date string (e.g. 2026-08)")
    parser.add_argument("--category", choices=["trip", "home"], default="trip")
    args = parser.parse_args()

    slug = re.sub(r"[^a-z0-9-]+", "-", args.slug.lower()).strip("-")
    if not slug:
        print("Error: invalid --slug", file=sys.stderr)
        sys.exit(1)

    repo_root = Path(__file__).resolve().parent.parent
    full_out = repo_root / "assets" / "img" / "travel" / f"{slug}.jpg"
    thumb_out = repo_root / "assets" / "img" / "travel" / "thumb" / f"{slug}.jpg"

    with Image.open(args.input) as raw:
        coarse_gps = extract_city_level_gps(raw)
        oriented = ImageOps.exif_transpose(raw).convert("RGB")
        save_stripped_jpeg(oriented, full_out, max_edge=1600, quality=84)
        save_stripped_jpeg(oriented, thumb_out, max_edge=640, quality=80)

    print(f"Saved (EXIF/GPS stripped):")
    print(f"  Full : {full_out.relative_to(repo_root)} ({os.path.getsize(full_out) // 1024} KB)")
    print(f"  Thumb: {thumb_out.relative_to(repo_root)} ({os.path.getsize(thumb_out) // 1024} KB)")

    lat, lng = coarse_gps if coarse_gps else (0.00, 0.00)
    print("\nPaste into _data/places.yml:\n")
    print(f'- name: "{args.name or slug.title()}"')
    if args.name_zh:
        print(f'  name_zh: "{args.name_zh}"')
    print(f"  lat: {lat}")
    print(f"  lng: {lng}")
    print(f'  date: "{args.date}"')
    print(f"  category: {args.category}")
    print(f"  photo: /assets/img/travel/{slug}.jpg")
    print("  credit: Photo by Siquan")
    print('  note: ""')
    print('  note_zh: ""')


if __name__ == "__main__":
    main()
