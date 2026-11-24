#!/bin/sh
set -eu
umask 077

ops=/srv/twilight-park/ops/production
export PATH=/usr/local/bin:/usr/bin:/bin:/usr/local/sbin:/usr/sbin:/sbin

[ "$(id -u)" -eq 0 ]
[ -d "$ops" ] && [ ! -L "$ops" ] && [ "$(stat -c '%u:%a' "$ops")" = '0:700' ]
[ -f "$ops/activate-production.sh" ] && [ ! -L "$ops/activate-production.sh" ]
exec 8> "$ops/finish.lock"
flock -n 8

if ! git lfs version >/dev/null 2>&1; then
    case "$(uname -m)" in
        x86_64) arch=amd64; digest=e72cf723a4a660438862282e8aecf3885fc8123e88bfcad534cf6b941a354b75 ;;
        aarch64) arch=arm64; digest=67895dd77b63329796bc5efdd47b57f218e1f7b98717ebaf936a8238dbcaec0f ;;
        *) printf '%s\n' 'Unsupported Git LFS architecture' >&2; exit 1 ;;
    esac
    archive="$ops/git-lfs-linux-$arch-v3.8.1.tar.gz"
    url="https://github.com/git-lfs/git-lfs/releases/download/v3.8.1/git-lfs-linux-$arch-v3.8.1.tar.gz"
    [ ! -L "$archive" ]
    [ ! -e "$archive" ] || [ -f "$archive" ]

    archive_verified() {
        [ -f "$archive" ] && printf '%s  %s\n' "$digest" "$archive" | sha256sum --status -c -
    }

    for attempt in 1 2 3 4; do
        if archive_verified; then break; fi
        before=0
        if [ -f "$archive" ]; then before=$(stat -c '%s' "$archive"); fi
        printf 'Git LFS download attempt %s, resuming from %s bytes\n' "$attempt" "$before"
        if curl --proto '=https' --tlsv1.2 -fsSL --connect-timeout 20 --max-time 180 \
                --continue-at - --output "$archive" "$url"; then
            if ! archive_verified; then
                ignored="$archive.invalid.$(date +%s)"
                mv -- "$archive" "$ignored"
                printf 'Git LFS checksum mismatch. Saved the invalid archive at %s\n' "$ignored" >&2
                exit 1
            fi
            break
        fi
        if [ -f "$archive" ]; then printf 'Saved %s bytes for the next attempt\n' "$(stat -c '%s' "$archive")"; fi
    done
    if ! archive_verified; then
        printf '%s\n' 'Git LFS download is incomplete. Run this command again to resume.' >&2
        exit 28
    fi
    printf '%s  %s\n' "$digest" "$archive" | sha256sum -c -
    binary=$(mktemp "$ops/.git-lfs-bin.XXXXXXXX")
    trap 'rm -f -- "$binary"' EXIT
    tar -xOzf "$archive" git-lfs-3.8.1/git-lfs > "$binary"
    [ ! -e /usr/local/bin/git-lfs ] && [ ! -L /usr/local/bin/git-lfs ]
    install -o root -g root -m 0755 "$binary" /usr/local/bin/git-lfs
fi

git lfs version
/bin/sh "$ops/activate-production.sh"
systemctl is-enabled twilight-park-production.timer
systemctl is-active twilight-park-production.timer
