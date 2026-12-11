// 職責：活動「動態欄位」頁的「另存為範本」按鈕＋小視窗。
// 存的是目前畫面上的欄位（多場次活動一併存場次共用子欄位；有 CTIS 匯出設定的一併存欄位對應）；同名範本會先詢問是否覆蓋。
// 存好後呼叫 onSaved()，讓活動詳細頁重新讀範本清單，新的「📋 套用」按鈕馬上出現。
import { useState } from 'react'
import { getEventFields, saveEventFields, getEventSessionFields, getTemplates, createTemplate, updateTemplate, getCtisSettings } from '../lib/supabase'
import { toTemplateFields, toTemplateSessionFields, toTemplateCtisColumns, fieldsDiffer, findTemplateByName } from '../lib/templateFromEvent'

export default function SaveAsTemplateButton({ eventId, eventName, multiSession, fields, onSaved, setSaveMsg }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  async function handleOpen() {
    setError('')
    setDone('')
    setBusy(true)
    // 畫面上的欄位還沒按「儲存欄位」→ 先問要不要儲存
    const { fields: saved, error: getErr } = await getEventFields(eventId)
    if (!getErr && fieldsDiffer(fields, saved)) {
      if (window.confirm('報名欄位還沒儲存，要先儲存嗎？\n\n（按「取消」也可以繼續，範本會存目前畫面上的欄位）')) {
        const { success, error: saveErr } = await saveEventFields(eventId, fields)
        if (!success) {
          setBusy(false)
          setSaveMsg?.(`❌ 欄位儲存失敗：${saveErr}`)
          return
        }
        setSaveMsg?.('✅ 欄位已儲存')
        setTimeout(() => setSaveMsg?.(''), 3000)
      }
    }
    setBusy(false)
    setName(eventName || '')
    setOpen(true)
  }

  async function handleSave() {
    const trimmed = name.trim()
    if (!trimmed) { setError('請輸入範本名稱'); return }
    setBusy(true)
    setError('')

    const tmplFields = toTemplateFields(fields)
    let tmplSessionFields = []
    if (multiSession) {
      const { fields: sf, error: sfErr } = await getEventSessionFields(eventId)
      if (sfErr) { setBusy(false); setError(`讀取場次欄位失敗：${sfErr}`); return }
      tmplSessionFields = toTemplateSessionFields(sf)
    }

    // 本活動有 CTIS 匯出設定 → 一併存欄位對應（只存 columns）
    const { settings: ctisSettings, error: ctisErr } = await getCtisSettings(eventId)
    if (ctisErr) { setBusy(false); setError(ctisErr); return }
    const ctisColumns = toTemplateCtisColumns(ctisSettings)

    const { templates, error: listErr } = await getTemplates()
    if (listErr) { setBusy(false); setError(`讀取範本失敗：${listErr}`); return }
    const existing = findTemplateByName(templates, trimmed)

    let err = null
    if (existing) {
      if (!window.confirm(`已經有名為「${trimmed}」的範本，要覆蓋嗎？`)) { setBusy(false); return }
      const res = await updateTemplate(existing.template_id, { name: trimmed, fields: tmplFields, session_fields: tmplSessionFields, ctis_columns: ctisColumns })
      err = res.error
    } else {
      const res = await createTemplate(trimmed, tmplFields, tmplSessionFields, ctisColumns)
      err = res.error
    }
    setBusy(false)
    if (err) { setError(`存成範本失敗：${err}`); return }

    setDone(`已存成範本，之後在任何活動的報名欄位頁按「📋 套用${trimmed}」即可使用`)
    onSaved?.()
  }

  return (
    <>
      <button
        onClick={handleOpen}
        disabled={busy && !open}
        className="border border-dashed border-gray-300 text-gray-500 hover:bg-gray-50 text-sm px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
      >
        💾 另存為範本
      </button>

      {open && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => !busy && setOpen(false)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-5" onClick={e => e.stopPropagation()}>
            <p className="font-semibold text-gray-800 mb-1">另存為範本</p>
            <p className="text-xs text-gray-500 mb-3">
              會把目前畫面上的 {fields.length} 個欄位{multiSession ? '（含場次子欄位）' : ''}存成範本。
            </p>

            {done ? (
              <p className="text-sm text-green-700 bg-green-50 rounded-lg px-3 py-2">✅ {done}</p>
            ) : (
              <>
                <label className="block text-sm text-gray-600 mb-1">範本名稱</label>
                <input
                  autoFocus
                  value={name}
                  onChange={e => setName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !busy) handleSave() }}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
              </>
            )}

            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setOpen(false)}
                disabled={busy}
                className="text-sm px-4 py-2 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-50"
              >
                {done ? '關閉' : '取消'}
              </button>
              {!done && (
                <button
                  onClick={handleSave}
                  disabled={busy}
                  className="bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-50"
                >
                  {busy ? '儲存中…' : '存成範本'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
