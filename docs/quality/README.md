# Kalite Raporları: McCabe Karmaşıklığı (Genel Özet)

Sorumlu: Mert Mak · Faz 4, Sistematik Test ve Kalite Güvencesi (iii. modül bazında McCabe karmaşıklığı) · Faz 5'te admin modülüyle güncellendi

Bu dosya projenin tamamı için ölçülen çevrimsel karmaşıklığın özetidir. Modüllerin ayrıntılı raporları (temel yol analizi, kara/beyaz kutu testleri, MI) aynı klasördedir:

| Modül | Rapor | Sorumlu |
|---|---|---|
| Kimlik ve e-posta doğrulama (UC-1) | [auth-module.md](auth-module.md) (#28) | Dilara |
| Mentor arama (UC-3) | [search-module.md](search-module.md) | Yusuf |
| Mentor profili ve arama ekranları (frontend) | [mentor-screens.md](mentor-screens.md) (#29) | Miraç |
| Randevu motoru ve bildirimler (UC-4, UC-5) | [appointment-module.md](appointment-module.md) (#38) | Yusuf |
| Mentör takvimi ve gelen talepler (frontend) | [mentor-calendar.md](mentor-calendar.md) (#44) | Miraç |
| Bildirim ekranları (frontend) | [notification-screens.md](notification-screens.md) (#42) | Miraç |
| Admin denetimi: şikâyet kararı, istatistikler (UC-7) | Bu dosya, §3 (#52) | Mert |

## 1. Yöntem

- **Ölçüt:** McCabe çevrimsel karmaşıklığı (CC) = karar noktası sayısı + 1. Değer, bir fonksiyonu tam dal kapsamıyla test etmek için gereken en az bağımsız yol sayısıdır (McCabe, 1976).
- **Backend:** radon 6.0.1 (`radon cc`). `if`, `elif`, döngüler, `except`, `and`/`or` ve comprehension koşulları sayılır.
- **Frontend:** ESLint 9 `complexity` kuralı. Radon'un saydıklarına ek olarak `?:`, `??`, optional chaining (`?.`), varsayılan parametre değerleri ve JSX içindeki koşullu render (`{x && <A/>}`) de sayılır. Bu yüzden frontend değerleri backend ile birebir karşılaştırılamaz; aynı mantık JS'de genelde birkaç puan yüksek çıkar.
- **Derece ölçeği (radon):** A 1–5 · B 6–10 · C 11–20 · D 21–30 · E 31–40 · F 41+. Frontend için de aynı ölçek kullanıldı.
- **Kalite kapısı (ekip önerisi):** yeni fonksiyonlarda CC ≤ 10. Aşan fonksiyon PR incelemesinde bölünme gerekçesiyle tartışılır.
- **Ölçülen sürüm:** backend `develop` @ `f1e002e` (9 Aralık 2026; takvim #33, randevu motoru #35, bildirim API'si #36, saat filtresi #37, hız sınırı #18, güvenlik testleri #23, engelleme ve şikâyet #43 ve #47 dahil). Backend `73d8b25`'e kadar değişmediği için değerleri aynıdır. Frontend `develop` @ `73d8b25` (mentor ekranları #29, profil düzenleme #41, bildirim ekranları #42, mentör takvimi #44, randevu talebi #39, Şikâyet et / Engelle #48 dahil). Admin modülü (#52) `feature/mert-admin` @ `32d70d8` üzerinde ölçülüp backend değerlerine eklendi (12 Aralık 2026); frontend değişmedi. İlk ölçüm `2556cdd` üzerindeydi; değişim §4'te.

## 2. Genel sonuç

| | Backend (`backend/app`) | Frontend (`frontend/src`) |
|---|---|---|
| Ölçülen fonksiyon/metot | 145 (sınıflarla 201 blok) | 624 |
| Ortalama CC | **2,27 (A)** | **1,95 (A)** |
| A (1–5) | 137 | 591 |
| B (6–10) | 8 | 32 |
| C (11–20) | **0** | **1** |
| D ve üzeri | 0 | 0 |
| En yüksek | 9, `services/availability_slot.py: update_slot` | 15, `pages/Login.jsx: Login` |

Ortalamalar yalnızca fonksiyon ve metotlar üzerinden hesaplandı. Radon'un `--total-average` çıktısı sınıfları da saydığı için daha düşüktür (backend: 201 blok, **2,00**). Test dosyaları ölçüme dahil değildir.

## 3. Backend: modül bazında

Yalnızca fonksiyon ve metotlar sayıldı. Pydantic ve SQLAlchemy sınıflarının değeri 1–3'tür ve karar mantığı içermez.

| Modül | Sorumlu | Fonk. | Ort. CC | Maks. CC | En karmaşık |
|---|---|---|---|---|---|
| `services/appointment.py` | Yusuf | 27 | 3,63 | 8 (B) | `_time_problem`, `parse_statuses` |
| `services/availability_slot.py` | Tuğba | 12 | 2,67 | 9 (B) | `update_slot` |
| `services/mentor.py` | Tuğba | 7 | 3,29 | 7 (B) | `update_profile` |
| `services/email_verification.py` | Dilara | 7 | 2,57 | 5 | `seconds_until_resend`, `verify_token` |
| `services/notification.py` | Yusuf | 7 | 1,86 | 3 | `mark_read` |
| `services/block.py` | Mert | 9 | 1,89 | 4 | `other_party` |
| `services/complaint.py` | Mert | 3 | 1,67 | 2 | `create_complaint`, `list_my_complaints` |
| `services/admin.py` | Mert | 6 | 2,00 | 4 | `decide_complaint` |
| `services/email.py` | Dilara | 2 | 2,00 | 3 | `send_email` |
| `services/course.py` | Tuğba | 1 | 1,00 | 1 | — |
| `security/errors.py` | Mert | 1 | 4,00 | 4 | `validation_exception_handler` |
| `security/dependencies.py` | Mert | 4 | 2,25 | 4 | `get_current_user` |
| `security/token.py` | Mert | 3 | 2,33 | 4 | `_settings` |
| `security/rate_limit.py` | Mert | 6 | 1,83 | 4 | `RateLimiter.hit` |
| `security/password.py` | Mert | 2 | 1,50 | 2 | `verify_password` |
| `routers/auth.py` | Dilara | 5 | 2,40 | 3 | `register_user`, `login_user`, `resend_verification` |
| `routers/search.py` | Yusuf | 4 | 2,00 | 5 | `search_mentors` |
| `routers/appointments.py` | Yusuf | 5 | 1,00 | 1 | — |
| `routers/availability_slots.py` | Tuğba | 4 | 1,00 | 1 | — |
| `routers/notifications.py` | Yusuf | 4 | 1,00 | 1 | — |
| `routers/blocks.py`, `routers/complaints.py`, `routers/admin.py` | Mert | 8 | 1,00 | 1 | — |
| `routers/mentors.py` | Tuğba | 5 | 1,00 | 1 | — |
| `routers/courses.py` | Tuğba | 1 | 1,00 | 1 | — |
| `schemas/availability_slot.py` | Tuğba | 3 | 3,00 | 4 | `validate_update` |
| `schemas/mentor.py` | Tuğba | 1 | 3,00 | 3 | `at_least_one_field` |
| `schemas/appointment.py` | Yusuf | 1 | 3,00 | 3 | `strip_note` |
| `schemas/auth.py` | Dilara | 4 | 1,75 | 3 | `_normalize_email` |
| `main.py`, `database.py` | Tuğba | 3 | 1,00 | 1 | — |

**Not:** Bu tabloda yalnızca fonksiyon ve metotlar sayıldı. Modül raporlarındaki tablolar (ör. [appointment-module.md](appointment-module.md) §2.3) Pydantic/SQLAlchemy sınıflarını da blok olarak sayar. Bu yüzden şema dosyalarında sayılar farklı görünür: `schemas/appointment.py` burada 1 fonksiyon / 3,00, modül raporunda 8 blok / 1,63. İki ölçüm de doğrudur. Sınıf içermeyen `services/appointment.py` için değerler iki raporda aynıdır. Motorun ilk sürümünde üç fonksiyon kalite kapısını aşıyordu (14, 14, 11); davranış değiştirilmeden bölündü (bkz. [appointment-module.md](appointment-module.md) §2.2).

#18 ve #23 develop'a girmeden önce güncel develop ile birleştirilip test edildi: 336 birim ve 25 PostgreSQL entegrasyon testi geçti, C veya üzeri blok eklenmedi.

Engelleme ve şikâyet (#43, #47) 17 fonksiyon ve 8 sınıf ekledi; en yüksek değer 4 (`other_party`). Engelleme kontrolü randevu motoruna tek fonksiyon çağrısıyla (`ensure_not_blocked`) bağlandı, arama ve boş saat filtresi ise SQL koşulu (`blocked_by_viewer`) olarak eklendi. Bu yüzden `services/appointment.py` (27 fonksiyon, ort. 3,63, maks. 8) ve `search_mentors` (5) değişmedi. Ölçüm sonrası 378 birim ve 28 PostgreSQL entegrasyon testi geçti.

Admin modülü (#52) 10 fonksiyon ve 6 şema sınıfı ekledi; en yüksek değer 4 (`decide_complaint`: şikâyet yok → 404, admin şikâyetin tarafı → 403, karar zaten verilmiş → 409, başarılı karar). Bu dört temel yolun her biri ayrı bir testle sınanıyor. Yetki kontrolü router'larda tekrarlanmadı; tek bağımlılıkta (`get_admin_user`, CC 2) toplandı, bu yüzden üç admin router fonksiyonu 1'dir. `scripts/make_admin.py` (`make_admin`, CC 4: kullanıcı yok, hesap kapatılmış, doğrulanmamış) `app/` dışında olduğu için toplam değerlere katılmadı. #52 inceleme düzeltmeleri ve #51 ile birleştirme sonrası (`deleted_at` filtresi, CHECK kısıtı) 448 birim ve 72 PostgreSQL entegrasyon testi geçti (admin için 24 birim, 5 PostgreSQL testi: 1 eşzamanlılık, 4 CHECK kısıtı). `get_stats` 1'de kaldı; tablodaki değerler #52'nin ilk ölçümüdür, #50 ve #51 sonrası yeniden ölçülecektir.

## 4. Frontend: dosya bazında

| Dosya | Sorumlu | Fonk. | Ort. CC | Maks. CC | En karmaşık |
|---|---|---|---|---|---|
| `pages/Login.jsx` | Berat | 6 | 4,83 | **15 (C)** | `Login` bileşeni |
| `components/VerificationNotice.jsx` | Berat | 13 | 2,38 | 9 | `VerificationNotice` |
| `pages/Register.jsx` | Berat | 9 | 3,78 | 9 | `validate` |
| `pages/Notifications.jsx` | Miraç | 32 | 1,91 | 9 | `NotificationList` |
| `services/api.js` | Berat | 19 | 3,37 | 8 | `toFieldErrors` |
| `components/appointment/AppointmentCard.jsx` | Berat | 7 | 3,71 | 8 | `AppointmentCard` |
| `services/slotRules.js` | Miraç | 6 | 2,50 | 8 | `validateSlotForm` |
| `pages/AppointmentRequest.jsx` | Berat | 37 | 1,97 | 7 | `handleSubmit`, `SelectStep` |
| `pages/MyAppointments.jsx` | Berat | 34 | 1,50 | 7 | `AppointmentList` |
| `components/appointment/SafetyActions.jsx` | Berat | 31 | 2,03 | 7 | `SafetyActions` |
| `services/appointmentApi.js` | Berat | 38 | 2,16 | 7 | `listQuery`, `mockRequestProblem` |
| `pages/MentorSearch.jsx` | Miraç | 21 | 2,10 | 7 | `classifyError` |
| `services/mentorApi.js` | Miraç | 30 | 1,63 | 7 | `addCourse` |
| `services/mentorAppointmentApi.js` | Miraç | 38 | 1,66 | 7 | `mockAllowedActions` |
| `services/notificationApi.js` | Miraç | 22 | 1,73 | 7 | `checkRange` |
| `services/notificationFormat.js` | Miraç | 4 | 3,75 | 7 | `relativeTime` |
| `components/appointment/SlotPicker.jsx` | Berat | 15 | 1,67 | 6 | `SlotPicker` |
| `components/MentorCourses.jsx` | Miraç | 21 | 1,95 | 6 | `AddCourseForm` |
| `components/mentor/IncomingRequests.jsx` | Miraç | 25 | 1,76 | 6 | `RequestList` |
| `components/mentor/RequestCard.jsx` | Miraç | 9 | 2,11 | 6 | `RequestCard` |
| `pages/VerifyEmail.jsx` | Berat | 20 | 1,95 | 6 | doğrulama isteğinin `.catch` geri çağrısı |
| `components/Navbar.jsx` | Berat, Miraç | 2 | 3,00 | 5 | `Navbar` (okunmamış sayacı eklendi) |
| `components/ProfileForm.jsx` | Miraç | 10 | 2,60 | 5 | `ProfileForm`, `TextField` |
| `components/mentor/SlotManager.jsx` | Miraç | 20 | 1,75 | 5 | form alanlarını çizen `FIELDS.map` geri çağrısı |
| `pages/MentorProfile.jsx` | Miraç | 25 | 1,52 | 5 | `MentorProfile` |
| `services/authApi.js` | Berat | 25 | 1,68 | 5 | `login`, `resendVerification` |
| `services/mentorProfileRules.js` | Miraç | 6 | 3,67 | 5 | `validateProfile`, `addCourseErrorMessage` |
| `services/safetyApi.js` | Berat | 30 | 1,40 | 4 | `validateComplaint` |
| `pages/MentorAppointments.jsx` | Miraç | 11 | 1,55 | 4 | `MentorAppointments` |
| `components/appointment/RequestSummary.jsx` | Berat | 1 | 3,00 | 3 | — |
| `utils/dateTime.js` | Berat | 5 | 1,40 | 3 | `groupSlotsByDay` |
| `components/MentorCard.jsx` | Miraç | 2 | 2,00 | 3 | — |
| `notifications/UnreadCountContext.jsx` | Miraç | 12 | 1,92 | 3 | `fetchUnreadCount` |
| `pages/Home.jsx` | Berat | 1 | 3,00 | 3 | — |
| `components/appointment/StatusBadge.jsx` | Berat | 1 | 2,00 | 2 | — |
| `components/appointment/useSafetyRecords.js` | Berat | 17 | 1,06 | 2 | — |
| `services/turkeyTime.js` | Miraç | 7 | 1,29 | 2 | — |
| `App.jsx` | Berat | 3 | 1,33 | 2 | — |
| `auth/AuthContext.jsx` | Berat | 9 | 1,11 | 2 | — |

Faz 4 ekranları (#39, #41, #42, #44, #48) ve #29'daki bölme ile ölçülen fonksiyon sayısı 166'dan 624'e çıktı, ortalama 2,44'ten 1,95'e düştü. Yeni ekranların hiçbiri kalite kapısını aşmadı; en yüksek değer 9 (`NotificationList`), randevu ve güvenlik ekranlarında 8 (`AppointmentCard`). `pages/MentorProfile.jsx` #41'de `ProfileForm`, `MentorCourses` ve `mentorProfileRules` dosyalarına bölündü: dosyanın en yüksek değeri 9'dan 5'e indi.

Miraç'ın notlarındaki değerler oxlint ile ölçüldü ([mentor-calendar.md](mentor-calendar.md), [notification-screens.md](notification-screens.md)). oxlint varsayılan parametre değerlerini saymadığı için birkaç fonksiyonda 1 puan fark olabilir (`turkeyTime.js`: oxlint 1, ESLint 9 ile 2). Notlardaki diğer dosyaların en yüksek değerleri bu ölçümle aynıdır.

### İlk ölçümden bu yana değişim

İlk ölçümde (`2556cdd`) C çıkan üç fonksiyon ekiple paylaşıldı:

| Fonksiyon | İlk ölçüm | Şimdi | PR | Ne yapıldı |
|---|---|---|---|---|
| `api.js: apiRequest` | 16 (C) | **6 (B)** | #25 (Berat, develop'ta) | `buildHeaders`, `send`, `toApiError` yardımcılarına bölündü; Vitest birim testleri eklendi |
| `MentorSearch.jsx: handleSubmit` | 15 (C) | **2 (A)** | #29 (Miraç, develop'ta) | Doğrulama `validateQuery` (3), hata ayrımı `classifyError` (7), istek iptali `useAbortSignal` / `useMentorSearch`, ekran `SearchForm` / `SearchResults` olarak ayrıldı; dosyadaki en yüksek değer 15 → 7 (bkz. [mentor-screens.md](mentor-screens.md) §2.1) |
| `Login.jsx: Login` | 15 (C) | 15 (C) | — | Değişmedi, aşağıdaki yoruma bakınız |

Frontend'de tek C `Login` kaldı.

## 5. Yorum

- **Backend'de C yok; 145 fonksiyonun 8'i B, en yüksek 9.** Randevu motoru, takvim, bildirim, hız sınırı, engelleme ve şikâyet modülleri eklendikten sonra fonksiyon sayısı yaklaşık üç katına çıktı (49 → 145), ortalama ise 2,14 ile 2,42 arasında kaldı (şimdi 2,27). Bunun nedeni katmanlı yapıdır (modüler monolit, bkz. `docs/architecture.md`). Router'lar ince tutulmuş, iş kuralları `services/`, kimlik ve yetki kontrolü `security/` altında. Örneğin `routers/mentors.py` içindeki bütün fonksiyonlar 1'dir; kararlar `services/mentor.py` içinde verilir.
- **Karmaşıklığın toplandığı yerler doğru yerlerdir:** `update_profile` (profil var mı; her alan gönderilmiş ve gerçekten değişmiş mi; değişiklik yoksa gereksiz commit yapılmaz), `add_course` (profil var mı, ders var mı, ders zaten eklenmiş mi), `verify_token` (bilinmeyen, kullanılmış, süresi dolmuş token) ve `get_current_user` (token yok, geçersiz, kullanıcı DB'de yok). Bunlar iş kuralının ve güvenlik kontrolünün kendisidir. Bölmek okunabilirliği artırmadan yalnızca dolaylılık ekler.
- **Düşük CC her zaman düşük risk demek değildir:** Arama modülünde kuralların çoğu SQL `WHERE` koşullarındadır ve radon bunları saymaz (bkz. [search-module.md](search-module.md)). Engelleme modülü de böyledir: ortalaması 1,89 olsa da kuralları veritabanı kısıtlarında (tekil çift, kendini engelleme yasağı), `NOT EXISTS` alt sorgusunda ve satır kilitlerindedir. Bu yüzden testler CC'ye göre değil iş kurallarına göre de yazıldı. Engelleme ve şikâyet için 23 birim ve 3 PostgreSQL eşzamanlılık testi var. Engelleme kontrolleri ve arama/boş saat filtreleri tek tek kaldırıldığında ilgili test düştü (mutasyon kontrolü). Tek istisna `_lock_pair`: kaldırıldığında test düşmedi, çünkü yabancı anahtar ekleme zaten satır kilidi alıyor. Fonksiyon kilit sırasını randevu motoruyla aynı tutup kilitlenmeyi (deadlock) önlemek için bırakıldı. Admin modülünde de aynı kontrol yapıldı: yetki, taraf, karar kesinliği, 404, durum filtresi ve istatistiklerdeki sıfır doldurma tek tek kaldırıldığında birim testleri düştü. Şikâyet satırı kilidi (`FOR UPDATE`) kaldırıldığında birim testleri düşmedi, çünkü SQLite kilidi sınamıyor. Bunun için eklenen PostgreSQL testi kilitsiz sürümde ikinci adminin ilk kararı ezdiğini yakaladı.
- **Frontend'deki C değerleri:** `apiRequest` bütün HTTP isteklerinin geçtiği tek noktaydı (token, ağ hatası, iptal, 401). #25'te bölünüp testle korundu. `MentorSearch.handleSubmit` doğrulama, istek iptali ve üç hata durumunu tek fonksiyonda topluyordu. #29'da doğrulama ayrıldı ve değer 2'ye indi. `Login` bileşeninin değeri ise büyük ölçüde JSX'teki koşullu render ve `location.state?.from ?? '/'` gibi ifadelerden geliyor. Bu, ESLint ölçümünün React bileşenlerindeki bilinen yan etkisi; okunabilirlik açısından bölünmesi zorunlu değil.
- **Test için anlamı:** CC, dal kapsamı için gereken en az senaryo sayısını verir. Örneğin `get_current_user` için en az 4 yol test edilmeli: geçerli token, token yok, bozuk veya süresi dolmuş token, silinmiş kullanıcı. Bu yolların hepsi `test_auth_api.py` ve `test_security_attacks.py` (#23) içinde var.
- **Kalite kapısı işe yaradı:** Randevu motorunun ilk sürümü üç fonksiyonda kapıyı aştı (14, 14, 11). Kapı bu fonksiyonları PR aşamasında görünür kıldı ve merge'den önce bölündüler. Aynı ölçümün eşzamanlılık riskini göstermediği de not edildi: o risk PostgreSQL testleri ve mutasyon kontrolüyle ölçüldü ([appointment-module.md](appointment-module.md) §5).
- **Sınırlılıklar:** CC yalnızca dallanmayı ölçer. Fonksiyon uzunluğunu, iç içe geçme derinliğini, kilitleri ve SQL sorgularının karmaşıklığını ölçmez. Engelleme ve şikâyet modülleri, admin modülü (#52) ve Faz 4 ekranlarının tamamı (#39, #41, #42, #44, #48) ölçüme eklendi; hesap yönetimi (#51), yeni arayüz (#50) ve mesajlaşma develop'a girince ölçüm tekrarlanmalıdır.

## 6. Yeniden üretme

Ölçüm araçları projenin bağımlılıklarına eklenmedi.

**Backend** (`backend` klasöründe):

```bash
python -m pip install radon
python -m radon cc app -s -a --total-average   # tüm bloklar ve ortalama
python -m radon cc app -nc -s                  # yalnızca C ve üzeri (çıktı boşsa kalite kapısı geçti)
```

**Frontend** (`frontend` klasöründe; yapılandırma bu klasördedir: [eslint-complexity.config.mjs](eslint-complexity.config.mjs)):

```bash
npx --yes eslint@9 -c ../docs/quality/eslint-complexity.config.mjs src                                    # her fonksiyonun değeri
npx --yes eslint@9 -c ../docs/quality/eslint-complexity.config.mjs --rule '{"complexity": ["warn", 10]}' src  # yalnızca CC > 10
```

## Kaynaklar

- McCabe, T. J. (1976). A Complexity Measure. *IEEE Transactions on Software Engineering*, SE-2(4), 308–320.
- Radon belgeleri: https://radon.readthedocs.io/en/latest/intro.html
- ESLint `complexity` kuralı: https://eslint.org/docs/latest/rules/complexity

Not: Ölçüm ve bu rapor YZ (Claude) desteğiyle hazırlandı; değerler yerelde yeniden ölçülerek doğrulandı.
