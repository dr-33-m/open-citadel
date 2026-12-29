#!/usr/bin/env bash
#
# Register the models Samwell Cloud prices and shows from, on the server.
#
# WHY THIS EXISTS
#
# Chat goes through OpenRouter's router, which picks the brain for each
# message, so there is no catalogue to choose from and no plan tiers. The
# `cloud_models` table still matters: it holds each model's price (what a turn
# is charged when OpenRouter reports no cost), which models can read images
# (`modelsThatSee`), and the models the server names itself (the introduction's
# and the background brain). A model missing from it answers 503 where the
# server has to look it up.
#
# `initDb` only seeds when the table is EMPTY, so a deploy will not add these by
# itself. Adding an id that is there already refreshes its metadata, so this is
# safe to run again. Nothing is retired: a thread that used a model long ago
# still has to be priced.
#
# Run this from your machine, not from inside the container: it talks to the
# public HTTPS endpoint. The admin key is never printed or written anywhere.
#
# Usage:
#   ./scripts/register-cloud-models.sh          (prompts for the key, hidden)
#   ADMIN_API_KEY=... ./scripts/register-cloud-models.sh
set -euo pipefail

# The admin key has to be supplied. Coolify's env API redacts every value on
# the list endpoint (`--show-sensitive` does not change it), so this cannot
# fetch the key for you. Copy it from the Coolify dashboard: the app ->
# Environment Variables -> ADMIN_API_KEY.
#
# Prefix the command with a space and your shell will keep it out of history:
#
#    ADMIN_API_KEY='...' ./scripts/register-cloud-models.sh
#
# Read from the terminal itself, a line at a time, until one has something in
# it. A value copied out of a dashboard often starts with a newline; a single
# `read` took that as the whole answer, the script exited, and the rest of the
# paste landed in the shell, which ran the key as a command and put it in the
# history. Whitespace and bracketed-paste markers are stripped for the same
# reason.
if [ -z "${ADMIN_API_KEY:-}" ]; then
  printf 'ADMIN_API_KEY (from the Coolify app env, input hidden): ' >&2
  while IFS= read -rs line </dev/tty; do
    line="${line//$'\e[200~'/}"
    line="${line//$'\e[201~'/}"
    line="${line//[[:space:]]/}"
    if [ -n "$line" ]; then ADMIN_API_KEY="$line"; break; fi
  done
  unset line
  echo >&2
fi
[ -n "${ADMIN_API_KEY:-}" ] || { echo "No admin key given, nothing to do." >&2; exit 1; }

# The official API, the same host the app and SAMWELL_API_RESOURCE use.
SAMWELL_CLOUD_URL="${SAMWELL_CLOUD_URL:-https://api.open-citadel.online}"
BASE="${SAMWELL_CLOUD_URL%/}"

# The key as a curl config on stdin: on the command line, any program on this
# machine could read it while curl runs.
admin_header() { printf 'header = "x-admin-key: %s"\n' "$ADMIN_API_KEY"; }

register() { # <model-id>
  printf '  %-34s ' "$1"
  code=$(admin_header | curl -K - -s -o /tmp/rcm-out.json -w '%{http_code}' -X POST "$BASE/admin/models" \
    -H 'Content-Type: application/json' \
    -d "{\"id\":\"$1\"}")
  if [ "$code" = "200" ]; then echo "ok"; else echo "FAILED ($code): $(head -c 200 /tmp/rcm-out.json)"; fi
}

# `openai/gpt-6-luna-pro` is ONBOARDING_MODEL_ID: an onboarding turn billed to
# the reader looks it up here, and a missing row answers 503.
register 'z-ai/glm-5.3-flash'
register 'openai/gpt-6-luna-pro'
register 'anthropic/claude-haiku-5.5'
register 'anthropic/claude-sonnet-5.5'
register 'openai/gpt-6.1-sol'
register 'deepseek/deepseek-v4-pro-0813'
register 'anthropic/claude-opus-5.5'
register 'x-ai/grok-4.7'
register 'moonshotai/kimi-k3'

echo
echo "Catalogue now:"
curl -s "$BASE/health" | python3 -c "import sys,json;d=json.load(sys.stdin);print(' router:',d.get('routerModel'));print(' onboarding:',d.get('onboardingModel'));print(' missing prices:',d.get('modelsMissingPrices'))"
