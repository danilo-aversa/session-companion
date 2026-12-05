#!/usr/bin/env bash
set -euo pipefail
# No existing project, no hosted CLI credentials, no remote flags.
repo="$(cd "$(dirname "$0")/../.." && pwd)"
unset SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD SUPABASE_PROJECT_ID SUPABASE_REMOTE SUPABASE_WORKDIR
base="${RUNNER_TEMP:-/tmp}"
work="$(mktemp -d "$base/sc-d-isolated.XXXXXXXX")"
chmod 700 "$work"
if [[ -n "${GITHUB_ENV:-}" ]]; then printf 'SC_D_LOCAL_ROOT=%s\n' "$work" >> "$GITHUB_ENV"; fi
cd "$work"
supabase --version
supabase init --help >/dev/null
supabase migration new --help >/dev/null
supabase start --help >/dev/null
supabase db reset --help >/dev/null
supabase status --help >/dev/null
supabase db advisors --help >/dev/null
supabase migration list --help >/dev/null
supabase init > init.log 2>&1
# CLI 3.5 generates jsonc; use the checked local TOML explicitly.
rm -f supabase/config.jsonc supabase/config.json supabase/config.toml
id="sc-d-$(basename "$work" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9-')"
sed "s/^project_id = .*/project_id = \"$id\"/" "$repo/backend/local/config.toml" > supabase/config.toml
supabase migration new live_authority > migration-new.log 2>&1
mapfile -t migrations < <(find supabase/migrations -maxdepth 1 -name '*_live_authority.sql')
[[ "${#migrations[@]}" = 1 ]]
cp "$repo/backend/migrations/001_live_authority.sql" "${migrations[0]}"
cmp "$repo/backend/migrations/001_live_authority.sql" "${migrations[0]}"
sha256sum "${migrations[0]}"
if [[ -f "$repo/backend/migrations/002_session_tools.sql" ]]; then
  sleep 1 # CLI migration IDs are second-resolution; keep strict ordering.
  supabase migration new session_tools > f-migration-new.log 2>&1
  mapfile -t f_migrations < <(find supabase/migrations -maxdepth 1 -name '*_session_tools.sql')
  [[ "${#f_migrations[@]}" = 1 ]]
  cp "$repo/backend/migrations/002_session_tools.sql" "${f_migrations[0]}"
  cmp "$repo/backend/migrations/002_session_tools.sql" "${f_migrations[0]}"
  sha256sum "${f_migrations[0]}"
fi
if ! supabase start > start.log 2>&1; then
  node "$repo/backend/local/sanitize-log.mjs" start.log
  exit 1
fi
if ! supabase db reset --no-seed > reset.log 2>&1; then
  node "$repo/backend/local/sanitize-log.mjs" reset.log
  exit 1
fi
supabase status -o env > status.env 2> status.log
chmod 600 status.env
supabase migration list --local > migrations.log 2>&1
node "$repo/backend/local/sanitize-log.mjs" migrations.log
echo "Isolated local stack started and reset; credentials not printed."
