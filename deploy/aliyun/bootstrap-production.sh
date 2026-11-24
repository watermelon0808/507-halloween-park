#!/bin/sh
set -eu
umask 077

ops=/srv/twilight-park/ops/production
key=$ops/deploy-key
known_hosts=$ops/known_hosts
# This is the Ed25519 key in GitHub's published fingerprints, also used on port 443.
github_host='[ssh.github.com]:443 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl'

if [ "$(id -u)" -ne 0 ]; then
    printf '%s\n' 'Run the deployment bootstrap as root.' >&2
    exit 1
fi
for directory in /srv/twilight-park /srv/twilight-park/ops "$ops"; do
    if [ -L "$directory" ]; then
        printf 'Unexpected symbolic link: %s\n' "$directory" >&2
        exit 1
    fi
    if [ -d "$directory" ] && [ "$(stat -c '%u' "$directory")" -ne 0 ]; then
        printf 'Directory is not root-owned: %s\n' "$directory" >&2
        exit 1
    fi
done
install -d -o root -g root -m 0700 "$ops"
for file in "$key" "$key.pub" "$known_hosts"; do
    if [ -L "$file" ] || { [ -e "$file" ] && [ ! -f "$file" ]; }; then
        printf 'Unexpected deployment file type: %s\n' "$file" >&2
        exit 1
    fi
done

if [ -f "$known_hosts" ]; then
    if [ "$(cat "$known_hosts")" != "$github_host" ]; then
        printf '%s\n' 'The existing GitHub host key differs from the published key.' >&2
        exit 1
    fi
else
    (set -C; printf '%s\n' "$github_host" > "$known_hosts")
fi

if [ ! -f "$key" ]; then
    if [ -f "$key.pub" ]; then
        printf '%s\n' 'The deploy private key is missing. Preserve the existing public key for review.' >&2
        exit 1
    fi
    ssh-keygen -q -t ed25519 -N '' -C 'twilight-park read-only deploy' -f "$key"
fi
chown root:root "$key" "$known_hosts"
chmod 0600 "$key" "$known_hosts"
public_key=$(ssh-keygen -y -P '' -f "$key" </dev/null)
case "$public_key" in
    'ssh-ed25519 '*) printf '%s\n' "$public_key" ;;
    *) printf '%s\n' 'The deploy key is not an Ed25519 key.' >&2; exit 1 ;;
esac

if command -v git >/dev/null 2>&1; then
    git --version
    if command -v git-lfs >/dev/null 2>&1; then
        git lfs version
    else
        printf '%s\n' 'Git LFS unavailable'
    fi
else
    printf '%s\n' 'Git unavailable' 'Git LFS unavailable'
fi
