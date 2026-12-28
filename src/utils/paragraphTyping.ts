export type ParagraphCharState = 'pending' | 'correct' | 'wrong'

export type ParagraphChar = {
  char: string
  state: ParagraphCharState
}

export type ParagraphStats = {
  totalChars: number
  inputChars: number
  correctChars: number
  wrongChars: number
  /** 正确字符占已输入字符的百分比（整段打完时即正确字符 / 总字符） */
  accuracy: number
  /** 每分钟正确字符数 */
  charsPerMinute: number
  /** 每分钟单词数：正确字符数 ÷ 5 ÷ 用时（分钟），5 个字符计为 1 个词 */
  wpm: number
}

export const PARAGRAPH_WPM_CHARS_PER_WORD = 5

/**
 * 段落文本标准化：换行与连续空白合并为单个空格，并去掉首尾空白。
 * 之后逐字符判定时，空格、标点、大小写都参与比较。
 */
export function normalizeParagraphText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * 逐字符判定：已输入的字符线性对应目标位置，打错的字符停在原位显示为 wrong，
 * 但后续输入继续往后对应下一个目标字符（不要求回删改正）。
 */
export function getParagraphChars(target: string, input: string): ParagraphChar[] {
  const normalizedTarget = normalizeParagraphText(target)
  return normalizedTarget.split('').map((char, index) => {
    if (index >= input.length) {
      return { char, state: 'pending' }
    }
    return { char, state: input[index] === char ? 'correct' : 'wrong' }
  })
}

export function computeParagraphStats(target: string, input: string, elapsedMs: number): ParagraphStats {
  const totalChars = normalizeParagraphText(target).length
  const cappedInput = input.slice(0, totalChars)
  const chars = getParagraphChars(target, cappedInput)
  const correctChars = chars.filter((item) => item.state === 'correct').length
  const inputChars = cappedInput.length
  const wrongChars = inputChars - correctChars
  const accuracy = inputChars > 0 ? Math.round((correctChars / inputChars) * 100) : 0
  const minutes = Math.max(elapsedMs, 1) / 60000
  const charsPerMinute = Math.round(correctChars / minutes)
  const wpm = Math.round(correctChars / PARAGRAPH_WPM_CHARS_PER_WORD / minutes)

  return {
    totalChars,
    inputChars,
    correctChars,
    wrongChars,
    accuracy,
    charsPerMinute,
    wpm,
  }
}
