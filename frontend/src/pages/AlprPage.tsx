import { useState } from 'react'
import { AlertTriangle, ScanLine } from 'lucide-react'
import { CameraAiPanel } from '@/components/dashboard/CameraAiPanel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { DEMO_SAMPLE_PLATES } from '@/domain/plateUtils'
import type { GateDirection } from '@/domain/types'
import { useParkingStore } from '@/store/useParkingStore'

export function AlprPage() {
  const triggerGateRecognition = useParkingStore((s) => s.triggerGateRecognition)
  const gate = useParkingStore((s) => s.gate)
  const setSafetySensor = useParkingStore((s) => s.setSafetySensor)
  const confirmPassage = useParkingStore((s) => s.confirmPassage)

  const [direction, setDirection] = useState<GateDirection>('ENTRY')
  const [plate, setPlate] = useState('')

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Nhận diện biển số (ANPR Workbench)
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Kiểm thử luồng nhận diện biển số tự động (Simulation Mode — gắn nhãn DEMO rõ ràng)
          </p>
        </div>
        <Badge variant="demo">DEMO SIMULATION</Badge>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <CameraAiPanel />
        </div>

        <div className="lg:col-span-6">
          <Card className="h-full">
            <CardHeader>
              <CardTitle>Giả lập đầu vào Camera AI</CardTitle>
              <Badge variant="secondary">YOLOv8 + OCR (Mô phỏng)</Badge>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div>
                <label className="mb-1.5 block font-semibold">Hướng di chuyển qua cổng chung</label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={direction === 'ENTRY' ? 'default' : 'outline'}
                    onClick={() => setDirection('ENTRY')}
                  >
                    ENTRY — Xe vào bãi
                  </Button>
                  <Button
                    type="button"
                    variant={direction === 'EXIT' ? 'default' : 'outline'}
                    onClick={() => setDirection('EXIT')}
                  >
                    EXIT — Xe rời bãi
                  </Button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-semibold">Biển số giả lập</label>
                <Input
                  value={plate}
                  onChange={(e) => setPlate(e.target.value)}
                  placeholder="VD: 51G-889.10 (để trống để tự chọn biển hợp lệ)"
                  className="font-mono"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {DEMO_SAMPLE_PLATES.map((p) => (
                    <button
                      key={p.plate}
                      type="button"
                      onClick={() => setPlate(p.plate)}
                      className="rounded border border-slate-200 dark:border-slate-700 px-2 py-0.5 font-mono text-[11px] hover:border-emerald-500 hover:text-emerald-600"
                    >
                      {p.plate}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  disabled={gate.stage !== 'IDLE'}
                  onClick={() => triggerGateRecognition({ direction, plateInput: plate })}
                >
                  <ScanLine className="h-4 w-4" />
                  Chạy nhận diện mô phỏng
                </Button>
                <Button
                  variant="outline"
                  disabled={gate.stage !== 'IDLE'}
                  onClick={() => triggerGateRecognition({ direction, forceFail: true })}
                >
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  Giả lập lỗi nhận diện
                </Button>
              </div>

              {gate.stage !== 'IDLE' && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2">
                  <div className="font-semibold text-amber-900 dark:text-amber-200">
                    Cổng đang mở cho xe {gate.pendingPlate} ({gate.pendingDirection})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={gate.safetySensorBlocked ? 'warning' : 'outline'}
                      onClick={() => setSafetySensor(!gate.safetySensorBlocked)}
                    >
                      {gate.safetySensorBlocked ? 'Xác nhận IR-G2 thông thoáng' : 'IR-G2 đã thông thoáng'}
                    </Button>
                    <Button size="sm" onClick={() => confirmPassage()}>
                      Hoàn tất qua cổng
                    </Button>
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-slate-600 dark:text-slate-400">
                <strong>Lưu ý minh bạch:</strong> Kết quả nhận diện ở trang này được tạo bởi Simulation
                Engine để kiểm thử UI và nghiệp vụ. Khi chuyển <code>VITE_USE_MOCK=false</code>, yêu
                cầu sẽ gọi trực tiếp FastAPI AI Engine trên cổng <code>8888</code>.
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
