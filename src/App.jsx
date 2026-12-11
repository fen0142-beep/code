import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { AuthProvider } from './lib/auth'
import ProtectedRoute from './components/ProtectedRoute'
import AdminHomeRedirect from './components/AdminHomeRedirect'

import KioskPage from './pages/KioskPage'
import LoginPage from './pages/admin/LoginPage'
import EventsPage from './pages/admin/EventsPage'
import EventDetailPage from './pages/admin/EventDetailPage'
import CheckinPage from './pages/admin/CheckinPage'
import StudentsPage from './pages/admin/StudentsPage'
import TemplatesPage from './pages/admin/TemplatesPage'
import RelationshipsPage from './pages/admin/RelationshipsPage'
import CarrangementPage from './pages/admin/CarrangementPage'
import CarrangementDetailPage from './pages/admin/CarrangementDetailPage'
import ChoreArrangementPage from './pages/admin/ChoreArrangementPage'
import ChoreArrangementDetailPage from './pages/admin/ChoreArrangementDetailPage'
import MonksPage from './pages/admin/MonksPage'
import DonorManagePage from './pages/admin/DonorManagePage'
import DonorDayOfPage from './pages/admin/DonorDayOfPage'
import MountainDonorPage from './pages/admin/MountainDonorPage'
import CarCheckinPage from './pages/CarCheckinPage'
import ChoreCheckinPage from './pages/ChoreCheckinPage'
import LeaderScanPage from './pages/LeaderScanPage'
import ActivitiesPage from './pages/ActivitiesPage'
import ActivityDetailPage from './pages/ActivityDetailPage'

// 推動看板含圖表工具包（chart.js），動態載入：報名頁、刷卡頁不會下載
const DashboardPage = lazy(() => import('./pages/admin/DashboardPage'))
const PublicDashboardPage = lazy(() => import('./pages/PublicDashboardPage'))
const Loading = <div className="p-8 text-center text-gray-500">讀取中…</div>

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* 前台：刷卡報名 */}
          <Route path="/" element={<KioskPage />} />

          {/* 後台：登入 */}
          <Route path="/admin/login" element={<LoginPage />} />

          {/* 後台：受保護頁面 */}
          <Route path="/admin" element={
            <ProtectedRoute><AdminHomeRedirect /></ProtectedRoute>
          } />
          <Route path="/admin/events" element={
            <ProtectedRoute><EventsPage /></ProtectedRoute>
          } />
          <Route path="/admin/events/:id" element={
            <ProtectedRoute><EventDetailPage /></ProtectedRoute>
          } />
          <Route path="/admin/events/:id/checkin" element={
            <ProtectedRoute><CheckinPage /></ProtectedRoute>
          } />
          <Route path="/admin/events/:id/donors" element={
            <ProtectedRoute adminOnly><DonorManagePage /></ProtectedRoute>
          } />
          <Route path="/admin/events/:id/mountain-donors" element={
            <ProtectedRoute adminOnly><MountainDonorPage /></ProtectedRoute>
          } />
          <Route path="/admin/events/:id/donor-dayof" element={
            <ProtectedRoute adminOnly><DonorDayOfPage /></ProtectedRoute>
          } />
          <Route path="/admin/dashboard" element={
            <ProtectedRoute adminOnly><Suspense fallback={Loading}><DashboardPage /></Suspense></ProtectedRoute>
          } />
          <Route path="/admin/students" element={
            <ProtectedRoute adminOnly><StudentsPage /></ProtectedRoute>
          } />
          <Route path="/admin/templates" element={
            <ProtectedRoute adminOnly><TemplatesPage /></ProtectedRoute>
          } />
          <Route path="/admin/relationships" element={
            <ProtectedRoute adminOnly><RelationshipsPage /></ProtectedRoute>
          } />
          <Route path="/admin/monks" element={
            <ProtectedRoute adminOnly><MonksPage /></ProtectedRoute>
          } />
          <Route path="/admin/carrangement" element={
            <ProtectedRoute adminOnly><CarrangementPage /></ProtectedRoute>
          } />
          <Route path="/admin/carrangement/:eventId" element={
            <ProtectedRoute adminOnly><CarrangementDetailPage /></ProtectedRoute>
          } />
          <Route path="/admin/chore-arrangement" element={
            <ProtectedRoute adminOnly><ChoreArrangementPage /></ProtectedRoute>
          } />
          <Route path="/admin/chore-arrangement/:eventId" element={
            <ProtectedRoute adminOnly><ChoreArrangementDetailPage /></ProtectedRoute>
          } />

          {/* 公開：領隊掃卡入口（刷學員證自動跳轉） */}
          <Route path="/leader" element={<LeaderScanPage />} />

          {/* 公開：領隊報到頁（不需登入，用 token 驗身） */}
          <Route path="/car-checkin/:token" element={<CarCheckinPage />} />

          {/* 公開：坡務小組長查詢頁（不需登入，用 token 驗身） */}
          <Route path="/chore-checkin/:token" element={<ChoreCheckinPage />} />

          {/* 公開：分享看板（不需登入，用 token 驗身；不出現任何人名） */}
          <Route path="/dashboard-share/:token" element={
            <Suspense fallback={Loading}><PublicDashboardPage /></Suspense>
          } />

          {/* 公開：活動介紹頁 */}
          <Route path="/activities" element={<ActivitiesPage />} />
          <Route path="/activities/:id" element={<ActivityDetailPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
