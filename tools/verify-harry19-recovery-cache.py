"""Recheck retained Harry19 recovery objects locally; never fetch or upload."""
import argparse
import datetime
import hashlib
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
ASSET = "assets/production/player-harry-nimbus-k/harry-01/attempt19/"
CHECKPOINTS = {
    "f9382fdb08384969f9659b1530e280a076707c03": (67, 88444148),
    "d6cb756cf8a9c9a6e1cd2b6fbd079ccb1aac8038": (68, 88483744),
}
POINTER = re.compile(rb"version https://git-lfs.github.com/spec/v1\noid sha256:([a-f0-9]{64})\nsize ([0-9]+)\n")


def git(*args, data=None):
    return subprocess.run(
        ["git", *args], input=data, cwd=ROOT, check=True,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    ).stdout


def committed_pointers(commit):
    entries = []
    for row in git("ls-tree", "-r", "-z", commit, "--", ASSET).split(b"\0"):
        if row:
            meta, name = row.split(b"\t", 1)
            entries.append((meta.split()[2].decode(), name.decode("utf-8")))
    payload = git("cat-file", "--batch", data="".join(oid + "\n" for oid, _ in entries).encode())
    cursor, objects = 0, {}
    for expected_blob, name in entries:
        end = payload.index(b"\n", cursor)
        blob, kind, size = payload[cursor:end].decode().split()
        assert blob == expected_blob and kind == "blob"
        start, cursor = end + 1, end + 1 + int(size)
        content = payload[start:cursor]
        assert payload[cursor:cursor + 1] == b"\n"
        cursor += 1
        match = POINTER.fullmatch(content)
        if match:
            oid, size = match[1].decode(), int(match[2])
            if oid in objects:
                assert objects[oid]["bytes"] == size
                objects[oid]["paths"].append(name)
            else:
                objects[oid] = {"oid": oid, "bytes": size, "paths": [name]}
    assert cursor == len(payload)
    return objects


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True, help="Existing dedicated LFS storage, containing objects/")
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    union, phases = {}, []
    for commit, (count, size) in CHECKPOINTS.items():
        objects = committed_pointers(commit)
        assert len(objects) == count and sum(x["bytes"] for x in objects.values()) == size
        phases.append({"commit": commit, "uniqueObjects": count, "bytes": size})
        for oid, row in objects.items():
            if oid in union:
                assert union[oid]["bytes"] == row["bytes"]
                union[oid]["commits"].append(commit)
            else:
                union[oid] = {**row, "commits": [commit]}
    assert len(union) == 111 and sum(x["bytes"] for x in union.values()) == 167950080
    for oid, row in union.items():
        cached = args.cache / "objects" / oid[:2] / oid[2:4] / oid
        assert cached.stat().st_size == row["bytes"], "Cached object size mismatch: " + oid
        with cached.open("rb") as handle:
            digest = hashlib.file_digest(handle, "sha256").hexdigest()
        assert digest == oid, "Cached object hash mismatch: " + oid
        row["completeFileSizeAndSha256Matched"] = True
    report = {
        "checkedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "method": "Frozen Git pointers and complete retained owner recovery-cache files; local size and SHA256 recheck.",
        "checkpoints": phases,
        "historicalUnionUniqueObjects": len(union),
        "historicalUnionBytes": sum(x["bytes"] for x in union.values()),
        "objects": sorted(union.values(), key=lambda x: x["oid"]),
        "allMatched": True,
        "monitorDownloadBytes": 0,
        "limits": [
            "Owner performed the recorded native Git LFS fetches; this script only reuses that dedicated storage.",
            "No pre-fetch empty-directory listing was retained. This is not a fresh monitor download or whole-repository restoration.",
            "No game, Blender, browser, visual-approval or performance test is executed.",
        ],
    }
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"allMatched": True, "uniqueObjects": len(union), "bytes": report["historicalUnionBytes"], "monitorDownloadBytes": 0}))


if __name__ == "__main__":
    main()
