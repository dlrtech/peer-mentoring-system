"""İstek sınırlama (QR-10, T16). Sorumlu: Mert.

Kayan pencere: bir anahtar (ör. "ip:1.2.3.4") window_seconds içinde en fazla
max_calls istek yapabilir; fazlası 429 + Retry-After alır.

Kullanım (router'larda):
    enforce(LOGIN_PER_IP, f"ip:{client_ip(request)}")
"""

import math
import threading
import time
from collections import deque
from typing import Callable, Deque, Dict

from fastapi import HTTPException, Request, status

TOO_MANY_REQUESTS = "Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin."


class RateLimiter:
    # shortcut: sayaçlar süreç belleğinde; tek uvicorn worker'ında doğru çalışır.
    # Birden fazla worker/sunucuya geçilirse Redis gibi ortak bir depoya taşınmalı.

    def __init__(self, max_calls: int, window_seconds: float, clock: Callable[[], float] = time.monotonic):
        self.max_calls = max_calls
        self.window_seconds = window_seconds
        self._clock = clock
        self._hits: Dict[str, Deque[float]] = {}
        self._lock = threading.Lock()  # senkron route'lar thread havuzunda paralel çalışır

    def hit(self, key: str) -> int:
        """İsteği sayar ve 0 döner; sınır doluysa saymaz, beklenecek saniyeyi döner."""
        with self._lock:
            now = self._clock()
            hits = self._hits.setdefault(key, deque())
            while hits and hits[0] <= now - self.window_seconds:
                hits.popleft()
            if len(hits) >= self.max_calls:
                return max(1, math.ceil(hits[0] + self.window_seconds - now))
            hits.append(now)
            return 0

    def clear(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


# Login: aynı IP'den toplam deneme ve aynı IP + e-posta çiftinden deneme ayrı sınırlanır.
# Çift anahtar, saldırganın kurbanın hesabını başka IP'lerden kilitlemesini önler.
# Asıl koruma hesap sınırıdır (parola tahmini). IP sınırları kampüs Wi-Fi'ı gibi tek dış IP'yi
# paylaşan ağlarda (NAT) bir sınıfın aynı anda giriş/kayıt yapabileceği kadar geniş tutuldu.
# shortcut: NAT arkasındaki kullanıcıları ayırt etmiyoruz; kötüye kullanım görülürse CAPTCHA
# veya kullanıcı başına kalıcı kilit eklenmeli.
LOGIN_PER_IP = RateLimiter(max_calls=100, window_seconds=15 * 60)
LOGIN_PER_ACCOUNT = RateLimiter(max_calls=5, window_seconds=15 * 60)
REGISTER_PER_IP = RateLimiter(max_calls=20, window_seconds=60 * 60)
# Oturum açıkken parola soran uçlar (parola değiştirme, hesap kapatma): ele geçirilmiş
# bir oturumdan parola tahmin edilmesini sınırlar.
PASSWORD_CHECK_PER_USER = RateLimiter(max_calls=5, window_seconds=15 * 60)
# Randevu mesajı gönderme (Faz 5, §19; Mert'in #59 incelemesi): her mesaj karşı tarafa
# bildirim de ürettiği için kullanıcı başına sınırlanır. Normal bir konuşmayı engellemez.
MESSAGE_PER_USER = RateLimiter(max_calls=20, window_seconds=60)
TOO_MANY_MESSAGES = "Çok hızlı mesaj gönderiyorsunuz. Lütfen biraz bekleyip tekrar deneyin."

ALL_LIMITERS = (
    LOGIN_PER_IP,
    LOGIN_PER_ACCOUNT,
    REGISTER_PER_IP,
    PASSWORD_CHECK_PER_USER,
    MESSAGE_PER_USER,
)


def client_ip(request: Request) -> str:
    # shortcut: proxy arkasında tüm istekler proxy IP'sinden gelir; deployment'ta
    # uvicorn --proxy-headers (güvenilen proxy ile) açılmalı.
    return request.client.host if request.client else "unknown"


def enforce(limiter: RateLimiter, key: str, detail: str = TOO_MANY_REQUESTS) -> None:
    """Sınır aşıldıysa 429 fırlatır."""
    retry_after = limiter.hit(key)
    if retry_after:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=detail,
            headers={"Retry-After": str(retry_after)},
        )
