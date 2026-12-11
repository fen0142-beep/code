// 刷卡頁「手動輸入學員編號」（沒帶卡、或卡片刷不出來時的備援入口；從 KioskPage.jsx 搬出）
// 效果等同刷卡／掃 QR，只是用打字取代掃描。
// 學員編號多數是純數字（平板跳數字鍵盤），非在籍學員是字母開頭（例 A115001）：
// 左邊的字母按鈕會在最前面補上 SELF_ID_PREFIX；輸入值一律 normalizeStudentId（轉大寫、去空白與符號）
import { useState, useRef } from 'react'
import { SELF_ID_PREFIX } from '../../config/studentId'
import { normalizeStudentId } from '../../lib/studentIdHelpers'

export default function ManualIdInput({ onSubmit }) {
  const [manualOpen, setManualOpen] = useState(false)
  const [manualValue, setManualValue] = useState('')
  const manualInputRef = useRef(null)

  function openManual() {
    setManualOpen(true)
    setTimeout(() => manualInputRef.current?.focus(), 50)
  }

  function closeManual() {
    setManualOpen(false)
    setManualValue('')
  }

  function handleManualChange(e) {
    setManualValue(normalizeStudentId(e.target.value))
  }

  function addPrefix() {
    setManualValue(v => (v.startsWith(SELF_ID_PREFIX) ? v : SELF_ID_PREFIX + v))
    manualInputRef.current?.focus()
  }

  function submitManual() {
    const v = normalizeStudentId(manualValue)
    if (!v) return
    onSubmit(v)
    closeManual()
  }

  function handleManualKeyDown(e) {
    if (e.key === 'Enter') submitManual()
  }

  if (!manualOpen) {
    return (
      <button
        onClick={openManual}
        className="flex items-center gap-4 w-full px-6 py-4 rounded-2xl font-semibold shadow-sm active:scale-95 transition-transform"
        style={{backgroundColor:'white', border:'2px solid #C9A96E', color:'#2E0E1F'}}
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#2E0E1F" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="6" width="20" height="12" rx="2"/>
          <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h12"/>
        </svg>
        <span className="text-kiosk-base">手動輸入學員編號</span>
      </button>
    )
  }

  return (
    <div
      className="w-full rounded-2xl p-4 flex flex-col gap-3"
      style={{backgroundColor:'white', border:'2px solid #C9A96E'}}
    >
      <p className="text-kiosk-sm font-bold text-left" style={{color:'#2E0E1F'}}>手動輸入學員編號</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={addPrefix}
          className="shrink-0 px-4 rounded-xl font-semibold text-kiosk-sm"
          style={{backgroundColor:'#f2efe8', color:'#2E0E1F'}}
          title={`非在籍學員編號以 ${SELF_ID_PREFIX} 開頭，按這裡補上`}
        >
          {SELF_ID_PREFIX}
        </button>
        <input
          ref={manualInputRef}
          type="text"
          inputMode="numeric"
          value={manualValue}
          onChange={handleManualChange}
          onKeyDown={handleManualKeyDown}
          placeholder={`例如 105018901 或 ${SELF_ID_PREFIX}115001`}
          className="flex-1 min-w-0 text-center font-mono text-kiosk-lg tracking-widest rounded-xl px-3 py-3 border-2 focus:outline-none"
          style={{borderColor:'#e5ddd0', color:'#2E0E1F', backgroundColor:'#FBF8F2'}}
        />
      </div>
      <div className="flex gap-3">
        <button
          onClick={closeManual}
          className="flex-1 py-3 rounded-xl font-semibold text-kiosk-sm"
          style={{backgroundColor:'#f2efe8', color:'#6b7280'}}
        >
          返回
        </button>
        <button
          onClick={submitManual}
          disabled={manualValue.trim().length === 0}
          className="flex-1 py-3 rounded-xl font-semibold text-kiosk-sm text-white disabled:opacity-40"
          style={{backgroundColor:'#2E0E1F'}}
        >
          確認
        </button>
      </div>
    </div>
  )
}
