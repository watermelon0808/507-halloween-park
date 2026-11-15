#!/bin/sh
# Read-only host inventory. Do not source profiles, print environment, inspect
# credentials/process arguments, install packages, or alter any service.
set -u
printf '%s\n' '=== time / operating system ==='
date -u '+%Y-%m-%dT%H:%M:%SZ'
uname -srm
if [ -r /etc/os-release ]; then
  sed -n '/^ID=/p; /^VERSION_ID=/p; /^PRETTY_NAME=/p' /etc/os-release
fi
printf '%s\n' '=== CPU / memory ==='
getconf _NPROCESSORS_ONLN 2>/dev/null || :
if command -v free >/dev/null 2>&1; then
  free -m
elif [ -r /proc/meminfo ]; then
  sed -n '/^MemTotal:/p; /^MemAvailable:/p' /proc/meminfo
fi
printf '%s\n' '=== filesystem capacity ==='
df -hP / /var /srv 2>/dev/null || df -hP /
printf '%s\n' '=== listening TCP ports (no process arguments) ==='
if command -v ss >/dev/null 2>&1; then
  ss -H -lnt
elif command -v netstat >/dev/null 2>&1; then
  netstat -lnt
else
  printf '%s\n' 'Neither ss nor netstat is available; listeners remain unverified.'
fi
printf '%s\n' '=== existing executable paths / versions ==='
for program in node nodejs npm systemctl nginx caddy tar; do
  command -v "$program" 2>/dev/null || :
done
if command -v node >/dev/null 2>&1; then node --version; fi
if command -v nodejs >/dev/null 2>&1; then nodejs --version; fi
printf '%s\n' 'Inspection finished. No services or host configuration were changed.'
