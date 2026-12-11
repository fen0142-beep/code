// 活動設定 ⑤ 活動介紹頁：顯示開關、地點標籤、活動說明、封面圖、相關連結。
// （從 EventInfoTab.jsx 原樣搬出）
import { uploadEventCoverImage } from '../../lib/supabase'
import ImagePositionEditor from '../ImagePositionEditor'
import { SectionForm } from './SettingsSection'

/** 活動介紹頁設定全部（封面上傳是立即上傳，網址隨「儲存設定」存） */
export function IntroPageFields({ form, setForm, event }) {
  return (
    <>
      {/* ── 活動介紹頁設定 ─────────────────────────────── */}
      <div className="sm:col-span-2 mt-2">
        <div className="border border-emerald-200 rounded-xl p-4 bg-emerald-50 space-y-4">
          <p className="text-sm font-semibold text-emerald-800">🌐 活動介紹頁設定（/activities）</p>

          {/* 顯示開關 */}
          <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={!!form.show_on_activities}
              onChange={e => setForm(f => ({ ...f, show_on_activities: e.target.checked }))}
              className="w-4 h-4 accent-emerald-600 mt-0.5"
            />
            <span>
              顯示在活動介紹頁
              <span className="block text-xs text-gray-500 mt-0.5">
                勾選後學員可在 /activities 看到此活動；取消勾選可隱藏（明年複用時只需改日期再勾回）
              </span>
            </span>
          </label>

          {/* 地點標籤 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">地點標籤</label>
            <select
              value={form.location_tag ?? 'zhongtai'}
              onChange={e => setForm(f => ({ ...f, location_tag: e.target.value }))}
              className="w-full sm:w-64 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
            >
              <option value="zhongtai">📍 中台禪寺</option>
              <option value="tianxiang">📍 天祥寶塔禪寺</option>
              <option value="puyi">📍 {import.meta.env.VITE_TEMPLE_NAME}</option>
              <option value="other">📍 其他（以「地點」欄文字為主）</option>
            </select>
          </div>

          {/* 活動說明 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">活動說明</label>
            <textarea
              value={form.description ?? ''}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              rows={5}
              placeholder="介紹活動緣起、流程、注意事項等，學員在介紹頁可閱讀此內容"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 resize-y"
            />
          </div>

          {/* 封面圖片 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">活動封面圖片</label>
            <input
              type="file"
              accept="image/*"
              onChange={async e => {
                const file = e.target.files?.[0]
                if (!file) return
                if (file.size > 2 * 1024 * 1024) {
                  alert('圖片請小於 2MB')
                  return
                }
                const { url, error } = await uploadEventCoverImage(event.event_id, file)
                if (error) { alert('上傳失敗：' + error); return }
                setForm(f => ({ ...f, cover_image_url: url }))
              }}
              className="text-sm text-gray-600 file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-sm file:bg-emerald-100 file:text-emerald-700 hover:file:bg-emerald-200 cursor-pointer"
            />
            <p className="text-xs text-gray-400 mt-1">
              建議尺寸 1200×675（16:9），檔案大小 2MB 以內。上傳後請點「儲存設定」。
            </p>
            {form.cover_image_url && (
              <ImagePositionEditor
                url={form.cover_image_url}
                position={form.cover_image_position}
                onChange={val => setForm(f => ({ ...f, cover_image_position: val }))}
              />
            )}
          </div>
        </div>

        {/* 相關連結 */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            相關連結
            <span className="text-xs text-gray-400 ml-2">（前台顯示標題，不顯示網址）</span>
          </label>
          {(form.related_links || []).map((link, i) => (
            <div key={i} className="flex gap-2 mb-2 items-center">
              <input
                type="text"
                placeholder="顯示標題，例：開山祖師開示：開悟三帖藥"
                value={link.title}
                onChange={e => { const ls=[...(form.related_links||[])]; ls[i]={...ls[i],title:e.target.value}; setForm(f=>({...f,related_links:ls})) }}
                className="flex-1 min-w-0 border rounded px-3 py-1.5 text-sm"
              />
              <input
                type="url"
                placeholder="網址"
                value={link.url}
                onChange={e => { const ls=[...(form.related_links||[])]; ls[i]={...ls[i],url:e.target.value}; setForm(f=>({...f,related_links:ls})) }}
                className="flex-1 min-w-0 border rounded px-3 py-1.5 text-sm"
              />
              <button type="button"
                onClick={() => setForm(f=>({...f,related_links:(f.related_links||[]).filter((_,idx)=>idx!==i)}))}
                className="text-red-500 hover:text-red-700 text-sm px-2">✕</button>
            </div>
          ))}
          <button type="button"
            onClick={() => setForm(f=>({...f,related_links:[...(f.related_links||[]),{title:'',url:''}]}))}
            className="text-sm text-blue-600 hover:underline mt-1">
            ＋ 新增連結
          </button>
        </div>
      </div>
    </>
  )
}


/** ⑤ 活動介紹頁區塊內容 */
export default function IntroPageSection(props) {
  return <SectionForm><IntroPageFields {...props} /></SectionForm>
}
