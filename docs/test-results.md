# Akran Mentörlük Sistemi - Test Sonuçları Raporu

**Son Güncelleme:** 16 Aralık 2026
**Test Sorumlusu:** Hilal Zeynep Karaca (QA)  
**Test Edilen Dal ve Commit:** `develop` @ `e7cad20` — Faz 5 final regresyonu (bkz. en alttaki "Faz 5 — Final Regresyon" bölümü). Önceki bölümler o tarihteki koşumları gösterir.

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
**Test Edilen Dal ve Commit:** `feature/hilal-faz5-tests` (son 791/791 test koşumu `4696df1` üzerinde doğrulandı, PR #67)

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

---

## Faz 5 — Final Regresyon (16 Aralık 2026)

**Test edilen commit:** `develop` @ `e7cad20` (Merge #82). Faz 5'in tüm PR'ları (#50–#82) birleşmiş hâli; `main`'e giden sürüm (#68). Backend paketleri ve uçtan uca senaryolar `8757466` üzerinde koşuldu; `8757466 → e7cad20` arasında yalnızca iki frontend dosyası değişti (#82), backend aynı. Frontend paketleri `e7cad20` üzerinde yeniden koşuldu.
**Ortam:** Python 3.13, PostgreSQL 16, Node 22 (Vite 8, Vitest 5). Tüm koşumlar **ayrı ve geçici bir test ortamında** yapıldı (yeni oluşturulan PostgreSQL sunucusu ve sıfırdan açılan veritabanları); ekibin mevcut veritabanlarına dokunulmadı. Kullanılan veritabanları koşumdan sonra silindi.

**Temiz kurulum ve migration kontrolü** (Tuğba'nın #68 notu):

| Kontrol | Veritabanı | Sonuç |
|---|---|---|
| Boş veritabanına `alembic upgrade head` | `akran_mentorluk` (yeni oluşturuldu) ve `akran_final_tmp` (ayrı geçici) | 12 migration hatasız, head `699662f57299` (tek head) |
| `alembic downgrade base` → yeniden `upgrade head` | `akran_final_tmp` | 12 geri alma + 12 yeniden uygulama hatasız |
| Seed betikleri | `akran_final_tmp` | `seed_courses` 102 ders; `seed_demo_users`; `seed_demo_data` 4 geçmiş randevu + 3 değerlendirme; ikinci çalıştırmada 0 ekleme (tekrar çalıştırılabilir) |
| PostgreSQL entegrasyon paketi | `akran_mentorluk` (yalnız `seed_courses` sonrası) | **130/130** geçti |
| PostgreSQL entegrasyon paketi, demo verisi yüklü veritabanında | `akran_final_tmp` | 129 geçti, 1 atlandı (`test_seed_demo_data_postgres`: veritabanında demo değerlendirmeleri zaten olduğunda bilerek atlanır), 0 kaldı |

**Yürüten:** Hilal Zeynep Karaca (QA). _YZ (Claude) desteğiyle yürütüldü ve raporlandı._

### 1. Otomatik test paketleri

| Katman | Komut | Toplam | Geçen | Kalan | Süre | Durum |
|---|---|---:|---:|---:|---:|---|
| Backend birim | `python -m pytest tests/unit` | 666 | 666 | 0 | 57 sn | ✅ Geçti |
| PostgreSQL entegrasyon | `python -m pytest tests/integration` | 130 | 130 | 0 | 22 sn | ✅ Geçti |
| Frontend birim/bileşen | `npm test` (Vitest, 38 dosya) | 642 | 642 | 0 | — | ✅ Geçti |
| Frontend lint | `npm run lint` (oxlint) | — | — | 0 uyarı | — | ✅ Temiz |
| Frontend biçim | `npm run format:check` (Prettier) | — | — | — | — | ✅ Temiz |
| Frontend derleme | `npm run build` (Vite) | — | — | — | — | ✅ Başarılı |
| **Toplam otomatik test** | | **1438** | **1438** | **0** | | ✅ |

Notlar:
- `test_review_rules.py::test_approved_is_not_reviewable_before_24_hours` tam koşu bir dakikayı geçince rastgele düşüyordu (zaman modül yüklenirken alınıyordu). #81 ile düzeltildi; bu koşumda tam paket içinde geçti.
- Yorum listesinin ay gruplaması ile ay etiketi farklı saat dilimine göre hesaplanıyordu; #75 ile UTC'ye bağlandı ve `Europe/Istanbul` oturumunda regresyon testi eklendi (entegrasyon 125 → 126; #79'un demo verisi testleriyle 130).

### 2. Uçtan uca API senaryoları (gerçek backend)

Yukarıdaki temiz ve seed'lenmiş veritabanında `uvicorn` ile ayağa kaldırılan gerçek API'ye HTTP istekleriyle, demo senaryosundaki akışlar ve kural sınırları denendi. Doğrulama bağlantısı konsol e-posta çıktısından alındı. "Randevu bitti / 24 saat geçti" durumları için yalnızca ilgili uygunluk saatinin zamanı veritabanında geçmişe kaydırıldı (uygulama koduna dokunulmadı). Senaryo betiği geçicidir, repoya eklenmedi.

**Sonuç: 103 senaryo, 103 geçti, 0 kaldı.**

| Alan | Geçen / Toplam | Denenen başlıca senaryolar |
|---|---|---|
| UC-1 Kayıt ve doğrulama | 10 / 10 | Kayıt 201 (doğrulanmamış), aynı e-posta 409, geçersiz alanlar 422, yanlış parola 401, doğrulanmamış hesap arama/randevuda 403, konsol bağlantısıyla doğrulama, geçersiz token 4xx, tokensız 401 |
| UC-3 Arama ve puan filtresi | 13 / 13 | Türkçe harf duyarsız arama (`MATEMATİK`), kendi profili sonuçta yok, 3'ten az değerlendirmede ortalama `null`, 0,5 adımlı ortalama, `min_rating` 4/5 süzmesi, geçersiz `min_rating` ve 101 karakter 422, yorum listesinde tekil puan/kimlik yok, tarih `YYYY-MM`, aylar yeniden eskiye, tokensız 401, olmayan mentör 404 |
| UC-4/5 Uygunluk ve randevu | 21 / 21 | Saat ekleme 201, çakışan saat 409, geçmiş saat ve ters aralık reddi, profilsiz kullanıcı saat ekleyemez, talep 201 (not düz metin), aynı saate ikinci talep 409, mentör kendi saatine talep açamaz, talep/onay bildirimleri, öğrenci onaylayamaz, taraf olmayan 404, çift onay 409, bitmemiş randevu tamamlanamaz 409, onaylı randevulu saat kaldırılamaz 409, iptal ve iptal sonrası saatin yeniden alınması, red |
| Faz 5 Mesajlaşma | 9 / 9 | Onaylı randevuda mesaj (HTML düz metin), 2001 karakter ve boş mesaj 422, taraf olmayan 404, reddedilmiş randevuda 409, art arda mesajlarda tek okunmamış bildirim, dakikada 20 mesaj sınırında 429 ve sınırın kullanıcıya özel olması |
| Faz 5 Puanlama (§25) | 19 / 19 | Bitmemiş ve "bitti ama 24 saat dolmadı" randevuda 409, 24 saat sonra `review` açılır, mentör değerlendiremez 403, puan 6 ve 1001 karakter 422, değerlendirme 201, ikinci değerlendirme 409, `my_rating`, reddedilmiş/iptal 409, 1–2 değerlendirmede ortalama ve liste gizli, 3. değerlendirmede ortalama (4,33 → 4,5), yalnız yazılı yorumlar listelenir, ay içinde metne göre sıra, sayfalama `has_more`, `min_rating=4.5` süzmesi, "tamamlandı" bildirimi |
| Şikâyet ve engelleme | 10 / 10 | Kısa açıklama ve geçersiz kategori 422, şikâyet 201, ikinci şikâyet 409, taraf olmayan 404, engelleme 201, engellenen mentör aramada yok, engel varken talep reddi, engel kaldırma 204 ve talebin yeniden açılması |
| Admin (UC-7) | 13 / 13 | Admin olmayan 403 ve tokensız 401 (`/admin/complaints`, `/admin/stats`), açık şikâyet listesi, şikâyetli randevunun mesajları, olmayan şikâyet 404, kısa gerekçe ve geçersiz durum 422, gerekçeli karar 200, ikinci karar 409, istatistikler, şikâyetçinin kararı görmesi |
| Hesap yönetimi | 8 / 8 | Yanlış mevcut parola reddi, parola değişimi ve eski token 401, yanlış parolayla hesap kapanmaz, hesap kapatma, kapanan hesabın token'ı ve girişi 401, kapanan hesabın yorumu listeden çıkar ama puanı sayılmaya devam eder |

### 3. Manuel (tarayıcı) test

**Yürüten:** Hilal Zeynep Karaca, 16 Aralık 2026. Kendi yerel ortamında (develop, gerçek backend + PostgreSQL) `docs/demo-senaryosu.md` adımları tarayıcıda izlendi: kayıt ve e-posta doğrulama, mentör arama ve puan filtresi, randevu talebi ve onay, mesajlaşma, değerlendirme (Deniz → Ayşe), 3 değerlendirme eşiğiyle ortalama ve yorum listesi, şikâyet ve engelleme, admin kararı.

**Sonuç:** Aşağıdaki iki gözlem dışında adımlar beklendiği gibi çalıştı. M1 gerçek hataydı ve düzeltildi; M2'nin kök nedeni doğrulanmadı ve takipte.

| # | Ekran | Gözlem | Değerlendirme | Durum |
|---|---|---|---|---|
| M1 | Randevu talebi → mentör kartındaki "N değerlendirme" bağlantısı | Bağlantıya tıklanınca sayfa "Mentör bilgisi bulunamadı" ekranına düşüyor (`/mentors/<id>/randevu-talebi#ogrenci-yorumlari`). | **Gerçek hata, her seferinde tekrarlanıyor.** Bağlantı düz `<a href="#…">`; tarayıcı yeni bir geçmiş kaydı açıyor, React Router mentör bilgisini taşıyan rota durumunu kaybediyor (`MentorReviews.jsx`, `RatingSummary`). Veri kaybı yok, "Mentör ara" ile dönülüyor; demoda görünür. Düzeltme: #82 (bağlantı adresi değiştirmeden başlığa kaydırma + odak, yeni test). | ✅ Düzeltildi (#82), tarayıcıda tekrar denendi |
| M2 | Engelleme → Mentör ara | Engelleme sonrası mentör aramada görünmeye devam ediyor; talep gönderilince 403 "Bu kullanıcıyla yeni randevu veya mesaj oluşturulamaz." | **Kök neden doğrulanmadı.** Sözleşmeye göre (api-contract §18, §21) arama yalnızca **aramayı yapanın engellediği** mentörü gizler. Mentör öğrenciyi engellediyse mentör görünmeye devam eder ve talep 403 alır. Gözlem ise öğrencinin **kendi engellediği** mentörün de görünmesini içeriyor; bu, sözleşmeye göre olmaması gereken bir durum. Temiz veritabanında API ile ve uçtan uca senaryoda (§2) öğrencinin engellediği mentör aramadan çıktı, yani gözlem tekrarlanmadı. Gözlemin yapıldığı yerel veritabanında kimin kimi engellediği sorguyla doğrulanmadığı için "mentör öğrenciyi engellemişti" açıklaması bir ihtimal olarak kalıyor. Doğrulamak için yerel veritabanında: `SELECT b.email AS engelleyen, m.email AS engellenen FROM user_blocks ub JOIN users b ON b.id = ub.blocker_user_id JOIN users m ON m.id = ub.blocked_user_id;` Talebin 403 ile engellenmesi her durumda doğru çalıştı. | ⚠️ Tekrarlanmadı, takipte |

### 4. Final sırasında bulunan ve düzeltilen hatalar

| PR | Bulgu | Düzeltme | Doğrulama |
|---|---|---|---|
| #75 | Yorum listesinde ay gruplaması veritabanı oturum saat dilimine, ay etiketi UTC'ye göre hesaplanıyordu; ayın ilk saatlerinde yazılan yorum yanlış ayın etiketiyle dönüyordu. | Gruplama UTC'ye bağlandı. | `Europe/Istanbul` oturumunda regresyon testi (düzeltmesiz düşüyor). Merge edildi. |
| #81 | `test_approved_is_not_reviewable_before_24_hours` tam koşu bir dakikayı geçince rastgele düşüyordu (zaman modül yüklenirken alınıyordu). | Zaman test içinde alınıyor (yalnız test). | 65 sn bekleyen test önüne konunca düzeltmesiz düşüyor. Merge edildi. |
| #82 | M1: "N değerlendirme" bağlantısı talep sayfasındaki mentör bilgisini kaybettiriyordu. | Bağlantı adresi değiştirmeden yorumlar başlığına kaydırıyor ve odaklıyor. | Yeni bileşen testi (düzeltmesiz düşüyor); frontend 642/642. Berat onayladı, merge edildi. Merge sonrası tarayıcıda manuel olarak tekrar denendi: bağlantı yorumlara götürüyor, mentör bilgisi korunuyor. |

### 5. Performans ölçümü (QR-05)

**Hedef:** Ekip planı QR-05'in ölçülmeden karşılanmış sayılmayacağını söylüyor, ancak sayısal bir hedef (ör. "p95 < X ms") ne planda ne de repodaki dokümanlarda tanımlı. Bu yüzden aşağıdaki tablo **ölçüm sonucudur**. QR-05 için "karşılandı" ya da "karşılanmadı" kararı, ekip bir eşik belirlediğinde bu değerlerle verilir.

**Yöntem ve ortam:**
- Kod: `develop` @ `e7cad20`. Tek `uvicorn` süreci (1 worker, `--reload` yok). PostgreSQL 16 aynı makinede. 4 çekirdekli, 15 GB bellekli bir Linux konteyner. Ölçüm istemcisi de aynı makinede çalıştı, yani ağ gecikmesi yok. **Üretim ortamı değildir.** Sunucuda süreler farklı olabilir.
- Ayrı ve geçici bir veritabanı (`akran_perf_tmp`) sıfırdan kuruldu: migration, `seed_courses`, `seed_demo_users`, `seed_demo_data`. Üzerine SQL ile sentetik hacim eklendi. Ölçümden sonra veritabanı silindi ve mevcut veritabanlarına dokunulmadı.
- Veri hacmi: 305 kullanıcı, 204 mentör, 612 mentör–ders kaydı, 3434 uygun saat, 2404 randevu (2400'ü tamamlanmış), 1892 değerlendirme, 198 açık şikâyet.
- Her uç nokta için önce 5 ısınma isteği atıldı, ardından sıralı 100 istek gönderildi (giriş ve randevu oluşturmada 50). Süreler istemci tarafında ölçülen uçtan uca yanıt süreleridir. Bütün yanıtlar başarılı döndü (2xx).

| Uç nokta | Senaryo | n | Dönen kayıt | p50 (ms) | p95 (ms) | En yüksek (ms) |
|---|---|---|---|---|---|---|
| `GET /mentors/search` | Belirli ders adı ("Temel İngilizce II") | 100 | 13 mentör | 16,2 | 21,2 | 30,5 |
| `GET /mentors/search` | Geniş arama ("a", en kötü durum) | 100 | 201 mentör | 32,9 | 54,9 | 137,5 |
| `GET /mentors/search` | Geniş arama + `min_rating=4` | 100 | 172 mentör | 31,2 | 47,0 | 161,4 |
| `GET /mentors/search` | Geniş arama + 14 günlük saat aralığı | 100 | 201 mentör | 34,9 | 52,6 | 118,3 |
| `GET /mentors/{id}/reviews` | Yorum listesi (puan özeti dahil) | 100 | — | 9,1 | 10,9 | 13,7 |
| `GET /mentors/{id}/available-slots` | Uygun saatler | 100 | 5 saat | 8,6 | 12,2 | 14,6 |
| `GET /appointments?role=mentor` | Mentörün randevuları | 100 | 12 | 15,7 | 20,7 | 27,3 |
| `GET /appointments?role=mentee` | Öğrencinin randevuları | 100 | 24 | 18,9 | 22,6 | 28,1 |
| `POST /appointments` | Randevu talebi (50 farklı öğrenci, 50 farklı boş saat) | 50 | — | 27,3 | 34,5 | 66,0 |
| `GET /admin/complaints` | Şikâyet listesi (ilk sayfa) | 100 | 20 | 10,9 | 13,7 | 14,6 |
| `GET /admin/stats` | Admin istatistikleri | 100 | — | 10,3 | 13,2 | 16,1 |
| `POST /auth/login` | Giriş (50 farklı kullanıcı) | 50 | — | 64,2 | 75,4 | 80,5 |

**Eşzamanlı yük:** 10 istemcinin her biri art arda 20 istek gönderdi (toplam 200 istek, tek worker).

| Senaryo | p50 (ms) | p95 (ms) | En yüksek (ms) | Verim (istek/sn) |
|---|---|---|---|---|
| Belirli ders araması | 129,0 | 157,7 | 181,9 | 76,7 |
| Geniş arama (201 mentör) | 349,4 | 442,7 | 531,2 | 28,5 |

**Değerlendirme:**
- Tek kullanıcıda bütün uç noktalar 100 ms'nin altında kaldı (p95). En yavaş olan giriş, çünkü Argon2 parola doğrulaması bilerek yavaş tasarlanmıştır.
- Arama süresi dönen mentör sayısıyla artıyor. Sonuç listesi sayfalanmadığı için 201 mentörün döndüğü en kötü durumda tek istek ~33 ms sürüyor. 10 eşzamanlı istemcide p95 ~440 ms'ye çıkıyor. Bu ölçüm tek worker ile yapıldı. Çok worker ile kurulum üretim kararıdır ve burada denenmedi.
- Yan gözlem: ölçüm sırasında aynı IP'den 100'ü aşan giriş denemesi `429` aldı. Bu, QR-10 hız sınırının beklendiği gibi çalıştığını gösteriyor. Giriş ölçümü sınırın altında kalacak şekilde yapıldı.
- Ölçüm betikleri ve veri SQL'i repoya eklenmedi. Tek seferlik betiklerdir ve proje klasöründe (`final/performans/`) duruyor.

### 6. Kapsam dışı / ayrı raporlanan

- **Kullanılabilirlik (QR-06):** ayrı rapor (`docs/kullanilabilirlik-testi.md`), 21 Aralık'a kadar teslim edilecek.
- **Güvenlik ve McCabe:** Mert'in raporları (`docs/quality/`, #72).

### 7. Sonuç

`e7cad20` (develop, `main`'e gidecek sürüm) itibarıyla: tüm otomatik paketler (**1438/1438**) ve **103/103** uçtan uca API senaryosu geçti; migration zinciri boş veritabanında sorunsuz kuruldu. Performans ölçümünde (QR-05) tek kullanıcıda bütün uç noktaların p95 değeri 100 ms'nin altında kaldı. QR-05 için sayısal bir hedef tanımlı olmadığından sonuç ölçüm verisi olarak raporlandı. Manuel testte bulunan arayüz hatası (M1) #82 ile düzeltildi ve tarayıcıda tekrar denenerek doğrulandı. M2 (engelleme sonrası aramada görünme) temiz veritabanında ve uçtan uca senaryoda tekrarlanmadı; kök nedeni doğrulanmadığı için takipte. Talep her durumda doğru biçimde engelleniyor. **Final regresyonda doğrulanmış açık hata yok; M2 takipte.**
