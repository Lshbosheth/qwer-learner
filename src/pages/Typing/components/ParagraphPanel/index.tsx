import Tooltip from '@/components/Tooltip'
import type { WordPronunciationIconRef } from '@/components/WordPronunciationIcon'
import { WordPronunciationIcon } from '@/components/WordPronunciationIcon'
import useKeySounds from '@/hooks/useKeySounds'
import { TypingContext, TypingStateActionType } from '@/pages/Typing/store'
import type { TypingStateAction } from '@/pages/Typing/store'
import { currentDictInfoAtom, pronunciationIsOpenAtom } from '@/store'
import { CTRL } from '@/utils'
import type { LetterMistakes } from '@/utils/db/record'
import { PARAGRAPH_WPM_CHARS_PER_WORD, computeParagraphStats, getParagraphChars, normalizeParagraphText } from '@/utils/paragraphTyping'
import { useAtomValue } from 'jotai'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'

function formatDuration(ms: number): string {
  const seconds = Math.max(ms, 0) / 1000
  if (seconds < 60) {
    return `${seconds.toFixed(1)} 秒`
  }
  const minutes = Math.floor(seconds / 60)
  const restSeconds = seconds - minutes * 60
  return `${minutes} 分 ${restSeconds.toFixed(1)} 秒`
}

export default function ParagraphPanel() {
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  const { state, dispatch } = useContext(TypingContext)!
  const [playKeySound, playBeepSound, playHintSound] = useKeySounds()
  const currentDictInfo = useAtomValue(currentDictInfoAtom)
  const pronunciationIsOpen = useAtomValue(pronunciationIsOpenAtom)
  const wordPronunciationIconRef = useRef<WordPronunciationIconRef>(null)

  const currentWord = state.chapterData.words[state.chapterData.index]
  const targetText = useMemo(() => normalizeParagraphText(currentWord?.name ?? ''), [currentWord?.name])

  const [input, setInput] = useState('')
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [elapsedMs, setElapsedMs] = useState(0)
  const accumulatedRef = useRef(0)
  const activeSinceRef = useRef<number | null>(null)
  const finishedRef = useRef(false)

  const chars = useMemo(() => getParagraphChars(targetText, input), [targetText, input])
  const isFinished = targetText.length > 0 && input.length >= targetText.length
  const liveStats = useMemo(() => computeParagraphStats(targetText, input, elapsedMs), [targetText, input, elapsedMs])

  // 重置本段状态（切换章节、重新开始本章节时）
  useEffect(() => {
    setInput('')
    setStartedAt(null)
    setElapsedMs(0)
    accumulatedRef.current = 0
    activeSinceRef.current = null
    finishedRef.current = false
  }, [state.chapterData.userInputLogs, state.chapterData.index, targetText])

  // 开始本段时自动朗读整段；朗读开关与快捷键 Ctrl + J 复用现有发音配置
  const autoPlayKeyRef = useRef<unknown>(null)
  useEffect(() => {
    if (state.isTyping && input.length === 0 && targetText) {
      // 同一个章节会话只自动朗读一次，避免 React StrictMode 重复触发
      if (autoPlayKeyRef.current === state.chapterData.userInputLogs) return
      autoPlayKeyRef.current = state.chapterData.userInputLogs
      wordPronunciationIconRef.current?.play?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.isTyping, input.length, targetText, state.chapterData.userInputLogs])

  useHotkeys(
    'ctrl+j',
    () => {
      if (state.isTyping) {
        wordPronunciationIconRef.current?.play?.()
      }
    },
    [state.isTyping],
    { enableOnFormTags: true, preventDefault: true },
  )

  // 计时：第一次按键开始，暂停时冻结，继续时累加
  useEffect(() => {
    if (startedAt === null || !state.isTyping || isFinished) return
    activeSinceRef.current = Date.now()
    setElapsedMs(accumulatedRef.current)
    const intervalId = window.setInterval(() => {
      if (activeSinceRef.current !== null) {
        setElapsedMs(accumulatedRef.current + Date.now() - activeSinceRef.current)
      }
    }, 100)
    return () => {
      clearInterval(intervalId)
      if (activeSinceRef.current !== null) {
        accumulatedRef.current += Date.now() - activeSinceRef.current
        activeSinceRef.current = null
        setElapsedMs(accumulatedRef.current)
      }
    }
  }, [startedAt, state.isTyping, isFinished])

  const finishParagraph = useCallback(
    (finalInput: string, timestamp: number) => {
      if (finishedRef.current) return
      finishedRef.current = true
      const finalElapsedMs = Math.max(
        accumulatedRef.current + (activeSinceRef.current !== null ? timestamp - activeSinceRef.current : 0),
        1,
      )
      const stats = computeParagraphStats(targetText, finalInput, finalElapsedMs)
      const letterMistake: LetterMistakes = {}
      for (let index = 0; index < targetText.length; index += 1) {
        if (finalInput[index] !== targetText[index]) {
          letterMistake[index] = [finalInput[index]]
        }
      }
      const payload: Extract<TypingStateAction, { type: TypingStateActionType.REPORT_PARAGRAPH_RESULT }>['payload'] = {
        correctCount: stats.correctChars,
        wrongCount: stats.wrongChars,
        totalChars: stats.totalChars,
        elapsedMs: finalElapsedMs,
        letterMistake,
      }
      dispatch({ type: TypingStateActionType.REPORT_PARAGRAPH_RESULT, payload })
      dispatch({ type: TypingStateActionType.FINISH_CHAPTER })
      playHintSound()
    },
    [dispatch, playHintSound, targetText],
  )

  useEffect(() => {
    if (!state.isTyping || !targetText || isFinished) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return

      if (e.key === 'Backspace') {
        e.preventDefault()
        if (input.length > 0) {
          setInput(input.slice(0, -1))
        }
        return
      }

      if (e.key.length !== 1) return
      e.preventDefault()
      if (input.length >= targetText.length) return

      const timestamp = Date.now()
      if (startedAt === null) {
        setStartedAt(timestamp)
        activeSinceRef.current = timestamp
      }

      const nextInput = input + e.key
      const expectedChar = targetText[input.length]
      if (e.key === expectedChar) {
        playKeySound()
      } else {
        playBeepSound()
      }

      if (nextInput.length >= targetText.length) {
        setInput(nextInput)
        finishParagraph(nextInput, timestamp)
      } else {
        setInput(nextInput)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [finishParagraph, input, isFinished, playBeepSound, playKeySound, startedAt, state.isTyping, targetText])

  if (!currentWord) return null

  const progress = targetText.length > 0 ? Math.min(input.length, targetText.length) : 0
  const progressPercent = targetText.length > 0 ? Math.round((progress / targetText.length) * 100) : 0

  return (
    <div className="container flex h-full w-full flex-col items-center justify-center">
      <div className="my-card mb-5 flex w-full max-w-4xl flex-wrap items-center justify-between gap-4 rounded-xl bg-white px-6 py-3 text-sm text-gray-600 dark:bg-gray-800 dark:text-gray-300">
        <span>
          用时 <strong className="text-gray-800 dark:text-gray-100">{formatDuration(elapsedMs)}</strong>
        </span>
        <span>
          进度{' '}
          <strong className="text-gray-800 dark:text-gray-100">
            {progress} / {targetText.length}
          </strong>
        </span>
        <span>
          正确率 <strong className="text-gray-800 dark:text-gray-100">{liveStats.accuracy}%</strong>
        </span>
        <span>
          速度{' '}
          <strong className="text-gray-800 dark:text-gray-100">
            {liveStats.wpm} WPM · {liveStats.charsPerMinute} 字符/分钟
          </strong>
        </span>
      </div>

      <div className="relative flex w-full max-w-4xl flex-1 items-center justify-center overflow-y-auto px-4">
        {pronunciationIsOpen && (
          <div className="absolute right-2 top-2 z-20 h-9 w-9">
            <Tooltip content={`快捷键${CTRL} + J`}>
              <WordPronunciationIcon
                word={currentWord}
                lang={currentDictInfo.language}
                ref={wordPronunciationIconRef}
                className="h-full w-full"
              />
            </Tooltip>
          </div>
        )}
        {!state.isTyping && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl backdrop-blur-sm">
            <p className="select-none text-center text-xl text-gray-600 dark:text-gray-50">
              按任意键{startedAt !== null && !isFinished ? '继续' : '开始'}
            </p>
          </div>
        )}
        <div className="max-w-4xl select-none whitespace-pre-wrap break-words py-4 font-mono text-[26px] leading-relaxed tracking-wide">
          {chars.map((item, index) => {
            const isCursor = !isFinished && index === input.length
            let stateClass = 'text-gray-400 dark:text-gray-500'
            if (item.state === 'correct') {
              stateClass = 'text-green-600 dark:text-green-400'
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
      </div>

      <div className="w-full max-w-4xl px-4 pb-4">
        <div className="mb-5 h-2 w-full overflow-hidden rounded-xl bg-indigo-100 dark:bg-indigo-200">
          <div
            className="h-full rounded-xl bg-indigo-400 transition-all duration-200 dark:bg-indigo-500"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-center text-sm text-gray-600 dark:text-gray-400">
          <span>{currentWord.trans?.length ? currentWord.trans.join('；') : ''}</span>
          <span className="text-xs">
            空格、标点、大小写都参与判定；错字标红但可继续往后打。WPM = 正确字符数 ÷ {PARAGRAPH_WPM_CHARS_PER_WORD} ÷ 用时（分钟），5
            个字符计为 1 个词。
          </span>
        </div>
      </div>
    </div>
  )
}
