import { getGalleryTabForDictionary } from '@/utils/galleryTabs'
import { describe, expect, it } from 'vitest'

describe('English course gallery tabs', () => {
  it('routes both Xiaobing dictionaries to their own tab', () => {
    expect(getGalleryTabForDictionary({ id: 'xiaobing-english', languageCategory: 'sentence' })).toBe('xiaobing')
    expect(getGalleryTabForDictionary({ id: 'xiaobing-english-sentences', languageCategory: 'sentence' })).toBe('xiaobing')
  })

  it('routes Coding dictionaries to the Coding tab', () => {
    expect(getGalleryTabForDictionary({ id: 'coding-agent-from-scratch', languageCategory: 'en' })).toBe('coding')
  })

  it('preserves Xiaona and AI tabs and other language categories', () => {
    expect(getGalleryTabForDictionary({ id: 'xiaona-english', languageCategory: 'sentence' })).toBe('sentence')
    expect(getGalleryTabForDictionary({ id: 'xiaona-english-sentences', languageCategory: 'sentence' })).toBe('sentence')
    expect(getGalleryTabForDictionary({ id: 'ai-daily-2026-10', languageCategory: 'ai' })).toBe('ai')
    expect(getGalleryTabForDictionary({ id: 'cet4', languageCategory: 'en' })).toBe('en')
  })
})
