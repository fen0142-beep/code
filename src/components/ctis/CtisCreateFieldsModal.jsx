// CTIS 匯出 ①：故事 C「依模板建立報名欄位」。
// 列出「師父填」又還沒有同名報名欄位的模板欄（candidateColumnsForFields），讓師父勾選、可改欄位名稱；
// 本活動已有報名時，先提醒「已報名的 N 人這幾欄會是空的」。真正新增由上層呼叫 appendEventFields（只新增、不刪舊欄位）。
import { useMemo, useState } from 'react'
import { candidateColumnsForFields, fieldsFromTemplate } from '../../lib/ctis/ctisFieldsFromTemplate'

const TYPE_LABELS = { radio: '單選', date: '日期', time: '時間', boolean: '是／否', text: '文字' }

export default function CtisCreateFieldsModal({ columns, fields, registrationCount, onClose, onCreate }) {
  const candidates = useMemo(() => candidateColumnsForFields(columns, fields), [columns, fields])
  const proposed = useMemo(() => fieldsFromTemplate(candidates, fields), [candidates, fields])

  const [step, setStep] = useState(registrationCount > 0 ? 'notice' : 'pick')
  const [checked, setChecked] = useState(() => new Set())
  const [labels, setLabels] = useState(() => Object.fromEntries(proposed.map(f => [f.header, f.field_label])))
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  const toggle = header => setChecked(prev => {
    const next = new Set(prev)
    if (next.has(header)) next.delete(header)
    else next.add(header)
    return next
  })
  const allChecked = proposed.length > 0 && checked.size === proposed.length

  async function handleCreate() {
    const picked = proposed.filter(f => checked.has(f.header))
    if (picked.length === 0) { setError('請至少勾選一個欄位。'); return }
    const blank = picked.find(f => !String(labels[f.header] ?? '').trim())
    if (blank) { setError(`「${blank.header}」的欄位名稱不能空白。`); return }
    setError('')
    setCreating(true)
    const newFields = picked.map(f => ({ ...f, field_label: String(labels[f.header]).trim() }))
    const err = await onCreate(newFields)
    setCreating(false)
    if (err) setError(err)
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-xl flex flex-col max-h-[90vh]">
        <div className="px-5 pt-5 pb-3 border-b flex items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-gray-800">➕ 依模板建立報名欄位</h3>
          <button onClick={onClose} disabled={creating} className="text-gray-400 hover:text-gray-700 text-2xl leading-none">×</button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {step === 'notice' ? (
            <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-4 text-base text-amber-900 space-y-2">
              <p className="font-semibold">⚠️ 本活動已經有 {registrationCount} 人報名</p>
              <p>新增的報名欄位，只有之後報名（或修改報名）的人才會填到。<b>已報名的 {registrationCount} 人這幾欄會是空的</b>，匯出前需要在預覽時一格一格補上，或請他們修改報名。</p>
            </div>
          ) : (
            <>
              <p className="text-base text-gray-700">
                下面是「師父填」而且本活動還沒有對應報名欄位的模板欄。勾選要加進報名表的欄位，名稱可以修改。
                新增後會接在現有報名欄位的最後面，原本的欄位和已填的答案都不會動。
              </p>
              {proposed.length === 0 ? (
                <p className="text-base text-gray-500">目前沒有可以新增的欄位。</p>
              ) : (
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  <table className="min-w-full">
                    <thead className="bg-gray-50 text-gray-600 text-sm">
                      <tr>
                        <th className="px-3 py-2 text-left w-12">
                          <input
                            type="checkbox"
                            className="w-4 h-4 accent-blue-600"
                            checked={allChecked}
                            onChange={() => setChecked(allChecked ? new Set() : new Set(proposed.map(f => f.header)))}
                            title="全選"
                          />
                        </th>
                        <th className="px-3 py-2 text-left">模板欄名</th>
                        <th className="px-3 py-2 text-left">報名欄位名稱</th>
                        <th className="px-3 py-2 text-left">類型</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {proposed.map(f => (
                        <tr key={f.header} className={checked.has(f.header) ? 'bg-blue-50/40' : ''}>
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              className="w-4 h-4 accent-blue-600"
                              checked={checked.has(f.header)}
                              onChange={() => toggle(f.header)}
                            />
                          </td>
                          <td className="px-3 py-2 text-base text-gray-800">{f.header}</td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              className="border border-gray-300 rounded-lg px-2 py-1 text-base w-full"
                              value={labels[f.header] ?? ''}
                              onChange={e => setLabels(prev => ({ ...prev, [f.header]: e.target.value }))}
                            />
                          </td>
                          <td className="px-3 py-2 text-sm text-gray-600">
                            {TYPE_LABELS[f.field_type] || f.field_type}
                            {f.field_type === 'radio' && f.options.length > 0 && (
                              <span className="block text-xs text-gray-400">{f.options.join('／')}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
          {error && <p className="text-base text-red-600">{error}</p>}
        </div>

        <div className="px-5 py-4 border-t flex justify-end gap-2">
          <button
            onClick={onClose}
            disabled={creating}
            className="border border-gray-300 text-gray-700 hover:bg-gray-50 text-base px-5 py-2 rounded-lg transition-colors"
          >
            取消
          </button>
          {step === 'notice' ? (
            <button
              onClick={() => setStep('pick')}
              className="bg-blue-600 hover:bg-blue-700 text-white text-base font-semibold px-5 py-2 rounded-lg transition-colors"
            >
              我知道了，繼續
            </button>
          ) : (
            <button
              onClick={handleCreate}
              disabled={creating || checked.size === 0}
              className="bg-blue-600 hover:bg-blue-700 text-white text-base font-semibold px-5 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              {creating ? '新增中…' : `新增 ${checked.size} 個報名欄位`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
