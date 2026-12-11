// 排車系統（大車／小車／其他日期／override）
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase } from './client'

// ─── 排車系統（後台）────────────────────────────────────────

/**
 * 取得活動所有報名紀錄（含學員班別，排除訪客），供排車用
 */
export async function getEventRegistrationsDetail(eventId) {
  const { data, error } = await supabase
    .from('registrations')
    .select(`
      registration_id,
      student_id,
      host_student_id,
      answers,
      is_driver,
      registered_at,
      updated_at,
      pre_depart_override,
      late_return_override,
      dormitory_room,
      approval_status,
      students!student_id ( name, student_classes(class_name, group_name) )
    `)
    .eq('event_id', eventId)
    .order('registered_at', { ascending: true })

  if (error) return { registrations: [], error: error.message }
  return { registrations: data || [], error: null }
}

/**
 * 取得活動的排班結果（大車 + 小車，含成員、領隊、法師）
 * @param {string} eventId
 * @param {'up'|'down'|null} direction 方向，傳 null 取全部（向後相容）
 * @param {string|null|undefined} serviceDate 多日排車用：指定日期只取該日；傳 null 明確取「無日期」（單日活動）；
 *   不傳（undefined）＝不篩選日期，取全部日期（多日排車 load() 一次撈全部再依日期分組用）
 * @param {string|null|undefined} timeSlot 分時段排車用：指定時段只取該時段；傳 null 明確取「無時段」（非分時段活動）；
 *   不傳（undefined）＝不篩選時段，取全部時段
 */
export async function getCarArrangement(eventId, direction = null, serviceDate = undefined, timeSlot = undefined) {
  let query = supabase
    .from('car_assignments')
    .select(`
      car_id, car_name, seats, car_type, note, access_token, sort_order, direction, service_date, time_slot, pre_depart, late_return, notice_text, created_at,
      car_members ( registration_id ),
      car_leaders ( registration_id ),
      car_monks ( id, monk_id, checked_in_at )
    `)
    .eq('event_id', eventId)

  if (direction) query = query.eq('direction', direction)
  if (serviceDate !== undefined) {
    query = serviceDate === null ? query.is('service_date', null) : query.eq('service_date', serviceDate)
  }
  if (timeSlot !== undefined) {
    query = timeSlot === null ? query.is('time_slot', null) : query.eq('time_slot', timeSlot)
  }

  const { data, error } = await query.order('sort_order', { ascending: true })

  if (error) return { cars: [], error: error.message }
  return { cars: data || [], error: null }
}

/**
 * 儲存排班結果（大車 + 小車，全量取代「指定方向」的車輛）
 * @param {string} eventId
 * @param {Array} largeCars   大車陣列（含 preDepart 旗標）
 * @param {Array} smallGroups 小車群組（finalSmallGroups，含 key=司機 reg_id、allMembers）
 * @param {'up'|'down'} direction 預設 'down'
 * @param {{ [groupKey]: string[] }} smallCarMonks  小車法師：{ groupKey → [monkId, ...] }
 * @param {{ [groupKey]: boolean }}  smallPreDeparts 小車提前出發：{ groupKey → true }
 * @param {{ [groupKey]: boolean }}  smallLateReturns 小車延後回程：{ groupKey → true }
 * @param {string|null} serviceDate 多日排車用：這批車服務的日期；單日活動傳 null（沿用舊行為）
 * @param {string|null} timeSlot 分時段排車用：這批車服務的時段；非分時段活動傳 null（沿用舊行為）
 */
export async function saveCarArrangement(eventId, largeCars, smallGroups = [], direction = 'down', smallCarMonks = {}, smallPreDeparts = {}, smallLateReturns = {}, serviceDate = null, timeSlot = null) {
  // 只刪除此活動「指定方向＋指定日期＋指定時段」的車輛（CASCADE 刪 car_members、car_leaders、car_monks）
  // 注意：其他方向／其他日期／其他時段的排車不能動
  let delQuery = supabase
    .from('car_assignments')
    .delete()
    .eq('event_id', eventId)
    .eq('direction', direction)
  delQuery = serviceDate === null ? delQuery.is('service_date', null) : delQuery.eq('service_date', serviceDate)
  delQuery = timeSlot === null ? delQuery.is('time_slot', null) : delQuery.eq('time_slot', timeSlot)
  const { error: delErr } = await delQuery

  if (delErr) return { success: false, error: delErr.message }
  if (largeCars.length === 0 && smallGroups.length === 0) return { success: true, error: null }

  // 組合所有車輛列
  const carRows = [
    ...largeCars.map((c, i) => ({
      event_id:   eventId,
      car_name:   c.car_name,
      seats:      c.seats,
      car_type:   'large',
      direction,
      service_date: serviceDate,
      time_slot:  timeSlot,
      note:       c.note || null,
      pre_depart: c.preDepart || false,
      late_return: false,  // 大車不適用延後回程（當天接送）
      sort_order: i,
    })),
    ...smallGroups.map((g, i) => ({
      event_id:   eventId,
      car_name:   `小車 ${i + 1}`,
      seats:      g.allMembers.length,
      car_type:   'small',
      direction,
      service_date: serviceDate,
      time_slot:  timeSlot,
      note:       g.key,   // 司機的 registration_id，重載時用來重建孤兒指派
      pre_depart: smallPreDeparts[g.key] || false,
      late_return: smallLateReturns[g.key] || false,
      sort_order: i,
    })),
  ]

  const { data: inserted, error: insErr } = await supabase
    .from('car_assignments')
    .insert(carRows)
    .select('car_id, car_type, sort_order')

  if (insErr) return { success: false, error: insErr.message }

  const largeIds = Object.fromEntries(inserted.filter(c => c.car_type === 'large').map(c => [c.sort_order, c.car_id]))
  const smallIds = Object.fromEntries(inserted.filter(c => c.car_type === 'small').map(c => [c.sort_order, c.car_id]))

  const memberRows = []
  const leaderRows = []

  for (let i = 0; i < largeCars.length; i++) {
    const carId = largeIds[i]
    if (!carId) continue
    for (const rid of largeCars[i].members) memberRows.push({ car_id: carId, registration_id: rid, _src: `large#${i}` })
    for (const rid of largeCars[i].leaders) leaderRows.push({ car_id: carId, registration_id: rid, _src: `large#${i}` })
  }

  for (let i = 0; i < smallGroups.length; i++) {
    const carId = smallIds[i]
    if (!carId) continue
    for (const r of smallGroups[i].allMembers) {
      memberRows.push({ car_id: carId, registration_id: r.registration_id, _src: `small#${i}` })
    }
  }

  // 同車內 reg_id 去重（unique constraint = (car_id, registration_id)）
  // 重複可能來自：手動拖曳 race、合併小車後 orphan/guestMap 殘留舊 key 等
  // 寫入前防呆 + console.warn 把重複資料吐出來方便 debug
  const dedup = (rows, label) => {
    const seen = new Set()
    const out  = []
    for (const m of rows) {
      const k = `${m.car_id}::${m.registration_id}`
      if (seen.has(k)) {
        console.warn(`[saveCarArrangement] 略過重複 ${label}：`, { car_id: m.car_id, registration_id: m.registration_id, src: m._src })
        continue
      }
      seen.add(k)
      const { _src, ...clean } = m
      out.push(clean)
    }
    return out
  }
  const memberRowsClean = dedup(memberRows, 'car_members')
  const leaderRowsClean = dedup(leaderRows, 'car_leaders')

  if (memberRowsClean.length > 0) {
    const { error: mErr } = await supabase.from('car_members').insert(memberRowsClean)
    if (mErr) return { success: false, error: mErr.message }
  }
  if (leaderRowsClean.length > 0) {
    const { error: lErr } = await supabase.from('car_leaders').insert(leaderRowsClean)
    if (lErr) return { success: false, error: lErr.message }
  }

  // 法師指派（大車 + 小車）
  const monkRows = []
  for (let i = 0; i < largeCars.length; i++) {
    const carId = largeIds[i]
    if (!carId) continue
    for (const monkId of (largeCars[i].monks ?? [])) {
      monkRows.push({ car_id: carId, monk_id: monkId })
    }
  }
  for (let i = 0; i < smallGroups.length; i++) {
    const carId = smallIds[i]
    if (!carId) continue
    const key = smallGroups[i].key
    for (const monkId of (smallCarMonks[key] ?? [])) {
      monkRows.push({ car_id: carId, monk_id: monkId })
    }
  }
  if (monkRows.length > 0) {
    const { error: moErr } = await supabase.from('car_monks').insert(monkRows)
    if (moErr) return { success: false, error: moErr.message }
  }

  return { success: true, error: null }
}

/**
 * 取得活動「其他日期」分頁的車輛（is_other_date=true，不分方向；呼叫端自行依 direction 分組）
 * @param {string} eventId
 */
export async function getOtherDateCars(eventId) {
  const { data, error } = await supabase
    .from('car_assignments')
    .select('car_id, car_name, note, direction, sort_order, car_type, created_at, car_members ( registration_id )')
    .eq('event_id', eventId)
    .eq('is_other_date', true)
    .order('sort_order', { ascending: true })

  if (error) return { cars: [], error: error.message }
  return { cars: data || [], error: null }
}

/**
 * 儲存「其他日期」分頁單一方向的車輛（全量取代，比照 saveCarArrangement 先刪後插）
 * car_type 由每台車自己的 car_type 決定（預設 'small'，UI 可切換大小車；
 * 2026-08-25 前一律寫死 'large'，現已改為可個別指定），service_date/time_slot 固定 NULL
 * @param {string} eventId
 * @param {'up'|'down'} direction
 * @param {Array<{car_name:string, note:string|null, members:string[], car_type?:'large'|'small'}>} cars
 */
export async function saveOtherDateCars(eventId, direction, cars) {
  const { error: delErr } = await supabase
    .from('car_assignments')
    .delete()
    .eq('event_id', eventId)
    .eq('direction', direction)
    .eq('is_other_date', true)
  if (delErr) return { success: false, error: delErr.message }
  if (!cars || cars.length === 0) return { success: true, error: null }

  const carRows = cars.map((c, i) => ({
    event_id: eventId,
    car_name: c.car_name,
    seats: Math.max(c.members.length, 1),
    car_type: c.car_type === 'large' ? 'large' : 'small',
    direction,
    service_date: null,
    time_slot: null,
    is_other_date: true,
    note: c.note || null,
    sort_order: i,
  }))

  const { data: inserted, error: insErr } = await supabase
    .from('car_assignments')
    .insert(carRows)
    .select('car_id, sort_order')
  if (insErr) return { success: false, error: insErr.message }

  const idBySort = Object.fromEntries(inserted.map(c => [c.sort_order, c.car_id]))
  const memberRows = []
  cars.forEach((c, i) => {
    const carId = idBySort[i]
    if (!carId) return
    for (const rid of c.members) memberRows.push({ car_id: carId, registration_id: rid })
  })
  if (memberRows.length > 0) {
    const { error: mErr } = await supabase.from('car_members').insert(memberRows)
    if (mErr) return { success: false, error: mErr.message }
  }

  return { success: true, error: null }
}

/**
 * 立即從某台「其他日期」車移除單一乘客（不用整批 saveOtherDateCars 先刪後插，
 * 避免「移到...」跨分頁 override 生效的同時，車輛 car_id 因為全量取代而改變）
 * @param {string} carId 該台其他日期車的 car_id（真正 DB id，不是前端還沒存檔的暫時 id）
 * @param {string} registrationId
 */
export async function deleteOtherDateCarMember(carId, registrationId) {
  const { error } = await supabase
    .from('car_members')
    .delete()
    .eq('car_id', carId)
    .eq('registration_id', registrationId)

  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 取得指定報名者清單目前的「大車移小車」持久化紀錄
 * @param {string[]} registrationIds 這個活動所有報名者的 registration_id
 */
export async function getCarSmallOverrides(registrationIds) {
  if (!registrationIds || registrationIds.length === 0) return { overrides: [], error: null }
  const { data, error } = await supabase
    .from('car_small_overrides')
    .select('registration_id, direction, service_date, target_driver_reg_id')
    .in('registration_id', registrationIds)

  if (error) return { overrides: [], error: error.message }
  return { overrides: data || [], error: null }
}

/**
 * 全量取代「大車移小車」持久化紀錄（比照 saveCarArrangement／saveEventFields 先刪後插的作法）
 * @param {string[]} registrationIds 這個活動所有報名者的 registration_id（限定刪除範圍，不動其他活動的資料）
 * @param {Array<{registration_id:string, direction:string, service_date:string|null, target_driver_reg_id:string}>} rows 目前生效的移動紀錄
 */
export async function replaceCarSmallOverridesForEvent(registrationIds, rows) {
  if (registrationIds && registrationIds.length > 0) {
    const { error: delErr } = await supabase.from('car_small_overrides').delete().in('registration_id', registrationIds)
    if (delErr) return { success: false, error: delErr.message }
  }
  if (rows && rows.length > 0) {
    const { error: insErr } = await supabase.from('car_small_overrides').insert(rows)
    if (insErr) return { success: false, error: insErr.message }
  }
  return { success: true, error: null }
}

/**
 * 取得指定報名者清單目前的「跨分頁（正常日期／其他日期）」手動 override 紀錄
 * @param {string[]} registrationIds 這個活動所有報名者的 registration_id
 */
export async function getRegistrationBucketOverrides(registrationIds) {
  if (!registrationIds || registrationIds.length === 0) return { overrides: [], error: null }
  const { data, error } = await supabase
    .from('registration_bucket_overrides')
    .select('registration_id, direction, target_bucket, source_stay_start, source_stay_end, source_transport')
    .in('registration_id', registrationIds)

  if (error) return { overrides: [], error: error.message }
  return { overrides: data || [], error: null }
}

/**
 * 新增/更新單一報名者在單一方向的跨分頁 override（PK = registration_id + direction）
 * @param {{registration_id:string, direction:'up'|'down', target_bucket:string, source_stay_start:string|null, source_stay_end:string|null, source_transport:string|null}} row
 */
export async function upsertRegistrationBucketOverride(row) {
  const { error } = await supabase
    .from('registration_bucket_overrides')
    .upsert(row, { onConflict: 'registration_id,direction' })

  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}
