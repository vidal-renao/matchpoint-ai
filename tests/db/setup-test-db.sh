#!/usr/bin/env bash
# Recreates the RLS test database from scratch.
# Usage: DB_ADMIN_URL=postgres://postgres@127.0.0.1:55432/postgres MIGRATIONS="001 002 ..." tests/db/setup-test-db.sh
set -euo pipefail
ADMIN_URL="${DB_ADMIN_URL:-postgres://postgres@127.0.0.1:55432/postgres}"
DB_NAME="${DB_NAME:-matchpoint_test}"
MIGRATIONS="${MIGRATIONS:-001_initial_schema 002_applications 003_seed_jobs_multisector 004_indeed_jobs 005_agencies 006_fix_schema 007_security_hardening 008_stripe_billing 009_team_invites 010_agencies_column_grants 011_least_privilege_grants 012_agency_members_role_check}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BASE_URL="${ADMIN_URL%/*}"

psql "$ADMIN_URL" -qX -v ON_ERROR_STOP=1 -c "drop database if exists $DB_NAME with (force)" -c "create database $DB_NAME"
DB_URL="$BASE_URL/$DB_NAME"
psql "$DB_URL" -qX -v ON_ERROR_STOP=1 -f "$ROOT/tests/db/supabase-shim.sql"
for m in $MIGRATIONS; do
  psql "$DB_URL" -qX -v ON_ERROR_STOP=1 -f "$ROOT/sql/$m.sql" >/dev/null
  echo "applied $m"
done
