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
| Test | Pytest |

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
python -m uvicorn app.main:app --reload
```

Windows'ta sanal ortam için `.\.venv\Scripts\Activate.ps1`, kopyalama için `Copy-Item .env.example .env` kullanın.

`.env` ayarları:
- `SECRET_KEY` en az 32 bayt olmalıdır; `YOUR_SECRET_KEY` olarak bırakılırsa giriş sırasında token üretilemez. Rastgele bir anahtar için: `python -c "import secrets; print(secrets.token_hex(32))"`
- `DEMO_USER_PASSWORD` (8–128 karakter): `seed_demo_users` komutunun oluşturduğu iki doğrulanmış demo hesabının parolasıdır. Ayrıntı: [backend/README.md](backend/README.md).

- Swagger: http://localhost:8000/docs
- Sağlık kontrolü: http://localhost:8000/health

**2. Frontend** (`frontend/` klasöründe)

```bash
npm ci
cp .env.example .env
npm run dev
```

Uygulama: http://localhost:5173

**3. Testler** (`backend/` klasöründe)

```bash
python -m pytest tests/unit
```

`tests/integration` canlı PostgreSQL veritabanına bağlanır; önce migration ve seed çalıştırılmış olmalıdır.

Testlerde çıkan `httpx` uyarısı (StarletteDeprecationWarning) FastAPI test aracından gelir, uygulamayı etkilemez.

> `.env` dosyaları ve gerçek parolalar GitHub'a yüklenmez; yalnızca `.env.example` paylaşılır.
> Her geliştirici kendi yerel PostgreSQL veritabanını kullanır.

## Proje durumu (Faz 3)

| API | Durum |
|---|---|
| `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | Hazır |
| `GET /courses`, `POST /mentors/profile`, `GET /mentors/profile`, `POST /mentors/courses` | Hazır |
| `PATCH /mentors/profile`, `DELETE /mentors/courses/{course_id}` | Hazır |
| `GET /mentors/search` | Hazır |
| `POST /blocks`, `GET /blocks`, `DELETE /blocks/{user_id}` | Hazır |
| `POST /appointments/{appointment_id}/complaints`, `GET /complaints` | Hazır |

Doğrulama hatası (422) yanıtlarında gönderilen değer (ör. parola) geri döndürülmez.

Yeni kayıtlar doğrulanmamış (`is_verified=false`) açılır; kayıt sonrası doğrulama e-postası gönderilir (`POST /auth/verify-email`, `POST /auth/resend-verification`).

**E-posta ayarları** (`backend/.env.example`): `EMAIL_BACKEND`, `EMAIL_FROM`, `FRONTEND_URL`, `EMAIL_VERIFICATION_EXPIRE_HOURS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`.
- `EMAIL_BACKEND=console` (varsayılan): e-posta gönderilmez; doğrulama bağlantısı sunucunun çıktısına (terminal) yazılır. Demo/geliştirme içindir.
- `EMAIL_BACKEND=smtp`: gerçek gönderim; sertifika doğrulamalı STARTTLS kullanılır.
- **Canlıya alırken `EMAIL_BACKEND=smtp` zorunludur.** Console modunda token açık hâliyle log'a düştüğü için log'u okuyan herkes her hesabı doğrulayabilir.
- Merge sonrası yeni tablo için `alembic upgrade head` çalıştırılmalıdır.
Bu tablo geliştirme ilerledikçe güncellenir.

Mentör, derse isteğe bağlı harf notu (AA, BA, BB, CB, CC) ekleyebilir. Yeni bir migration gerektirir: `python -m alembic upgrade head`.

## Klasör yapısı

```
backend/    FastAPI uygulaması, modeller, migration'lar, testler
frontend/   React uygulaması
docs/       Mimari, API sözleşmesi ve karar kayıtları
```

## Dokümanlar

- [Sistem mimarisi](docs/architecture.md)
- [API sözleşmesi](docs/api-contract.md)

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

| Üye | Sorumluluk (Faz 3) |
|---|---|
| Dilara Kılıç | Proje yönetimi, kayıt/giriş |
| Tuğba Korkut | Mimari, veritabanı, profil ve ders API'leri |
| Yusuf Deligöz | Mentor arama |
| Berat Serçe | Frontend altyapısı, kayıt/giriş ekranları |
| Miraç Arda Seçkin | Profil ve arama ekranları |
| Hilal Zeynep Karaca | Test altyapısı ve testler |
| Mert Mak | Güvenlik (parola, JWT, yetki), güvenlik review'ları |
