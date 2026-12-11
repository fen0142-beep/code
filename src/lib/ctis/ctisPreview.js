// 職責：CTIS 匯出 ③ 預覽與匯出、需手動報名清單用的純邏輯（畫面只呼叫這裡，不自己算）。
// - 學編輸入整理與檢查（填學編、學員編輯視窗共用）
// - 紅／黃格的白話原因
// - 統計列、只看有問題的列
// - 需手動報名：原因、代報者、複製清單文字、同一人重複報名檢查
// - 匯出後要標成「CTIS已報名」的報名

import { RED } from './ctisValidate'
import { APPROVAL_STATUS } from '../approvalConstants'

const trimName = s => String(s ?? '').replace(/[\s　]+/g, '')
const isAStudentId = id => /^A/i.test(String(id || ''))

// ── 學編輸入 ─────────────────────────────────────────────────

/** 全形英數字、全形空白 → 半形 */
export function toHalfWidth(s) {
  return String(s ?? '')
    .replace(/[！-～]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/　/g, ' ')
}

/**
 * 整理 CTIS 學編輸入：全形轉半形、去頭尾空白、轉大寫；含中文或中間有空白 → 擋下
 * @returns {{ value:string, error:string|null }} value 是整理後的學編（有錯時仍回整理後的字，方便顯示）
 */
export function normalizeCtisIdInput(raw) {
  const value = toHalfWidth(raw).trim().toUpperCase()
  if (!value) return { value, error: '請填入 CTIS 學編。' }
  if (/[⺀-鿿豈-﫿]/.test(value)) return { value, error: 'CTIS 學編不能有中文字，請再檢查一次。' }
  if (/\s/.test(value)) return { value, error: 'CTIS 學編中間不能有空白，請再檢查一次。' }
  if (!/^[A-Z0-9-]+$/.test(value)) return { value, error: 'CTIS 學編只能有英文字母和數字，請再檢查一次。' }
  return { value, error: null }
}

/** 兩個姓名是否不同（忽略空白） */
export function namesDiffer(a, b) {
  return trimName(a) !== trimName(b)
}

// ── 紅／黃格原因 ──────────────────────────────────────────────

const shortHeader = h => String(h ?? '').replace(/\d+$/, '')
const fmtValueOf = format => ({
  date: '日期，格式像 2027-01-15',
  time: '時間，格式像 09:30',
})[format]

/**
 * 一格的白話原因（紅色優先）；buildCtisRows → validateCtisRows 之後的 cell
 * @param {{reasons?:string[], level?:string}} cell
 * @param {{header:string, rule?:object}} col
 * @returns {string[]}
 */
export function cellReasonTexts(cell, col) {
  const header = col?.header || '這一欄'
  const rule = col?.rule || {}
  return (cell?.reasons || []).map(r => {
    switch (r) {
      case RED.REQUIRED: return `${header}是必填，不能空白`
      case RED.REQUIRED_IF: return rule.requiredIf
        ? `${shortHeader(rule.requiredIf.header)}是${rule.requiredIf.value}，${header}必填`
        : `${header}依條件必填，不能空白`
      case RED.DATE: return `${header}要填${fmtValueOf('date')}`
      case RED.TIME: return `${header}要填${fmtValueOf('time')}`
      case RED.RIDE_INFO: return `${header}格式要像「2027-01-15大車/2027-01-15小車」；只有去程寫「2027-01-15大車/」，只有回程寫「/2027-01-15大車」`
      case RED.ONE: return `${header}只能填 1 或留空白`
      case RED.NUMBER: return `${header}只能填數字`
      case RED.ALLOWED: return `${header}只能填：${(rule.allowed || []).join('、')}`
      default: return r
    }
  })
}

// ── 統計列 ───────────────────────────────────────────────────

/** 統計列：可匯出 N 人、紅色 N 格、黃色 N 格、需手動報名 N 人 */
export function previewSummary(validatedRows, manualRows) {
  let red = 0, yellow = 0
  for (const r of validatedRows || []) {
    for (const c of r.cells || []) {
      if (c.level === 'red') red++
      else if (c.level === 'yellow') yellow++
    }
  }
  return { exportable: (validatedRows || []).length, red, yellow, manual: (manualRows || []).length }
}

/** 只看有問題的列（有紅或黃） */
export function filterProblemRows(rows, onlyProblems) {
  return onlyProblems ? (rows || []).filter(r => r.level) : (rows || [])
}

// ── 需手動報名 ────────────────────────────────────────────────

/** 需手動報名的原因 */
export function manualReason(row) {
  if (row?.isGuest) return '親友，還沒有 CTIS 學編'
  if (isAStudentId(row?.registration?.student_id)) return 'A 開頭學員（非在籍），還沒有 CTIS 學編'
  return '沒有 CTIS 學編'
}

/** 代報者顯示：先用報名時記下的代報者姓名，沒有就從本活動的報名找，再沒有就顯示學員編號 */
export function hostLabel(row, registrations = []) {
  if (!row?.isGuest) return ''
  if (row.hostName) return row.hostName
  const id = row.hostStudentId
  if (!id) return ''
  const reg = (registrations || []).find(r => r.student_id === id)
  return reg?.students?.name || id
}

/** 複製清單：一人一行（姓名、電話、代報者、原因，用全形空白隔開） */
export function manualListText(rows, registrations = []) {
  return (rows || []).map(r => {
    const host = hostLabel(r, registrations)
    return [
      r.name || '（沒有姓名）',
      r.phone || '（沒有電話）',
      host ? `代報：${host}` : '',
      manualReason(r),
    ].filter(Boolean).join('　')
  }).join('\n')
}

/**
 * 親友要填的學編，在本活動是否已經有「自己的報名」（同一人一場只能報一次）
 * 自己的報名＝學員編號就是這個學編，或 A 開頭學員登記的 CTIS 學編就是這個學編
 */
export function guestCtisIdConflict(ctisId, registrations, selfRegId) {
  const id = String(ctisId ?? '').trim().toUpperCase()
  if (!id) return null
  return (registrations || []).find(r => r.registration_id !== selfRegId && r.student_id && (
    String(r.student_id).toUpperCase() === id
    || String(r.students?.ctis_student_id ?? '').toUpperCase() === id
  )) || null
}

// ── 匯出後 ───────────────────────────────────────────────────

/** 匯出後要標成「CTIS已報名」的報名：狀態還是「已報名」（或沒填）的人；已核准、未核准、已是 CTIS已報名 的不動 */
export function regIdsToMarkCtisRegistered(rows) {
  return (rows || [])
    .filter(r => {
      const s = r.registration?.approval_status
      return !s || s === APPROVAL_STATUS.REGISTERED
    })
    .map(r => r.regId)
}
