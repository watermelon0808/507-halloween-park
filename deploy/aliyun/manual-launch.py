"""Prepare an offline production release. Only activate authorizes the live switch."""
import argparse
import hashlib
import importlib.util
import json
import os
import re
import stat
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path


ROOT = Path("/srv/twilight-park")
EXTENSION = Path("/www/server/panel/vhost/nginx/extension/denghaonan.cn/00-twilight-park.conf")
NGINX = "/www/server/nginx/sbin/nginx"
ORIGINS = ("https://www.denghaonan.cn", "https://denghaonan.cn")
OLD_ROUTE = b"location = / { return 302 https://denghaonan.cn/public/world-v1.html?room=CLASS507&v=20261119S2; }"
NEW_ROUTE = b"""location = / {
        proxy_pass http://127.0.0.1:18796;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache off;
}"""
SITE = "public/launch-001-a/index.html"
ENTRY = "public/launch-001-a/entry.html"
FOG = "src/world-v1/vfx-001-fog.js"

# The existing cloud controller predates these eight published payload paths.
# Keep its schema, duplicate, size and SHA checks, and leave the
# installed controller and scheduled deployment process untouched.
RESTORED_SITE_BUILD = "20261205-507-LAUNCH-VFX-R5"
CLOUD_COMPAT_BUILDS = frozenset(("20261204-507-LAUNCH-VFX-R4", RESTORED_SITE_BUILD))
CLOUD_COMPAT_PATHS = frozenset({
    "assets/world-v1/park-ambience/park-day-birds.m4a",
    "assets/world-v1/park-ambience/park-lakeshore.m4a",
    "assets/world-v1/park-ambience/park-night-insects.m4a",
    "assets/world-v1/visitor-photo/LICENSE.txt",
    "assets/world-v1/visitor-photo/NOTICE.txt",
    "assets/world-v1/visitor-photo/face_landmarker.task",
    "assets/world-v1/visitor-photo/wasm/vision_wasm_internal.wasm",
    "assets/world-v1/visitor-photo/wasm/vision_wasm_nosimd_internal.wasm",
})


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def load_module(path):
    spec = importlib.util.spec_from_file_location("park_production_controller", str(path))
    controller = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(controller)
    return controller


def load_server_controller(path):
    controller = load_module(path)
    manifest = controller.manifest
    valid_path = controller.valid_path

    def valid_compat_path(name):
        return valid_path(name) or (isinstance(name, str) and name in CLOUD_COMPAT_PATHS)

    def offline_manifest(data):
        if data.get("build") not in CLOUD_COMPAT_BUILDS:
            return manifest(data)
        controller.valid_path = valid_compat_path
        try:
            return manifest(data)
        finally:
            controller.valid_path = valid_path

    controller.manifest = offline_manifest
    return controller


def sha(stream):
    digest = hashlib.sha256()
    for block in iter(lambda: stream.read(1024 * 1024), b""):
        digest.update(block)
    return digest.hexdigest()


def checked(path, row):
    if path.is_symlink() or not path.is_file() or path.stat().st_size != row["bytes"]:
        return False
    with path.open("rb") as source:
        return sha(source) == row["sha256"]


def read_local(folder, ops):
    config = ops.load(Path(folder) / "cloud-deployment.json")
    require(config.get("completed") and config.get("applied") and
            config.get("publicOrigin") == ORIGINS[1],
            "Select a verified staging package for denghaonan.cn")
    release = {"schema": 1, "build": config["build"], "files": config["payloads"]}
    ops.manifest(release)
    require(sum(row["bytes"] for row in release["files"]) == config["bytes"],
            "Staging manifest byte total mismatch")
    return release


def site_routes(trailer, media):
    require(trailer.startswith("public/launch-001-a/media/") and trailer.endswith(".mp4"),
            "Expected the official MP4 path")
    require(all(value.startswith("public/launch-001-a/media/") and
                value.endswith((".mp4", ".webm")) for value in media),
            "Unexpected movie paths")
    return ["/"+f for f in (SITE, ENTRY, FOG, trailer, *media)]


def pack(args):
    ops = load_module(Path(__file__).with_name("production.py"))
    target = Path(args.target)
    base = read_local(args.base, ops)
    release = read_local(target, ops)
    require(base["build"] != release["build"], "New release must have a distinct build ID")
    site_routes(args.trailer, args.media)
    paths = {row["file"] for row in release["files"]}
    require({SITE, ENTRY, FOG, args.trailer, *args.media} <= paths,
            "The game, site, fog and all named movie files must be in the sealed release")
    # Plan only against the currently observed immutable release. If a server
    # has lost a retained file, preparation fails while the current site stays active.
    stable = {row["sha256"] for row in base["files"] if checked(Path(args.base) / row["file"], row)}
    changed = {}
    for row in release["files"]:
        source = target / row["file"]
        require(checked(source, row), "Staging file failed verification: " + row["file"])
        if row["sha256"] not in stable:
            changed.setdefault(row["sha256"], source)
    payload = {"baselineBuild": base["build"], "release": release,
               "trailer": args.trailer, "media": args.media, "objects": sorted(changed)}
    output = Path(args.output)
    with zipfile.ZipFile(output, "x", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("release.json", json.dumps(payload, ensure_ascii=True, sort_keys=True) + "\n")
        for digest, source in changed.items():
            archive.write(source, "files/" + digest)
    with output.open("rb") as stream:
        fingerprint = sha(stream)
    print(json.dumps({"build": release["build"], "baseline": base["build"],
                      "files": len(release["files"]), "newObjects": len(changed),
                      "zipBytes": output.stat().st_size, "zipSha256": fingerprint}))


def package_metadata(archive, ops, fingerprint):
    header = archive.getinfo("release.json")
    require(header.file_size <= 4 * 1024 * 1024, "Offline manifest is too large")
    data = json.loads(archive.read(header))
    release = data["release"]
    rows = ops.manifest(release)
    require(re.fullmatch("[A-Za-z0-9][A-Za-z0-9_-]{0,63}", data["baselineBuild"]),
            "Unexpected baseline build")
    file_hashes = {row["sha256"]: row["bytes"] for row in rows}
    objects = data["objects"]
    require(isinstance(objects, list) and len(objects) == len(set(objects)) and
            set(objects) <= file_hashes.keys(), "Unexpected offline file hashes")
    names = archive.namelist()
    require(len(names) == len(objects) + 1 and
            set(names) == {"release.json", *("files/" + digest for digest in objects)},
            "Unexpected ZIP members")
    for digest in objects:
        member = archive.getinfo("files/" + digest)
        require(member.file_size == file_hashes[digest], "Wrong ZIP payload bytes: " + digest)
    listed = {row["file"] for row in rows}
    require({route.lstrip("/") for route in site_routes(data["trailer"], data["media"])} <= listed,
            "Required site or media files are missing")
    target = ops.RELEASES / fingerprint[:40]
    return data, rows, target


def check(args):
    ops = load_module(Path(__file__).with_name("production.py"))
    base = read_local(args.base, ops)
    with Path(args.archive).open("rb") as zipped:
        fingerprint = sha(zipped)
        with zipfile.ZipFile(zipped) as archive:
            data, rows, _ = package_metadata(archive, ops, fingerprint)
            require(base["build"] == data["baselineBuild"], "Wrong local baseline")
            base_rows = {row["sha256"]: row for row in base["files"]}
            verified = set()
            for row in rows:
                digest = row["sha256"]
                if digest in verified:
                    continue
                if digest in data["objects"]:
                    with archive.open("files/" + digest) as stream:
                        require(sha(stream) == digest, "Uploaded object hash does not verify")
                else:
                    before = base_rows.get(digest)
                    require(before and checked(Path(args.base) / before["file"], row),
                            "Retained object hash does not verify: " + row["file"])
                verified.add(digest)
    print(json.dumps({"checked": True, "build": data["release"]["build"],
                      "files": len(rows), "uniqueHashes": len(verified), "zipSha256": fingerprint}))


def save_payload(source, destination, row):
    digest = hashlib.sha256()
    count = 0
    with destination.open("xb") as target:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            count += len(block)
            require(count <= row["bytes"], "ZIP payload exceeds manifest bytes")
            digest.update(block)
            target.write(block)
    require(count == row["bytes"] and digest.hexdigest() == row["sha256"],
            "ZIP payload verification failed: " + row["file"])
    destination.chmod(0o644)


def stage(ops, archive, package, rows, target, active):
    active_rows = ops.rows_for(active)
    active_build = ops.load(active / "assets/world-v1/world.json")["build"]
    require(active_build == package["baselineBuild"] or active == target,
            "Online build changed. Review the exact current build before deploying.")
    if target.exists():
        require(target == ops.release(target.name) and
                ops.load(target / ".deploy-release.json") == package["release"] and
                all(checked(target / row["file"], row) for row in rows),
                "Retained immutable release does not verify")
        return
    retained = {row["sha256"]: active / row["file"] for row in active_rows}
    with tempfile.TemporaryDirectory(prefix=".manual-", dir=ops.RELEASES) as scratch:
        destination = Path(scratch) / "release"
        destination.mkdir(mode=0o755)
        for row in rows:
            file = destination / row["file"]
            file.parent.mkdir(parents=True, exist_ok=True)
            digest = row["sha256"]
            source = retained.get(digest)
            if source and checked(source, row):
                os.link(source, file)
            elif digest in package["objects"]:
                with archive.open("files/" + digest) as stream:
                    save_payload(stream, file, row)
                retained[digest] = file
            else:
                raise RuntimeError("Retained payload is missing: " + row["file"])
        if all(ops.sha(destination / name) == ops.sha(active / name)
               for name in ("package.json", "package-lock.json")):
            (destination / "node_modules").symlink_to((active / "node_modules").resolve(), target_is_directory=True)
        else:
            ops.command([ops.NODE, ops.NPM, "ci", "--omit=dev", "--ignore-scripts", "--no-audit",
                         "--no-fund", "--cache", ROOT / "npm-cache"], cwd=destination,
                        env=dict(os.environ, PATH=str(ops.NODE.parent) + ":/usr/bin:/bin"), timeout=600)
        world = ops.load(destination / "assets/world-v1/world.json")
        require(world["build"] == package["release"]["build"], "World build mismatch")
        ops.write(destination / ".deploy-release.json", package["release"])
        os.replace(destination, target)


def request(origin, route, headers=None):
    return urllib.request.urlopen(urllib.request.Request(origin + route, headers=headers or {}),
                                  timeout=20)


def site_http(origin, folder, trailer, media, *, root):
    routes = site_routes(trailer, media)
    for route in routes:
        binary = route.endswith((".mp4", ".webm"))
        if binary:
            headers = {"Range": "bytes=0-4095", "Accept-Encoding": "identity"}
            with request(origin, route, headers) as response:
                size = (folder / route[1:]).stat().st_size
                kind = "video/mp4" if route.endswith(".mp4") else "video/webm"
                with (folder / route[1:]).open("rb") as expected:
                    require(response.status == 206 and response.headers.get("Content-Type", "").split(";")[0] == kind
                            and response.headers.get("Content-Range") == f"bytes 0-4095/{size}"
                            and response.read(4097) == expected.read(4096),
                            "Video range or content type mismatch: " + route)
        elif route.endswith(".html"):
            with request(origin, route, {"Accept-Encoding": "identity"}) as response:
                require(response.status == 200 and response.read(1024 * 1024) == (folder / route[1:]).read_bytes(),
                        "Web page mismatch: " + route)
        else:
            with request(origin, route) as response:
                require(response.status == 200, "Night fog module unavailable")
    if root:
        room = "RELEASECHECK"
        entry = "/enter?room=" + room
        for route, expected_route, file in (("/", "/", SITE),
                                            (entry, entry, ENTRY),
                                            ("/?room=" + room, entry, ENTRY)):
            with request(origin, route, {"Accept-Encoding": "identity"}) as response:
                body = response.read(1024 * 1024)
                expected = (folder / file).read_bytes()
                require(response.status == 200 and response.geturl() == origin + expected_route and body == expected,
                        "Website route verification failed: {}{} returned HTTP {} at {} "
                        "with {} bytes, expected {} with {} bytes".format(
                            origin, route, response.status, response.geturl(), len(body),
                            origin + expected_route, len(expected)))


def verify_restored_site(origin, folder):
    with request(origin, "/api/world", {"Accept-Encoding": "identity"}) as response:
        data = json.loads(response.read(16 * 1024 * 1024))
    world = data["world"]
    require(world["build"] == RESTORED_SITE_BUILD, "Public main park build differs")
    wall = world.get("mainParkWall") or {}
    wall_paths = ["/assets/world-v1/main-park-wall/" + name + ".glb" for name in
                  ("wall-front", "perimeter-west", "perimeter-north", "perimeter-east", "perimeter-west2")]
    require(wall.get("closed") is True and
            [wall.get("url")] + [run.get("url") for run in wall.get("runs", [])] == wall_paths,
            "Closed perimeter is missing from the game")
    colliders = [row for row in data["worldColliders"] if row.get("id", "").startswith("main-park-wall:")]
    require(len(colliders) == 300 and sum(row.get("air") is True for row in colliders) == 150,
            "Perimeter wall or flight collision is incomplete")
    lights = world.get("parkMarket", {}).get("lights", [])
    for prefix, count in (("main-park-wall:", 79), ("main-park-forum:", 8), ("ride-glow:", 7)):
        require(sum(row.get("id", "").startswith(prefix) and row.get("mode") == "night"
                    for row in lights) == count, "Night lighting is incomplete: " + prefix)
    ride_ids = {"ride-carousel", "ride-pirate", "ride-ferris", "ride-drop", "ride-coaster",
                "ride-coaster-track-main", "ride-night-fixture"}
    ride_assets = {row["id"]: row["url"] for row in data["assets"] if row["id"] in ride_ids}
    require(ride_assets.keys() == ride_ids, "A ride or its night fixture mesh is missing")
    for route in wall_paths + sorted(ride_assets.values()):
        name = route.lstrip("/")
        require(route.startswith("/assets/world-v1/") and re.fullmatch(r"assets/world-v1/[A-Za-z0-9_./-]+\.glb", name)
                and ".." not in name.split("/"), "Unexpected main park model URL")
        model = folder / name
        with model.open("rb") as source:
            header = source.read(12)
        with request(origin, route, {"Range": "bytes=0-11", "Accept-Encoding": "identity"}) as response:
            require(response.status == 206 and header.startswith(b"glTF") and response.read(13) == header and
                    response.headers.get("Content-Range") == "bytes 0-11/" + str(model.stat().st_size),
                    "Model range verification failed: " + route)
    print("Perimeter and five ride fixtures verified at " + origin, flush=True)


def wait_for_public_site(folder, package, seconds=35):
    # nginx -s reload acknowledges a signal, while the master still has to
    # apply the new config and hand connections over to the new workers.
    deadline = time.monotonic() + seconds
    announced = False
    while True:
        try:
            for origin in ORIGINS:
                site_http(origin, folder, package["trailer"], package["media"], root=True)
                if package["release"]["build"] == RESTORED_SITE_BUILD:
                    verify_restored_site(origin, folder)
            return
        except (OSError, RuntimeError) as error:
            if time.monotonic() >= deadline:
                raise
            if not announced:
                print("Waiting for the public homepage to update: " + str(error), flush=True)
                announced = True
            time.sleep(min(1.0, max(0.0, deadline - time.monotonic())))


def nginx_source():
    metadata = EXTENSION.lstat()
    require(stat.S_ISREG(metadata.st_mode) and metadata.st_uid == 0,
            "Domain extension is not a regular root-owned file")
    source = EXTENSION.read_bytes()
    require(source.startswith(b"# Twilight Park deployment"), "Unknown game domain extension")
    require(source.count(OLD_ROUTE) + source.count(NEW_ROUTE) == 1,
            "The single expected Twilight Park root route is missing")
    return source, stat.S_IMODE(metadata.st_mode)


def atomic_config(content, mode, ops):
    descriptor, name = tempfile.mkstemp(prefix=".twilight-route-", dir=EXTENSION.parent)
    try:
        with os.fdopen(descriptor, "wb") as target:
            os.fchmod(target.fileno(), mode)
            target.write(content)
        os.replace(name, EXTENSION)
    finally:
        if Path(name).exists():
            Path(name).unlink()
    ops.command([NGINX, "-t"], timeout=25)
    ops.command([NGINX, "-s", "reload"], timeout=25)


def acquire_deploy_lock(lock):
    import fcntl
    deadline = time.monotonic() + 240
    announced = False
    while True:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return
        except BlockingIOError:
            if time.monotonic() >= deadline:
                raise RuntimeError("Another release is still running after 240 seconds")
            if not announced:
                print("Waiting for the other release to finish.", flush=True)
                announced = True
            time.sleep(1.0)


def deploy(args):
    require(os.geteuid() == 0, "Run server commands through sudo")
    require(re.fullmatch("[a-f0-9]{64}", args.sha256), "Provide the exact local ZIP SHA256")
    os.umask(0o022)
    ops = load_server_controller(ROOT / "ops/production/production.py")
    with Path(args.archive).open("rb") as zipped, (ops.OPS / "lock").open("a") as lock:
        require(sha(zipped) == args.sha256, "Uploaded ZIP SHA256 differs")
        acquire_deploy_lock(lock)
        require(not ops.TRANSACTION.exists(), "Prior release transaction needs review")
        active = ops.current()
        with zipfile.ZipFile(zipped) as archive:
            package, rows, target = package_metadata(archive, ops, args.sha256)
            stage(ops, archive, package, rows, target, active)
        original, mode = nginx_source()
        prior_verify = ops.verify
        prior_start = ops.start_active

        def verify(origin, folder):
            prior_verify(origin, folder)
            if folder == target:
                site_http(origin, folder, package["trailer"], package["media"], root=origin == ops.PRIVATE_ORIGIN)
                if package["release"]["build"] == RESTORED_SITE_BUILD:
                    verify_restored_site(origin, folder)
        ops.verify = verify
        if args.action == "prepare":
            ops.check_candidate(target)
            print("PREPARED " + package["release"]["build"] + ". Public site has not been switched.", flush=True)
            return
        if active == target:
            require(NEW_ROUTE in original, "Build is active but root route requires review")
            wait_for_public_site(target, package)
            print("PUBLISHED " + package["release"]["build"], flush=True)
            return
        replacement = original.replace(OLD_ROUTE, NEW_ROUTE)
        if replacement != original:
            parent = ROOT / "backups"
            parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            backup = Path(tempfile.mkdtemp(prefix="manual-route-" + time.strftime("%Y%m%d-%H%M%S") + "-",
                                           dir=parent))
            (backup / EXTENSION.name).write_bytes(original)
            print("Original domain route: " + str(backup / EXTENSION.name), flush=True)

        def activate_live(folder):
            prior_start(folder)
            if folder != target:
                return
            try:
                if replacement != original:
                    require(nginx_source()[0] == original, "Domain route changed during deployment")
                    atomic_config(replacement, mode, ops)
                wait_for_public_site(folder, package)
            except Exception:
                if replacement != original and nginx_source()[0] == replacement:
                    atomic_config(original, mode, ops)
                raise
        ops.start_active = activate_live
        state = ops.load(ops.STATE) if ops.STATE.exists() else {}
        # Preserve the last handled Git commit so the existing timer does not
        # mistake the previously published R1 commit for a future release.
        require(state.get("active") == active.name and ops.COMMIT.fullmatch(state.get("handled", "")),
                "Deployment state does not agree with the active release")
        ops.switch(target, state, state.get("handled"))
        print("PUBLISHED " + package["release"]["build"], flush=True)


def rollback():
    import fcntl
    require(os.geteuid() == 0, "Run server commands through sudo")
    ops = load_server_controller(ROOT / "ops/production/production.py")
    with (ops.OPS / "lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError("Existing deployment is running. Wait for it to finish before continuing.")
        require(not ops.TRANSACTION.exists(), "Prior release transaction needs review")
        state = ops.load(ops.STATE)
        folder = ops.release(state.get("previous"))
        require(all(checked(folder / row["file"], row) for row in ops.rows_for(folder)),
                "Rollback file failed verification")
        ops.switch(folder, state, state.get("handled"))
        if not (folder / SITE).is_file():
            original, mode = nginx_source()
            if NEW_ROUTE in original:
                try:
                    atomic_config(original.replace(NEW_ROUTE, OLD_ROUTE), mode, ops)
                except Exception:
                    atomic_config(original, mode, ops)
                    raise
        print("ROLLED BACK " + ops.load(folder / "assets/world-v1/world.json")["build"], flush=True)


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="action")
    make = commands.add_parser("pack")
    make.add_argument("target")
    make.add_argument("base")
    make.add_argument("output")
    make.add_argument("--trailer", required=True)
    make.add_argument("--media", nargs="*", default=[])
    verify = commands.add_parser("check")
    verify.add_argument("archive")
    verify.add_argument("base")
    commands.add_parser("rollback")
    for command in ("prepare", "activate"):
        server = commands.add_parser(command)
        server.add_argument("archive")
        server.add_argument("sha256")
    args = parser.parse_args()
    if args.action is None:
        parser.error("choose a command: pack, check, prepare, activate or rollback")
    if args.action == "pack":
        pack(args)
    elif args.action == "check":
        check(args)
    elif args.action == "rollback":
        rollback()
    else:
        deploy(args)


if __name__ == "__main__":
    main()
