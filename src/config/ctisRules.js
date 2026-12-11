// 職責：CTIS 批次匯入 Excel 匯出的設定值（分院要調整只改這一檔）。
// 內容：內建欄名規則表、各餐預設時間、複姓清單、交通選項關鍵字、身分別預設對照。
// mapping 格式見 docs/CTIS匯出/CTIS匯出_技術規格.md §3.1。

// 學員編號欄的欄名（親友 CTIS 學編也用這個 norm_header 存在手改格）
export const CTIS_ID_HEADER = '學員編號'
export const CTIS_NAME_HEADER = '姓名'

// 各餐預設時間（每場活動可在「活動時間設定」改）
export const DEFAULT_MEAL_TIMES = { breakfast: '06:00', lunch: '11:30', dinner: '17:30' }

// 欄名（去日期後）→ 哪一餐
export const MEAL_HEADERS = { 早齋: 'breakfast', 午齋: 'lunch', 藥石: 'dinner' }

// 複姓清單（拆姓名用；不在清單內的一律取第一個字當姓）
export const COMPOUND_SURNAMES = [
  '歐陽', '司馬', '上官', '諸葛', '東方', '皇甫', '尉遲', '公孫', '慕容', '長孫',
  '宇文', '司徒', '令狐', '夏侯', '軒轅', '端木', '西門', '南宮', '鍾離', '呼延',
  '万俟', '澹臺', '澹台', '公羊', '太史', '申屠', '赫連', '濮陽', '淳于', '單于',
  '張簡', '范姜', '張廖', '簡廖', '周黃', '劉張', '陳吳', '江謝',
]

// 交通選項關鍵字（大車／小車的判斷沿用 carrangeHelpers；這裡只補 carrangeHelpers 沒有的情況）
export const TRANSPORT_KEYWORDS = {
  // 答案含這些字 → 算小車（例：「搭精舍小車」，carrangeHelpers 會因為含「精舍」當成大車，要先攔下）
  shuttleSmall: ['精舍小車'],
}
// 搭車資訊裡的大車／小車字樣
export const TRANSPORT_LABELS = { large: '大車', small: '小車' }

// 身分別預設對照：報名答案 → CTIS 身分別；不在表內的一律對成 IDENTITY_FALLBACK
export const IDENTITY_OPTION_MAP = { 義工: '義工', 法師: '法師' }
export const IDENTITY_FALLBACK = '信眾'
export const VOLUNTEER_VALUE = '義工'

// 內建欄名規則表（第一次見到的欄位怎麼建議；比對的是去掉日期前綴後的欄名）
// 特殊 mapping（需要看活動欄位才能決定）用 special 標示，由 ctisSuggest.js 處理
export const HEADER_RULES = {
  No:       { kind: 'student', source: 'seq' },
  學員編號: { kind: 'student', source: 'student_id' },
  姓名:     { kind: 'student', source: 'name' },
  姓:       { kind: 'student', source: 'surname' },
  名:       { kind: 'student', source: 'given_name' },
  法名:     { kind: 'blank' },
  身分別1:  { special: 'identity' },
  欲發心組別: { special: 'volunteer_group' },
  護持起日: { kind: 'calc', calc: 'serve_start_date' },
  護持起時: { kind: 'calc', calc: 'serve_start_time' },
  護持迄日: { kind: 'calc', calc: 'serve_end_date' },
  護持迄時: { kind: 'calc', calc: 'serve_end_time' },
  出發日:   { kind: 'calc', calc: 'depart_date' },
  出發時:   { kind: 'calc', calc: 'depart_time' },
  抵寺日:   { kind: 'calc', calc: 'arrive_date' },
  抵寺時:   { kind: 'calc', calc: 'arrive_time' },
  離寺日:   { kind: 'calc', calc: 'leave_date' },
  離寺時:   { kind: 'calc', calc: 'leave_time' },
  掛單日:   { special: 'stay_start' },
  退單日:   { special: 'stay_end' },
  搭車:     { kind: 'calc', calc: 'ride' },
  搭車資訊: { kind: 'calc', calc: 'ride_info' },
  需要停車證: { kind: 'calc', calc: 'parking' },
  車牌號碼: { kind: 'calc', calc: 'plate' },
  早齋:     { kind: 'calc', calc: 'meal', meal: 'breakfast' },
  午齋:     { kind: 'calc', calc: 'meal', meal: 'lunch' },
  藥石:     { kind: 'calc', calc: 'meal', meal: 'dinner' },
}

// 掛單日／退單日：只有「是否掛單」為是才填
export const LODGING_FIELD_KEYS = ['is_lodging', 'stay_overnight']
export const STAY_FIELD_KEYS = ['stay_start', 'stay_end']

// 活動時間設定的預設值（time_settings）
export function defaultTimeSettings() {
  return {
    meals: { ...DEFAULT_MEAL_TIMES },
    shuttle: { depart_date: '', depart_time: '', arrive_date: '', arrive_time: '', leave_date: '', leave_time: '' },
    default: { arrive_date: '', arrive_time: '', leave_date: '', leave_time: '' },
  }
}
