#!/bin/sh
# Starts the app as the unprivileged "node" user.
# Hosting platforms often mount volumes owned by root, so when started as root this
# first hands the database folder to "node", then drops root before the app runs.
set -eu

db="${DB_PATH:-/data/house.db}"
dir="$(dirname "$db")"

if [ "$(id -u)" = "0" ]; then
  if [ "$dir" = "/" ]; then
    echo "DB_PATH must point into a folder of its own, e.g. /data/house.db" >&2
    exit 1
  fi
  mkdir -p "$dir"
  for f in "$dir" "$db" "$db-wal" "$db-shm"; do
    if [ -e "$f" ]; then chown node:node "$f"; fi
  done
  exec su-exec node "$@"
fi

exec "$@"
