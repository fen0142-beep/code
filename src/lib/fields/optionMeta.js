// 職責：option_meta（每個選項的附加標記，例如停車車種）的增刪改；空了就存 null。
// 從 FieldRow.jsx 原樣搬出，存進資料庫的格式不變。

export function patchMeta(meta, key, value) {
  const next = { ...(meta || {}) }
  if (value === null || value === undefined || value === '') delete next[key]
  else next[key] = value
  return Object.keys(next).length === 0 ? null : next
}

export function renameMetaKey(meta, oldKey, newKey) {
  if (!meta || !(oldKey in meta)) return meta
  const v = meta[oldKey]
  const next = { ...meta }
  delete next[oldKey]
  if (newKey) next[newKey] = v
  return Object.keys(next).length === 0 ? null : next
}
