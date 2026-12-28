import Tooltip from '@/components/Tooltip'
import type { WordPronunciationIconRef } from '@/components/WordPronunciationIcon'
import { WordPronunciationIcon } from '@/components/WordPronunciationIcon'
import useKeySounds from '@/hooks/useKeySounds'
import useWindowSize from '@/hooks/useWindowSize'
import { TypingContext, TypingStateActionType } from '@/pages/Typing/store'
import type { TypingStateAction } from '@/pages/Typing/store'
import { currentDictInfoAtom, pronunciationIsOpenAtom } from '@/store'
import { CTRL } from '@/utils'
import type { LetterMistakes } from '@/utils/db/record'
import { computeParagraphStats, getParagraphChars, normalizeParagraphText } from '@/utils/paragraphTyping'
import { useAtomValue } from 'jotai'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'

function calcFontSize(textLength: number, viewportWidth: number, viewportHeight: number): number {
  const maxWidth = Math.min(768, Math.max(320, viewportWidth - 96))
  const availableHeight = Math.max(180, viewportHeight - 230)
  for (let size = 26; size >= 14; size -= 1) {
    const charsPerLine = Math.max(1, Math.floor(maxWidth / (size * 0.6)))
    const lines = Math.max(1, Math.ceil(textLength / charsPerLine))
    if (lines * size * 1.65 <= availableHeight) return size
  }
  return 14
}

export default function ParagraphPanel() {
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  const { state, dispatch } = useContext(TypingContext)!
  const [playKeySound, playBeepSound, playHintSound] = useKeySounds()
  const currentDictInfo = useAtomValue(currentDictInfoAtom)
  const pronunciationIsOpen = useAtomValue(pronunciationIsOpenAtom)
  const wordPronunciationIconRef = useRef<WordPronunciationIconRef>(null)
  const { width: viewportWidth, height: viewportHeight } = useWindowSize()

  const currentWord = state.chapterData.words[state.chapterData.index]
  const targetText = useMemo(() => normalizeParagraphText(currentWord?.name ?? ''), [currentWord?.name])

  const [input, setInput] = useState('')
  const [hasStarted, setHasStarted] = useState(false)
  const accumulatedRef = useRef(0)
  const activeSinceRef = useRef<number | null>(null)
  const startedRef = useRef(false)
  const finishedRef = useRef(false)

  const chars = useMemo(() => getParagraphChars(targetText, input), [targetText, input])
  const isFinished = targetText.length > 0 && input.length >= targetText.length
  const fontSize = useMemo(
    () => calcFontSize(targetText.length, viewportWidth, viewportHeight),
    [targetText.length, viewportWidth, viewportHeight],
  )

  // 重置本段状态（切换章节、重新开始本章节时）
  useEffect(() => {
    setInput('')
    setHasStarted(false)
    accumulatedRef.current = 0
    activeSinceRef.current = null
    startedRef.current = false
    finishedRef.current = false
  }, [state.chapterData.userInputLogs, state.chapterData.index, targetText])

  // 记录练习用时：暂停时累计，继续时从当前时刻接着算
  useEffect(() => {
    if (!state.isTyping) {
      if (activeSinceRef.current !== null) {
        accumulatedRef.current += Date.now() - activeSinceRef.current
        activeSinceRef.current = null
      }
    } else if (startedRef.current && activeSinceRef.current === null) {
      activeSinceRef.current = Date.now()
    }
  }, [state.isTyping])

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
      if (!startedRef.current) {
        startedRef.current = true
        activeSinceRef.current = timestamp
        setHasStarted(true)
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
  }, [finishParagraph, input, isFinished, playBeepSound, playKeySound, state.isTyping, targetText])

  if (!currentWord) return null

  return (
    <div className="flex h-full w-full flex-col items-center justify-center overflow-hidden px-6">
      <div className="relative flex min-h-0 w-full max-w-4xl flex-1 flex-col items-center justify-center overflow-hidden">
        {pronunciationIsOpen && (
          <div className="absolute right-0 top-2 z-20 h-9 w-9">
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
              按任意键{hasStarted && !isFinished ? '继续' : '开始'}
            </p>
          </div>
        )}
        <div
          className="w-full select-none whitespace-pre-wrap break-words font-mono leading-relaxed text-gray-600 dark:text-gray-200"
          style={{ fontSize: `${fontSize}px` }}
        >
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
        {currentWord.trans?.length ? (
          <p className="mt-6 max-w-2xl text-center text-base leading-relaxed text-gray-500 dark:text-gray-400">
            {currentWord.trans.join('；')}
          </p>
        ) : null}
      </div>
    </div>
  )
}
