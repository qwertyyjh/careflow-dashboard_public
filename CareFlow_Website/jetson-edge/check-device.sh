#!/bin/sh
# Read-only: no install, network connection, camera capture, or credentials.
printf '%s\n' '--- Jetson model ---'
if [ -r /proc/device-tree/model ]; then tr -d '\000' < /proc/device-tree/model; printf '\n'; fi
printf '%s\n' '--- JetPack / L4T ---'
if [ -r /etc/nv_tegra_release ]; then cat /etc/nv_tegra_release; fi
printf '%s\n' '--- Architecture / Python ---'
uname -m
python3 --version
printf '%s\n' '--- Camera devices ---'
if command -v v4l2-ctl >/dev/null 2>&1; then v4l2-ctl --list-devices; fi
printf '%s\n' '--- Existing Python package versions ---'
python3 -m pip show ultralytics torch torchvision opencv-python 2>/dev/null | sed -n '/^Name:/p; /^Version:/p'
printf '%s\n' '--- Tailscale version ---'
if command -v tailscale >/dev/null 2>&1; then tailscale version; fi
