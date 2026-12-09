import { ChevronLeft, ChevronRight, LogOut, X } from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { NAV_GROUPS } from '@/config/navigation'
import { cn } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'

interface SidebarProps {
  mobileOpen: boolean
  onCloseMobile: () => void
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const collapsed = useParkingStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useParkingStore((s) => s.toggleSidebar)
  const currentUser = useParkingStore((s) => s.currentUser)
  const logout = useParkingStore((s) => s.logout)
  const devices = useParkingStore((s) => s.devices)
  const simulationMode = useParkingStore((s) => s.settings.simulationMode)
  const navigate = useNavigate()

  const anyRequiredOffline = devices.some((d) => d.requiredForGate && d.status === 'OFFLINE')

  const handleLogout = () => {
    logout()
    onCloseMobile()
    navigate('/login')
  }

  const renderSidebarBody = (isMobile = false) => {
    const isCollapsed = !isMobile && collapsed

    return (
      <div className="flex h-full flex-col bg-[#0F172A] text-slate-200 select-none">
        {/* Branding Header */}
        <div
          className={cn(
            'flex h-16 items-center border-b border-slate-800/80 px-4',
            isCollapsed ? 'justify-center px-2' : 'justify-between',
          )}
        >
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#059669] text-white font-bold text-lg shadow-sm">
              P
            </div>
            {!isCollapsed && (
              <div className="min-w-0 leading-tight">
                <div className="truncate text-[15px] font-bold tracking-tight text-white">
                  Smart Parking
                </div>
                <div className="truncate text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400">
                  AI MANAGEMENT
                </div>
              </div>
            )}
          </div>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Đóng thanh điều hướng"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          ) : (
            !isCollapsed && (
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label="Thu gọn thanh bên"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed on desktop */}
        {isCollapsed && (
          <div className="flex justify-center border-b border-slate-800/70 py-2">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Mở rộng thanh bên"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          <TooltipProvider delayDuration={150}>
            {NAV_GROUPS.map((group) => (
              <div key={group.title}>
                {!isCollapsed ? (
                  <div className="mb-1.5 px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                    {group.title}
                  </div>
                ) : (
                  <div className="my-2 mx-auto h-px w-7 bg-slate-800" />
                )}
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon
                    const linkEl = (
                      <NavLink
                        to={item.path}
                        end={item.path === '/'}
                        onClick={isMobile ? onCloseMobile : undefined}
                        className={({ isActive }) =>
                          cn(
                            'group flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                            isCollapsed && 'justify-center px-0 py-2.5',
                            isActive
                              ? 'bg-[#059669] text-white shadow-sm'
                              : 'text-slate-300 hover:bg-slate-800/80 hover:text-white',
                          )
                        }
                      >
                        <Icon className="h-[18px] w-[18px] shrink-0" />
                        {!isCollapsed && <span className="truncate">{item.label}</span>}
                      </NavLink>
                    )

                    return (
                      <li key={item.path}>
                        {isCollapsed ? (
                          <Tooltip>
                            <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
                            <TooltipContent side="right">{item.label}</TooltipContent>
                          </Tooltip>
                        ) : (
                          linkEl
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </TooltipProvider>
        </nav>

        {/* Footer: Connection Status & User Controls */}
        <div className="border-t border-slate-800/90 p-3 space-y-2.5">
          <div
            className={cn(
              'flex items-center gap-2 rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-2 text-xs',
              isCollapsed && 'justify-center px-0',
            )}
            title={
              anyRequiredOffline
                ? 'Cảnh báo: Thiết bị cổng ngoại tuyến'
                : simulationMode
                  ? 'Hệ thống mô phỏng đang hoạt động'
                  : 'Đã kết nối Backend FastAPI :8888'
            }
          >
            <span
              className={cn(
                'h-2 w-2 shrink-0 rounded-full',
                anyRequiredOffline ? 'bg-red-500' : 'bg-emerald-500',
              )}
            />
            {!isCollapsed && (
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-slate-200">
                  {anyRequiredOffline
                    ? 'Thiết bị gián đoạn'
                    : simulationMode
                      ? 'Hệ thống mô phỏng'
                      : 'Kết nối trực tiếp'}
                </div>
                <div className="truncate text-[10.5px] text-slate-400">
                  API mục tiêu :8888
                </div>
              </div>
            )}
          </div>

          {currentUser && (
            <div
              className={cn(
                'flex items-center gap-2.5 px-1',
                isCollapsed ? 'flex-col justify-center gap-2' : 'justify-between',
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-600/20 border border-emerald-500/40 text-xs font-semibold text-emerald-300">
                  {currentUser.avatarInitials}
                </div>
                {!isCollapsed && (
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-xs font-medium text-white">
                      {currentUser.fullName}
                    </div>
                    <div className="truncate text-[10.5px] text-slate-400">{currentUser.role}</div>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-red-400 transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:block shrink-0 border-r border-slate-800 transition-[width] duration-200',
          collapsed ? 'w-[72px]' : 'w-[248px]',
        )}
      >
        <div className="sticky top-0 h-screen">{renderSidebarBody(false)}</div>
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-[260px] max-w-[85vw] shadow-2xl">
            {renderSidebarBody(true)}
          </div>
        </div>
      )}
    </>
  )
}
