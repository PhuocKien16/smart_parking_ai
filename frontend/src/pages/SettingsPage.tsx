import { useEffect, useState } from 'react'
import { RotateCcw, Save, Server } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useParkingStore } from '@/store/useParkingStore'
import { API_CONFIG } from '@/services/config'

export function SettingsPage() {
  const settings = useParkingStore((s) => s.settings)
  const updateSettings = useParkingStore((s) => s.updateSettings)
  const resetDemoData = useParkingStore((s) => s.resetDemoData)

  const [baseFee, setBaseFee] = useState(String(settings.baseFeeVnd))
  const [hourlyFee, setHourlyFee] = useState(String(settings.hourlyFeeVnd))
  const [monthlyFree, setMonthlyFree] = useState(settings.monthlyFreeExit)

  useEffect(() => {
    setBaseFee(String(settings.baseFeeVnd))
    setHourlyFee(String(settings.hourlyFeeVnd))
    setMonthlyFree(settings.monthlyFreeExit)
  }, [settings.baseFeeVnd, settings.hourlyFeeVnd, settings.monthlyFreeExit])

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    updateSettings({
      baseFeeVnd: Math.max(0, Number(baseFee) || 5000),
      hourlyFeeVnd: Math.max(0, Number(hourlyFee) || 5000),
      monthlyFreeExit: monthlyFree,
    })
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Cài đặt hệ thống</h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Cấu hình biểu phí gửi xe, chế độ mô phỏng và tham số kết nối Backend FastAPI cổng 8888
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Biểu phí &amp; Nghiệp vụ tính tiền</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div>
                <label className="mb-1 block font-medium">Phí cơ bản giờ đầu (VNĐ)</label>
                <Input
                  type="number"
                  value={baseFee}
                  onChange={(e) => setBaseFee(e.target.value)}
                  min={0}
                  step={1000}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Phí mỗi giờ tiếp theo (VNĐ)</label>
                <Input
                  type="number"
                  value={hourlyFee}
                  onChange={(e) => setHourlyFee(e.target.value)}
                  min={0}
                  step={1000}
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={monthlyFree}
                  onChange={(e) => setMonthlyFree(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                />
                <span>Miễn phí theo lượt khi phương tiện có vé tháng hợp lệ</span>
              </label>
              <Button type="submit">
                <Save className="h-4 w-4" />
                Lưu cấu hình biểu phí
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#059669]" />
              Cấu hình kết nối &amp; Quy hoạch Port
            </CardTitle>
            <Badge variant="warning">{settings.simulationMode ? 'Simulation Mode' : 'Live API'}</Badge>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 font-mono">
              <div className="flex justify-between">
                <span className="text-slate-500">Frontend Port:</span>
                <span className="font-bold">5174</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">VITE_API_BASE_URL:</span>
                <span className="font-bold text-[#059669]">{settings.apiBaseUrl}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">VITE_WS_URL:</span>
                <span className="font-bold text-[#059669]">{settings.wsUrl}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">PostgreSQL Target:</span>
                <span className="font-bold">localhost:5432</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">VITE_USE_MOCK:</span>
                <span className="font-bold">{String(API_CONFIG.useMock)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">BACKEND_SIMULATION:</span>
                <span className="font-bold">{String(settings.simulationMode)}</span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-slate-500">Khôi phục dữ liệu mẫu về trạng thái mặc định:</span>
              <Button variant="outline" size="sm" disabled={!API_CONFIG.useMock} onClick={resetDemoData}>
                <RotateCcw className="h-3.5 w-3.5" />
                Đặt lại dữ liệu demo
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
