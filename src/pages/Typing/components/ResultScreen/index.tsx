import { TypingContext, TypingStateActionType } from '../../store'
import ShareButton from '../ShareButton'
import ConclusionBar from './ConclusionBar'
import RemarkRing from './RemarkRing'
import WordChip from './WordChip'
import Tooltip from '@/components/Tooltip'
import {
  currentChapterAtom,
  currentDictIdAtom,
  currentDictInfoAtom,
  isReviewModeAtom,
  randomConfigAtom,
  reviewModeInfoAtom,
  wordDictationConfigAtom,
} from '@/store'
import { getAIDailyDictionaries, getChapterLabel, isAIDailyDictionary } from '@/utils/aiDaily'
import { isParagraphDictionary } from '@/utils/paragraphDict'
import { PARAGRAPH_WPM_CHARS_PER_WORD, normalizeParagraphText } from '@/utils/paragraphTyping'
import { Transition } from '@headlessui/react'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import { useCallback, useContext, useEffect, useMemo } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'
import { useNavigate } from 'react-router-dom'
import IexportWords from '~icons/icon-park-outline/excel'
import IconX from '~icons/tabler/x'

const ResultScreen = () => {
  // eslint-disable-next-line  @typescript-eslint/no-non-null-assertion
  const { state, dispatch } = useContext(TypingContext)!

  const setWordDictationConfig = useSetAtom(wordDictationConfigAtom)
  const currentDictInfo = useAtomValue(currentDictInfoAtom)
  const setCurrentDictId = useSetAtom(currentDictIdAtom)
  const [currentChapter, setCurrentChapter] = useAtom(currentChapterAtom)
  const randomConfig = useAtomValue(randomConfigAtom)
  const navigate = useNavigate()

  const setReviewModeInfo = useSetAtom(reviewModeInfoAtom)
  const isReviewMode = useAtomValue(isReviewModeAtom)
  const isParagraphDict = isParagraphDictionary(currentDictInfo)

  useEffect(() => {
    // tick a zero timer to calc the stats
    dispatch({ type: TypingStateActionType.TICK_TIMER, addTime: 0 })
  }, [dispatch])

  const exportWords = useCallback(() => {
    const { words, userInputLogs } = state.chapterData
    const exportData = userInputLogs.map((log) => {
      const word = words[log.index]
      const wordName = word.name
      return {
        ...word,
        trans: word.trans.join(';'),
        correctCount: log.correctCount,
        wrongCount: log.wrongCount,
        wrongLetters: Object.entries(log.LetterMistakes)
          .map(([key, mistakes]) => `${wordName[Number(key)]}:${mistakes.length}`)
          .join(';'),
      }
    })

    import('xlsx')
      .then(({ utils, writeFileXLSX }) => {
        const ws = utils.json_to_sheet(exportData)
        const wb = utils.book_new()
        utils.book_append_sheet(wb, ws, 'Data')
        writeFileXLSX(wb, `${currentDictInfo.name}-${getChapterLabel(currentDictInfo, currentChapter)}.xlsx`)
      })
      .catch(() => {
        console.log('写入 xlsx 模块导入失败')
      })
  }, [currentChapter, currentDictInfo.name, state.chapterData])

  const wrongWords = useMemo(() => {
    return state.chapterData.userInputLogs
      .filter((log) => log.wrongCount > 0)
      .map((log) => state.chapterData.words[log.index])
      .filter((word) => word !== undefined)
  }, [state.chapterData.userInputLogs, state.chapterData.words])

  const dailyDictionaries = getAIDailyDictionaries()
  const isLastChapter = useMemo(() => currentChapter >= currentDictInfo.chapterCount - 1, [currentChapter, currentDictInfo])

  const correctRate = useMemo(() => {
    const chapterLength = state.chapterData.words.length
    const correctCount = chapterLength - wrongWords.length
    return Math.floor((correctCount / chapterLength) * 100)
  }, [state.chapterData.words.length, wrongWords.length])

  const mistakeLevel = useMemo(() => {
    if (correctRate >= 85) {
      return 0
    } else if (correctRate >= 70) {
      return 1
    } else {
      return 2
    }
  }, [correctRate])

  const timeString = useMemo(() => {
    const seconds = state.timerData.time
    const minutes = Math.floor(seconds / 60)
    const minuteString = minutes < 10 ? '0' + minutes : minutes + ''
    const restSeconds = seconds % 60
    const secondString = restSeconds < 10 ? '0' + restSeconds : restSeconds + ''
    return `${minuteString}:${secondString}`
  }, [state.timerData.time])

  const paragraphElapsedMs = state.paragraphResult?.elapsedMs ?? Math.max(state.timerData.time, 1) * 1000
  const paragraphCorrectChars = state.paragraphResult?.correctChars ?? state.chapterData.correctCount
  const paragraphWrongChars = state.paragraphResult?.wrongChars ?? state.chapterData.wrongCount
  const paragraphTotalChars =
    state.paragraphResult?.totalChars ??
    Math.max(
      state.chapterData.words.reduce((sum, word) => sum + normalizeParagraphText(word.name).length, 0),
      paragraphCorrectChars + paragraphWrongChars,
    )
  const paragraphAccuracy =
    paragraphTotalChars > 0 ? Math.round((paragraphCorrectChars / paragraphTotalChars) * 100) : state.timerData.accuracy
  const paragraphMinutes = Math.max(paragraphElapsedMs, 1) / 60000
  const paragraphWpm = Math.round(paragraphCorrectChars / PARAGRAPH_WPM_CHARS_PER_WORD / paragraphMinutes)
  const paragraphCharsPerMinute = Math.round(paragraphCorrectChars / paragraphMinutes)
  const paragraphTimeString = useMemo(() => {
    const seconds = Math.max(paragraphElapsedMs, 0) / 1000
    if (seconds < 60) return `${seconds.toFixed(1)}s`
    const minutes = Math.floor(seconds / 60)
    const restSeconds = Math.floor(seconds % 60)
    return `${minutes}:${restSeconds.toString().padStart(2, '0')}`
  }, [paragraphElapsedMs])
  const paragraphMistakeLevel = paragraphAccuracy >= 85 ? 0 : paragraphAccuracy >= 70 ? 1 : 2

  const repeatButtonHandler = useCallback(async () => {
    if (isReviewMode) {
      return
    }

    setWordDictationConfig((old) => {
      if (old.isOpen) {
        if (old.openBy === 'auto') {
          return { ...old, isOpen: false }
        }
      }
      return old
    })
    dispatch({ type: TypingStateActionType.REPEAT_CHAPTER, shouldShuffle: randomConfig.isOpen })
  }, [isReviewMode, setWordDictationConfig, dispatch, randomConfig.isOpen])

  const dictationButtonHandler = useCallback(async () => {
    if (isReviewMode || isParagraphDict) {
      return
    }

    setWordDictationConfig((old) => ({ ...old, isOpen: true, openBy: 'auto' }))
    dispatch({ type: TypingStateActionType.REPEAT_CHAPTER, shouldShuffle: randomConfig.isOpen })
  }, [isReviewMode, isParagraphDict, setWordDictationConfig, dispatch, randomConfig.isOpen])

  const nextButtonHandler = useCallback(() => {
    if (isReviewMode) {
      return
    }

    setWordDictationConfig((old) => {
      if (old.isOpen) {
        if (old.openBy === 'auto') {
          return { ...old, isOpen: false }
        }
      }
      return old
    })
    if (!isLastChapter) {
      if (isAIDailyDictionary(currentDictInfo)) {
        // 当月内跳到下一天；到月末则进入下一个月词库的第 1 天
        if (currentChapter < currentDictInfo.chapterCount - 1) {
          setCurrentChapter((old) => old + 1)
        } else {
          const idx = dailyDictionaries.findIndex((d) => d.id === currentDictInfo.id)
          const nextMonth = dailyDictionaries[idx + 1]
          if (!nextMonth) return
          setCurrentDictId(nextMonth.id)
          setCurrentChapter(0)
        }
      } else {
        setCurrentChapter((old) => old + 1)
      }
      dispatch({ type: TypingStateActionType.NEXT_CHAPTER })
    }
  }, [
    currentDictInfo,
    dailyDictionaries,
    dispatch,
    isLastChapter,
    isReviewMode,
    setCurrentChapter,
    setCurrentDictId,
    setWordDictationConfig,
  ])

  const exitButtonHandler = useCallback(() => {
    if (isReviewMode) {
      setCurrentChapter(0)
      setReviewModeInfo((old) => ({ ...old, isReviewMode: false }))
    } else {
      dispatch({ type: TypingStateActionType.REPEAT_CHAPTER, shouldShuffle: false })
    }
  }, [dispatch, isReviewMode, setCurrentChapter, setReviewModeInfo])

  const onNavigateToGallery = useCallback(() => {
    setCurrentChapter(0)
    setReviewModeInfo((old) => ({ ...old, isReviewMode: false }))
    navigate('/gallery')
  }, [navigate, setCurrentChapter, setReviewModeInfo])

  useHotkeys(
    'enter',
    () => {
      nextButtonHandler()
    },
    { preventDefault: true },
  )

  useHotkeys(
    'space',
    (e) => {
      // 火狐浏览器的阻止事件无效，会导致按空格键后 再次输入正确的第一个字母会报错
      e.stopPropagation()
      repeatButtonHandler()
    },
    { preventDefault: true },
  )

  useHotkeys(
    'shift+enter',
    () => {
      dictationButtonHandler()
    },
    { preventDefault: true },
  )

  return (
    <div className="fixed inset-0 z-30 overflow-y-auto">
      <div className="absolute inset-0 bg-gray-300 opacity-80 dark:bg-gray-600"></div>
      <Transition
        show={true}
        enter="ease-in duration-300"
        enterFrom="opacity-0"
        enterTo="opacity-100"
        leave="ease-out duration-100"
        leaveFrom="opacity-100"
        leaveTo="opacity-0"
      >
        <div className="flex h-screen items-center justify-center">
          <div className="my-card fixed flex w-[90vw] max-w-6xl flex-col overflow-hidden rounded-3xl bg-white pb-14 pl-10 pr-5 pt-10 shadow-lg dark:bg-gray-800 md:w-4/5 lg:w-3/5">
            <div className="text-center font-sans text-xl font-normal text-gray-900 dark:text-gray-400 md:text-2xl">
              {`${currentDictInfo.name} ${isReviewMode ? '错题复习' : getChapterLabel(currentDictInfo, currentChapter)}`}
            </div>
            <button className="absolute right-7 top-5" onClick={exitButtonHandler}>
              <IconX className="text-gray-400" />
            </button>
            <div className="mt-10 flex flex-row gap-2 overflow-hidden">
              <div className="flex flex-shrink-0 flex-grow-0 flex-col gap-3 px-4 sm:px-1 md:px-2 lg:px-4">
                {isParagraphDict ? (
                  <>
                    <RemarkRing remark={`${paragraphAccuracy}%`} caption="准确率" percentage={paragraphAccuracy} />
                    <RemarkRing remark={paragraphTimeString} caption="用时" />
                    <RemarkRing remark={paragraphWpm + ''} caption="WPM" />
                  </>
                ) : (
                  <>
                    <RemarkRing remark={`${state.timerData.accuracy}%`} caption="正确率" percentage={state.timerData.accuracy} />
                    <RemarkRing remark={timeString} caption="章节耗时" />
                    <RemarkRing remark={state.timerData.wpm + ''} caption="WPM" />
                  </>
                )}
              </div>
              <div className="z-10 ml-6 flex-1 overflow-visible rounded-xl bg-indigo-50 dark:bg-gray-700">
                {isParagraphDict ? (
                  <>
                    <div className="flex h-80 flex-col items-center justify-center gap-5 px-8">
                      <div className="grid w-full grid-cols-2 gap-4 text-center">
                        <div className="rounded-xl bg-white/60 px-3 py-4 dark:bg-gray-800/60">
                          <div className="text-xs text-gray-500 dark:text-gray-400">准确率</div>
                          <div className="mt-1 text-2xl font-bold text-gray-800 dark:text-gray-100">{paragraphAccuracy}%</div>
                          <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                            {paragraphCorrectChars} / {paragraphTotalChars} 字符正确
                          </div>
                        </div>
                        <div className="rounded-xl bg-white/60 px-3 py-4 dark:bg-gray-800/60">
                          <div className="text-xs text-gray-500 dark:text-gray-400">速度</div>
                          <div className="mt-1 text-2xl font-bold text-gray-800 dark:text-gray-100">{paragraphWpm} WPM</div>
                          <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">{paragraphCharsPerMinute} 字符/分钟</div>
                        </div>
                      </div>
                      <p className="text-center text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                        口径：准确率 = 正确字符数 ÷ 总字符数；WPM = 正确字符数 ÷ {PARAGRAPH_WPM_CHARS_PER_WORD} ÷ 用时（分钟），即 5
                        个字符计为 1 个词；字符/分钟 = 正确字符数 ÷ 用时（分钟）。
                      </p>
                    </div>
                    <div className="align-center flex w-full flex-row justify-start rounded-b-xl bg-indigo-200 px-4 dark:bg-indigo-400">
                      <div className="flex h-10 flex-row items-center text-sm font-medium text-gray-700">
                        <span>
                          {paragraphMistakeLevel === 0
                            ? `表现不错！${paragraphWrongChars > 0 ? `本段错了 ${paragraphWrongChars} 个字符` : '全对了！'}`
                            : paragraphMistakeLevel === 1
                            ? `有些小问题哦，本段错了 ${paragraphWrongChars} 个字符，下一段可以做得更好！`
                            : `错误太多（${paragraphWrongChars} 个字符），再来一次如何？`}
                        </span>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="customized-scrollbar z-20 ml-8 mr-1 flex h-80 flex-row flex-wrap content-start gap-4 overflow-y-auto overflow-x-hidden pr-7 pt-9">
                      {wrongWords.map((word, index) => (
                        <WordChip key={`${index}-${word.name}`} word={word} />
                      ))}
                    </div>
                    <div className="align-center flex w-full flex-row justify-start rounded-b-xl bg-indigo-200 px-4 dark:bg-indigo-400">
                      <ConclusionBar mistakeLevel={mistakeLevel} mistakeCount={wrongWords.length} />
                    </div>
                  </>
                )}
              </div>
              <div className="ml-2 flex flex-col items-center justify-end gap-3 text-xl">
                {!isReviewMode && !isParagraphDict && (
                  <>
                    <ShareButton />
                    <IexportWords fontSize={18} className="cursor-pointer text-gray-500" onClick={exportWords}></IexportWords>
                  </>
                )}
              </div>
            </div>
            <div className="mt-10 flex w-full justify-center gap-5 px-5 text-xl">
              {!isReviewMode && (
                <>
                  {!isParagraphDict && (
                    <Tooltip content="快捷键：shift + enter">
                      <button
                        className="my-btn-primary h-12 border-2 border-solid border-gray-300 bg-white text-base text-gray-700 dark:border-gray-700 dark:bg-gray-600 dark:text-white dark:hover:bg-gray-700"
                        type="button"
                        onClick={dictationButtonHandler}
                        title="默写本章节"
                      >
                        默写本章节
                      </button>
                    </Tooltip>
                  )}
                  <Tooltip content="快捷键：space">
                    <button
                      className="my-btn-primary h-12 border-2 border-solid border-gray-300 bg-white text-base text-gray-700 dark:border-gray-700 dark:bg-gray-600 dark:text-white dark:hover:bg-gray-700"
                      type="button"
                      onClick={repeatButtonHandler}
                      title={isParagraphDict ? '重打本段' : '重复本章节'}
                    >
                      {isParagraphDict ? '一键重打' : '重复本章节'}
                    </button>
                  </Tooltip>
                </>
              )}
              {!isLastChapter && !isReviewMode && (
                <Tooltip content="快捷键：enter">
                  <button
                    className={`{ isLastChapter ? 'cursor-not-allowed opacity-50' : ''} my-btn-primary h-12 text-base font-bold `}
                    type="button"
                    onClick={nextButtonHandler}
                    title={isParagraphDict ? '下一段' : '下一章节'}
                  >
                    {isParagraphDict ? '下一段' : '下一章节'}
                  </button>
                </Tooltip>
              )}

              {isReviewMode && (
                <button
                  className="my-btn-primary h-12 text-base font-bold"
                  type="button"
                  onClick={onNavigateToGallery}
                  title="练习其他章节"
                >
                  练习其他章节
                </button>
              )}
            </div>
          </div>
        </div>
      </Transition>
    </div>
  )
}

export default ResultScreen
