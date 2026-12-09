import { useState } from 'react'
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, CheckCircle2, ShieldAlert } from 'lucide-react'
import { CameraAiPanel } from '@/components/dashboard/CameraAiPanel'
import { DeviceStatusPanel } from '@/components/dashboard/DeviceStatusPanel'
import { ParkingLot2D } from '@/components/dashboard/ParkingLot2D'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { DEMO_SAMPLE_PLATES } from '@/domain/plateUtils'
import { useParkingStore } from '@/store/useParkingStore'

export function LiveMonitoringPage() {
  const gate = useParkingStore((s) => s.gate)
  const triggerGateRecognition = useParkingStore((s) => s.triggerGateRecognition)
  const reviewRecognition = useParkingStore((s) => s.reviewRecognition)
  const setSafetySensor = useParkingStore((s) => s.setSafetySensor)
  const confirmPassage = useParkingStore((s) => s.confirmPassage)
  const cancelGateProcess = useParkingStore((s) => s.cancelGateProcess)

  const [plateInput, setPlateInput] = useState('')
  const [reviewPlate, setReviewPlate] = useState('')

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Giám sát trực tiếp &amp; Điều khiển cổng chung
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Trung tâm vận hành thời gian thực: kiểm thử luồng vào/ra, vùng an toàn IR-G2 và sự cố thiết bị
          </p>
        </div>
        <Badge variant={gate.stage === 'IDLE' ? 'default' : 'warning'}>
          Cổng chung: {gate.stage === 'IDLE' ? 'Sẵn sàng' : `Đang xử lý (${gate.pendingPlate})`}
        </Badge>
      </div>

      {/* Interactive Gate Simulator Console */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Bảng điều khiển mô phỏng luồng cổng chung (Single Gate Lock)</CardTitle>
          <Badge variant="demo">SIMULATION CONSOLE</Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Input
              value={plateInput}
              onChange={(e) => setPlateInput(e.target.value)}
              placeholder="Nhập biển số tùy chọn (VD: 51G-889.10) hoặc để trống để tự chọn..."
              className="sm:max-w-sm font-mono"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => triggerGateRecognition({ direction: 'ENTRY', plateInput })}
                disabled={gate.stage !== 'IDLE'}
              >
                <ArrowDownToLine className="h-4 w-4" />
                Mô phỏng xe vào
              </Button>
              <Button
                variant="outline"
                onClick={() => triggerGateRecognition({ direction: 'EXIT', plateInput })}
                disabled={gate.stage !== 'IDLE'}
              >
                <ArrowUpFromLine className="h-4 w-4" />
                Mô phỏng xe ra
              </Button>
              <Button
                variant="outline"
                onClick={() => triggerGateRecognition({ direction: 'ENTRY', forceFail: true })}
                disabled={gate.stage !== 'IDLE'}
              >
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Mô phỏng lỗi OCR
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500">Biển số mẫu nhanh:</span>
            {DEMO_SAMPLE_PLATES.map((p) => (
              <button
                key={p.plate}
                type="button"
                onClick={() => setPlateInput(p.plate)}
                className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-0.5 font-mono text-[11px] hover:border-emerald-500 hover:text-emerald-600"
              >
                {p.plate}
              </button>
            ))}
          </div>

          {gate.stage !== 'IDLE' && gate.needsManualReview && gate.recognitionId && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  Độ tin cậy nhận diện thấp ({Math.round(gate.pendingConfidence * 100)}%) cho biển số gợi ý{' '}
                  <strong className="font-mono">{gate.pendingPlate ?? '---'}</strong>. Vui lòng kiểm tra thủ công:
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={reviewPlate || gate.pendingPlate || ''}
                  onChange={(e) => setReviewPlate(e.target.value)}
                  placeholder="Biển số xác thực"
                  className="h-8 w-36 font-mono text-xs"
                />
                <Button
                  size="sm"
                  onClick={() =>
                    void reviewRecognition({
                      recognitionId: gate.recognitionId!,
                      decision: 'APPROVE',
                      licensePlate: reviewPlate || gate.pendingPlate || '',
                    })
                  }
                >
                  Duyệt biển số
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void reviewRecognition({
                      recognitionId: gate.recognitionId!,
                      decision: 'REJECT',
                    })
                  }
                >
                  Từ chối
                </Button>
              </div>
            </div>
          )}

          {gate.stage !== 'IDLE' && !gate.needsManualReview && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  Bước xác nhận an toàn cho <strong className="font-mono">{gate.pendingPlate}</strong>:
                  Trạng thái IR-G2 hiện là{' '}
                  <strong>{gate.safetySensorBlocked ? 'CÓ VẬT CẢN (Chặn đóng)' : 'THÔNG THOÁNG'}</strong>.
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={gate.safetySensorBlocked ? 'warning' : 'outline'}
                  onClick={() => setSafetySensor(!gate.safetySensorBlocked)}
                >
                  {gate.safetySensorBlocked ? '1. Xác nhận IR-G2 thông thoáng' : 'Bật lại vật cản IR-G2'}
                </Button>
                <Button size="sm" onClick={() => confirmPassage()}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  2. Đóng cổng &amp; Chốt phiên
                </Button>
                <Button size="sm" variant="ghost" onClick={() => cancelGateProcess()}>
                  Hủy lượt
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <ParkingLot2D />
        </div>
        <div className="lg:col-span-5">
          <CameraAiPanel />
        </div>
      </div>

      <DeviceStatusPanel />
    </div>
  )
}
