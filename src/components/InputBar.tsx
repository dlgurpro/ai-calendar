import { useEffect, useMemo, useRef, useState } from 'react'
import { Mic, MicOff, Pencil, Send } from 'lucide-react'
import { CATEGORY_STYLE, type NewSchedule } from '../lib/types'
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
  const parsed = useMemo(() => (text.trim() ? parseInput(text, today) : null), [text, today])

  useEffect(() => () => recRef.current?.stop(), [])

  const toggleMic = () => {
    if (!SR) return alert('이 브라우저는 음성 입력을 지원하지 않습니다. (Chrome/Safari + HTTPS 필요)')
    if (listening) return recRef.current?.stop()
    const rec = new SR()
    rec.lang = 'ko-KR'
    rec.interimResults = true
    rec.continuous = false
    rec.onresult = (e: any) => {
      let t = ''
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript
      setText(t)
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    recRef.current = rec
    setListening(true)
    rec.start()
  }

  const submit = () => {
    if (!parsed) return
    onSubmit(parsed.draft)
    setText('')
  }

  return (
    <div className={className}>
      {parsed && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className={`rounded-full px-2 py-0.5 font-semibold ${CATEGORY_STYLE[parsed.draft.category].soft} ${CATEGORY_STYLE[parsed.draft.category].text}`}>
            {CATEGORY_STYLE[parsed.draft.category].label}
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
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 pl-3 shadow-sm focus-within:border-sky-400 dark:border-slate-700 dark:bg-slate-800">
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
          className="grid h-9 w-9 place-items-center rounded-xl bg-sky-500 text-white enabled:hover:bg-sky-600 disabled:opacity-40"
        >
          <Send size={16} />
        </button>
      </div>
    </div>
  )
}
