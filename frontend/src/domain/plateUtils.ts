/**
 * Chuẩn hóa biển số xe Việt Nam (kế thừa logic từ alpr_engine.py).
 */
export function normalizeLicensePlate(input: string): string {
  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (cleaned.length < 6) return input.trim().toUpperCase()

  const car5 = cleaned.match(/^(\d{2}[A-Z])(\d{3})(\d{2})$/)
  if (car5) return `${car5[1]}-${car5[2]}.${car5[3]}`

  const car4 = cleaned.match(/^(\d{2}[A-Z])(\d{4})$/)
  if (car4) return `${car4[1]}-${car4[2]}`

  const moto = cleaned.match(/^(\d{2}[A-Z][A-Z0-9])(\d{3})(\d{2})$/)
  if (moto) return `${moto[1]}-${moto[2]}.${moto[3]}`

  return input.trim().toUpperCase()
}

export function isValidVnPlate(plate: string): boolean {
  const normalized = normalizeLicensePlate(plate)
  return /^\d{2}[A-Z][A-Z0-9]?-\d{3,4}(\.\d{2})?$/.test(normalized)
}

export const DEMO_SAMPLE_PLATES: Array<{ plate: string; color: string; owner: string }> = [
  { plate: '51A-123.45', color: '#334155', owner: 'Nguyễn Minh Quân' },
  { plate: '30E-684.22', color: '#2563EB', owner: 'Trần Thị Hải Yến' },
  { plate: '51G-889.10', color: '#059669', owner: 'Lê Hoàng Phúc' },
  { plate: '43A-512.79', color: '#475569', owner: 'Phạm Quốc Bảo' },
  { plate: '51K-345.67', color: '#0284C7', owner: 'Võ Thảo Vy' },
  { plate: '29A-771.09', color: '#1E293B', owner: 'Đặng Tuấn Kiệt' },
  { plate: '51H-204.88', color: '#0F766E', owner: 'Bùi Ngọc Hân' },
]
