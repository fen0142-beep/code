// 活動頁「報名題目」分頁：題目清單（一次展開一題）、新增一題、另存為範本、套用範本、儲存，
// 右側（窄螢幕在下方）放「學員看到的樣子」預覽。自由刷卡、多場次活動不放預覽，改顯示原本的提示。
// 從 EventDetailPage.jsx 搬出；存檔仍由 EventDetailPage 的 handleSaveFields 負責（送出的 fields 不變）。
import FieldRow from '../FieldRow'
import SaveAsTemplateButton from '../SaveAsTemplateButton'
import FieldPreview from './FieldPreview'
import { useFieldListEditor } from './useFieldListEditor'
import { getTemplates, applyTemplateCtisColumns } from '../../lib/supabase'

const NEW_EVENT_FIELD = () => ({
  field_key: '',
  field_label: '',
  field_type: 'radio',
  options: [],
  show_if: null,
  required: true,
  dashboard_role: null,
  option_meta: null,
})

export default function EventFieldsTab({
  id, event, fields, setFields, templates, setTemplates, saving, onSave, setSaveMsg,
}) {
  const list = useFieldListEditor(fields, setFields, NEW_EVENT_FIELD)
  const showPreview = !event?.walkin_mode && !event?.multi_session

  const editor = (
    <div className="space-y-3 min-w-0">
      {fields.length === 0 && (
        <p className="text-gray-400 text-sm text-center py-6">還沒有報名欄位，點下方按鈕新增</p>
      )}
      {fields.map((f, i) => (
        <FieldRow
          key={i}
          field={f}
          allFields={fields.filter((_, j) => j !== i)}
          {...list.rowProps(i)}
        />
      ))}
      <div className="flex flex-wrap gap-3 pt-2">
        <button
          onClick={list.addField}
          className="border border-dashed border-amber-400 text-amber-700 hover:bg-amber-50 text-sm px-4 py-2 rounded-lg transition-colors"
        >
          ＋ 新增欄位
        </button>
        <SaveAsTemplateButton
          eventId={id}
          eventName={event.name}
          multiSession={!!event.multi_session}
          fields={fields}
          setSaveMsg={setSaveMsg}
          onSaved={async () => {
            const { templates: t } = await getTemplates()
            setTemplates(t || [])
          }}
        />
        {templates.map(tmpl => (
          <button
            key={tmpl.template_id}
            onClick={() => {
              if (fields.length === 0 || window.confirm(`套用「${tmpl.name}」後，目前設定的欄位將全部被取代。確定要繼續嗎？`)) {
                setFields((tmpl.fields || []).map(f => ({ ...f })))
                list.collapseAll()
                if (tmpl.ctis_columns?.length) applyTemplateCtisColumns(id, tmpl.ctis_columns)
              }
            }}
            className="border border-dashed border-gray-300 text-gray-500 hover:bg-gray-50 text-sm px-4 py-2 rounded-lg transition-colors"
          >
            📋 套用{tmpl.name}
          </button>
        ))}
        <button
          onClick={onSave}
          disabled={saving}
          className="bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-50 ml-auto"
        >
          {saving ? '儲存中…' : '儲存欄位'}
        </button>
      </div>
    </div>
  )

  return (
    <div className="space-y-4">
      {event?.walkin_mode && (
        <div className="bg-teal-50 border border-teal-300 rounded-xl px-4 py-3 text-sm text-teal-800">
          ℹ️ 此活動已啟用「自由刷卡模式」，學員刷卡後<strong>直接記錄到場，不會顯示任何欄位</strong>。此處的報名欄位設定不會被使用。
        </div>
      )}
      {event?.multi_session && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 text-sm text-amber-800">
          ⚠️ 此活動已啟用「多場次報名」，前台刷卡時會<strong>直接進入場次選擇</strong>，不會顯示這裡的報名欄位。<br />
          請改在「活動設定」→「④ 法會與功德主」→「場次子欄位」設定午齋、停車等子問題。
        </div>
      )}
      {showPreview ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
          {editor}
          <div className="lg:sticky lg:top-4">
            <FieldPreview fields={fields} editingIndex={list.expandedIndex} />
          </div>
        </div>
      ) : editor}
    </div>
  )
}
