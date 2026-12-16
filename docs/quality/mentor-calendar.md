# Kalite Notu: Mentör Takvimi ve Gelen Talepler (Frontend, Faz 4)

Sorumlu: Miraç Arda Seçkin · Sözleşme: `docs/api-contract.md` §18 (randevular), §20 (uygunluk takvimi)

## Kapsam

`/mentor/randevular` sayfası: mentörün randevu tarafı. Öğrenci tarafı (talep oluşturma, Randevularım) Berat'ın #39'undadır.

| Dosya | İçerik | En yüksek CC |
|---|---|---|
| `services/mentorAppointmentApi.js` | 5 uç (`GET/POST /availability-slots`, `.../deactivate`, `GET /appointments?role=mentor`, `PATCH /appointments/{id}/{işlem}`); örnek veri modu | 7 |
| `services/slotRules.js` | Saat formu doğrulaması, durum etiketleri, işlem mesajları (saf fonksiyonlar) | 8 |
| `services/turkeyTime.js` | Türkiye saatiyle gösterim, `+03:00` ile gönderim | 1 |
| `components/mentor/IncomingRequests.jsx` | Sekmeler (Onay bekleyen / Onaylanan / Geçmiş), işlemler, sayfalama | 7 |
| `components/mentor/RequestCard.jsx` | Talep kartı; reddet ve iptal için onay kutusu | 6 |
| `components/mentor/SlotManager.jsx` | Uygun saat listesi, ekleme formu, kaldırma | 5 |
| `pages/MentorAppointments.jsx` | Yükleme, profil yoksa yönlendirme | 4 |

Tüm fonksiyonlar ≤ 10 (kapı).

## Davranış kararları

- **İşlem düğmeleri:** sunucunun `allowed_actions` listesine göre çizilir. İş kuralları (ör. "başlangıç geçtiyse onaylanamaz") frontend'de tekrarlanmaz. Bilinmeyen işlem (ileride gelecek `message`) gösterilmez.
- **Geri alınamaz işlemler:** reddetme ve iptal önce kart içinde onay ister; odak "Vazgeç"e taşınır.
- **Hata mesajları:** 409 ve 404'te sunucunun Türkçe `detail` metni gösterilir (ör. "Bu saat aralığı başka bir uygunluk aralığıyla çakışıyor.") ve liste yenilenir, çünkü durum başka yerde değişmiş olabilir. 422 alan listeleri ve ağ hataları için api.js'in genel mesajı kullanılır.
- **Saatler:** ekranda her zaman Türkiye saati gösterilir; formdaki saat `+03:00` ile gönderilir (Türkiye 2016'dan beri yaz saati uygulamıyor). Biçim #39 ile aynıdır.
- **Profil yoksa:** `/availability-slots` 404 döner; sayfa "Önce mentor profili oluştur" kartıyla profil sayfasına yönlendirir.
- **Bildirimden bağlantı:** "randevu talebi" bildiriminde "Talebi yanıtla" bağlantısı bu sayfaya gider.
- **Sekme değişirken süren istekler (15–16 Aralık):**
  - Sekme değiştirilince ya da liste yeniden yüklenince süren "Daha fazla göster" isteği iptal edilir. Geç gelen yanıt yeni sekmenin listesine eklenmez; yeni sekmenin düğmesi de eski isteği beklemez.
  - İşlem (onay, red, iptal, tamamla) sürerken sekme değişirse, kartın listede kalıp kalmayacağına yanıt geldiği an açık olan sekmeye göre karar verilir. Önceden işlemin başladığı sekmeye bakılıyordu: onaylanan bir talep, "Onaylanan" sekmesine geçilmişse oradan yanlışlıkla siliniyordu.
  - Sekme değiştiyse ve işlem yanıtı açık sekmeye uyuyorsa liste yeniden yüklenir. Sekmenin listesi işlemden önce alınmış olabilir; o durumda onaylanan talep listede hiç yoktu (Tuğba, #74 incelemesi).
  - Aynı durum yönetim panelinde (#73) Tuğba'nın incelemesiyle bulundu; buradaki eş kod da düzeltildi.

## Ölçümler

| Ölçüt | Sonuç |
|---|---|
| Testler | `MentorAppointments.test.jsx` 32, `mentorAppointmentApi.test.js` 18, `slotRules.test.js` 17, `turkeyTime.test.js` 4, bildirim bağlantısı 1 (72 yeni test); frontend toplamı 285/285 |
| Kapsam (yeni dosyalar) | %100 satır, dal ve fonksiyon |
| Lint / Prettier / build | Temiz |
| Yarış düzeltmesi (15–16 Aralık) | 5 yeni test, sayfalama testi isteğin `signal` taşıdığını da denetliyor; düzeltme olmadan her biri düşüyor (yanıta uymayan sekme testi hariç: o, yeniden yüklemenin gereksiz yere yapılmadığını sınar). `MentorAppointments.test.jsx` 40; frontend toplamı 528/528. `IncomingRequests.jsx` 28 fonksiyon, en yüksek 7 (`handleAction`; kapı ≤ 10) |
| Uçtan uca (gerçek backend + PostgreSQL) | Saat ekleme, çakışma (409) mesajı, bildirimden "Talebi yanıtla", onaylama, iptal onayı ve odak tarayıcıda denendi |

Sınır değerler: bitiş = başlangıç (hata), bitiş = başlangıç + 1 dk (geçerli), başlangıç = şimdi (hata), şimdi + 1 dk (geçerli), UTC gece yarısını geçen saatlerin Türkiye gününe düşmesi, uç uca aralıkların çakışma sayılmaması (örnek veri modu).

## Bilinen sınırlamalar

- Uygun saat listesinde saatin dolu olup olmadığı gösterilmez; sözleşmedeki `/availability-slots` yanıtında bu bilgi yok. Dolu saat kaldırılmak istenirse sunucu 409 ile açıklar.
- Saat düzenleme (`PATCH /availability-slots/{id}`) arayüzde yok; kaldırıp yeniden eklemek yeterli.
- Randevu mesajlaşması (§19) backend'de henüz yok.

Not: Ekranlar ve testler YZ (Claude) desteğiyle hazırlanmıştır; tüm ölçümler çalıştırılarak alınmıştır.
