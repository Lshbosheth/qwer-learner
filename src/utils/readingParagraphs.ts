import dayjs from 'dayjs'

/**
 * 按日期存放的阅读段落。
 * 小娜发英语词句时带上的当天阅读段落，可直接追加到 public/reading_paragraphs.json
 * （字段：date / text 必填，title / trans 可选），练习页会按日期列出并可直接开始练习。
 */
export type ReadingParagraph = {
  /** YYYY-MM-DD */
  date: string
  title?: string
  text: string
  trans?: string[]
}

export const READING_PARAGRAPHS_URL = '/reading_paragraphs.json'
export const READING_PARAGRAPHS_STORAGE_KEY = 'qwer-learner:reading-paragraphs'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function todayDate(): string {
  return dayjs().format('YYYY-MM-DD')
}

export function isValidReadingParagraphDate(date: string): boolean {
  return DATE_PATTERN.test(date)
}

function normalizeNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

export function normalizeReadingParagraph(raw: unknown): ReadingParagraph | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const date = typeof record.date === 'string' ? record.date.trim() : ''
  const text = normalizeNonEmptyString(record.text)
  if (!isValidReadingParagraphDate(date) || !text) return null

  const title = normalizeNonEmptyString(record.title)
  const trans = Array.isArray(record.trans)
    ? record.trans.map((item) => normalizeNonEmptyString(item)).filter((item): item is string => item !== undefined)
    : undefined

  return {
    date,
    ...(title ? { title } : {}),
    text,
    ...(trans && trans.length > 0 ? { trans } : {}),
  }
}

export function parseReadingParagraphs(data: unknown): ReadingParagraph[] {
  if (!Array.isArray(data)) return []
  return data.map((item) => normalizeReadingParagraph(item)).filter((item): item is ReadingParagraph => item !== null)
}

export function sortReadingParagraphs(paragraphs: ReadingParagraph[]): ReadingParagraph[] {
  return [...paragraphs].sort((a, b) => b.date.localeCompare(a.date))
}

/** 同日期以用户导入的段落覆盖内置段落，合并后按日期倒序 */
export function mergeReadingParagraphs(builtin: ReadingParagraph[], user: ReadingParagraph[]): ReadingParagraph[] {
  const byDate = new Map<string, ReadingParagraph>()
  builtin.forEach((item) => byDate.set(item.date, item))
  user.forEach((item) => byDate.set(item.date, item))
  return sortReadingParagraphs(Array.from(byDate.values()))
}

export function upsertReadingParagraph(paragraphs: ReadingParagraph[], paragraph: ReadingParagraph): ReadingParagraph[] {
  return sortReadingParagraphs([...paragraphs.filter((item) => item.date !== paragraph.date), paragraph])
}

export function removeReadingParagraph(paragraphs: ReadingParagraph[], date: string): ReadingParagraph[] {
  return paragraphs.filter((item) => item.date !== date)
}

export function loadUserReadingParagraphs(): ReadingParagraph[] {
  if (typeof window === 'undefined' || !window.localStorage) return []
  try {
    const raw = window.localStorage.getItem(READING_PARAGRAPHS_STORAGE_KEY)
    if (!raw) return []
    return parseReadingParagraphs(JSON.parse(raw))
  } catch (error) {
    console.warn('读取本地阅读段落失败', error)
    return []
  }
}

export function saveUserReadingParagraphs(paragraphs: ReadingParagraph[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(READING_PARAGRAPHS_STORAGE_KEY, JSON.stringify(paragraphs))
  } catch (error) {
    // 本地存储不可用（隐私模式/配额已满）时不影响本次练习
    console.warn('保存本地阅读段落失败', error)
  }
}

export async function fetchBuiltinReadingParagraphs(): Promise<ReadingParagraph[]> {
  const URL_PREFIX: string = typeof REACT_APP_DEPLOY_ENV !== 'undefined' && REACT_APP_DEPLOY_ENV === 'pages' ? '/qwer-learner' : ''
  const response = await fetch(URL_PREFIX + READING_PARAGRAPHS_URL)
  if (!response.ok) return []
  const data: unknown = await response.json()
  return parseReadingParagraphs(data)
}
