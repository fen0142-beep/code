// 報名題目的「條件顯示」，改寫成一句話：
// 這題要不要每個人都看到？〔每個人都看到／只有特定人才看到〕：當〔題目〕選〔選項〕時才出現
// 存進 field.show_if 的格式與改版前完全相同：沒有條件 → null；有條件 → { 題目代號: 值 }。
import { useState } from 'react'

const selectCls = 'border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-amber-400'

export default function FieldConditionEditor({ field, allFields, onChange }) {
  // 選了「只有特定人」但還沒選題目時，show_if 仍是 null，用這個暫存畫面狀態
  const [wantCondition, setWantCondition] = useState(false)

  const showIfKey = field.show_if ? Object.keys(field.show_if)[0] ?? '' : ''
  const showIfVal = field.show_if ? Object.values(field.show_if)[0] ?? '' : ''
  const parentField = allFields.find(f => f.field_key === showIfKey)
  const parentOptions = parentField?.options || []
  const conditional = !!field.show_if || wantCondition

  // 與改版前 FieldRow 的 updateShowIf 相同
  function updateShowIf(key, val) {
    if (!key) onChange({ ...field, show_if: null })
    else onChange({ ...field, show_if: { [key]: val } })
  }

  function setMode(mode) {
    if (mode === 'all') {
      setWantCondition(false)
      updateShowIf('', '')
    } else {
      setWantCondition(true)
    }
  }

  return (
    <div className="bg-purple-50/50 border border-purple-100 rounded-lg px-3 py-2.5 space-y-2">
      <div className="flex items-center gap-2 flex-wrap text-sm text-gray-700">
        <span>這個欄位要不要每個人都看到？</span>
        <select value={conditional ? 'some' : 'all'} onChange={e => setMode(e.target.value)} className={selectCls}>
          <option value="all">每個人都看到</option>
          <option value="some">只有特定人才看到</option>
        </select>
      </div>
      {conditional && (
        <div className="flex items-center gap-2 flex-wrap text-sm text-gray-700">
          <span>當</span>
          <select value={showIfKey} onChange={e => updateShowIf(e.target.value, '')} className={selectCls}>
            <option value="">請選欄位</option>
            {allFields.filter(f => f.field_label).map((f, i) => (
              <option key={f.field_key || i} value={f.field_key}>{f.field_label}</option>
            ))}
          </select>
          {showIfKey && (
            <>
              <span>選</span>
              {parentOptions.length > 0 ? (
                <select value={String(showIfVal)} onChange={e => updateShowIf(showIfKey, e.target.value)} className={selectCls}>
                  <option value="">請選擇</option>
                  {parentOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              ) : (
                <input
                  value={String(showIfVal)}
                  onChange={e => updateShowIf(showIfKey, e.target.value)}
                  className={`w-28 ${selectCls}`}
                  placeholder="輸入值"
                />
              )}
            </>
          )}
          <span>時才出現</span>
        </div>
      )}
    </div>
  )
}
