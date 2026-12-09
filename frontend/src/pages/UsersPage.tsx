import { ShieldCheck, UserCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { UserRole } from '@/domain/types'
import { formatDateTime } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'
import { API_CONFIG } from '@/services/config'

export function UsersPage() {
  const users = useParkingStore((s) => s.users)
  const currentUser = useParkingStore((s) => s.currentUser)
  const updateUserRole = useParkingStore((s) => s.updateUserRole)
  const loginDemoUser = useParkingStore((s) => s.loginDemoUser)

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Quản lý người dùng &amp; Phân quyền</h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Quản lý tài khoản vận hành và kiểm thử phân quyền demo (ADMIN, OPERATOR, VIEWER)
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#059669]" />
            Danh sách tài khoản hệ thống
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Người dùng</th>
                  <th className="py-2.5 px-3">Email</th>
                  <th className="py-2.5 px-3">Vai trò</th>
                  <th className="py-2.5 px-3">Trạng thái</th>
                  <th className="py-2.5 px-3">Đăng nhập gần nhất</th>
                  <th className="py-2.5 pl-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-500">Chưa có tài khoản.</td></tr>}
                {users.map((u) => {
                  const isCurrent = currentUser?.id === u.id
                  return (
                    <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/70 text-[11px] font-bold text-emerald-700 dark:text-emerald-200">
                            {u.avatarInitials}
                          </span>
                          <span>{u.fullName}</span>
                          {isCurrent && <Badge variant="info">Đang dùng</Badge>}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono">{u.email}</td>
                      <td className="py-2.5 px-3">
                        <select
                          aria-label={`Đổi vai trò cho ${u.fullName}`}
                          value={u.role}
                          onChange={(e) => updateUserRole(u.id, e.target.value as UserRole)}
                          className="h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-medium"
                        >
                          <option value="ADMIN">ADMIN</option>
                          <option value="STAFF">STAFF</option>
                          <option value="OPERATOR">OPERATOR</option>
                          <option value="VIEWER">VIEWER</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge variant="default">{u.status}</Badge>
                      </td>
                      <td className="py-2.5 px-3 text-slate-500">{formatDateTime(u.lastLoginAt)}</td>
                      <td className="py-2.5 pl-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isCurrent || !API_CONFIG.useMock}
                          onClick={() => loginDemoUser(u.email)}
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Chuyển sang
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
