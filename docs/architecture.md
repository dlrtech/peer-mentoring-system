
# Akran Mentörlük Sistemi - Sistem Mimarisi

## 1. Genel Mimari

Akran Mentörlük Sistemi, üniversite öğrencilerinin ders bazlı
mentörlük almasını ve vermesini sağlayan web tabanlı bir uygulamadır.

Sistem üç temel katmandan oluşur:

- Frontend: React ve Vite
- Backend: Python 3.12 ve FastAPI
- Veritabanı: PostgreSQL

Backend tarafında SQLAlchemy ORM, Alembic migration yönetimi
ve Pytest test altyapısı kullanılmaktadır.

## 2. Kullanıcı Modeli

Bir öğrenci aynı kullanıcı hesabıyla hem mentörlük yapabilir
hem de mentörlük alabilir.

Mentör ve mentee için ayrı kullanıcı tabloları bulunmaz.
Mentörlük yapmak isteyen kullanıcı bir mentör profili oluşturur.

### users

| Alan | Veri tipi | Kısıt |
|---|---|---|
| id | Integer | Primary Key |
| full_name | String(150) | NOT NULL |
| email | String(255) | UNIQUE, NOT NULL |
| password_hash | String(255) | NOT NULL |
| is_verified | Boolean | NOT NULL, Default: false |
| is_admin | Boolean | NOT NULL, Default: false |
| created_at | DateTime | NOT NULL |
| deleted_at | DateTime | Nullable (Faz 5: hesap kapatma işareti) |

Hesap kapatılınca satır silinmez; kişisel veriler anonimleştirilir ve `deleted_at`
doldurulur (bkz. Bölüm 18).

### mentor_profiles

| Alan | Veri tipi | Kısıt |
|---|---|---|
| id | Integer | Primary Key |
| user_id | Integer | Foreign Key, UNIQUE, NOT NULL |
| bio | Text | NOT NULL |
| department | String(150) | NOT NULL |
| created_at | DateTime | NOT NULL |

## 3. Ders Modeli

### courses

| Alan | Veri tipi | Kısıt |
|---|---|---|
| id | Integer | Primary Key |
| code | String(20) | UNIQUE, NOT NULL |
| name | String(150) | NOT NULL |
| description | Text | Nullable |

### Ders Benzersizliği Kararı

Derslerin benzersizliği ders adı yerine ders kodu üzerinden
sağlanmaktadır.

Üniversitenin gerçek ders kataloğunda aynı isimli fakat farklı
kodlara sahip dersler bulunabilmektedir.

Bu nedenle:

- code alanı benzersiz ve zorunludur.
- name alanı zorunludur ancak benzersiz değildir.
- description alanı isteğe bağlıdır.
- Ders ilişkileri id alanı üzerinden kurulur.
- Ders seçimlerinde yalnızca ders adı kullanılmamalıdır.
- Frontend ekranlarında ders kodu ve ders adı birlikte gösterilebilir.

Bu karar, Faz 3 planındaki courses.name UNIQUE yaklaşımının
gerçek ders kataloğuna uygun olarak güncellenmesidir.

### mentor_courses

| Alan | Veri tipi | Kısıt |
|---|---|---|
| id | Integer | Primary Key |
| mentor_id | Integer | Foreign Key, NOT NULL |
| course_id | Integer | Foreign Key, NOT NULL |
| letter_grade | String(2) | Nullable; AA, BA, BB, CB, CC (CHECK) |

mentor_id ve course_id alanlarının birleşimi benzersizdir.

Böylece aynı mentör aynı dersi birden fazla kez ekleyemez.

## 4. Veritabanı İlişkileri

- users ve mentor_profiles: Bire sıfır veya bir (1 - 0..1)
- mentor_profiles ve mentor_courses: Bire çok (1 - N)
- courses ve mentor_courses: Bire çok (1 - N)

Mentör profilleri ve dersler arasında mentor_courses tablosu
aracılığıyla çoka çok ilişki kurulur.

Faz 4 ve Faz 5 tablolarının ilişkileri Bölüm 13-19'da verilmiştir.

## 5. Migration ve Seed Yönetimi

Veritabanı şeması Alembic ile yönetilmektedir.

Başlangıç migration sürümü: 64c9b382985b

Ders kodu başlangıç migration'ına dahil edilmiştir.

Migration zinciri tek head olmalıdır. Güncel sıra Bölüm 20'dedir.

Ders kataloğu scripts.seed_courses modülü ile yüklenmektedir.
Seed işlemi tekrar çalıştırıldığında aynı ders koduna sahip
kayıtlar yeniden oluşturulmaz.

## 6. Güvenlik Mimarisi

Güvenlik modülünde kullanılan bileşenler:

- Argon2id ile parola hashleme
- JWT ile kimlik doğrulama
- Authorization Bearer başlığı ile token iletimi
- Ortam değişkenleri üzerinden gizli anahtar yönetimi
- Veritabanı üzerinden kullanıcı doğrulama ve yetki kontrolü

Faz 4 ve Faz 5 ile eklenenler:

- `get_current_user` her istekte kullanıcıyı DB'den okur; kapatılmış hesabın (`deleted_at`)
  ve parola değişiminden (`password_changed_at`) önce verilmiş token'ın süresi dolmamış olsa da
  401 alır. Token'da `exp`, `sub` ve `iat` zorunludur.
- `get_verified_user` doğrulanmamış kullanıcıya 403 döner; `is_admin` istemciden verilemez.
- Parola kontrolü yapan hassas uçlarda kullanıcı başına deneme sınırı (15 dakikada 5)
  Argon2'den önce uygulanır.
- E-posta doğrulama token'ı yalnızca SHA-256 özetiyle saklanır (Bölüm 14).

Gerçek parolalar ve gizli anahtarlar kaynak kodda tutulmamalıdır.

Her geliştirici kendi yerel PostgreSQL veritabanını ve
.env dosyasını kullanmalıdır.

## 7. API ve Frontend Uyumluluğu

Frontend ve backend arasındaki veri alışverişi JSON formatında
gerçekleştirilir.

API sözleşmeleri api-contract.md dosyasında tanımlanır.

Ders seçimi, mentör profili ve mentör arama işlemlerinde ortak
ders modeli kullanılmalıdır.

## 8. Kalite ve Test

Altyapı doğrulama süreçleri:

- Birim testleri
- Entegrasyon testleri
- Migration upgrade ve downgrade testleri
- Migration ve ORM model uyumluluğu
- Seed tekrar çalıştırılabilirlik kontrolü
- Bağımsız kod incelemesi

## 9. Mimari Alternatifler ve Mimari Karar

| Mimari | Avantajlar | Dezavantajlar |
|---|---|---|
| Basit monolit | Hızlı geliştirme, kolay kurulum | Modüller arasında yüksek bağımlılık riski |
| Modüler monolit | Modüler geliştirme, test edilebilirlik, kolay entegrasyon | Modül sınırlarının korunması gerekir |
| Mikroservis | Bağımsız dağıtım ve ölçeklendirme | Yüksek altyapı, iletişim ve entegrasyon maliyeti |

### Seçilen Mimari: Modüler Monolit

Akran Mentörlük Sistemi için modüler monolit mimarisi kullanılmaktadır.

Bu mimarinin tercih edilme nedenleri:

- Yedi kişilik geliştirme ekibine uygun olması.
- Kısa geliştirme süresinde entegrasyonu kolaylaştırması.
- Modüllerin birbirinden bağımsız geliştirilebilmesi.
- Birim ve entegrasyon testlerini kolaylaştırması.
- Mikroservis mimarisinin ek altyapı maliyetlerini gerektirmemesi.
- Sonraki fazlarda yeni modüllerin eklenmesine uygun olması.

### Katmanlı Backend Yapısı

- Routers: HTTP isteklerinin karşılanması.
- Schemas: Pydantic ile veri doğrulama ve yanıt modelleri.
- Services: İş mantığı ve veritabanı işlemleri.
- Models: SQLAlchemy veritabanı modelleri.
- Security: Kimlik doğrulama, parola güvenliği ve yetkilendirme.
- Database: Veritabanı bağlantısı ve oturum yönetimi.

Frontend, REST/JSON üzerinden FastAPI uygulamasıyla iletişim kurar. Backend, SQLAlchemy aracılığıyla PostgreSQL veritabanına erişir.

## 10. Demo Verisi Yönetimi

Ders kataloğu oluşturma komutu:

`python -m scripts.seed_courses`

Doğrulanmış demo kullanıcılarını oluşturma komutu:

`python -m scripts.seed_demo_users`

Demo kullanıcıları:

- dogrulanmis@ornek.edu.tr
- deniz@ornek.edu.tr

Demo parolaları yerel .env dosyasındaki DEMO_USER_PASSWORD değişkeninden okunur ve Argon2id ile hashlenir.

Her iki seed işlemi tekrar çalıştırılabilir ve mevcut kayıtların mükerrer oluşturulmasını engeller.

Yeni kayıt olan kullanıcılar varsayılan olarak doğrulanmamıştır. Gerçek e-posta doğrulaması Faz 4'te eklenmiştir (Bölüm 14).

## 11. Faz 3 Güvenlik ve Doğrulama Durumu

- Argon2id parola hashleme uygulanmıştır.
- JWT Bearer kimlik doğrulaması uygulanmıştır.
- Korumalı profil ve ders API'lerinde doğrulanmış kullanıcı kontrolü bulunmaktadır.
- Profil sahipliği token üzerinden belirlenmektedir.
- Mükerrer profil ve ders kayıtları engellenmektedir.
- Pydantic ile giriş verileri doğrulanmaktadır.
- SQLAlchemy ORM üzerinden parametreli veritabanı işlemleri gerçekleştirilmektedir.
- CORS, yapılandırılmış frontend adresiyle sınırlandırılmıştır.
- Gerçek ortam ayarları Git tarafından takip edilmemektedir.

## 12. Faz 3 Backend Doğrulama Sonuçları

24 Kasım 2026 tarihinde gerçekleştirilen kontroller:

- Pytest: 56 başarılı test, 1 deprecation uyarısı.
- Pip check: Bağımlılık hatası bulunmamıştır.
- Alembic current: 64c9b382985b (head).
- Alembic check: Yeni migration gereksinimi bulunmamıştır.
- Swagger: Profil oluşturma, profil görüntüleme, ders listeleme ve ders ekleme işlemleri başarılıdır.
- Negatif testler: 401, 403, 404, 409 ve 422 hata senaryoları kontrol edilmiştir.
- Demo kullanıcıları: Seed ve parola doğrulama işlemleri başarılıdır.

Bu sonuçlar PR #11 öncesindeki backend sürümüne aittir. Tüm ekip modülleri birleştirildikten sonra entegrasyon ve regresyon testleri yeniden gerçekleştirilecektir.

## 13. Faz 4-5 Tablolarına Genel Bakış

| Tablo | Amaç | Bölüm |
|---|---|---|
| email_verification_tokens | E-posta doğrulama token'ları | 14 |
| mentor_availability_slots | Mentörün uygunluk aralıkları | 15 |
| appointments | Randevu talepleri ve durumları | 15 |
| appointment_messages | Randevuya bağlı mesajlar | 16 |
| notifications | Uygulama içi bildirimler | 16 |
| user_blocks | Kullanıcı engelleme | 17 |
| complaints | Randevuya bağlı şikâyet | 17 |
| appointment_reviews | Randevu değerlendirmesi (puan ve yorum) | 19 |

İlişkiler:

- users - mentor_availability_slots: 1 - N (`mentor_user_id`, ON DELETE RESTRICT)
- mentor_availability_slots - appointments: 1 - N (`slot_id`, RESTRICT)
- users - appointments: 1 - N (`mentee_user_id`, RESTRICT)
- courses - appointments: 1 - N (`course_id`, RESTRICT)
- appointments - appointment_messages: 1 - N (RESTRICT)
- appointments - appointment_reviews: 1 - 0..1 (`appointment_id` UNIQUE, RESTRICT)
- appointments - notifications: 1 - N (`appointment_id`, SET NULL)
- users - user_blocks: engelleyen ve engellenen (CASCADE)
- appointments - complaints: 1 - N; şikâyet eden ve şikâyet edilen users'a RESTRICT ile bağlıdır

Randevu geçmişini taşıyan tüm yabancı anahtarlar RESTRICT'tir: geçmişi olan kayıt silinemez.
Kullanıcı satırı bu yüzden silinmez, anonimleştirilir (Bölüm 18).

## 14. E-posta Doğrulama (Faz 4)

- Token `secrets.token_urlsafe(32)` ile üretilir; DB'de yalnızca SHA-256 özeti (`token_hash`,
  UNIQUE) tutulur, düz token yalnızca e-postada gider.
- Tek kullanımlıktır (`used_at`) ve süresi `EMAIL_VERIFICATION_EXPIRE_HOURS` ile belirlenir.
- Yeniden gönderme: 60 saniye bekleme ve kullanıcı başına 24 saatte en fazla 5 e-posta
  (kayıttaki dahil). Aşılırsa 429 ve `Retry-After`. Sayım `email_verification_tokens`
  tablosundan yapılır, ayrı sayaç yoktur.
- `/auth/register` e-posta gönderimi başarısız olsa bile 201 döner.
- `EMAIL_BACKEND=console` (varsayılan) bağlantıyı stdout'a basar; `smtp` sertifika doğrulamalı
  STARTTLS kullanır. Canlıda `smtp` zorunludur.
- Doğrulama bağlantısı `{FRONTEND_URL}/verify-email?token=...` biçimindedir.

## 15. Uygunluk Takvimi ve Randevu Motoru (Faz 4)

### mentor_availability_slots

| Alan | Veri tipi | Kısıt |
|---|---|---|
| id | Integer | Primary Key |
| mentor_user_id | Integer | FK users, RESTRICT, NOT NULL |
| starts_at, ends_at | DateTime (tz) | NOT NULL, `ends_at > starts_at` (CHECK) |
| is_active | Boolean | NOT NULL, Default: true |
| created_at, updated_at | DateTime (tz) | NOT NULL |

Aynı mentörün aktif slotları çakışamaz: PostgreSQL'de `tstzrange(starts_at, ends_at, '[)')`
üzerinde GiST exclusion constraint (`ex_mentor_availability_slot_no_overlap`). Uç uca aralıklar
çakışma sayılmaz.

### appointments

| Alan | Veri tipi | Kısıt |
|---|---|---|
| id | Integer | Primary Key |
| slot_id | Integer | FK slot, RESTRICT, NOT NULL |
| mentee_user_id | Integer | FK users, RESTRICT, NOT NULL |
| course_id | Integer | FK courses, RESTRICT, NOT NULL |
| status | String(20) | `pending`, `approved`, `rejected`, `cancelled`, `completed` (CHECK) |
| request_note | Text | Nullable |
| responded_at, cancelled_at, completed_at | DateTime (tz) | Nullable |
| cancelled_by_user_id, completed_by_user_id | Integer | FK users, RESTRICT, Nullable |
| created_at, updated_at | DateTime (tz) | NOT NULL |

### Kararlar

- **Slot tekilliği:** `uq_appointments_slot_active` partial unique index'i `pending`,
  `approved` ve `completed` durumlarını kapsar. `rejected` ve `cancelled` slotu serbest bırakır;
  tamamlanan slot yeniden kullanılamaz.
- **Ders:** `course_id` zorunludur ve seçilen ders mentörün verdiği dersler arasında olmalıdır.
- **Çakışma kontrolü rolden bağımsızdır:** kullanıcının hem öğrenci hem mentör olduğu aktif
  randevular birlikte değerlendirilir. Kendi slotuna veya başlangıcı geçmiş slota talep açılamaz.
- **Eşzamanlılık ve kilit sırası:** talepte önce slot, sonra iki kullanıcı satırı
  `SELECT ... FOR UPDATE` ile kilitlenir; kullanıcı kilitleri kimlik sırasıyla alınır. Onay, ret,
  iptal ve tamamlama da aynı sırayı izler (slot, kullanıcılar, randevu satırı), hesap kapatma
  da (slot, kullanıcılar, randevular). Sıra tutarsız olursa randevuyu önce kilitleyen bir geçiş
  ile kullanıcıyı önce kilitleyen hesap kapatma PostgreSQL'de birbirini bekler (deadlock). Slot doluluğu, çakışma,
  engelleme ve **talep eden hesabın hâlâ aktif olması** kilitlerden sonra kontrol edilir. Son
  savunma partial unique index'tir (IntegrityError 409'a çevrilir). SQLite `FOR UPDATE`
  desteklemediği için bu davranış yalnızca PostgreSQL entegrasyon testlerinde doğrulanır
  (`test_appointments_postgres.py`, `test_account_postgres.py`).
- **Geçişler:** `pending` randevuyu öğrenci iptal eder, mentör onaylar veya reddeder. `approved`
  randevuyu iki taraf da başlangıçtan önce iptal edebilir. Tamamlama yalnızca mentör tarafından,
  bitiş saatinden sonra yapılır. İşlemi yapan ve zamanı saklanır. Otomatik tamamlama ve zaman
  aşımı yoktur. Başlangıcı geçmiş `pending` randevu onaylanamaz.
- Slotu olan kayıtların saati değiştirilemez; slot güncellerken mentör satırı da kilitlenir.

## 16. Mesajlaşma ve Bildirimler (Faz 4)

### appointment_messages

`appointment_id` (FK, RESTRICT), `sender_user_id` (FK users, RESTRICT), `body` (Text,
boş olamaz: `length(trim(body)) > 0`), `created_at`, `read_at`.

Uçlar: `GET` ve `POST /appointments/{appointment_id}/messages` (bkz. `api-contract.md` §19).

- Mesaj yalnızca `approved` randevuda yazılabilir; diğer durumlarda gönderim 409 alır.
- Okuma her durumda açıktır, yalnızca randevunun taraflarına; diğer kullanıcılar 404 alır.
- Gönderimde engel varsa 403 döner. Eski mesajlar engelden sonra da okunabilir.
- Gönderim, durum geçişleriyle aynı kilit sırasını izler (slot, kullanıcılar, randevu); iptal,
  engelleme veya hesap kapatmayla yarışta kontroller kilitten sonraki güncel satırla yapılır.
- Karşı tarafa `new_message` bildirimi gider; aynı randevuda okunmamış mesaj bildirimi varken
  yenisi üretilmez.
- Kullanıcı başına dakikada en fazla 20 mesaj gönderilebilir (429).

### notifications

`recipient_user_id` (RESTRICT), `actor_user_id` (SET NULL), `appointment_id` (SET NULL),
`notification_type`, `message`, `created_at`, `read_at`.

Türler (CHECK): `appointment_requested`, `appointment_approved`, `appointment_rejected`,
`appointment_cancelled`, `appointment_completed`, `new_message`. Bildirimler uygulama içidir;
e-posta ve push kapsam dışıdır. Alıcı bazlı listeleme ve okunmamış sayısı için iki indeks
bulunur (`ix_notifications_recipient_created`, kısmi `ix_notifications_unread`).

## 17. Engelleme ve Şikâyet (Faz 4)

### user_blocks

`blocker_user_id` ve `blocked_user_id` (ikisi de users, CASCADE). Çift benzersizdir
(`uq_user_blocks_pair`) ve kimse kendini engelleyemez (CHECK). Engel, randevu talebinde ve
onayında kilitlerden sonra, mesajlaşmada her gönderimde kontrol edilir (Bölüm 16). Mevcut randevular engelleme ile otomatik
iptal edilmez.

### complaints

`appointment_id`, `reporter_user_id`, `reported_user_id` (hepsi RESTRICT), `category`
(`harassment`, `inappropriate_content`, `no_show`, `spam`, `other`), `description`, `status`
(`open`, `resolved`, `dismissed`), `created_at`. Aynı randevuda aynı kişi bir kez şikâyet
edebilir (`uq_complaints_appointment_reporter`); kişi kendini şikâyet edemez.

Şikâyet otomatik ceza üretmez; admin gerekçeli karar verir (Faz 5, UC-7, `api-contract.md` §24).
Karar şikâyet satırında denetim kaydı olarak kalır: `decided_by_user_id` (users, RESTRICT),
`decision_reason`, `decided_at`. `ck_complaint_decision` açık şikâyette üç alanın da boş,
`resolved`/`dismissed` şikâyette üçünün de dolu olmasını zorunlu tutar. Karar değiştirilemez
(ikinci karar 409); `decide_complaint` satırı `FOR UPDATE` ile kilitler, böylece aynı anda karar
veren iki admin'den ikincisi ilkini ezemez. Admin taraf olduğu şikâyete karar veremez (403).
`is_admin` istemciden verilemez; `python -m scripts.make_admin <e-posta>` ile doğrulanmış ve
kapatılmamış hesaba elle verilir. İstatistiklerde kapatılmış hesaplar sayılmaz.

## 18. Hesap Yönetimi ve Veri Saklama (Faz 5)

Uçlar: `PATCH /auth/me` (ad güncelleme), `POST /auth/change-password`,
`POST /auth/delete-account` (bkz. `api-contract.md` §23).

### Hesap kapatma

Kullanıcı satırı silinmez: randevu, mesaj ve şikâyet kayıtları ona RESTRICT ile bağlıdır ve karşı
tarafın geçmişi korunmalıdır. Tek işlemde şunlar yapılır:

1. Kilitler randevu geçişleriyle aynı sırayla alınır: kapatılan kullanıcının (mentörse) kendi slotları, kullanıcı ve aktif
   randevulardaki karşı tarafların satırları (hepsi kimlik sırasıyla), sonra aktif randevular.
   Karşı tarafların satırı da kilitlenir, çünkü bildirim eklemek o satırda paylaşımlı kilit ister.
   Karşı tarafların kümesi kilitler alınmadan önce kesin bilinemez (bu sırada yeni bir randevu
   commit edilebilir). Kilitler bu yüzden bir SAVEPOINT içinde alınır; kümede eksik kullanıcı
   çıkarsa SAVEPOINT geri alınır (kilitler bırakılır) ve genişleyen kümeyle baştan, yine kimlik
   sırasıyla denenir (en fazla 5 deneme, aşılırsa 409). Sonradan çıkan karşı tarafı randevu
   satırından sonra kilitlemek ortak sırayı bozacağı için bu yol kullanılmaz.
2. Aktif randevular kapatılır (başlamış onaylı randevu gerçekleşmiş sayılır ve değiştirilmez);
   karşı tarafa bildirim gider.
3. Slotlar pasifleştirilir, mentör profili ve verdiği dersler ile doğrulama token'ları silinir.
4. Ad "Silinmiş kullanıcı" olur, e-posta `silinmis-<id>@silinmis.invalid` adresine çevrilir
   (RFC 2606, gerçek adres olamaz), parola rastgele bir değerle değiştirilir, `is_verified` ve
   `is_admin` kapatılır, `deleted_at` doldurulur.

Açık token'lar `get_current_user` içinde `deleted_at` kontrolüyle 401 alır.

### Kabul edilen riskler ve veri saklama gerekçesi (QR-09, KVKK)

- **Mesajlar ve şikâyetler silinmez.** Şikâyet delilidir ve karşı tarafın geçmişidir. Ad ve
  e-posta anonimleştirilir; ancak kullanıcının yazdığı metinler (mesaj, şikâyet açıklaması,
  randevu notu) ve eski bildirim metinleri kişisel bilgi içerebilir. Bu yüzden kayıtların kişiyi
  tanımlamadığı veya KVKK ile tamamen uyumlu olduğu iddia edilmez; saklama süresi ve silme
  politikası ayrıca değerlendirilmelidir (README ve API sözleşmesi §23 ile aynı ifade).
- **Kapat ve yeniden kaydol engelleri sıfırlar.** Aynı e-posta yeni kullanıcı kimliği alır;
  önceki engeller ve şikâyet geçmişi geçmez. Admin'in askı yetkisi olmadığı için risk düşüktür.
  Kalıcı yasak eklenirse e-postanın tuzlu özeti saklanmalı ve KVKK ile tartılmalıdır.
- **Parola değişince eski oturumlar kapanır.** `users.password_changed_at` doldurulur;
  `get_current_user` token `iat` değeri bundan eskiyse 401 döner (ele geçirilmiş oturum da,
  değişikliği yapan oturum da). `iat` saniye çözünürlüklü olduğu için en fazla 1 saniyelik
  pencere kalır; daha sıkı iptal gerekirse token'a sürüm sayacı eklenmelidir.

## 19. Puanlama ve Yorum (Faz 5)

Uçlar: `POST /appointments/{appointment_id}/reviews`, `GET /mentors/{mentor_id}/reviews`
(bkz. `api-contract.md` §25).

### appointment_reviews

| Alan | Veri tipi | Kısıt |
|---|---|---|
| id | Integer | Primary Key |
| appointment_id | Integer | FK appointments, RESTRICT, UNIQUE, NOT NULL |
| rating | Integer | NOT NULL, 1-5 (CHECK) |
| comment | Text | Nullable; doluysa kırpılmış, boş değil, en fazla 1000 karakter (CHECK) |
| created_at | DateTime (tz) | NOT NULL |

Mentör ve öğrenci kimliği ayrıca saklanmaz; randevu ve slot üzerinden bulunur.

### Kararlar

- **Kim, ne zaman:** yalnızca randevunun öğrencisi değerlendirir. Randevu `completed` olmalı ya da
  `approved` kalıp bitmiş olmalı; ikinci durumda mentör hesabını kapatmış veya bitişin üzerinden
  24 saat geçmiş olmalıdır. Kural randevu motorundadır (`load_reviewable`), `allowed_actions`
  içindeki `review` da oradan gelir.
- **Tek değerlendirme:** randevu başına bir kayıt; düzenlenemez ve silinemez (ikinci deneme 409).
- **Ortalama:** mentörün en az 3 değerlendirmesi varsa arama sonucunda 0,5 adımına yuvarlanmış
  ortalama gösterilir; `min_rating` filtresi bu yuvarlanmış değere uygulanır.
- **Gizlilik:** yorum listesi tekil puan ve öğrenci kimliği döndürmez, tarih yalnızca ay
  (`YYYY-MM`, UTC) olarak verilir ve 3'ten az değerlendirmede liste boştur.
- **Hesap kapatma:** öğrencinin puanı ortalamada kalır, yorum metni `null` yapılır.

## 20. Migration Zinciri (Faz 5)

| Sürüm | Açıklama |
|---|---|
| 64c9b382985b | İlk şema |
| a1f3c5d7e9b2 | E-posta doğrulama token'ları |
| 35f6fe910a09 | mentor_courses.letter_grade |
| c25fda5d0eba | Uygunluk slotları |
| 9d534341d1cd | Randevular |
| dd7a1ad17b19 | Randevu mesajları |
| 87ef6a1e1f7b | Bildirimler |
| 498af8accd3a | Engelleme ve şikâyet |
| b7e2c4a91d3f | users.deleted_at (PR #51) |
| e4a8d2c61f07 | Şikâyet kararı alanları (PR #52) |
| c3d9f1a7b5e2 | users.password_changed_at (token iptali) |
| 699662f57299 | Randevu değerlendirmeleri (`appointment_reviews`, head, PR #58) |
