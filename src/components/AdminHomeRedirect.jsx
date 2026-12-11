// 職責：/admin 依角色導向首頁（師父→推動看板、義工→活動管理）。
// 外層包 ProtectedRoute：session 確認前顯示「載入中」、未登入導回登入頁，這裡不用處理。
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { adminHomePath } from '../lib/adminHome'

export default function AdminHomeRedirect() {
  const { isAdmin } = useAuth()
  return <Navigate to={adminHomePath(isAdmin)} replace />
}
