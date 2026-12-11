// 功德主欄位設定草稿 hook：編輯中的欄位清單與增刪改排序（精舍法會頁、回山頁共用）
import { useState } from 'react'

export default function useDonorFieldDrafts() {
  const [fieldDrafts, setFieldDrafts] = useState([]) // 編輯中的草稿

  function updateFieldDraftLabel(i, label) {
    setFieldDrafts(ds => ds.map((d, idx) => idx === i
      ? { ...d, field_label: label }
      : d
    ))
  }
  // 比照 FieldRow.jsx：離開輸入框時才把顯示名稱定案為程式識別碼（只在還沒定過 key 時）
  function blurFieldDraftLabel(i, label) {
    setFieldDrafts(ds => ds.map((d, idx) => (idx === i && !d.field_key)
      ? { ...d, field_key: label }
      : d
    ))
  }
  function addFieldDraft() {
    setFieldDrafts(ds => [...ds, { field_key: '', field_label: '' }])
  }
  function removeFieldDraft(i) {
    setFieldDrafts(ds => ds.filter((_, idx) => idx !== i))
  }
  function moveFieldDraft(i, dir) {
    setFieldDrafts(ds => {
      const j = i + dir
      if (j < 0 || j >= ds.length) return ds
      const next = [...ds]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }
  // 存檔前整理：沒定過 key 的用顯示名稱當 key；空白名稱的列丟掉
  function cleanedDrafts() {
    return fieldDrafts
      .map(d => ({ field_key: (d.field_key || d.field_label).trim(), field_label: d.field_label.trim() }))
      .filter(d => d.field_label)
  }
  // 從已存的欄位重設草稿
  function resetDrafts(fields) {
    setFieldDrafts(fields.map(f => ({ field_key: f.field_key, field_label: f.field_label })))
  }

  // 直接展開給 <DonorFieldSettings {...draftProps} />
  const draftProps = {
    fieldDrafts,
    onLabelChange: updateFieldDraftLabel,
    onLabelBlur: blurFieldDraftLabel,
    onAdd: addFieldDraft,
    onRemove: removeFieldDraft,
    onMove: moveFieldDraft,
  }

  return { fieldDrafts, cleanedDrafts, resetDrafts, draftProps }
}
