#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 1 ] || [ -z "${1:-}" ]; then
  echo "Usage: SMOKE_SUBSCRIBER_USER=... SMOKE_SUBSCRIBER_PASS=... SMOKE_ADMIN_USER=... SMOKE_ADMIN_PASS=... $0 <BASE_URL>"
  exit 2
fi

BASE_URL="${1%/}"
SUB_USER="${SMOKE_SUBSCRIBER_USER:-${SEED_SUBSCRIBER_USER:-}}"
SUB_PASS="${SMOKE_SUBSCRIBER_PASS:-${SEED_SUBSCRIBER_PASS:-}}"
ADM_USER="${SMOKE_ADMIN_USER:-${SEED_ADMIN_USER:-}}"
ADM_PASS="${SMOKE_ADMIN_PASS:-${SEED_ADMIN_PASS:-}}"

if [ -z "$SUB_USER" ] || [ -z "$SUB_PASS" ] || [ -z "$ADM_USER" ] || [ -z "$ADM_PASS" ]; then
  echo "FAIL env: set SMOKE_SUBSCRIBER_USER, SMOKE_SUBSCRIBER_PASS, SMOKE_ADMIN_USER, SMOKE_ADMIN_PASS"
  exit 2
fi

SUB_COOKIE="$(mktemp)"
ADM_COOKIE="$(mktemp)"
trap 'rm -f "$SUB_COOKIE" "$ADM_COOKIE"' EXIT

FAILURES=0

check_status() {
  local label="$1"
  local expected="$2"
  local actual="$3"
  if [ "$actual" = "$expected" ]; then
    echo "PASS ${label} (${actual})"
  else
    echo "FAIL ${label} (expected ${expected}, got ${actual})"
    FAILURES=$((FAILURES + 1))
  fi
}

code=$(curl -sS -o /dev/null -w "%{http_code}" "${BASE_URL}/health")
check_status "GET /health" "200" "$code"

code=$(curl -sS -o /dev/null -w "%{http_code}" "${BASE_URL}/login")
check_status "GET /login" "200" "$code"

code=$(curl -sS -o /dev/null -w "%{http_code}" "${BASE_URL}/api/me")
check_status "GET /api/me (unauthenticated)" "401" "$code"

sub_login_code=$(curl -sS -o /dev/null -w "%{http_code}" \
  -c "$SUB_COOKIE" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "username=${SUB_USER}" \
  --data-urlencode "password=${SUB_PASS}" \
  -X POST "${BASE_URL}/api/auth/login")
check_status "POST /api/auth/login (abonat)" "200" "$sub_login_code"

code=$(curl -sS -o /dev/null -w "%{http_code}" -b "$SUB_COOKIE" "${BASE_URL}/api/admin/ping")
check_status "GET /api/admin/ping (abonat)" "403" "$code"

adm_login_code=$(curl -sS -o /dev/null -w "%{http_code}" \
  -c "$ADM_COOKIE" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "username=${ADM_USER}" \
  --data-urlencode "password=${ADM_PASS}" \
  -X POST "${BASE_URL}/api/auth/login")
check_status "POST /api/auth/login (admin)" "200" "$adm_login_code"

code=$(curl -sS -o /dev/null -w "%{http_code}" -b "$ADM_COOKIE" "${BASE_URL}/api/admin/ping")
check_status "GET /api/admin/ping (admin)" "200" "$code"

if [ "$FAILURES" -gt 0 ]; then
  echo "Smoke test finished with ${FAILURES} failure(s)."
  exit 1
fi

echo "All smoke checks passed."
