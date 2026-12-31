import { GalleryContext } from '.'
import type { GalleryTabId } from '@/utils/galleryTabs'
import { RadioGroup } from '@headlessui/react'
import { useCallback, useContext } from 'react'

export type LanguageTabOption = {
  id: GalleryTabId
  name: string
  flag?: string
  emoji?: string
}

export const options: LanguageTabOption[] = [
  { id: 'ai', name: 'AI', emoji: '🤖' },
  { id: 'sentence', name: '小娜英语课', emoji: '📖' },
  { id: 'xiaobing', name: '小冰英语课', emoji: '❄️' },
  { id: 'coding', name: 'Coding', emoji: '💻' },
]

export const visibleTabIds: GalleryTabId[] = options.map((option) => option.id)

export function LanguageTabSwitcher() {
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  const { state, setState } = useContext(GalleryContext)!

  const onChangeTab = useCallback(
    (tab: string) => {
      setState((draft) => {
        draft.currentLanguageTab = tab as GalleryTabId
      })
    },
    [setState],
  )

  return (
    <RadioGroup value={state.currentLanguageTab} onChange={onChangeTab}>
      <div className="flex items-center space-x-4">
        {options.map((option) => (
          <RadioGroup.Option key={option.id} value={option.id} className="cursor-pointer">
            {({ checked }) => (
              <div className={`flex items-center border-b-2 px-2 pb-1 ${checked ? 'border-indigo-500' : 'border-transparent'}`}>
                {option.emoji ? (
                  <span className="mr-1.5 text-2xl leading-none">{option.emoji}</span>
                ) : (
                  <img src={option.flag} className="mr-1.5 h-7 w-7" />
                )}
                <p className={`text-lg font-medium text-gray-700 dark:text-gray-200`}>{option.name}</p>
              </div>
            )}
          </RadioGroup.Option>
        ))}
      </div>
    </RadioGroup>
  )
}
