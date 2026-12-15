#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "=== 1. Legacy LLM provider reference scan ==="
if grep -rniE "gemini|anthropic|claude|openai|gpt" app/ components/ hooks/ lib/ proxy.ts .env.example; then
  echo "FAIL: Legacy LLM provider references found."
  exit 1
fi
echo "PASS: Zero legacy LLM provider references outside lockfile/docs history."

echo "=== 2. Secret prefix & env hygiene scan ==="
if grep -rnE "NEXT_PUBLIC_.*(NVIDIA|IMAGE_API|SERVICE_ROLE|SECRET)" app/ components/ hooks/ lib/ proxy.ts .env.example; then
  echo "FAIL: Secret variable uses NEXT_PUBLIC_ prefix."
  exit 1
fi
if git ls-files '.env*' | grep -vx '.env.example'; then
  echo "FAIL: Non-example .env file is tracked in git."
  exit 1
fi
echo "PASS: No NEXT_PUBLIC_ secrets and .env files are excluded from git."

echo "=== 3. Typegen, TypeScript, ESLint, and Next.js Production Build ==="
npx next typegen
npx tsc --noEmit
npm run lint
npm run build
echo "PASS: Typegen, tsc, lint, and production build succeeded."

echo "=== 4. Security, Schema, Renderer & Extractor Unit Tests ==="
TMP_UNIT="$(mktemp -d /tmp/quintech-unit.XXXXXX)"
trap 'rm -rf "$TMP_UNIT"' EXIT
NODE_PATH="$ROOT_DIR/node_modules" node - "$ROOT_DIR" "$TMP_UNIT" <<'EOF'
const fs = require("fs");
const path = require("path");
const Module = require("module");
const ts = require("typescript");

const [rootDir, outDir] = process.argv.slice(2);
const files = ["tests/unit_security_test.ts"];
function walk(dirRel) {
  const full = path.join(rootDir, dirRel);
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const rel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) walk(rel);
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
      files.push(rel);
    }
  }
}
walk("lib");
walk("app/api/chat/guest");

for (const rel of files) {
  const srcPath = path.join(rootDir, rel);
  const src = fs.readFileSync(srcPath, "utf8");
  const { outputText } = ts.transpileModule(src, {
    fileName: srcPath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const dest = path.join(outDir, rel.replace(/\.ts$/, ".js"));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, outputText, "utf8");
}

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith("@/")) {
    return origResolve.call(
      this,
      path.join(outDir, request.slice(2)),
      parent,
      isMain,
      options
    );
  }
  return origResolve.call(this, request, parent, isMain, options);
};

require(path.join(outDir, "tests/unit_security_test.js"));
EOF

echo "=== 5. PostgreSQL 17 RLS, Quota, Storage & Admin Security Suites ==="
bash scripts/test-rls.sh
bash scripts/test-quotas.sh
bash scripts/test-storage-rls.sh
bash scripts/test-admin.sh

echo "=== 6. HTTP Security Headers & Protected Route Checks ==="
PORT=3198
NEXT_PUBLIC_SUPABASE_URL="https://example.supabase.co" \
NEXT_PUBLIC_SUPABASE_ANON_KEY="dummy-anon-key" \
npx next start -p "$PORT" > /tmp/quintech-verify-start.log 2>&1 &
SRV_PID=$!
cleanup_all() {
  kill "$SRV_PID" 2>/dev/null || true
  wait "$SRV_PID" 2>/dev/null || true
  rm -rf "$TMP_UNIT"
}
trap cleanup_all EXIT

for i in $(seq 1 40); do
  if curl -s -o /dev/null "http://127.0.0.1:$PORT/login"; then
    break
  fi
  sleep 0.5
done

# Public page routes return 200
for path in / /login /register /forgot-password; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PORT$path")
  if [ "$code" != "200" ]; then
    echo "FAIL: Expected 200 on public $path, got $code"
    exit 1
  fi
done

# /api/health returns 200 when NVIDIA_API_KEY is set or 503 when unset in production
health_code=$(curl -s -o /tmp/quintech-health.json -w "%{http_code}" "http://127.0.0.1:$PORT/api/health")
if [ "$health_code" != "200" ] && [ "$health_code" != "503" ]; then
  echo "FAIL: Expected 200 or 503 on /api/health, got $health_code"
  exit 1
fi
grep -q '"brand":"QUINTECH AI"' /tmp/quintech-health.json

# Verify HTTP security headers on landing page
headers=$(curl -sI "http://127.0.0.1:$PORT/")
echo "$headers" | grep -qi "x-content-type-options: nosniff"
echo "$headers" | grep -qi "x-frame-options: DENY"
echo "$headers" | grep -qi "referrer-policy: strict-origin-when-cross-origin"
echo "$headers" | grep -qi "permissions-policy: camera=(), microphone=(self), geolocation=()"

# Protected page routes redirect unauthenticated users (307)
for path in /chat /dashboard /account /studios /studios/pdf /studios/docx /studios/xlsx /studios/pptx /studios/image /studios/analyze /admin; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PORT$path")
  if [ "$code" != "307" ]; then
    echo "FAIL: Expected 307 redirect on unauthenticated $path, got $code"
    exit 1
  fi
done

# Protected API GET routes reject unauthenticated users (401 or fail-closed 503 if NEXT_PUBLIC_SUPABASE_* was absent at build time)
for path in /api/account /api/dashboard /api/conversations /api/files/upload /api/admin/users /api/admin/plans /api/admin/health /api/admin/audit; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PORT$path")
  if [ "$code" != "401" ] && [ "$code" != "503" ]; then
    echo "FAIL: Expected 401 or 503 on unauthenticated GET $path, got $code"
    exit 1
  fi
done

# Protected API POST routes reject unauthenticated users (401 or fail-closed 503)
for path in /api/chat /api/studios/pdf /api/studios/docx /api/studios/xlsx /api/studios/pptx /api/studios/image /api/files/analyze; do
  code=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" -d '{}' "http://127.0.0.1:$PORT$path")
  if [ "$code" != "401" ] && [ "$code" != "503" ]; then
    echo "FAIL: Expected 401 or 503 on unauthenticated POST $path, got $code"
    exit 1
  fi
done

echo "PASS: Production build public routes (200), security headers, redirects (307), and API fail-closed guards verified."
echo "====================================================================="
echo "ALL M11 VERIFICATION CHECKS PASSED"
echo "====================================================================="
