// Supabase client（全站只建立一次）、分批工具、登入登出、共用常數
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('請在 .env.local 設定 VITE_SUPABASE_URL 與 VITE_SUPABASE_ANON_KEY')
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: {
    // 強制繞過瀏覽器 HTTP 快取，確保每次查詢都取得最新資料
    fetch: (url, options = {}) => fetch(url, { ...options, cache: 'no-store' }),
  },
})

// ─── Pagination / batch helpers ───────────────────────────

// 分批工具：approvalApi.js 也沿用（export 出去，不另寫一份）
export const chunk = (arr, n) => {
  const out = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

// ─── Auth ─────────────────────────────────────────────────

export async function signIn(email, password) {
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

export async function signOut() {
  await supabase.auth.signOut()
}

// canary 監控假活動固定用這個 event_id（見 canary/sql/create_canary_fixtures.sql），只有這一筆
// 前台／後台任何一支查 events 表的函式，只要結果會被使用者看到，都要排除這筆
export const CANARY_EVENT_ID = 'ca000000-0000-0000-0000-000000000001'
