// 活動設定分頁：頂部儲存列＋9 個可收合的設定區塊（區塊內容在 src/components/eventSettings/）。
// 收起的區塊只用 hidden 屬性隱藏、不卸載（見 SettingsSection.jsx）；儲存送出的內容由 EventDetailPage.handleSaveInfo 決定，這裡不改。
import { useMemo, useRef, useState } from 'react'
import { useAuth } from '../lib/auth'
import EventArchiveSection from './events/EventArchiveSection'
import CopyEventModal from './events/CopyEventModal'
import SettingsSection, { MAIN_FORM_ID } from './eventSettings/SettingsSection'
import SettingsJumpNav from './eventSettings/SettingsJumpNav'
import BasicSection from './eventSettings/BasicSection'
import RegistrationSection from './eventSettings/RegistrationSection'
import TransportSection from './eventSettings/TransportSection'
import DharmaSection from './eventSettings/DharmaSection'
import IntroPageSection from './eventSettings/IntroPageSection'
import TargetSection from './eventSettings/TargetSection'
import ChoreSection from './eventSettings/ChoreSection'
import VolunteerAccessSection from './eventSettings/VolunteerAccessSection'
import {
  SECTION_TITLES, DEFAULT_OPEN, sectionSummaries, sectionDirtyMap, visibleSections,
} from '../lib/eventSettings/sectionSummary'

export default function EventInfoTab({
  saving, handleSaveInfo, form, setForm, event, setEvent, id, locking, setLocking, setSaveMsg, deleting, handleDeleteEvent,
  registrations, volunteers, eventVolunteerIds, setEventVolunteerIds, sessions, setSessions, setSessionTab,
  savedForm, setSavedForm, savedVolunteerIds, eventNames,
}) {
  const [donorFlagNote, setDonorFlagNote] = useState('') // 切換活動類型時自動取消勾選的提醒
  const { isAdmin } = useAuth()
  const [copyOpen, setCopyOpen] = useState(false)
  const [openMap, setOpenMap] = useState(() => Object.fromEntries(DEFAULT_OPEN.map(k => [k, true])))
  const rootRef = useRef(null)

  const extras = {
    locked: !!event?.locked,
    archived: !!event?.archived_at,
    isRecurring: !!event?.is_recurring,
    sessionCount: (sessions || []).length,
    volunteerCount: eventVolunteerIds?.size ?? 0,
    compareEventName: form.compare_event_id ? eventNames?.get?.(form.compare_event_id) : '',
  }
  const sections = visibleSections(extras)
  const summaries = sectionSummaries(form, extras)
  const dirty = useMemo(
    () => sectionDirtyMap(form, savedForm, eventVolunteerIds, savedVolunteerIds),
    [form, savedForm, eventVolunteerIds, savedVolunteerIds],
  )
  const anyDirty = sections.some(s => dirty[s])

  // 「按下立即生效」的動作（停止異動、封存）改到 form 時，快照一起改，才不會誤報「有修改未儲存」
  function setFormImmediate(updater) {
    setForm(updater)
    setSavedForm?.(s => (s ? (typeof updater === 'function' ? updater(s) : updater) : s))
  }

  function toggleSection(key) {
    setOpenMap(m => ({ ...m, [key]: !m[key] }))
  }

  function jumpTo(key) {
    setOpenMap(m => ({ ...m, [key]: true }))
    // 等區塊打開後再捲動；scroll-margin-top 讓標題不會被頂部 sticky 儲存列蓋住
    requestAnimationFrame(() => {
      document.getElementById(`settings-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  // 主表單送出：先檢查所有區塊的欄位（含收起來的），有不合格的就打開那一區並提示，再交給 handleSaveInfo
  function handleSubmit(e) {
    const forms = rootRef.current?.querySelectorAll('form[data-settings-form]') || []
    for (const f of forms) {
      for (const el of f.elements) {
        if (el.willValidate && !el.checkValidity()) {
          e.preventDefault()
          const key = el.closest('[data-section-id]')?.dataset.sectionId
          if (key) setOpenMap(m => ({ ...m, [key]: true }))
          setTimeout(() => { el.reportValidity(); el.focus?.() }, 50)
          return
        }
      }
    }
    handleSaveInfo(e)
  }

  const sectionProps = key => ({
    id: key,
    number: sections.indexOf(key) + 1,
    title: SECTION_TITLES[key],
    summary: summaries[key],
    open: !!openMap[key],
    onToggle: () => toggleSection(key),
    dirty: !!dirty[key],
  })

  const contents = {
    basic: <BasicSection form={form} setForm={setForm} setDonorFlagNote={setDonorFlagNote} />,
    registration: (
      <RegistrationSection
        form={form} setForm={setForm} setFormImmediate={setFormImmediate}
        event={event} setEvent={setEvent} id={id} locking={locking} setLocking={setLocking} setSaveMsg={setSaveMsg}
      />
    ),
    transport: <TransportSection form={form} setForm={setForm} />,
    dharma: (
      <DharmaSection
        form={form} setForm={setForm} donorFlagNote={donorFlagNote}
        event={event} setSessions={setSessions} setSessionTab={setSessionTab}
      />
    ),
    intro: <IntroPageSection form={form} setForm={setForm} event={event} />,
    target: <TargetSection form={form} setForm={setForm} event={event} id={id} />,
    chore: <ChoreSection form={form} setForm={setForm} />,
    volunteers: (
      <VolunteerAccessSection volunteers={volunteers} eventVolunteerIds={eventVolunteerIds} setEventVolunteerIds={setEventVolunteerIds} />
    ),
    archive: (
      // 封存活動／取消封存／永久刪除（只有 0 筆報名才可永久刪除）
      <EventArchiveSection
        event={event}
        setEvent={setEvent}
        setForm={setFormImmediate}
        setSaveMsg={setSaveMsg}
        registrationCount={registrations.length}
        deleting={deleting}
        handleDeleteEvent={handleDeleteEvent}
      />
    ),
  }

  return (
<>
    {copyOpen && <CopyEventModal sourceEvent={event} onClose={() => setCopyOpen(false)} />}
    {/* 頂部儲存列（藍色主按鈕，提升優先級）；有未儲存的修改時變色提醒 */}
    <div className={`sticky top-0 z-10 border rounded-xl px-3 sm:px-4 py-3 mb-4 flex items-center justify-between gap-2 sm:gap-3 flex-wrap shadow-sm ${
      anyDirty ? 'bg-amber-50 border-amber-300' : 'bg-blue-50 border-blue-200'
    }`}>
      <div className={`text-sm min-w-0 ${anyDirty ? 'text-amber-800' : 'text-blue-800'}`}>
        <p className="font-semibold">活動設定</p>
        <p className={`text-xs truncate ${anyDirty ? 'text-amber-700 font-medium' : 'text-blue-600/80'}`}>
          {anyDirty ? '● 有尚未儲存的修改' : '修改任一欄位後請按右側按鈕儲存'}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0 flex-wrap">
      {/* 複製成新年度活動（定期活動有自己的定期範本，不顯示） */}
      {isAdmin && !event?.is_recurring && (
        <button
          type="button"
          onClick={() => setCopyOpen(true)}
          className="shrink-0 bg-white border border-blue-300 text-blue-700 hover:bg-blue-100 text-sm font-medium px-3 py-2.5 rounded-lg transition-colors"
        >
          📋 複製成新年度活動
        </button>
      )}
      <button
        type="submit"
        form={MAIN_FORM_ID}
        disabled={saving}
        className="shrink-0 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2.5 rounded-lg transition-colors disabled:opacity-50 shadow"
      >
        {saving ? '儲存中…' : '💾 儲存設定'}
      </button>
      </div>
    </div>

    {/* 主表單：本身沒有欄位，各區塊的欄位都在自己的 SectionForm 裡；送出時統一檢查再交給 handleSaveInfo */}
    <form id={MAIN_FORM_ID} noValidate onSubmit={handleSubmit} hidden />

    <div ref={rootRef} className="lg:flex lg:items-start lg:gap-5">
      <SettingsJumpNav sections={sections} dirty={dirty} onJump={jumpTo} />
      <div className="flex-1 min-w-0 space-y-3">
        {sections.map(key => (
          <SettingsSection key={key} {...sectionProps(key)}>{contents[key]}</SettingsSection>
        ))}
      </div>
    </div>
    </>
  )
}
