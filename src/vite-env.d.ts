/// <reference types="vite/client" />

/** vite.config.ts 가 빌드할 때 채워 넣는 값 (git 커밋 개수로 만든 버전, 짧은 커밋 번호, 빌드한 날짜) */
declare const __APP_VERSION__: string
declare const __APP_COMMIT__: string
declare const __APP_BUILT__: string

/** vite.config.ts 에서 git 정보를 읽을 때만 쓰는 최소 선언 (@types/node 를 따로 설치하지 않으려고) */
declare module 'node:child_process' {
  export function execSync(command: string, options?: { stdio?: string[] }): { toString(): string }
}
