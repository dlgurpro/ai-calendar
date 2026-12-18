#!/usr/bin/env bash
# 인앱 브라우저 감지(src/lib/inapp.ts) 테스트. briefing-test.sh 와 같은 방식으로 실행한다.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp src/lib/inapp.ts "$tmp/inapp.ts"
cp scripts/inapp-cases.ts "$tmp/run.ts"
node "$tmp/run.ts"
