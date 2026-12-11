// 活動設定 ⑦ 福慧出坡：是否需要排坡、出坡／報到時間。
// （從 EventInfoTab.jsx 原樣搬出）
import { SectionForm } from './SettingsSection'

/** 福慧出坡勾選；勾了才出現出坡／報到時間 */
export function ChoreFields({ form, setForm }) {
  return (
    <>
      {/* 福慧出坡（排坡系統）— 勾選後此活動才會出現在排坡系統列表 */}
      <div className="sm:col-span-2">
        <label className="inline-flex items-start gap-2 text-sm text-gray-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={!!form.is_chore_event}
            onChange={e => setForm(f => ({ ...f, is_chore_event: e.target.checked }))}
            className="w-4 h-4 accent-lime-600 mt-0.5"
          />
          <span>
            福慧出坡（此活動需要排坡）
            <span className="block text-xs text-gray-500 mt-0.5">
              勾選後，此活動會出現在排坡系統列表，可匯入坡務表並依上山車輛自動排坡
            </span>
          </span>
        </label>
      </div>

      {/* 出坡時間／報到時間 — 匯入坡務表時自動帶入，保留可編輯以便手動微調 */}
      {form.is_chore_event && (
        <div className="sm:col-span-2 border border-lime-200 rounded-xl p-4 bg-lime-50 space-y-3">
          <p className="text-sm font-semibold text-lime-800">🕐 出坡時間／報到時間（匯入坡務表後自動帶入，可直接修改）</p>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">上午出坡時間</label>
              <input
                value={form.chore_am_work_time ?? ''}
                onChange={e => setForm(f => ({ ...f, chore_am_work_time: e.target.value }))}
                placeholder="例：08:45~11:30"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-lime-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">上午報到時間</label>
              <input
                value={form.chore_am_checkin_time ?? ''}
                onChange={e => setForm(f => ({ ...f, chore_am_checkin_time: e.target.value }))}
                placeholder="例：08:30"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-lime-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">下午出坡時間</label>
              <input
                value={form.chore_pm_work_time ?? ''}
                onChange={e => setForm(f => ({ ...f, chore_pm_work_time: e.target.value }))}
                placeholder="例：14:00~17:00"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-lime-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">下午報到時間</label>
              <input
                value={form.chore_pm_checkin_time ?? ''}
                onChange={e => setForm(f => ({ ...f, chore_pm_checkin_time: e.target.value }))}
                placeholder="例：13:50"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-lime-400"
              />
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/** ⑦ 福慧出坡區塊內容 */
export default function ChoreSection(props) {
  return <SectionForm><ChoreFields {...props} /></SectionForm>
}
