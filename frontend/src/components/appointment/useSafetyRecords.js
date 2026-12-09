// Engellediğim kişiler ve açtığım şikâyetler (UC-4, sorumlu: Berat).
// Randevularım açılınca bir kez yüklenir. Engel kişiye bağlıdır: aynı kişiyle birden fazla
// randevu varsa hepsinde "engellendi" görünür. Şikâyet ise randevuya bağlıdır (§22).

import { useEffect, useState } from 'react'
import { listBlocks, listComplaints } from '../../services/safetyApi.js'

export default function useSafetyRecords() {
  const [blockedIds, setBlockedIds] = useState(() => new Set())
  const [complaints, setComplaints] = useState(() => new Map())

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    Promise.all([listBlocks(options), listComplaints(options)])
      .then(([blocks, mine]) => {
        setBlockedIds(new Set(blocks.items.map((block) => block.user.id)))
        setComplaints(new Map(mine.items.map((item) => [item.appointment_id, item])))
      })
      // Yüklenemezse menü yine çalışır; tekrar engelleme/şikâyeti sunucu 409 ile reddeder
      // ve kart o metni gösterir. Randevu listesi bu yüzden hata ekranına düşürülmez.
      .catch(() => {})
    return () => controller.abort()
  }, [])

  return {
    isBlocked: (userId) => blockedIds.has(userId),
    complaintFor: (appointmentId) => complaints.get(appointmentId) ?? null,
    markBlocked: (userId) => setBlockedIds((current) => new Set(current).add(userId)),
    markUnblocked: (userId) =>
      setBlockedIds((current) => {
        const next = new Set(current)
        next.delete(userId)
        return next
      }),
    addComplaint: (complaint) =>
      setComplaints((current) => new Map(current).set(complaint.appointment_id, complaint)),
  }
}
