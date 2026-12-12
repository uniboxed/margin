#!/usr/bin/env python3
"""Rebuild the offline palette index from local snapshots. See app/shared/core/websites/NOTICE.txt."""
import argparse
import csv
import gzip
import hashlib
from pathlib import Path
import re
import struct

ROOT = Path(__file__).resolve().parents[1] / "app/shared/core/websites"
ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789-"
SUFFIXES = (ROOT / "suffixes.txt").read_text().split()
ORIGIN = re.compile(r"https://(www\.)?([a-z0-9][a-z0-9-]{1,61}[a-z0-9])\.([a-z.]+)")
# Keep infrastructure, obvious adult and gambling names out of general search suggestions.
SKIP = re.compile(
    r"porn|xxx|sexcam|xvideos|xnxx|xhamster|hentai|onlyfans|casino|sportsbet|bet365|gambling|jackpot|slots|"
    r"doubleclick|googletagmanager|google-analytics|googlesyndication|adservice|adserver"
)


def collect(majestic, crux):
    # Require both a frequently visited HTTPS origin and independent evidence
    # for the exact root. Never discard a subdomain to manufacture a destination.
    with gzip.open(crux, "rt", encoding="utf8") as f:
        origins = {}
        rows = csv.DictReader(f)
        for row in rows:
            match = ORIGIN.fullmatch(row["origin"])
            if not match:
                continue
            www, name, suffix = match.groups()
            if suffix not in SUFFIXES or "--" in name or name == "www" or not re.search("[a-z]", name) or SKIP.search(name):
                continue
            rank = int(row["rank"])
            if not 1 <= rank <= 1_000_000:
                continue
            key = name + "." + suffix
            value = (rank, bool(www))
            if key not in origins or value < origins[key]:
                origins[key] = value
        if rows.line_num != 1_000_001:
            raise ValueError("incomplete CrUX top million")
    with majestic.open(encoding="utf8") as f:
        choices = {}
        rows = csv.DictReader(f)
        for row in rows:
            domain = row["Domain"]
            if domain not in origins:
                continue
            name, suffix = domain.split(".", 1)
            rank, www = origins[domain]
            # One destination per name. CrUX groups origins by popularity
            # band, so use Majestic's rank to break ties inside a band.
            choice = (rank, int(row["GlobalRank"]), suffix, www)
            if name not in choices or choice < choices[name]:
                choices[name] = choice
        if rows.line_num != 1_000_001 or len(choices) < 100_000:
            raise ValueError("incomplete Majestic Million or too few qualifying sites")
    return choices


def encode(choices):
    if len(SUFFIXES) > 64 or len(set(SUFFIXES)) != len(SUFFIXES):
        raise ValueError("suffix codes must be unique and fit in six bits")
    buckets = [bytearray() for _ in range(len(ALPHABET) ** 2)]
    for name in sorted(choices):
        _, _, suffix, www = choices[name]
        bucket = buckets[ALPHABET.index(name[0]) * len(ALPHABET) + ALPHABET.index(name[1])]
        bucket.extend(name[2:].encode("ascii"))
        bucket.append(0x80 | (0x40 if www else 0) | SUFFIXES.index(suffix))
    # Offsets are absolute. The first two letters are implicit in the
    # bucket, the suffix and www flag share the record terminator.
    offset = 4 * (len(buckets) + 1)
    offsets = [offset]
    for bucket in buckets:
        offsets.append(offsets[-1] + len(bucket))
    return struct.pack(f"<{len(offsets)}I", *offsets) + b"".join(buckets)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("majestic", type=Path)
    args.add_argument("crux", type=Path)
    inputs = args.parse_args()
    sites = collect(inputs.majestic, inputs.crux)
    data = encode(sites)
    (ROOT / "domains.bin").write_bytes(data)
    print(f"{len(sites):,} names, {len(data):,} bytes, SHA-256 {hashlib.sha256(data).hexdigest()}")
