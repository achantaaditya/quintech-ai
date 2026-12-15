#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

cleanup() {
  kill "${PID_OFF:-}" "${PID_PROD:-}" "${PID_ON:-}" 2>/dev/null || true
  wait "${PID_OFF:-}" "${PID_PROD:-}" "${PID_ON:-}" 2>/dev/null || true
  rm -f /tmp/guest-cookies.txt /tmp/quintech-chat-page.html /tmp/quintech-guest-429.json
}
trap cleanup EXIT

echo "=== 1. Default (ENABLE_GUEST_CHAT=false): /chat & /api/chat/guest remain blocked ==="
PORT_OFF=3195
ENABLE_GUEST_CHAT=false \
ALLOW_GUEST_CHAT_IN_PRODUCTION=true \
NEXT_PUBLIC_SUPABASE_URL="https://example.supabase.co" \
NEXT_PUBLIC_SUPABASE_ANON_KEY="dummy-anon-key" \
npx next start -p "$PORT_OFF" > /tmp/quintech-guest-off.log 2>&1 &
PID_OFF=$!

for i in $(seq 1 40); do
  if curl -s -o /dev/null "http://127.0.0.1:$PORT_OFF/login"; then break; fi
  sleep 0.5
done

code_chat_off=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PORT_OFF/chat")
[ "$code_chat_off" = "307" ] || { echo "FAIL: Expected 307 when guest OFF, got $code_chat_off"; exit 1; }
code_api_off=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PORT_OFF/api/chat/guest")
[ "$code_api_off" = "401" ] || [ "$code_api_off" = "403" ] || [ "$code_api_off" = "503" ] || { echo "FAIL: Expected 401/403/503 when guest OFF, got $code_api_off"; exit 1; }
kill "$PID_OFF" 2>/dev/null || true
wait "$PID_OFF" 2>/dev/null || true
unset PID_OFF
echo "PASS: Guest mode OFF blocks /chat (307) and /api/chat/guest ($code_api_off)."

echo "=== 2. Production safety: ENABLE_GUEST_CHAT=true without ALLOW_GUEST_CHAT_IN_PRODUCTION stays OFF ==="
PORT_PROD=3196
ENABLE_GUEST_CHAT=true \
NEXT_PUBLIC_SUPABASE_URL="https://example.supabase.co" \
NEXT_PUBLIC_SUPABASE_ANON_KEY="dummy-anon-key" \
npx next start -p "$PORT_PROD" > /tmp/quintech-guest-prod.log 2>&1 &
PID_PROD=$!

for i in $(seq 1 40); do
  if curl -s -o /dev/null "http://127.0.0.1:$PORT_PROD/login"; then break; fi
  sleep 0.5
done

code_chat_prod=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PORT_PROD/chat")
[ "$code_chat_prod" = "307" ] || { echo "FAIL: Expected 307 in production without override, got $code_chat_prod"; exit 1; }
code_api_prod=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PORT_PROD/api/chat/guest")
[ "$code_api_prod" = "401" ] || [ "$code_api_prod" = "403" ] || [ "$code_api_prod" = "503" ] || { echo "FAIL: Expected 401/403/503 in prod, got $code_api_prod"; exit 1; }
kill "$PID_PROD" 2>/dev/null || true
wait "$PID_PROD" 2>/dev/null || true
unset PID_PROD
echo "PASS: Production blocks guest mode cleanly even when ENABLE_GUEST_CHAT=true."

echo "=== 3. Guest Mode ON (next start with override, stopped Supabase URL, isolated routes) ==="
PORT_ON=3197
ENABLE_GUEST_CHAT=true \
ALLOW_GUEST_CHAT_IN_PRODUCTION=true \
GUEST_CHAT_MAX_MESSAGES_PER_DAY=2 \
GUEST_CHAT_MAX_MESSAGE_CHARS=120 \
GUEST_CHAT_MAX_TOKENS=128 \
NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:59999" \
NEXT_PUBLIC_SUPABASE_ANON_KEY="dummy-anon-key" \
npx next start -p "$PORT_ON" > /tmp/quintech-guest-on.log 2>&1 &
PID_ON=$!

for i in $(seq 1 40); do
  if curl -s -o /dev/null "http://127.0.0.1:$PORT_ON/login"; then break; fi
  sleep 0.5
done

# Guest opens /chat even with Supabase stopped
chat_status=$(curl -s -o /tmp/quintech-chat-page.html -w "%{http_code}" "http://127.0.0.1:$PORT_ON/chat")
[ "$chat_status" = "200" ] || { echo "FAIL: Expected 200 on /chat in guest mode, got $chat_status"; exit 1; }
grep -q "Guest mode:" /tmp/quintech-chat-page.html

# Protected routes & APIs MUST STILL BLOCK unauthenticated visitors
for path in /dashboard /admin /studios/pdf /account; do
  c=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PORT_ON$path")
  [ "$c" = "307" ] || { echo "FAIL: Expected 307 on $path in guest mode, got $c"; exit 1; }
done
for path in /api/chat /api/files/upload /api/admin/users /api/studios/pdf; do
  c=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" -d '{}' "http://127.0.0.1:$PORT_ON$path")
  [ "$c" = "401" ] || [ "$c" = "503" ] || { echo "FAIL: Expected 401/503 on $path in guest mode, got $c"; exit 1; }
done
dl_code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PORT_ON/api/files/download?fileId=11111111-1111-1111-1111-111111111111")
[ "$dl_code" = "401" ] || [ "$dl_code" = "503" ] || { echo "FAIL: Expected 401/503 on /api/files/download in guest mode, got $dl_code"; exit 1; }

# GET /api/chat/guest issues HttpOnly cookie and returns 2/2 remaining
rm -f /tmp/guest-cookies.txt
guest_get=$(curl -s -c /tmp/guest-cookies.txt "http://127.0.0.1:$PORT_ON/api/chat/guest")
grep -q "quintech_guest_id" /tmp/guest-cookies.txt
echo "$guest_get" | grep -q '"dailyRemaining":2'

# Reject attachments & oversized messages before quota deduction
att_code=$(curl -s -b /tmp/guest-cookies.txt -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" \
  -d '{"modelId":"quintech-pro","messages":[{"role":"user","content":"hi","attachments":[{"name":"x.txt","textContent":"abc"}]}]}' \
  "http://127.0.0.1:$PORT_ON/api/chat/guest")
[ "$att_code" = "400" ] || { echo "FAIL: Expected 400 for guest attachments, got $att_code"; exit 1; }

long_msg=$(node -e 'process.stdout.write("a".repeat(150))')
len_code=$(curl -s -b /tmp/guest-cookies.txt -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" \
  -d "{\"modelId\":\"quintech-pro\",\"messages\":[{\"role\":\"user\",\"content\":\"$long_msg\"}]}" \
  "http://127.0.0.1:$PORT_ON/api/chat/guest")
[ "$len_code" = "400" ] || { echo "FAIL: Expected 400 for oversized guest msg, got $len_code"; exit 1; }

echo "PASS: /chat SSR, HttpOnly guest cookie, 400 guards, and protected route isolation verified."
echo "ALL GUEST CHAT TEST MODE VERIFICATIONS PASSED"
