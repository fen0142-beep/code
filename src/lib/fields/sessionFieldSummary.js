// 職責：多場次「場次子題目」收起時的一行摘要（純函式，不碰畫面、不碰資料庫）。
// 出現時機的規則跟前台相同：有指定場次（show_if_session_ids）就以場次為準；沒有才看時段（show_if_period）；都沒有＝所有場次。
// 單元測試：test/unit_session_field_summary.mjs
import { FIELD_TYPE_LABEL } from '../fieldTypes.js'

export const PERIOD_LABEL = { morning: '上午', afternoon: '下午', evening: '晚上' }
export const PERIOD_ORDER = ['morning', 'afternoon', 'evening']

// 場次子題目支援的三種題型（資料庫代碼不變）
export const SESSION_FIELD_TYPES = ['radio', 'boolean', 'text']

const MAX_SESSIONS_LISTED = 3

/** 這題目前的出現方式：'sessions'（只在某些場次）／'periods'（只在某些時段）／'all'（所有場次） */
export function appearMode(field) {
  if ((field?.show_if_session_ids || []).length > 0) return 'sessions'
  if ((field?.show_if_period || []).length > 0) return 'periods'
  return 'all'
}

/** 場次簡稱：例「10/11 晚上」，有法會名稱時加在後面 */
export function sessionShortLabel(s) {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(s?.date || '')
  const date = m ? `${Number(m[1])}/${Number(m[2])}` : (s?.date || '')
  return [date, PERIOD_LABEL[s?.time_period] || s?.time_period || ''].filter(Boolean).join(' ')
}

/** 出現時機的一句話；所有場次回空字串（摘要列不顯示標籤） */
export function appearText(field, sessions = []) {
  const mode = appearMode(field)
  if (mode === 'all') return ''
  if (mode === 'periods') {
    const ps = field.show_if_period || []
    return '只在' + PERIOD_ORDER.filter(p => ps.includes(p)).concat(ps.filter(p => !PERIOD_ORDER.includes(p))).map(p => PERIOD_LABEL[p] || p).join('、')
  }
  const ids = field.show_if_session_ids || []
  const found = ids.map(id => (sessions || []).find(s => s.session_id === id)).filter(Boolean)
  if (found.length === 0) return `只在 ${ids.length} 個指定場次`
  if (ids.length > MAX_SESSIONS_LISTED) return `只在 ${ids.length} 個場次`
  const labels = found.map(sessionShortLabel)
  const missing = ids.length - found.length
  return '只在 ' + labels.join('、') + (missing > 0 ? `（另 ${missing} 個場次已不存在）` : '')
}

/** 一題的摘要：{ typeLabel, required, appearText } */
export function sessionFieldSummary(field, sessions = []) {
  return {
    typeLabel: FIELD_TYPE_LABEL[field?.field_type] ?? (field?.field_type || ''),
    required: field?.required ?? true,
    appearText: appearText(field, sessions),
  }
}
