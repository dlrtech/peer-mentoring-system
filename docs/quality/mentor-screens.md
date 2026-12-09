# Kalite Raporu: Mentor Profili ve Arama Ekranları (Frontend, UC-2 / UC-3)

Sorumlu: Miraç Arda Seçkin · Faz 4, Sistematik Test ve Kalite Güvencesi

## 1. Kapsam

| Dosya | İçerik |
|---|---|
| `frontend/src/pages/MentorSearch.jsx` | `/mentor/search`: ders adıyla mentor arama ekranı |
| `frontend/src/pages/MentorProfile.jsx` | `/mentor/profile`: profil oluşturma, görüntüleme ve düzenleme (§9) |
| `frontend/src/components/ProfileForm.jsx`, `MentorCourses.jsx` | Ortak profil formu; ders listesi, çıkarma ve harf notu (§9) |
| `frontend/src/services/mentorProfileRules.js` | Profil doğrulama ve hata mesajı kuralları (§9) |
| `frontend/src/components/MentorCard.jsx` | Arama sonucundaki mentor kartı |
| `frontend/src/services/mentorApi.js` | Profil, ders ve arama istekleri; `courseLabel`; örnek veri modu |
| `*.test.jsx`, `mentorApi.test.js` | Bu rapor için yazılan testler (aynı klasörlerde) |

Ölçüm ortamı: Node 22.23.5, oxlint 1.95.0 (`eslint/complexity` kuralı), Vitest 5.1.2, React Testing Library 16.3.3, `@vitest/coverage-v8` 5.1.2. Dal: Berat'ın test altyapısı (`feature/berat-frontend-tests`, PR #25) üzerine (8 Aralık 2026).

**Bağımlılık:** Testler PR #25'teki Vitest altyapısını kullanır. Bu çalışma #20 → #25 zincirinin üstüne kurulmuştur; #25 birleşmeden `develop`'a alınamaz.

## 2. McCabe çevrimsel karmaşıklığı

Ölçüm aracı: oxlint'in ESLint uyumlu `complexity` kuralı (projede zaten kurulu; yeni bağımlılık yok). ESLint 9 ile aynı değerleri verdiği ayrıca kontrol edildi. Komut §8'de.

ESLint `complexity` sayımı: temel değer 1; her `if`, `?:`, `&&`, `||`, `??`, `?.`, `catch`, döngü ve varsayılan parametre +1. JSX içindeki koşullu çizimler (`{a && <X/>}`, `a ? <X/> : <Y/>`) de bileşenin değerine eklenir.

### 2.1 Sınırı aşan fonksiyon ve sadeleştirme

Ekip kalite kapısı: CC ≤ 10. Modülde bu sınırı aşan tek fonksiyon `MentorSearch.jsx` içindeki `handleSubmit` idi.

| Blok (`MentorSearch.jsx`) | Önce | Sonra |
|---|---|---|
| `handleSubmit` | **15** | 2 |
| `MentorSearch` (bileşen) | 10 | 1 |
| `validateQuery` (yeni) | — | 3 |
| `classifyError` (yeni) | — | 7 |
| `useAbortSignal` içi (yeni, 2 fonksiyon) | — | 2, 2 |
| `showInputError` (yeni, bileşen içinde) | — | 2 |
| `useMentorSearch` → `run` (yeni) | — | 5 |
| `SearchForm` (yeni) | — | 5 |
| `SearchResults` (yeni) | — | 4 |
| `NoResults`, `ResultList`, `useMentorSearch`, `useAbortSignal` (yeni) | — | 1 |
| **Dosyadaki en yüksek** | **15** | **7** |

**`handleSubmit` neden 15 idi:** Tek fonksiyon dört işi birlikte yapıyordu: girdi doğrulama (2 `if`), önceki isteği iptal (`?.`), isteği gönderip sonucu yazma (`Array.isArray ?:`), hatayı ayırma (`catch`, `AbortError`, `422`, `??` ve 4 adet `?.`).

**Ne yapıldı:** Her iş ayrı ve tek amaçlı bir parçaya ayrıldı. Ekranın görünen davranışı değişmedi.

- `validateQuery(query)`: girdi kuralı (boş / 100 karakterden uzun). Saf fonksiyon.
- `classifyError(error)`: hatanın ekrandaki karşılığı: `aborted` (hiçbir şey gösterme), `invalid` (422 → kutunun altında Türkçe mesaj), `failed` (hata kutusu). Saf fonksiyon. Dosyadaki en yüksek değer (7) buradadır; bunun 4'ü `null`/`undefined` hata nesnesine karşı `?.` korumalarıdır.
- `useAbortSignal()`: her yeni istekte öncekini, sayfadan çıkınca da süreni iptal eder.
- `useMentorSearch(onInvalid)`: istek durumu (`idle | loading | done | error`), sonuçlar, aranan metin.
- `SearchForm`, `SearchResults` (+ `NoResults`, `ResultList`): ekranın iki parçası.

**Doğrulama:** Davranış testleri (§5) sadeleştirmeden **önce** yazıldı ve eski kodla geçti (commit `23cf8e6`). Sadeleştirmeden sonra testler **değiştirilmeden** geçti.

### 2.2 Diğer dosyalar (değişiklik gerekmedi)

| Dosya | Blok | CC |
|---|---|---|
| `MentorProfile.jsx` | `CreateProfileForm` | 9 |
| | `CreateProfileForm` → `handleSubmit` | 9 |
| | `CourseSection` | 9 |
| | `CourseSection` → `handleAdd` | 9 |
| | `MentorProfile` (bileşen) | 6 |
| | `validateProfile` | 5 |
| | `focusFirstError` | 3 |
| | effect ve geri çağırma fonksiyonları (5 adet) | 2–3 |
| `mentorApi.js` | `addCourse` (örnek veri) | 4 |
| | `courseLabel` | 3 |
| | `getMyProfile`, `createProfile` (örnek veri), filtre | 2 |
| `MentorCard.jsx` | `MentorCard` | 3 |

Listede olmayan fonksiyonların hepsi CC = 1'dir. Modülün tamamında en yüksek değer **9**'dur.

**Yorum:** `MentorProfile.jsx`'teki dört fonksiyon (9) sınıra yakındır. Profil düzenleme, ders çıkarma ve harf notu (PR #21, #22) bu ekrana eklenecektir. Bu yüzden o işlerde `handleSubmit` ve `handleAdd` içindeki hata eşlemeleri, `MentorSearch`'teki `classifyError` gibi ayrı fonksiyonlara alınmalıdır. Aksi hâlde sınır aşılır.

## 3. Bakım yapılabilirlik endeksi (MI)

Ölçülmedi. Python tarafında kullanılan radon'un JavaScript/JSX karşılığı projede yok. Yalnızca bu ölçüm için yeni bir araç eklemek yerine McCabe ve kapsam ölçümleriyle yetinildi.

## 4. Beyaz kutu testi

### 4.1 Kod kapsamı

Komut §8'de. Ölçüm, aşağıdaki testlerin hepsiyle birlikte alınmıştır.

| Dosya | Satır | Dal | Fonksiyon |
|---|---|---|---|
| `MentorSearch.jsx` | 58/58 (%100) | 32/32 (%100) | 20/20 (%100) |
| `MentorProfile.jsx` | 101/101 (%100) | 85/87 (%97,7) | 28/28 (%100) |
| `MentorCard.jsx` | 5/5 (%100) | 3/3 (%100) | 2/2 (%100) |
| `mentorApi.js` | 45/45 (%100) | 17/17 (%100) | 23/23 (%100) |
| **Toplam** | **209/209 (%100)** | **137/139 (%98,6)** | **73/73 (%100)** |

**Kapsanmayan 2 dal (`MentorProfile.jsx`):** İkisi de ekrandan ulaşılamayan savunma kodudur.

| Satır | Kod | Neden ulaşılamaz |
|---|---|---|
| 83 | `error.fieldErrors ?? {}` (boş taraf) | `ApiError` her zaman `fieldErrors` üretir (en az `{}`) |
| 192 | `course?.name ?? 'Ders'` (bulunamadı tarafı) | Seçim listesi ders listesinden üretildiği için seçilen ders her zaman listededir |

### 4.2 Temel yollar: `handleSubmit` + `useMentorSearch.run` (arama isteği)

Sadeleştirmeden önceki `handleSubmit` (CC = 15) ile aynı mantık şimdi `handleSubmit` → `validateQuery` → `run` → `classifyError` zincirindedir. Ekrandan ayırt edilebilen bağımsız yollar:

| # | Yol | Test | Durum |
|---|---|---|---|
| Y1 | Boş / yalnız boşluk → `validateQuery` mesaj, istek yok | `girdi doğrulama › boş`, `› yalnız boşluk` | ✅ |
| Y2 | 101 karakter → `validateQuery` mesaj, istek yok | `girdi doğrulama › 101 karakter` | ✅ |
| Y3 | Geçerli → istek → dizi → sonuç listesi | `sonuçları sayı ve "KOD · Ad" biçimindeki derslerle listeler` | ✅ |
| Y4 | Geçerli → istek → `[]` → "Sonuç bulunamadı" | `boş liste → "Sonuç bulunamadı"` | ✅ |
| Y5 | Geçerli → istek → dizi olmayan yanıt → boş kabul | `liste olmayan yanıt boş sonuç gibi gösterilir` | ✅ |
| Y6 | Hata: `AbortError` → hiçbir şey gösterilmez | `iptal edilen istek (AbortError) ekranda hata göstermez` | ✅ |
| Y7 | Hata: 422 → kutunun altında Türkçe mesaj, odak | `422 → kutunun altında Türkçe mesaj` | ✅ |
| Y8 | Hata: mesajlı (`ApiError` 0/403/500) → hata kutusu | `… → hata kutusunda api.js mesajı` (3 vaka) | ✅ |
| Y9 | Hata: mesajsız nesne → "Arama yapılamadı." | `mesajı olmayan hata` | ✅ |
| Y10 | Sayfadan çıkış → süren istek iptal | `sayfadan çıkılınca süren istek iptal edilir` | ✅ |

### 4.3 Hata tohumlama (testler hatayı gerçekten yakalıyor mu?)

Kapsam yalnızca satırın çalıştığını gösterir, doğru çalıştığını değil. Bu yüzden koda bilerek 17 küçük hata konuldu ve her biri için test takımı çalıştırıldı. Sonra kod geri alındı.

| # | Tohumlanan hata | Düşen test sayısı |
|---|---|---|
| S1 | Arama üst sınırı `>` yerine `>=` (100 karakter reddedilir) | 1 |
| S2 | Boş arama kontrolü kaldırıldı | 3 |
| S3 | 422 dalı kaldırıldı | 1 |
| S4 | `AbortError` yok sayılmıyor | 1 |
| S5 | Arama metni kırpılmıyor | 2 |
| S6 | Sayfadan çıkınca istek iptal edilmiyor | 1 |
| S7 | Dizi olmayan yanıt kontrolü kaldırıldı | 1 |
| P1 | Bölüm alt sınırı `<` yerine `<=` (2 karakter reddedilir) | 1 |
| P2 | Tanıtım üst sınırı `>` yerine `>=` (500 karakter reddedilir) | 1 |
| P3 | 409 sonrası mevcut profil yüklenmiyor | 2 |
| P4 | 422'de odak sırası ters (önce tanıtım) | 2 |
| P5 | Eklenen ders seçim listesinden çıkmıyor | 3 |
| P6 | Ders eklemede 409 mesajı yanlış | 1 |
| A1 | Arama metni URL için kodlanmıyor | 1 |
| A2 | Örnek veri: kendi profili aramada çıkıyor | 6 |
| A3 | Örnek veri: Türkçe küçültme yerine `toLowerCase()` | 2 (**ilk turda 0**, bkz. §6) |
| A4 | `courseLabel` ders kodunu göstermiyor | 6 |

Sonuç: **17/17** hata yakalanıyor (ilk turda 16/17).

## 5. Kara kutu testi

Testler React Testing Library ile kullanıcının gördüğü şeyler üzerinden yazıldı: etiketle bulunan kutular, rol ve metinle bulunan mesajlar. API katmanı sahte fonksiyonla değiştirildi.

### 5.1 Mentor arama (`MentorSearch.test.jsx`, 22 test)

| Teknik | Sınıf / değer | Beklenen | Test |
|---|---|---|---|
| Sınır değer: uzunluk | 0 karakter (boş) | "Aramak için bir ders adı yaz.", istek yok | `girdi doğrulama › boş` |
| | 1 karakter (alt sınır) | istek gönderilir | `geçerli arama › 1 karakter` |
| | 100 karakter (üst sınır) | istek gönderilir | `geçerli arama › 100 karakter` |
| | 101 karakter | "en fazla 100 karakter", istek yok | `girdi doğrulama › 101 karakter` |
| Denklik sınıfı: içerik | yalnız boşluk | boş gibi | `girdi doğrulama › yalnız boşluk` |
| | baş/son boşluklu metin | kırpılmış metin gönderilir | `geçerli arama › baştaki ve sondaki boşluklar` |
| Denklik sınıfı: yanıt | 2 mentor | sayı + kartlar + "KOD · Ad" | `sonuçları … listeler` |
| | `[]` | "Sonuç bulunamadı" + aranan metin | `boş liste` |
| | dizi değil | boş sonuç | `liste olmayan yanıt` |
| Denklik sınıfı: hata | 422 | kutu altında Türkçe mesaj, odak kutuda | `422 → …` |
| | 0 / 403 / 500 | hata kutusunda Türkçe mesaj | `… → hata kutusunda api.js mesajı` |
| | mesajsız | "Arama yapılamadı." | `mesajı olmayan hata` |
| Durum geçişi | hata → başarılı arama | hata kutusu kalkar | `hatadan sonra yapılan başarılı arama …` |
| | girdi hatası → geçerli arama | girdi hatası kalkar | `hata mesajı geçerli bir aramadan sonra kalkar` |
| | arama → yeni arama | eski sonuçlar gider | `yeni arama önceki sonuçların yerini alır` |
| | istek sürerken | "Aranıyor…", düğme kapalı | `istek sürerken …` |
| Erişilebilirlik | hatalı girdi | `aria-invalid="true"`, `aria-describedby`, odak | `girdi doğrulama` testleri |

### 5.2 Mentor profili (`MentorProfile.test.jsx`, 34 test)

| Teknik | Sınıf / değer | Beklenen |
|---|---|---|
| Denklik sınıfı: profil | yükleniyor / 404 / 500 / var | bilgi mesajı / oluşturma formu / hata kutusu / profil + dersler |
| Sınır değer: bölüm | 1 karakter (kırpılmış), 2, 100, 101 | hata / kabul / kabul / hata |
| Sınır değer: tanıtım | yalnız boşluk, 1, 500, 501 | hata / kabul / kabul / hata |
| Odak | iki alan hatalı / yalnız tanıtım hatalı | odak Bölüm'de / odak Tanıtım'da |
| Denklik sınıfı: oluşturma yanıtı | başarılı, 409 + yeniden yükleme, 409 + yükleme hatası, 422 (bilinen alan), 422 (bilinmeyen alan), ağ hatası | profil açılır / mevcut profil / açıklayıcı mesaj / Türkçe alan mesajı + odak / yalnız genel mesaj / hata kutusu |
| Denklik sınıfı: ders ekleme | seçim yok, başarılı, 409, 404, 422, 500 | uyarı, istek yok / listeye eklenir, seçimden çıkar / dört ayrı Türkçe mesaj |
| İş kuralı | aynı adlı iki ders | seçimde kodlarıyla ayrılır |
| | tüm dersler ekli | seçim ve düğme kapalı, "Tüm dersler ekli" |
| | ders listesi yüklenemedi / dizi değil | hata mesajı, form yok / boş liste |
| Beyaz kutu | sayfadan çıktıktan sonra gelen yanıt (başarılı ve hatalı) | hata fırlatılmaz |

### 5.3 `MentorCard.test.jsx` (3 test) ve `mentorApi.test.js` (25 test)

- **MentorCard:** Kartta ad, bölüm, tanıtım ve "KOD · Ad" etiketleri görünüyor. Ders listesi boşsa veya alan hiç yoksa liste çizilmiyor.
- **mentorApi, gerçek API modu:** Her fonksiyon doğru uca, doğru gövdeyle gidiyor. `createProfile` fazladan alan göndermiyor. Arama metni URL için kodlanıyor (`C++ & Veri Yapıları %`) ve iptal sinyali iletiliyor.
- **`courseLabel`:** Kod varsa "KOD · Ad", yoksa yalnızca ad, ders yoksa "Ders" döndürüyor.
- **mentorApi, örnek veri modu:**
  - Hata kodları sözleşmeye uyuyor: profil yokken 404, ikinci profil 409, aynı ders 409, olmayan ders 404.
  - Döndürülen veri kopya; ekranda değiştirilmesi örnek veriyi bozmuyor.
  - Arama büyük/küçük harf duyarsız ve Türkçe İ/I/ı'yı doğru eşleştiriyor.
  - Kullanıcının kendi profili, aynı dersi verse de aramada çıkmıyor.

Toplam: **84 yeni test**, hepsi geçiyor. Frontend'in tamamında 121/121 (Berat'ın 37 testiyle birlikte).

## 6. Bulunan hatalar ve düzeltmeler

| Hata / eksik | Nasıl bulundu | Düzeltme | Regresyon testi |
|---|---|---|---|
| `MentorSearch.handleSubmit` CC = 15 (kapı: ≤ 10) | Bu rapor için McCabe ölçümü | §2.1 sadeleştirmesi; en yüksek 7 | §5.1'deki 22 test (önce yazıldı) |
| Türkçe küçültme kuralını hiçbir test doğrulamıyordu | Hata tohumlama (A3): `toLocaleLowerCase('tr')` → `toLowerCase()` değişikliğini hiçbir test fark etmedi | Yalnız Türkçe kuralla eşleşen iki girdi eklendi ("YAPILARI", "işleme") | `mentorApi.test.js › arama: Türkçe büyük I → ı`, `› ders adındaki İ, aramadaki i ile` |
| 422'de FastAPI'nin İngilizce mesajı ekrana çıkıyordu | Kod incelemesi (Berat, PR #3) | Alan adına göre Türkçe mesaj (commit `29e655c`) | `422 → …` testleri (arama ve profil) |
| Hatalı gönderimde odak hatalı alana gitmiyordu | Kod incelemesi (Berat, PR #3) | `focusFirstError` (commit `29e655c`) | `boş form → … odak ilk hatalı alanda`, `yalnız tanıtım hatalıysa …` |
| 409'da kullanıcıdan sayfayı yenilemesi isteniyordu | Kod incelemesi (Berat, PR #3) | Mevcut profil `getMyProfile()` ile yükleniyor (commit `29e655c`) | `409 (profil zaten var) → mevcut profil yüklenir` |
| Aynı adlı dersler ekranda ayırt edilemiyordu | API sözleşmesi değişikliği (ders adı benzersiz değil) | Her yerde "KOD · Ad" (`courseLabel`, commit `a3c9a43`) | `courseLabel` testleri, `aynı adlı iki ders kodlarıyla ayrılır` |

**Not:** A3'teki eksik, gerçek arama için değil örnek veri modu içindir. Gerçek aramadaki Türkçe harf kuralları backend'dedir (Yusuf, `search.py`) ve backend testleriyle doğrulanır.

## 7. Bilinen sınırlamalar

- Testler API katmanını sahte fonksiyonla değiştirir. Ekranlar gerçek backend ile otomatik testte birlikte çalıştırılmamıştır. Uçtan uca (Playwright) senaryolar sonraki adım olabilir.
- `MentorProfile.jsx`'teki dört fonksiyonun CC = 9 olması (§2.2) §9'daki bölmeyle giderildi; en yüksek değer artık 7.
- Harf notunu değiştirmek için API'de uç nokta yok; ekran "çıkar ve notuyla yeniden ekle" yolunu gösterir (§9).
- Bakım yapılabilirlik endeksi (MI) ölçülmemiştir (bkz. §3).
- `jsdom` gerçek tarayıcı değildir. Yerleşim ve görünüm bu testlerin kapsamı dışındadır, ekranlar tarayıcıda elle denenmiştir.

## 8. Yeniden üretme

```bash
cd frontend
npm ci

# Testler
npm test

# Kapsam (yalnız bu modülün dosyaları)
# Not: metin tablosu %100 kapsanan dosyaları göstermez; dosya başına değerler için
# --coverage.reporter=json-summary kullanılabilir (coverage/coverage-summary.json).
npx vitest run --coverage.enabled --coverage.reporter=text \
  --coverage.include='src/pages/Mentor*.jsx' \
  --coverage.include='src/components/Mentor*.jsx' \
  --coverage.include='src/components/ProfileForm.jsx' \
  --coverage.include='src/services/mentor*.js'

# McCabe: her fonksiyonun değerini görmek için sınır 1 yapılır (ayar dosyası geçici)
echo '{"plugins":["react"],"rules":{"complexity":["warn",{"max":1}]}}' > /tmp/cc.json
npx oxlint -c /tmp/cc.json src/pages/MentorSearch.jsx src/pages/MentorProfile.jsx \
  src/components/MentorCard.jsx src/components/MentorCourses.jsx src/components/ProfileForm.jsx \
  src/services/mentorApi.js src/services/mentorProfileRules.js
```

## 9. Ek: Profil düzenleme, ders çıkarma ve harf notu (PR #21 / #22 API'leri)

Kullanılan uçlar: `PATCH /mentors/profile` (kısmi güncelleme), `DELETE /mentors/courses/{id}` (204), `POST /mentors/courses` içinde isteğe bağlı `letter_grade` (AA, BA, BB, CB, CC). Örnek veri modu aynı kuralları (404 / 422) uygular.

### 9.1 Yapı

Ekleme öncesi `MentorProfile.jsx`'te dört fonksiyon CC = 9 idi. Yeni ekranlar eklenmeden önce dosya bölündü:

| Dosya | İçerik | En yüksek CC |
|---|---|---|
| `services/mentorProfileRules.js` | Doğrulama, sunucu alan hataları, değişen alanlar, hata mesajları (saf fonksiyonlar) | 5 |
| `components/ProfileForm.jsx` | Oluşturma ve düzenlemede ortak form | 5 |
| `components/MentorCourses.jsx` | Ders listesi, not rozeti, çıkarma onayı, ders + not ekleme | 6 |
| `pages/MentorProfile.jsx` | Yükleme, oluştur / görüntüle / düzenle durumları | 5 |
| `services/mentorApi.js` | `updateProfile`, `removeCourse`, `addCourse(id, not)` | 7 |

Tüm fonksiyonlar ≤ 10 (kapı). Kapsam beş dosyada da %100 satır / dal / fonksiyon.

### 9.2 Kara kutu testleri

| Alan | Test sayısı | Örnek durumlar |
|---|---|---|
| Profil düzenleme | 9 | Mevcut değerlerle açılır; yalnız değişen alan gönderilir; değişiklik yoksa istek atılmaz; 422 alan hatası; Vazgeç değişiklikleri atar |
| Ders çıkarma | 7 | Onay sorulur; Vazgeç istek atmaz; başarı mesajı; 404 → ders listeden düşer ("zaten profilinde değildi"); 422 / 500 mesajları; istek sürerken düğme kilitli |
| Harf notu | 5 | Notla ekleme; notsuz ekleme; rozet gösterimi; 422 `letter_grade` → Türkçe mesaj; not değiştirme ipucu |
| `mentorProfileRules.test.js` | 19 | Sınır değerleri (1/500, 2/100), boşluk kırpma, tüm hata eşlemeleri |
| `mentorApi.test.js` (ek) | 6 | Gerçek uç yolları; örnek modda 404 / 422 / 204 kuralları |

Frontend toplamı: 174/174 test geçiyor (`MentorProfile` 56, `mentorApi` 31, `mentorProfileRules` 19).

Not: Bu rapor, sadeleştirme ve testler YZ (Claude) desteğiyle hazırlanmıştır; tüm ölçümler ve testler çalıştırılarak alınmıştır.
