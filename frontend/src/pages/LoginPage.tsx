import { useEffect, useState } from 'react'
import { Lock, Mail } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useParkingStore } from '@/store/useParkingStore'
import { API_CONFIG } from '@/services/config'

const DEMO_ACCOUNTS = [
  { email: 'admin@smartparking.vn', pass: 'Admin@123', role: 'ADMIN', label: 'Quản trị viên' },
  { email: 'operator@smartparking.vn', pass: 'Operator@123', role: 'OPERATOR', label: 'Nhân viên vận hành' },
  { email: 'viewer@smartparking.vn', pass: 'Viewer@123', role: 'VIEWER', label: 'Giám sát viên' },
]

export function LoginPage() {
  const loginDemoUser = useParkingStore((s) => s.loginDemoUser)
  const login = useParkingStore((s) => s.login)
  const currentUser = useParkingStore((s) => s.currentUser)
  const navigate = useNavigate()

  const [email, setEmail] = useState('admin@smartparking.vn')
  const [password, setPassword] = useState(API_CONFIG.useMock ? 'Admin@123' : '')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => { if (currentUser) navigate('/', { replace: true }) }, [currentUser, navigate])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setPending(true)
    const ok = await login(email, password)
    setPending(false)
    if (!ok) {
      setError(useParkingStore.getState().lastToast?.message ?? 'Email hoặc mật khẩu không hợp lệ.')
      return
    }
    navigate('/')
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F5F7FA] dark:bg-[#0B1120] p-4">
      <Card className="w-full max-w-md p-6 shadow-lg">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#059669] text-white font-bold text-2xl shadow-sm">
            P
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">Smart Parking AI</h1>
            <p className="text-xs text-slate-500">Hệ thống Quản lý Bãi đỗ xe Thông minh</p>
          </div>
        </div>

        <form onSubmit={handleLogin} className="space-y-3.5 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Email đăng nhập
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setError('')
                }}
                className="pl-9"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Mật khẩu
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-9"
                required
              />
            </div>
          </div>

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}

          <Button type="submit" disabled={pending} className="w-full h-10">
            {pending ? 'Đang đăng nhập…' : 'Đăng nhập hệ thống'}
          </Button>
        </form>

        {API_CONFIG.useMock && <div className="mt-5 border-t border-slate-200 dark:border-slate-800 pt-4">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Đăng nhập nhanh tài khoản Demo
          </div>
          <div className="space-y-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  loginDemoUser(acc.email)
                  navigate('/')
                }}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-left text-xs hover:border-emerald-500 transition-colors"
              >
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">{acc.label}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {acc.email} / {acc.pass}
                  </div>
                </div>
                <Badge variant="default">{acc.role}</Badge>
              </button>
            ))}
          </div>
        </div>}
      </Card>
    </div>
  )
}
