# Kalite Raporları: McCabe Karmaşıklığı (Genel Özet)

Sorumlu: Mert Mak · Faz 4, Sistematik Test ve Kalite Güvencesi (iii. modül bazında McCabe karmaşıklığı)

Bu dosya projenin tamamı için ölçülen çevrimsel karmaşıklığın özetidir. Modüllerin ayrıntılı raporları (temel yol analizi, kara/beyaz kutu testleri, MI) aynı klasördedir:

| Modül | Rapor | Sorumlu |
|---|---|---|
| Kimlik ve e-posta doğrulama (UC-1) | [auth-module.md](auth-module.md) (#28) | Dilara |
| Mentor arama (UC-3) | [search-module.md](search-module.md) | Yusuf |

## 1. Yöntem

- **Ölçüt:** McCabe çevrimsel karmaşıklığı (CC) = karar noktası sayısı + 1. Değer, bir fonksiyonu tam dal kapsamıyla test etmek için gereken en az bağımsız yol sayısıdır (McCabe, 1976).
- **Backend:** radon 6.0.1 (`radon cc`). `if`, `elif`, döngüler, `except`, `and`/`or` ve comprehension koşulları sayılır.
- **Frontend:** ESLint 9 `complexity` kuralı. Radon'un saydıklarına ek olarak `?:`, `??`, optional chaining (`?.`), varsayılan parametre değerleri ve JSX içindeki koşullu render (`{x && <A/>}`) de sayılır. Bu yüzden frontend değerleri backend ile birebir karşılaştırılamaz; aynı mantık JS'de genelde birkaç puan yüksek çıkar.
- **Derece ölçeği (radon):** A 1–5 · B 6–10 · C 11–20 · D 21–30 · E 31–40 · F 41+. Frontend için de aynı ölçek kullanıldı.
- **Kalite kapısı (ekip önerisi):** yeni fonksiyonlarda CC ≤ 10. Aşan fonksiyon PR incelemesinde bölünme gerekçesiyle tartışılır.
- **Ölçülen sürüm:** `develop` @ `2556cdd` (9 Aralık 2026; #17, #21, #22, #26 dahil).

## 2. Genel sonuç

| | Backend (`backend/app`) | Frontend (`frontend/src`) |
|---|---|---|
| Ölçülen fonksiyon/metot | 49 (sınıflarla 71 blok) | 118 |
| Ortalama CC | **2,14 (A)** | **2,57 (A)** |
| A (1–5) | 48 | 104 |
| B (6–10) | 1 | 11 |
| C (11–20) | 0 | **3** |
| D ve üzeri | 0 | 0 |
| En yüksek | 7, `services/mentor.py: update_profile` | 16, `services/api.js: apiRequest` |

## 3. Backend: modül bazında

Yalnızca fonksiyon ve metotlar sayıldı. Pydantic ve SQLAlchemy sınıflarının değeri 1–3'tür ve karar mantığı içermez.

| Modül | Sorumlu | Fonk. | Ort. CC | Maks. CC | En karmaşık |
|---|---|---|---|---|---|
| `services/mentor.py` | Tuğba | 7 | 3,29 | 7 (B) | `update_profile` |
| `services/email_verification.py` | Dilara | 7 | 2,57 | 5 | `seconds_until_resend`, `verify_token` |
| `services/email.py` | Dilara | 2 | 2,00 | 3 | `send_email` |
| `security/errors.py` | Mert | 1 | 4,00 | 4 | `validation_exception_handler` |
| `security/dependencies.py` | Mert | 3 | 2,33 | 4 | `get_current_user` |
| `security/token.py` | Mert | 3 | 2,33 | 4 | `_settings` |
| `security/password.py` | Mert | 2 | 1,50 | 2 | `verify_password` |
| `routers/auth.py` | Dilara | 5 | 2,40 | 3 | `register_user`, `login_user`, `resend_verification` |
| `routers/search.py` | Yusuf | 4 | 1,75 | 4 | `search_mentors` |
| `routers/mentors.py` | Tuğba | 5 | 1,00 | 1 | — |
| `routers/courses.py` | Tuğba | 1 | 1,00 | 1 | — |
| `schemas/auth.py` | Dilara | 4 | 1,75 | 3 | `_normalize_email` |
| `schemas/mentor.py` | Tuğba | 1 | 3,00 | 3 | `at_least_one_field` |
| `services/course.py` | Tuğba | 1 | 1,00 | 1 | — |
| `main.py`, `database.py` | Tuğba | 3 | 1,00 | 1 | — |

**Açık PR'lardaki backend kodu:** `security/rate_limit.py` (#18) en fazla 4 (`RateLimiter.hit`). C veya üzeri blok eklemiyor.

## 4. Frontend: dosya bazında

| Dosya | Sorumlu | Fonk. | Ort. CC | Maks. CC | En karmaşık |
|---|---|---|---|---|---|
| `services/api.js` | Berat | 14 | 3,36 | **16 (C)** | `apiRequest` |
| `pages/MentorSearch.jsx` | Miraç | 6 | 5,00 | **15 (C)** | `handleSubmit` |
| `pages/Login.jsx` | Berat | 6 | 4,83 | **15 (C)** | `Login` bileşeni |
| `pages/MentorProfile.jsx` | Miraç | 28 | 2,82 | 9 | `CreateProfileForm`, `CourseSection`, `handleSubmit`, `handleAdd` |
| `pages/Register.jsx` | Berat | 9 | 3,78 | 9 | `validate` |
| `pages/Home.jsx` | Berat | 2 | 3,00 | 3 | — |
| `components/Navbar.jsx` | Berat | 2 | 2,50 | 4 | `Navbar` |
| `components/MentorCard.jsx` | Miraç | 2 | 2,00 | 3 | — |
| `services/authApi.js` | Berat | 15 | 1,67 | 5 | `login` |
| `services/mentorApi.js` | Miraç | 23 | 1,35 | 4 | `addCourse` |
| `App.jsx` | Berat | 3 | 1,33 | 2 | — |
| `auth/AuthContext.jsx` | Berat | 8 | 1,12 | 2 | — |

### Ölçüm sonrası iyileştirmeler (açık PR'lar)

C çıkan üç fonksiyondan ikisi, bu ölçüm ekiple paylaşıldıktan sonra sadeleştirildi:

| Fonksiyon | develop | Sonra | PR | Ne yapıldı |
|---|---|---|---|---|
| `api.js: apiRequest` | 16 (C) | **6 (B)** | #25 (Berat) | `buildHeaders`, `send`, `toApiError` yardımcılarına bölündü; Vitest birim testleri eklendi |
| `MentorSearch.jsx: handleSubmit` | 15 (C) | **2 (A)** | #29 (Miraç) | Doğrulama `validateQuery` (3) fonksiyonuna alındı |
| `Login.jsx: Login` | 15 (C) | 15 (C) | — | Değişmedi, aşağıdaki yoruma bakınız |

## 5. Yorum

- **Backend'in tamamı A, tek istisna B (7).** Bunun nedeni katmanlı yapıdır (modüler monolit, bkz. `docs/architecture.md`). Router'lar ince tutulmuş, iş kuralları `services/`, kimlik ve yetki kontrolü `security/` altında. Örneğin `routers/mentors.py` içindeki bütün fonksiyonlar 1'dir; kararlar `services/mentor.py` içinde verilir.
- **Karmaşıklığın toplandığı yerler doğru yerlerdir:** `update_profile` (profil var mı; her alan gönderilmiş ve gerçekten değişmiş mi; değişiklik yoksa gereksiz commit yapılmaz), `add_course` (profil var mı, ders var mı, ders zaten eklenmiş mi), `verify_token` (bilinmeyen, kullanılmış, süresi dolmuş token) ve `get_current_user` (token yok, geçersiz, kullanıcı DB'de yok). Bunlar iş kuralının ve güvenlik kontrolünün kendisidir. Bölmek okunabilirliği artırmadan yalnızca dolaylılık ekler.
- **Düşük CC her zaman düşük risk demek değildir:** Arama modülünde kuralların çoğu SQL `WHERE` koşullarındadır ve radon bunları saymaz (bkz. [search-module.md](search-module.md)). Bu yüzden testler CC'ye göre değil iş kurallarına göre de yazıldı.
- **Frontend'deki C değerleri:** `apiRequest` bütün HTTP isteklerinin geçtiği tek noktaydı (token, ağ hatası, iptal, 401). #25'te bölünüp testle korundu. `MentorSearch.handleSubmit` doğrulama, istek iptali ve üç hata durumunu tek fonksiyonda topluyordu. #29'da doğrulama ayrıldı. `Login` bileşeninin değeri ise büyük ölçüde JSX'teki koşullu render ve `location.state?.from ?? '/'` gibi ifadelerden geliyor. Bu, ESLint ölçümünün React bileşenlerindeki bilinen yan etkisi; okunabilirlik açısından bölünmesi zorunlu değil.
- **Test için anlamı:** CC, dal kapsamı için gereken en az senaryo sayısını verir. Örneğin `get_current_user` için en az 4 yol test edilmeli: geçerli token, token yok, bozuk veya süresi dolmuş token, silinmiş kullanıcı. Bu yolların hepsi `test_auth_api.py` ve `test_security_attacks.py` (#23) içinde var.
- **Sınırlılıklar:** CC yalnızca dallanmayı ölçer. Fonksiyon uzunluğunu, iç içe geçme derinliğini ve SQL sorgularının karmaşıklığını ölçmez. Randevu motoru ve mesajlaşma modülleri geldiğinde ölçüm tekrarlanmalıdır; değerlerin en çok yükselmesi beklenen yer orasıdır.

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
