// 職責：每一個 CTIS 欄位建議怎麼對應（mapping）。
// 順序：① 全系統記憶（ctis_column_memory）② 內建規則（src/config/ctisRules.js）
//       ③ 欄名與某動態欄位的 label 相同 ④ 說明是「需填1」→ 有報名就 1 ⑤ 都沒有 → 師父填（manual）

import { normalizeHeader, headerKey } from './ctisHeader'
import {
  HEADER_RULES, IDENTITY_OPTION_MAP, IDENTITY_FALLBACK,
} from '../../config/ctisRules'

const findField = (fields, key) => (fields || []).find(f => f.field_key === key)

/** 身分別：依報名欄位的選項產生 optionMap（義工→義工、法師→法師、其他→信眾） */
export function buildIdentityOptionMap(field) {
  const map = {}
  for (const opt of field?.options || []) {
    const label = typeof opt === 'string' ? opt : (opt?.label ?? opt?.value ?? '')
    if (!label) continue
    const hit = Object.keys(IDENTITY_OPTION_MAP).find(k => label.includes(k))
    map[label] = hit ? IDENTITY_OPTION_MAP[hit] : IDENTITY_FALLBACK
  }
  return map
}

function specialMapping(special, fields) {
  if (special === 'identity') {
    const f = findField(fields, 'identity') || (fields || []).find(x => (x.field_label || '').includes('身分別'))
    return f ? { kind: 'field', fieldKey: f.field_key, optionMap: buildIdentityOptionMap(f) } : null
  }
  if (special === 'volunteer_group') {
    const f = findField(fields, 'volunteer_group') || (fields || []).find(x => (x.field_label || '').includes('發心組別'))
    return f ? { kind: 'field', fieldKey: f.field_key } : null
  }
  if (special === 'stay_start' || special === 'stay_end') {
    return findField(fields, special) ? { kind: 'field', fieldKey: special } : null
  }
  return null
}

/**
 * 建議一欄的 mapping
 * @param {{header:string, rule?:object}} column
 * @param {{ memory?: Record<string,object>|Array<{norm_header,mapping}>, fields?: Array, event?: object }} ctx
 * @returns {{ mapping:object, source:'memory'|'rule'|'label'|'attend'|'default' }}
 */
export function suggestMapping(column, { memory = {}, fields = [], event = {} } = {}) {
  const { norm } = normalizeHeader(column.header, event)
  const mem = Array.isArray(memory)
    ? Object.fromEntries(memory.map(m => [m.norm_header, m.mapping]))
    : memory
  if (mem[norm]) return { mapping: mem[norm], source: 'memory' }

  const builtIn = HEADER_RULES[norm]
  if (builtIn) {
    if (!builtIn.special) return { mapping: { ...builtIn }, source: 'rule' }
    const m = specialMapping(builtIn.special, fields)
    if (m) return { mapping: m, source: 'rule' }
  }

  const sameLabel = (fields || []).find(f => headerKey(f.field_label) === norm || headerKey(f.field_label) === headerKey(column.header))
  if (sameLabel) return { mapping: { kind: 'field', fieldKey: sameLabel.field_key }, source: 'label' }

  if (column.rule?.format === 'one') return { mapping: { kind: 'calc', calc: 'attend_all' }, source: 'attend' }

  return { mapping: { kind: 'manual' }, source: 'default' }
}

/** 整張模板一起建議；已經有 mapping 的欄位保留不動 */
export function suggestAllMappings(columns, ctx = {}) {
  return (columns || []).map(c => {
    if (c.mapping) return c
    const { mapping, source } = suggestMapping(c, ctx)
    return { ...c, mapping, suggestSource: source }
  })
}

// ── 第 3 批：「已手動調整」小標、「有回答就填 1」 ──────────────────

const cleanObj = v => {
  if (Array.isArray(v)) return v.map(cleanObj)
  if (v && typeof v === 'object') {
    return Object.keys(v).sort().reduce((o, k) => {
      if (v[k] !== undefined) o[k] = cleanObj(v[k])
      return o
    }, {})
  }
  return v
}

/** 兩個 mapping 是否完全一樣（不管屬性順序；值為 undefined 的屬性當作沒有） */
export function sameMapping(a, b) {
  return JSON.stringify(cleanObj(a || null)) === JSON.stringify(cleanObj(b || null))
}

/**
 * 改了一欄的 mapping 之後：跟系統建議完全一樣 → 不算手動調整，小標恢復原本的來源；不一樣 → 已手動調整
 * @param {{header:string, rule?:object}} column
 * @param {object} mapping 新的 mapping
 * @param {object} ctx 同 suggestMapping
 */
export function withEditedFlag(column, mapping, ctx = {}) {
  const { mapping: _m, suggestSource: _s, edited: _e, ...rest } = column || {}
  const suggestion = suggestMapping(rest, ctx)
  if (sameMapping(mapping, suggestion.mapping)) return { ...rest, mapping, suggestSource: suggestion.source, edited: false }
  return { ...rest, mapping, suggestSource: column?.suggestSource, edited: true }
}

/** 「有回答就填 1」只適用山上說明是「需填1」的欄 */
export const allowsOneIfAnswered = column => column?.rule?.format === 'one'

/** 不是「需填1」的欄卻勾著「有回答就填 1」→ 自動取消（其他內容不動） */
export function dropInvalidOneIfAnswered(columns) {
  return (columns || []).map(c => {
    if (!c?.mapping?.oneIfAnswered || allowsOneIfAnswered(c)) return c
    const { oneIfAnswered: _o, ...mapping } = c.mapping
    return { ...c, mapping }
  })
}
