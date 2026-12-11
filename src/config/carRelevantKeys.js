// 排車相關的報名欄位（answers 的鍵）
// 用途：排車頁「排車後異動提醒」只比對這些欄位；改了其他欄位（例如備註、發心組別）不提醒。
// 來源：排車頁與 helper 實際讀取的鍵（carrangeHelpers.js、carSlotHelpers.js、otherDateHelpers.js、
// attendDateHelpers.js、checkinHelpers.js 的 isOtherTransport）＋ defaultEventTemplates.js 的欄位慣例。
// 分院如果自己加了會影響排車的欄位，把鍵名加在下面即可。

export const CAR_RELEVANT_KEYS = [
  // 交通方式：isLargeCar／isSmallCar／isOtherTransport 依此分大車、小車、其他交通
  'transport_up',
  'transport_down',
  // 共乘者（司機學員姓名）：computeSmallGroups 用來把乘客配到司機的小車
  'carpool_up',
  'carpool_down',
  // 車牌號碼：computeSmallGroups 依車牌把同一台車的多位司機併成一組
  'plate_up',
  'plate_down',
  // 多日回山：參加日期（resolveAttendSlots／isInSlot 決定排在哪幾天的車）
  'attend_dates',
  // 多日回山：是否掛單（新版 is_lodging、回山模板舊版 stay_overnight；決定每天來回或頭尾兩趟）
  'is_lodging',
  'stay_overnight',
  // 掛單開始／結束日期：resolveOtherDateSlots 判斷是否歸到「其他日期」分頁
  'stay_start',
  'stay_end',
]

// 分時段活動（multi_slot_transport）的時段欄位：slot_up_YYYY-MM-DD／slot_down_YYYY-MM-DD
// （resolveSlotBasedAttendSlots 決定排在哪一天、哪個時段的車）
export const CAR_RELEVANT_KEY_PATTERNS = [
  /^slot_(up|down)_\d{4}-\d{2}-\d{2}$/,
]

// 註：系統內建模板與程式都沒有「上車地點」欄位；若分院自己新增了，請把它的鍵名加進 CAR_RELEVANT_KEYS。

// 給 computeCarChangeAlerts 用的完整清單（字串＝完全相同的鍵，RegExp＝符合樣式的鍵）
export const CAR_RELEVANT_KEY_LIST = [...CAR_RELEVANT_KEYS, ...CAR_RELEVANT_KEY_PATTERNS]
