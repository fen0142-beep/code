// 排車頁「排車後異動提醒」：讀取異動紀錄＋欄位名稱、計算提醒、處理「已確認」
// 讀取失敗（例如資料庫還沒有 car_acked_at 欄位）時只 console.warn、不顯示提醒，排車頁其他功能照常。
// 「已確認」只寫 registration_changes.car_acked_at，不觸發儲存、不動任何車輛資料。
import { useState, useEffect, useMemo, useCallback } from 'react'
import { getEventChanges, getEventFields, ackCarChanges } from '../../lib/supabase'
import { computeCarChangeAlerts } from '../../lib/carChangeAlerts'
import { CAR_RELEVANT_KEY_LIST } from '../../config/carRelevantKeys'

const EMPTY = { byReg: {}, cancelled: [] }

export default function useCarChangeAlerts({ eventId, rawCars, regs, event, view }) {
  const [changes, setChanges] = useState([])
  const [fields, setFields] = useState([])
  const [enabled, setEnabled] = useState(false)

  // rawCars 每次 load()（含儲存後重新載入）都會換新，一併重讀異動紀錄
  useEffect(() => {
    if (!eventId) return
    let alive = true
    ;(async () => {
      try {
        const [{ changes: list, error: cErr }, { fields: f, error: fErr }] = await Promise.all([getEventChanges(eventId), getEventFields(eventId)])
        if (cErr) throw new Error(cErr)
        if (list.length > 0 && !('car_acked_at' in list[0])) throw new Error('registration_changes 沒有 car_acked_at 欄位（請先執行 sql/add_car_change_ack.sql）')
        if (fErr) console.warn('[排車後異動提醒] 讀取欄位名稱失敗，改顯示鍵名：', fErr)
        if (!alive) return
        setChanges(list); setFields(f ?? []); setEnabled(true)
      } catch (e) {
        console.warn('[排車後異動提醒] 讀取失敗，不顯示提醒：', e?.message ?? e)
        if (alive) { setChanges([]); setEnabled(false) }
      }
    })()
    return () => { alive = false }
  }, [eventId, rawCars])

  const alerts = useMemo(() => {
    if (!enabled) return EMPTY
    try {
      return computeCarChangeAlerts({
        cars: rawCars?.cars, otherDateCars: rawCars?.otherDateCars, regs, changes, fields,
        relevantKeys: CAR_RELEVANT_KEY_LIST, view, event,
      })
    } catch (e) {
      console.warn('[排車後異動提醒] 計算失敗，不顯示提醒：', e?.message ?? e)
      return EMPTY
    }
  }, [enabled, rawCars, regs, changes, fields, view, event])

  const ack = useCallback(async changeIds => {
    const { success, error } = await ackCarChanges(changeIds)
    if (!success) { alert('標記已確認失敗：' + error); return false }
    const idSet = new Set(changeIds)
    const now = new Date().toISOString()
    setChanges(prev => prev.map(c => (idSet.has(c.id) ? { ...c, car_acked_at: now } : c)))
    return true
  }, [])

  return { alerts, ack }
}
