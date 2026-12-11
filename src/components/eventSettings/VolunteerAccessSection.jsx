// 活動設定 ⑧ 開放義工帳號：勾選哪些義工帳號可以看這場活動的報名名單（隨「儲存設定」一起存）。
// （從 EventInfoTab.jsx 原樣搬出）

/** 義工存取設定 */
export function VolunteerAccessFields({ volunteers, eventVolunteerIds, setEventVolunteerIds }) {
  return (
    <>
      {/* 義工存取設定（勾選後請按頂部「💾 儲存設定」一併儲存） */}
      <div>
        <p className="text-xs text-gray-500 mb-3">
          勾選的義工帳號登入後台後，活動清單裡就會出現這場活動，可以看報名名單、幫忙報到；沒勾的帳號看不到這場活動。
          <span className="text-amber-600">修改後請按頂部「💾 儲存設定」一併儲存。</span>
        </p>
        {volunteers.length === 0 ? (
          <p className="text-sm text-gray-400 py-2">
            還沒有義工帳號。義工帳號要先請系統管理員建立，並用它登入後台一次，才會出現在這裡。
          </p>
        ) : (
          <div className="space-y-1">
            {volunteers.map(v => (
              <label key={v.id} className="flex items-center gap-3 cursor-pointer select-none px-2 py-2 rounded-lg hover:bg-gray-50">
                <input
                  type="checkbox"
                  checked={eventVolunteerIds.has(v.id)}
                  onChange={e => {
                    setEventVolunteerIds(prev => {
                      const next = new Set(prev)
                      if (e.target.checked) next.add(v.id)
                      else next.delete(v.id)
                      return next
                    })
                  }}
                  className="w-4 h-4 accent-amber-600 shrink-0"
                />
                <div className="min-w-0">
                  <span className="text-sm font-medium text-gray-700">
                    {v.display_name && v.display_name !== v.email ? v.display_name : ''}
                  </span>
                  <span className="text-xs text-gray-500 ml-1">{v.email}</span>
                </div>
              </label>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

/** ⑧ 開放義工帳號區塊內容（勾選後隨儲存設定一起存） */
export default function VolunteerAccessSection(props) {
  return <VolunteerAccessFields {...props} />
}
