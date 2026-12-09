import { formatLcdLine } from '@/domain/lcdUtils'
import { cn } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'

interface Lcd1602PreviewProps {
  compact?: boolean
}

export function Lcd1602Preview({ compact = false }: Lcd1602PreviewProps) {
  const lcd = useParkingStore((s) => s.lcd)
  const lcdDevice = useParkingStore((s) => s.devices.find((d) => d.id === 'lcd_1602'))
  const esp32Device = useParkingStore((s) => s.devices.find((d) => d.id === 'esp32'))

  const isOffline =
    lcd.mode === 'OFFLINE' ||
    lcdDevice?.status === 'OFFLINE' ||
    esp32Device?.status === 'OFFLINE'

  const line1 = isOffline ? formatLcdLine('SYSTEM OFFLINE') : formatLcdLine(lcd.line1)
  const line2 = isOffline ? formatLcdLine('CHECK DEVICES') : formatLcdLine(lcd.line2)

  return (
    <div className="rounded-xl border border-slate-700/80 bg-[#1B261C] p-2.5 shadow-inner">
      <div className="mb-1.5 flex items-center justify-between text-[10px] font-medium text-slate-400">
        <span className="uppercase tracking-wider">LCD 1602 I2C (2×16)</span>
        <span className="font-mono text-[9.5px] text-emerald-400/90">
          {isOffline ? 'OFFLINE' : lcd.mode}
        </span>
      </div>
      <div
        className={cn(
          'rounded-md border border-[#3a4f2b] px-3 py-2 font-mono tracking-[0.12em] select-text',
          compact ? 'text-[13px] leading-5' : 'text-[14px] leading-6',
          isOffline ? 'lcd-screen-offline' : 'lcd-screen',
        )}
        aria-label="Màn hình mô phỏng LCD 1602"
      >
        <div className="truncate font-bold whitespace-pre">{line1.padEnd(16, ' ')}</div>
        <div className="truncate font-bold whitespace-pre">{line2.padEnd(16, ' ')}</div>
      </div>
    </div>
  )
}
