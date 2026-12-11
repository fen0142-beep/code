// 活動設定 ③ 交通與住宿：多日交通（含分時段）、對外公開排車、住宿安排、對外公開寮號、學員配合事項範本。
// （從 EventInfoTab.jsx 原樣搬出）
import { slotsForDirection } from '../../lib/carSlotHelpers'
import { SectionForm } from './SettingsSection'

const UP_SLOT_CHOICES = ['上午', '中午', '下午']
const DOWN_SLOT_CHOICES = ['上午', '中午', '下午', '晚上']

function SlotOptionsCheckboxes({ label, direction, form, setForm }) {
  const field = direction === 'up' ? 'up_slot_options' : 'down_slot_options'
  const choices = direction === 'up' ? UP_SLOT_CHOICES : DOWN_SLOT_CHOICES
  const checked = slotsForDirection(direction, form)
  function toggle(slot) {
    const next = checked.includes(slot) ? checked.filter(s => s !== slot) : [...checked, slot]
    setForm(f => ({ ...f, [field]: choices.filter(s => next.includes(s)) }))
  }
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <span className="text-sm text-gray-600 w-16 shrink-0">{label}</span>
      {choices.map(slot => (
        <label key={slot} className="inline-flex items-center gap-1 text-sm text-gray-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={checked.includes(slot)}
            onChange={() => toggle(slot)}
            className="w-4 h-4 accent-teal-600"
          />
          {slot}
        </label>
      ))}
    </div>
  )
}

/** 多日交通安排（只在起訖日不同時顯示）＋分時段 */
export function MultiDayTransport({ form, setForm }) {
  return (
    <>
      {/* 多日交通安排 — 只在活動起訖日不同時顯示 */}
      {form.date_start && form.date_end && form.date_start !== form.date_end && (
        <div className="sm:col-span-2">
          <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={!!form.multi_day_transport}
              onChange={e => setForm(f => ({ ...f, multi_day_transport: e.target.checked }))}
              className="w-4 h-4 accent-teal-600"
            />
            多日交通安排
            <span className="text-xs text-gray-500 ml-1">（開啟後報名表單會要求填參加日期與是否掛單，排車頁可依日期分別安排）</span>
          </label>
          {form.multi_day_transport && (
            <>
              <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none mt-2 ml-6">
                <input
                  type="checkbox"
                  checked={!!form.multi_slot_transport}
                  onChange={e => setForm(f => ({ ...f, multi_slot_transport: e.target.checked }))}
                  className="w-4 h-4 accent-teal-600"
                />
                分時段（同一天可能有不同出發/回程時段，例如上午/中午梯次）
              </label>
              {form.multi_slot_transport && (
                <div className="ml-6 mt-2 space-y-2 border border-teal-200 rounded-lg p-3 bg-teal-50">
                  <SlotOptionsCheckboxes label="去程時段" direction="up" form={form} setForm={setForm} />
                  <SlotOptionsCheckboxes label="回程時段" direction="down" form={form} setForm={setForm} />
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}

/** 對外公開排車、需要住宿安排、對外公開寮號、學員配合事項範本 */
export function TransportOptions({ form, setForm }) {
  return (
    <>
      {/* 對外公開排車資訊 — 任何活動皆可開（回山活動最常用，但精舍也可能臨時用） */}
      <div className="sm:col-span-2">
        <label className="inline-flex items-start gap-2 text-sm text-gray-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={!!form.show_transport_to_public}
            onChange={e => setForm(f => ({ ...f, show_transport_to_public: e.target.checked }))}
            className="w-4 h-4 accent-blue-600 mt-0.5"
          />
          <span>
            對外公開排車資訊（勾選後，學員在前台刷卡可看到自己的車次）
            <span className="block text-xs text-gray-500 mt-0.5">
              排車作業中請保持關閉；確認排車定案後再開啟
            </span>
          </span>
        </label>
      </div>

      {/* 此活動需要住宿安排 — 控制後台「報名名單」／「編輯報名內容」要不要出現寮號欄位，
          跟下面「對外公開寮號資訊」（控制學員/領隊端可見度）是兩個獨立開關 */}
      <div className="sm:col-span-2">
        <label className="inline-flex items-start gap-2 text-sm text-gray-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={!!form.has_dormitory}
            onChange={e => setForm(f => ({ ...f, has_dormitory: e.target.checked }))}
            className="w-4 h-4 accent-blue-600 mt-0.5"
          />
          <span>
            此活動需要住宿安排（勾選後，後台「報名名單」與「編輯報名內容」才會出現寮號欄位）
            <span className="block text-xs text-gray-500 mt-0.5">
              只影響後台看不看得到寮號欄位，跟下面「對外公開寮號資訊」（學員/領隊端）是分開的
            </span>
          </span>
        </label>
      </div>

      {/* 對外公開寮號資訊 — 回山法會安單掛單才有的資料，獨立於排車開關 */}
      <div className="sm:col-span-2">
        <label className="inline-flex items-start gap-2 text-sm text-gray-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={!!form.show_dormitory_to_public}
            onChange={e => setForm(f => ({ ...f, show_dormitory_to_public: e.target.checked }))}
            className="w-4 h-4 accent-blue-600 mt-0.5"
          />
          <span>
            對外公開寮號資訊（勾選後，領隊報到頁與學員前台可看到寮號）
            <span className="block text-xs text-gray-500 mt-0.5">
              安單資料匯入未定案前請保持關閉
            </span>
          </span>
        </label>
      </div>

      {/* 學員配合事項預設範本 — 排車完成後「發送乘車通知」預帶入每台車的文字，個別車可再覆寫 */}
      <div className="sm:col-span-2">
        <label className="block text-sm font-medium text-gray-600 mb-1">學員配合事項（預設範本）</label>
        <textarea
          value={form.default_notice_text ?? ''}
          onChange={e => setForm(f => ({ ...f, default_notice_text: e.target.value }))}
          rows={6}
          placeholder="發送乘車通知時，預設帶入每台車的配合事項全文（例如集合時間、地點、注意事項），個別車次可在發送前另外修改"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
      </div>
    </>
  )
}


/** ③ 交通與住宿區塊內容 */
export default function TransportSection({ form, setForm }) {
  return (
    <SectionForm>
      <MultiDayTransport form={form} setForm={setForm} />
      <TransportOptions form={form} setForm={setForm} />
    </SectionForm>
  )
}
