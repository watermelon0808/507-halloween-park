#!/bin/sh
set -eu
umask 022

root=/srv/twilight-park
ops=$root/ops/production
baseline=$root/releases/20261119S2-domain-20261124
repository=$ops/repository
remote=ssh://git@ssh.github.com:443/watermelon0808/507-halloween-park.git
baseline_manifest=ab193c4dfa14141d432a3a5ee6212f15eed7cbeb9f2a3e21e774ed19bcd36a17
deploy_service=twilight-park-production.service
deploy_timer=twilight-park-production.timer

fail() {
    printf '%s\n' "$1" >&2
    exit 1
}

[ "$(id -u)" -eq 0 ] || fail 'Run the production activation as root.'
[ -d "$ops" ] && [ ! -L "$ops" ] && [ "$(stat -c '%u:%a' "$ops")" = '0:700' ] \
    || fail 'Initialize the root-only production directory first.'
for file in production.py verify-release.mjs deploy-key known_hosts; do
    [ -f "$ops/$file" ] && [ ! -L "$ops/$file" ] && [ "$(stat -c '%u' "$ops/$file")" -eq 0 ] \
        || fail "Missing or untrusted production file: $file"
done
[ "$(stat -c '%a' "$ops/deploy-key")" = '600' ] || fail 'Deployment key must have mode 0600.'

# Serialize activation. The polling service has a separate lock for release changes.
exec 9> "$ops/activate.lock"
flock -n 9 || fail 'Production activation already running.'
if systemctl is-active --quiet "$deploy_timer"; then
    /usr/bin/python3 "$ops/production.py" status
    exit 0
fi
[ ! -e "$ops/switch.json" ] || fail 'Resolve the pending release switch before activation.'
[ "$(readlink -e "$root/current")" = "$baseline" ] || fail 'Initial activation requires the live S2 baseline.'
systemctl is-active --quiet twilight-park.service || fail 'S2 game service is inactive.'
systemctl is-active --quiet twilight-park-gateway.service || fail 'Game gateway is inactive.'
before=$(systemctl show --property=MainPID --value twilight-park.service)
[ "$before" -gt 0 ] || fail 'S2 game service has no running process.'
git --version
git lfs version

export GIT_TERMINAL_PROMPT=0 GIT_LFS_SKIP_SMUDGE=1
export GIT_SSH_COMMAND="ssh -o BatchMode=yes -o ConnectTimeout=15 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o HostKeyAlgorithms=ssh-ed25519 -o UserKnownHostsFile=$ops/known_hosts -i $ops/deploy-key"
[ ! -L "$repository" ] || fail 'Unexpected production repository symbolic link.'
if [ ! -d "$repository/.git" ]; then
    git init --quiet "$repository"
fi
[ "$(git -C "$repository" rev-parse --show-toplevel)" = "$repository" ] || fail 'Unexpected production repository root.'
if existing_remote=$(git -C "$repository" remote get-url origin 2>/dev/null); then
    [ "$existing_remote" = "$remote" ] || fail 'Production repository has an unexpected remote.'
else
    git -C "$repository" remote add origin "$remote"
fi
timeout 120 git -C "$repository" -c core.hooksPath=/dev/null fetch --no-tags --depth=1 origin refs/heads/production
target=$(git -C "$repository" rev-parse FETCH_HEAD)
pinned=$(git -C "$repository" show "$target:release.json" | sha256sum)
[ "${pinned%% *}" = "$baseline_manifest" ] || fail 'The first production revision must contain the verified S2 manifest.'

scratch=$(mktemp -d "$ops/.activation.XXXXXXXX")
cleanup() {
    rm -f -- "$scratch/start-current-game" "$scratch/current-release.conf" \
        "$scratch/$deploy_service" "$scratch/$deploy_timer"
    rmdir -- "$scratch"
}
trap cleanup EXIT
write_managed_file() {
    source=$1
    destination=$2
    mode=$3
    [ ! -L "$destination" ] || fail "Unexpected managed file symbolic link: $destination"
    if [ -e "$destination" ]; then
        [ -f "$destination" ] && cmp -s "$source" "$destination" || fail "A different managed file already exists: $destination"
    else
        install -o root -g root -m "$mode" "$source" "$destination"
    fi
}

# Resolve the entrypoint before Node starts so the release module sees its real filename.
cat > "$scratch/start-current-game" <<'WRAPPER'
#!/bin/sh
set -eu
root=/srv/twilight-park
release=$(readlink -e "$root/current")
[ "${release%/*}" = "$root/releases" ]
[ ! -L "$release/world-v1-server.mjs" ] && [ -f "$release/world-v1-server.mjs" ]
cd "$release"
exec "$root/runtime/node-v24.22.3-linux-x64/bin/node" "$release/world-v1-server.mjs"
WRAPPER
write_managed_file "$scratch/start-current-game" "$root/start-current-game" 0755

drop_in=/etc/systemd/system/twilight-park.service.d
install -d -o root -g root -m 0755 "$drop_in"
cat > "$scratch/current-release.conf" <<'DROP_IN'
[Service]
ExecStart=
ExecStart=/srv/twilight-park/start-current-game
DROP_IN
write_managed_file "$scratch/current-release.conf" "$drop_in/current-release.conf" 0644

cat > "$scratch/$deploy_service" <<'SERVICE'
[Unit]
Description=Check GitHub for a new Twilight Park production release
After=network-online.target twilight-park.service twilight-park-gateway.service
Wants=network-online.target

[Service]
Type=oneshot
User=root
UMask=0022
ExecStart=/usr/bin/python3 /srv/twilight-park/ops/production/production.py update
TimeoutStartSec=45min
SERVICE
cat > "$scratch/$deploy_timer" <<'TIMER'
[Unit]
Description=Check Twilight Park production releases once a minute

[Timer]
OnBootSec=1min
OnUnitInactiveSec=1min
AccuracySec=5s

[Install]
WantedBy=timers.target
TIMER
write_managed_file "$scratch/$deploy_service" "/etc/systemd/system/$deploy_service" 0644
write_managed_file "$scratch/$deploy_timer" "/etc/systemd/system/$deploy_timer" 0644

# Existing certificate renewals must work with newer releases and must preserve game routes.
/usr/bin/python3 - "$root/ops/publish-domain-s2.py" <<'PYTHON'
import os
import stat
import sys
from pathlib import Path

source = Path(sys.argv[1])
metadata = source.lstat()
if not stat.S_ISREG(metadata.st_mode) or metadata.st_uid != 0:
    raise RuntimeError('Unexpected certificate maintenance script')
original = source.read_text(encoding='utf-8')
updated = original
changes = (
    ("    assert api['world']['build']=='20261119S2'\n",
     "    assert isinstance(api['world']['build'], str) and api['world']['build']\n"),
    ("    EXTENSION.write_text(extension,encoding='utf-8')\n",
     "    if not RENEW:\n        EXTENSION.write_text(extension,encoding='utf-8')\n"),
    ("        if previous_extension is None:\n"
     "            EXTENSION.rename(backup/'rejected-game-extension.conf')\n"
     "        else:\n            EXTENSION.write_bytes(previous_extension)\n",
     "        if not RENEW:\n"
     "            if previous_extension is None:\n"
     "                EXTENSION.rename(backup/'rejected-game-extension.conf')\n"
     "            else:\n                EXTENSION.write_bytes(previous_extension)\n"),
)
for old, new in changes:
    if updated.count(new) == 1:
        continue
    if updated.count(old) != 1:
        raise RuntimeError('Unexpected source in certificate maintenance script')
    updated = updated.replace(old, new, 1)
if updated != original:
    compile(updated, str(source), 'exec')
    backup = source.with_name(source.name + '.before-production')
    if backup.exists():
        if backup.read_text(encoding='utf-8') != original:
            raise RuntimeError('Existing certificate backup does not match')
    else:
        with backup.open('x', encoding='utf-8') as file:
            os.fchmod(file.fileno(), 0o600)
            file.write(original)
    replacement = source.with_name(source.name + '.production-next')
    with replacement.open('x', encoding='utf-8') as file:
        os.fchmod(file.fileno(), stat.S_IMODE(metadata.st_mode))
        file.write(updated)
    os.replace(str(replacement), str(source))
PYTHON

systemctl daemon-reload
# Check the pinned baseline and refuse to enable polling if setup caused a game restart.
/usr/bin/python3 "$ops/production.py" update "$target"
after=$(systemctl show --property=MainPID --value twilight-park.service)
[ "$before" = "$after" ] || fail 'The active game process changed while activating deployment.'
systemctl enable --now "$deploy_timer"
systemctl is-active --quiet "$deploy_timer"
/usr/bin/python3 "$ops/production.py" status
