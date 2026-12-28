import { computeParagraphStats, getParagraphChars, normalizeParagraphText } from '@/utils/paragraphTyping'
import { mergeReadingParagraphs, parseReadingParagraphs, removeReadingParagraph, upsertReadingParagraph } from '@/utils/readingParagraphs'
import { describe, expect, it } from 'vitest'

describe('paragraphTyping', () => {
  it('合并换行与连续空白并去掉首尾空白', () => {
    expect(normalizeParagraphText('  Hello,\n\n  world\t!  ')).toBe('Hello, world !')
  })

  it('标点、大小写错误逐字符标红，但不阻塞后面的字符继续判定', () => {
    const target = 'Hi, Cat!'
    const input = 'Hi. cat?'
    const chars = getParagraphChars(target, input)
    expect(chars.map((item) => item.state)).toEqual([
      'correct',
      'correct',
      'wrong', // ',' 打成 '.'
      'correct', // 空格正确
      'wrong', // 'C' 大小写错误
      'correct',
      'correct',
      'wrong', // '!' 打成 '?'
    ])
    expect(chars.every((item, index) => item.char === target[index])).toBe(true)
  })

  it('空格错误也算错，后面的字符仍继续往后判定', () => {
    const chars = getParagraphChars('a b', 'axb')
    expect(chars.map((item) => item.state)).toEqual(['correct', 'wrong', 'correct'])
  })

  it('尚未输入的位置保持 pending', () => {
    const chars = getParagraphChars('Hello', 'He')
    expect(chars.map((item) => item.state)).toEqual(['correct', 'correct', 'pending', 'pending', 'pending'])
  })

  it('打完后的准确率与速度口径：正确字符占比、5 字符 = 1 词的 WPM 与字符/分钟', () => {
    const stats = computeParagraphStats('Hi, Cat!', 'Hi. cat?', 3000)
    expect(stats.totalChars).toBe(8)
    expect(stats.inputChars).toBe(8)
    expect(stats.correctChars).toBe(5)
    expect(stats.wrongChars).toBe(3)
    expect(stats.accuracy).toBe(63)
    expect(stats.charsPerMinute).toBe(100)
    expect(stats.wpm).toBe(20)
  })

  it('尚未输入时统计为 0', () => {
    const stats = computeParagraphStats('Hello', '', 0)
    expect(stats.accuracy).toBe(0)
    expect(stats.wpm).toBe(0)
    expect(stats.charsPerMinute).toBe(0)
  })
})

describe('readingParagraphs', () => {
  it('解析按日期的段落数组，过滤无效条目', () => {
    const paragraphs = parseReadingParagraphs([
      { date: '2026-12-28', title: 'Morning', text: 'Hello world.', trans: ['你好世界。'] },
      { date: 'bad-date', text: 'ignored' },
      { date: '2026-12-27', text: '   ' },
      null,
    ])
    expect(paragraphs).toEqual([{ date: '2026-12-28', title: 'Morning', text: 'Hello world.', trans: ['你好世界。'] }])
  })

  it('同日期覆盖、按日期倒序，并支持删除', () => {
    const builtin = [{ date: '2026-12-27', text: 'Builtin.' }]
    const user = [{ date: '2026-12-28', text: 'Today.' }]
    const merged = mergeReadingParagraphs(builtin, user)
    expect(merged.map((item) => item.date)).toEqual(['2026-12-28', '2026-12-27'])

    const overridden = mergeReadingParagraphs(builtin, [{ date: '2026-12-27', title: 'New', text: 'User override.' }])
    expect(overridden).toEqual([{ date: '2026-12-27', title: 'New', text: 'User override.' }])

    const upserted = upsertReadingParagraph(user, { date: '2026-12-28', text: 'Updated.' })
    expect(upserted).toEqual([{ date: '2026-12-28', text: 'Updated.' }])

    expect(removeReadingParagraph(merged, '2026-12-28')).toEqual(builtin)
  })
})
