#!/usr/bin/env bash
# Read only; does not open a camera or change a service.
set -u
hostname
uname -m
id
uptime
cat /etc/os-release
if test -r /etc/nv_tegra_release; then cat /etc/nv_tegra_release; fi
for name in ffmpeg mediamtx tailscale; do command -v "$name" || true; done
ps -eo pid,comm | awk 'NR==1 || /ffmpeg|python|gst|mediamtx|tailscale/'
ss -ltn
