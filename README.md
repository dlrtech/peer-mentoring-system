# Akran Mentörlük Sistemi

Üniversite öğrencilerinin ders verebildiği ve başka derslerde destek alabildiği,
tarayıcıda çalışan tek bir web uygulaması. Yazılım Kalite dersi proje çalışmasıdır.

## Temel kural

- Her öğrenci **tek hesapla** hem mentor hem mentee olabilir. Kayıtta kalıcı rol seçimi yoktur.
- Ders vermek isteyen öğrenci bir **mentor profili** oluşturur.
- Öğrenci kendi profilini arama sonuçlarında görmez.
- Admin yetkisi ayrıdır; istemciden verilemez.

## Teknolojiler

| Katman | Teknoloji |
|---|---|
| Frontend | React, Vite, React Router |
| Backend | Python 3.12, FastAPI, SQLAlchemy, Alembic |
| Veritabanı | PostgreSQL |
| Güvenlik | Argon2id parola hash'i, JWT |
| Test | Pytest (backend), Vitest + React Testing Library (frontend), Playwright (duman testi) |

## Hızlı başlangıç

Önkoşullar: Python 3.12, Node.js 22.22.2+ (veya 24.15+ / 26+), PostgreSQL.

Ayrıntılar için: [backend/README.md](backend/README.md) ve [frontend/README.md](frontend/README.md).

**1. Backend** (`backend/` klasöründe, boş bir `akran_mentorluk` veritabanı açıldıktan sonra)

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env          # DATABASE_URL, SECRET_KEY ve DEMO_USER_PASSWORD'ü düzenleyin
python -m alembic upgrade head
python -m scripts.seed_courses
python -m scripts.seed_demo_users
python -m scripts.seed_demo_data   # isteğe bağlı: sunum için mentörler, dersler ve uygun saatler
python -m scripts.make_admin elif@ornek.edu.tr   # isteğe bağlı: doğrulanmış bir hesaba admin yetkisi (sunumda Elif; seed_demo_data'dan sonra)
python -m uvicorn app.main:app --reload
```

Windows'ta sanal ortam için `.\.venv\Scripts\Activate.ps1`, kopyalama için `Copy-Item .env.example .env` kullanın.

`.env` ayarları:
- `SECRET_KEY` en az 32 bayt olmalıdır; `YOUR_SECRET_KEY` olarak bırakılırsa giriş sırasında token üretilemez. Rastgele bir anahtar için: `python -c "import secrets; print(secrets.token_hex(32))"`
- `DEMO_USER_PASSWORD` (8–128 karakter): `seed_demo_users` komutunun oluşturduğu iki doğrulanmış demo hesabının parolasıdır. Ayrıntı: [backend/README.md](backend/README.md).
- `seed_demo_data` aynı parolayla üç demo mentör daha ekler, Ayşe Yılmaz'a mentör profili verir ve önümüzdeki 5 gün için uygun saatler oluşturur; puanlama sunumu için geçmiş, tamamlanmış randevular ve değerlendirmeler de ekler. Tekrar çalıştırılabilir; var olan kayıtlara dokunmaz. Sunum adımları: [docs/demo-senaryosu.md](docs/demo-senaryosu.md).

- Swagger: http://localhost:8000/docs
- Sağlık kontrolü: http://localhost:8000/health

**2. Frontend** (`frontend/` klasöründe)

```bash
npm ci
cp .env.example .env
npm run dev
```

Uygulama: http://localhost:5173

**3. Testler**

```bash
# backend/ klasöründe
python -m pytest tests/unit
python -m pytest tests/integration   # canlı PostgreSQL; önce migration ve seed_courses

# frontend/ klasöründe
npm test
npm run lint
```

`tests/integration` canlı PostgreSQL veritabanına bağlanır; önce migration ve seed çalıştırılmış olmalıdır. Testler kendi verilerini transaction içinde geri alır.

Testlerde çıkan `httpx` uyarısı (StarletteDeprecationWarning) FastAPI test aracından gelir, uygulamayı etkilemez.

> `.env` dosyaları ve gerçek parolalar GitHub'a yüklenmez; yalnızca `.env.example` paylaşılır.
> Her geliştirici kendi yerel PostgreSQL veritabanını kullanır.

## Proje durumu (Faz 5)

### Backend API'leri

| Alan | Uç noktalar | Sözleşme |
|---|---|---|
| Kayıt, giriş, e-posta doğrulama | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/verify-email`, `POST /auth/resend-verification` | §8–9 |
| Hesap yönetimi (Faz 5) | `PATCH /auth/me`, `POST /auth/change-password`, `POST /auth/delete-account` | §23 |
| Ders kataloğu | `GET /courses` | §3 |
| Mentör profili ve dersler | `GET/POST/PATCH /mentors/profile`, `POST /mentors/courses` (isteğe bağlı harf notu), `DELETE /mentors/courses/{course_id}` | §10–12 |
| Mentör arama | `GET /mentors/search?course_name=...` (isteğe bağlı `available_from` / `available_to` saat ve `min_rating` puan filtresi) | §13, §17 |
| Uygunluk takvimi | `GET/POST /availability-slots`, `PATCH /availability-slots/{id}`, `PATCH /availability-slots/{id}/deactivate` | §20 |
| Randevular | `GET /mentors/{mentor_id}/available-slots`, `POST/GET /appointments`, `GET /appointments/{id}`, `PATCH /appointments/{id}/approve\|reject\|cancel\|complete` | §18 |
| Randevu mesajları (Faz 5) | `GET /appointments/{appointment_id}/messages`, `POST /appointments/{appointment_id}/messages` | §19 |
| Puanlama ve yorum (Faz 5) | `POST /appointments/{appointment_id}/reviews`, `GET /mentors/{mentor_id}/reviews` | §25 |
| Bildirimler | `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/{id}/read`, `PATCH /notifications/read-all` | §16 |
| Engelleme | `POST /blocks`, `GET /blocks`, `DELETE /blocks/{user_id}` | §21 |
| Şikâyet | `POST /appointments/{appointment_id}/complaints`, `GET /complaints` | §22 |
| Admin (Faz 5) | `GET /admin/complaints`, `GET /admin/complaints/{id}/messages`, `POST /admin/complaints/{id}/decision`, `GET /admin/stats` | §24 |
| Sağlık kontrolü | `GET /health` | — |

Randevu mesajlaşması (§19) yalnızca onaylı randevuda açıktır: tamamlanan veya iptal edilen randevunun mesajları salt okunurdur, engelleme yeni mesajı durdurur (403). Karşı tarafa `new_message` bildirimi gider; aynı randevuda okunmamış mesaj bildirimi varken yenisi üretilmez. Kullanıcı başına dakikada en fazla 20 mesaj gönderilebilir (429). Engelleme ve şikâyet API'si ve Randevularım'daki "Şikâyet et / Engelle" menüsü hazırdır. Admin, şikâyetleri `/admin` ekranında randevunun mesajlarına bakarak gerekçeli karara bağlar (§24); karar kesindir ve kimin, ne zaman, hangi gerekçeyle verdiği saklanır.

**Hesap kapatma ve veri saklama (QR-09):** Hesap kapanınca kullanıcı satırı silinmez, ad ve e-posta anonimleştirilir. Mesajlar ve şikâyetler şikâyet delili ile karşı tarafın geçmişi için saklanır. Hesap bilgileri (ad, e-posta) anonimleştirilir, ancak kullanıcının kendi yazdığı metinler (mesaj, şikâyet açıklaması, randevu notu) ve eski bildirim metinleri kişisel bilgi içerebilir; bu nedenle bu kayıtların kişiyi tanımlamadığı veya KVKK ile tamamen uyumlu olduğu iddia edilmez. Saklama süresi ve silme politikası KVKK açısından ayrıca değerlendirilmelidir. Parola değişince önceki tüm oturumlar kapanır (token `iat` < `password_changed_at` → 401). Kabul edilen risk (yeniden kayıtta engellerin sıfırlanması) `docs/api-contract.md` §23'te yazılıdır.

### Ekranlar

| Ekran | Rota |
|---|---|
| Kayıt, giriş, e-posta doğrulama | `/register`, `/login`, `/verify-email` |
| Mentör profilim: oluşturma, düzenleme, ders ekleme/çıkarma, harf notu | `/mentor/profile` |
| Mentör arama ve randevu talebi | `/mentor/search`, `/mentors/{id}/randevu-talebi` |
| Randevularım (öğrenci) | `/randevularim` |
| Mentör takvimi: gelen talepler ve uygun saatler | `/mentor/randevular` |
| Randevu mesajları: Randevularım ve Mentör takvimi kartlarındaki "Mesajlar" bölümü; "Yeni mesaj" bildiriminden ilgili karta geçiş | `/randevular/{id}/mesajlar` (yönlendirme) |
| Bildirimler ve menüdeki okunmamış sayacı | `/notifications` |
| Hesabım: ad güncelleme, parola değiştirme, hesabı kapatma | `/hesabim` |
| Yönetim paneli (yalnız admin): genel sayılar, şikâyet kuyruğu, randevu mesajları, gerekçeli karar | `/admin` (menüde bağlantı yok; admin olmayan 403 görür) |

Ekranlar backend olmadan da denenebilir: `frontend/.env` içinde `VITE_USE_MOCK=true` örnek veriyle çalışır.

### Güvenlik ve doğrulama notları

- Doğrulama hatası (422) yanıtlarında gönderilen değer (ör. parola) geri döndürülmez.
- Giriş ve kayıtta istek sınırı vardır (çok sayıda hatalı denemede 429 ve `Retry-After`).
- Randevu, mesaj, takvim ve bildirim uçları e-postası doğrulanmış kullanıcı ister (aksi 403). Kullanıcı kimliği her zaman token'dan alınır.

Yeni kayıtlar doğrulanmamış (`is_verified=false`) açılır; kayıt sonrası doğrulama e-postası gönderilir (`POST /auth/verify-email`, `POST /auth/resend-verification`).

**E-posta ayarları** (`backend/.env.example`): `EMAIL_BACKEND`, `EMAIL_FROM`, `FRONTEND_URL`, `EMAIL_VERIFICATION_EXPIRE_HOURS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`.
- `EMAIL_BACKEND=console` (varsayılan): e-posta gönderilmez; doğrulama bağlantısı sunucunun çıktısına (terminal) yazılır. Demo/geliştirme içindir.
- `EMAIL_BACKEND=smtp`: gerçek gönderim; sertifika doğrulamalı STARTTLS kullanılır.
- **Canlıya alırken `EMAIL_BACKEND=smtp` zorunludur.** Console modunda token açık hâliyle log'a düştüğü için log'u okuyan herkes her hesabı doğrulayabilir.
- Merge sonrası yeni tablolar için `python -m alembic upgrade head` çalıştırılmalıdır.

## Klasör yapısı

```
backend/    FastAPI uygulaması, modeller, migration'lar, testler
frontend/   React uygulaması
docs/       Mimari, API sözleşmesi ve karar kayıtları
```

## Dokümanlar

- [Sistem mimarisi](docs/architecture.md)
- [API sözleşmesi](docs/api-contract.md)
- [Test sonuçları](docs/test-results.md)
- [Kalite raporları](docs/quality/) (modül bazında McCabe, kapsam, beyaz/kara kutu testleri)
- [Sunum (demo) senaryosu](docs/demo-senaryosu.md)

## Git iş akışı

- `main`: test edilmiş, demo için hazır kod. Doğrudan push yapılmaz.
- `develop`: ortak entegrasyon branch'i. Tüm Pull Request'ler buraya açılır.
- `setup/*`: geçici altyapı branch'leri. `feature/<ad>-<konu>`: kişisel geliştirme branch'leri.
- Her değişiklik Pull Request ile girer; en az bir kişi inceler, bulgular aynı branch'e yeni commit olarak işlenir.

```bash
git switch develop
git pull origin develop
git switch -c feature/<kendi-branch-adi>
# çalış, test et
git add <dosya-yolu>
git commit -m "Açıklayıcı bir mesaj"
git push -u origin feature/<kendi-branch-adi>
```

## Ekip

| Üye | Faz 3 | Faz 4 | Faz 5 |
|---|---|---|---|
| Dilara Kılıç | Proje yönetimi, kayıt/giriş | Proje yönetimi, e-posta doğrulama, kimlik modülü kalite raporu | Proje yönetimi, hesap yönetimi (ad, parola, hesap kapatma), mimari ve teslim dokümanları |
| Tuğba Korkut | Mimari, veritabanı, profil ve ders API'leri | Profil düzenleme, harf notu, uygunluk takvimi API'si, randevu/bildirim veri modeli | Puanlama/yorum veri modeli ve migration'ı, PR incelemeleri |
| Yusuf Deligöz | Mentor arama | Randevu motoru, bildirim API'si, arama saat filtresi, kalite raporları | Randevu mesajları API'si, randevu tarih filtreleri, değerlendirme kuralları, arama puan filtresi ve ortalaması |
| Berat Serçe | Frontend altyapısı, kayıt/giriş ekranları | E-posta doğrulama ekranları, frontend test altyapısı, randevu talebi ve Randevularım ekranları | Arayüz tasarımı yenileme ve mobil uyum, mesajlaşma ve puanlama/yorum ekranları |
| Miraç Arda Seçkin | Profil ve arama ekranları | Profil düzenleme/harf notu, bildirim ve mentör takvimi ekranları, ekran kalite raporları | Yönetim paneli ekranı, mentör takvimi ve arama düzeltmeleri, demo senaryosu ve demo verisi |
| Hilal Zeynep Karaca | Test altyapısı ve testler | Randevu motoru sınır ve güvenlik testleri, test raporu | Puanlama/yorum API'si, Faz 5 testleri, final regresyonu ve test raporu |
| Mert Mak | Güvenlik (parola, JWT, yetki), güvenlik review'ları | İstek sınırlama, saldırı testleri, engelleme/şikâyet, McCabe raporu | Admin API'si, parola değişince oturum kapatma, PostgreSQL kilit testleri, McCabe raporu, güvenlik review'ları |

### Faz 5 ayrıntılı görev dağılımı

**Dilara Kılıç: proje yönetimi, hesap yönetimi, dokümantasyon**
- Hesap yönetimi (#51, UC-1): ad güncelleme, parola değiştirme ve hesap kapatma (ad ve e-postanın anonimleştirilmesi).
- Eşzamanlılık düzeltmeleri (#51): hesap kapatma, randevu talebi/onayı ve parola değiştirme yarışlarında tutarlı kilit sırası; PostgreSQL eşzamanlılık testleri.
- Mimari doküman (#53): `docs/architecture.md` Faz 4 ve Faz 5'e göre güncellendi.
- Teslim dokümanları (#78): README, API sözleşmesi ve mimari dokümandaki puanlama ve mesajlaşma anlatımı uygulamayla eşitlendi.

**Tuğba Korkut: veri modeli**
- Puanlama/yorum veri modeli ve migration'ı (#58): 1–5 tam sayı puan, isteğe bağlı en fazla 1000 karakter yorum, randevu başına tek değerlendirme.
- Hesabını kapatan öğrencinin yorum metninin silinmesi (puan korunur); model, hesap ve PostgreSQL testleri (#58).
- Puanlama kuralları ve arama puan filtresi dahil PR incelemeleri.

**Yusuf Deligöz: randevu ve arama backend'i**
- Randevu listesine tarih filtreleri (#54, #55).
- Randevu mesajları API'si (#59).
- Değerlendirme kuralları: kim, hangi randevuyu, ne zaman değerlendirebilir (#65).
- Mentör aramasında ortalama puan, değerlendirme sayısı ve `min_rating` filtresi (#66).

**Berat Serçe: frontend**
- Arayüz tasarımının yenilenmesi, koyu mod, ana sayfa özeti ve mobil uyum (#50, #63).
- Randevu mesajlaşması ekranları (#60).
- Değerlendirme formu, puan filtresi ve mentör yorumları (#71, #76, #77).

**Miraç Arda Seçkin: yönetim paneli ve demo**
- Yönetim paneli ekranı: genel sayılar, şikâyet kuyruğu, gerekçeli karar (#73, #80).
- Arama ve mentör takvimi düzeltmeleri (#62, #74).
- Demo senaryosu ve demo verisi: mesajlaşma ve puanlama adımları (#69, #79).

**Hilal Zeynep Karaca: puanlama API'si ve test**
- Puanlama/yorum API'si ve gizlilik kuralları (#67, #75).
- Hesap yönetimi ve puanlama için sınır, güvenlik ve eşzamanlılık testleri.
- Kararsız test ve değerlendirme bağlantısı düzeltmeleri (#81, #82).
- Final regresyonu ve test raporu (#83, #84).

**Mert Mak: güvenlik ve kalite**
- Admin API'si: şikâyet kararı, denetim kaydı, istatistik ve şikâyet edilen randevunun mesajları (#52, #61).
- Parola değişince eski oturumların kapatılması (#56).
- PostgreSQL kilit testlerinin güçlendirilmesi (#64).
- McCabe karmaşıklık raporu (#72) ve güvenlik incelemeleri.
