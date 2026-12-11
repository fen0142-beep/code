// 報名題目清單的共用操作（活動頁、模板管理、定期活動範本三處共用）：
// 一次只展開一題、新增後自動展開、拖曳排序後展開的題目跟著移動、刪除展開中的題目後收起。
// fields／setFields 由呼叫的頁面持有；這裡不碰存檔。
import { useState } from 'react'
import { moveItem, expandedAfterMove, expandedAfterRemove } from '../../lib/fields/fieldListOps'

// 拖曳題目時放進 dataTransfer 的類型，用來跟「拖選文字」分開
export const FIELD_DRAG_TYPE = 'application/x-puyi-field-index'

export function useFieldListEditor(fields, setFields, makeNewField) {
  const [expandedIndex, setExpandedIndex] = useState(null)
  const [dragIndex, setDragIndex] = useState(null)
  const [dragOverIndex, setDragOverIndex] = useState(null)

  function addField() {
    const newIndex = (fields || []).length
    setFields(prev => [...(prev || []), makeNewField()])
    setExpandedIndex(newIndex)
  }

  function updateField(i, updated) {
    setFields(prev => prev.map((x, j) => j === i ? updated : x))
  }

  function removeField(i) {
    setFields(prev => prev.filter((_, j) => j !== i))
    setExpandedIndex(e => expandedAfterRemove(e, i))
  }

  function handleDrop(toIndex) {
    const from = dragIndex
    setDragIndex(null)
    setDragOverIndex(null)
    if (from === null || from === toIndex) return
    setFields(prev => moveItem(prev, from, toIndex))
    setExpandedIndex(e => expandedAfterMove(e, from, toIndex))
  }

  function toggle(i) {
    setExpandedIndex(e => (e === i ? null : i))
  }

  /** 給 <FieldRow> 的共用 props（allFields 由各頁自己決定） */
  function rowProps(i) {
    return {
      index: i,
      expanded: expandedIndex === i,
      onToggle: () => toggle(i),
      onChange: updated => updateField(i, updated),
      onRemove: () => removeField(i),
      onDragStart: setDragIndex,
      onDragOver: setDragOverIndex,
      onDrop: handleDrop,
      isDragOver: dragOverIndex === i,
    }
  }

  return { expandedIndex, collapseAll: () => setExpandedIndex(null), addField, rowProps }
}
