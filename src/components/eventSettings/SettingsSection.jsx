// 活動設定的一個可收合區塊（標題＋收起時一行摘要＋內容）。
// 重要：收起只用 hidden 屬性隱藏，內容一直掛在畫面上（不卸載），
// 避免輸入框消失、封面上傳中或停止異動處理中等狀態不見。
export const MAIN_FORM_ID = 'event-info-form'

export default function SettingsSection({ id, number, title, summary, open, onToggle, dirty, children }) {
  return (
    <section
      id={`settings-${id}`}
      data-section-id={id}
      className="bg-white rounded-xl border border-gray-200 scroll-mt-40 lg:scroll-mt-28"
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`settings-${id}-body`}
        className={`w-full text-left px-4 sm:px-5 py-3 flex items-start gap-3 rounded-xl hover:bg-gray-50 ${open ? 'rounded-b-none border-b border-gray-100' : ''}`}
      >
        <span className="shrink-0 w-6 h-6 mt-0.5 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">{number}</span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-2 flex-wrap">
            <span className="text-base font-semibold text-gray-800">{title}</span>
            {dirty && <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">● 有修改未儲存</span>}
          </span>
          {!open && summary && <span className="block text-sm text-gray-500 mt-0.5 break-words">{summary}</span>}
        </span>
        <span className="shrink-0 text-xs text-gray-400 mt-1">{open ? '收起 ▲' : '展開 ▼'}</span>
      </button>
      {/* hidden 屬性＝只隱藏不卸載；這一層不要加 display 類的 class，免得蓋掉 hidden */}
      <div id={`settings-${id}-body`} hidden={!open}>
        <div className="px-4 sm:px-5 py-4 space-y-4">{children}</div>
      </div>
    </section>
  )
}

/**
 * 區塊裡「隨儲存設定一起存」的欄位外框。
 * 每區一個 <form>，在輸入框按 Enter 時轉交給主表單（MAIN_FORM_ID）送出，跟改版前一樣按 Enter 就儲存；
 * 停止異動、場次設定、封存等「按下立即生效」的按鈕放在這個外框外面，不會被當成送出鈕。
 */
export function SectionForm({ children }) {
  function handleSubmit(e) {
    e.preventDefault()
    const main = document.getElementById(MAIN_FORM_ID)
    if (!main) return
    if (main.requestSubmit) main.requestSubmit()
    else main.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  }
  return (
    <form data-settings-form onSubmit={handleSubmit}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{children}</div>
      {/* 預設送出鈕（看不到）：讓 Enter 一定會送出，不受欄位數量影響 */}
      <button type="submit" tabIndex={-1} aria-hidden="true" className="sr-only">儲存設定</button>
    </form>
  )
}
