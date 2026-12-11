// 報名題目的題型。存進資料庫的類型代碼（radio、boolean…）不變，這裡只管畫面上的白話名稱。
export const FIELD_TYPES = [
  'radio', 'checkbox', 'boolean', 'text', 'plate', 'datetime', 'date', 'time',
]

// 題型白話名稱（目前只有報名題目編輯畫面使用）
export const FIELD_TYPE_LABEL = {
  radio:    '單選',
  checkbox: '複選',
  boolean:  '打勾',
  text:     '填文字',
  plate:    '車牌號碼',
  datetime: '日期＋時間',
  date:     '日期',
  time:     '時間',
}

// 題型按鈕（依畫面上的排列順序）：label＝按鈕名稱、hint＝按鈕下方的小例子
export const FIELD_TYPE_CHOICES = [
  { type: 'radio',    label: '單選',       hint: '選一個' },
  { type: 'checkbox', label: '複選',       hint: '可選多個' },
  { type: 'boolean',  label: '打勾',       hint: '例：是否掛單' },
  { type: 'text',     label: '填文字',     hint: '例：備註' },
  { type: 'plate',    label: '車牌號碼',   hint: '自動轉大寫' },
  { type: 'date',     label: '日期',       hint: '' },
  { type: 'time',     label: '時間',       hint: '' },
  { type: 'datetime', label: '日期＋時間', hint: '' },
]
