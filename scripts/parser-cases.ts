import { parseInput } from './parser.ts'
// 자연어 파서 테스트 케이스. 오늘 = 2026-12-18 (금) 로 고정해서 실행한다. (실행: npm run test:parser)
// 형식: [입력 문장, 기대값]  — 기대값에 적은 항목만 비교한다.
type E = Partial<{ cat: string; s: string; e: string; t: string; et: string; allDay: boolean; who: string[]; title: string }>
const C: [string, E][] = [
 ['이혁 팀장님은 1월 1일부터 1월 8일까지 휴가로 처리해줘', { cat: 'vacation', s: '2027-01-01', e: '2027-01-08', allDay: true, who: ['이혁'], title: '이혁 팀장님 휴가' }],
 ['1월 1일부터 3일간 이혁 휴가', { cat: 'vacation', s: '2027-01-01', e: '2027-01-03', who: ['이혁'], title: '이혁 휴가' }],
 ['12월 24일부터 3일 동안 정은 연차', { cat: 'leave', s: '2026-12-24', e: '2026-12-26', who: ['정은'] }],
 ['12월 24일부터 27일까지 정은 연차', { cat: 'leave', s: '2026-12-24', e: '2026-12-27', who: ['정은'], title: '정은 연차' }],
 ['정민 휴가 12/28~12/30', { cat: 'vacation', s: '2026-12-28', e: '2026-12-30', who: ['정민'] }],
 ['12/28~1/3 신현주 연차', { cat: 'leave', s: '2026-12-28', e: '2027-01-03', who: ['신현주'] }],
 ['정민 12/28~30 휴가', { s: '2026-12-28', e: '2026-12-30', who: ['정민'] }],
 ['채연/한재원 연차 12월 11일', { cat: 'leave', s: '2026-12-11', who: ['채연', '한재원'] }],
 ['박팀장님 연차 내일', { cat: 'leave', s: '2026-12-19', who: ['박팀장'] }],
 ['금요일 사업보고서 마감', { cat: 'deadline', s: '2026-12-18', title: '사업보고서 마감' }],
 ['수요일 오후 3시 센터 회의', { cat: 'meeting', s: '2026-12-23', t: '15:00', title: '센터 회의' }],
 ['다음주 월요일 센터 팀회의 10시', { cat: 'meeting', s: '2026-12-21', t: '10:00' }],
 ['이번주 금요일 마감', { cat: 'deadline', s: '2026-12-18' }],
 ['이번 주 토요일 법인 행사', { cat: 'event', s: '2026-12-19' }],
 ['다음주 화요일부터 목요일까지 교육', { cat: 'edu', s: '2026-12-22', e: '2026-12-24' }],
 ['내일부터 3일간 출장', { cat: 'visit', s: '2026-12-19', e: '2026-12-21' }],
 ['내일부터 모레까지 교육', { cat: 'edu', s: '2026-12-19', e: '2026-12-20' }],
 ['3일 후 회의', { cat: 'meeting', s: '2026-12-21' }],
 ['일주일 뒤 방문', { cat: 'visit', s: '2026-12-25' }],
 ['내일 이혁 팀장 점심시간 약속 잡을 것 한 시간 정도', { s: '2026-12-19', t: '12:00', et: '13:00' }],
 ['내일 오후 2시부터 (3시까지) 가정 방문 담당자는 홍길동', { cat: 'visit', s: '2026-12-19', t: '14:00', et: '15:00', who: ['홍길동'], title: '가정 방문' }],
 ['내일 오후 2시부터 3시까지 가정 방문 담당 홍길동', { cat: 'visit', t: '14:00', et: '15:00', who: ['홍길동'], title: '가정 방문' }],
 ['내일 회의 담당자는 정은, 채연', { cat: 'meeting', s: '2026-12-19', who: ['정은', '채연'], title: '회의' }],
 ['사업보고서 마감 박팀장 담당', { cat: 'deadline', who: ['박팀장'], title: '사업보고서 마감' }],
 ['내일 점심 약속', { s: '2026-12-19', t: '12:00' }],
 ['내일 저녁 식사 2시간', { s: '2026-12-19', t: '18:00', et: '20:00' }],
 ['내일 오후 3시 회의 1시간 반', { cat: 'meeting', s: '2026-12-19', t: '15:00', et: '16:30' }],
 ['내일 10시 미팅 30분', { s: '2026-12-19', t: '10:00', et: '10:30' }],
 ['내일 정은 시간차', { s: '2026-12-19', cat: 'vacation' }],
 ['2주 후 보고서 제출', { cat: 'deadline', s: '2027-01-01' }],
 ['월말 정산 마감', { cat: 'deadline', s: '2026-12-31' }],
 ['다음 달 5일 법인월보고 제출', { cat: 'deadline', s: '2027-01-05' }],
 ['내일 오후 2시 박옥 가정방문', { cat: 'visit', s: '2026-12-19', t: '14:00', title: '박옥 가정방문' }],
 ['내일 오후 2시~4시 회의', { cat: 'meeting', s: '2026-12-19', t: '14:00', et: '16:00', title: '회의' }],
 ['12월 24일 14:00-16:00 회의', { s: '2026-12-24', t: '14:00', et: '16:00' }],
 ['모레 오전 10시부터 12시까지 교육', { cat: 'edu', s: '2026-12-20', t: '10:00', et: '12:00' }],
 ['내일 11시~1시 점심 회의', { t: '11:00', et: '13:00' }],
 ['오늘 6시 반 저녁약속', { s: '2026-12-18', t: '18:30' }],
 ['저녁 7시 송년회', { cat: 'event', t: '19:00', title: '송년회' }],
 ['내일 오전 11시 30분 법인 감사 대응회의', { cat: 'meeting', t: '11:30' }],
 ['3시간 회의 내일', { cat: 'meeting', s: '2026-12-19', t: undefined as unknown as string }],
 ['12월 31일 종무식', { cat: 'event', s: '2026-12-31' }],
 ['1월 5일 오전 9시 30분 신년회의', { cat: 'meeting', s: '2027-01-05', t: '09:30' }],
 ['1월 2일 토요일 가정방문', { cat: 'visit', s: '2027-01-02', title: '가정방문' }],
 ['24일 연차', { cat: 'leave', s: '2026-12-24' }],
 ['24일에 회의', { cat: 'meeting', s: '2026-12-24', title: '회의' }],
 ['5일 오후 회의', { s: '2027-01-05' }],
 ['2027-01-05 회의', { s: '2027-01-05' }],
 ['12월24일 회의', { s: '2026-12-24' }],
 ['12 월 24 일 회의', { s: '2026-12-24' }],
 ['오후 3시 팀회의', { s: '2026-12-18', t: '15:00' }],
 ['회의 자료 제출 내일', { cat: 'deadline', s: '2026-12-19' }],
 ['정은님 반차 내일 오후', { cat: 'vacation', s: '2026-12-19', who: ['정은'], allDay: true }],
 ['민지님 생일 12월 16일', { s: '2026-12-16' }],
 ['점심 약속', { cat: 'etc', s: '2026-12-18' }],
 ['정오 점심 회의', { t: '12:00' }],
]
let bad = 0
for (const [inp, ex] of C) {
  const d = parseInput(inp, '2026-12-18').draft
  const got: E = { cat: d.category, s: d.start_date, e: d.end_date, t: d.start_time ?? undefined, et: d.end_time ?? undefined, allDay: d.is_all_day, who: d.assignee_names, title: d.title }
  const fails: string[] = []
  for (const k of Object.keys(ex) as (keyof E)[]) {
    const a = JSON.stringify(got[k]); const b = JSON.stringify(ex[k])
    if (k === 'e' ? false : a !== b) fails.push(`${k}: 기대 ${b} / 실제 ${a}`)
    if (k === 'e' && got.e !== ex.e) fails.push(`e: 기대 ${ex.e} / 실제 ${got.e}`)
  }
  if (fails.length) { bad++; console.log(`✗ ${inp}\n    ${fails.join('\n    ')}\n    (전체: ${d.category} ${d.start_date}~${d.end_date} ${d.start_time ?? ''}${d.end_time ? '~' + d.end_time : ''} 담당=${JSON.stringify(d.assignee_names)} 제목="${d.title}")`) }
}
console.log(`\n${C.length - bad}/${C.length} 통과`)
if (bad) process.exit(1)
