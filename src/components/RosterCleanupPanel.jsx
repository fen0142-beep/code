// 職責單一：「上課紀錄匯入」視窗裡的「完整學期清除」畫面（勾選、預覽、確認勾選、紅字警告）。
// 只負責顯示，資料與動作全部由父層（StudentsPage）傳入；資料庫存取在 lib/rosterCleanup.js。

const NAME_PREVIEW_LIMIT = 10

/**
 * @param {object} props
 * @param {boolean} props.fullTerm                 「完整學期」是否勾選
 * @param {(v:boolean)=>void} props.onFullTermChange
 * @param {boolean} props.deactivateMissing        「沒出現的學員標為未在籍」是否勾選
 * @param {(v:boolean)=>void} props.onDeactivateMissingChange
 * @param {null|{loading?:boolean, error?:string, keep?:Array<{class_name,count}>, stale?:Array<{class_name,count}>, missing?:Array<{student_id,name}>}} props.preview
 * @param {boolean} props.confirmed                「我確認以上班級要被清除」是否勾選
 * @param {(v:boolean)=>void} props.onConfirmedChange
 * @param {boolean} props.hasBadFile               是否有讀取失敗、但沒移除的檔案
 * @param {boolean} props.disabled                 匯入中時鎖住
 */
export default function RosterCleanupPanel({
  fullTerm, onFullTermChange,
  deactivateMissing, onDeactivateMissingChange,
  preview, confirmed, onConfirmedChange,
  hasBadFile = false, disabled = false,
}) {
  const keep = preview?.keep || []
  const stale = preview?.stale || []
  const missing = preview?.missing || []
  const ready = preview && !preview.loading && !preview.error

  return (
    <div className="border border-orange-200 bg-orange-50 rounded-xl px-4 py-3 mb-4 space-y-2">
      <label className="flex items-start gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={fullTerm}
          disabled={disabled}
          onChange={e => onFullTermChange(e.target.checked)}
          className="mt-0.5 accent-orange-600"
        />
        <div>
          <span className="text-sm font-medium text-orange-800">這次上傳的是本學期所有班級（完整學期）</span>
          <p className="text-xs text-orange-600 mt-0.5">
            勾了之後，所有檔案都匯入成功，才會清除「這次沒上傳的舊班級」（只刪班級，不刪學員、不動報名紀錄）。
          </p>
        </div>
      </label>

      {fullTerm && (
        <label className="flex items-start gap-2 cursor-pointer pl-6">
          <input
            type="checkbox"
            checked={deactivateMissing}
            disabled={disabled}
            onChange={e => onDeactivateMissingChange(e.target.checked)}
            className="mt-0.5 accent-orange-600"
          />
          <span className="text-sm text-orange-800">
            並將沒出現在任何檔案的學員標為未在籍（資料保留，可隨時恢復）
          </span>
        </label>
      )}

      {fullTerm && hasBadFile && (
        <p className="text-xs text-red-600">
          ⚠ 有檔案讀取失敗。請先「移除此檔」或重新選檔，否則匯入後舊班級不會清除。
        </p>
      )}

      {fullTerm && preview?.loading && (
        <p className="text-xs text-gray-500">正在計算要清除的內容…</p>
      )}

      {fullTerm && preview?.error && (
        <p className="text-xs text-red-600">⚠ {preview.error}</p>
      )}

      {fullTerm && ready && (
        <div className="bg-white border border-orange-200 rounded-lg px-3 py-2 space-y-2 text-xs">
          <div>
            <p className="font-medium text-gray-700 mb-0.5">將保留的班級（{keep.length} 班）</p>
            <ul className="text-gray-600 space-y-0.5">
              {keep.map(k => (
                <li key={k.class_name}>・{k.class_name}：{k.count} 位</li>
              ))}
            </ul>
          </div>

          <div>
            <p className="font-medium text-gray-700 mb-0.5">將清除的班級（{stale.length} 班）</p>
            {stale.length === 0 ? (
              <p className="text-gray-500">沒有需要清除的舊班級</p>
            ) : (
              <ul className="text-red-700 space-y-0.5">
                {stale.map(s => (
                  <li key={s.class_name}>・{s.class_name}：{s.count} 筆</li>
                ))}
              </ul>
            )}
          </div>

          {deactivateMissing && (
            <div>
              <p className="font-medium text-gray-700 mb-0.5">將標為未在籍的學員：{missing.length} 位</p>
              {missing.length > 0 && (
                <p className="text-gray-600">
                  {missing.slice(0, NAME_PREVIEW_LIMIT).map(m => m.name || m.student_id).join('、')}
                  {missing.length > NAME_PREVIEW_LIMIT ? '…等' : ''}
                </p>
              )}
            </div>
          )}

          {stale.length > keep.length && (
            <p className="text-red-600 font-medium">清除的班比保留的多，請確認是否漏傳了檔案</p>
          )}

          <label className="flex items-start gap-2 cursor-pointer pt-1 border-t border-orange-100">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={disabled}
              onChange={e => onConfirmedChange(e.target.checked)}
              className="mt-0.5 accent-red-600"
            />
            <span className="text-sm font-medium text-red-700">我確認以上班級要被清除</span>
          </label>
        </div>
      )}
    </div>
  )
}
