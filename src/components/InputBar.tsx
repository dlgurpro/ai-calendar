import { useEffect, useMemo, useRef, useState } from 'react'
import { Mic, MicOff, Pencil, Send } from 'lucide-react'
import type { NewSchedule } from '../lib/types'
import { useLabels } from '../lib/labels'
import { parseInput } from '../lib/parser'
import { koDate } from '../lib/dates'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition

interface Props {
  today: string
  onSubmit: (d: NewSchedule) => void
  onEdit: (d: NewSchedule) => void
  className?: string
}

export function InputBar({ today, onSubmit, onEdit, className = '' }: Props) {
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const recRef = useRef<any>(null)
  /** 사용자가 마이크를 켜 둔 상태인지. 브라우저가 침묵으로 세션을 끊어도 이 값이 true면 다시 시작합니다. */
  const wantRef = useRef(false)
  /** 세션이 재시작되기 전까지 인식된 문장(재시작하면 브라우저의 결과가 비워지므로 직접 이어 붙임) */
  const baseRef = useRef('')
  const lastRef = useRef('')
  const { labels, labelOf } = useLabels()
  const parsed = useMemo(() => (text.trim() ? parseInput(text, today, labels) : null), [text, today, labels])

  const stopMic = () => {
    wantRef.current = false
    recRef.current?.stop()
    setListening(false)
  }

  useEffect(
    () => () => {
      wantRef.current = false
      recRef.current?.stop()
    },
    [],
  )

  const startSession = () => {
    const rec = new SR()
    rec.lang = 'ko-KR'
    rec.interimResults = true
    rec.continuous = true // 말 사이의 공백에서 끊기지 않게
    rec.onresult = (e: any) => {
      if (!wantRef.current) return // 마이크를 끈 뒤 늦게 도착한 결과는 무시
      let t = ''
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript
      lastRef.current = baseRef.current + t
      setText(lastRef.current)
    }
    rec.onend = () => {
      if (!wantRef.current) return setListening(false)
      // 침묵 등으로 브라우저가 세션을 끝냈지만 사용자는 끄지 않았으므로 이어서 다시 듣기
      baseRef.current = lastRef.current.trim() ? `${lastRef.current.trim()} ` : ''
      try {
        startSession()
      } catch {
        stopMic()
      }
    }
    rec.onerror = (e: any) => {
      // no-speech(침묵)/aborted는 onend에서 재시작. 권한 거부 같은 실제 오류만 종료
      if (e.error === 'no-speech' || e.error === 'aborted') return
      stopMic()
    }
    recRef.current = rec
    rec.start()
  }

  const toggleMic = () => {
    if (!SR) return alert('이 브라우저는 음성 입력을 지원하지 않습니다. (Chrome/Safari + HTTPS 필요)')
    if (listening) return stopMic()
    wantRef.current = true
    baseRef.current = ''
    lastRef.current = ''
    setListening(true)
    try {
      startSession()
    } catch {
      stopMic()
    }
  }

  const submit = () => {
    if (!parsed) return
    stopMic() // 전송하면 마이크도 같이 끔 (stop 후 늦게 도착하는 인식 결과가 입력창에 다시 들어오지 않게 abort)
    recRef.current?.abort?.()
    onSubmit(parsed.draft)
    setText('')
    baseRef.current = ''
    lastRef.current = ''
  }

  return (
    <div className={className}>
      {parsed && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className={`rounded-full px-2 py-0.5 font-semibold ${labelOf(parsed.draft.category).style.soft} ${labelOf(parsed.draft.category).style.text}`}>
            {labelOf(parsed.draft.category).name}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {koDate(parsed.draft.start_date)}
            {parsed.draft.end_date > parsed.draft.start_date && ` ~ ${koDate(parsed.draft.end_date)}`}
          </span>
          {parsed.draft.start_time && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{parsed.draft.start_time}</span>
          )}
          <span className="truncate font-medium text-slate-700 dark:text-slate-200">{parsed.draft.title}</span>
          {!parsed.hasDate && <span className="text-amber-600">날짜 미인식 → 오늘로 등록</span>}
        </div>
      )}
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 pl-3 shadow-sm focus-within:border-brand-400 dark:border-slate-700 dark:bg-slate-800">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && submit()}
          placeholder={listening ? '듣고 있어요…' : '예) 내일 오후 2시 박옥 가정방문'}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
        />
        <button
          onClick={toggleMic}
          aria-label="음성 입력"
          className={`grid h-9 w-9 place-items-center rounded-xl transition ${
            listening ? 'animate-pulse bg-rose-500 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-300'
          }`}
        >
          {listening ? <MicOff size={17} /> : <Mic size={17} />}
        </button>
        <button
          onClick={() => parsed && (onEdit(parsed.draft), setText(''))}
          disabled={!parsed}
          aria-label="수정 후 등록"
          title="수정 후 등록"
          className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-500 enabled:hover:bg-slate-200 disabled:opacity-40 dark:bg-slate-700 dark:text-slate-300"
        >
          <Pencil size={16} />
        </button>
        <button
          onClick={submit}
          disabled={!parsed}
          aria-label="등록"
          className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500 text-white enabled:hover:bg-brand-600 disabled:opacity-40"
        >
          <Send size={16} />
        </button>
      </div>
    </div>
  )
}
