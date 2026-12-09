# Sunum (Demo) Senaryosu

Yaklaşık süre: 10–12 dakika (uygulama) + kalite bölümü. Senaryo, tüm Faz 4 PR'ları birleştirilmiş hâliyle gerçek backend ve PostgreSQL üzerinde baştan sona denenmiştir.

## 1. Hazırlık (sunumdan önce)

**Backend** (`backend/`, boş bir veritabanıyla):

```bash
python -m alembic upgrade head
python -m scripts.seed_courses
python -m scripts.seed_demo_users
python -m scripts.seed_demo_data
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
- [ ] İki ayrı tarayıcı penceresi: biri normal (Ayşe, mentör), biri gizli pencere (Deniz, öğrenci). Aynı pencerede iki hesap açılamaz.
- [ ] Backend terminali görünür (doğrulama bağlantısı için).
- [ ] **Sayfayı yenileme (F5) yapma:** token yalnızca bellekte tutulur (ekip kararı), yenileyince oturum kapanır. Menüdeki bağlantıları kullan.

**Demo hesapları** (parola: `DEMO_USER_PASSWORD`):

| Hesap | Rol | Hazır veri |
|---|---|---|
| `dogrulanmis@ornek.edu.tr` (Ayşe Yılmaz) | Mentör | Profil; MAT101 (AA), BYM202 (BA), BYM201; 5 gün × 18:00 ve 19:00 |
| `deniz@ornek.edu.tr` (Deniz Kaya) | Öğrenci | Profil yok (adım 7'de canlı oluşturulur) |
| `zeynep@`, `can@`, `elif@ornek.edu.tr` | Mentör | Aramada sonuç çıksın diye profil, ders ve saatler |

`seed_demo_data` tekrar çalıştırılabilir; var olan kayıtlara dokunmaz, eksik saatleri ekler. Prova sonrası temiz başlangıç için boş bir veritabanıyla yeniden kurmak en güvenlisi.

## 2. Kayıt ve e-posta doğrulama (UC-1) — 1,5 dk

1. **Kayıt ol** → ad, `@ornek.edu.tr` uzantılı e-posta, parola → "Kaydın alındı".
2. Backend terminalindeki `http://localhost:5173/verify-email?token=...` bağlantısını aç → "Hesabın doğrulandı".
3. Anlatılacak: kayıtta rol seçimi yok; doğrulanmamış hesap randevu ve takvim uçlarını kullanamaz (403). Giriş denemelerine istek sınırı var (429).

## 3. Mentör arama (UC-3) — 1 dk · Deniz

1. Deniz olarak giriş → **Mentor ara** → `matematik` → 2 mentör (Ayşe, Zeynep).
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

## 6. Uygunluk takvimi (UC-5) — 1,5 dk · Ayşe

1. **Mentör takvimi** → "Uygun saatlerim" → yarın 21:00–22:00 → **Saati ekle** → listede görünür.
2. Yarın 18:30–19:30 dene → "Bu saat aralığı başka bir uygunluk aralığıyla çakışıyor." (iş kuralı sunucuda; veritabanında da `EXCLUDE` kısıtı var).
3. İstenirse: onaylı randevunun saatini **Kaldır** → "Bekleyen veya onaylanmış randevusu bulunan uygunluk aralığı pasifleştirilemez."

## 7. Aynı hesapla mentör olmak (UC-2) — 1,5 dk · Deniz

1. Deniz → **Mentor profilim** → bölüm ve tanıtım → **Profili oluştur**.
2. Ders ekle: `BYM101 · Bilgisayar Programlama I`, harf notu `BA` → rozet "Not: BA".
3. **Profili düzenle** → tanıtımı değiştir → **Kaydet**: yalnız değişen alan gönderilir.
4. Anlatılacak: tek hesap hem mentör hem mentee (temel kural); not değiştirmek için ders çıkarılıp notuyla yeniden eklenir.

## 8. Kalite bölümü

- Testleri canlı çalıştır: `cd backend && python -m pytest tests/unit -q` ve `cd frontend && npm test`.
- Raporlar: `docs/quality/` (modül bazında McCabe, kapsam, beyaz/kara kutu, hata tohumlama), `docs/test-results.md`.
- Ekip kapısı: her fonksiyonda McCabe ≤ 10; aşan fonksiyonlar bölündü (ör. `MentorSearch.handleSubmit` 15 → 7).

## Yedek plan

- **Backend açılmazsa:** `frontend/.env` içine `VITE_USE_MOCK=true` yazıp `npm run dev`. Tüm ekranlar örnek veriyle çalışır; menüde "Örnek veri modu" etiketi görünür. Giriş: `dogrulanmis@ornek.edu.tr`, parola `OrnekParola123` (yalnızca örnek mod).
- **Oturum düştüyse:** yeniden giriş yap; veriler kaybolmaz.
- **Saatler geçmişte kaldıysa** (sunum ertesi gün kayarsa): `python -m scripts.seed_demo_data` yeni günler için saat ekler.

## Bilinen sınırlamalar (sorulursa)

- Randevu mesajlaşması (§19): veri modeli hazır, uç noktalar ve ekran sonraki adım.
- Engelleme ve şikâyet (§21–22): API hazır ve testli, ekranı yok. İstenirse `/docs` (Swagger) üzerinden gösterilebilir.
- Başka bir mentörün ayrı profil sayfası yok; bilgiler arama kartından taşınır.
- Bildirimler anlık değil (WebSocket yok); sayaç en geç 1 dakikada güncellenir.
- Sayfa yenilenince oturum kapanır (token bilinçli olarak tarayıcıda saklanmaz).
