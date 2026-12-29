#!/usr/bin/env bash
# Exits non-zero when the API doesn't answer GET /api/health with 200 (issue #58).
# Run hourly by .github/workflows/notify.yml; a failed run makes GitHub email the workflow's owner.
# A sleeping free Render instance needs up to about a minute to start, so retry for a few minutes
# before calling it down.
set -u
url="${1:-https://liftlog.lindb.se}/api/health"
attempts="${ATTEMPTS:-5}"
delay="${DELAY:-30}"

for i in $(seq 1 "$attempts"); do
  headers=$(curl --silent --max-time 90 --output /dev/null --dump-header - "$url" || true)
  status=$(printf '%s\n' "$headers" | awk 'toupper($1) ~ /^HTTP\// { code = $2 } END { print code }')
  routing=$(printf '%s\n' "$headers" | awk -F': *' 'tolower($1) == "x-render-routing" { gsub(/\r/, "", $2); print $2 }')
  if [ "$status" = "200" ]; then
    echo "API healthy (attempt $i)"
    exit 0
  fi
  echo "Attempt $i/$attempts: HTTP ${status:-none}${routing:+, x-render-routing: $routing}"
  [ "$i" -lt "$attempts" ] && sleep "$delay"
done

echo "::error::Crosscut API is down: $url answered HTTP ${status:-none}${routing:+ (x-render-routing: $routing)}. Redeploy liftlog-api on Render."
exit 1
