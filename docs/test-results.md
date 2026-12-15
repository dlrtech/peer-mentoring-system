# Akran Mentörlük Sistemi - Test Sonuçları Raporu

**Son Güncelleme:** 15 Aralık 2026
**Test Sorumlusu:** Hilal Zeynep Karaca (QA)  
**Test Edilen Dal ve Commit:** `feature/hilal-faz5-tests` (Güncel PR HEAD: `39d4138`; son 791/791 test koşumu `4696df1` üzerinde doğrulandı, PR #67)

---

## Faz 2 & Faz 3 — Çekirdek API & Smoke Test Sonuçları (Kümülatif)

### 1. Test Özeti

| Test Katmanı | Araç | Kapsam | Toplam Test | Geçen | Kalan | Durum |
|---|---|---|---|---|---|---|
| Backend Birim & Entegrasyon | `pytest` | Veritabanı, Modeller, Auth API, Validation (422), Health, Mentör Profili/Dersler (F3-01), Mentör Arama (UC-3) | 85 | 85 | 0 | ✅ Geçti |
| Uçtan Uca (E2E) Smoke | `Playwright` | Frontend Ana Sayfa, `/health`, `/` (Chromium, Firefox, WebKit) | 9 | 9 | 0 | ✅ Geçti |
| **Faz 2 & Faz 3 Toplam** | — | — | **94** | **94** | **0** | ✅ **Başarılı** |

### 2. Backend Otomatik Testleri (`pytest`)

| Test Dosyası | Modül / Kapsam | Test Sayısı | Sonuç |
|---|---|---|---|
| `tests/integration/test_database.py` | PostgreSQL bağlantısı, oturum yönetimi | 4 | ✅ Passed |
| `tests/unit/test_auth_api.py` | Kayıt, giriş, JWT token, e-posta doğrulama | 43 | ✅ Passed |
| `tests/unit/test_health.py` | Sistem sağlık kontrolleri (`/health`, `/`) | 2 | ✅ Passed |
| `tests/unit/test_models.py` | SQLAlchemy veritabanı modelleri ve kısıtları | 7 | ✅ Passed |
| `tests/unit/test_search_api.py` | Mentör Arama API (`GET /mentors/search`) — T04, F3-02, T18 (kısmi), Türkçe `İ/I` karakter araması | 16 | ✅ Passed |
| `tests/unit/test_mentors.py` | Mentör Profili & Ders İlişkileri API (`POST/GET /mentors/profile`, `POST /mentors/courses`, `GET /courses`) — F3-01 (`409`, `404`, `422`) | 10 | ✅ Passed |
| `tests/unit/test_validation_errors.py` | 422 doğrulama hatalarında hassas girdi (parola) gizleme kontrolleri | 3 | ✅ Passed |

### 3. Uçtan Uca (E2E) Smoke Testleri (`Playwright`)

Tarayıcı matrisi: **Chromium, Firefox, WebKit** (3 senaryo × 3 tarayıcı = 9 test)

| Test ID / Adı | Açıklama | Tarayıcılar | Sonuç |
|---|---|---|---|
| `smoke.spec.js:6` | Uygulama ana sayfası (`http://localhost:5173`) hatasız açılmalı | Chromium, Firefox, WebKit | ✅ Passed |
| `smoke.spec.js:11` | Backend sağlık kontrolü (`GET /health`) `200 OK` ve `{"status":"ok"}` dönmeli | Chromium, Firefox, WebKit | ✅ Passed |
| `smoke.spec.js:19` | Backend ana uç noktası (`GET /`) erişilebilir olmalı | Chromium, Firefox, WebKit | ✅ Passed |

---

## Faz 4 — E-posta Doğrulama, Güvenlik ve Uçtan Uca (E2E) Test Sonuçları (8–9 Aralık 2026)

**Test Ortamı:** Yerel Geliştirme Ortamı (PostgreSQL + FastAPI Backend + React/Vite Frontend)  
**Yürüten:** Hilal Zeynep Karaca (QA)  

### 1. Otomatik Test Koşumları

| Test Paketi | Kapsam | Komut | Sonuç |
| :--- | :--- | :--- | :--- |
| **Backend Birim & Entegrasyon (PR #17 sonrası)** | E-posta doğrulama dahil çekirdek API ve model testleri | `pytest` | ✅ **98 / 98 Passed** |
| **Güvenlik Testleri İncelemesi (PR #23 — `F3-03`, `T17`, `T18`)** | JWT manipülasyonu (`alg: none`, süresi dolmuş/bozuk token, silinmiş kullanıcı) ve SQL Injection senaryoları | `python -m pytest` | ✅ **44 / 44 Passed (Onaylandı)** |
| **Güncel `develop` Backend Paketi (PR #20–#26 sonrası)** | E-posta doğrulama (`T01`, `T02`), profil güncelleme, harf notu, CORS ve arama API (`T04`) testleri | `python -m pytest` | ✅ **159 / 159 Passed** |
| **Faz 4 Final Backend Paketi (PR #33, #35, #36, #37 + QA Testleri sonrası)** | Uygunluk takvimi, randevu motoru, bildirim API'si, arama saat filtresi ve QA sınır/güvenlik testleri (300 birim + 25 PostgreSQL entegrasyon) | `python -m pytest` | ✅ **325 / 325 Passed** |
| **Playwright Uçtan Uca (E2E) Paketi** | Arayüz akış ve duman (smoke) testleri | `npx playwright test` | ✅ **9 / 9 Passed** |

### 2. Canlı API & PostgreSQL Entegrasyon Doğrulaması (PR #17)
* **Veritabanı Migration (`alembic upgrade head`):** `email_verification_tokens` tablosunun PostgreSQL veritabanına hatasız eklendiği doğrulandı.
* **Canlı Token Üretimi ve Doğrulama Akışı:**
  * Doğrulanmamış (`is_verified: false`) durumdaki `test.mentee@example.com` hesabı ile `POST /auth/login` girişi test edildi.
  * `POST /auth/resend-verification` isteği ile 24 saat geçerli tek kullanımlık doğrulama token'ının üretildiği ve yerel sunucu terminaline düştüğü doğrulandı.
  * Üretilen token `POST /auth/verify-email` endpoint'ine gönderilerek hesabın veritabanında aktif (`is_verified: true`, `200 OK`) duruma geçtiği doğrulandı.

### 3. Manuel Arayüz ve Regresyon Test Senaryoları (Trello: `T01`, `T02`, `T04`, `T20`)

| Senaryo / Trello Kodu | Test Adımı | Beklenen Davranış | Durum |
| :--- | :--- | :--- | :--- |
| **T-19 (`T02`, `T20`)** | Yeni kayıt (`hilal.karaca@istun.edu.tr`) sonrası ana ekran ve kısıtlı işlem denemesi | Sarı doğrulama uyarı bandı görünür; doğrulanmamış hesap mentör profili oluşturamaz ve arama yapamaz | ✅ **Geçti** |
| **T-20 (`T20`)** | Yerel sunucu (`uvicorn`) loglarından doğrulama bağlantısının açılması | E-posta doğrulaması tamamlanır ve mentör profili oluşturma ekranı açılır | ✅ **Geçti** |
| **T-21 (`T01`)** | "Yeniden gönder" butonu ve arka arkaya istek (Rate Limit) testi | Yeni doğrulama bağlantısı gönderilir, önceki bağlantılar geçersiz kılınır ve geri sayım sayacı aktif olur | ✅ **Geçti** |
| **T-22** | Doğrulanmış hesap ile mentör profili oluşturma ve ders ekleme | Bölüm, tanıtım yazısı ve 4 ders (`BYM201`, `BYM202`, `BYM301`, `FIZ101`) profilde yayınlanır | ✅ **Geçti** |
| **T-23** | Daha önce kullanılmış doğrulama bağlantısının tekrar açılması | *"Doğrulama bağlantısı geçersiz veya süresi dolmuş"* uyarı ekranı gösterilir | ✅ **Geçti** |
| **Regresyon-1** | Faz 4 öncesi açılan `test.mentee@example.com` ve `test.mentor@example.com` ile giriş | Migration sonrası eski hesaplar sorunsuz giriş yapar | ✅ **Geçti** |
| **Regresyon-2 (`T04`)** | `test.mentee@example.com` hesabıyla mentör arama ekranında ders arama (`veri`) | Yeni doğrulanan mentör profili ve eklenen dersler arama sonuçlarında listelenir | ✅ **Geçti** |

### 4. Randevu Motoru Genişletilmiş QA Testleri (`pytest`)

PR #33, #35, #36 ve #37 (`GET /mentors/{mentor_id}/available-slots`, `POST /appointments`, `GET /appointments`, `PATCH /appointments/{id}/{approve|reject|cancel|complete}`, bildirimler ve arama saat filtresi) üzerine eklenen genişletilmiş sınır, güvenlik ve durum makinesi test sonuçlarıdır.

- **Toplam Backend Test Sonucu:** **325 / 325 Passed** (`19.39s` — 300 birim + 25 PostgreSQL entegrasyon testi)
- **Yeni Eklenen QA Test Dosyası:** `backend/tests/unit/test_appointments_qa_extended.py` (**19 senaryo**)

| Test Grubu / Fonksiyon | Doğrulanan Senaryo ve Beklenen Davranış | Senaryo Sayısı | Sonuç |
|---|---|---:|---|
| `test_slot_reopens_after_pending_cancellation` | Bekleyen (`pending`) talep iptal edildiğinde slotun yeniden müsait görünmesi ve başka öğrencinin talep açabilmesi | 1 | ✅ Passed |
| `test_slot_reopens_after_approved_cancellation` | Onaylı (`approved`) randevu başlangıçtan önce iptal edildiğinde slotun yeniden açılması | 1 | ✅ Passed |
| `test_second_student_cannot_request_occupied_pending_or_approved_slot` | Aktif (`pending`/`approved`) talebi bulunan slota ikinci öğrencinin talebinin `409 Conflict` ile reddedilmesi | 1 | ✅ Passed |
| `test_completed_appointment_cannot_be_cancelled` | Tamamlanmış (`completed`) randevunun sonradan iptal edilememesi (`409`) | 1 | ✅ Passed |
| `test_terminal_states_block_further_transitions` | Reddedilmiş/iptal edilmiş randevularda `approve`, `reject`, `cancel`, `complete` aksiyonlarının kilitli kalması (`409`) | 4 | ✅ Passed |
| `test_allowed_actions_matrix_for_mentor_and_mentee` | `pending -> approved -> cancelled` geçişlerinde `allowed_actions` listesinin mentör ve öğrenci rollerine göre doğru dönmesi | 1 | ✅ Passed |
| `test_unauthenticated_requests_return_401` | Token olmadan randevu uç noktalarına erişimin `401 Unauthorized` dönmesi | 1 | ✅ Passed |
| `test_unverified_user_cannot_list_or_view_appointments` | E-postası doğrulanmamış kullanıcının randevu ve boş slot uç noktalarından `403 Forbidden` alması | 1 | ✅ Passed |
| `test_nonexistent_appointment_returns_404` | Olmayan randevu ID'si için detay ve aksiyon isteklerinin `404 Not Found` dönmesi | 1 | ✅ Passed |
| `test_list_pagination_invalid_bounds_return_422` | `limit=0`, `limit=101`, `offset=-1` sınır değerlerinin `422` dönmesi | 3 | ✅ Passed |
| `test_appointment_note_stores_xss_and_sqli_payloads_safely` | `request_note` alanındaki XSS (`<script>`) ve SQLi (`DROP TABLE`, `OR 1=1`) girdilerinin hata sızdırmadan düz metin olarak saklanması | 3 | ✅ Passed |
| `test_full_notification_chain_actors_and_recipients` | `Talep -> Onay -> İptal` zincirinde bildirimlerin doğru alıcı ve aktör kimlikleriyle oluşması | 1 | ✅ Passed |


---

## Faz 4 Kapanış & Faz 5 Ara Regresyon Test Sonuçları (12 Aralık 2026)

**Test Ortamı:** Yerel Geliştirme Ortamı (PostgreSQL 16 + FastAPI Backend + React/Vite Frontend + Playwright)
**Kapsam:** Faz 4 sonrasındaki tüm modüller (PR #41–#49: Mentör Profil/Ders Ekranları, Bildirim Ekranları, Mentör Takvimi, Engelleme & Şikâyet UC-7, Rate Limit & Güvenlik Paketleri), bağımsız QA sınır/güvenlik testleri ve canlı arayüz regresyon kontrolleri.

### 1. Güncel Otomatik Test Özeti (Tüm Katmanlar)

| Test Katmanı | Araç | Kapsam | Toplam Test | Geçen | Kalan | Durum |
|---|---|---|---:|---:|---:|---|
| **Backend Birim & Entegrasyon** | `pytest` | Auth, Profil, Arama, Uygunluk, Randevu Motoru, Bildirimler, Rate-Limit, Engelleme/Şikâyet (UC-7) + Canlı PostgreSQL Eşzamanlılık/Kilit Testleri | **417** | **417** | 0 | ✅ **Geçti** |
| **Frontend Bileşen & Servis** | `Vitest` | 21 test dosyası: Sayfalar, Kartlar, Formlar, API Servisleri, Saat Dilimi, Okunmamış Bildirim Sayacı ve Güvenlik Aksiyonları | **424** | **424** | 0 | ✅ **Geçti** |
| **Uçtan Uca (E2E) Smoke** | `Playwright` | Ana Sayfa, `/health`, `/` (Chromium, Firefox, WebKit) | **9** | **9** | 0 | ✅ **Geçti** |
| **Ara Regresyon Toplamı** | — | **Tüm Test Katmanları Birleşik** | **850** | **850** | **0** | ✅ **Başarılı** |

### 2. Engelleme & Şikâyet (`UC-7`) Genişletilmiş QA Testleri (`pytest`)

PR #43, #47 ve #48 ile sisteme eklenen engelleme (`POST/GET/DELETE /blocks`) ve Şikâyet (`POST /appointments/{id}/complaints`, `GET /complaints`) uç noktaları için yazılan bağımsız QA test sonuçlarıdır:

- **Yeni Eklenen QA Test Dosyası:** `backend/tests/unit/test_blocks_complaints_qa_extended.py` (**7 senaryo**)
- **Canlı Veritabanı Migration:** `alembic upgrade head` ile `498af8accd3a_add_user_blocks_and_complaints` sürümü PostgreSQL üzerinde doğrulandı.

| Test Fonksiyonu | Doğrulanan QA Senaryosu ve Beklenen Davranış | Senaryo Sayısı | Sonuç |
|---|---|---:|---|
| `test_qa_unauthenticated_and_unverified_access_to_blocks_and_complaints` | Token olmadan (`401`) ve e-postasını doğrulamamış hesapla (`403`) engelleme/Şikâyet uç noktalarına erişimin engellenmesi | 1 | ✅ Passed |
| `test_qa_complaint_description_exact_upper_boundary_2000_chars` | Şikâyet açıklaması için tam üst sınır olan `2000` karakterlik girdinin `201 Created` ile kabul edilmesi | 1 | ✅ Passed |
| `test_qa_mutual_blocking_and_partial_unblock_still_blocks_appointments` | Karşılıklı engellemede taraflardan biri engeli kaldırsa dahi diğer tarafın engeli sürdüğü sürece yeni randevunun `403` ile engellenmesi | 1 | ✅ Passed |
| `test_qa_complaint_does_not_implicitly_block_user` | Şikâyet oluşturmanın otomatik engelleme tetiklememesi ve randevu akışını kilitlememesi | 1 | ✅ Passed |
| `test_qa_invalid_and_negative_ids_on_blocks_and_complaints` | `0` ve negatif ID sınırlarında sistemin hata vermeden `404`/`422` dönmesi | 1 | ✅ Passed |
| `test_qa_empty_lists_for_clean_user` | Engeli veya Şikâyeti olmayan kullanıcıda `GET /blocks` ve `GET /complaints` yanıtlarının boş `items: []` dönmesi | 1 | ✅ Passed |
| `test_qa_block_allowed_after_rejected_or_completed_appointment` | Reddedilmiş (`rejected`) randevu sonrasında da güvenlik engellemesinin çalışması | 1 | ✅ Passed |

### 3. Canlı Arayüz & Regresyon Kontrol Listesi (12 Aralık 2026)

| Kontrol Alanı | Doğrulanan Akış ve Beklenen Davranış | Durum |
| :--- | :--- | :--- |
| **Sıfırdan Kayıt & E-posta Doğrulama** | Yeni hesap kaydı (`qa.yeni.regresyon@istun.edu.tr`), sarı doğrulama uyarı bandı, tekrar gönderme rate-limit (`429 Too Many Requests`), doğrulama bağlantısı ile hesabın aktifleşmesi | ✅ **Geçti** |
| **Mentör Profili & Harf Notları (`#41`)** | Doğrulanmış hesapla profil oluşturma/düzenleme, ders ekleme/çıkarma ve harf notu görünümü | ✅ **Geçti** |
| **Mentör Takvimi & Slot Yönetimi (`#44`)** | Uygun saat (slot) ekleme/silme ve gelen randevu taleplerini yönetme ekranı | ✅ **Geçti** |
| **Bildirimler & Okunmamış Sayacı (`#42`)** | Randevu talebi sonrası üst menü okunmamış bildirim sayacının artması ve okundu olarak güncellenmesi | ✅ **Geçti** |
| **Şikâyet Et (`#48`, `UC-7`)** | Randevu kartı `"..."` menüsünden **Şikâyet Et** formunun açılması, doğrulama kuralları ve Şikâyet gönderimi | ✅ **Geçti** |
| **Engelle & Gizle (`#43`, `#47`, `#48`)** | Randevu kartı `"..."` menüsünden **Engelle** işlemi sonrası mentörün arama sonuçlarından ve müsait saatlerden gizlenmesi | ✅ **Geçti** |


---

## Faz 5 Ara Regresyon ve Ön Doğrulama Raporu (13 Aralık 2026)

PR #51 (Hesap Yönetimi - `UC-1`), PR #54 (Randevu Zaman Filtresi) ve Puanlama & Yorum (`§25`) şema doğrulamaları sonrası yerel PostgreSQL migration (`alembic upgrade head`) uygulanarak gerçekleştirilen otomatik ve manuel test sonuçlarıdır.

### 1. Otomatik Test Koşusu Özeti (`pytest`)

| Test Katmanı | Komut / Kapsam | Toplam Test | Geçen | Kalan | Durum |
|---|---|---:|---:|---:|---|
| **Backend Birim Testleri** | `pytest tests/unit` (Hesap Yönetimi `#51`, Tarih Filtresi `#54`, Review Şemaları `§25` dahil) | **445** | **445** | 0 | ✅ **Geçti** |
| **PostgreSQL Entegrasyon Testleri** | `pytest tests/integration` (`alembic upgrade head` sonrası canlı veritabanı kilit ve kısıt testleri) | **67** | **67** | 0 | ✅ **Geçti** |
| **Backend Toplam** | Tüm Backend Test Paketi | **512** | **512** | **0** | ✅ **Başarılı** |

### 2. Manuel API & Swagger UI Doğrulaması (13 Aralık 2026)

| Kontrol Alanı | Test Edilen Uç / Senaryo | Beklenen ve Gözlemlenen Sonuç | Durum |
| :--- | :--- | :--- | :--- |
| **Randevu Zaman Filtresi (`#54`)** | Swagger UI üzerinden `GET /appointments?role=all&limit=20&offset=0&starts_from=2026-12-13T18:09:00Z` | `200 OK` döndü; yalnızca belirtilen zaman damgasından sonraki gelecek randevular (`slot.starts_at > starts_from`) listelendi | ✅ **Geçti** |
| **Veritabanı Şema Senkronizasyonu (`#51`)** | `alembic upgrade head` ve `python -m app.seed_demo_data` | Hesap kapatma (`deleted_at`) migration'ı sorunsuz uygulandı ve demo verileri yüklendi | ✅ **Geçti** |

---

## Faz 5 — Geçmiş Test Koşusu (512/512) · Randevu Mesajlaşması QA (#59) ve Puanlama & Yorum (§25) Test Sonuçları (15 Aralık 2026)

PR #67 için `e313f59` üzerine uygulanan düzeltmelerle 15 Aralık 2026 tarihinde çalıştırıldı.
Python 3.12 ve PostgreSQL 17.12 kullanıldı. Boş veritabanına migration zinciri uygulandı,
dersler ve demo kullanıcıları yüklendi. Bu koşum yalnızca backend kapsamındadır.
Final regresyonu tüm PR’lar birleştikten sonra aynı `develop` commit’i üzerinden raporlanacaktır.

### 1. Otomatik Test Koşusu Özeti (`pytest`)

| Test Katmanı | Komut / Kapsam | Toplam Test | Geçen | Kalan | Durum |
|---|---|---:|---:|---:|---|
| **Backend Birim Testleri** | `pytest tests/unit` (Hesap Yönetimi `#51`, Tarih Filtresi `#54`, Review Şemaları `§25` dahil) | **445** | **445** | 0 | ✅ **Geçti** |
| **PostgreSQL Entegrasyon Testleri** | `pytest tests/integration` (`alembic upgrade head` sonrası canlı veritabanı kilit ve kısıt testleri) | **67** | **67** | 0 | ✅ **Geçti** |
| **Backend Toplam** | Tüm Backend Test Paketi | **512** | **512** | **0** | ✅ **Başarılı** |

### 2. Manuel API & Swagger UI Doğrulaması (13 Aralık 2026)

| Kontrol Alanı | Test Edilen Uç / Senaryo | Beklenen ve Gözlemlenen Sonuç | Durum |
| :--- | :--- | :--- | :--- |
| **Randevu Zaman Filtresi (`#54`)** | Swagger UI üzerinden `GET /appointments?role=all&limit=20&offset=0&starts_from=2026-12-13T18:09:00Z` | `200 OK` döndü; yalnızca belirtilen zaman damgasından sonraki gelecek randevular (`slot.starts_at > starts_from`) listelendi | ✅ **Geçti** |
| **Veritabanı Şema Senkronizasyonu (`#51`)** | `alembic upgrade head` ve `python -m app.seed_demo_data` | Hesap kapatma (`deleted_at`) migration'ı sorunsuz uygulandı ve demo verileri yüklendi | ✅ **Geçti** |

---

## Faz 5 — Randevu Mesajlaşması QA (#59) ve Puanlama & Yorum (§25) Test Sonuçları (15 Aralık 2026)

**Güncel Koşum & Commit:** `feature/hilal-faz5-tests` (`4696df1` itibarıyla doğrulanan koşum) — **791/791** geçti (666 birim testi `48.03s` içinde 2 uyarı ile ve 125 PostgreSQL entegrasyon testi `24.86s` içinde olmak üzere toplam 791 test geçti; değerlendirme API testleri birim testlerine dahildir).

**Test Ortamı:** Yerel Geliştirme Ortamı (PostgreSQL 17 + FastAPI Backend)  
**Yürüten:** Hilal Zeynep Karaca (QA & Puanlama API Sorumlusu)  
**Test Edilen Dal ve Commit:** `feature/hilal-faz5-tests` (Güncel PR HEAD: `39d4138`; son 791/791 test koşumu `4696df1` üzerinde doğrulandı, PR #67)

### 1. Otomatik Test Koşusu Özeti (`pytest`)

| Test Katmanı | Komut / Kapsam | Toplam Test | Geçen | Kalan | Durum |
|---|---|---:|---:|---:|---|
| **Backend Birim Testleri** | `python -m pytest tests/unit` (Mesajlaşma QA #59 + Puanlama API & Sınır Testleri §25 dahil) | **666** | **666** | 0 | ✅ **Geçti** |
| **PostgreSQL Entegrasyon Testleri** | `python -m pytest tests/integration` (`alembic upgrade head` sonrası eşzamanlılık, tekil kısıt ve KVKK anonimleştirme testleri) | **125** | **125** | 0 | ✅ **Geçti** |
| **Backend Toplam** | **Tüm Backend Test Paketi** | **791** | **791** | **0** | ✅ **Başarılı** |

### 2. Eklenen Uygulama ve QA Test Dosyaları

- **Puanlama API Uygulaması (§25):**
  - `backend/app/schemas/review.py`, `backend/app/services/review.py`, `backend/app/routers/reviews.py`
  - `POST /appointments/{appointment_id}/reviews` (`201 Created`) ve `GET /mentors/{mentor_id}/reviews` (`200 OK`, sayfalama + kimlik gizleme, üç değerlendirme eşiği ve ay içi metin sıralaması)
  - `GET /appointments` ve `GET /appointments/{appointment_id}` yanıtlarına `my_rating` alanı ile `allowed_actions` listesine `"review"` aksiyonu entegrasyonu
- **Puanlama API Birim & Sınır Testleri (`backend/tests/unit/test_reviews_api.py` — 37 test):**
  - Başarı akışları (yorumlu/yorumsuz), mükerrer değerlendirme (`409`), yetki/rol kontrolleri (`401`, `403`, `404`), randevu durum makinesi (`completed` ve bitişten sonra mentör hesabı kapalı veya 24 saat geçmiş `approved`), sınır değerleri (`1..5` katı tam sayı, `bool` reddi, `1000` karakter yorum sınırı, boşluk kırpma), sayfalama (`limit`, `offset`, `has_more`) ve hesap kapatma sonrası yorum anonimleştirme (`comment: null`).
- **Puanlama PostgreSQL Entegrasyon Testleri (`backend/tests/integration/test_reviews_postgres.py` — 2 test):**
  - Eşzamanlı mükerrer puanlama yarışında (`Barrier` ile iki paralel oturum) PostgreSQL satır kilidi ve `UNIQUE` kısıtı sayesinde yalnızca bir isteğin `201`, diğerinin `409 Conflict` dönmesi.
  - Öğrenci hesabı kapatıldığında (`close_account`) PostgreSQL üzerinde `comment` alanının `NULL` yapılması ve `rating` değerinin korunması.
- **Randevu Mesajlaşması Bağımsız QA Testleri (`backend/tests/unit/test_messages_qa.py` — 9 test):**
  - Boş mesaj dizisi, sayfalama sınırları (`limit=1`, `limit=100`), `reject` ve `complete` geçişlerinde mesajlaşmanın salt-okunur/kapalı kalması, önceki randevudan gelen engelin yeni randevuya etkisi, engel kaldırılınca mesajlaşmanın geri açılması ve kapanmış hesaplarda gönderim engeli/geçmiş koruması.
