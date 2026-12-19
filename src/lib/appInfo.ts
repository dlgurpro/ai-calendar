/** 앱 정보 (앱 정보 창·로그인 화면 하단). 버전은 빌드할 때 git 커밋 개수로 자동 계산된다 */
export const APP_NAME = '팀 달력'
export const APP_VERSION = __APP_VERSION__
export const APP_COMMIT = __APP_COMMIT__
export const APP_BUILT = __APP_BUILT__

/** 저작권자: 빌드 환경변수 VITE_COPYRIGHT_HOLDER 로 정한다(.env 에 적으면 저장소에는 올라가지 않는다). 없으면 앱 이름으로 표시 */
export const COPYRIGHT_HOLDER = (import.meta.env.VITE_COPYRIGHT_HOLDER as string | undefined)?.trim() || APP_NAME
/** 연도는 빌드한 해 */
export const COPYRIGHT = `© ${APP_BUILT.slice(0, 4) || new Date().getFullYear()} ${COPYRIGHT_HOLDER}`

/** 사용한 오픈소스 (표기 의무가 있는 라이선스가 있어 이름과 라이선스를 적는다) */
export const OPEN_SOURCE: { name: string; license: string }[] = [
  { name: 'React', license: 'MIT' },
  { name: 'Vite', license: 'MIT' },
  { name: 'Tailwind CSS', license: 'MIT' },
  { name: 'Supabase JS', license: 'MIT' },
  { name: 'Lucide Icons', license: 'ISC' },
  { name: 'vite-plugin-pwa', license: 'MIT' },
]
