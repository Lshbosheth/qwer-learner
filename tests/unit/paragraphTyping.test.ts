import { getDictionaryUnit, isParagraphDictionary } from '@/utils/paragraphDict'
import { computeParagraphStats, getParagraphChars, normalizeParagraphText } from '@/utils/paragraphTyping'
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

describe('paragraphDict', () => {
  it('通过「段落」标签识别段落词库并给出量词', () => {
    expect(isParagraphDictionary({ tags: ['段落'] })).toBe(true)
    expect(isParagraphDictionary({ tags: ['单词'] })).toBe(false)
    expect(getDictionaryUnit({ tags: ['段落'], languageCategory: 'sentence' })).toBe('段')
    expect(getDictionaryUnit({ tags: ['句子'], languageCategory: 'sentence' })).toBe('句')
    expect(getDictionaryUnit({ tags: ['单词'], languageCategory: 'en' })).toBe('词')
  })
})
