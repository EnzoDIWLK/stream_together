#!/usr/bin/env bash
# Backs up the database to ~/backups (or BACKUP_DIR) while the site keeps running, and keeps the
# last 30 days. Run by deploy.sh before every update, and by a nightly cron job
# (see docs/server-guide.md). Uploaded films are not included: they are large and can be
# uploaded again.
set -euo pipefail
cd "$(dirname "$0")"

backup_dir=${BACKUP_DIR:-$HOME/backups}
mkdir -p "$backup_dir"

# Before the very first start there is nothing to back up.
if [ -z "$(docker compose --env-file .env ps -q web 2>/dev/null)" ]; then
	echo "The site isn't running yet: nothing to back up."
	exit 0
fi

# VACUUM INTO writes a consistent copy even while the site is writing to the database.
read -r -d '' js <<'EOF' || true
const { rmSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
rmSync('/app/data/backup.db', { force: true });
new DatabaseSync(process.env.DATABASE_PATH).exec("VACUUM INTO '/app/data/backup.db'");
EOF
docker compose --env-file .env exec -T web node --no-warnings -e "$js"

file="$backup_dir/lamplight-$(date +%F-%H%M).db"
docker compose --env-file .env cp web:/app/data/backup.db "$file"
docker compose --env-file .env exec -T web rm -f /app/data/backup.db
find "$backup_dir" -name 'lamplight-*.db' -mtime +30 -delete
echo "Backup saved: $file ($(du -h "$file" | cut -f1))"
