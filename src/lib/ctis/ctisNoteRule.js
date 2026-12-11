// 職責：把 CTIS 模板「備註說明」那一列的文字，解析成檢查規則 rule。
// rule = { required, allowed: string[], format: 'date'|'time'|'one'|'number'|'ride_info'|'text', requiredIf: { header, value }|null }
// 說明文字格式不固定，這裡用關鍵字判斷；解析不出來的一律當「選填、文字」，不會亂擋。

const COND_RE = /([^\s，,。；;：:（）()]+?)\s*(?:為|=|＝|是|填)\s*[「『"']?([^\s「」『』"'，,。；;時者]+)[」』"']?\s*(?:時|者|的話)\s*(?:為)?\s*(?:必填|需填寫|需填|必須填寫|必須填|要填)/

const SPLIT_RE = /\s*[\/／、|｜]\s*/
const LIST_RE = /[一-龥A-Za-z0-9]{1,6}(?:\s*[\/／、|｜]\s*[一-龥A-Za-z0-9]{1,6})+/g

function emptyRule() {
  return { required: false, allowed: [], format: 'text', requiredIf: null }
}

// 搭車資訊的說明（例：可接受格式: 去程/回程、僅去:去/、僅回:/回）：專用格式，「去程/回程」不是選項
const RIDE_INFO_RE = /去程\s*[\/／]\s*回程|僅去\s*[:：]?\s*去\s*[\/／]|僅回\s*[:：]?\s*[\/／]\s*回/

function detectFormat(text) {
  if (RIDE_INFO_RE.test(text)) return 'ride_info'
  if (/(?:需|請|只能|僅能|必須)?\s*(?:填|打|輸入)\s*[「"']?\s*1\b|填入?\s*[「"']?1[」"']?|^\s*1\s*$/.test(text)) return 'one'
  if (/HH\s*[:：]\s*MM|hh\s*[:：]\s*mm|時間格式|\d{1,2}\s*[:：]\s*\d{2}(?!\s*[\/-])/.test(text)) return 'time'
  if (/YYYY|yyyy|日期格式|\d{4}\s*[\/-]\s*\d{1,2}\s*[\/-]\s*\d{1,2}|年\s*[\/-]?\s*月\s*[\/-]?\s*日/.test(text)) return 'date'
  if (/數字|阿拉伯數字/.test(text)) return 'number'
  if (/時間/.test(text)) return 'time'
  if (/日期/.test(text)) return 'date'
  return 'text'
}

function detectAllowed(text) {
  // 先去掉日期／時間樣式，避免 2027/01/15、HH/MM 被當成選項
  const cleaned = text
    .replace(/\d{2,4}\s*[\/-]\s*\d{1,2}(?:\s*[\/-]\s*\d{1,2})?/g, ' ')
    .replace(/YYYY|MM|DD|HH|yyyy|mm|dd|hh/g, ' ')
  const lists = cleaned.match(LIST_RE) || []
  for (const list of lists) {
    const items = [...new Set(list.split(SPLIT_RE).map(s => s.trim()).filter(Boolean))]
    if (items.length >= 2 && items.every(s => !/^\d+$/.test(s))) return items
  }
  return []
}

/**
 * 解析一欄的說明文字
 * @param {string} note 例：'必填；法師/信眾/義工'、'身分別1為義工時必填，日期格式 YYYY-MM-DD'、'需填1'
 * @returns {{required:boolean, allowed:string[], format:string, requiredIf:{header:string,value:string}|null}}
 */
export function parseNoteRule(note) {
  const text = String(note ?? '').replace(/\s+/g, ' ').trim()
  const rule = emptyRule()
  if (!text) return rule

  const cond = COND_RE.exec(text)
  let rest = text
  if (cond) {
    rule.requiredIf = { header: cond[1].trim(), value: cond[2].trim() }
    rest = text.replace(cond[0], ' ')
  }
  rule.required = !rule.requiredIf && /(?<!非)(?<!不)必填|必須填寫|一定要填/.test(rest)
  rule.format = detectFormat(rest)
  rule.allowed = rule.format === 'one' || rule.format === 'ride_info' ? [] : detectAllowed(rest.replace(/必填|選填|非必填/g, ' '))
  return rule
}

/**
 * 每一欄用說明文字重新算檢查規則（解析規則修正後，舊活動存的 rule 也跟著更新；不改資料庫）
 * note 沒有（空白）時保留原本的 rule；不改到傳入的物件
 * @param {Array<{header:string, note?:string, rule?:object}>} columns
 */
export function refreshColumnRules(columns) {
  if (!Array.isArray(columns)) return columns
  return columns.map(c => {
    if (!c || typeof c !== 'object') return c
    const note = String(c.note ?? '').trim()
    return note ? { ...c, rule: parseNoteRule(c.note) } : c
  })
}
