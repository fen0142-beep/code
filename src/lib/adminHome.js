// 職責：決定登入後台後的首頁（師父→推動看板、義工→活動管理）。
// 純函式，可單元測試（test/unit_admin_home.mjs）。isAdmin 缺漏時視為義工，與 src/lib/auth.jsx 同一套規則。
export function adminHomePath(isAdmin) {
  return isAdmin === true ? '/admin/dashboard' : '/admin/events'
}
