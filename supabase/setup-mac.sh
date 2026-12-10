#!/bin/bash
# Puts Apple Reminders sync and calendar writing in place in the cloud: the database additions (schema.sql: the
# apple.seen/info columns, apple_base, apple_patch, apple_linked; all additive, nothing is dropped or rewritten)
# and the `mac` function the Mac helper talks to. Safe to run again. Needs the Supabase CLI to be logged in.
# Before the first run: in the app, Settings > Backup > Download backup.
set -euo pipefail
cd "$(dirname "$0")/.."
REF=rpuucdqopfgsiqtqodli
SB="npx -y supabase@2"
read -r -p "Downloaded a backup from Settings first? [y/N] " ok
[ "$ok" = y ] || [ "$ok" = Y ] || { echo "Stopped. Download a backup first."; exit 1; }
echo "1/2 Database"
$SB db query --linked --project-ref "$REF" -f supabase/schema.sql >/dev/null
echo "2/2 Function"
mkdir -p supabase/functions/mac/lib && cp js/applesync.js supabase/functions/mac/lib/
# The helper signs its calls with its Mac key (checked by the function), not a Supabase sign-in.
$SB functions deploy mac --project-ref "$REF" --use-api --no-verify-jwt
echo "Done. Now reinstall the Mac helper: mac/install.sh"
