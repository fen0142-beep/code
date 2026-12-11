// 功德主名單：搜尋框＋表格＋編輯／刪除按鈕；extraColumns 可加額外欄（[{ header, render(donor) }]）
import { useMemo, useState } from 'react'

export default function DonorListTable({ donors, fields, loading, onEdit, onDelete, extraColumns = [] }) {
  const [search, setSearch] = useState('')

  // ── 篩選清單 ────────────────────────────────────────────────
  const filteredDonors = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return donors
    return donors.filter(d => {
      const answerTxt = fields.map(f => d.answers?.[f.field_key] ?? '').join(' ')
      const txt = `${d.name} ${d.student_id ?? ''} ${answerTxt}`.toLowerCase()
      return txt.includes(q)
    })
  }, [donors, search, fields])

  return (
    <div className="bg-white border border-gray-200 rounded-xl">
      <div className="px-5 py-3 border-b border-gray-200 flex items-center gap-3">
        <p className="text-sm font-semibold text-gray-700">
          功德主名單（{filteredDonors.length}/{donors.length} 筆）
        </p>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="搜尋姓名／編號／欄位內容…"
          className="ml-auto w-64 px-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-300"
        />
      </div>
      <div className="overflow-x-auto">
        {loading ? (
          <p className="text-center text-gray-400 py-12 text-sm">載入中…</p>
        ) : filteredDonors.length === 0 ? (
          <p className="text-center text-gray-400 py-12 text-sm">
            {donors.length === 0 ? '尚無功德主名單，請匯入或新增' : '無符合的搜尋結果'}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="text-left px-3 py-2 font-medium whitespace-nowrap">姓名</th>
                <th className="text-left px-3 py-2 font-medium whitespace-nowrap">編號</th>
                {fields.map(f => (
                  <th key={f.field_key} className="text-left px-3 py-2 font-medium whitespace-nowrap">{f.field_label}</th>
                ))}
                {extraColumns.map((c, i) => (
                  <th key={`extra-${i}`} className="text-left px-3 py-2 font-medium whitespace-nowrap">{c.header}</th>
                ))}
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredDonors.map(d => (
                <tr key={d.donor_id} className="hover:bg-purple-50/30">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="font-semibold text-gray-800">{d.name}</span>
                    {!d.student_id && (
                      <span className="ml-1 text-[10px] bg-blue-100 text-blue-600 rounded-full px-1.5 py-0.5">訪客</span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-gray-600 text-xs tabular-nums">
                    {d.student_id || '—'}
                  </td>
                  {fields.map(f => (
                    <td key={f.field_key} className="px-3 py-2 whitespace-nowrap">
                      {d.answers?.[f.field_key] || <span className="text-gray-300">—</span>}
                    </td>
                  ))}
                  {extraColumns.map((c, i) => (
                    <td key={`extra-${i}`} className="px-3 py-2 whitespace-nowrap">{c.render(d)}</td>
                  ))}
                  <td className="px-3 py-2 whitespace-nowrap text-right">
                    <button
                      onClick={() => onEdit(d)}
                      className="text-xs text-purple-600 hover:text-purple-800 mr-2"
                    >編輯</button>
                    <button
                      onClick={() => onDelete(d)}
                      className="text-xs text-red-500 hover:text-red-700"
                    >✕ 刪除</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
