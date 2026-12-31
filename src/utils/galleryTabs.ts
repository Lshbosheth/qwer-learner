import type { Dictionary, LanguageCategoryType } from '@/typings'

export type GalleryTabId = LanguageCategoryType | 'xiaobing' | 'coding'

// Keep the dictionary's language category unchanged so typing and progress
// continue to work as before. Only the gallery navigation separates courses.
export function getGalleryTabForDictionary(dict: Pick<Dictionary, 'id' | 'languageCategory'>): GalleryTabId {
  if (dict.languageCategory === 'sentence' && (dict.id === 'xiaobing-english' || dict.id.startsWith('xiaobing-english-'))) {
    return 'xiaobing'
  }
  if (dict.id === 'coding-agent-from-scratch' || dict.id.startsWith('coding-')) {
    return 'coding'
  }
  return dict.languageCategory
}
