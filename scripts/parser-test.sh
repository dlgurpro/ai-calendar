#!/usr/bin/env bash
# 자연어 파서(src/lib/parser.ts) 테스트.
# 소스는 확장자 없는 import를 쓰므로, 확장자를 붙인 사본을 임시 폴더에 만들어 Node(22.6+)로 직접 실행한다.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for f in parser types dates; do
  sed -E "s#from '\./(types|dates)'#from './\1.ts'#" "src/lib/$f.ts" > "$tmp/$f.ts"
done
cp scripts/parser-cases.ts "$tmp/run.ts"
node "$tmp/run.ts"
