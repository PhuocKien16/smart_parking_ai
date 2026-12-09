import { useState } from 'react'
import {
  Camera,
  CheckCircle2,
  Eye,
  Maximize2,
  Pause,
  Play,
  ScanLine,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { ALPRLog } from '@/domain/types'
import { cn, formatDateTime, formatTime } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'
import { API_CONFIG } from '@/services/config'

function SimulatedCameraFrame({
  log,
  paused,
  offline,
  large = false,
}: {
  log: ALPRLog | undefined
  paused: boolean
  offline: boolean
  large?: boolean
}) {
  const plateText = log?.licensePlate ?? 'KHÔNG ĐỌC ĐƯỢC'
  const failed = log?.status === 'FAILED'

  if (!API_CONFIG.useMock) {
    return (
      <div className={cn('flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#1B263B] text-slate-300', large ? 'aspect-[16/9]' : 'aspect-[16/9.4]')}>
        <Camera className="h-8 w-8" />
        <span className="text-xs">{offline ? 'Camera AI ngoại tuyến' : 'Chưa có luồng xem trước camera'}</span>
        <span className="text-[11px] text-slate-400">Kết quả nhận diện được đồng bộ từ Backend.</span>
      </div>
    )
  }

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden rounded-xl border border-slate-700/60 bg-[#1B263B]',
        large ? 'aspect-[16/9]' : 'aspect-[16/9.4]',
      )}
    >
      {offline ? (
        <div className="flex h-full flex-col items-center justify-center gap-2 bg-slate-900 text-slate-400">
          <Camera className="h-8 w-8 text-red-400" />
          <div className="text-xs font-semibold text-red-300">CAMERA AI NGOẠI TUYẾN</div>
          <div className="text-[11px] text-slate-500">Không có tín hiệu khung hình (mô phỏng)</div>
        </div>
      ) : (
        <svg viewBox="0 0 400 225" className="h-full w-full" aria-label="Khung hình Camera AI mô phỏng">
          {/* Background dark garage */}
          <rect width="400" height="225" fill="#1E293B" />
          <rect y="165" width="400" height="60" fill="#0F172A" />
          {/* Subtle grid */}
          <line x1="0" y1="165" x2="400" y2="165" stroke="#334155" strokeWidth="1" />

          {/* Front-view stylized car */}
          <path
            d="M115 92 L138 56 Q200 48 262 56 L285 92 Z"
            fill="#64748B"
            stroke="#94A3B8"
            strokeWidth="1.5"
          />
          <path d="M135 88 L150 64 Q200 58 250 64 L265 88 Z" fill="#334155" />
          <rect x="88" y="90" width="224" height="78" rx="18" fill="#475569" stroke="#64748B" strokeWidth="1.5" />
          {/* Headlights */}
          <rect x="102" y="106" width="38" height="16" rx="5" fill="#FEF9C3" fillOpacity="0.88" />
          <rect x="260" y="106" width="38" height="16" rx="5" fill="#FEF9C3" fillOpacity="0.88" />
          {/* Grille */}
          <rect x="150" y="106" width="100" height="14" rx="4" fill="#1E293B" />
          {/* Wheels */}
          <rect x="102" y="162" width="34" height="16" rx="4" fill="#020617" />
          <rect x="264" y="162" width="34" height="16" rx="4" fill="#020617" />

          {/* License plate */}
          <rect x="148" y="130" width="104" height="28" rx="4" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
          <text
            x="200"
            y="149"
            textAnchor="middle"
            fill={failed ? '#DC2626' : '#0F172A'}
            fontFamily="JetBrains Mono, monospace"
            fontSize="13.5"
            fontWeight="700"
          >
            {failed ? '???-???.??' : plateText}
          </text>

          {/* AI Detection Bounding Box */}
          <rect
            x="141"
            y="124"
            width="118"
            height="40"
            rx="4"
            fill="none"
            stroke={failed ? '#EF4444' : '#10B981'}
            strokeWidth="2"
            strokeDasharray={failed ? '5 3' : undefined}
          />
          {/* Corner markers */}
          <rect x="141" y="109" width="76" height="15" rx="3" fill={failed ? '#DC2626' : '#059669'} />
          <text
            x="179"
            y="119.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8.5"
            fontWeight="700"
          >
            {failed ? 'ERROR 38%' : `PLATE ${((log?.confidence ?? 0.982) * 100).toFixed(1)}%`}
          </text>
        </svg>
      )}

      {/* Top Overlay Badges */}
      <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5">
        <span className="rounded bg-slate-950/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
          CAM-01 • {log?.direction ?? 'ENTRY'}
        </span>
        <span className="rounded bg-rose-600/90 px-1.5 py-0.5 text-[9.5px] font-bold tracking-wider text-white">
          DEMO MÔ PHỎNG
        </span>
      </div>

      {/* Bottom Timestamp Overlay */}
      <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[10px] font-mono text-slate-300">
        <span className="rounded bg-slate-950/70 px-1.5 py-0.5">
          {paused ? 'TẠM DỪNG' : 'LIVE SIM'} • {log ? formatTime(log.timestamp) : '--:--:--'}
        </span>
        <span className="rounded bg-slate-950/70 px-1.5 py-0.5">
          {log?.processingMs ?? 142} ms
        </span>
      </div>
    </div>
  )
}

export function CameraAiPanel() {
  const alprLogs = useParkingStore((s) => s.alprLogs)
  const cameraDevice = useParkingStore((s) => s.devices.find((d) => d.id === 'camera_ai'))
  const paused = useParkingStore((s) => s.cameraPreviewPaused)
  const toggleCameraPreviewPaused = useParkingStore((s) => s.toggleCameraPreviewPaused)
  const triggerGateRecognition = useParkingStore((s) => s.triggerGateRecognition)

  const [detailOpen, setDetailOpen] = useState(false)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)

  const latest = alprLogs[0]
  const isOffline = cameraDevice?.status === 'OFFLINE'
  const isSuccess = latest?.status === 'SUCCESS'

  return (
    <>
      <Card className="flex h-full flex-col">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <CardTitle>Camera AI</CardTitle>
            <Badge variant={isOffline ? 'danger' : 'default'}>
              {isOffline ? 'Offline' : 'Online'}
            </Badge>
          </div>
          <Badge variant="demo">{API_CONFIG.useMock ? 'DEMO' : 'API'}</Badge>
        </CardHeader>

        <CardContent className="flex flex-1 flex-col justify-between gap-3">
          <SimulatedCameraFrame log={latest} paused={paused} offline={isOffline} />

          {/* Recognized Plate & Confidence Row */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {latest?.licensePlate ?? 'Không đọc được'}
              </div>
              <div className="flex items-center gap-1.5">
                <Badge variant={latest?.direction === 'EXIT' ? 'info' : 'secondary'}>
                  {latest?.direction === 'EXIT' ? 'EXIT' : 'ENTRY'}
                </Badge>
                <Badge variant={isSuccess ? 'default' : 'danger'}>
                  {((latest?.confidence ?? 0) * 100).toFixed(1)}%
                </Badge>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                {isSuccess ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-[#DC2626]" />
                )}
                {latest?.direction === 'EXIT' ? 'Xe ra' : 'Xe vào'} •{' '}
                {latest ? (isSuccess ? 'Nhận diện thành công' : 'Lỗi nhận diện') : 'Chưa có kết quả nhận diện'}
              </span>
              <span className="font-mono text-[11px]">
                {latest ? `${formatTime(latest.timestamp)} • ${latest.processingMs}ms` : '--'}
              </span>
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
            <Button
              size="sm"
              className="flex-1"
              onClick={() => triggerGateRecognition({ direction: 'ENTRY' })}
            >
              <ScanLine className="h-3.5 w-3.5" />
              {API_CONFIG.useMock ? 'Quét mô phỏng' : 'Quét AI'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={toggleCameraPreviewPaused}
              title={paused ? 'Tiếp tục xem trước' : 'Tạm dừng xem trước'}
            >
              {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDetailOpen(true)}
              title="Xem chi tiết nhận diện"
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setFullscreenOpen(true)}
              title="Xem toàn màn hình"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Detail Dialog */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Chi tiết kết quả nhận diện ANPR
              <Badge variant="demo">{latest?.isSimulated ? 'DEMO' : 'API'}</Badge>
            </DialogTitle>
            <DialogDescription>
              {API_CONFIG.useMock ? 'Kết quả được tạo từ bộ mô phỏng Simulation Mode.' : 'Kết quả được ghi nhận và lưu tại Backend.'}
            </DialogDescription>
          </DialogHeader>
          {latest && (
            <div className="space-y-3 text-xs">
              <SimulatedCameraFrame log={latest} paused={paused} offline={isOffline} />
              <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
                <div>
                  <span className="text-slate-500">Biển số nhận diện</span>
                  <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white">
                    {latest.licensePlate ?? 'Không đọc được'}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Độ tin cậy</span>
                  <div className="mt-0.5 font-semibold text-emerald-600">
                    {(latest.confidence * 100).toFixed(1)}%
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Hướng di chuyển</span>
                  <div className="mt-0.5 font-semibold">{latest.direction}</div>
                </div>
                <div>
                  <span className="text-slate-500">Thời gian xử lý</span>
                  <div className="mt-0.5 font-mono font-semibold">{latest.processingMs} ms</div>
                </div>
                <div>
                  <span className="text-slate-500">Thời điểm quét</span>
                  <div className="mt-0.5">{formatDateTime(latest.timestamp)}</div>
                </div>
                <div>
                  <span className="text-slate-500">Phiên liên kết</span>
                  <div className="mt-0.5 font-mono">{latest.sessionId ?? 'Chưa gắn phiên'}</div>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    triggerGateRecognition({ direction: 'ENTRY', forceFail: true })
                  }}
                >
                  Mô phỏng lỗi đọc biển số
                </Button>
                <Button
                  size="sm"
                  onClick={() => triggerGateRecognition({ direction: 'ENTRY' })}
                >
                  Quét lại mô phỏng
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Fullscreen Preview Dialog */}
      <Dialog open={fullscreenOpen} onOpenChange={setFullscreenOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Camera AI Cổng Chung — Xem mở rộng
              <Badge variant="demo">{API_CONFIG.useMock ? 'DEMO MÔ PHỎNG' : 'API'}</Badge>
            </DialogTitle>
            <DialogDescription>
              {API_CONFIG.useMock ? 'Luồng xem trước ANPR (Simulation Mode).' : 'Chưa có luồng xem trước video; kết quả AI được lấy từ API.'}
            </DialogDescription>
          </DialogHeader>
          <SimulatedCameraFrame log={latest} paused={paused} offline={isOffline} large />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-mono text-sm font-bold">
              Kết quả gần nhất: {latest?.licensePlate ?? 'Không đọc được'} (
              {((latest?.confidence ?? 0) * 100).toFixed(1)}%)
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={toggleCameraPreviewPaused}>
                {paused ? 'Tiếp tục' : 'Tạm dừng'}
              </Button>
              <Button size="sm" onClick={() => triggerGateRecognition({ direction: 'ENTRY' })}>
                Quét mô phỏng
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
