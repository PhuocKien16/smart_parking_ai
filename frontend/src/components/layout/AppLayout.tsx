import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { Navigate, Outlet } from 'react-router-dom'
import { Header } from './Header'
import { Sidebar } from './Sidebar'
import { cn } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const currentUser = useParkingStore((s) => s.currentUser)
  const lastToast = useParkingStore((s) => s.lastToast)
  const clearToast = useParkingStore((s) => s.clearToast)
  const authLoading = useParkingStore((s) => s.authLoading)
  const connection = useParkingStore((s) => s.connection)
  const connectionError = useParkingStore((s) => s.connectionError)
  const dataLoaded = useParkingStore((s) => s.dataLoaded)
  const busy = useParkingStore((s) => s.busy)
  const refresh = useParkingStore((s) => s.refreshFromApi)

  useEffect(() => {
    if (!lastToast) return
    const timer = window.setTimeout(() => clearToast(), 4500)
    return () => window.clearTimeout(timer)
  }, [lastToast, clearToast])

  if (authLoading) return <p role="status" className="p-6">Đang khôi phục phiên đăng nhập…</p>
  if (!currentUser) {
    return <Navigate to="/login" replace />
  }

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-hidden bg-[#F5F7FA] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      <div className="flex min-w-0 max-w-full flex-1 flex-col overflow-x-hidden">
        <Header onOpenMobileMenu={() => setMobileOpen(true)} />

        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 px-3.5 py-4 sm:px-4 sm:py-5 lg:px-6">
          {connection === 'offline' && (
            <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {connectionError ?? 'Mất kết nối Backend.'} {dataLoaded && 'Dữ liệu hiển thị là lần đồng bộ gần nhất.'}
              <button className="ml-3 underline" onClick={() => void refresh()}>Thử lại</button>
            </div>
          )}
          {!dataLoaded && connection !== 'offline' && <p role="status">Đang tải dữ liệu Backend…</p>}
          {dataLoaded && (
            <div aria-busy={busy} className={busy || connection === 'offline' ? 'pointer-events-none opacity-70' : undefined}>
              <Outlet />
            </div>
          )}
        </main>
      </div>

      {/* Live Feedback Toast */}
      {lastToast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-md animate-in fade-in slide-in-from-bottom-2">
          <div
            className={cn(
              'flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs shadow-lg',
              lastToast.type === 'success' &&
                'border-emerald-200 bg-white dark:bg-slate-900 dark:border-emerald-800 text-slate-800 dark:text-slate-100',
              lastToast.type === 'error' &&
                'border-red-200 bg-white dark:bg-slate-900 dark:border-red-800 text-red-800 dark:text-red-200',
              lastToast.type === 'warning' &&
                'border-amber-200 bg-white dark:bg-slate-900 dark:border-amber-800 text-amber-900 dark:text-amber-200',
              lastToast.type === 'info' &&
                'border-slate-200 bg-white dark:bg-slate-900 dark:border-slate-700 text-slate-800 dark:text-slate-100',
            )}
          >
            {lastToast.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />}
            {lastToast.type === 'error' && <XCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />}
            {lastToast.type === 'warning' && <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />}
            {lastToast.type === 'info' && <Info className="h-4 w-4 shrink-0 text-sky-600 mt-0.5" />}
            <p className="flex-1 leading-relaxed font-medium">{lastToast.message}</p>
            <button
              type="button"
              onClick={clearToast}
              aria-label="Đóng thông báo"
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
