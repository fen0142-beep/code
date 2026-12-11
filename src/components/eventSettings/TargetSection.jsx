// 活動設定 ⑥ 推動看板目標：目標人數、義工配比、去年對照活動（定期活動不顯示）。
// （從 EventInfoTab.jsx 原樣搬出）
import EventTargetSetting from '../EventTargetSetting'
import { SectionForm } from './SettingsSection'

/** 推動看板目標（定期活動不顯示） */
export function TargetFields({ form, setForm, event, id }) {
  return (
    <>
      {/* ── 推動看板：目標人數／義工配比／去年對照活動（定期活動不顯示）── */}
      {!event?.is_recurring && <EventTargetSetting form={form} setForm={setForm} eventId={id} />}
    </>
  )
}


/** ⑥ 推動看板目標區塊內容 */
export default function TargetSection(props) {
  return <SectionForm><TargetFields {...props} /></SectionForm>
}
