import type { Category, Schedule, Status } from './types'

let n = 0
interface Opt {
  end?: string
  time?: string
  allDay?: boolean
  status?: Status
  who?: string[]
  memo?: string
}
function m(date: string, title: string, category: Category, o: Opt = {}): Schedule {
  const status = o.status ?? 'todo'
  return {
    id: `mock-${++n}`,
    team_id: 'mock-team',
    title,
    category,
    start_date: date,
    end_date: o.end ?? date,
    start_time: o.time ?? null,
    end_time: null,
    is_all_day: o.allDay ?? false,
    is_completed: status === 'done',
    status,
    // 데모 모드에는 계정이 없어서 이름이 곧 id 다
    assignee_ids: o.who ?? [],
    assignee_names: o.who ?? [],
    memo: o.memo ?? null,
  }
}

// 2026년 11월·12월 샘플 (오늘=2026-12-18 기준으로 지난 마감은 대부분 완료, 일부는 지연 상태로 둠)
export const MOCK_SCHEDULES: Schedule[] = [
  // 11월
  m('2026-11-06', '장민지 건강검진', 'leave', { allDay: true, who: ['장민지'] }),
  m('2026-11-12', '임정민 연차', 'leave', { end: '2026-11-13', allDay: true, who: ['임정민'] }),
  m('2026-11-13', '영아터미쿠션 결과보고 마감', 'deadline', { status: 'done' }),
  m('2026-11-18', '이주현 연차', 'leave', { allDay: true, who: ['이주현'] }),
  m('2026-11-23', '인천의 아이 장학사업 신청서 제출 기한', 'deadline', { allDay: true, status: 'done' }),
  m('2026-11-25', '양팀장님 부재(아이돌봄 가족소통의날)', 'leave', { end: '2026-11-26', allDay: true, who: ['양팀장'] }),
  m('2026-11-26', '★법인월보고 제출마감', 'deadline', { status: 'done' }),
  m('2026-11-30', '신현주 연차', 'leave', { allDay: true, who: ['신현주'] }),
  m('2026-11-30', '2027년 이주배경아동지원사업 신청서 제출기한', 'deadline', { allDay: true, status: 'done' }),
  // 12월
  m('2026-12-02', '초록우산 영케어러 결과보고 제출 기한', 'deadline', { allDay: true, status: 'done' }),
  m('2026-12-04', '★11월 실적마감', 'deadline', { status: 'done' }),
  m('2026-12-09', '선학중복 추천 대상자 초기상담(정은)', 'work', { allDay: true, time: '10:00', who: ['정은'], status: 'done' }),
  m('2026-12-09', '박*옥 가정방문', 'visit', { time: '14:00', status: 'done' }),
  m('2026-12-11', '법인 사진제출 마감', 'deadline', { status: 'done' }),
  m('2026-12-11', '채연/한재원 연차', 'leave', { who: ['채연', '한재원'] }),
  m('2026-12-14', '사업보고서 작성마감', 'deadline', { memo: '작성 지연 중 — 월요일까지 초안 공유' }),
  m('2026-12-14', '오*숙 가정방문', 'visit', { time: '14:00', status: 'done' }),
  m('2026-12-16', '사업보고서 수기 마감', 'deadline', { status: 'in_progress' }),
  m('2026-12-16', '민지님 생일', 'etc', { who: ['민지'] }),
  m('2026-12-18', '인사평가자료 제출마감', 'deadline', { time: '18:00', status: 'in_progress' }),
  m('2026-12-18', '카드마감', 'deadline'),
  m('2026-12-21', '연말 결과보고 회의', 'meeting', { time: '10:30' }),
  m('2026-12-22', '후원물품 전달 방문', 'visit', { time: '15:00' }),
  m('2026-12-24', '계좌이체 마감', 'deadline'),
  m('2026-12-24', '★법인월보고 제출마감', 'deadline'),
  m('2026-12-24', '정은 연차', 'leave', { end: '2026-12-27', allDay: true, who: ['정은'] }),
  m('2026-12-28', '재원주임님 휴가', 'vacation', { allDay: true, who: ['재원'] }),
  m('2026-12-28', '정민 휴가', 'vacation', { end: '2026-12-30', allDay: true, who: ['정민'] }),
  m('2026-12-30', '법인 종무식', 'event'),
]
