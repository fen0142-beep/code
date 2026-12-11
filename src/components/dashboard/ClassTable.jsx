// 職責：各班參與表（在籍、報名、參與率、取消、義工；點班名展開各組；跨班標示）。
// 資料來自 summarizeDashboard().classTable（已排序、已標 low），這裡只負責顯示。
// admin 模式：「含 N 位跨班學員」滑鼠移過去（手機點一下）顯示姓名；public 模式只顯示人數。
import { Fragment, useState } from 'react'

const pct = r => (r === null || r === undefined ? '—' : `${Math.round(r * 100)}%`)

function CrossBadge({ count, names, mode }) {
  const [open, setOpen] = useState(false)
  if (!count) return null
  const canShow = mode === 'admin' && names && names.length > 0
  return (
    <span className="relative inline-block ml-1.5">
      <span
        className={`text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-full px-1.5 py-0.5 whitespace-nowrap ${canShow ? 'cursor-help' : ''}`}
        title={canShow ? names.join('、') : undefined}
        onClick={canShow ? e => { e.stopPropagation(); setOpen(o => !o) } : undefined}
      >
        含 {count} 位跨班學員
      </span>
      {canShow && open && (
        <span className="absolute z-10 left-0 top-6 w-48 bg-white border border-gray-200 shadow-lg rounded-lg p-2 text-sm text-gray-700 font-normal">
          {names.join('、')}
        </span>
      )}
    </span>
  )
}

export default function ClassTable({ classTable, mode = 'admin', hasIdentity = true }) {
  const [expanded, setExpanded] = useState(() => new Set())
  const toggle = name => setExpanded(prev => {
    const next = new Set(prev)
    next.has(name) ? next.delete(name) : next.add(name)
    return next
  })
  const vol = n => (hasIdentity ? n : '—')
  const { classes = [], other, unmatched } = classTable || {}

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm sm:text-base">
        <thead>
          <tr className="border-b border-gray-200 text-gray-500 text-left">
            <th className="py-2 pr-2 font-medium">班級</th>
            <th className="py-2 px-2 font-medium text-right">在籍</th>
            <th className="py-2 px-2 font-medium text-right">報名</th>
            <th className="py-2 px-2 font-medium text-right">參與率</th>
            <th className="py-2 px-2 font-medium text-right">取消</th>
            <th className="py-2 pl-2 font-medium text-right">義工</th>
          </tr>
        </thead>
        <tbody>
          {classes.map(c => {
            const open = expanded.has(c.className)
            const red = c.low ? 'text-red-600' : 'text-gray-800'
            return (
              <Fragment key={c.className}>
                <tr className="border-b border-gray-100 hover:bg-amber-50/40 cursor-pointer" onClick={() => toggle(c.className)}>
                  <td className={`py-2 pr-2 font-medium ${red}`}>
                    <span className="text-gray-400 text-xs mr-1">{c.groups.length ? (open ? '▼' : '▶') : '　'}</span>
                    {c.className}
                    <CrossBadge count={c.crossCount} names={c.crossNames} mode={mode} />
                  </td>
                  <td className="py-2 px-2 text-right text-gray-600">{c.roster}</td>
                  <td className={`py-2 px-2 text-right font-semibold ${red}`}>{c.registered}</td>
                  <td className={`py-2 px-2 text-right ${red}`}>{pct(c.rate)}</td>
                  <td className="py-2 px-2 text-right text-gray-600">{c.cancels}</td>
                  <td className="py-2 pl-2 text-right text-gray-600">{vol(c.volunteers)}</td>
                </tr>
                {open && c.groups.map(g => (
                  <tr key={g.groupName} className="border-b border-gray-50 bg-gray-50 text-gray-600">
                    <td className="py-1.5 pr-2 pl-7">{g.groupName}</td>
                    <td className="py-1.5 px-2 text-right">{g.roster}</td>
                    <td className="py-1.5 px-2 text-right">{g.registered}</td>
                    <td className="py-1.5 px-2 text-right">{pct(g.rate)}</td>
                    <td className="py-1.5 px-2 text-right">{g.cancels}</td>
                    <td className="py-1.5 pl-2 text-right">{vol(g.volunteers)}</td>
                  </tr>
                ))}
              </Fragment>
            )
          })}
          {other && (
            <tr className="border-b border-gray-100 text-gray-700">
              <td className="py-2 pr-2 pl-5">非在籍／訪客</td>
              <td className="py-2 px-2 text-right text-gray-400">—</td>
              <td className="py-2 px-2 text-right font-semibold">{other.registered}</td>
              <td className="py-2 px-2 text-right text-gray-400">—</td>
              <td className="py-2 px-2 text-right">{other.cancels}</td>
              <td className="py-2 pl-2 text-right">{vol(other.volunteers)}</td>
            </tr>
          )}
          {unmatched?.cancels > 0 && (
            <tr className="text-gray-500">
              <td className="py-2 pr-2 pl-5">無法分班（早期紀錄）</td>
              <td className="py-2 px-2 text-right">—</td>
              <td className="py-2 px-2 text-right">—</td>
              <td className="py-2 px-2 text-right">—</td>
              <td className="py-2 px-2 text-right">{unmatched.cancels}</td>
              <td className="py-2 pl-2 text-right">—</td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="text-xs text-gray-400 mt-2"><span className="text-red-600">紅字</span>：參與率不到各班平均的一半，建議多關心。同一位學員在兩班會各算一次，所以各班加起來可能比總報名人數多。點班名可展開各組。</p>
    </div>
  )
}
