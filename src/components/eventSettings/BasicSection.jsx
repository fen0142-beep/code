// 活動設定 ① 基本資料：活動名稱、開始／結束日期、地點、活動類型、狀態。
// （從 EventInfoTab.jsx 原樣搬出）
import { normalizeDonorFlags, donorFlagClearedNote } from '../../lib/donors/donorPageMode'
import { SectionForm } from './SettingsSection'

/** 名稱、日期、地點、活動類型、狀態（切換活動類型時會一併整理功德主勾選並提醒） */
export function BasicFields({ form, setForm, setDonorFlagNote }) {
  return (
    <>
      <div className="sm:col-span-2">
        <label className="block text-sm font-medium text-gray-600 mb-1">活動名稱 *</label>
        <input
          required
          value={form.name}
          onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-600 mb-1">開始日期</label>
        <input type="date" value={form.date_start}
          onChange={e => setForm(f => ({ ...f, date_start: e.target.value }))}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-600 mb-1">結束日期</label>
        <input type="date" value={form.date_end}
          onChange={e => setForm(f => ({ ...f, date_end: e.target.value }))}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-600 mb-1">地點</label>
        <input value={form.location}
          onChange={e => setForm(f => ({ ...f, location: e.target.value }))}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-600 mb-1">活動類型 *</label>
        <select value={form.event_type ?? 'mountain'}
          onChange={e => {
            const v = e.target.value
            setDonorFlagNote(donorFlagClearedNote(form, normalizeDonorFlags({ ...form, event_type: v })))
            setForm(f => normalizeDonorFlags({ ...f, event_type: v }))
          }}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          <option value="mountain">外出活動（看板顯示交通資訊）</option>
          <option value="temple">精舍活動（看板顯示午齋／停車）</option>
        </select>
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-600 mb-1">狀態</label>
        <select value={form.status}
          onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          <option value="draft">草稿</option>
          <option value="active">進行中</option>
          <option value="closed">已關閉</option>
        </select>
      </div>
    </>
  )
}


/** ① 基本資料區塊內容 */
export default function BasicSection(props) {
  return <SectionForm><BasicFields {...props} /></SectionForm>
}
