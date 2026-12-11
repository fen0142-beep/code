// 職責：刷卡頁「我負責的班級」卡片資料（純函式）。
// 輸入：資料庫 kiosk_get_leader_overview() 回傳的 roles[i]（role）與 roles[i].events[j]（ev）。
import { GROUP_LAG_RATIO } from '../../config/dashboard.js'
import { deadlineInfo } from './summary.js'
import { formatMonthDay, weekdayZh } from './dates.js'

const rate = (n, total) => (total > 0 ? n / total : null)

/**
 * 回傳 {
 *   eventId, name, deadline: { deadline, daysLeft, closed },
 *   registered, roster, rate, netCancelCount,
 *   groups: [{ groupName, registered, roster, rate, lagging }]（班長才有；學長為 []）,
 *   sessions: [{ sessionId, label, registered, roster, rate, netCancelCount }]（多場次才有）,
 *   namesByGroup: [{ groupName, names: [遮名…] }],
 *   namesBySession: [{ sessionId, label, names: [遮名…] }]（多場次才有）
 * }
 */
export function buildLeaderCard(ev, role, today, groupLagRatio = GROUP_LAG_RATIO) {
  const regs = ev?.registrations || []
  const roster = ev?.roster_count || 0
  const classRate = rate(regs.length, roster)

  const groups = []
  if (role?.role === 'class_leader') {
    const names = new Set(Object.keys(ev?.group_rosters || {}))
    for (const r of regs) if (r.group_name) names.add(r.group_name)
    for (const groupName of [...names].sort((a, b) => a.localeCompare(b, 'zh-Hant', { numeric: true }))) {
      const registered = regs.filter(r => r.group_name === groupName).length
      const groupRoster = ev?.group_rosters?.[groupName] || 0
      const groupRate = rate(registered, groupRoster)
      groups.push({
        groupName,
        registered,
        roster: groupRoster,
        rate: groupRate,
        lagging: groupRate !== null && classRate !== null && groupRate < classRate * groupLagRatio,
      })
    }
  }

  const sessions = []
  const namesBySession = []
  if (ev?.multi_session) {
    for (const s of ev.sessions || []) {
      const label = `${formatMonthDay(s.date)}（${weekdayZh(s.date)}）${s.name || ''}`
      const inSession = regs.filter(r => (r.session_ids || []).includes(s.session_id))
      sessions.push({
        sessionId: s.session_id,
        label,
        registered: inSession.length,
        roster,
        rate: rate(inSession.length, roster),
        netCancelCount: ev.session_net_cancel_counts?.[s.session_id] ?? 0,
      })
      namesBySession.push({ sessionId: s.session_id, label, names: inSession.map(r => r.masked_name) })
    }
  }

  const byGroup = new Map()
  for (const r of regs) {
    const key = r.group_name || ''
    if (!byGroup.has(key)) byGroup.set(key, [])
    byGroup.get(key).push(r.masked_name)
  }
  const namesByGroup = [...byGroup.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'zh-Hant', { numeric: true })))
    .map(([groupName, names]) => ({ groupName: groupName || null, names }))

  return {
    eventId: ev?.event_id,
    name: ev?.name,
    deadline: deadlineInfo(ev, today),
    registered: regs.length,
    roster,
    rate: classRate,
    netCancelCount: ev?.net_cancel_count || 0,
    groups,
    sessions,
    namesByGroup,
    namesBySession,
  }
}
