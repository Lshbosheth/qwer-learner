import type { Dictionary } from '@/typings'

export const PARAGRAPH_TAG = '段落'

export function isParagraphDictionary(dict: Pick<Dictionary, 'tags'> | { tags?: string[] }): boolean {
  return Array.isArray(dict.tags) && dict.tags.includes(PARAGRAPH_TAG)
}

export function getDictionaryUnit(dict: { tags?: string[]; languageCategory?: string }): string {
  if (isParagraphDictionary(dict)) return '段'
  return dict.languageCategory === 'sentence' ? '句' : '词'
}
