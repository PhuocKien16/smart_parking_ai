import type { LCDState } from './types'

const MAX_LCD_COLS = 16

/**
 * Chuẩn hóa chuỗi hiển thị trên màn hình LCD 1602:
 * tối đa 16 ký tự mỗi dòng, không dấu tiếng Việt để hiển thị đúng chuẩn HD44780.
 */
export function formatLcdLine(raw: string): string {
  const ascii = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7E]/g, ' ')
    .trim()
  return ascii.slice(0, MAX_LCD_COLS)
}

export function buildLcdState(
  mode: LCDState['mode'],
  freeSlots: number,
  totalSlots = 4,
  plate?: string | null,
): LCDState {
  const freeText = `FREE: ${freeSlots}/${totalSlots}`
  const now = new Date().toISOString()

  switch (mode) {
    case 'OFFLINE':
      return {
        line1: formatLcdLine('SYSTEM OFFLINE'),
        line2: formatLcdLine('CHECK DEVICES'),
        mode,
        updatedAt: now,
      }
    case 'SCANNING':
      return {
        line1: formatLcdLine('SCANNING...'),
        line2: formatLcdLine(freeText),
        mode,
        updatedAt: now,
      }
    case 'FULL':
      return {
        line1: formatLcdLine('PARKING FULL'),
        line2: formatLcdLine(`FREE: 0/${totalSlots}`),
        mode,
        updatedAt: now,
      }
    case 'PLATE_ERROR':
      return {
        line1: formatLcdLine('PLATE ERROR'),
        line2: formatLcdLine('RETRY AT GATE'),
        mode,
        updatedAt: now,
      }
    case 'IN':
      return {
        line1: formatLcdLine(`IN: ${plate ?? 'UNKNOWN'}`),
        line2: formatLcdLine(freeText),
        mode,
        updatedAt: now,
      }
    case 'OUT':
      return {
        line1: formatLcdLine(`OUT:${plate ?? 'UNKNOWN'}`),
        line2: formatLcdLine(freeText),
        mode,
        updatedAt: now,
      }
    case 'READY':
    default:
      return {
        line1: formatLcdLine('SMART PARKING'),
        line2: formatLcdLine(freeText),
        mode: 'READY',
        updatedAt: now,
      }
  }
}
