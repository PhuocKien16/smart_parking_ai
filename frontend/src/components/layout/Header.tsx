import { useEffect, useState } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import {
  Bell,
  CheckCheck,
  Clock,
  LogOut,
  Menu,
  Moon,
  Sun,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { getBreadcrumbForPath } from '@/config/navigation'
import { cn, formatTime } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'
import { API_CONFIG } from '@/services/config'

interface HeaderProps {
  onOpenMobileMenu: () => void
}

export function Header({ onOpenMobileMenu }: HeaderProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const theme = useParkingStore((s) => s.theme)
  const toggleTheme = useParkingStore((s) => s.toggleTheme)
  const notifications = useParkingStore((s) => s.notifications)
  const markAllNotificationsRead = useParkingStore((s) => s.markAllNotificationsRead)
  const currentUser = useParkingStore((s) => s.currentUser)
  const users = useParkingStore((s) => s.users)
  const loginDemoUser = useParkingStore((s) => s.loginDemoUser)
  const logout = useParkingStore((s) => s.logout)
  const devices = useParkingStore((s) => s.devices)
  const simulationMode = useParkingStore((s) => s.settings.simulationMode)
  const connection = useParkingStore((s) => s.connection)
  const wsConnected = useParkingStore((s) => s.wsConnected)
  const lastSyncedAt = useParkingStore((s) => s.lastSyncedAt)

  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const unreadCount = notifications.filter((n) => !n.read).length
  const anyRequiredOffline = connection === 'offline' || devices.some((d) => d.requiredForGate && d.status === 'OFFLINE')
  const pageTitle = getBreadcrumbForPath(location.pathname)

  const dateText = now.toLocaleDateString('vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  const timeText = now.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm px-4 lg:px-6">
      {/* Left: Mobile button + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Mở menu điều hướng"
          className="inline-flex lg:hidden h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-500 dark:text-slate-400">Trang chủ</span>
          <span className="hidden sm:inline text-slate-400">/</span>
          <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
            {pageTitle}
          </span>
        </nav>
      </div>

      {/* Right: Date/time + Badges + Notifications + Theme + Avatar */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Current Date & Time */}
        <div className="hidden xl:flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300">
          <Clock className="h-3.5 w-3.5 text-slate-400" />
          <span>{dateText}</span>
          <span className="text-slate-300 dark:text-slate-700">•</span>
          <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
            {timeText}
          </span>
        </div>

        {/* Simulation Mode Indicator */}
        {simulationMode && (
          <span className="hidden sm:inline-flex items-center rounded-md border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
            Simulation Mode
          </span>
        )}

        {/* System Connection & Last Sync Indicator */}
        <span
          title={lastSyncedAt ? `Đồng bộ gần nhất: ${formatTime(lastSyncedAt)}` : 'Chưa đồng bộ dữ liệu'}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
            anyRequiredOffline
              ? 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
              : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300',
          )}
        >
          {anyRequiredOffline ? (
            <WifiOff className="h-3.5 w-3.5" />
          ) : (
            <Wifi className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">
            {anyRequiredOffline
              ? 'Cảnh báo'
              : API_CONFIG.useMock
                ? 'Online'
                : wsConnected
                  ? 'Online'
                  : 'REST • WS ngắt'}
          </span>
          {!API_CONFIG.useMock && lastSyncedAt && (
            <span className="hidden md:inline font-mono text-[10.5px] opacity-80">
              • {formatTime(lastSyncedAt)}
            </span>
          )}
        </span>

        {/* Notifications Dropdown */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label="Thông báo hệ thống"
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={8}
              className="z-50 w-80 sm:w-96 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-xl"
            >
              <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Thông báo ({notifications.length})
                </span>
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 hover:text-emerald-700"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Đánh dấu đã đọc
                </button>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {notifications.slice(0, 8).map((n) => (
                  <div
                    key={n.id}
                    className={cn(
                      'px-2.5 py-2 text-xs',
                      !n.read && 'bg-emerald-50/40 dark:bg-emerald-950/20',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {n.title}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        {formatTime(n.timestamp)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                      {n.message}
                    </p>
                  </div>
                ))}
              </div>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        {/* Theme Switcher */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Chuyển đổi giao diện Sáng / Tối"
          title={theme === 'light' ? 'Chuyển sang Dark Mode' : 'Chuyển sang Light Mode'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-400" />}
        </button>

        {/* User Profile Dropdown */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label="Tài khoản người dùng"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/70 border border-emerald-200 dark:border-emerald-700 text-xs font-bold text-emerald-800 dark:text-emerald-200 hover:opacity-90"
            >
              {currentUser?.avatarInitials ?? 'AD'}
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={8}
              className="z-50 w-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 shadow-xl text-sm"
            >
              <div className="px-2.5 py-2 border-b border-slate-100 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-slate-100 text-xs">
                  {currentUser?.fullName ?? 'Chưa đăng nhập'}
                </div>
                <div className="text-[11px] text-slate-500">{currentUser?.email}</div>
              </div>

              <div className="px-2 pt-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                Chuyển nhanh tài khoản demo
              </div>
              {users.map((u) => (
                <DropdownMenu.Item
                  key={u.id}
                  disabled={!API_CONFIG.useMock}
                  onSelect={() => loginDemoUser(u.email)}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 outline-none"
                >
                  <span className="flex items-center gap-2 truncate">
                    <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="truncate">{u.fullName}</span>
                  </span>
                  <span className="ml-2 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold">
                    {u.role}
                  </span>
                </DropdownMenu.Item>
              ))}

              <DropdownMenu.Separator className="my-1 h-px bg-slate-100 dark:bg-slate-800" />
              <DropdownMenu.Item
                onSelect={() => {
                  logout()
                  navigate('/login')
                }}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 outline-none"
              >
                <LogOut className="h-3.5 w-3.5" />
                Đăng xuất
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </header>
  )
}
