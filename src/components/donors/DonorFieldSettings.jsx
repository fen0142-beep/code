// 功德主「⚙️ 欄位設定」摺疊區：欄位增刪改排序、出單機預設列印份數、儲存
import { useState } from 'react'

export default function DonorFieldSettings({
  fieldDrafts,
  onLabelChange,
  onLabelBlur,
  onAdd,
  onRemove,
  onMove,
  onSave,
  saving,
  showTicketCopies = true,
  ticketCopies,
  onTicketCopiesChange,
  lockedKeys = [],
}) {
  const [open, setOpen] = useState(false)

  return (
    <div className="bg-white border border-gray-200 rounded-xl mb-5">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-5 py-3 text-left"
      >
        <p className="text-sm font-semibold text-gray-700">⚙️ 欄位設定</p>
        <span className="text-gray-400 text-sm">{open ? '收合 ▲' : '展開 ▼'}</span>
      </button>
      {open && (
        <div className="px-5 pb-5 border-t border-gray-100 pt-4">
          <div className="space-y-2">
            {fieldDrafts.map((d, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-xs text-gray-400 w-4 text-right">{i + 1}.</span>
                <input
                  value={d.field_label}
                  onChange={e => onLabelChange(i, e.target.value)}
                  onBlur={e => onLabelBlur(i, e.target.value)}
                  placeholder="顯示名稱（例：牌位）"
                  className="flex-1 border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
                />
                <input
                  value={d.field_key}
                  readOnly
                  className="w-40 border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-400 bg-gray-50"
                />
                <button
                  type="button"
                  onClick={() => onMove(i, -1)}
                  disabled={i === 0}
                  className="text-gray-400 hover:text-gray-700 disabled:opacity-30 px-1"
                  title="上移"
                >▲</button>
                <button
                  type="button"
                  onClick={() => onMove(i, 1)}
                  disabled={i === fieldDrafts.length - 1}
                  className="text-gray-400 hover:text-gray-700 disabled:opacity-30 px-1"
                  title="下移"
                >▼</button>
                {!lockedKeys.includes(d.field_key) && (
                  <button
                    type="button"
                    onClick={() => onRemove(i)}
                    className="text-red-400 hover:text-red-600 text-sm px-1"
                  >✕ 刪除</button>
                )}
              </div>
            ))}
          </div>
          {showTicketCopies && (
            <div className="flex items-center gap-2 mt-4 pt-4 border-t border-gray-100">
              <label className="text-sm text-gray-600">出單機預設列印份數</label>
              <input
                type="number"
                min={1}
                max={10}
                value={ticketCopies}
                onChange={e => onTicketCopiesChange(Math.min(10, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                className="w-20 border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
              />
            </div>
          )}
          <div className="flex items-center gap-3 mt-4">
            <button
              type="button"
              onClick={onAdd}
              className="text-sm text-purple-700 hover:text-purple-900 border border-dashed border-purple-300 hover:border-purple-500 px-3 py-1.5 rounded-lg"
            >＋ 新增欄位</button>
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className="ml-auto px-4 py-1.5 text-sm bg-purple-600 hover:bg-purple-700 text-white rounded-lg disabled:opacity-50"
            >
              {saving ? '儲存中…' : '💾 儲存欄位設定'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
