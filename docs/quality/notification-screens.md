# Kalite Notu: Bildirim Ekranları (Frontend, Faz 4)

Sorumlu: Miraç Arda Seçkin · Sözleşme: `docs/api-contract.md` §16 · Backend: PR #36 (Yusuf), veri modeli: Tuğba

## Kapsam

| Dosya | İçerik |
|---|---|
| `frontend/src/services/notificationApi.js` | 4 uç (`GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/{id}/read`, `PATCH /notifications/read-all`); örnek veri modu |
| `frontend/src/services/notificationFormat.js` | Tür etiketi, göreli zaman ("5 dk önce"), menü sayacı metni ("99+") |
| `frontend/src/notifications/UnreadCountContext.jsx` | Menü ve sayfa arasında paylaşılan okunmamış sayısı; dakikada bir yenileme |
| `frontend/src/pages/Notifications.jsx` | `/notifications`: liste, okundu işaretleme (tek / hepsi), "Daha fazla göster" |
| `frontend/src/components/Navbar.jsx`, `App.jsx` | "Bildirimler" linki ve sayaç; rota (Berat'ın dosyalarında küçük ekleme) |

## Davranış kararları

- **Sayaç yalnız doğrulanmış kullanıcıda istenir.** Uçlar `get_verified_user` ister; doğrulanmamış hesap için her dakika 403 almamak için istek atılmaz.
- **Yenileme:** sekme görünürken 60 sn'de bir; gizli sekmede istek yok, sekmeye dönünce hemen. Çıkışta istek iptal edilir, geç gelen yanıt yok sayılır.
- **Hata:** sayaç sessizce son değerde kalır (menüde hata yok). Sayfada hatalar Türkçe mesajla, ilk yüklemede "Tekrar dene" ile gösterilir.
- **Sayfalama:** sonraki istek, sunucunun döndürdüğü `offset + items.length` ile yapılır. Liste açıkken yeni bildirim gelirse tekrar gelen kayıt (sözleşmedeki bilinen sınırlama) id'ye göre ayıklanır.
- **404 (okundu işaretlerken):** bildirim listeden kaldırılır, bilgi mesajı gösterilir, sayaç sunucudan yeniden okunur.
- **Erişilebilirlik:** okunmamış bildirim yalnız renkle değil, ekran okuyucuya "Okunmadı:" metniyle de bildirilir. Düğme adı bildirimin metnini içerir. İşaretleme sonrası odak bildirime, "Daha fazla göster" sonrası ilk yeni bildirime geçer. Sayaç: "Bildirimler 3 okunmamış". Rozet kontrastı 6,3:1.
- **Randevuya bağlantı yok:** `appointment_id` geliyor ama frontend'de randevu sayfası henüz yok. Randevu ekranı eklenince bildirim ilgili randevuya bağlanabilir (#36 incelemesindeki soru).

## Ölçümler

| Ölçüt | Sonuç |
|---|---|
| McCabe (oxlint `complexity`) | En yüksek 9 (`NotificationList`); diğerleri ≤ 7. Kapı ≤ 10 |
| Kapsam (yeni dosyalar) | `notificationApi`, `notificationFormat`, `UnreadCountContext`, `Notifications`: %100 satır / dal / fonksiyon |
| Testler | `Notifications.test.jsx` 26, `UnreadCountContext.test.jsx` 14, `notificationApi.test.js` 16, `notificationFormat.test.js` 30 (86 yeni test); frontend toplamı 213/213 |
| Lint / Prettier / build | Temiz |

Kara kutu sınır değerleri: göreli zaman (59 sn / 1 dk / 59 dk / 1 sa / 23 sa / 1 gün / 6 gün / 7 gün), sayaç (0 / 1 / 99 / 100), örnek modda `limit` 0 / 1 / 50 / 51 ve `offset` −1.

## Bilinen sınırlamalar

- Gerçek backend (#36) ile uçtan uca denenmedi; #36 birleşince `VITE_USE_MOCK=false` ile elle denenmeli.
- Anlık bildirim (WebSocket / SSE) yok; sayaç en geç 1 dakikada güncellenir.
- Liste açıkken gelen yeni bildirim, sayfa yeniden açılana kadar listenin başına eklenmez (sayaç ise güncellenir).

## Yeniden üretme

```bash
cd frontend
npx vitest run src/pages/Notifications.test.jsx src/notifications src/services/notification*
echo '{"plugins":["react"],"rules":{"complexity":["warn",{"max":1}]}}' > /tmp/cc.json
npx oxlint -c /tmp/cc.json src/pages/Notifications.jsx src/notifications/UnreadCountContext.jsx \
  src/services/notificationApi.js src/services/notificationFormat.js
```

Not: Ekranlar ve testler YZ (Claude) desteğiyle hazırlanmıştır; tüm ölçümler çalıştırılarak alınmıştır.
