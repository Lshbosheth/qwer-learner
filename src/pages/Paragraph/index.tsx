import Layout from '@/components/Layout'
import { PARAGRAPH_WPM_CHARS_PER_WORD, computeParagraphStats, getParagraphChars, normalizeParagraphText } from '@/utils/paragraphTyping'
import type { ReadingParagraph } from '@/utils/readingParagraphs'
import {
  fetchBuiltinReadingParagraphs,
  isValidReadingParagraphDate,
  loadUserReadingParagraphs,
  mergeReadingParagraphs,
  removeReadingParagraph,
  saveUserReadingParagraphs,
  todayDate,
  upsertReadingParagraph,
} from '@/utils/readingParagraphs'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink } from 'react-router-dom'
import IconArrowLeft from '~icons/tabler/arrow-left'
import IconRefresh from '~icons/tabler/refresh'
import IconTrash from '~icons/tabler/trash'

function formatDuration(ms: number): string {
  const seconds = Math.max(ms, 0) / 1000
  if (seconds < 60) {
    return `${seconds.toFixed(1)} 秒`
  }
  const minutes = Math.floor(seconds / 60)
  const restSeconds = seconds - minutes * 60
  return `${minutes} 分 ${restSeconds.toFixed(1)} 秒`
}

function getParagraphHeading(paragraph: ReadingParagraph): string {
  return paragraph.title ? `${paragraph.date} · ${paragraph.title}` : paragraph.date
}

function StatBlock({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl bg-indigo-50 px-3 py-4 dark:bg-gray-700">
      <span className="text-xs text-gray-500 dark:text-gray-300">{label}</span>
      <span className="mt-1 text-2xl font-bold text-gray-800 dark:text-gray-100">{value}</span>
      {hint && <span className="mt-1 text-center text-xs text-gray-500 dark:text-gray-400">{hint}</span>}
    </div>
  )
}

export default function ParagraphPage() {
  const [builtinParagraphs, setBuiltinParagraphs] = useState<ReadingParagraph[]>([])
  const [userParagraphs, setUserParagraphs] = useState<ReadingParagraph[]>(() => loadUserReadingParagraphs())
  const [activeParagraph, setActiveParagraph] = useState<ReadingParagraph | null>(null)

  const [input, setInput] = useState('')
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [finishedAt, setFinishedAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const [draftText, setDraftText] = useState('')
  const [draftDate, setDraftDate] = useState(() => todayDate())
  const [draftTitle, setDraftTitle] = useState('')
  const [formError, setFormError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetchBuiltinReadingParagraphs()
      .then((items) => {
        if (!cancelled) setBuiltinParagraphs(items)
      })
      .catch((error) => {
        console.warn('加载内置阅读段落失败', error)
        if (!cancelled) setBuiltinParagraphs([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  const savedParagraphs = useMemo(() => mergeReadingParagraphs(builtinParagraphs, userParagraphs), [builtinParagraphs, userParagraphs])

  const targetText = activeParagraph?.text ?? ''
  const chars = useMemo(() => getParagraphChars(targetText, input), [targetText, input])
  const isFinished = activeParagraph !== null && targetText.length > 0 && input.length >= targetText.length
  const elapsedMs = startedAt === null ? 0 : (finishedAt ?? now) - startedAt
  const stats = useMemo(() => computeParagraphStats(targetText, input, elapsedMs), [targetText, input, elapsedMs])

  useEffect(() => {
    if (activeParagraph === null || startedAt === null || finishedAt !== null) return
    const intervalId = window.setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(intervalId)
  }, [activeParagraph, startedAt, finishedAt])

  useEffect(() => {
    if (activeParagraph === null) return
    if (input.length >= activeParagraph.text.length) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return

      if (e.key === 'Backspace') {
        e.preventDefault()
        if (input.length > 0) {
          setInput(input.slice(0, -1))
          setFinishedAt(null)
        }
        return
      }

      if (e.key.length !== 1) return
      e.preventDefault()
      if (input.length >= activeParagraph.text.length) return

      const timestamp = Date.now()
      if (startedAt === null) {
        setStartedAt(timestamp)
        setNow(timestamp)
      }

      const nextInput = input + e.key
      setInput(nextInput)
      if (nextInput.length >= activeParagraph.text.length) {
        setFinishedAt(timestamp)
        setNow(timestamp)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeParagraph, input, startedAt])

  const resetPracticeState = useCallback(() => {
    setInput('')
    setStartedAt(null)
    setFinishedAt(null)
    setNow(Date.now())
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
  }, [])

  const startParagraph = useCallback(
    (paragraph: ReadingParagraph) => {
      const text = normalizeParagraphText(paragraph.text)
      if (!text) return
      setActiveParagraph({ ...paragraph, text })
      resetPracticeState()
      setFormError('')
    },
    [resetPracticeState],
  )

  const restartParagraph = useCallback(() => {
    if (!activeParagraph) return
    resetPracticeState()
  }, [activeParagraph, resetPracticeState])

  const backToImport = useCallback(() => {
    setActiveParagraph(null)
    resetPracticeState()
  }, [resetPracticeState])

  const handleImport = useCallback(() => {
    const text = normalizeParagraphText(draftText)
    if (!text) {
      setFormError('请粘贴一整段英文文本')
      return
    }
    const date = draftDate.trim() || todayDate()
    if (!isValidReadingParagraphDate(date)) {
      setFormError('请填写有效日期（YYYY-MM-DD）')
      return
    }
    const title = draftTitle.trim()
    const paragraph: ReadingParagraph = {
      date,
      ...(title ? { title } : {}),
      text,
    }
    const nextUser = upsertReadingParagraph(userParagraphs, paragraph)
    setUserParagraphs(nextUser)
    saveUserReadingParagraphs(nextUser)
    setActiveParagraph(paragraph)
    resetPracticeState()
    setFormError('')
    setDraftText('')
    setDraftTitle('')
  }, [draftDate, draftText, draftTitle, resetPracticeState, userParagraphs])

  const handleDelete = useCallback(
    (date: string) => {
      const nextUser = removeReadingParagraph(userParagraphs, date)
      setUserParagraphs(nextUser)
      saveUserReadingParagraphs(nextUser)
      if (activeParagraph?.date === date) {
        setActiveParagraph(null)
        resetPracticeState()
      }
    },
    [activeParagraph, resetPracticeState, userParagraphs],
  )

  const renderParagraph = () => (
    <div className="max-w-4xl select-none whitespace-pre-wrap break-words font-mono text-2xl leading-relaxed tracking-wide">
      {chars.map((item, index) => {
        const isCursor = !isFinished && index === input.length
        let stateClass = 'text-gray-400 dark:text-gray-500'
        if (item.state === 'correct') {
          stateClass = 'text-emerald-600 dark:text-emerald-400'
        } else if (item.state === 'wrong') {
          stateClass =
            'rounded-[2px] bg-red-200 text-red-600 underline decoration-red-500 decoration-2 dark:bg-red-900/70 dark:text-red-300'
        }
        const cursorClass = isCursor ? 'rounded-[2px] bg-indigo-100 dark:bg-indigo-900/80' : ''
        return (
          <span key={index} className={`${stateClass} ${cursorClass}`} data-state={item.state}>
            {item.char}
          </span>
        )
      })}
    </div>
  )

  const renderImportView = () => (
    <div className="flex w-full max-w-4xl flex-col gap-8 pb-10">
      <section className="my-card rounded-2xl bg-white p-6 shadow dark:bg-gray-800">
        <h2 className="mb-2 text-xl font-bold text-gray-800 dark:text-gray-100">导入段落</h2>
        <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
          粘贴一整段英文文本开始练习；换行与连续空白会合并为单个空格。空格、标点、大小写都参与逐字符判定，打错的字符立即标红但不阻塞输入。
        </p>
        <div className="mb-4 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
            日期
            <input
              type="date"
              value={draftDate}
              onChange={(e) => setDraftDate(e.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
            标题（可选）
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="例如：Morning reading"
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
            />
          </label>
        </div>
        <textarea
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          rows={6}
          placeholder="Paste an English paragraph here..."
          className="w-full rounded-lg border border-gray-300 p-3 font-mono text-base text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-400 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
        />
        {formError && <p className="mt-2 text-sm text-red-500">{formError}</p>}
        <div className="mt-4 flex justify-end">
          <button
            className="my-btn-primary h-11 px-6 text-base font-bold"
            type="button"
            onClick={handleImport}
            onMouseUp={(e) => e.currentTarget.blur()}
          >
            导入并开始练习
          </button>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-xl font-bold text-gray-800 dark:text-gray-100">已存段落（按日期）</h2>
        {savedParagraphs.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">暂无已保存段落。粘贴一段英文或导入当天阅读段落即可开始练习。</p>
        ) : (
          <div className="flex flex-col gap-3">
            {savedParagraphs.map((paragraph) => {
              const isUserParagraph = userParagraphs.some((item) => item.date === paragraph.date)
              return (
                <div key={paragraph.date} className="my-card flex items-center gap-4 rounded-xl bg-white p-4 shadow dark:bg-gray-800">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 text-base font-bold text-gray-800 dark:text-gray-100">{getParagraphHeading(paragraph)}</div>
                    <p className="line-clamp-2 text-sm text-gray-600 dark:text-gray-300">{paragraph.text}</p>
                  </div>
                  <button
                    className="my-btn-primary h-10 shrink-0 px-4 text-sm font-bold"
                    type="button"
                    onClick={() => startParagraph(paragraph)}
                    onMouseUp={(e) => e.currentTarget.blur()}
                  >
                    开始练习
                  </button>
                  {isUserParagraph && (
                    <button
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-300 text-gray-500 hover:bg-red-50 hover:text-red-500 dark:border-gray-600 dark:text-gray-300"
                      type="button"
                      title="删除已导入的段落"
                      aria-label={`删除 ${paragraph.date} 的段落`}
                      onClick={() => handleDelete(paragraph.date)}
                    >
                      <IconTrash />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )

  const renderPracticeView = (paragraph: ReadingParagraph) => (
    <div className="flex w-full max-w-4xl flex-col gap-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">{getParagraphHeading(paragraph)}</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">空格、标点、大小写都参与判定，打错标红但可以继续往后打。</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            className="my-btn-primary flex h-10 items-center gap-1.5 border-2 border-solid border-gray-300 bg-white px-4 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-600 dark:text-white dark:hover:bg-gray-700"
            type="button"
            onClick={restartParagraph}
            onMouseUp={(e) => e.currentTarget.blur()}
          >
            <IconRefresh />
            重打本段
          </button>
          <button
            className="my-btn-primary h-10 border-2 border-solid border-gray-300 bg-white px-4 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-600 dark:text-white dark:hover:bg-gray-700"
            type="button"
            onClick={backToImport}
          >
            换一段
          </button>
        </div>
      </div>

      <div className="my-card flex flex-wrap items-center justify-between gap-4 rounded-xl bg-white px-6 py-4 text-sm text-gray-600 dark:bg-gray-800 dark:text-gray-300">
        <span>
          用时 <strong className="text-gray-800 dark:text-gray-100">{formatDuration(elapsedMs)}</strong>
        </span>
        <span>
          进度{' '}
          <strong className="text-gray-800 dark:text-gray-100">
            {Math.min(input.length, targetText.length)} / {targetText.length}
          </strong>
        </span>
        <span>
          正确率 <strong className="text-gray-800 dark:text-gray-100">{stats.accuracy}%</strong>
        </span>
        <span>
          速度{' '}
          <strong className="text-gray-800 dark:text-gray-100">
            {stats.wpm} WPM · {stats.charsPerMinute} 字符/分钟
          </strong>
        </span>
      </div>

      <div className="my-card rounded-2xl bg-white px-8 py-10 shadow dark:bg-gray-800">
        {startedAt === null && !isFinished && <p className="mb-4 text-center text-sm text-gray-500 dark:text-gray-400">按任意键开始计时</p>}
        <div className="flex justify-center">{renderParagraph()}</div>
      </div>

      {isFinished && (
        <div className="my-card rounded-2xl bg-white p-8 shadow-lg dark:bg-gray-800">
          <h3 className="mb-6 text-center text-2xl font-bold text-gray-800 dark:text-gray-100">本段完成</h3>
          <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatBlock label="准确率" value={`${stats.accuracy}%`} hint={`${stats.correctChars} / ${stats.totalChars} 字符正确`} />
            <StatBlock label="速度" value={`${stats.wpm} WPM`} hint={`${stats.charsPerMinute} 字符/分钟`} />
            <StatBlock label="用时" value={formatDuration(elapsedMs)} hint="从第一次按键起算" />
            <StatBlock label="错误字符" value={`${stats.wrongChars}`} hint="空格/标点/大小写都计入" />
          </div>
          <p className="mb-6 text-center text-xs text-gray-500 dark:text-gray-400">
            口径：准确率 = 正确字符数 ÷ 总字符数；WPM = 正确字符数 ÷ {PARAGRAPH_WPM_CHARS_PER_WORD} ÷ 用时（分钟），即 5 个字符计为 1
            个词；字符/分钟 = 正确字符数 ÷ 用时（分钟）。
          </p>
          <div className="flex justify-center gap-4">
            <button
              className="my-btn-primary h-12 text-base font-bold"
              type="button"
              onClick={restartParagraph}
              onMouseUp={(e) => e.currentTarget.blur()}
            >
              一键重打
            </button>
            <button
              className="my-btn-primary h-12 border-2 border-solid border-gray-300 bg-white text-base text-gray-700 dark:border-gray-700 dark:bg-gray-600 dark:text-white dark:hover:bg-gray-700"
              type="button"
              onClick={backToImport}
            >
              换一段
            </button>
          </div>
        </div>
      )}
    </div>
  )

  return (
    <Layout>
      <header className="container z-20 mx-auto w-full px-10 py-6">
        <div className="flex w-full items-center justify-between">
          <NavLink
            to="/"
            className="flex items-center gap-2 text-2xl font-bold text-indigo-500 no-underline hover:no-underline lg:text-3xl"
          >
            <IconArrowLeft />
            <span>段落练习</span>
          </NavLink>
          <NavLink
            to="/gallery"
            className="my-btn-primary flex h-10 items-center px-4 text-sm text-gray-700 no-underline dark:text-gray-100"
          >
            词库页签
          </NavLink>
        </div>
      </header>
      <div className="container mx-auto flex flex-1 flex-col items-center overflow-y-auto px-10">
        {activeParagraph ? renderPracticeView(activeParagraph) : renderImportView()}
      </div>
    </Layout>
  )
}
