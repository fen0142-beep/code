// 職責：活動設定「推動看板」區塊：目標人數、義工配比、去年對照活動（皆選填）。
// 表單值存在 form（字串）；檢查與轉換在 src/lib/eventTargetFields.js，儲存在 EventDetailPage.handleSaveInfo。
import { useEffect, useMemo, useState } from 'react'
import SearchableSelect from './SearchableSelect'
import { getAllEvents } from '../lib/supabase'
import { isValidPositiveIntInput } from '../lib/eventTargetFields'

const rocDate = d => (d ? `${Number(d.slice(0, 4)) - 1911}/${d.slice(5, 7)}/${d.slice(8, 10)}` : '日期未定')

export default function EventTargetSetting({ form, setForm, eventId }) {
  const [events, setEvents] = useState([])

  useEffect(() => {
    let alive = true
    getAllEvents({ excludeCanary: true }).then(({ events: list }) => { if (alive) setEvents(list || []) })
    return () => { alive = false }
  }, [])

  // 一般活動（含已封存），排除自己與定期活動
  const options = useMemo(() => events
    .filter(e => !e.is_recurring && e.event_id !== eventId)
    .map(e => ({
      value: e.event_id,
      label: `${e.name}（${rocDate(e.date_start)}）`,
      sublabel: e.archived_at ? '已封存' : undefined,
    })), [events, eventId])

  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }))
  const targetBad = !isValidPositiveIntInput(form.target_count)
  const ratioBad = !isValidPositiveIntInput(form.volunteer_ratio)
  const input = bad => `w-24 border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 ${bad ? 'border-red-400 focus:ring-red-300' : 'border-gray-300 focus:ring-amber-400'}`

  return (
    <div className="sm:col-span-2 border border-blue-200 bg-blue-50 rounded-xl p-4 space-y-4">
      <p className="text-sm font-semibold text-blue-800">📈 推動看板設定（選填）</p>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">目標人數</label>
        <div className="flex items-center gap-2">
          <input type="text" inputMode="numeric" value={form.target_count ?? ''} onChange={set('target_count')}
            placeholder="例 120" className={input(targetBad)} />
          <span className="text-sm text-gray-600">人</span>
        </div>
        {targetBad && <p className="text-xs text-red-600 mt-1">請填正整數，或留空白</p>}
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">義工配比</label>
        <div className="flex items-center gap-2 text-sm text-gray-600 flex-wrap">
          <span>信眾</span>
          <input type="text" inputMode="numeric" value={form.volunteer_ratio ?? ''} onChange={set('volunteer_ratio')}
            placeholder="例 6" className={input(ratioBad)} />
          <span>人配 1 位義工</span>
        </div>
        {ratioBad && <p className="text-xs text-red-600 mt-1">請填正整數，或留空白</p>}
        <p className="text-xs text-gray-500 mt-1">需要活動有「身分別」欄位才會計算</p>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">去年對照活動</label>
        <SearchableSelect
          value={form.compare_event_id ?? ''}
          onChange={v => setForm(f => ({ ...f, compare_event_id: v || '' }))}
          options={options}
          placeholder="（不對照）"
          searchPlaceholder="搜尋活動名稱…"
          className="w-full sm:w-96"
        />
        <p className="text-xs text-gray-500 mt-1">推動看板會畫出去年同期的累計報名，方便比較</p>
      </div>
    </div>
  )
}
