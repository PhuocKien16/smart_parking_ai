import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  BarChart3,
  BrainCircuit,
  Car,
  Clock,
  CreditCard,
  History,
  LayoutDashboard,
  ParkingSquare,
  ScanLine,
  Settings,
  Users,
} from 'lucide-react'

export interface NavItem {
  path: string
  label: string
  breadcrumb: string
  icon: LucideIcon
}

export interface NavGroup {
  title: string
  items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'TỔNG QUAN',
    items: [
      { path: '/', label: 'Dashboard', breadcrumb: 'Tổng quan', icon: LayoutDashboard },
      { path: '/live-monitoring', label: 'Giám sát trực tiếp', breadcrumb: 'Giám sát trực tiếp', icon: Activity },
    ],
  },
  {
    title: 'QUẢN LÝ BÃI XE',
    items: [
      { path: '/slots', label: 'Vị trí đỗ xe', breadcrumb: 'Vị trí đỗ xe', icon: ParkingSquare },
      { path: '/vehicles', label: 'Phương tiện', breadcrumb: 'Phương tiện', icon: Car },
      { path: '/sessions', label: 'Lượt gửi xe', breadcrumb: 'Lượt gửi xe', icon: Clock },
      { path: '/history', label: 'Lịch sử ra/vào', breadcrumb: 'Lịch sử ra/vào', icon: History },
    ],
  },
  {
    title: 'TRÍ TUỆ NHÂN TẠO',
    items: [
      { path: '/alpr', label: 'Nhận diện biển số', breadcrumb: 'Nhận diện biển số', icon: ScanLine },
      { path: '/ai-logs', label: 'Nhật ký AI', breadcrumb: 'Nhật ký AI', icon: BrainCircuit },
    ],
  },
  {
    title: 'QUẢN TRỊ',
    items: [
      { path: '/payments', label: 'Thanh toán', breadcrumb: 'Thanh toán', icon: CreditCard },
      { path: '/analytics', label: 'Thống kê', breadcrumb: 'Thống kê', icon: BarChart3 },
      { path: '/users', label: 'Người dùng', breadcrumb: 'Người dùng', icon: Users },
      { path: '/settings', label: 'Cài đặt', breadcrumb: 'Cài đặt', icon: Settings },
    ],
  },
]

export function getBreadcrumbForPath(pathname: string): string {
  for (const group of NAV_GROUPS) {
    const found = group.items.find((i) => i.path === pathname)
    if (found) return found.breadcrumb
  }
  return 'Tổng quan'
}
