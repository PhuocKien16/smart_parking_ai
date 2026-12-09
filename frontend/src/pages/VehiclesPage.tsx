import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { normalizeLicensePlate } from '@/domain/plateUtils'
import { formatDateTime } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'

export function VehiclesPage() {
  const vehicles = useParkingStore((s) => s.vehicles)
  const sessions = useParkingStore((s) => s.sessions)
  const addVehicle = useParkingStore((s) => s.addVehicle)

  const [query, setQuery] = useState('')
  const [ticketFilter, setTicketFilter] = useState<'ALL' | 'MONTHLY' | 'VISITOR'>('ALL')
  const [openAdd, setOpenAdd] = useState(false)

  const [plate, setPlate] = useState('')
  const [owner, setOwner] = useState('')
  const [phone, setPhone] = useState('')
  const [ticketType, setTicketType] = useState<'VISITOR' | 'MONTHLY'>('MONTHLY')
  const [vehicleType, setVehicleType] = useState<'CAR' | 'SUV' | 'EV'>('CAR')

  const filtered = vehicles.filter((v) => {
    const matchQ =
      v.licensePlate.toLowerCase().includes(query.toLowerCase()) ||
      v.ownerName.toLowerCase().includes(query.toLowerCase())
    const matchTicket = ticketFilter === 'ALL' ? true : v.ticketType === ticketFilter
    return matchQ && matchTicket
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!plate.trim() || !owner.trim()) return
    const saved = await addVehicle({
      licensePlate: normalizeLicensePlate(plate),
      ownerName: owner.trim(),
      phone: phone.trim() || 'Chưa cập nhật',
      ticketType,
      vehicleType,
      color: '#334155',
    })
    if (!saved) return
    setPlate('')
    setOwner('')
    setPhone('')
    setOpenAdd(false)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Quản lý phương tiện</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Danh mục phương tiện vé tháng và khách vãng lai đã ghi nhận trong hệ thống
          </p>
        </div>
        <Button onClick={() => setOpenAdd(true)}>
          <Plus className="h-4 w-4" />
          Đăng ký phương tiện
        </Button>
      </div>

      <Card>
        <CardHeader className="flex-wrap gap-3">
          <CardTitle>Danh sách phương tiện ({filtered.length})</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm biển số, chủ xe..."
                className="pl-8 w-56"
              />
            </div>
            <select
              aria-label="Lọc loại vé"
              value={ticketFilter}
              onChange={(e) => setTicketFilter(e.target.value as 'ALL' | 'MONTHLY' | 'VISITOR')}
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-medium"
            >
              <option value="ALL">Tất cả loại vé</option>
              <option value="MONTHLY">Vé tháng</option>
              <option value="VISITOR">Vãng lai</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Biển số</th>
                  <th className="py-2.5 px-3">Chủ phương tiện</th>
                  <th className="py-2.5 px-3">Loại xe</th>
                  <th className="py-2.5 px-3">Loại vé</th>
                  <th className="py-2.5 px-3">Trạng thái hiện tại</th>
                  <th className="py-2.5 pl-3">Ngày tạo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-500">Chưa có phương tiện phù hợp.</td></tr>}
                {filtered.map((v) => {
                  const active = sessions.find(
                    (s) => s.status === 'ACTIVE' && s.licensePlate === v.licensePlate,
                  )
                  return (
                    <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-mono font-bold text-slate-900 dark:text-white">
                        {v.licensePlate}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium">{v.ownerName}</div>
                        <div className="text-[11px] text-slate-500">{v.phone}</div>
                      </td>
                      <td className="py-2.5 px-3">{v.vehicleType}</td>
                      <td className="py-2.5 px-3">
                        <Badge variant={v.ticketType === 'MONTHLY' ? 'default' : 'secondary'}>
                          {v.ticketType === 'MONTHLY' ? 'Vé tháng' : 'Vãng lai'}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        {active ? (
                          <Badge variant="info">Đang đỗ tại {active.slotId}</Badge>
                        ) : (
                          <span className="text-slate-400">Ngoài bãi</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 text-slate-500">{formatDateTime(v.createdAt)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={openAdd} onOpenChange={setOpenAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Đăng ký phương tiện mới</DialogTitle>
            <DialogDescription>
              Thông tin phương tiện sẽ được sử dụng khi tính phí (miễn phí ra bãi với vé tháng).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-medium">Biển số xe *</label>
              <Input
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                placeholder="VD: 51H-998.12"
                className="font-mono"
                required
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Họ tên chủ xe *</label>
              <Input
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                placeholder="Nguyễn Văn A"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block font-medium">Số điện thoại</label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="090x xxx xxx" />
              </div>
              <div>
                <label className="mb-1 block font-medium">Loại vé</label>
                <select
                  value={ticketType}
                  onChange={(e) => setTicketType(e.target.value as 'VISITOR' | 'MONTHLY')}
                  className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5"
                >
                  <option value="MONTHLY">Vé tháng</option>
                  <option value="VISITOR">Vãng lai</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium">Dòng xe</label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as 'CAR' | 'SUV' | 'EV')}
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5"
              >
                <option value="CAR">Ô tô con (CAR)</option>
                <option value="SUV">SUV</option>
                <option value="EV">Xe điện (EV)</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpenAdd(false)}>
                Hủy
              </Button>
              <Button type="submit">Lưu phương tiện</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
