// 職責：刷卡頁「我負責的班級」畫面用的純函式（要不要顯示整區、標題、截止文字、進度條寬度）。
// 卡片數字一律來自 leader.js 的 buildLeaderCard，這裡只做顯示用的轉換。
// 刷卡頁會載入這個檔：不可 import chart.js 或 src/components/dashboard/ 底下任何東西。
import { buildLeaderCard } from './leader.js'

const asArray = v => (Array.isArray(v) ? v : [])

/** 有職務或有「找不到的班」才顯示整區；其他（null、格式怪、都空）→ false */
export function shouldShowLeaderPanel(overview) {
  return asArray(overview?.roles).length > 0 || asArray(overview?.missing_roles).length > 0
}

/** 職務小標題：「夜間高級二 班長」／「夜間高級二 女1組 學長」 */
export function roleTitle(role) {
  const cls = role?.class_name || ''
  return role?.group_name ? `${cls} ${role.group_name} 學長` : `${cls} 班長`
}

/** 找不到班（組）的提示 */
export function missingRoleText(m) {
  const where = m?.group_name ? `${m?.class_name || ''}（${m.group_name}）` : `${m?.class_name || ''}`
  return `找不到「${where}」，請向法師確認`
}

/** 報名截止文字：已截止／今天截止／還有 N 天；沒有截止日回 null */
export function deadlineText(deadline) {
  if (!deadline?.deadline) return null
  if (deadline.closed) return '報名已截止'
  if (deadline.daysLeft === 0) return '今天報名截止'
  return `報名截止還有 ${deadline.daysLeft} 天`
}

/** 進度條寬度（%）：上限 100；沒有參與率為 0 */
export function barWidth(rate) {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return 0
  return Math.max(0, Math.min(100, rate * 100))
}

/** 百分比文字：照實顯示（可能超過 100%）；在籍為 0（rate 為 null）回 null */
export function percentText(rate) {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return null
  return `${Math.round(rate * 100)}%`
}

/**
 * 整區畫面資料；不顯示時回 null。
 * 回傳 { roles: [{ key, title, className, groupName, isClassLeader, cards: [buildLeaderCard 結果…] }], missing: [文字…] }
 */
export function buildLeaderPanelView(overview, today = new Date()) {
  if (!shouldShowLeaderPanel(overview)) return null
  const roles = asArray(overview.roles).map((role, i) => ({
    key: `${role?.class_name || ''}|${role?.group_name || ''}|${i}`,
    title: roleTitle(role),
    className: role?.class_name || '',
    groupName: role?.group_name || null,
    isClassLeader: role?.role === 'class_leader',
    // 格式怪的活動（不是物件）略過；名單、場次不是陣列時當成空的
    cards: asArray(role?.events)
      .filter(ev => ev && typeof ev === 'object')
      .map(ev => buildLeaderCard({ ...ev, registrations: asArray(ev.registrations), sessions: asArray(ev.sessions) }, role, today)),
  }))
  const missing = asArray(overview.missing_roles).map(missingRoleText)
  return { roles, missing }
}

/** 兼 2 個以上職務時，每個職務預設收合成一列摘要；只有 1 個職務直接展開 */
export function shouldCollapseRoles(view) {
  return asArray(view?.roles).length >= 2
}

/**
 * 職務摘要列：每場進行中活動一行 { key, name, text }。
 * 數字一律取 buildLeaderCard 已算好的 registered／roster／rate；在籍為 0 時只寫「已報名 N 人」。
 * 沒有進行中活動 → [{ key: 'none', name: '', text: '目前沒有進行中的活動' }]
 * role：buildLeaderPanelView 回傳的 roles[i]（含 cards）
 */
export function roleSummaryLines(role) {
  const cards = asArray(role?.cards)
  if (!cards.length) return [{ key: 'none', name: '', text: '目前沒有進行中的活動' }]
  return cards.map((card, i) => {
    const pct = percentText(card?.rate)
    const registered = card?.registered ?? 0
    return {
      key: card?.eventId || `c${i}`,
      name: card?.name || '',
      text: pct ? `${registered}／${card?.roster ?? 0}（${pct}）` : `已報名 ${registered} 人`,
    }
  })
}

/** 展開框最下方收起按鈕的文字：「▲ 收起 日間中級班」／「▲ 收起 夜間高級二 女1組」 */
export function collapseLabel(role) {
  const cls = role?.className ?? role?.class_name ?? ''
  const grp = role?.groupName ?? role?.group_name ?? null
  return `▲ 收起 ${grp ? `${cls} ${grp}` : cls}`.trim()
}

/** 一次只展開一個職務：點已展開的 → 全部收起（null）；點別的 → 換成它 */
export function nextOpenKey(current, clicked) {
  return current === clicked ? null : clicked
}
