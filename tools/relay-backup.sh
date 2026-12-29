#!/bin/bash
# Installed on the VM as /usr/local/sbin/relay-backup.sh (relay-backup.service).
set -euo pipefail
umask 077
TS=$(date -u +%Y%m%dT%H%M%SZ)
OUT="/var/lib/relay/backups/relay-${TS}.tgz"
BUCKET="gs://relay-prod-backups-a22a835c"
SNAP=$(mktemp -d /var/lib/relay/backups/.snap.XXXX)
trap 'rm -rf "$SNAP"' EXIT
# consistent SQLite snapshot (online backup API), not a raw copy of a live db
python3 -c 'import sqlite3,sys; s=sqlite3.connect("file:/var/lib/relay/cloud.sqlite?mode=ro",uri=True); d=sqlite3.connect(sys.argv[1]); s.backup(d); d.close(); s.close()' "$SNAP/cloud.sqlite"
tar -C / -czf "$OUT" var/lib/relay/.data var/lib/relay/tenants etc/relay/relay.env -C "$SNAP" cloud.sqlite
SHA=$(sha256sum "$OUT" | awk '{print $1}')
echo "$SHA  $(basename "$OUT")" > "${OUT}.sha256"

# Offsite copy. Fail loudly: a backup that exists only on the VM is not a backup.
/snap/bin/gsutil cp "$OUT" "${BUCKET}/$(basename "$OUT")"
/snap/bin/gsutil cp "${OUT}.sha256" "${BUCKET}/$(basename "$OUT").sha256"

find /var/lib/relay/backups -maxdepth 1 -name 'relay-*.tgz*' -mtime +7 -delete

# Media is large and rarely changes, so it is copied incrementally instead of
# packed into every archive. No -d: a file deleted on the VM stays in the bucket.
/snap/bin/gsutil -m rsync -r /var/lib/relay/media "${BUCKET}/media"
