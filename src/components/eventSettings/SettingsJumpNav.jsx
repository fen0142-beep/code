// 活動設定的「快速跳到」：寬螢幕（≥1024px）在左側固定一欄；窄螢幕改成上方一排可橫向捲動的按鈕。
import { SECTION_TITLES } from '../../lib/eventSettings/sectionSummary'

const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨']

export default function SettingsJumpNav({ sections, dirty, onJump }) {
  const items = sections.map((key, i) => ({ key, label: `${CIRCLED[i] || i + 1} ${SECTION_TITLES[key]}`, dirty: !!dirty[key] }))
  return (
    <>
      {/* 窄螢幕：上方一排 */}
      <nav aria-label="快速跳到" className="lg:hidden -mx-1 mb-3 overflow-x-auto">
        <div className="flex gap-2 px-1 pb-1 w-max">
          {items.map(it => (
            <button key={it.key} type="button" onClick={() => onJump(it.key)}
              className="whitespace-nowrap text-sm border border-gray-300 bg-white text-gray-700 hover:border-blue-400 rounded-full px-3 py-1.5">
              {it.label}{it.dirty && <span className="text-amber-600 ml-1">●</span>}
            </button>
          ))}
        </div>
      </nav>
      {/* 寬螢幕：左側固定欄 */}
      <nav aria-label="快速跳到" className="hidden lg:block w-44 shrink-0 sticky top-24">
        <p className="text-xs text-gray-400 mb-2 px-2">快速跳到</p>
        <ul className="space-y-0.5">
          {items.map(it => (
            <li key={it.key}>
              <button type="button" onClick={() => onJump(it.key)}
                className="w-full text-left text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-700 rounded-lg px-2 py-1.5">
                {it.label}{it.dirty && <span className="text-amber-600 ml-1">●</span>}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}
