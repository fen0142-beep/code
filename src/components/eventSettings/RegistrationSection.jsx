// 活動設定 ② 報名方式與截止：報名方式（含預覽）、需山上審核、停止異動（含自動停止時間）、鎖定後開放義工繼續報名。
// （從 EventInfoTab.jsx 原樣搬出）
import { toggleEventLock } from '../../lib/supabase'
import ApprovalSettings from '../approval/ApprovalSettings'
import AutoLockSetting from '../AutoLockSetting'
import { SectionForm } from './SettingsSection'

/** 報名方式下拉＋預覽面板 */
export function RegistrationModeField({ form, setForm }) {
  return (
    <>
      {/* ── 報名方式 ─────────────────────────────────────── */}
      <div className="sm:col-span-2">
        {(() => {
          // 從現有欄位推算目前模式
          const regMode = form.walkin_mode ? 'walkin'
            : form.offline_registration ? 'offline'
            : form.kiosk_open ? 'kiosk'
            : 'none'

          // 切換時同步設定底層三個欄位
          function handleRegMode(mode) {
            // 山上審核與自由刷卡互斥（另一邊的防呆在 ApprovalSettings）
            if (mode === 'walkin' && form.needs_mountain_approval) {
              window.alert('此活動已開啟「需山上審核」，不能改成自由刷卡參加。\n請先關閉山上審核。')
              return
            }
            setForm(f => ({
              ...f,
              kiosk_open: mode === 'kiosk' || mode === 'walkin',
              walkin_mode: mode === 'walkin',
              offline_registration: mode === 'offline',
            }))
          }

          // 預覽內容
          const preview = {
            kiosk: {
              btn: form.show_on_activities ? '「點我報名」' : '（不顯示）',
              kiosk: '✅ 會出現',
              kioskColor: 'text-green-700',
              form: '✅ 需填報名資料',
              formColor: 'text-green-700',
              scene: form.show_on_activities ? '一般法會、禪修活動' : '內部活動，只現場刷卡不對外公告',
            },
            walkin: {
              btn: form.show_on_activities ? '「現場刷卡即可參加」' : '（不顯示）',
              kiosk: '✅ 會出現',
              kioskColor: 'text-green-700',
              form: '❌ 不需填資料',
              formColor: 'text-gray-500',
              scene: form.show_on_activities ? '共修、早課等有公告的自由參加' : '純統計到場人數，不對外公告',
            },
            offline: {
              btn: form.show_on_activities ? '「報名請洽精舍」' : '（不顯示）',
              kiosk: '❌ 不出現',
              kioskColor: 'text-gray-400',
              form: '❌ 不需填資料',
              formColor: 'text-gray-500',
              scene: form.show_on_activities ? '星燈營等需電話或現場洽詢的活動' : '（少用）洽詢型活動暫不公告',
            },
            none: {
              btn: form.show_on_activities ? '「敬請期待」' : '（不顯示）',
              kiosk: '❌ 不出現',
              kioskColor: 'text-gray-400',
              form: '❌ 不需填資料',
              formColor: 'text-gray-500',
              scene: form.show_on_activities ? '活動預告中，報名尚未開始' : '草稿階段，尚未準備好',
            },
          }[regMode]

          return (
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">報名方式</label>
                <select
                  value={regMode}
                  onChange={e => handleRegMode(e.target.value)}
                  className="w-full sm:w-72 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                >
                  <option value="kiosk">線上刷卡報名（一般活動）</option>
                  <option value="walkin">自由刷卡參加（無需填表）</option>
                  <option value="offline">洽詢精舍報名（電話／現場）</option>
                  <option value="none">暫不開放報名</option>
                </select>
              </div>

              {/* 預覽面板 */}
              <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm">
                <div className="grid grid-cols-3 gap-x-3 gap-y-2">
                  <div>
                    <p className="text-xs text-gray-400 mb-0.5">介紹頁按鈕</p>
                    <p className="font-medium text-gray-800 text-xs">{preview.btn}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 mb-0.5">刷卡報到頁</p>
                    <p className={`font-medium text-xs ${preview.kioskColor}`}>{preview.kiosk}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 mb-0.5">需填報名資料</p>
                    <p className={`font-medium text-xs ${preview.formColor}`}>{preview.form}</p>
                  </div>
                </div>
                <div className="border-t border-gray-200 mt-2 pt-2">
                  <p className="text-xs text-gray-400 mb-0.5">適用場景</p>
                  <p className="text-xs text-gray-500">{preview.scene}</p>
                </div>
              </div>
            </div>
          )
        })()}
      </div>
    </>
  )
}

/** 需山上審核（禪七／護七） */
export function ApprovalField({ form, setForm }) {
  return (
    <>
      {/* ── 山上審核（禪七／護七）─────────────────────── */}
      <ApprovalSettings form={form} setForm={setForm} />
    </>
  )
}

/** 停止異動按鈕（按下立即生效）＋自動停止異動時間 */
export function LockControls({ form, setForm, setFormImmediate, event, setEvent, id, locking, setLocking, setSaveMsg }) {
  return (
    <>
      {/* 停止異動區塊 */}
      <div className={`rounded-xl border-2 p-4 sm:p-5 flex flex-wrap sm:flex-nowrap items-start gap-4 ${
        event.locked
          ? 'border-red-300 bg-red-50'
          : 'border-gray-200 bg-white'
      }`}>
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-semibold ${event.locked ? 'text-red-700' : 'text-gray-700'}`}>
            {event.locked ? '🔒 報名已鎖定（停止異動中）' : '🔓 報名開放中'}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {event.locked
              ? '前台學員只能查看報名資料，無法新增、修改或取消。如需調整請在此解鎖。'
              : '按下「停止異動」後，前台將顯示「如需異動請聯絡精舍」，學員無法自行新增或取消報名。'}
          </p>
          <p className="text-xs text-red-700 mt-1">「停止異動／解除鎖定」按鈕按下立即生效，不需要按儲存設定。</p>
          <AutoLockSetting form={form} setForm={setForm} locked={event.locked} />
        </div>
        <button
          type="button"
          disabled={locking}
          onClick={async () => {
            setLocking(true)
            const newLocked = !event.locked
            const { success, error: err } = await toggleEventLock(id, newLocked)
            setLocking(false)
            if (!success) { setSaveMsg(`❌ 操作失敗：${err}`); return }
            setEvent(ev => ({ ...ev, locked: newLocked, ...(newLocked ? { auto_lock_at: null } : {}) }))
            if (newLocked) (setFormImmediate || setForm)(f => ({ ...f, auto_lock_at: '' })) // 手動鎖定時資料庫已清空自動鎖定時間
            setSaveMsg(newLocked ? '🔒 已停止異動' : '🔓 已開放異動')
            setTimeout(() => setSaveMsg(''), 3000)
          }}
          className={`shrink-0 text-sm font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50 ${
            event.locked
              ? 'bg-white border-2 border-red-400 text-red-700 hover:bg-red-100'
              : 'bg-red-600 hover:bg-red-700 text-white'
          }`}
        >
          {locking ? '處理中…' : event.locked ? '🔓 解除鎖定' : '🔒 停止異動'}
        </button>
      </div>
    </>
  )
}

/** 鎖定後自動開放義工繼續報名（隨「儲存設定」一起送出） */
export function VolunteerOpenOption({ form, setForm, event }) {
  return (
    <>
      {/* 義工開放模式（不論是否鎖定都顯示，可事先勾選；鎖定後才生效，隨儲存設定一起送出） */}
      {(
        <div className="mt-2 ml-7 flex items-start gap-2">
          <input
            type="checkbox"
            id="volunteer_open"
            checked={!!form.volunteer_open}
            onChange={e => setForm(f => ({ ...f, volunteer_open: e.target.checked }))}
            className="w-4 h-4 mt-0.5 accent-green-600 cursor-pointer"
          />
          <label htmlFor="volunteer_open" className="cursor-pointer">
            <span className="block text-sm font-semibold text-gray-700">鎖定後自動開放義工繼續報名</span>
            <span className="block text-xs text-gray-500 mt-1">
              {event.locked
                ? '目前已生效：刷卡頁仍可報名，但身分別固定為「義工」，其他身分不行。勾選或取消後請按頂部「💾 儲存設定」。'
                : '預設不勾。勾選後，活動被鎖定（手動或自動）時，身分別為「義工」的人仍可繼續報名，其他身分不行。現在不影響報名，勾選後請按頂部「💾 儲存設定」。'}
            </span>
          </label>
        </div>
      )}
    </>
  )
}


/** ② 報名方式與截止區塊內容：報名方式、山上審核（隨儲存設定存）＋停止異動（立即生效）、鎖定後開放義工 */
export default function RegistrationSection({ form, setForm, ...lockProps }) {
  return (
    <>
      <SectionForm>
        <RegistrationModeField form={form} setForm={setForm} />
        <ApprovalField form={form} setForm={setForm} />
      </SectionForm>
      <LockControls form={form} {...lockProps} />
      <VolunteerOpenOption form={form} setForm={setForm} event={lockProps.event} />
    </>
  )
}
