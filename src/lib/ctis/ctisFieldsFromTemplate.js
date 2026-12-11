// 職責：故事 C「依模板建立報名欄位」——從 CTIS 欄位清單產生要新增的動態報名欄位。
// 只挑「師父填（manual）」且活動還沒有同名欄位的欄；型別依 rule：
//   有允許清單 → radio（選項＝清單）；date → date；time → time；one（需填1）→ boolean；其他 → text。
// 新增後，把那幾欄的 mapping 改成 field 指向新欄位。

import { headerKey, normalizeHeader } from './ctisHeader'

const typeFromRule = rule => {
  if (Array.isArray(rule?.allowed) && rule.allowed.length > 0) return 'radio'
  if (rule?.format === 'date') return 'date'
  if (rule?.format === 'time') return 'time'
  if (rule?.format === 'one') return 'boolean'
  return 'text'
}

/** 哪些欄可以建立成報名欄位 */
export function candidateColumnsForFields(columns, existingFields = []) {
  const labels = new Set((existingFields || []).map(f => headerKey(f.field_label)))
  return (columns || []).filter(c => {
    if ((c.mapping?.kind ?? 'manual') !== 'manual') return false
    const { norm } = normalizeHeader(c.header)
    return !labels.has(norm) && !labels.has(headerKey(c.header))
  })
}

/**
 * 產生要新增的欄位
 * @param {Array} selectedColumns 使用者勾選的欄（candidateColumnsForFields 的子集）
 * @param {Array} existingFields 活動現有欄位（避免 field_key 重複、接續 sort_order）
 * @returns {Array<{field_key, field_label, field_type, options, required, sort_order, show_if, header}>}
 */
export function fieldsFromTemplate(selectedColumns, existingFields = []) {
  const usedKeys = new Set((existingFields || []).map(f => f.field_key))
  let order = Math.max(0, ...(existingFields || []).map(f => Number(f.sort_order) || 0))
  return (selectedColumns || []).map(c => {
    const label = normalizeHeader(c.header).norm || headerKey(c.header)
    let key = label, n = 2
    while (usedKeys.has(key)) key = `${label}_${n++}`
    usedKeys.add(key)
    const type = typeFromRule(c.rule)
    return {
      field_key: key,
      field_label: label,
      field_type: type,
      options: type === 'radio' ? [...c.rule.allowed] : [],
      required: !!c.rule?.required,
      sort_order: ++order,
      show_if: null,
      header: c.header,
    }
  })
}

/** 新欄位建好後，把對應的 CTIS 欄 mapping 改成指向新欄位 */
export function applyCreatedFields(columns, createdFields) {
  const byHeader = new Map((createdFields || []).map(f => [headerKey(f.header), f]))
  return (columns || []).map(c => {
    const f = byHeader.get(headerKey(c.header))
    if (!f) return c
    return { ...c, mapping: { kind: 'field', fieldKey: f.field_key } }
  })
}
