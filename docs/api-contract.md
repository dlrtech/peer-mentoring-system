
# Akran Mentörlük Sistemi - API Sözleşmesi

## 1. Genel Bilgiler

Backend adresi: http://localhost:8000

Veri formatı: JSON

Kimlik doğrulama gerektiren endpoint'lerde JWT,
Authorization başlığı ile iletilir:

Authorization: Bearer <access_token>

Bu doküman Faz 3 geliştirme sürecindeki ortak API
sözleşmelerini tanımlar. Endpoint'lerin uygulanma durumu
ilgili geliştiricilerin Pull Request'leri üzerinden takip edilir.

## 2. Ortak Ders Modeli

| Alan | JSON tipi | Açıklama |
|---|---|---|
| id | integer | Benzersiz ders kimliği |
| code | string | Benzersiz ders kodu |
| name | string | Ders adı |
| description | string veya null | İsteğe bağlı açıklama |

### Benzersizlik Kuralları

- id benzersizdir.
- code benzersiz ve zorunludur.
- name zorunludur ancak benzersiz değildir.
- Farklı ders kodlarına sahip aynı isimli derslere izin verilir.
- Ders ilişkilerinde course_id kullanılmalıdır.

## 3. Ders Kataloğu

### GET /courses

Amaç: Sistemde bulunan ders kataloğunu listelemek.

Başarılı yanıt: HTTP 200 OK

Örnek yanıt:

```json
[
  {
    "id": 1,
    "code": "BYM308",
    "name": "Yapay Zekaya Giriş",
    "description": null
  },
  {
    "id": 2,
    "code": "BYM447",
    "name": "Makine Öğrenmesi",
    "description": null
  }
]
```

Örnekteki id değerleri temsilidir.

Ders bulunmadığında boş JSON dizisi döndürülür:

```json
[]
```

## 4. Mentör Profili ve Ders İlişkileri

Mentörün ders ekleme işlemlerinde ders adı yerine course_id
kullanılmalıdır.

Bir mentör aynı course_id değerini birden fazla kez ekleyemez.

Mentör profili yanıtlarında ders bilgisi sunulurken id,
code ve name alanları korunmalıdır.

## 5. Mentör Arama Uyumluluğu

Mentör arama işlemlerinde ders adı arama kriteri olarak
kullanılabilir.

Ancak aynı ders adına sahip farklı ders kayıtları bulunabileceği
için sonuçlarda ders kodu ve ders kimliği de bulunmalıdır.

## 6. Frontend Uyumluluk Kuralları

- Ders seçimlerinde id veya code kullanılmalıdır.
- Ders adının benzersiz olduğu varsayılmamalıdır.
- Ders kodu ve ders adı birlikte gösterilebilir.
- description alanının null olabileceği dikkate alınmalıdır.
- Mentör profili ve arama ekranları aynı ders modelini kullanmalıdır.

## 7. Değişiklik Yönetimi

Ortak API sözleşmesinde yapılan değişiklikler ilgili frontend,
backend ve test sorumlularıyla paylaşılmalıdır.

API alan adları veya veri tipleri koordinasyon olmadan
değiştirilmemelidir.

## 8. Kimlik Doğrulama ve Yetkilendirme

| Metot | Endpoint | Başarı kodu | Yetkilendirme |
|---|---|---|---|
| POST | /auth/register | 201 | Gerekmez |
| POST | /auth/login | 200 | Gerekmez |
| GET | /auth/me | 200 | JWT |
| POST | /mentors/profile | 201 | Doğrulanmış kullanıcı |
| GET | /mentors/profile | 200 | Doğrulanmış kullanıcı |
| GET | /courses | 200 | Doğrulanmış kullanıcı |
| POST | /mentors/courses | 201 | Doğrulanmış kullanıcı |
| PATCH | /mentors/profile | 200 | Doğrulanmış kullanıcı |
| DELETE | /mentors/courses/{course_id} | 204 | Doğrulanmış kullanıcı |
| GET | /mentors/search | 200 | Doğrulanmış kullanıcı |

Korumalı endpoint'lerde kullanıcı kimliği JWT üzerinden belirlenir. Kullanıcı kimliği istemciden alınmaz.

Yeni kayıt olan kullanıcılar doğrulanmamış durumdadır. Doğrulanmamış kullanıcı giriş yapabilir ancak doğrulama gerektiren işlemlerde 403 yanıtı alır.

## 9. Kayıt ve Giriş API'leri

### POST /auth/register

İstek:

```json
{
  "full_name": "Ayşe Yılmaz",
  "email": "ayse@ornek.edu.tr",
  "password": "EXAMPLE_PASSWORD"
}
```

Başarılı yanıt: HTTP 201 Created

```json
{
  "id": 1,
  "full_name": "Ayşe Yılmaz",
  "email": "ayse@ornek.edu.tr",
  "is_verified": false
}
```

İstek sınırı (QR-10, T16): aynı IP'den saatte en fazla 20 kayıt (kampüs ağında bir sınıfın aynı IP'yi paylaşabilmesi için). Aşılırsa 429 + `Retry-After` (saniye) başlığı:
`{ "detail": "Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin." }`

### POST /auth/login

İstek:

```json
{
  "email": "ayse@ornek.edu.tr",
  "password": "EXAMPLE_PASSWORD"
}
```

Başarılı yanıt: HTTP 200 OK

```json
{
  "access_token": "<jwt>",
  "token_type": "bearer"
}
```

İstek sınırı (QR-10, T16), Argon2 doğrulamasından önce uygulanır:

- Aynı IP + e-posta çifti: 15 dakikada en fazla 5 deneme. Başarılı giriş bu sayacı sıfırlar.
- Aynı IP: 15 dakikada en fazla 100 deneme (farklı e-postalar dahil; NAT arkasındaki kampüs ağları için geniş tutuldu).
- Aşılırsa doğru parolayla da 429 + `Retry-After` döner; gövde register ile aynıdır.
- Sayaçlar sunucu belleğindedir; sunucu yeniden başlayınca sıfırlanır.

### GET /auth/me

Giriş yapan kullanıcının bilgilerini almak için kullanılır.

Geçerli JWT gerektirir. Güncel yanıt şeması auth router ve Swagger üzerinden takip edilir.

Parola veya parola hash bilgisi API yanıtlarında paylaşılmaz.

### POST /auth/verify-email (Faz 4)

Kayıt sonrası e-postayla gelen bağlantıdaki token ile hesabı doğrular. JWT gerektirmez.

```json
{ "token": "<e-postadaki token>" }
```

- 200: `{ "id", "full_name", "email", "is_verified": true }`
- 400: `{ "detail": "Doğrulama bağlantısı geçersiz veya süresi dolmuş." }` (yanlış, süresi dolmuş veya daha önce kullanılmış token)
- 422: token eksik/çok kısa ya da fazladan alan gönderildi.

Token tek kullanımlıdır ve varsayılan 24 saat geçerlidir (`EMAIL_VERIFICATION_EXPIRE_HOURS`). Veritabanında yalnızca SHA-256 özeti saklanır. Frontend doğrulama bağlantısı: `{FRONTEND_URL}/verify-email?token=...`

### POST /auth/resend-verification (Faz 4)

Giriş yapmış ama doğrulanmamış kullanıcıya yeni doğrulama e-postası gönderir. JWT gerekir, gövde yoktur. Yeni token öncekileri geçersiz kılar.

- 200: `{ "detail": "Doğrulama e-postası gönderildi." }`
- 401: oturum yok veya geçersiz.
- 409: `{ "detail": "E-posta adresi zaten doğrulanmış." }`
- 429: `{ "detail": "Yeni doğrulama e-postası istemeden önce lütfen bekleyin." }`. İki gönderim arası en az 60 sn; ayrıca kullanıcı başına son 24 saatte en fazla 5 doğrulama e-postası (kayıttaki dahil) gönderilir. `Retry-After` başlığı kalan saniyeyi verir.

`POST /auth/register` artık kayıttan sonra doğrulama e-postasını da gönderir. E-posta gönderilemese bile kayıt 201 döner; kullanıcı yeniden gönderme isteyebilir. Geliştirmede `EMAIL_BACKEND=console` ile e-posta içeriği (ve bağlantı) sunucu günlüğüne yazılır.

## 10. Mentör Profili Oluşturma

### POST /mentors/profile

İstek:

```json
{
  "bio": "Python ve programlama derslerinde yardımcı olabilirim.",
  "department": "Yazılım Mühendisliği"
}
```

Başarılı yanıt: HTTP 201 Created

```json
{
  "id": 1,
  "user_id": 1,
  "bio": "Python ve programlama derslerinde yardımcı olabilirim.",
  "department": "Yazılım Mühendisliği",
  "courses": []
}
```

Doğrulama kuralları:

- bio: 1–500 karakter.
- department: 2–100 karakter.
- Başlangıç ve bitiş boşlukları temizlenir.
- Her kullanıcı en fazla bir mentör profili oluşturabilir.
- Mükerrer profil oluşturma isteği 409 döndürür.
- Geçersiz giriş verileri 422 döndürür.

## 11. Mentör Profili Görüntüleme

### GET /mentors/profile

Giriş yapan kullanıcının kendi mentör profilini döndürür.

Başarılı yanıt: HTTP 200 OK

```json
{
  "id": 1,
  "user_id": 1,
  "bio": "Python ve programlama derslerinde yardımcı olabilirim.",
  "department": "Yazılım Mühendisliği",
  "courses": [
    {
      "id": 29,
      "code": "BIL302",
      "name": "İşletim Sistemleri",
      "letter_grade": "BA"
    }
  ]
}
```

Kullanıcının mentör profili yoksa 404 döndürülür.

Dersin letter_grade alanı not girilmemişse null olur.

### PATCH /mentors/profile

Giriş yapan kullanıcının kendi mentör profilini kısmen günceller. Yalnızca gönderilen alanlar değişir.

İstek (alanlardan en az biri gönderilmelidir):

```json
{
  "bio": "Veri yapıları ve algoritmalarda yardımcı olabilirim.",
  "department": "Bilgisayar Mühendisliği"
}
```

Başarılı yanıt: HTTP 200 OK. Güncellenmiş profil, GET /mentors/profile ile aynı biçimde döndürülür.

Doğrulama kuralları:

- bio en az 1, en çok 500 karakter olmalıdır.
- department en az 2, en çok 100 karakter olmalıdır.
- En az bir alan gönderilmelidir; boş istek 422 döndürür.
- Tanımlı olmayan alanlar kabul edilmez (422).
- Kullanıcı yalnızca kendi profilini güncelleyebilir.
- Kullanıcının mentör profili yoksa 404 döndürülür.

## 12. Mentör Profiline Ders Ekleme

### POST /mentors/courses

İstek (letter_grade isteğe bağlıdır):

```json
{
  "course_id": 29,
  "letter_grade": "BA"
}
```

Başarılı yanıt: HTTP 201 Created

```json
{
  "id": 1,
  "mentor_id": 1,
  "course_id": 29,
  "letter_grade": "BA"
}
```

Doğrulama kuralları:

- course_id pozitif bir tam sayı olmalıdır.
- Ders, veritabanında bulunmalıdır.
- Kullanıcının mentör profili bulunmalıdır.
- Aynı ders aynı profile ikinci kez eklenemez.
- mentor_id, kullanıcı kimliğini değil mentör profili kimliğini ifade eder.
- Kullanıcı yalnızca kendi profiline ders ekleyebilir.
- letter_grade isteğe bağlıdır. Gönderilirse yalnızca AA, BA, BB, CB veya CC olabilir; başka değer 422 döndürür. Gönderilmezse null kalır.

### DELETE /mentors/courses/{course_id}

Giriş yapan kullanıcının mentör profilinden bir dersi çıkarır. Dersin kendisi silinmez, yalnızca profil ile ilişkisi kaldırılır.

Başarılı yanıt: HTTP 204 No Content (yanıt gövdesi yoktur).

Doğrulama kuralları:

- course_id yol parametresi pozitif bir tam sayı olmalıdır (422).
- Kullanıcının mentör profili yoksa 404 döndürülür.
- Ders kullanıcının profilinde yoksa 404 döndürülür.
- Kullanıcı yalnızca kendi profilinden ders çıkarabilir.

## 13. Mentör Arama API Sözleşmesi

### GET /mentors/search?course_name=Matematik

Planlanan başarılı yanıt: HTTP 200 OK

```json
[
  {
    "mentor_id": 1,
    "full_name": "Ayşe Yılmaz",
    "department": "Yazılım Mühendisliği",
    "bio": "Matematik derslerinde yardımcı olabilirim.",
    "courses": [
      {
        "id": 1,
        "code": "MAT101",
        "name": "Matematik"
      }
    ],
    "average_rating": 4.5,
    "review_count": 3
  }
]
```

Arama kuralları:

- course_name boş olamaz ve en fazla 100 karakter olabilir.
- Büyük/küçük harf duyarsız kısmi eşleşme yapılır.
- Kullanıcının kendi mentör profili sonuçlara dahil edilmez.
- Doğrulanmamış kullanıcıların profilleri listelenmez.
- Kullanıcının engellediği mentörler listelenmez (21. bölüm). Kullanıcıyı engellemiş mentörler listelenir; talep 403 alır.
- Aynı mentör sonuçlarda tekrarlanmaz.
- Sonuç bulunmadığında boş JSON dizisi döndürülür.

Bu bölüm Faz 3 ortak arama sözleşmesini tanımlar. Puan alanları ve `min_rating` 13.1'de (Faz 5).

### 13.1 Puan alanları ve `min_rating` filtresi (Faz 5, Yusuf)

- `average_rating`: Mentörün randevularına verilmiş bütün değerlendirmelerin aritmetik ortalaması, **0,5 adımlarına (yarım yıldız) yuvarlanmış**, yarım yukarı (ör. 4,2 → `4.0`, 4,25 → `4.5`, 4,33 → `4.5`). Değerlendirme sayısı **3'ten azsa** `null` döner. Ekran yuvarlama yapmaz, gelen değeri gösterir. Ekranda: `null` ve `review_count` 0 ise "Henüz değerlendirme yok", `null` ve `review_count` 1-2 ise "Henüz yeterli değerlendirme yok"; `0` gösterilmez.
- `review_count`: Değerlendirme sayısı; yoksa `0`. Eşik altında da döner.
- Ortalama aranan derse göre değişmez (mentörün tüm değerlendirmeleri). Hesabını kapatan öğrencilerin puanları sayılmaya devam eder (yorumları silinir, #58).
- `min_rating` (isteğe bağlı): 1 ile 5 arasında sayı, ondalık olabilir (arayüzde 3, 3.5, 4, 4.5). Verilirse yalnız **yanıtta gösterilen** `average_rating >= min_rating` olan mentörler döner. Ortalaması `null` olan mentör (hiç değerlendirmesi olmayan veya 3'ten az olan) `min_rating` verildiğinde listelenmez; verilmediğinde listelenir.
- `min_rating` ders ve saat filtresiyle (§17) birlikte çalışır. Aralık dışı veya sayı olmayan değer: 422.

**Kural değişikliği (gizlilik):** Faz 5 gereksinimlerindeki "filtre ekrandaki yuvarlanmış puana değil gerçek ortalamaya uygulanır" ve "ortalama bir ondalıkla gösterilir" kuralları değiştirildi (Mert'in #66 güvenlik incelemesi; eşik ve gösterilen değere filtre Tuğba'nın önerisi, Dilara onayladı; 0,5 adımı Mert'in ölçümüyle). Ham ortalama ve sayı birlikte verilirse bir mentör, kendi kartına bir seans önce ve sonra bakarak son öğrencinin puanını tam hesaplayabilir (ör. 2 değerlendirme ve 4,5 ortalama iken 3,666… → son puan 2); filtre ham değere uygulansaydı farklı eşiklerle sorgulanarak ham ortalama yine çıkarılırdı. Bu yüzden yuvarlama ve eşik backend'de, filtreyle aynı değer üzerinde yapılır.

**Neden 0,5:** `review_count` tam döndüğü için bir ondalığa yuvarlama koruma sağlamaz. Bir mentör kendi kartına yeni bir değerlendirmeden önce ve sonra bakarsa, son öğrencinin puanının **kesin** hesaplanabildiği durumların oranı (önceki puanların ve yeni puanın bütün kombinasyonları denenerek; Mert ölçtü, aynı hesap tekrarlanıp doğrulandı):

| Değerlendirme sayısı | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|
| 0,1'e yuvarlama | %100 | %100 | %100 | %100 | %100 | %100 | %100 | %85 |
| 0,5'e yuvarlama | %14 | %8 | %5 | %4 | %3 | %3 | %2 | %2 |

**Kalan risk:** 0,5'te de küçük bir oranda (%2-14, az değerlendirmede daha yüksek) son puan kesin bulunabilir; diğer durumlarda yalnız bir aralığa daraltılabilir. Tam koruma (ör. ortalamanın gecikmeli veya toplu güncellenmesi) bu fazın kapsamı dışındadır; kalite raporunda belgelenir.

**Performans:** Ortalama, sayı, yuvarlama (`ROUND(AVG(rating) * 2) / 2`, NUMERIC'te kalır) ve eşik tek bir gruplu alt sorguda hesaplanır ve arama sorgusuna LEFT JOIN ile eklenir; mentör başına ayrı sorgu atılmaz.

## 14. Ortak HTTP Durum Kodları

| Kod | Açıklama |
|---|---|
| 200 | Başarılı sorgulama veya giriş |
| 201 | Başarılı kayıt oluşturma |
| 204 | Başarılı silme (yanıt gövdesi yok) |
| 401 | Eksik/geçersiz token veya hatalı giriş |
| 403 | Doğrulanmamış veya yetkisiz kullanıcı |
| 404 | Profil veya ders bulunamadı |
| 409 | Mükerrer kayıt |
| 429 | İstek sınırı aşıldı; `Retry-After` başlığı beklenecek saniyeyi verir |
| 422 | Geçersiz giriş verisi |

Standart hata yanıtı:

```json
{
  "detail": "Hata açıklaması"
}
```

422 doğrulama hatalarında detail alanı hata nesnelerinden oluşan bir liste olabilir.

Frontend uygulaması hata durumlarını uygun kullanıcı mesajlarıyla göstermelidir.

## 15. Faz 3 Entegrasyon Durumu

Mentör profili ve ders API'leri Swagger üzerinden pozitif ve negatif senaryolarla doğrulanmıştır.

Kimlik doğrulama, profil sahipliği, mükerrer kayıt, olmayan ders ve geçersiz veri kontrolleri test edilmiştir.

Arama API'si ve gerçek frontend entegrasyonu, ilgili ekip üyelerinin geliştirmeleri tamamlandıktan sonra yeniden doğrulanacaktır.

Bu dokümandaki örnek kimlikler ve ders kodları temsilidir.

## 16. Bildirimler (Faz 4)

Veri modeli ve migration: Tuğba. Uç noktalar ve bildirim oluşturma servisi: Yusuf.

Tüm uç noktalar `get_verified_user` ister: token yoksa veya geçersizse 401, hesap doğrulanmamışsa 403. Kullanıcı yalnızca kendisine gönderilen bildirimleri görür ve değiştirebilir.

### Bildirim nesnesi

```json
{
  "id": 42,
  "type": "appointment_approved",
  "message": "Ayşe Yılmaz randevu talebinizi onayladı.",
  "actor": { "id": 7, "full_name": "Ayşe Yılmaz" },
  "appointment_id": 15,
  "is_read": false,
  "created_at": "2026-12-10T11:00:00Z"
}
```

- `actor`: İşlemi yapan kullanıcı `{id, full_name}`. Bulunmuyorsa `null`.
- `appointment_id`: İlgili randevu. Bulunmuyorsa `null`.
- `message`: Bildirim oluşturulduğu andaki metin olarak saklanır; kullanıcı adı sonradan değişse de eski bildirim değişmez.
- `is_read`: Veritabanındaki `read_at` alanından türetilir (`read_at` doluysa `true`).
- Tarihler ISO 8601 biçiminde ve UTC olarak döner.

### Bildirim türleri

| `type` | Tetikleyen olay | Alıcı |
|---|---|---|
| `appointment_requested` | Öğrenci randevu talebi oluşturdu | Mentör |
| `appointment_approved` | Mentör talebi onayladı | Öğrenci |
| `appointment_rejected` | Mentör talebi reddetti | Öğrenci |
| `appointment_cancelled` | Bir taraf randevuyu iptal etti | Diğer taraf |
| `appointment_completed` | Mentör randevuyu tamamladı | Öğrenci |
| `new_message` | Randevu mesajlaşmasında yeni mesaj | Diğer taraf |

Oluşturma kuralları:

- Bildirim, randevu durumunu değiştiren veya mesajı kaydeden işlemle aynı veritabanı transaction'ı içinde oluşturulur. İşlem geri alınırsa bildirim de oluşmaz.
- İşlemi yapan kullanıcıya bildirim gönderilmez; yalnızca karşı taraf bildirim alır.

### GET /notifications?limit=20&offset=0

Bildirimleri en yeniden eskiye listeler. Sıralama: `created_at DESC, id DESC`.

Parametreler:

- `limit`: 1-50 arası, varsayılan 20.
- `offset`: En az 0, varsayılan 0.

Aralık dışı değerler 422 döner.

Başarılı yanıt: HTTP 200 OK

```json
{
  "items": [
    {
      "id": 42,
      "type": "appointment_approved",
      "message": "Ayşe Yılmaz randevu talebinizi onayladı.",
      "actor": { "id": 7, "full_name": "Ayşe Yılmaz" },
      "appointment_id": 15,
      "is_read": false,
      "created_at": "2026-12-10T11:00:00Z"
    }
  ],
  "limit": 20,
  "offset": 0,
  "has_more": true
}
```

- `has_more`, sonraki sayfada kayıt olup olmadığını gösterir (`limit + 1` kayıt okunarak hesaplanır).
- Bildirim yoksa `items` boş dizi, `has_more` false döner.
- Bilinen sınırlama: Liste açıkken yeni bildirim gelirse sonraki sayfada bir kayıt tekrar görünebilir. Bu ölçekte kabul edilmiştir.

### GET /notifications/unread-count

Başarılı yanıt: HTTP 200 OK

```json
{
  "unread_count": 3
}
```

### PATCH /notifications/{id}/read

Tek bildirimi okundu olarak işaretler.

Başarılı yanıt: HTTP 200 OK, güncel bildirim nesnesi.

- Bildirim zaten okunmuşsa yine 200 döner; `read_at` değişmez.
- Bildirim bulunamazsa veya başka bir kullanıcıya aitse 404 döner. Başka kullanıcının bildiriminin var olduğu bilgisi sızdırılmaz.

### PATCH /notifications/read-all

Kullanıcının okunmamış tüm bildirimlerini okundu olarak işaretler.

Başarılı yanıt: HTTP 200 OK

```json
{
  "updated": 5
}
```

Okunmamış bildirim yoksa `updated` 0 döner.

### Veri modeli notları

- `notification_type` yukarıdaki altı değerle `CHECK` kısıtı ile sınırlandırılır.
- Listeleme indeksi: `(recipient_user_id, created_at DESC, id DESC)`.
- Okunmamış sayısı indeksi: `(recipient_user_id) WHERE read_at IS NULL`.

## 17. Mentör Arama: Saat Filtresi (Faz 4)

13. bölümdeki `GET /mentors/search` uç noktasına isteğe bağlı iki parametre eklenir. Yanıt biçimi değişmez; `course_name` zorunlu olmaya devam eder.

### GET /mentors/search?course_name=Matematik&available_from=...&available_to=...

Örnek:

```
GET /mentors/search?course_name=Matematik&available_from=2026-12-10T09:00:00%2B03:00&available_to=2026-12-10T18:00:00%2B03:00
```

Kurallar:

- `available_from` ve `available_to` birlikte verilmelidir. Yalnızca biri gönderilirse 422 döner.
- İkisi de gönderilmezse arama Faz 3'teki gibi çalışır.
- Tarihler saat dilimiyle gönderilmelidir (`Z` veya `+03:00`). Saat dilimi olmayan tarih 422 döner.
- `available_to`, `available_from`'dan sonra olmalıdır; aksi halde 422 döner.
- Mentör, verilen aralığın tamamen içine düşen en az bir boş slotu varsa listelenir. Boş slot:
  - `starts_at >= available_from` ve `ends_at <= available_to`,
  - `is_active = true`,
  - başlangıç zamanı gelecekte,
  - üzerinde `pending`, `approved` veya `completed` durumunda randevu bulunmayan slottur.
- Faz 3 arama kuralları (kendi profilinin hariç tutulması, doğrulanmamış hesapların listelenmemesi, mentörün tekrarlanmaması) aynen geçerlidir.

Veri modeli notu: `mentor_availability_slots` tablosunda `(mentor_user_id, starts_at)` indeksi bulunur.

## 18. Randevular (Faz 4)

Veri modeli ve migration: Tuğba (#32). Randevu motoru, uç noktalar ve bildirim oluşturma: Yusuf.

Tüm uç noktalar `get_verified_user` ister: token yoksa veya geçersizse 401, hesap doğrulanmamışsa 403. Kullanıcı kimliği token'dan alınır; istemciden kullanıcı kimliği kabul edilmez. Tarihler ISO 8601 biçiminde ve UTC olarak döner; istekte gönderilen tarihler saat dilimi içermelidir.

### Randevu nesnesi

```json
{
  "id": 15,
  "status": "pending",
  "request_note": "Türev konusunda yardım istiyorum.",
  "slot": {
    "id": 3,
    "starts_at": "2027-01-10T09:00:00Z",
    "ends_at": "2027-01-10T10:00:00Z"
  },
  "course": { "id": 5, "code": "MAT101", "name": "Matematik I" },
  "mentor": { "id": 7, "full_name": "Ayşe Yılmaz", "mentor_id": 3 },
  "mentee": { "id": 12, "full_name": "Mehmet Kaya" },
  "my_role": "mentee",
  "allowed_actions": ["cancel"],
  "my_rating": null,
  "created_at": "2026-12-09T10:00:00Z",
  "updated_at": "2026-12-09T10:00:00Z",
  "responded_at": null,
  "cancelled_at": null,
  "cancelled_by_user_id": null,
  "completed_at": null
}
```

- `mentor.id` ve `mentee.id` kullanıcı kimliğidir (`users.id`). `mentor.mentor_id` ise mentörün profil kimliğidir (`mentor_profiles.id`); arama sonucundaki ve `GET /mentors/{mentor_id}/available-slots` yolundaki `mentor_id` ile aynıdır. "Bu mentörden yeni randevu al" bağlantısı için bu alan kullanılır.
- `my_role`: İsteği yapan kullanıcının bu randevudaki rolü, `mentor` veya `mentee`.
- `allowed_actions`: İsteği yapan kullanıcının o anda yapabileceği işlemler. Değerler: `approve`, `reject`, `cancel`, `complete`, `message`, `review`. `review`, öğrencinin bu randevuyu değerlendirebileceğini gösterir (kural aşağıdaki "Değerlendirme kuralı" alt bölümünde). `message`, kullanıcının bu randevuya yeni mesaj gönderebileceğini gösterir: yalnız `approved` randevuda ve taraflar arasında engel yokken döner (§19). Taraflardan biri diğerini engellediyse `approve` ve `message` listelenmez; uç noktalar da 403 döner (§21). Frontend butonları bu listeye göre gösterir; iş kurallarını ayrıca tekrarlamaz. Liste o anki zamana göre hesaplanır (ör. başlangıç saati geçince `cancel` listeden çıkar).
- `my_rating`: Öğrencinin bu randevuya verdiği puan (1-5). Henüz değerlendirilmemişse veya isteği yapan mentörse `null`. Randevu listesinde de döner; liste tek sorguyla yüklenir.

### Durumlar ve geçişler

| Mevcut durum | İşlem | Yeni durum | Kim | Koşul |
|---|---|---|---|---|
| — | talep | `pending` | Öğrenci | Slot boş, aktif ve başlangıcı gelecekte |
| `pending` | `approve` | `approved` | Mentör | Başlangıç saati geçmemiş |
| `pending` | `reject` | `rejected` | Mentör | — |
| `pending` | `cancel` | `cancelled` | Öğrenci | — |
| `approved` | `cancel` | `cancelled` | Mentör veya öğrenci | Başlangıç saatinden önce |
| `approved` | `complete` | `completed` | Mentör | Bitiş saatinden sonra |

- `rejected`, `cancelled` ve `completed` son durumlardır.
- `rejected` veya `cancelled` olan randevunun slotu yeniden talep edilebilir; `completed` olanınki edilemez.
- İlk sürümde otomatik zaman aşımı ve otomatik tamamlama yoktur.

### İş kuralları

- Kullanıcı kendi slotuna randevu talep edemez.
- Talep edilen ders, slotun sahibi mentörün profilindeki derslerden biri olmalıdır.
- Kullanıcının, öğrenci veya mentör rolünden bağımsız olarak, zaman aralığı çakışan iki aktif (`pending` veya `approved`) randevusu olamaz. Talep oluşturulurken ve onaylanırken kontrol edilir. Uç uca randevular (biri 10:00'da biter, diğeri 10:00'da başlar) çakışma sayılmaz.
- Eşzamanlı isteklerin kontrolleri aşmaması için öğrenci ve mentör kullanıcı satırları transaction içinde kullanıcı kimliği sırasına göre `SELECT ... FOR UPDATE` ile kilitlenir; kontroller kilitten sonra yapılır.
- Her durum değişikliğinde karşı tarafa bildirim, aynı transaction içinde oluşturulur (bkz. 16. bölüm).
- Engelleme (Mert, bkz. 21. bölüm): Taraflardan biri diğerini engellediyse yeni talep oluşturulamaz (403). Mevcut randevular otomatik iptal edilmez.

### GET /mentors/{mentor_id}/available-slots

Bir mentörün talep edilebilir slotlarını listeler. `mentor_id`, arama sonucundaki `mentor_id` ile aynıdır (mentör profili kimliği).

İsteğe bağlı parametreler: `available_from`, `available_to` (17. bölümdeki arama filtresiyle aynı adlar ve kurallar). İkisi birlikte verilmelidir; verilirse yalnızca aralığın tamamen içine düşen slotlar döner.

Kullanıcı bu mentörü engellediyse boş liste döner (21. bölüm).

Başarılı yanıt: HTTP 200 OK

```json
[
  { "id": 3, "starts_at": "2027-01-10T09:00:00Z", "ends_at": "2027-01-10T10:00:00Z" }
]
```

- Yalnızca aktif, başlangıcı gelecekte ve üzerinde `pending`, `approved` veya `completed` randevu bulunmayan slotlar listelenir.
- Sıralama: `starts_at ASC`.
- Mentör profili yoksa veya hesabı doğrulanmamışsa 404.

### POST /appointments

Öğrencinin randevu talebi oluşturur ve slotu rezerve eder.

İstek gövdesi:

```json
{
  "slot_id": 3,
  "course_id": 5,
  "request_note": "Türev konusunda yardım istiyorum."
}
```

- `request_note` isteğe bağlıdır, en fazla 500 karakter.

Başarılı yanıt: HTTP 201 Created, randevu nesnesi (`status: "pending"`). Mentöre `appointment_requested` bildirimi oluşturulur.

Hatalar:

| Kod | Durum | `detail` |
|---|---|---|
| 404 | Slot bulunamadı, pasif veya mentörü doğrulanmamış/profilsiz | "Uygunluk aralığı bulunamadı." |
| 409 | Slot dolu (aktif veya tamamlanmış randevusu var) | "Bu uygunluk aralığı dolu." |
| 409 | Slotun başlangıç saati geçmiş | "Başlangıç saati geçmiş bir aralığa randevu talep edilemez." |
| 409 | Kendi slotuna talep | "Kendi uygunluk aralığınıza randevu talep edemezsiniz." |
| 409 | Ders, mentörün profilindeki derslerden biri değil | "Seçilen ders bu mentörün dersleri arasında değil." |
| 403 | Taraflardan biri diğerini engellemiş (21. bölüm) | "Bu kullanıcıyla yeni randevu veya mesaj oluşturulamaz." |
| 409 | Kullanıcının çakışan aktif randevusu var | "Bu saatte başka bir aktif randevunuz var." |
| 409 | Mentörün çakışan aktif randevusu var (mentör başka bir randevuda öğrenci olabilir) | "Mentörün bu saatte başka bir aktif randevusu var." |
| 422 | Geçersiz istek gövdesi | Doğrulama hata listesi |

Frontend `detail` metnini kullanıcıya gösterir; "Bu uygunluk aralığı dolu." durumunda boş slot listesini yeniler.

### GET /appointments

Kullanıcının taraf olduğu randevuları listeler.

Parametreler:

- `role`: `mentor`, `mentee` veya `all` (varsayılan `all`).
- `status`: Virgülle ayrılmış durum listesi, ör. `pending,approved`. Verilmezse tüm durumlar.
- `limit`: 1-50, varsayılan 20. `offset`: en az 0, varsayılan 0.
- `starts_from` (isteğe bağlı): Saat dilimli tarih (`Z` veya `+03:00`). Verilirse yalnız slotun başlangıcı bu ana eşit veya sonra olan randevular döner (başlamamış randevular). Bekleyen talep sayıları gibi özetler için `starts_from=<şimdi>` gönderilir.
- `ends_after` (isteğe bağlı): Saat dilimli tarih. Verilirse yalnız slotun bitişi bu andan sonra olan randevular döner (henüz bitmemiş, şu an devam eden dahil). Tam bu anda biten randevu dahil edilmez. Ana sayfadaki "sıradaki randevu" için `status=approved&ends_after=<şimdi>&limit=1` gönderilir.
- İkisi birlikte de verilebilir. Saat dilimi olmayan tarih: 422, "Tarihler saat dilimi bilgisi içermelidir."; tarih olarak okunamayan değer: 422. Değer sorgu dizgesinde URL kodlanmalıdır: `+03:00` kodlanmazsa `+` boşluğa döner ve 422 alınır (`%2B03:00` veya `Z` kullanın).

Sıralama: slotun `starts_at` değerine göre artan, eşitlikte `id` artan. Yaklaşan randevular için uygundur; geçmiş randevular (`completed`, `cancelled`, `rejected`) listelenirken en eski kayıt başta gelir. İleride bir `order` parametresi eklenebilir.

Geçersiz `status` değeri: 422, "Geçersiz randevu durumu: <değerler>".

Başarılı yanıt: HTTP 200 OK

```json
{
  "items": [ { "id": 15, "status": "pending", "...": "randevu nesnesi" } ],
  "limit": 20,
  "offset": 0,
  "has_more": false
}
```

### GET /appointments/{appointment_id}

Başarılı yanıt: HTTP 200 OK, randevu nesnesi.

Kullanıcı randevunun tarafı değilse veya randevu yoksa 404. Başka kullanıcıların randevularının var olduğu bilgisi sızdırılmaz.

### PATCH /appointments/{appointment_id}/approve

### PATCH /appointments/{appointment_id}/reject

### PATCH /appointments/{appointment_id}/cancel

### PATCH /appointments/{appointment_id}/complete

İstek gövdesi yoktur. Başarılı yanıt: HTTP 200 OK, güncel randevu nesnesi.

Ortak hatalar:

| Kod | Durum | `detail` |
|---|---|---|
| 404 | Randevu yok veya kullanıcı taraf değil | "Randevu bulunamadı." |
| 403 | Öğrenci onay, red veya tamamlama dener | "Bu işlemi yalnızca mentör yapabilir." |
| 403 | Mentör bekleyen talebi iptal etmeye çalışır | "Bekleyen talebi mentör iptal edemez; reddedebilir." |
| 403 | Onayda taraflardan biri diğerini engellemiş (21. bölüm) | "Bu kullanıcıyla yeni randevu veya mesaj oluşturulamaz." |
| 409 | Mevcut durumdan bu işleme geçilemez (ör. reddedilmiş randevuyu onaylamak) | "Randevu bu işlem için uygun durumda değil." |
| 409 | Başlangıç saati geçmiş randevuyu onaylama | "Başlangıç saati geçmiş randevu onaylanamaz." |
| 409 | Başlamış onaylı randevuyu iptal | "Başlamış veya geçmiş randevu iptal edilemez." |
| 409 | Bitişten önce tamamlama | "Randevu bitmeden tamamlanamaz." |
| 409 | Onayda çakışan aktif randevu | "Bu saatte taraflardan birinin başka bir aktif randevusu var." |

Oluşan bildirimler: `approve` → öğrenciye `appointment_approved`; `reject` → öğrenciye `appointment_rejected`; `cancel` → karşı tarafa `appointment_cancelled`; `complete` → öğrenciye `appointment_completed`.

İptal ve tamamlamada işlemi yapan kullanıcı ve zaman (`cancelled_by_user_id`, `cancelled_at`, `completed_at`) kaydedilir; onay ve redde `responded_at` doldurulur.


### Randevu değerlendirmesi veri modeli (Faz 5)

Bu alt bölüm, puanlama ve yorum özelliğinin kalıcı veri modelini tanımlar.

**Veri modeli: `appointment_reviews`**

| Alan | Tip | Açıklama |
|---|---|---|
| `id` | Integer | Birincil anahtar |
| `appointment_id` | Integer | `appointments.id` alanına yabancı anahtar; benzersiz ve zorunlu |
| `rating` | Integer | Veritabanında 1-5 aralığında tam sayı saklanır; model katmanında tam sayı olmayan değerler reddedilir. API doğrulaması değerlendirme uç noktası geliştirildiğinde uygulanacaktır. |
| `comment` | Text | İsteğe bağlı yorum; en fazla 1000 karakter |
| `created_at` | DateTime with timezone | Kayıt oluşturulma zamanı |

**Veri bütünlüğü kuralları**

- Her randevu için en fazla bir değerlendirme bulunabilir. `appointment_id` benzersiz veritabanı kısıtıyla korunur.
- Değerlendirmeyi yalnızca randevunun öğrenci tarafı (`appointments.mentee_user_id`) oluşturabilir. Bu fazda mentörün öğrenciyi değerlendirmesi yoktur.
- Randevu, `completed` durumundaysa veya (`approved` durumunda, bitiş zamanı geçmiş ve mentör hesabı kapatılmışsa) değerlendirilebilir. Randevunun güncel durumu, bitiş zamanı ve mentör hesabının `deleted_at` durumu backend tarafında kontrol edilir.
- Mentör kimliği `appointments.slot_id` -> `mentor_availability_slots.mentor_user_id` ilişkisinden elde edilir. Öğrenci ve mentör kimlikleri değerlendirme tablosunda tekrar saklanmaz.
- Puan yalnızca 1, 2, 3, 4 veya 5 olabilir.
- Yorum isteğe bağlıdır. Gönderildiğinde baş ve son boşluklar temizlenir; boş veya yalnızca boşluk içeren yorum kabul edilmez. Uzunluk sınırı 1000 karakterdir.
- Uygulama/API bu fazda kaydedilmiş değerlendirmeyi düzenleme veya silme ucu sunmaz. Bu kural servis/API katmanında uygulanır; veritabanı tetikleyicisiyle korunmaz. Aynı randevu için ikinci değerlendirme oluşturulması UNIQUE kısıtıyla veritabanında engellenir.
- Değerlendirme yapan öğrencinin adı ve kişisel bilgileri herkese açık gösterilmez.
- Değerlendirme kaydının randevu yabancı anahtarı `ON DELETE RESTRICT` davranışı kullanır.
- Öğrenci hesabı kapatıldığında, öğrencinin yazdığı değerlendirmelerin rating değerleri korunur; comment alanları aynı hesap kapatma transaction'ı içinde NULL yapılır.

Not: Puan, benzersiz randevu ve yorum kısıtları veritabanında korunur. Randevunun değerlendirmeye uygun durumu, bitiş zamanı, mentör hesabının açık/kapalı olması ve değerlendirmeyi yapan kullanıcının randevunun öğrencisi olması servis/API katmanında denetlenir.

### Değerlendirme kuralı (Faz 5, Yusuf)

Kural randevu motorunda tek yerdedir (`services/appointment.py`): randevu nesnesindeki `allowed_actions` içinde `review` ve değerlendirme uç noktasının (Hilal) çağırdığı `load_reviewable(db, user, appointment_id)` aynı kuraldan okur. Frontend "Değerlendir" butonunu `allowed_actions.includes("review")` ile gösterir.

`load_reviewable` randevuyu durum geçişleri ve hesap kapatmayla aynı kilit sırasında yükler (slot → kullanıcılar → randevu) ve kuralları kilitten sonraki güncel satırla denetler. Dönen randevu kilitli kalır; uç nokta değerlendirmeyi aynı transaction'da ekleyip commit eder ve UNIQUE ihlalini (`IntegrityError`) de 409'a çevirir.

| Kod | Durum | `detail` |
|---|---|---|
| 401 | Öğrencinin hesabı kapatılmış (kilit beklenirken kapanmış dahil) | "Geçersiz veya eksik kimlik bilgisi." |
| 403 | İsteği yapan randevunun mentörü | "Değerlendirmeyi yalnızca randevunun öğrencisi yapabilir." |
| 404 | Randevu yok veya kullanıcı taraf değil (varlık sızdırılmaz) | "Randevu bulunamadı." |
| 409 | Randevu değerlendirmeye açık değil: `completed` değil ve aşağıdaki istisnalardan biri sağlanmıyor | "Randevu henüz değerlendirmeye açık değil." |
| 409 | Randevu zaten değerlendirilmiş | "Bu randevu zaten değerlendirildi." |

Engel (§21) değerlendirmeyi engellemez (bilinçli karar, Mert'in #65 incelemesi): `review` engelle gizlenen işlemlerden değildir. Puan dersin niteliği içindir; kötüye kullanım şikâyetle ele alınır. Aksi hâlde mentör öğrenciyi engelleyerek kötü bir puanı susturabilirdi.

İstisnalar: `approved` randevu, bitiş zamanı geçmişse ve aşağıdakilerden biri sağlanıyorsa değerlendirilebilir. Tamamlamayı yalnız mentör yapabildiği için aksi hâlde mentör değerlendirmeyi süresiz engelleyebilirdi. Randevunun durumu otomatik değişmez (`approved` kalır); yalnız değerlendirme açılır.

- Mentör hesabını kapatmış (Berat'ın #51 notu). Kilit beklenirken mentör hesabını kapatırsa kural güncel durumla değerlendirilir.
- Bitişin üzerinden **24 saat** geçmiş (Mert'in #65 notu; Hilal ve Tuğba onayladı). 24 saat dolmadan 409 döner.

Eşzamanlılık (`tests/integration/test_review_rules_postgres.py`): aynı randevuya eşzamanlı ikinci değerlendirme UNIQUE kısıtına çarpmadan 409 "Bu randevu zaten değerlendirildi." alır; değerlendirmeyle yarışan öğrenci hesap kapatması 401 ile sonuçlanır ve kayıt oluşmaz.

## 19. Randevu Mesajları (Faz 5)

Uygulama: `routers/messages.py`, `services/message.py` (Yusuf). Engelleme modülü 21. bölümde tanımlıdır; mesaj gönderiminde `app.services.block.ensure_not_blocked()` çağrılır.

Kurallar (Faz 5 kararı: mesajlaşma randevu onaylandıktan sonra açılır):

| Randevu durumu | Okuma | Yeni mesaj |
|---|---|---|
| `pending` | Açık (henüz mesaj yoktur) | Kapalı, 409 |
| `approved` | Açık | Açık |
| `rejected`, `cancelled`, `completed` | Açık (eski mesajlar) | Kapalı, 409 |

- Yalnızca randevunun mentörü ve öğrencisi mesajları görebilir ve gönderebilir; diğer kullanıcılar ve olmayan randevu için 404 (randevunun var olduğu sızdırılmaz).
- Gönderme izni randevu nesnesindeki `allowed_actions` içinde `message` ile gelir (§18); frontend kuralı ayrıca tekrarlamaz.
- Taraflardan biri diğerini engellediyse yeni mesaj gönderilemez (403, "Bu kullanıcıyla yeni randevu veya mesaj oluşturulamaz."). Eski mesajlar okunabilir.
- Mesajda karşı tarafa `new_message` bildirimi ("<Ad Soyad> size mesaj gönderdi.") aynı transaction içinde oluşturulur; gönderene bildirim gitmez. Alıcının aynı randevu için okunmamış bir `new_message` bildirimi varsa yenisi eklenmez (art arda gelen mesajlar tek bildirimde birikir); bildirim okununca sonraki mesaj yeni bildirim üretir.
- Hız sınırı (QR-10): kullanıcı başına 60 saniyede en fazla 20 mesaj; aşılırsa 429 ve `Retry-After` başlığı. Sınır kullanıcıya özeldir, karşı taraf yazmaya devam edebilir.
- Gövde düz metin olarak saklanır ve olduğu gibi döner; HTML kaçışlama arayüzün işidir (QR-11).
- Eşzamanlılık: gönderme, durum geçişleriyle aynı kilitleri aynı sırada alır (slot → kullanıcılar → randevu) ve kuralları kilitten sonra güncel satırla kontrol eder. Kilit beklenirken randevu iptal edilirse 409, engellenirse 403, gönderenin hesabı kapatılırsa 401 döner (`tests/integration/test_messages_postgres.py`).

### Mesaj nesnesi

```json
{
  "id": 101,
  "appointment_id": 15,
  "sender": { "id": 12, "full_name": "Mehmet Kaya" },
  "body": "Merhaba, türev sorularını yanımda getireceğim.",
  "is_mine": true,
  "created_at": "2026-12-09T10:05:00Z"
}
```

### GET /appointments/{appointment_id}/messages?limit=50&offset=0

Mesajları eskiden yeniye listeler (`created_at ASC, id ASC`).

- `limit`: 1-100, varsayılan 50. `offset`: en az 0.

Başarılı yanıt: HTTP 200 OK

```json
{
  "items": [ { "id": 101, "...": "mesaj nesnesi" } ],
  "limit": 50,
  "offset": 0,
  "has_more": false
}
```

### POST /appointments/{appointment_id}/messages

İstek gövdesi:

```json
{
  "body": "Merhaba, türev sorularını yanımda getireceğim."
}
```

- `body`: Baştaki ve sondaki boşluklar silindikten sonra 1-2000 karakter.

Başarılı yanıt: HTTP 201 Created, mesaj nesnesi.

Hatalar:

| Kod | Durum | `detail` |
|---|---|---|
| 401 | Token yok/geçersiz veya hesap kapatılmış | "Geçersiz veya eksik kimlik bilgisi." |
| 403 | Taraflar arasında engel var | "Bu kullanıcıyla yeni randevu veya mesaj oluşturulamaz." |
| 404 | Randevu yok veya kullanıcı taraf değil | "Randevu bulunamadı." |
| 409 | Randevu `approved` değil | "Mesajlaşma yalnızca onaylanmış randevularda açıktır." |
| 429 | 60 saniyede 20'den fazla mesaj | "Çok hızlı mesaj gönderiyorsunuz. Lütfen biraz bekleyip tekrar deneyin." |
| 422 | Boş, yalnız boşluk, 2000 karakterden uzun veya fazladan alan içeren gövde | Doğrulama hata listesi |

## 20. Mentör Uygunluk Takvimi API Sözleşmesi

Bu bölüm, mentörlerin kendi uygunluk saatlerini yönetmesini sağlayan slot API'sini tanımlar.

Tüm endpoint'ler JWT kimlik doğrulaması gerektirir. Yalnızca e-posta adresi doğrulanmış ve mentör profili bulunan kullanıcılar bu işlemleri gerçekleştirebilir. Kullanıcı kimliği token üzerinden belirlenir; istemciden mentor_user_id alınmaz.

### GET /availability-slots

Giriş yapan mentörün uygunluk aralıklarını listeler.

İsteğe bağlı sorgu parametresi:

- include_inactive: Boolean, varsayılan false. true gönderilirse pasif aralıklar da listelenir.
- Kullanıcının mentör profili yoksa HTTP 404 döndürülür; boş liste dönülmez.

Başarılı yanıt: HTTP 200 OK

Yanıt, uygunluk aralıklarından oluşan JSON dizisidir:

```json
[
  {
    "id": 1,
    "mentor_user_id": 10,
    "starts_at": "2027-01-10T09:00:00Z",
    "ends_at": "2027-01-10T10:00:00Z",
    "is_active": true,
    "created_at": "2026-12-09T10:00:00Z",
    "updated_at": "2026-12-09T10:00:00Z"
  }
]
```

### POST /availability-slots

Giriş yapan mentör için yeni bir uygunluk aralığı oluşturur.

İstek gövdesi:

```json
{
  "starts_at": "2027-01-10T09:00:00Z",
  "ends_at": "2027-01-10T10:00:00Z"
}
```

Başarılı yanıt: HTTP 201 Created

Doğrulama kuralları:

- starts_at ve ends_at saat dilimi bilgisi içermelidir.
- ends_at, starts_at değerinden sonra olmalıdır.
- Başlangıç zamanı gelecekte olmalıdır.
- Aynı mentörün aktif uygunluk aralıklarıyla çakışmamalıdır.
- Kullanıcının mentör profili bulunmalıdır.

### PATCH /availability-slots/{slot_id}

Giriş yapan mentörün kendi uygunluk aralığının tarih veya saat bilgilerini günceller.

Başarılı yanıt: HTTP 200 OK

Doğrulama kuralları:

- slot_id pozitif bir tam sayı olmalıdır.
- En az bir güncelleme alanı gönderilmelidir.
- Tarih ve saat alanları boş olamaz ve saat dilimi içermelidir.
- Bitiş zamanı başlangıç zamanından sonra olmalıdır.
- Başlangıç zamanı gelecekte olmalıdır.
- Başka bir aktif uygunluk aralığıyla çakışmamalıdır.
- Randevu geçmişi bulunan uygunluk aralığının zamanı değiştirilemez.
- Pasif uygunluk aralıklarının zamanı, randevu geçmişi bulunmaması koşuluyla güncellenebilir. Pasif aralıklar için aktif aralıklarla çakışma kontrolü yapılmaz.
- Kullanıcı yalnızca kendi uygunluk aralığını güncelleyebilir.

### PATCH /availability-slots/{slot_id}/deactivate

Giriş yapan mentörün kendi uygunluk aralığını pasifleştirir.

İstek gövdesi yoktur.

Başarılı yanıt: HTTP 200 OK

Doğrulama kuralları:

- slot_id pozitif bir tam sayı olmalıdır.
- Kullanıcı yalnızca kendi uygunluk aralığını pasifleştirebilir.
- Bekleyen veya onaylanmış randevusu bulunan aralık pasifleştirilemez.
- Tamamlanmış randevular geçmiş kaydı olarak korunur ve ilgili slotun yeniden rezerve edilmesini engeller. Ancak tamamlanmış randevu, slotun pasifleştirilmesine engel değildir.
- Zaten pasif olan aralık tekrar pasifleştirildiğinde mevcut kayıt döndürülür.
- Randevu geçmişi bulunan uygunluk aralığı silinmez.

### Ortak hata durumları

| HTTP kodu | Açıklama |
|---|---|
| 401 | Eksik veya geçersiz kimlik doğrulama token'ı |
| 403 | E-posta doğrulaması tamamlanmamış kullanıcı |
| 404 | Mentör profili veya kullanıcıya ait uygunluk aralığı bulunamadı |
| 409 | Saat çakışması veya randevu nedeniyle işlemin yapılamaması |
| 422 | Geçersiz tarih, saat, parametre veya istek gövdesi |

Tüm kullanıcıya gösterilen hata mesajları Türkçe olmalıdır.

## 21. Engelleme (Faz 4)

Sorumlu: Mert. Uygulama: `app/services/block.py`, `app/routers/blocks.py`.

Randevu ekranındaki "Engelle" butonu içindir. Kullanıcı yalnızca randevu yaptığı (veya talep aldığı) bir kişiyi engelleyebilir. Engellenecek kişinin kimliği istemciden alınmaz; randevunun karşı tarafı sunucuda bulunur. Böylece rastgele kullanıcı kimlikleri denenerek kullanıcı varlığı öğrenilemez.

Kurallar:

- Engelleme çift yönlü uygulanır: taraflardan biri diğerini engellediyse aralarında yeni randevu talebi (18. bölüm), bekleyen talebin onayı (18. bölüm) ve yeni mesaj (19. bölüm) yapılamaz (403). Bekleyen talep yine reddedilebilir veya iptal edilebilir.
- Kontrol, iki tarafın kullanıcı satırları kilitlendikten sonra yapılır; `POST /blocks` da aynı satırları aynı sırayla kilitler. Böylece eşzamanlı talep/onay ile engelleme arasında kontrol kaçmaz.
- 403 metni iki yön için aynıdır; kullanıcı kimin kimi engellediğini öğrenemez.
- Mevcut randevular otomatik iptal edilmez; taraflar 18. bölümdeki kurallarla iptal edebilir. Onaylanmış randevu onaylı kalır.
- Engellenen kişiye bildirim gönderilmez.
- Engeli yalnızca engelleyen kaldırabilir.
- Kullanıcının engellediği mentör aramada (13. bölüm) ve boş saatlerde (18. bölüm) gösterilmez; öğrenci saat seçip son adımda 403 almaz. Ters yön filtrelenmez: kullanıcıyı engellemiş mentör görünmeye devam eder ve talep 403 alır, böylece kimin engellediği arama sonucundan anlaşılmaz.
- Diğer modüller kontrol için `ensure_not_blocked(db, user_a_id, user_b_id)` fonksiyonunu çağırır.

Tüm uç noktalar `get_verified_user` ister: token yoksa veya geçersizse 401, hesap doğrulanmamışsa 403.

### POST /blocks

İstek gövdesi:

```json
{ "appointment_id": 15 }
```

Başarılı yanıt: HTTP 201 Created

```json
{
  "user": { "id": 7, "full_name": "Ayşe Yılmaz" },
  "created_at": "2026-12-09T15:00:00Z"
}
```

| Kod | Durum | `detail` |
|---|---|---|
| 404 | Randevu yok veya kullanıcı taraf değil | "Randevu bulunamadı." |
| 409 | Kişi zaten engellenmiş | "Bu kullanıcı zaten engellenmiş." |
| 422 | Geçersiz gövde (ör. `user_id` gibi fazladan alan gönderilmesi) | Doğrulama hata listesi |

### GET /blocks

Kullanıcının engellediği kişileri yeniden eskiye listeler.

```json
{ "items": [ { "user": { "id": 7, "full_name": "Ayşe Yılmaz" }, "created_at": "2026-12-09T15:00:00Z" } ] }
```

### DELETE /blocks/{user_id}

Engeli kaldırır. `user_id`, `GET /blocks` yanıtındaki `user.id` değeridir.

Başarılı yanıt: HTTP 204 No Content. Kullanıcının böyle bir engeli yoksa 404 "Engelleme bulunamadı.".

## 22. Şikâyet (Faz 4)

Sorumlu: Mert. Uygulama: `app/services/complaint.py`, `app/routers/complaints.py`.

Randevu ekranındaki "Şikâyet et" butonu içindir. Faz 2 kararı: şikâyet seans bitmeden açılabilir, otomatik ceza üretmez, admin gerekçeli karar verir. Şikâyet `open` durumunda kaydedilir; admin incelemesi ve kararı §24'tedir.

Kurallar:

- Yalnızca randevunun mentörü veya öğrencisi şikâyet açabilir; şikâyet edilen kişi randevunun karşı tarafıdır ve sunucuda bulunur.
- Randevu durumundan bağımsızdır (`pending`, `approved`, `rejected`, `cancelled`, `completed`).
- Bir kullanıcı aynı randevu için tek şikâyet açabilir.
- Şikâyet edilen kişiye bildirim gönderilmez ve kişi şikâyeti göremez.
- `status` istemciden alınmaz.
- Açıklama düz metin olarak saklanır; frontend bunu HTML olarak değil metin olarak göstermelidir (QR-11).

### POST /appointments/{appointment_id}/complaints

İstek gövdesi:

```json
{
  "category": "harassment",
  "description": "Mesajlarda hakaret içeren ifadeler kullandı."
}
```

- `category`: `harassment` (taciz/hakaret), `inappropriate_content` (uygunsuz içerik), `no_show` (seansa gelmedi), `spam`, `other`.
- `description`: Baştaki ve sondaki boşluklar silindikten sonra 10-2000 karakter.

Başarılı yanıt: HTTP 201 Created

```json
{
  "id": 3,
  "appointment_id": 15,
  "reported_user": { "id": 7, "full_name": "Ayşe Yılmaz" },
  "category": "harassment",
  "description": "Mesajlarda hakaret içeren ifadeler kullandı.",
  "status": "open",
  "created_at": "2026-12-09T15:05:00Z"
}
```

| Kod | Durum | `detail` |
|---|---|---|
| 404 | Randevu yok veya kullanıcı taraf değil | "Randevu bulunamadı." |
| 409 | Aynı randevu için zaten şikâyet açılmış | "Bu randevu için zaten şikâyet oluşturdunuz." |
| 422 | Geçersiz kategori, açıklama uzunluğu veya fazladan alan | Doğrulama hata listesi |

### GET /complaints

Kullanıcının açtığı şikâyetleri yeniden eskiye listeler: `{ "items": [ şikâyet nesnesi, ... ] }`. Kullanıcı hakkında açılan şikâyetler bu listede yer almaz.

---

## 23. Hesap Yönetimi (Faz 5)

Üç uç da `Authorization: Bearer <token>` ister; e-posta doğrulaması gerekmez.

### PATCH /auth/me

Ad soyadı günceller. E-posta bu uçtan değiştirilemez.

İstek: `{ "full_name": "Ayşe Demir" }` (2–100 karakter, fazla boşluklar temizlenir; yalnızca harf, boşluk, tire ve kesme işareti kabul edilir, rakam ve simge 422 döner. Aynı kural kayıtta da geçerlidir)

Yanıt 200: `GET /auth/me` ile aynı nesne.

| Kod | Durum |
|---|---|
| 401 | Token yok veya geçersiz |
| 422 | Geçersiz ad soyad veya fazladan alan |

### POST /auth/change-password

İstek: `{ "current_password": "...", "new_password": "..." }` (yeni parola 8–128 karakter)

Yanıt 200: `{ "detail": "Parolanız değiştirildi." }`

| Kod | Durum | `detail` |
|---|---|---|
| 400 | Mevcut parola yanlış | "Mevcut parola hatalı." |
| 409 | Yeni parola eskisiyle aynı | "Yeni parola mevcut paroladan farklı olmalıdır." |
| 422 | Parola uzunluğu geçersiz | Doğrulama hata listesi |
| 429 | 15 dakikada 5 hatalı parola denemesi (`Retry-After`) | "Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin." |

Parola değişince `users.password_changed_at` doldurulur; bu andan önce verilmiş tüm token'lar (isteği yapan oturum dahil) sonraki istekte 401 alır. Kullanıcı yeni parolayla tekrar giriş yapar; frontend başarılı değişiklikten sonra oturumu kapatıp giriş sayfasına yönlendirir. Token `iat` saniyeye yuvarlı olduğu için değişiklikle aynı saniyede verilmiş eski bir token geçerli kalabilir (en fazla 1 sn).

### POST /auth/delete-account

Hesabı kapatır. Geri alınamaz.

İstek: `{ "password": "..." }`

Yanıt 200: `{ "detail": "Hesabınız kapatıldı." }`

400 ve 429 durumları parola değiştirme ile aynıdır (deneme sayacı ortaktır).

Hesap kapanınca:

- Ad soyad "Silinmiş kullanıcı" olur, e-posta `silinmis-<id>@silinmis.invalid` ile değiştirilir; aynı e-postayla yeniden kayıt olunabilir.
- Mevcut token'lar 401 alır.
- Kapatma ile eşzamanlı gelen `PATCH /auth/me` ve `POST /auth/change-password` istekleri kullanıcı satırını kilitleyip yeniler; hesap bu sırada kapanmışsa 401 alır ve anonim ad ile rastgele parola özeti ezilmez.
- `POST /auth/delete-account` parolayı kilitlerden önce hızlı doğrular, kullanıcı satırı kilitlenip yenilendikten sonra bir kez daha doğrular: kilit beklerken parola değiştirilmişse eski parolayla kapatma 400 alır ve hesap kapanmaz; hesap bu sırada kapanmışsa 401 alır.
- Mentör profili, verilen dersler ve doğrulama token'ları silinir; uygunluk aralıkları pasifleşir.
- Mentörün bekleyen talepleri `rejected`, diğer bekleyen ve henüz başlamamış onaylı randevular `cancelled` olur; karşı tarafa bildirim gider.
- Geçmiş randevular, mesajlar, bildirimler ve şikâyetler saklanır. Eski bildirim metinlerinde ve kullanıcının yazdığı notlarda adı geçebilir.

Veri saklama gerekçesi (QR-09, KVKK): mesajlar şikâyet delilidir ve karşı tarafın randevu geçmişinin parçasıdır, bu yüzden silinmez. Ad ve e-posta anonimleştirilir; ancak kullanıcının yazdığı metinler (mesaj, şikâyet açıklaması, randevu notu) ve eski bildirim metinleri kişisel bilgi içerebileceği için kayıtların kişiyi tanımlamadığı kesin olarak söylenemez. Saklama süresi ve silme politikası KVKK açısından ayrıca değerlendirilmelidir.

Kabul edilen riskler (güvenlik incelemesi, Mert):

- ~~Parola değişince eski token'lar 30 dk geçerli kalır.~~ Kapatıldı (token iptali PR'ı): `get_current_user`, token `iat` değeri `password_changed_at`'ten eskiyse 401 döner. Kalan pencere en fazla 1 saniyedir (`iat` saniye çözünürlüklü).
- Mentör hesabını kapatınca başlangıç saati geçmiş `approved` randevular olduğu gibi kalır. Randevunun bitiş zamanı da geçmişse öğrenci, Faz 5 değerlendirme kuralı kapsamında değerlendirme oluşturabilir. Randevunun bitiş zamanı henüz geçmemişse değerlendirme yapılamaz.
- Hesabını kapatan kullanıcı aynı e-postayla yeniden kayıt olunca yeni kullanıcı ID'si alır; ona konan engeller ve hakkındaki şikâyet geçmişi yeni hesaba geçmez. Admin'in ceza yetkisi olmadığı için risk düşüktür. Kalıcı yasak gelirse e-postanın tuzlu özeti saklanmalı ve KVKK ile tartılmalıdır.

---

## 24. Admin: Şikâyet Kararı ve İstatistikler (Faz 5)

Sorumlu: Mert. Uygulama: `app/services/admin.py`, `app/routers/admin.py`. Yetki: `get_admin_user` (UC-7, QR-02).

Kurallar:

- Tüm uçlar giriş, doğrulanmış e-posta ve `is_admin = true` ister. Giriş yoksa 401, doğrulanmamış veya admin değilse 403 ("Bu işlem için yönetici yetkisi gerekir.").
- `is_admin` API'den atanmaz; sunucuda `python -m scripts.make_admin <e-posta>` ile yalnızca doğrulanmış ve kapatılmamış hesaba verilir.
- Faz 2 kararı: şikâyet otomatik ceza üretmez. Admin `resolved` (haklı bulundu) veya `dismissed` (reddedildi) kararını gerekçesiyle verir. Karar; kim verdi, gerekçe ve zamanla birlikte şikâyet kaydında denetim izi (audit log) olarak saklanır ve sonradan değiştirilemez.
- Admin, raporlayan veya şikâyet edilen taraf olduğu şikâyete karar veremez.
- Şikâyeti açan kullanıcı `GET /complaints` ile yalnızca yeni durumu görür; gerekçe ve admin bilgisi ona gösterilmez. Karar için bildirim gönderilmez.

### GET /admin/complaints

Sorgu parametreleri: `status` (`open` varsayılan, `resolved`, `dismissed`), `limit` (1-50, varsayılan 20), `offset` (varsayılan 0). Sıralama eskiden yeniye (inceleme kuyruğu).

```json
{
  "items": [
    {
      "id": 3,
      "appointment_id": 15,
      "reporter": { "id": 9, "full_name": "Mehmet Kaya" },
      "reported_user": { "id": 7, "full_name": "Ayşe Yılmaz" },
      "category": "harassment",
      "description": "Mesajlarda hakaret içeren ifadeler kullandı.",
      "status": "open",
      "created_at": "2026-12-09T15:05:00Z",
      "decision": null
    }
  ],
  "limit": 20,
  "offset": 0,
  "has_more": false
}
```

Karar verilmiş şikâyette `decision`: `{ "decided_by": { "id": 1, "full_name": "Yönetici" }, "reason": "...", "decided_at": "..." }`.

### GET /admin/complaints/{complaint_id}/messages

Şikâyetin bağlı olduğu randevudaki mesajlar; admin gerekçeli kararı kanıta dayanarak verir. Admin yalnızca şikâyet açılmış randevunun mesajlarını okuyabilir, başka randevuya erişim yoktur (QR-09). Karar verildikten sonra da okunabilir (denetim).

Sorgu parametreleri: `limit` (1-100, varsayılan 50), `offset` (varsayılan 0). Sıralama eskiden yeniye.

```json
{
  "items": [
    {
      "id": 41,
      "sender": { "id": 7, "full_name": "Ayşe Yılmaz" },
      "body": "Mesaj metni",
      "created_at": "2026-12-09T14:50:00Z"
    }
  ],
  "limit": 50,
  "offset": 0,
  "has_more": false
}
```

`body` düz metindir; istemci HTML olarak işlemez (QR-11). Şikâyet yoksa 404 ("Şikâyet bulunamadı."), geçersiz sayfalama 422.

### POST /admin/complaints/{complaint_id}/decision

```json
{ "status": "resolved", "reason": "Mesaj kayıtları incelendi, hakaret doğrulandı." }
```

- `reason`: baştaki ve sondaki boşluklar silindikten sonra 10-2000 karakter, düz metin (QR-11).

Başarılı yanıt: HTTP 200, güncel şikâyet nesnesi (yukarıdaki biçim).

| Kod | Durum | `detail` |
|---|---|---|
| 403 | Admin şikâyetin tarafı | "Taraf olduğunuz şikâyete karar veremezsiniz." |
| 404 | Şikâyet yok | "Şikâyet bulunamadı." |
| 409 | Karar zaten verilmiş | "Bu şikâyet için zaten karar verilmiş." |
| 422 | Geçersiz durum, gerekçe uzunluğu veya fazladan alan | Doğrulama hata listesi |

### GET /admin/stats

```json
{
  "users": { "total": 42, "verified": 38, "mentors": 11 },
  "appointments": { "pending": 4, "approved": 6, "rejected": 2, "cancelled": 3, "completed": 20 },
  "complaints": { "open": 1, "resolved": 2, "dismissed": 1 }
}
```

Hiç kaydı olmayan durumlar 0 olarak döner. Kullanıcı sayılarına kapatılmış hesaplar (`deleted_at` dolu, §23) katılmaz.

---

## 25. Puanlama ve Yorum (Faz 5)

Sorumlular: Tuğba (veri modeli ve migration), Hilal (değerlendirme API'si ve testler), Yusuf (puan ortalaması ve arama puan filtresi), Berat (arayüz).

Kurallar:
- Yalnızca randevunun öğrenci tarafındaki kullanıcısı değerlendirme yapabilir; mentör öğrenciyi değerlendiremez.
- Randevu `completed` durumundaysa veya (`approved` + bitiş saati geçmiş + (mentör hesabı kapatılmış veya bitiş saatinin üzerinden 24 saat geçmiş)) değerlendirme yapılabilir (§18 ile uyumlu).
- Puan tam sayı (`int`) olarak `1` ile `5` arasında olmalıdır (`0`, `6` ve ondalıklı puanlar `422` ile reddedilir).
- Her randevu için en fazla bir değerlendirme oluşturulabilir (ikinci deneme `409 Conflict`). Gönderilen değerlendirme düzenlenemez ve silinemez.
- Yorum isteğe bağlıdır (`null` gönderilebilir). Gönderilirse boşluklar temizlendikten sonra `1-1000` karakter olmalıdır; boş veya yalnızca boşluklardan oluşan string `422` ile reddedilir.
- Değerlendirme yapan öğrencinin adı ve kimlik bilgisi herkese açık listelerde gösterilmez.
- Gizlilik (#66 ve #67 kararı): Tekil puanların mentör tarafından seans günüyle eşleştirilmesini önlemek amacıyla yorum listesinde tekil `rating` alanı döndürülmez; tarih gün/saat yerine ay bazında (`YYYY-MM`) döner; kayıtlar ay bazında en yeniden eskiye, ay içinde ise kronolojik sıra sızmaması için `comment` artan sırayla (eşit yorumlarda sayfalama kararlılığı için `id` artan sırayla) döner ve mentörün toplam değerlendirme sayısı üçün altındaysa liste boş (`[]`) döner.
- Öğrenci hesabını kapattığında sayısal puan mentörün ortalamasında kalır, yorum metni (`comment`) `null` yapılır ve yorum listesinde artık görünmez.
- Kabul edilen gizlilik riski: Yorum metninin içeriği dolaylı olarak öğrenciyi ele verebilir; bu risk dokümante edilmiş olup teknik olarak yalnızca sayısal puan ve tarih granülaritesi gizlenmiştir.

### Mevcut Uçlara Eklenen Alanlar
- `GET /appointments` ve `GET /appointments/{appointment_id}`: `my_rating` (`int | null`, `1-5` veya `null`) ve değerlendirme uygunsa `allowed_actions` listesinde `"review"` aksiyonu.
- `GET /mentors/{mentor_id}`, `GET /mentors/search` ve `min_rating` filtresi: `average_rating`, `review_count` ve `min_rating` kuralları için bkz. §13.1.

### POST /appointments/{appointment_id}/reviews
- Yetki: Doğrulanmış kullanıcı (`get_verified_user`).
- İstek: `{"rating": 5, "comment": "..."}` (`comment` isteğe bağlı, max 1000 karakter).
- Başarılı yanıt (`201 Created`): `{"id": 1, "appointment_id": 12, "rating": 5, "comment": "...", "created_at": "2026-12-13T18:30:00Z"}`.
- Hatalar: `401` (kimlik doğrulama yok), `403` (doğrulanmamış veya randevunun mentörü değerlendirme yapmaya çalışıyor), `404` (randevu yok veya kullanıcı randevunun tarafı değil), `409` (randevu uygun durumda değil veya zaten değerlendirilmiş), `422` (geçersiz puan/yorum veya fazladan alan).

### GET /mentors/{mentor_id}/reviews
- Yetki: Doğrulanmış kullanıcı (`get_verified_user`).
- Sorgu parametreleri: `limit` (varsayılan `20`, `1-100`), `offset` (varsayılan `0`, `>= 0`).
- Başarılı yanıt (`200 OK`): `{"items": [{"comment": "...", "created_at": "2026-12"}], "limit": 20, "offset": 0, "has_more": false}`. Mentörün toplam değerlendirme sayısı `3`'ten azsa `items: []` döner; listede yalnızca yorum metni (`comment`) olan kayıtlar yer alır ve tekil `rating` dönmez.
- Hatalar: `401` (kimlik doğrulama yok), `403` (doğrulanmamış hesap), `404` (mentör yok), `422` (geçersiz sayfalama).
