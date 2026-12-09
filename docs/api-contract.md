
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
- 400: `{ "detail": "Invalid or expired verification token" }` (yanlış, süresi dolmuş veya daha önce kullanılmış token)
- 422: token eksik/çok kısa ya da fazladan alan gönderildi.

Token tek kullanımlıdır ve varsayılan 24 saat geçerlidir (`EMAIL_VERIFICATION_EXPIRE_HOURS`). Veritabanında yalnızca SHA-256 özeti saklanır. Frontend doğrulama bağlantısı: `{FRONTEND_URL}/verify-email?token=...`

### POST /auth/resend-verification (Faz 4)

Giriş yapmış ama doğrulanmamış kullanıcıya yeni doğrulama e-postası gönderir. JWT gerekir, gövde yoktur. Yeni token öncekileri geçersiz kılar.

- 200: `{ "detail": "Verification email sent" }`
- 401: oturum yok veya geçersiz.
- 409: `{ "detail": "Email already verified" }`
- 429: `{ "detail": "Please wait before requesting another verification email" }`. İki gönderim arası en az 60 sn; ayrıca kullanıcı başına son 24 saatte en fazla 5 doğrulama e-postası (kayıttaki dahil) gönderilir. `Retry-After` başlığı kalan saniyeyi verir.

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
    ]
  }
]
```

Arama kuralları:

- course_name boş olamaz ve en fazla 100 karakter olabilir.
- Büyük/küçük harf duyarsız kısmi eşleşme yapılır.
- Kullanıcının kendi mentör profili sonuçlara dahil edilmez.
- Doğrulanmamış kullanıcıların profilleri listelenmez.
- Aynı mentör sonuçlarda tekrarlanmaz.
- Sonuç bulunmadığında boş JSON dizisi döndürülür.

Bu bölüm Faz 3 ortak arama sözleşmesini tanımlar. Yusuf'un geliştirmesi tamamlandığında gerçek API yanıtlarıyla uyumluluğu doğrulanacaktır.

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

## 16. Mentör Uygunluk Takvimi API Sözleşmesi

Bu bölüm, mentörlerin kendi uygunluk saatlerini yönetmesini sağlayan slot API'sini tanımlar.

Tüm endpoint'ler JWT kimlik doğrulaması gerektirir. Yalnızca e-posta adresi doğrulanmış ve mentör profili bulunan kullanıcılar bu işlemleri gerçekleştirebilir. Kullanıcı kimliği token üzerinden belirlenir; istemciden mentor_user_id alınmaz.

### GET /availability-slots

Giriş yapan mentörün uygunluk aralıklarını listeler.

İsteğe bağlı sorgu parametresi:

- include_inactive: Boolean, varsayılan false. true gönderilirse pasif aralıklar da listelenir.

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
- Kullanıcı yalnızca kendi uygunluk aralığını güncelleyebilir.

### PATCH /availability-slots/{slot_id}/deactivate

Giriş yapan mentörün kendi uygunluk aralığını pasifleştirir.

İstek gövdesi yoktur.

Başarılı yanıt: HTTP 200 OK

Doğrulama kuralları:

- slot_id pozitif bir tam sayı olmalıdır.
- Kullanıcı yalnızca kendi uygunluk aralığını pasifleştirebilir.
- Bekleyen veya onaylanmış randevusu bulunan aralık pasifleştirilemez.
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
