#!/bin/sh
# Read-only: print allowlisted service and directory facts, never full arguments/config.
set -eu
printf 'UTC='; date -u '+%Y-%m-%dT%H:%M:%SZ'
for program in python3 tar systemctl curl; do
  printf '%s=' "$program"; command -v "$program" || true
done
printf '\nDIRECTORIES\n'
for directory in /home/admin /opt/twilight-park /srv/twilight-park; do
  if [ -e "$directory" ]; then
    stat -c 'path=%n type=%F uid=%u gid=%g mode=%a' "$directory"
  else
    printf 'path=%s absent\n' "$directory"
  fi
done
printf '\nCADDY_UNITS\n'
systemctl list-unit-files --type=service --no-legend --no-pager 'caddy*' 2>/dev/null | awk '{print $1}' | while IFS= read -r unit; do
  case "$unit" in caddy*.service) ;; *) continue ;; esac
  printf 'unit=%s\n' "$unit"
  systemctl show "$unit" --no-pager -p ActiveState -p SubState -p FragmentPath -p MainPID
  if command -v python3 >/dev/null 2>&1; then
    systemctl show "$unit" --no-pager -p ExecStart --value | python3 -c 'import re,sys; paths=re.findall(r"--config(?:=|\s+)(/[A-Za-z0-9_./-]+)",sys.stdin.read()); print("configPaths="+(",".join(dict.fromkeys(paths)) if paths else "not-observed"))'
  fi
done
printf '\nCADDY_LISTENERS_ONLY\n'
# The admin API can contain secrets. Parse in memory and print listeners only.
# Deliberately omit route/header/body/auth values entirely.
if command -v python3 >/dev/null 2>&1 && command -v curl >/dev/null 2>&1; then
  curl --fail --silent --max-time 3 http://127.0.0.1:2019/config/ | python3 -c 'import json,sys; c=json.load(sys.stdin); servers=c.get("apps",{}).get("http",{}).get("servers",{}); print(json.dumps({"httpListeners":{name:value.get("listen",[]) for name,value in servers.items()}},sort_keys=True))' || printf 'admin-listener-inspection=unavailable\n'
fi
printf '\nGAME_PORT_LISTENERS\n'
ss -H -lnt 'sport = :18796' 2>/dev/null || true
