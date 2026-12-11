// 職責：推動看板上方「分享看板網址」管理區（可收合，預設收合）。
// 顯示目前有效網址與產生時間、複製網址、作廢並重新產生；沒有網址時可產生。
import { useEffect, useState } from 'react'
import { getShareLink, regenerateShareLink } from '../../lib/supabase'

const CONFIRM_TEXT = '作廢後，舊網址會立刻不能用，已經傳出去的人要重新給新網址。確定嗎？'

// 台北時間 民國年/MM/DD HH:mm
function formatRoc(iso) {
  if (!iso) return ''
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map(p => [p.type, p.value]))
  return `${Number(parts.year) - 1911}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`
}

export default function ShareLinkPanel() {
  const [open, setOpen] = useState(false)
  const [link, setLink] = useState(null)
  const [loading, setLoading] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  async function load() {
    setLoading(true)
    setError('')
    const { link: l, error: err } = await getShareLink()
    setLoading(false)
    if (err) { setError('分享網址讀取失敗。'); return }
    setLink(l)
  }

  useEffect(() => { if (open && link === null) load() }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  async function regenerate(needConfirm) {
    if (needConfirm && !window.confirm(CONFIRM_TEXT)) return
    setWorking(true)
    setError('')
    const { link: l, error: err } = await regenerateShareLink()
    setWorking(false)
    if (err) { setError('產生分享網址失敗。'); return }
    setLink(l)
    setCopied(false)
  }

  const url = link ? `${window.location.origin}/dashboard-share/${link.token}` : ''

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('請複製以下網址：', url)
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl shadow-sm">
      <button type="button" onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 text-left">
        <span className="font-semibold text-gray-700">🔗 分享看板網址</span>
        <span className="text-gray-400 text-sm">{open ? '收合 ▲' : '展開 ▼'}</span>
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3 border-t border-gray-100 pt-3">
          <p className="text-sm text-gray-500">沒有後台帳號的人用這條網址就能看進行中活動的推動狀況（不會出現任何人名）。全系統只有一條，作廢後舊網址立刻失效。</p>

          {loading && <p className="text-sm text-gray-500">讀取中…</p>}
          {error && (
            <p className="text-sm text-red-600">
              {error}
              <button type="button" onClick={load} className="ml-2 underline">再試一次</button>
            </p>
          )}

          {!loading && link && (
            <div className="space-y-2">
              <input readOnly value={url} onFocus={e => e.target.select()}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-gray-50 font-mono" />
              <p className="text-sm text-gray-500">產生時間：{formatRoc(link.created_at)}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={copy}
                  className="bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium px-4 py-2 rounded-lg">
                  {copied ? '✅ 已複製' : '複製網址'}
                </button>
                <button type="button" disabled={working} onClick={() => regenerate(true)}
                  className="border border-red-300 text-red-600 hover:bg-red-50 text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50">
                  {working ? '處理中…' : '作廢並重新產生'}
                </button>
              </div>
            </div>
          )}

          {!loading && !error && !link && (
            <button type="button" disabled={working} onClick={() => regenerate(false)}
              className="bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50">
              {working ? '產生中…' : '產生分享網址'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
