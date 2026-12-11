// 職責單一：學員編號的純函式（民國年、非在籍學員自動編號、輸入值正規化）；不碰資料庫

// 依台北時間（UTC+8，台灣無日光節約）算民國年＝西元年 − 1911
export function rocYearTaipei(date = new Date()) {
  const taipei = new Date(date.getTime() + 8 * 60 * 60 * 1000)
  return taipei.getUTCFullYear() - 1911
}

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// 從既有編號中找出「前綴＋民國年＋數字」的最大流水號＋1；流水號至少 3 碼補零，超過 999 自動變長
// 例：existingIds=['A115006'], prefix='A', rocYear=115 → 'A115007'
export function nextSelfId(existingIds, prefix, rocYear) {
  const head = `${prefix}${rocYear}`
  const re = new RegExp(`^${escapeRe(head)}(\\d+)$`)
  let max = 0
  for (const id of existingIds ?? []) {
    const m = String(id ?? '').match(re)
    if (!m) continue
    const n = Number(m[1])
    if (Number.isFinite(n) && n > max) max = n
  }
  return head + String(max + 1).padStart(3, '0')
}

// 報名 QR（訪客小卡、報到單）內容是 registration_id（UUID，含連字號），不能套 normalizeStudentId
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// 刷卡／掃描／手動輸入的值：UUID（報名 QR）原樣保留（只去頭尾空白、轉小寫），其餘當學員編號 normalize
export function normalizeScanInput(raw) {
  const t = String(raw ?? '').trim()
  return UUID_RE.test(t) ? t.toLowerCase() : normalizeStudentId(t)
}

// 正規化使用者輸入／掃描到的學員編號：去頭尾空白、全形英數轉半形、英文轉大寫、只保留 A–Z 與 0–9
// 例：' a115001 ' → 'A115001'；'Ａ１１５００１' → 'A115001'；'115-005-662' → '115005662'
export function normalizeStudentId(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}
