#!/bin/bash
# Puts Siri's "Add a task" in place in the cloud: the shortcut_keys table (schema.sql; additive, nothing is dropped or
# rewritten) and the `shortcut` function the shortcut talks to. Safe to run again. Needs the Supabase CLI logged in.
set -euo pipefail
cd "$(dirname "$0")/.."
REF=rpuucdqopfgsiqtqodli
SB="npx -y supabase@2"
echo "1/2 Database"
$SB db query --linked --project-ref "$REF" -f supabase/schema.sql >/dev/null
echo "2/2 Function"
mkdir -p supabase/functions/shortcut/lib && cp js/quickadd.js js/dates.js supabase/functions/shortcut/lib/
# The shortcut signs its calls with its Shortcut key (checked by the function), not a Supabase sign-in.
$SB functions deploy shortcut --project-ref "$REF" --use-api --no-verify-jwt
echo "Done. In the app: Settings > Shortcuts and Siri > Set up Siri."
