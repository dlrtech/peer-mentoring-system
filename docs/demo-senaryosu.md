# Sunum (Demo) Senaryosu

Yaklaşık süre: 16–18 dakika (uygulama) + kalite bölümü. Senaryo gerçek backend ve PostgreSQL üzerinde baştan sona denenmiştir: Faz 4 adımları tüm Faz 4 PR'ları birleştirilmiş hâliyle, 3–6. adımlar (mesajlaşma dahil) ise #59 ve #60 birleştikten sonra develop üzerinde (15 Aralık). 10. adım (şikâyet ve admin kararı) admin ekranı dalında denendi (15 Aralık). 9. adım (değerlendirme ve puan) #71 birleştikten sonra develop ve admin ekranı üzerinde denendi (16 Aralık).

## 1. Hazırlık (sunumdan önce)

**Backend** (`backend/`, boş bir veritabanıyla):

```bash
python -m alembic upgrade head
python -m scripts.seed_courses
python -m scripts.seed_demo_users
python -m scripts.seed_demo_data
python -m scripts.make_admin elif@ornek.edu.tr
python -m uvicorn app.main:app
```

`.env` önerileri:

| Ayar | Değer | Neden |
|---|---|---|
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `120` | Varsayılan 30 dakika; sunum ortasında oturum düşmesin |
| `EMAIL_BACKEND` | `console` | Doğrulama bağlantısı backend terminaline yazılır (adım 2) |
| `FRONTEND_URL` | `http://localhost:5173` | Doğrulama bağlantısı ve CORS için |
| `DEMO_USER_PASSWORD` | ekipçe bilinen bir parola | Tüm demo hesaplarının parolası |

**Frontend** (`frontend/`): `.env` içinde `VITE_USE_MOCK=false` (veya satır yok), sonra `npm run dev`.

**Kontrol listesi:**

- [ ] http://localhost:8000/health → `{"status":"ok"}`
- [ ] İki ayrı tarayıcı penceresi: biri normal (Ayşe, mentör), biri gizli pencere (Deniz, öğrenci). Oturum sekmeye özeldir (token bellekte); ayrı pencereler hesaplar ekranda karışmasın diye.
- [ ] Backend terminali görünür (doğrulama bağlantısı için).
- [ ] **Sayfayı yenileme (F5) yapma:** token yalnızca bellekte tutulur (ekip kararı), yenileyince oturum kapanır. Menüdeki bağlantıları kullan.

**Demo hesapları** (parola: `DEMO_USER_PASSWORD`):

| Hesap | Rol | Hazır veri |
|---|---|---|
| `dogrulanmis@ornek.edu.tr` (Ayşe Yılmaz) | Mentör | Profil; MAT101 (AA), BYM202 (BA), BYM201; 5 gün × 18:00 ve 19:00 |
| `deniz@ornek.edu.tr` (Deniz Kaya) | Öğrenci | Profil yok (adım 8'de canlı oluşturulur). Geçmişte tamamlanmış iki randevu: Zeynep ile MAT101 (değerlendirmiş, 5) ve Ayşe ile MAT101 (değerlendirilmemiş, adım 9) |
| `zeynep@`, `can@`, `elif@ornek.edu.tr` | Mentör | Aramada sonuç çıksın diye profil, ders ve saatler. Zeynep'in 3 değerlendirmesi var (5, 4, 5 → ortalama 4,5); ikisini Can ve Elif öğrenci olarak vermiştir |

`elif@ornek.edu.tr` ayrıca `make_admin` ile admin yapılır (adım 10). Admin, taraf olduğu şikâyete karar veremez; bu yüzden admin rolü Ayşe veya Deniz değil, üçüncü bir hesaptır.

`seed_demo_data` tekrar çalıştırılabilir; var olan kayıtlara dokunmaz, eksik saatleri ekler. Geçmiş randevular aynı öğrenci, mentör ve ders için yalnızca bir kez eklenir. Deniz'in hesabı `seed_demo_users`'tan geldiği için sıra önemlidir. Prova sonrası temiz başlangıç için boş bir veritabanıyla yeniden kurmak en güvenlisi.

## 2. Kayıt ve e-posta doğrulama (UC-1) — 1,5 dk

1. **Kayıt ol** → ad, `@ornek.edu.tr` uzantılı e-posta, parola → "Kaydın alındı".
2. Backend terminalindeki `http://localhost:5173/verify-email?token=...` bağlantısını aç → "Hesabın doğrulandı".
3. Anlatılacak: kayıtta rol seçimi yok; doğrulanmamış hesap randevu ve takvim uçlarını kullanamaz (403). Giriş denemelerine istek sınırı var (429).

## 3. Mentör arama (UC-3) — 1 dk · Deniz

1. Deniz olarak giriş → menüde "Ders al" altında **Mentör ara** → `matematik` → 2 mentör (Ayşe, Zeynep).
2. Anlatılacak: dersler "KOD · Ad" biçiminde (aynı adlı dersler ayırt edilir), Türkçe harf duyarsız arama (`MATEMATİK`, `matematik`), öğrenci kendi profilini sonuçlarda görmez.

## 4. Randevu talebi (UC-4) — 1,5 dk · Deniz

1. Ayşe'nin kartında **Randevu talep et** → ders `MAT101 · Matematik I` → gün → saat → not → **Devam** → özet → **Gönder**.
2. **Randevularım**'a yönlenir: "Onay bekliyor".
3. Anlatılacak: saatler her zaman Türkiye saatiyle; dolu ya da çakışan saat seçilemez; durum renk + ikon + metinle gösterilir.

## 5. Bildirim ve onay (Faz 4) — 2 dk · Ayşe

1. Ayşe olarak giriş → menüde **Bildirimler 1**.
2. **Bildirimler** → "Deniz Kaya size randevu talebi gönderdi." → **Talebi yanıtla**.
3. **Mentör takvimi** → "Onay bekleyen" → **Onayla** → "Talep onaylandı… Öğrenciye bildirim gönderildi."
4. Deniz'in penceresi → **Bildirimler** → "Ayşe Yılmaz randevu talebinizi onayladı." → **Randevularım**: "Onaylandı".
5. Anlatılacak: bildirim, randevu durumuyla aynı transaction'da oluşur; işlemi yapan kendine bildirim almaz; menüdeki sayaç dakikada bir yenilenir (sayfaya girince hemen).

## 6. Randevu mesajlaşması (Faz 5) — 1,5 dk · Deniz ve Ayşe

Adım 5'te onaylanan randevu üzerinden yapılır.

1. Deniz → **Randevularım** → onaylı kartta **Mesajlar** → "Henüz mesaj yok…" → mesajı yaz → **Gönder** → mesaj "Sen" etiketiyle listede.
2. Ayşe → **Bildirimler** → "Deniz Kaya size mesaj gönderdi." → **Mesajı gör** → Mentör takvimi "Onaylanan" sekmesiyle açılır, o randevunun mesajları açık gelir.
3. Ayşe yanıtı yazar ve **Ctrl + Enter** ile gönderir.
4. Deniz → **Bildirimler** → "Ayşe Yılmaz size mesaj gönderdi." → **Mesajı gör** → Randevularım'da konuşma açık gelir.

   Not: **Mesajı gör** bildirimi okundu saymaz. Aynı kişiye ikinci bir mesaj gösterilecekse önce bildirimde **Okundu işaretle**; yoksa yeni bildirim gelmez.
5. Anlatılacak:
   - Mesajlaşma yalnızca onaylı randevuda açık. Gönderme izni backend'in `allowed_actions` listesindeki `message` ile gelir; ekran kuralı tekrarlamaz. Bekleyen talepte mesaj bölümü yoktur.
   - Tamamlanan veya iptal edilen randevuda eski mesajlar okunur, yenisi gönderilemez (409).
   - Taraflardan biri diğerini engellerse yeni mesaj reddedilir (403); eski mesajlar okunur.
   - Karşı tarafa "Yeni mesaj" bildirimi, mesajla aynı transaction'da oluşur. Aynı randevuda okunmamış mesaj bildirimi varken yenisi üretilmez (20 mesaj 20 bildirim olmaz).
   - Mesaj en fazla 2000 karakter; kullanıcı başına dakikada en fazla 20 mesaj (429).
   - Mesajlar silinmez: şikâyet açılırsa admin yalnızca o randevunun mesajlarını delil olarak okur (QR-09).

## 7. Uygunluk takvimi (UC-5) — 1,5 dk · Ayşe

1. **Mentör takvimi** → "Uygun saatlerim" → yarın 21:00–22:00 → **Saati ekle** → listede görünür.
2. Yarın 18:30–19:30 dene → "Bu saat aralığı başka bir uygunluk aralığıyla çakışıyor." (iş kuralı sunucuda; veritabanında da `EXCLUDE` kısıtı var).
3. İstenirse: onaylı randevunun saatini **Kaldır** → "Bekleyen veya onaylanmış randevusu bulunan uygunluk aralığı pasifleştirilemez."

## 8. Aynı hesapla mentör olmak (UC-2) — 1,5 dk · Deniz

1. Deniz → menüde "Ders ver" altında **Mentör profilim** → bölüm ve tanıtım → **Profili oluştur**.
2. Ders ekle: `BYM101 · Bilgisayar Programlama I`, harf notu `BA` → rozet "Not: BA".
3. **Profili düzenle** → tanıtımı değiştir → **Kaydet**: yalnız değişen alan gönderilir.
4. Anlatılacak: tek hesap hem mentör hem mentee (temel kural); not değiştirmek için ders çıkarılıp notuyla yeniden eklenir.

## 9. Değerlendirme ve puan (Faz 5, UC-6) — 2 dk · Deniz

Demo verisindeki geçmiş randevular üzerinden yapılır.

1. Deniz → **Randevularım** → **Geçmiş** → Ayşe ile tamamlanmış MAT101 kartında **Değerlendir** → 4 yıldız ("Faydalı") → yorum "Limit sorularını birlikte çözdük, çok yardımcı oldu." → **Değerlendirmeyi gönder** → "Değerlendirmen gönderildi. Teşekkürler!" Kartta "Değerlendirdin: ★★★★☆ 4, Faydalı" görünür. Zeynep ile olan kartta zaten "Değerlendirdin: … 5, Çok faydalı" yazar.
2. **Mentör ara** → `matematik` → Zeynep'in kartında ortalama **4,5** ve "(3 değerlendirme)". Ayşe'nin kartında "Henüz yeterli değerlendirme yok": tek değerlendirmesi var, ortalama 3 değerlendirmeden sonra gösterilir.
3. **En az puan** → **4,5+** → yalnızca Zeynep kalır; altta "Yeterli değerlendirmesi (en az 3) olmayan mentörler puan filtresinde gösterilmez." **Tümü** ile iki mentör geri gelir.
4. Zeynep'in kartında **Randevu talep et** → yan panelde puan özeti, altta **Öğrenci yorumları**: yalnızca yorum metni ve ay görünür; tekil puan ve öğrencinin adı görünmez. (Üçüncü değerlendirmede yorum yok; listede iki yorum var.)
5. İstenirse 409 (1. adımla birlikte; demo verisinde değerlendirilmemiş tek randevu budur): 1. adımdan önce Deniz için ikinci bir pencerede de giriş yap ve aynı kartta formu aç. 1. adımdaki gönderimden sonra ikinci penceredeki formu gönder → sunucu 409 döner, kart kayıtlı puanla yenilenir ("Değerlendirdin: … 4, Faydalı") ve ekran okuyucuya "Bu randevu zaten değerlendirilmiş." duyurulur.
6. Anlatılacak:
   - Değerlendirmeyi yalnızca öğrenci yapar: tamamlanmış randevuda hemen, mentörün tamamlamadığı onaylı randevuda bitişten 24 saat sonra. Böylece mentör tamamlamayı geciktirerek değerlendirmeyi engelleyemez. Düğme backend'in `allowed_actions` listesindeki `review`a bağlıdır; ekran kuralı tekrarlamaz.
   - Randevu başına tek değerlendirme vardır; gönderildikten sonra değiştirilemez ve silinemez. Eşzamanlı iki gönderimde ikincisi 409 alır (satır kilidi ve `UNIQUE` kısıtı).
   - Gizlilik (#66): 3 değerlendirmeden önce ortalama gösterilmez. Ortalama 0,5 adımlarına yuvarlanır ve filtre bu yuvarlanmış değere uygulanır. Mentör kartına bir seans önce ve sonra bakarak son öğrencinin puanını hesaplamaya çalışabilir; yuvarlama bunun kesin sonuç verdiği durumları %2–14'e indirir (Mert'in ölçümü, `services/rating.py`). Yorum listesinde tekil puan ve öğrenci adı yoktur, tarih ay olarak gösterilir.

## 10. Şikâyet ve admin kararı (Faz 5, UC-7) — 2 dk · Deniz ve Elif

Adım 6'daki randevu ve mesajları üzerinden yapılır.

1. Deniz → **Randevularım** → onaylı kartta **⋯** → **Şikâyet et** → neden "Hakaret / taciz", kısa açıklama → **Şikâyeti gönder** → "Şikâyetin alındı · SK-2026-0001."
2. Ayşe'nin penceresinde yeni bir sekme aç, adres çubuğuna `http://localhost:5173/admin` yaz → giriş ekranı → `elif@ornek.edu.tr` → yönetim paneli açılır. (Oturum sekmeye özeldir; Ayşe'nin sekmesi etkilenmez.)
3. **Genel durum**: kullanıcı, randevu ve şikâyet sayıları. **Açık (1)** sekmesinde şikâyet kartı: takip kodu, neden, şikâyet eden ve edilen, randevu numarası.
4. **İncele ve karar ver** → randevunun mesajları, "Şikâyet eden / Şikâyet edilen" rozetleriyle, eskiden yeniye.
5. Önce boş **Kararı kaydet** → "Bir karar seç." ve "Gerekçe en az 10 karakter olmalı." Sonra **Reddet**, gerekçe "Mesaj kayıtlarında hakaret yok; şikâyeti destekleyen kanıt bulunamadı." → **Kararı kaydet** → "SK-2026-0001 için karar kaydedildi: Reddedildi." Sayılar ve sekme sayaçları güncellenir.
6. **Reddedilen (1)** → kartta karar, kararı veren (Elif Şahin), zaman ve gerekçe.
7. İstenirse: Deniz'in sekmesinde `/admin` → yeniden giriş → "Bu işlem için yönetici yetkisi gerekir." (şikâyet verisi gelmez).
8. Anlatılacak:
   - Şikâyet otomatik ceza doğurmaz; admin mesajlara bakarak gerekçeli karar verir. Karar kesindir ve kimin, ne zaman, hangi gerekçeyle verdiği şikâyet kaydında saklanır (§24).
   - Admin yalnızca şikâyet açılmış randevunun mesajlarını okuyabilir (QR-09); mesajlar düz metin gösterilir (QR-11).
   - Yetki sunucuda `is_admin` ile denetlenir. Bu bilgi istemciye gönderilmez, bu yüzden menüde bağlantı yoktur; admin olmayan kullanıcı 403 alır.
   - Admin taraf olduğu şikâyete karar veremez (403). İki admin aynı anda karar verirse ikincisi 409 alır (satır kilidi); ekranda kart listeden düşer.

## 11. Kalite bölümü

- Testleri canlı çalıştır: `cd backend && python -m pytest tests/unit -q` ve `cd frontend && npm test`.
- Raporlar: `docs/quality/` (modül bazında McCabe, kapsam, beyaz/kara kutu, hata tohumlama), `docs/test-results.md`.
- Ekip kapısı: her fonksiyonda McCabe ≤ 10; aşan fonksiyonlar bölündü (ör. `MentorSearch.handleSubmit` 15 → 2).

## Yedek plan

- **Backend açılmazsa:** `frontend/.env` içine `VITE_USE_MOCK=true` yazıp `npm run dev`. Tüm ekranlar örnek veriyle çalışır; menüde "Örnek veri modu" etiketi görünür. Giriş: `dogrulanmis@ornek.edu.tr`, parola `OrnekParola123` (yalnızca örnek mod). Mesajlaşmayı Randevularım'daki onaylı karttan (Can Demir) göster; örnek bildirimlerdeki **Mesajı gör** bağlantısı her zaman var olan bir randevuya gitmez. Yönetim paneli örnek modda her hesapla açılır (`/admin`, 3 açık şikâyet).
- **Oturum düştüyse:** yeniden giriş yap; veriler kaybolmaz.
- **Saatler geçmişte kaldıysa** (sunum ertesi gün kayarsa): `python -m scripts.seed_demo_data` yeni günler için saat ekler.

## Bilinen sınırlamalar (sorulursa)

- Mesajlar anlık değil: karşı tarafın yeni mesajı, mesaj bölümü yeniden açılınca ya da bildirimden gelince görünür.
- Engelleme ve şikâyet (§21–22): öğrenci tarafında Randevularım'daki **⋯** menüsünden yapılır.
- Yönetim paneline menüden bağlantı yok (`is_admin` istemciye gönderilmez); adres çubuğuna `/admin` yazılır. Karar taraflara bildirim olarak gitmez.
- Başka bir mentörün ayrı profil sayfası yok; bilgiler arama kartından taşınır.
- Bildirimler anlık değil (WebSocket yok); sayaç en geç 1 dakikada güncellenir.
- Sayfa yenilenince oturum kapanır (token bilinçli olarak tarayıcıda saklanmaz).
