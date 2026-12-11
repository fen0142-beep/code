// CTIS 匯出 ②：活動時間設定——各餐時間、精舍車時間、其他人預設時間。
// 只負責輸入；預設值與日期帶入由上層用 withEventDates（src/lib/ctis/ctisTimes.js）補好再傳進來。
// 精舍車或其他人預設有空白時，上方顯示黃色提醒（判斷用 missingTimeSettings）。
import { missingTimeSettings, MISSING_TIME_MSG } from '../../lib/ctis/ctisTimes'

const inputCls = 'border border-gray-300 rounded-lg px-2 py-1.5 text-base bg-white'

function DateTimeInput({ label, date, time, onDate, onTime }) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-base text-gray-700 w-24 shrink-0">{label}</span>
      <input type="date" className={inputCls} value={date || ''} onChange={e => onDate(e.target.value)} />
      <input type="time" className={inputCls} value={time || ''} onChange={e => onTime(e.target.value)} />
    </div>
  )
}

function Block({ title, desc, children }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <h3 className="font-bold text-gray-800 text-lg">{title}</h3>
      <p className="text-sm text-gray-500 mt-1 mb-4">{desc}</p>
      <div className="space-y-3">{children}</div>
    </div>
  )
}

export default function CtisTimeSettings({ value, onChange }) {
  const set = (group, key, v) => onChange({ ...value, [group]: { ...value[group], [key]: v } })
  const pair = (group, prefix, label) => (
    <DateTimeInput
      label={label}
      date={value[group][`${prefix}_date`]}
      time={value[group][`${prefix}_time`]}
      onDate={v => set(group, `${prefix}_date`, v)}
      onTime={v => set(group, `${prefix}_time`, v)}
    />
  )

  const missing = missingTimeSettings(value)

  return (
    <div className="space-y-6">
      {missing.length > 0 && (
        <div className="bg-yellow-50 border border-yellow-300 rounded-xl px-4 py-3 text-base text-yellow-900">
          <p className="font-medium">⚠️ {MISSING_TIME_MSG}</p>
          <p className="mt-1">目前空白：{missing.join('、')}</p>
        </div>
      )}
      <Block
        title="🍚 各餐時間"
        desc="用來判斷每個人有沒有用齋：這一餐的時間落在他抵寺到離寺之間，用齋欄就會填 1。"
      >
        {[['breakfast', '早齋'], ['lunch', '午齋'], ['dinner', '藥石']].map(([k, label]) => (
          <div key={k} className="flex items-center gap-2">
            <span className="text-base text-gray-700 w-24 shrink-0">{label}</span>
            <input type="time" className={inputCls} value={value.meals[k] || ''} onChange={e => set('meals', k, e.target.value)} />
          </div>
        ))}
      </Block>

      <Block
        title="🚌 精舍車"
        desc="搭精舍車（含精舍小車）的人，沒有自己填到達／離開時間的話，會用這裡的時間。去程、回程分開看：例如只有去程搭精舍車，抵寺用這裡、離寺用下面「其他人」的時間。"
      >
        {pair('shuttle', 'depart', '出發')}
        {pair('shuttle', 'arrive', '抵寺')}
        {pair('shuttle', 'leave', '離寺')}
      </Block>

      <Block
        title="🚗 其他人預設"
        desc="沒有填到達時間的信眾，會用這裡的時間（例如搭學員的車、自行開車、沒有填交通方式的人）。有自己填到達／離開時間的人，一律用他自己填的。"
      >
        {pair('default', 'arrive', '抵寺')}
        {pair('default', 'leave', '離寺')}
      </Block>

      <p className="text-sm text-gray-500">日期一開始會先帶入活動的開始日、結束日，可以自己改。改完記得按上方「儲存設定」。</p>
    </div>
  )
}
