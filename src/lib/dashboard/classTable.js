// 職責：各班參與表與跨班統計（純函式）。
// 規則（綜合看板「通用計算規則」）：
//   - 兩班都算：rows.classes 有幾班就算進幾班；不產生「各班合計」列。
//   - 親友代報已由資料庫歸到代報者的班（rows.classes），這裡不用另外處理。
//   - classes 為空的報名歸「非在籍／訪客」；淨取消 unmatched（早期紀錄對不到人）歸「無法分班（早期紀錄）」。
//   - 參與率低於「全體平均」× LOW_RATE_RATIO 標 low（紅色）。全體平均＝各班參與率的平均（有在籍人數的班）。
import { LOW_RATE_RATIO } from '../../config/dashboard.js'
import { wholeCancels } from './summary.js'

const rate = (n, total) => (total > 0 ? n / total : null)

/** 跨班人數：classes 長度 > 1 的報名，各班各自計。回傳 { byClass: { 班名: n }, total: n } */
export function crossClassCount(rows) {
  const byClass = {}
  let total = 0
  for (const r of rows || []) {
    const cls = r.classes || []
    if (cls.length <= 1) continue
    total++
    for (const c of cls) byClass[c] = (byClass[c] || 0) + 1
  }
  return { byClass, total }
}

/**
 * 各班參與表。
 * roster：{ 班名: { total, groups: { 組名: n } } }
 * crossClass：後台才有的 { 班名: [姓名…] }；分享頁傳 null
 * 回傳 { classes: [...依參與率由高到低], other, unmatched, averageRate }
 *   classes[i] = { className, roster, registered, rate, cancels, volunteers, crossCount, crossNames, low,
 *                  groups: [{ groupName, roster, registered, rate, cancels, volunteers }] }
 */
export function buildClassTable(rows, netCancels, roster, crossClass = null, lowRateRatio = LOW_RATE_RATIO) {
  const rosterMap = roster || {}
  const cancels = wholeCancels(netCancels)
  const names = new Set(Object.keys(rosterMap))
  for (const r of rows || []) for (const c of r.classes || []) names.add(c)
  for (const n of cancels) for (const c of n.classes || []) names.add(c)

  const cross = crossClassCount(rows).byClass
  const classes = [...names].map(className => {
    const inClass = (rows || []).filter(r => (r.classes || []).includes(className))
    const cancelsIn = cancels.filter(n => (n.classes || []).includes(className))
    const rosterTotal = rosterMap[className]?.total ?? 0
    const groupNames = new Set(Object.keys(rosterMap[className]?.groups || {}))
    for (const r of inClass) if (r.groups?.[className]) groupNames.add(r.groups[className])
    for (const n of cancelsIn) if (n.groups?.[className]) groupNames.add(n.groups[className])
    const groups = [...groupNames].sort((a, b) => a.localeCompare(b, 'zh-Hant', { numeric: true })).map(groupName => {
      const regs = inClass.filter(r => r.groups?.[className] === groupName)
      const groupRoster = rosterMap[className]?.groups?.[groupName] ?? 0
      return {
        groupName,
        roster: groupRoster,
        registered: regs.length,
        rate: rate(regs.length, groupRoster),
        cancels: cancelsIn.filter(n => n.groups?.[className] === groupName).length,
        volunteers: regs.filter(r => r.is_volunteer).length,
      }
    })
    return {
      className,
      roster: rosterTotal,
      registered: inClass.length,
      rate: rate(inClass.length, rosterTotal),
      cancels: cancelsIn.length,
      volunteers: inClass.filter(r => r.is_volunteer).length,
      crossCount: cross[className] || 0,
      crossNames: crossClass ? (crossClass[className] || []) : null,
      low: false,
      groups,
    }
  })

  const rated = classes.filter(c => c.rate !== null)
  const averageRate = rated.length ? rated.reduce((s, c) => s + c.rate, 0) / rated.length : null
  if (averageRate !== null) {
    for (const c of classes) c.low = c.rate !== null && c.rate < averageRate * lowRateRatio
  }
  classes.sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || a.className.localeCompare(b.className, 'zh-Hant', { numeric: true }))

  const otherRows = (rows || []).filter(r => !(r.classes || []).length)
  const other = {
    registered: otherRows.length,
    cancels: cancels.filter(n => !(n.classes || []).length && !n.unmatched).length,
    volunteers: otherRows.filter(r => r.is_volunteer).length,
  }
  const unmatched = { cancels: cancels.filter(n => n.unmatched).length }

  return { classes, other, unmatched, averageRate }
}
