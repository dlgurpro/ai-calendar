#!/usr/bin/env bash
# 오늘의 브리핑 계산(src/lib/briefing.ts) 테스트. parser-test.sh 와 같은 방식으로 실행한다.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for f in briefing types dates; do
  sed -E "s#from '\./(types|dates|briefing)'#from './\1.ts'#" "src/lib/$f.ts" > "$tmp/$f.ts"
done
cp scripts/briefing-cases.ts "$tmp/run.ts"
node "$tmp/run.ts"
