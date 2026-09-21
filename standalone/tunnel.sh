#!/usr/bin/env bash
set -eu
# Start only after the Jetson server is prepared and its host key is verified.
: "${JETSON_HOST:?Set the verified Jetson LAN or Tailscale address}"
exec ssh -N -T -o StrictHostKeyChecking=yes -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=15 -o ServerAliveCountMax=3 \
  -L 127.0.0.1:18554:127.0.0.1:8554 "jetson@${JETSON_HOST}"
