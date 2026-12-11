// 活動設定 ④ 法會與功德主：功德主相關勾選、多場次報名；多場次的場次設定與場次共用子欄位。
// （從 EventInfoTab.jsx 原樣搬出）
import DonorFlagCheckboxes from '../events/DonorFlagCheckboxes'
import EventSessionsPanel from '../EventSessionsPanel'
import EventSessionFieldsPanel from '../EventSessionFieldsPanel'
import { SectionForm } from './SettingsSection'

/** 功德主相關勾選（依活動類型）、多場次報名（只有精舍活動） */
export function DharmaFields({ form, setForm, donorFlagNote }) {
  return (
    <>
      <DonorFlagCheckboxes form={form} setForm={setForm} note={donorFlagNote} />
      {/* 多場次報名 — 精舍活動即可啟用，不須限定法會 */}
      {form.event_type === 'temple' && (
        <div className="sm:col-span-2">
          <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={!!form.multi_session}
              onChange={e => setForm(f => ({ ...f, multi_session: e.target.checked }))}
              className="w-4 h-4 accent-indigo-600"
            />
            啟用多場次報名（適用梁皇寶懺等多日法會，學員一次勾選所有場次）
          </label>
        </div>
      )}
    </>
  )
}

/** 多場次活動的場次設定、場次共用子欄位（各自有儲存按鈕，不跟「儲存設定」一起存） */
export function SessionPanels({ form, event, setSessions, setSessionTab }) {
  return (
    <>
      {/* 多場次場次設定 */}
      {form.multi_session && event?.event_id && (
        <>
          <EventSessionsPanel eventId={event.event_id} onSaved={fresh => { setSessions(fresh || []); if (fresh?.length > 0) setSessionTab(fresh[0].session_id) }} />
          <EventSessionFieldsPanel eventId={event.event_id} />
        </>
      )}
    </>
  )
}


/** ④ 法會與功德主區塊內容：功德主勾選、多場次（隨儲存設定存）＋多場次的場次設定面板（各自儲存） */
export default function DharmaSection({ form, setForm, donorFlagNote, event, setSessions, setSessionTab }) {
  return (
    <>
      <SectionForm>
        <DharmaFields form={form} setForm={setForm} donorFlagNote={donorFlagNote} />
      </SectionForm>
      <SessionPanels form={form} event={event} setSessions={setSessions} setSessionTab={setSessionTab} />
    </>
  )
}
