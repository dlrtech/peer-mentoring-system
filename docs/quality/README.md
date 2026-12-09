# Kalite Raporları: McCabe Karmaşıklığı (Genel Özet)

Sorumlu: Mert Mak · Faz 4, Sistematik Test ve Kalite Güvencesi (iii. modül bazında McCabe karmaşıklığı)

Bu dosya projenin tamamı için ölçülen çevrimsel karmaşıklığın özetidir. Modüllerin ayrıntılı raporları (temel yol analizi, kara/beyaz kutu testleri, MI) aynı klasördedir:

| Modül | Rapor | Sorumlu |
|---|---|---|
| Kimlik ve e-posta doğrulama (UC-1) | [auth-module.md](auth-module.md) (#28) | Dilara |
| Mentor arama (UC-3) | [search-module.md](search-module.md) | Yusuf |
| Mentor profili ve arama ekranları (frontend) | [mentor-screens.md](mentor-screens.md) (#29) | Miraç |
| Randevu motoru ve bildirimler (UC-4, UC-5) | [appointment-module.md](appointment-module.md) (#38) | Yusuf |

## 1. Yöntem

- **Ölçüt:** McCabe çevrimsel karmaşıklığı (CC) = karar noktası sayısı + 1. Değer, bir fonksiyonu tam dal kapsamıyla test etmek için gereken en az bağımsız yol sayısıdır (McCabe, 1976).
- **Backend:** radon 6.0.1 (`radon cc`). `if`, `elif`, döngüler, `except`, `and`/`or` ve comprehension koşulları sayılır.
- **Frontend:** ESLint 9 `complexity` kuralı. Radon'un saydıklarına ek olarak `?:`, `??`, optional chaining (`?.`), varsayılan parametre değerleri ve JSX içindeki koşullu render (`{x && <A/>}`) de sayılır. Bu yüzden frontend değerleri backend ile birebir karşılaştırılamaz; aynı mantık JS'de genelde birkaç puan yüksek çıkar.
- **Derece ölçeği (radon):** A 1–5 · B 6–10 · C 11–20 · D 21–30 · E 31–40 · F 41+. Frontend için de aynı ölçek kullanıldı.
- **Kalite kapısı (ekip önerisi):** yeni fonksiyonlarda CC ≤ 10. Aşan fonksiyon PR incelemesinde bölünme gerekçesiyle tartışılır.
- **Ölçülen sürüm:** `develop` @ `c98a1b1` (9 Aralık 2026; takvim #33, randevu motoru #35, bildirim API'si #36, saat filtresi #37, hız sınırı #18 ve güvenlik testleri #23 dahil). İlk ölçüm `2556cdd` üzerindeydi; değişim §4'te.

## 2. Genel sonuç

| | Backend (`backend/app`) | Frontend (`frontend/src`) |
|---|---|---|
| Ölçülen fonksiyon/metot | 118 (sınıflarla 160 blok) | 166 |
| Ortalama CC | **2,42 (A)** | **2,44 (A)** |
| A (1–5) | 110 | 147 |
| B (6–10) | 8 | 17 |
| C (11–20) | **0** | **2** |
| D ve üzeri | 0 | 0 |
| En yüksek | 9, `services/availability_slot.py: update_slot` | 15, `pages/Login.jsx: Login` ve `pages/MentorSearch.jsx: handleSubmit` |

Ortalamalar yalnızca fonksiyon ve metotlar üzerinden hesaplandı. Radon'un `--total-average` çıktısı sınıfları da saydığı için daha düşüktür (backend: 160 blok, **2,15**). Test dosyaları ölçüme dahil değildir.

## 3. Backend: modül bazında

Yalnızca fonksiyon ve metotlar sayıldı. Pydantic ve SQLAlchemy sınıflarının değeri 1–3'tür ve karar mantığı içermez.

| Modül | Sorumlu | Fonk. | Ort. CC | Maks. CC | En karmaşık |
|---|---|---|---|---|---|
| `services/appointment.py` | Yusuf | 27 | 3,63 | 8 (B) | `_time_problem`, `parse_statuses` |
| `services/availability_slot.py` | Tuğba | 12 | 2,67 | 9 (B) | `update_slot` |
| `services/mentor.py` | Tuğba | 7 | 3,29 | 7 (B) | `update_profile` |
| `services/email_verification.py` | Dilara | 7 | 2,57 | 5 | `seconds_until_resend`, `verify_token` |
| `services/notification.py` | Yusuf | 7 | 1,86 | 3 | `mark_read` |
| `services/email.py` | Dilara | 2 | 2,00 | 3 | `send_email` |
| `services/course.py` | Tuğba | 1 | 1,00 | 1 | — |
| `security/errors.py` | Mert | 1 | 4,00 | 4 | `validation_exception_handler` |
| `security/dependencies.py` | Mert | 3 | 2,33 | 4 | `get_current_user` |
| `security/token.py` | Mert | 3 | 2,33 | 4 | `_settings` |
| `security/rate_limit.py` | Mert | 6 | 1,83 | 4 | `RateLimiter.hit` |
| `security/password.py` | Mert | 2 | 1,50 | 2 | `verify_password` |
| `routers/auth.py` | Dilara | 5 | 2,40 | 3 | `register_user`, `login_user`, `resend_verification` |
| `routers/search.py` | Yusuf | 4 | 2,00 | 5 | `search_mentors` |
| `routers/appointments.py` | Yusuf | 5 | 1,00 | 1 | — |
| `routers/availability_slots.py` | Tuğba | 4 | 1,00 | 1 | — |
| `routers/notifications.py` | Yusuf | 4 | 1,00 | 1 | — |
| `routers/mentors.py` | Tuğba | 5 | 1,00 | 1 | — |
| `routers/courses.py` | Tuğba | 1 | 1,00 | 1 | — |
| `schemas/availability_slot.py` | Tuğba | 3 | 3,00 | 4 | `validate_update` |
| `schemas/mentor.py` | Tuğba | 1 | 3,00 | 3 | `at_least_one_field` |
| `schemas/appointment.py` | Yusuf | 1 | 3,00 | 3 | `strip_note` |
| `schemas/auth.py` | Dilara | 4 | 1,75 | 3 | `_normalize_email` |
| `main.py`, `database.py` | Tuğba | 3 | 1,00 | 1 | — |

**Not:** Bu tabloda yalnızca fonksiyon ve metotlar sayıldı. Modül raporlarındaki tablolar (ör. [appointment-module.md](appointment-module.md) §2.3) Pydantic/SQLAlchemy sınıflarını da blok olarak sayar. Bu yüzden şema dosyalarında sayılar farklı görünür: `schemas/appointment.py` burada 1 fonksiyon / 3,00, modül raporunda 8 blok / 1,63. İki ölçüm de doğrudur. Sınıf içermeyen `services/appointment.py` için değerler iki raporda aynıdır. Motorun ilk sürümünde üç fonksiyon kalite kapısını aşıyordu (14, 14, 11); davranış değiştirilmeden bölündü (bkz. [appointment-module.md](appointment-module.md) §2.2).

#18 ve #23 develop'a girmeden önce güncel develop ile birleştirilip test edildi: 336 birim ve 25 PostgreSQL entegrasyon testi geçti, C veya üzeri blok eklenmedi.

## 4. Frontend: dosya bazında

| Dosya | Sorumlu | Fonk. | Ort. CC | Maks. CC | En karmaşık |
|---|---|---|---|---|---|
| `pages/Login.jsx` | Berat | 6 | 4,83 | **15 (C)** | `Login` bileşeni |
| `pages/MentorSearch.jsx` | Miraç | 6 | 5,00 | **15 (C)** | `handleSubmit` |
| `components/VerificationNotice.jsx` | Berat | 13 | 2,38 | 9 | `VerificationNotice` |
| `pages/MentorProfile.jsx` | Miraç | 28 | 2,82 | 9 | `CreateProfileForm`, `CourseSection`, `handleSubmit` |
| `pages/Register.jsx` | Berat | 9 | 3,78 | 9 | `validate` |
| `services/api.js` | Berat | 19 | 3,37 | 8 | `toFieldErrors` |
| `pages/VerifyEmail.jsx` | Berat | 20 | 1,95 | 6 | doğrulama isteğinin `.catch` geri çağrısı |
| `services/authApi.js` | Berat | 25 | 1,68 | 5 | `login`, `resendVerification` |
| `components/Navbar.jsx` | Berat | 2 | 2,50 | 4 | `Navbar` |
| `services/mentorApi.js` | Miraç | 23 | 1,35 | 4 | `addCourse` |
| `components/MentorCard.jsx` | Miraç | 2 | 2,00 | 3 | — |
| `pages/Home.jsx` | Berat | 1 | 3,00 | 3 | — |
| `App.jsx` | Berat | 3 | 1,33 | 2 | — |
| `auth/AuthContext.jsx` | Berat | 9 | 1,11 | 2 | — |

### İlk ölçümden bu yana değişim

İlk ölçümde (`2556cdd`) C çıkan üç fonksiyon ekiple paylaşıldı:

| Fonksiyon | İlk ölçüm | Şimdi | PR | Ne yapıldı |
|---|---|---|---|---|
| `api.js: apiRequest` | 16 (C) | **6 (B)** | #25 (Berat, develop'ta) | `buildHeaders`, `send`, `toApiError` yardımcılarına bölündü; Vitest birim testleri eklendi |
| `MentorSearch.jsx: handleSubmit` | 15 (C) | **2 (A)**, #29 merge edilince | #29 (Miraç, onaylı) | Doğrulama `validateQuery` (3), hata ayrımı `classifyError` (7), istek iptali `useAbortSignal` / `useMentorSearch`, ekran `SearchForm` / `SearchResults` olarak ayrıldı; dosyadaki en yüksek değer 15 → 7 (bkz. [mentor-screens.md](mentor-screens.md) §2.1) |
| `Login.jsx: Login` | 15 (C) | 15 (C) | — | Değişmedi, aşağıdaki yoruma bakınız |

#29 merge edildiğinde frontend'de tek C `Login` kalır.

## 5. Yorum

- **Backend'de C yok; 118 fonksiyonun 8'i B, en yüksek 9.** Randevu motoru, takvim, bildirim ve hız sınırı modülleri eklendikten sonra fonksiyon sayısı iki katından fazla arttı (49 → 118), ortalama ise yalnızca 2,14'ten 2,42'ye çıktı. Bunun nedeni katmanlı yapıdır (modüler monolit, bkz. `docs/architecture.md`). Router'lar ince tutulmuş, iş kuralları `services/`, kimlik ve yetki kontrolü `security/` altında. Örneğin `routers/mentors.py` içindeki bütün fonksiyonlar 1'dir; kararlar `services/mentor.py` içinde verilir.
- **Karmaşıklığın toplandığı yerler doğru yerlerdir:** `update_profile` (profil var mı; her alan gönderilmiş ve gerçekten değişmiş mi; değişiklik yoksa gereksiz commit yapılmaz), `add_course` (profil var mı, ders var mı, ders zaten eklenmiş mi), `verify_token` (bilinmeyen, kullanılmış, süresi dolmuş token) ve `get_current_user` (token yok, geçersiz, kullanıcı DB'de yok). Bunlar iş kuralının ve güvenlik kontrolünün kendisidir. Bölmek okunabilirliği artırmadan yalnızca dolaylılık ekler.
- **Düşük CC her zaman düşük risk demek değildir:** Arama modülünde kuralların çoğu SQL `WHERE` koşullarındadır ve radon bunları saymaz (bkz. [search-module.md](search-module.md)). Bu yüzden testler CC'ye göre değil iş kurallarına göre de yazıldı.
- **Frontend'deki C değerleri:** `apiRequest` bütün HTTP isteklerinin geçtiği tek noktaydı (token, ağ hatası, iptal, 401). #25'te bölünüp testle korundu. `MentorSearch.handleSubmit` doğrulama, istek iptali ve üç hata durumunu tek fonksiyonda topluyordu. #29'da doğrulama ayrıldı. `Login` bileşeninin değeri ise büyük ölçüde JSX'teki koşullu render ve `location.state?.from ?? '/'` gibi ifadelerden geliyor. Bu, ESLint ölçümünün React bileşenlerindeki bilinen yan etkisi; okunabilirlik açısından bölünmesi zorunlu değil.
- **Test için anlamı:** CC, dal kapsamı için gereken en az senaryo sayısını verir. Örneğin `get_current_user` için en az 4 yol test edilmeli: geçerli token, token yok, bozuk veya süresi dolmuş token, silinmiş kullanıcı. Bu yolların hepsi `test_auth_api.py` ve `test_security_attacks.py` (#23) içinde var.
- **Kalite kapısı işe yaradı:** Randevu motorunun ilk sürümü üç fonksiyonda kapıyı aştı (14, 14, 11). Kapı bu fonksiyonları PR aşamasında görünür kıldı ve merge'den önce bölündüler. Aynı ölçümün eşzamanlılık riskini göstermediği de not edildi: o risk PostgreSQL testleri ve mutasyon kontrolüyle ölçüldü ([appointment-module.md](appointment-module.md) §5).
- **Sınırlılıklar:** CC yalnızca dallanmayı ölçer. Fonksiyon uzunluğunu, iç içe geçme derinliğini, kilitleri ve SQL sorgularının karmaşıklığını ölçmez. Mesajlaşma ve şikâyet/engelleme modülleri geldiğinde ölçüm tekrarlanmalıdır.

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
