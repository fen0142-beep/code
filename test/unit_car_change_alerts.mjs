// 職責：排車頁「排車後報名異動提醒」計算邏輯（src/lib/carChangeAlerts.js）的單元測試（純函式，不連線 Supabase）
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import { computeCarChangeAlerts, describeDiffs } from '../src/lib/carChangeAlerts.js'
import { CAR_RELEVANT_KEY_LIST } from '../src/config/carRelevantKeys.js'

let pass = 0, fail = 0
function test(name, fn) {
  try {
    fn()
    pass++
    console.log('✅ ' + name)
  } catch (e) {
    fail++
    console.log('❌ ' + name)
    console.log('   ' + e.message)
  }
}

// ── 測試資料 ──
const SAVED = '2026-12-01T10:00:00+08:00'           // 去程大車存檔時間
const BEFORE = '2026-12-01T09:00:00+08:00'
const AFTER1 = '2026-12-02T09:00:00+08:00'
const AFTER2 = '2026-12-03T09:00:00+08:00'
const AFTER3 = '2026-12-04T09:00:00+08:00'

const base = { transport_up: '搭精舍車', transport_down: '搭精舍車', note_to_temple: '' }
const reg = (id, answers) => ({ registration_id: id, student_id: 's-' + id, answers })
const car = (id, direction, createdAt, members, extra = {}) => ({
  car_id: id, direction, service_date: null, time_slot: null, car_type: 'large', created_at: createdAt,
  car_members: members.map(m => ({ registration_id: m })), ...extra,
})
let seq = 0
const mod = (regId, changedAt, oldAnswers, extra = {}) => ({
  id: 'c' + (++seq), registration_id: regId, change_type: 'modified', changed_at: changedAt,
  old_answers: oldAnswers, car_acked_at: null, student_name: '學員' + regId, ...extra,
})
const cancel = (regId, changedAt, oldAnswers, extra = {}) => ({
  id: 'c' + (++seq), registration_id: regId, change_type: 'cancelled', changed_at: changedAt,
  old_answers: oldAnswers, car_acked_at: null, student_name: '取消者' + regId, ...extra,
})
const fields = [
  { field_key: 'transport_up', field_label: '去程交通方式' },
  { field_key: 'transport_down', field_label: '回程交通方式' },
]
const VIEW_UP = { direction: 'up', dateKey: null, timeSlot: null, isOtherDate: false }
const VIEW_DOWN = { direction: 'down', dateKey: null, timeSlot: null, isOtherDate: false }
const run = (p) => computeCarChangeAlerts({
  cars: [], otherDateCars: [], regs: [], changes: [], fields, relevantKeys: CAR_RELEVANT_KEY_LIST, view: VIEW_UP, event: null, ...p,
})

test('存檔前的異動 → 不提醒', () => {
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    regs: [reg('r1', { ...base, transport_up: '自行開車' })],
    changes: [mod('r1', BEFORE, base)],
  })
  assert.deepEqual(r.byReg, {})
})

test('存檔後改了交通欄位 → 提醒並列出差異（用欄位名稱）', () => {
  const c = mod('r1', AFTER1, base)
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    regs: [reg('r1', { ...base, transport_up: '自行開車' })],
    changes: [c],
  })
  assert.ok(r.byReg.r1)
  assert.deepEqual(r.byReg.r1.diffs, [{ key: 'transport_up', label: '去程交通方式', from: '搭精舍車', to: '自行開車' }])
  assert.deepEqual(r.byReg.r1.changeIds, [c.id])
  assert.equal(describeDiffs(r.byReg.r1.diffs), '去程交通方式 搭精舍車→自行開車')
})

test('改了又改回原樣 → 不提醒', () => {
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    regs: [reg('r1', { ...base })],
    changes: [
      mod('r1', AFTER1, base),
      mod('r1', AFTER2, { ...base, transport_up: '自行開車' }),
    ],
  })
  assert.deepEqual(r.byReg, {})
})

test('只改無關欄位 → 不提醒', () => {
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    regs: [reg('r1', { ...base, note_to_temple: '吃素' })],
    changes: [mod('r1', AFTER1, base)],
  })
  assert.deepEqual(r.byReg, {})
})

test('看去程時，只改回程欄位 → 去程不提醒、回程提醒', () => {
  const p = {
    cars: [car('A', 'up', SAVED, ['r1']), car('B', 'down', SAVED, ['r1'])],
    regs: [reg('r1', { ...base, transport_down: '自行開車' })],
    changes: [mod('r1', AFTER1, base)],
  }
  assert.deepEqual(run(p).byReg, {})
  assert.ok(run({ ...p, view: VIEW_DOWN }).byReg.r1)
})

test('已確認（car_acked_at 有值）→ 不提醒', () => {
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    regs: [reg('r1', { ...base, transport_up: '自行開車' })],
    changes: [mod('r1', AFTER1, base, { car_acked_at: AFTER2 })],
  })
  assert.deepEqual(r.byReg, {})
})

test('確認後又改 → 再次提醒（只比對確認後的變化）', () => {
  const later = mod('r1', AFTER3, { ...base, transport_up: '自行開車' })
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    regs: [reg('r1', { ...base, transport_up: '搭學員的車' })],
    changes: [mod('r1', AFTER1, base, { car_acked_at: AFTER2 }), later],
  })
  assert.ok(r.byReg.r1)
  assert.deepEqual(r.byReg.r1.diffs.map(d => [d.from, d.to]), [['自行開車', '搭學員的車']])
  assert.deepEqual(r.byReg.r1.changeIds, [later.id])
})

test('多筆異動取淨變化（最早一筆 old_answers 對目前答案）', () => {
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    regs: [reg('r1', { ...base, transport_up: '其他', plate_up: 'ABC-123' })],
    // getEventChanges 是新到舊排序，這裡故意亂序
    changes: [
      mod('r1', AFTER3, { ...base, transport_up: '自行開車', plate_up: 'XYZ-999' }),
      mod('r1', AFTER1, base),
      mod('r1', AFTER2, { ...base, transport_up: '自行開車' }),
    ],
  })
  assert.deepEqual(
    r.byReg.r1.diffs.map(d => [d.key, d.from, d.to]),
    [['plate_up', null, 'ABC-123'], ['transport_up', '搭精舍車', '其他']]
  )
  assert.equal(r.byReg.r1.changeIds.length, 3)
})

test('超過 3 項只列 3 項，其餘寫「等 N 項」；找不到標籤用鍵名', () => {
  const diffs = ['a', 'b', 'c', 'd'].map(k => ({ key: k, label: k, from: '1', to: '2' }))
  assert.equal(describeDiffs(diffs), 'a 1→2；b 1→2；c 1→2 等 4 項')
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    regs: [reg('r1', { ...base, carpool_up: '王小明' })],
    changes: [mod('r1', AFTER1, base)],
  })
  assert.equal(r.byReg.r1.diffs[0].label, 'carpool_up')
})

test('排車後取消且原本搭車 → 列入（大車／小車分辨）', () => {
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    changes: [
      cancel('x1', AFTER1, base),
      cancel('x2', AFTER1, { ...base, transport_up: '自行開車' }),
    ],
  })
  assert.deepEqual(r.cancelled.map(c => [c.registrationId, c.kind]), [['x1', 'large'], ['x2', 'small']])
  assert.equal(r.cancelled[0].name, '取消者x1')
})

test('取消但原本自行前往（其他交通）→ 不列', () => {
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    changes: [cancel('x1', AFTER1, { ...base, transport_up: '自行前往' })],
  })
  assert.deepEqual(r.cancelled, [])
})

test('存檔前取消、或取消已確認 → 不列', () => {
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    changes: [cancel('x1', BEFORE, base), cancel('x2', AFTER1, base, { car_acked_at: AFTER2 })],
  })
  assert.deepEqual(r.cancelled, [])
})

test('不同方向／日期 bucket 各用自己的存檔時間', () => {
  const multi = (id, dir, date, at, members) => car(id, dir, at, members, { service_date: date })
  const cars = [
    multi('U1', 'up', '2026-12-10', '2026-12-01T10:00:00+08:00', ['r1']),
    multi('U2', 'up', '2026-12-11', '2026-12-05T10:00:00+08:00', ['r2']),
    multi('D1', 'down', '2026-12-10', '2026-12-01T10:00:00+08:00', ['r1']),
  ]
  const attend1 = { attend_dates: ['2026-12-10'], is_lodging: false }
  const attend2 = { attend_dates: ['2026-12-11'], is_lodging: false }
  const regs = [
    reg('r1', { ...base, ...attend1, transport_up: '自行開車', transport_down: '自行開車' }),
    reg('r2', { ...base, ...attend2, transport_up: '自行開車' }),
  ]
  const changes = [
    mod('r1', AFTER1, { ...base, ...attend1 }),                 // 12/02：晚於 12/10 bucket 的 12/01 存檔
    mod('r2', AFTER1, { ...base, ...attend2 }),                 // 12/02：早於 12/11 bucket 的 12/05 存檔
    cancel('x1', AFTER2, { ...base, ...attend1 }),              // 12/03 取消，原本 12/10 搭大車
    cancel('x2', AFTER2, { ...base, ...attend2 }),              // 12/03 取消，但 12/11 bucket 12/05 才存檔
  ]
  const v = (direction, dateKey) => ({ direction, dateKey, timeSlot: null, isOtherDate: false })
  const d10 = run({ cars, regs, changes, view: v('up', '2026-12-10') })
  assert.deepEqual(Object.keys(d10.byReg), ['r1'])
  assert.deepEqual(d10.cancelled.map(c => c.registrationId), ['x1'])
  const d11 = run({ cars, regs, changes, view: v('up', '2026-12-11') })
  assert.deepEqual(d11.byReg, {})
  assert.deepEqual(d11.cancelled, [])
  const down10 = run({ cars, regs, changes, view: v('down', '2026-12-10') })
  assert.ok(down10.byReg.r1)
  assert.equal(down10.byReg.r1.diffs[0].key, 'transport_down')
})

test('其他日期分頁：只看其他日期車，取消者依掛單日期判斷是否屬於其他日期', () => {
  const event = { date_start: '2026-12-10', date_end: '2026-12-11' }
  const otherDateCars = [car('O1', 'up', SAVED, ['r1'], { car_type: 'small' })]
  const regs = [reg('r1', { ...base, stay_start: '2026-12-08', transport_up: '自行開車' })]
  const changes = [
    mod('r1', AFTER1, { ...base, stay_start: '2026-12-09', transport_up: '自行開車' }),
    cancel('x1', AFTER1, { ...base, stay_start: '2026-12-08' }),   // 原本歸其他日期
    cancel('x2', AFTER1, { ...base }),                            // 原本正常日期
  ]
  const r = run({
    cars: [car('A', 'up', SAVED, ['r9']), ...otherDateCars], // getCarArrangement 也會撈到其他日期車
    otherDateCars, regs, changes, event,
    view: { direction: 'up', dateKey: null, timeSlot: null, isOtherDate: true },
  })
  assert.deepEqual(r.byReg.r1.diffs.map(d => d.key), ['stay_start'])
  assert.deepEqual(r.cancelled.map(c => c.registrationId), ['x1'])
})

test('分時段欄位（slot_up_日期）列入比對', () => {
  const r = run({
    cars: [car('A', 'up', SAVED, ['r1'])],
    regs: [reg('r1', { ...base, 'slot_up_2026-12-10': '中午' })],
    changes: [mod('r1', AFTER1, { ...base, 'slot_up_2026-12-10': '上午' })],
  })
  assert.deepEqual(r.byReg.r1.diffs.map(d => [d.key, d.from, d.to]), [['slot_up_2026-12-10', '上午', '中午']])
})

test('目前 bucket 沒有任何存檔車輛 → 沒有提醒', () => {
  const r = run({ regs: [reg('r1', base)], changes: [mod('r1', AFTER1, { ...base, transport_up: '自行開車' }), cancel('x1', AFTER1, base)] })
  assert.deepEqual(r, { byReg: {}, cancelled: [] })
})

console.log('')
console.log('=== 排車後異動提醒：' + pass + ' 過、' + fail + ' 沒過 ===')
if (fail > 0) process.exitCode = 1
