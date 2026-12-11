// 功德主相關勾選框：依活動類型只顯示一個（精舍活動 → 此為精舍法會活動；外出活動 → 此活動含功德主通知）
// note：切換活動類型時自動取消另一個勾選的提醒文字（由 donorFlagClearedNote 產生）
export default function DonorFlagCheckboxes({ form, setForm, note }) {
  return (
    <div className="sm:col-span-2">
      {form.event_type === 'temple' ? (
        <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={!!form.is_dharma}
            onChange={e => setForm(f => ({ ...f, is_dharma: e.target.checked }))}
            className="w-4 h-4 accent-amber-600"
          />
          此為精舍法會活動（勾選後可設定法會報到時，出現功德主相關資訊）
        </label>
      ) : (
        <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={!!form.has_donor_notify}
            onChange={e => setForm(f => ({ ...f, has_donor_notify: e.target.checked }))}
            className="w-4 h-4 accent-purple-600"
          />
          此活動含功德主通知
          <span className="text-xs text-gray-500 ml-1">（回山等外出活動勾選，可在活動當天用 LINE 發送車次／合影波次／午齋桌次給功德主）</span>
        </label>
      )}
      {note && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 mt-1.5">⚠️ {note}</p>
      )}
    </div>
  )
}
