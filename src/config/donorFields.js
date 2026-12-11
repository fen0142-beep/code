// 功德主欄位預設值：精舍法會版預設欄位、回山版預設欄位與不可刪除的系統欄位

// 精舍法會預設欄位（跟 migration 的 backfill 用同一組 key/label/順序）
export const TEMPLE_DEFAULT_DONOR_FIELDS = [
  { field_key: 'donor_item', field_label: '功德項目' },
  { field_key: 'seat',       field_label: '座位' },
  { field_key: 'corsage',    field_label: '胸花' },
  { field_key: 'offering',   field_label: '供具' },
  { field_key: 'donor_note', field_label: '備註' },
]

// 回山活動預設欄位
export const MOUNTAIN_DEFAULT_DONOR_FIELDS = [
  { field_key: 'photo_wave', field_label: '合影波次' },
  { field_key: 'donor_note', field_label: '備註' },
]

// 回山版不可刪除（可改名、可排序）的欄位
export const MOUNTAIN_SYSTEM_KEYS = ['photo_wave', 'donor_note']
