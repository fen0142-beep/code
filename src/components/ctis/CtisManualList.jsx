// CTIS 匯出 ③：「需手動報名」清單——親友、沒有 CTIS 學編的 A 開頭學員。
// 列出姓名、電話、代報者、原因；「複製清單」（純文字，一人一行）；每一列可「填入 CTIS 學編」：
// - 親友：先查學編是否已存在 → 確認視窗 → assignCtisIdToGuest（報名維持親友身分，只記學編）
// - A 開頭學員：setStudentCtisId
// 完成後呼叫 onDone() 重新讀取預覽，這個人就會移到可匯出的表格。格式整理與檢查一律用 src/lib/ctis/ctisPreview.js。
import { useState } from 'react'
import { getStudentBrief, assignCtisIdToGuest, setStudentCtisId } from '../../lib/supabase'
import {
  toHalfWidth, normalizeCtisIdInput, namesDiffer, manualReason, hostLabel, manualListText, guestCtisIdConflict,
} from '../../lib/ctis/ctisPreview'

const SAME_PERSON_BLOCK = '這個人在本活動已經有自己的報名，同一人一場只能報一次。'

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  }
}

/** 親友填學編的確認視窗：新學員／已存在的學員（姓名不同用紅字） */
function ConfirmGuestModal({ state, busy, error, onCancel, onConfirm }) {
  const { row, ctisId, existing } = state
  const differ = existing && namesDiffer(existing.name, row.name)
  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => !busy && onCancel()}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-5 space-y-3" onClick={e => e.stopPropagation()}>
        {existing ? (
          <>
            <p className="text-lg font-bold text-gray-800">這個學編已經有學員了</p>
            <p className="text-lg text-gray-800">
              這個學編是：<b className={differ ? 'text-red-600' : ''}>{existing.name || '（沒有姓名）'}</b>（學員管理裡的姓名），是同一個人嗎？
            </p>
            <p className="text-base text-gray-600">這筆報名的姓名：<b>{row.name}</b>　學編：<span className="font-mono">{ctisId}</span></p>
            {differ && <p className="text-base text-red-600 font-medium">⚠️ 兩邊的姓名不一樣，請再確認是不是同一個人。</p>}
            <p className="text-sm text-gray-500">按「確定」只會在這筆報名記下學編，不會新增或修改學員資料。</p>
          </>
        ) : (
          <>
            <p className="text-lg font-bold text-gray-800">將新增學員</p>
            <p className="text-lg text-gray-800">姓名：<b>{row.name}</b>　／　學編：<b className="font-mono">{ctisId}</b></p>
            <p className="text-sm text-gray-500">會在學員管理新增這位學員（學員編號＝CTIS 學編）；這一場的報名仍維持親友身分。</p>
          </>
        )}
        {error && <p className="text-base text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button disabled={busy} onClick={onCancel}
            className="border border-gray-300 text-gray-600 hover:bg-gray-50 text-base px-4 py-2 rounded-lg disabled:opacity-50">取消</button>
          <button disabled={busy} onClick={onConfirm}
            className="bg-amber-600 hover:bg-amber-700 text-white text-base font-semibold px-5 py-2 rounded-lg disabled:opacity-50">
            {busy ? '處理中…' : '確定'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function CtisManualList({ rows, registrations, onDone }) {
  const [openId, setOpenId] = useState(null)
  const [input, setInput] = useState('')
  const [inputErr, setInputErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmState, setConfirmState] = useState(null) // { row, ctisId, existing }
  const [confirmErr, setConfirmErr] = useState('')
  const [msg, setMsg] = useState('')

  if (!rows || rows.length === 0) return null

  function openInput(row) {
    setOpenId(row.regId)
    setInput('')
    setInputErr('')
    setMsg('')
  }

  async function handleCopy() {
    const ok = await copyText(manualListText(rows, registrations))
    setMsg(ok ? `✅ 已複製 ${rows.length} 人的清單，可以直接貼上。` : '複製失敗，請改用滑鼠選取清單後複製。')
  }

  async function finish(text) {
    setOpenId(null)
    setConfirmState(null)
    setMsg(text)
    await onDone?.()
  }

  async function handleSubmit(row) {
    const { value, error } = normalizeCtisIdInput(input)
    if (error) { setInputErr(error); return }
    setInputErr('')
    setBusy(true)
    if (!row.isGuest) {
      const res = await setStudentCtisId(row.registration.student_id, value)
      setBusy(false)
      if (!res.success) { setInputErr(res.error); return }
      await finish(`✅ 已記下 ${row.name} 的 CTIS 學編 ${value}，已移到可匯出的表格。`)
      return
    }
    if (guestCtisIdConflict(value, registrations, row.regId)) { setBusy(false); setInputErr(SAME_PERSON_BLOCK); return }
    const { student, error: findErr } = await getStudentBrief(value)
    setBusy(false)
    if (findErr) { setInputErr(findErr); return }
    setConfirmErr('')
    setConfirmState({ row, ctisId: value, existing: student })
  }

  async function handleConfirm() {
    const { row, ctisId } = confirmState
    setBusy(true)
    setConfirmErr('')
    const res = await assignCtisIdToGuest(row.regId, {
      ctisId, name: row.name, phone: row.phone, hostStudentId: row.hostStudentId,
    })
    setBusy(false)
    if (!res.success) { setConfirmErr(res.error); return }
    const what = res.created ? '已新增學員並記下' : '已記下'
    await finish(`✅ ${what} ${row.name} 的 CTIS 學編 ${ctisId}，已移到可匯出的表格。`)
  }

  return (
    <div className="bg-white rounded-xl border border-orange-200 p-5 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-bold text-gray-800 text-lg">✋ 需手動報名（{rows.length} 人）</h3>
          <p className="text-base text-gray-600 mt-1">
            這些人沒有 CTIS 學編，不能放進批次匯入的 Excel，要到 CTIS 一個一個報名。報好之後可以按「填入 CTIS 學編」，下次就能直接匯出。
          </p>
        </div>
        <button onClick={handleCopy}
          className="border border-orange-300 text-orange-700 hover:bg-orange-50 text-base font-medium px-4 py-2 rounded-lg">
          📋 複製清單
        </button>
      </div>
      {msg && <p className="text-base text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">{msg}</p>}

      <div className="overflow-x-auto border border-gray-200 rounded-lg">
        <table className="min-w-full text-base">
          <thead className="bg-gray-50 text-gray-600 text-sm">
            <tr>
              <th className="px-3 py-2 text-left">姓名</th>
              <th className="px-3 py-2 text-left">電話</th>
              <th className="px-3 py-2 text-left">代報者</th>
              <th className="px-3 py-2 text-left">原因</th>
              <th className="px-3 py-2 text-left">CTIS 學編</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map(row => (
              <tr key={row.regId} className="align-top">
                <td className="px-3 py-2 font-medium text-gray-800 whitespace-nowrap">{row.name || '（沒有姓名）'}</td>
                <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{row.phone || '—'}</td>
                <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{hostLabel(row, registrations) || '—'}</td>
                <td className="px-3 py-2 text-gray-600">{manualReason(row)}</td>
                <td className="px-3 py-2 min-w-[16rem]">
                  {openId === row.regId ? (
                    <div className="space-y-1">
                      <div className="flex gap-2">
                        <input
                          autoFocus
                          type="text"
                          value={input}
                          placeholder="例：A12345678"
                          onChange={e => {
                            const v = toHalfWidth(e.target.value).toUpperCase()
                            setInput(v)
                            setInputErr(v.trim() ? (normalizeCtisIdInput(v).error || '') : '')
                          }}
                          onKeyDown={e => { if (e.key === 'Enter' && !busy) handleSubmit(row) }}
                          className="w-40 border border-gray-300 rounded-lg px-2 py-1.5 text-base font-mono focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                        <button disabled={busy || !input.trim()} onClick={() => handleSubmit(row)}
                          className="bg-amber-600 hover:bg-amber-700 text-white text-base px-3 py-1.5 rounded-lg disabled:opacity-40">
                          {busy ? '…' : '確定'}
                        </button>
                        <button disabled={busy} onClick={() => setOpenId(null)}
                          className="border border-gray-300 text-gray-600 text-base px-3 py-1.5 rounded-lg">取消</button>
                      </div>
                      {inputErr && <p className="text-sm text-red-600">{inputErr}</p>}
                    </div>
                  ) : (
                    <button onClick={() => openInput(row)}
                      className="border border-amber-300 text-amber-800 hover:bg-amber-50 text-base px-3 py-1.5 rounded-lg">
                      填入 CTIS 學編
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {confirmState && (
        <ConfirmGuestModal
          state={confirmState}
          busy={busy}
          error={confirmErr}
          onCancel={() => setConfirmState(null)}
          onConfirm={handleConfirm}
        />
      )}
    </div>
  )
}
