// Okunmamış bildirim sayısı (sorumlu: Miraç). Menüdeki sayaç ve Bildirimler sayfası aynı değeri paylaşır.
// - Yalnızca e-postası doğrulanmış kullanıcı için istenir (uçlar get_verified_user ister, aksi 403).
// - Sayfa görünürken dakikada bir yenilenir; sekmeye dönülünce hemen yenilenir.
// - Hata olursa son değer korunur (menüde hata gösterilmez; 401'i api.js zaten yönetir).

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/AuthContext.jsx'
import { getUnreadCount } from '../services/notificationApi.js'

const POLL_INTERVAL_MS = 60 * 1000

const UnreadCountContext = createContext(null)

// Hata sessizce yutulur (null döner): sayaç son bilinen değerde kalır.
async function fetchUnreadCount(signal) {
  try {
    const { unread_count: unread } = await getUnreadCount(signal ? { signal } : undefined)
    return unread
  } catch {
    return null
  }
}

const FALLBACK = { unreadCount: 0, refresh: async () => {}, setUnreadCount: () => {} }

export function UnreadCountProvider({ children }) {
  const { user } = useAuth()
  const enabled = Boolean(user?.is_verified)
  const [count, setCount] = useState(0)

  // Sayfaların çağırdığı yenileme (ör. Bildirimler sayfası açılınca); referansı sabittir.
  const refresh = useCallback(async () => {
    if (!enabled) return
    const unread = await fetchUnreadCount()
    if (unread !== null) setCount(unread)
  }, [enabled])

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    const update = () =>
      fetchUnreadCount(controller.signal).then((unread) => {
        if (unread !== null && !controller.signal.aborted) setCount(unread)
      })
    const updateIfVisible = () => {
      if (!document.hidden) update()
    }
    update()
    const timer = setInterval(updateIfVisible, POLL_INTERVAL_MS)
    document.addEventListener('visibilitychange', updateIfVisible)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', updateIfVisible)
    }
  }, [enabled])

  const value = useMemo(
    () => ({ unreadCount: enabled ? count : 0, refresh, setUnreadCount: setCount }),
    [enabled, count, refresh],
  )

  return <UnreadCountContext.Provider value={value}>{children}</UnreadCountContext.Provider>
}

// Sağlayıcı yoksa (ör. tek sayfa testlerinde) sayaç 0'dır ve işlemler etkisizdir.
// oxlint-disable-next-line react/only-export-components -- hook, sağlayıcıyla aynı dosyada
export function useUnreadCount() {
  return useContext(UnreadCountContext) ?? FALLBACK
}
