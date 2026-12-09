# Kalite Raporu: Randevu Motoru ve Bildirimler (Faz 4)

Sorumlu: Yusuf Deligöz · Faz 4, Sistematik Test ve Kalite Güvencesi

## 1. Kapsam

| Dosya | İçerik | PR |
|---|---|---|
| `backend/app/services/appointment.py` | Randevu motoru: talep, onay, red, iptal, tamamlama; çakışma ve kilitler; boş slot kuralı | #35, #37 |
| `backend/app/routers/appointments.py` | Randevu ve boş slot uç noktaları | #35 |
| `backend/app/schemas/appointment.py` | Randevu şemaları | #35 |
| `backend/app/services/notification.py` | Bildirim oluşturma ve bildirim API servisi | #35, #36 |
| `backend/app/routers/notifications.py` | Bildirim uç noktaları | #36 |
| `backend/app/schemas/notification.py` | Bildirim şemaları | #36 |

Sözleşme: `docs/api-contract.md` §16 (bildirimler), §17 (arama saat filtresi), §18 (randevular). Veri modeli: #32 (Tuğba).

Ölçüm ortamı: Python 3.13, radon 6.0.1, pytest 9.2, pytest-cov 7.1, PostgreSQL (Postgres.app); #35, #36 ve #37 develop'a girdikten sonraki hali; Berat'ın #34 inceleme düzeltmeleri dahil (9 Aralık 2026).

## 2. McCabe çevrimsel karmaşıklığı

Komut: `python -m radon cc <dosyalar> -s -a`

### 2.1 İlk ölçüm: kalite kapısı aşıldı

Motorun ilk sürümünde üç fonksiyon ekibin kalite kapısını (yeni fonksiyonlarda CC ≤ 10, `docs/quality/README.md`) aştı. Projenin geri kalan backend kodunda C derecesi yoktur.

| Fonksiyon | CC | Derece | Karmaşıklığın kaynağı |
|---|---|---|---|
| `_rejection` | 14 | C | Rol, durum geçişi ve zaman kurallarının tek fonksiyonda olması |
| `create_appointment` | 14 | C | Slot, mentör, ders, kilit, çakışma ve bildirim adımlarının tek fonksiyonda olması |
| `transition` | 11 | C | Dört işlemin (`approve/reject/cancel/complete`) ayrı `if/elif` bloklarında durum değiştirmesi |

### 2.2 Düzeltme: davranış değiştirmeden bölme

| Önce | Sonra | Yöntem |
|---|---|---|
| `_rejection` (14) | `_rejection` **4**, `_role_problem` 6, `_time_problem` 8 | Kural türlerine göre bölündü: rol (403) → durum geçişi (409) → zaman (409). "Bu işlem yapılabilir mi" kuralı yine tek giriş noktasından (`_rejection`) okunur; hem `allowed_actions` hem PATCH uç noktaları onu kullanır. |
| `create_appointment` (14) | `create_appointment` **2**, `_bookable_slot` 7, `_ensure_course_taught` 2, `_ensure_slot_available` 4, `_ensure_not_started` 2 | Kontroller adımlara ayrıldı; ana fonksiyon yalnız sırayı gösterir: slotu doğrula → dersi doğrula → kilitle → zamanı yeniden kontrol et → doluluk/çakışma → kaydet. |
| `transition` (11) | `transition` **5**, `_load_as_party` 3, `_recheck_approval` 4 | Dört işlemin etkisi (`yeni durum`, `zaman alanı`, `işlemi yapan alanı`, `bildirim`) `TRANSITION_EFFECTS` tablosuna taşındı; `if/elif` zinciri kalktı. |

Davranışın değişmediği şunlarla doğrulandı: 238 birim testi, 17 PostgreSQL entegrasyon testi ve aşağıdaki (§5) mutasyon kontrollerinin bölmeden sonra tekrarlanması.

### 2.3 Son durum

| Dosya | Blok | Ortalama CC | En yüksek | Derece dağılımı |
|---|---|---|---|---|
| `services/appointment.py` | 27 | 3,63 | 8 (`_time_problem`, `parse_statuses`) | A 21 · B 6 · C 0 |
| `routers/appointments.py` | 5 | 1,00 | 1 | A 5 |
| `schemas/appointment.py` | 8 | 1,63 | 4 (`AppointmentCreate`) | A 8 |
| `services/notification.py` | 7 | 1,86 | 3 (`mark_read`) | A 7 |
| `routers/notifications.py` | 4 | 1,00 | 1 | A 4 |
| `schemas/notification.py` | 5 | 1,00 | 1 | A 5 |

**Yorum:**

- **C yok; kalite kapısı (≤ 10) sağlanıyor.** Kalan B'ler kuralın kendisidir: `_time_problem` üç zaman kuralını, `parse_statuses` virgülle ayrılmış durum listesinin doğrulamasını, `_bookable_slot` slot için dört ayrı ön koşulu (var/aktif, mentör doğrulanmış ve profilli, kendi slotu değil, başlamamış) içerir. Bunları daha fazla bölmek okunabilirliği artırmadan dolaylılık ekler.
- **Router'lar 1'dir:** Katmanlı yapı (bkz. `docs/architecture.md`) korunmuştur; bütün kararlar `services/` içindedir. Dört durum geçişi uç noktası tek bir fabrika fonksiyonundan (`_transition_endpoint`) üretilir.
- **CC bu modülde de gerçek riski göstermez:** Motorun en riskli kısmı eşzamanlılıktır ve CC kilitlerin varlığını ya da sırasını ölçmez. Bu yüzden eşzamanlılık ayrıca PostgreSQL testleri ve mutasyon kontrolüyle doğrulanmıştır (§5).

## 3. Bakım yapılabilirlik endeksi (MI)

Komut: `python -m radon mi <dosyalar> -s`

| Dosya | MI | Derece |
|---|---|---|
| `services/appointment.py` | 32,14 (bölme öncesi 30,71) | A |
| `routers/appointments.py` | 100,00 | A |
| `schemas/appointment.py` | 55,51 | A |
| `services/notification.py` | 64,71 | A |
| `routers/notifications.py` | 100,00 | A |
| `schemas/notification.py` | 57,36 | A |

`services/appointment.py`'nin MI değeri modüldeki en düşük değerdir (A için alt sınır 20). Neden dosyanın uzunluğu ve iş kuralı sayısıdır (568 satır, 27 blok). Mesajlaşma (§19) eklendiğinde dosyanın bölünmesi (ör. `services/appointment_rules.py`) değerlendirilmelidir.

## 4. Beyaz kutu testi

### 4.1 Kod kapsamı (SQLite birim testleri)

Komut: `python -m pytest tests/unit/test_appointments_api.py tests/unit/test_notifications_api.py tests/unit/test_search_api.py --cov=app.services.appointment --cov=app.routers.appointments --cov=app.schemas.appointment --cov=app.services.notification --cov=app.routers.notifications --cov=app.schemas.notification --cov-branch --cov-report=term-missing`

| Dosya | Satır | Eksik | Dal | Kısmi dal | Kapsam |
|---|---|---|---|---|---|
| `routers/appointments.py` | 32 | 0 | 2 | 0 | %100 |
| `routers/notifications.py` | 20 | 0 | 0 | 0 | %100 |
| `schemas/appointment.py` | 52 | 0 | 2 | 0 | %100 |
| `schemas/notification.py` | 24 | 0 | 0 | 0 | %100 |
| `services/appointment.py` | 202 | 5 | 78 | 2 | %98 |
| `services/notification.py` | 37 | 1 | 8 | 1 | %96 |
| **Toplam** | **367** | **6** | **90** | **3** | **%98** |

İlk ölçümde toplam kapsam %95 idi. Rapor sırasında bulunan beş gerçek boşluk için test eklendi (§6).

### 4.2 Kalan eksik satırlar

| Satır | Ne | Neden SQLite'ta çalışmıyor | Başka nerede doğrulandı |
|---|---|---|---|
| `appointment.py` 337–340 | `IntegrityError` → 409 (partial unique index'in son savunması) | Slot satırı kilidi doğru çalıştığı sürece bu satıra ulaşılmaz | Kilit kaldırıldığında aynı slot senaryosunu bu index korudu (§5, M1: aynı slot 5/5 geçti) |
| `appointment.py` 451 | Onayda kilitten sonra zaman kuralının yeniden kontrolü | SQLite'ta kilit yok, dolayısıyla kilit beklemesi de yok | PostgreSQL: `test_approve_rechecks_start_time_after_waiting_for_lock` |
| `appointment.py` 454 | Onayda çakışma | API üzerinden oluşamaz: talepte bekleyen talepler de sayıldığı için aynı kişinin çakışan iki bekleyen talebi olamaz | Savunma amaçlı bırakıldı |
| `notification.py` 53 | Saat dilimli tarihin UTC'ye çevrilmesi | SQLite saat dilimi saklamaz | PostgreSQL elle testi: İstanbul 10:00 → `07:00:00Z` (#35) |

## 5. Eşzamanlılık: PostgreSQL entegrasyon testleri ve mutasyon kontrolü

SQLite `SELECT ... FOR UPDATE` desteklemediği için eşzamanlılık birim testleriyle doğrulanamaz. `tests/integration/test_appointments_postgres.py` iki ayrı bağlantıyı iki ayrı thread'de bir `threading.Barrier` ile aynı anda başlatır. Yarışın şansa bağlı kalmaması için her senaryo yeni kullanıcılarla 5 kez tekrarlanır; test verisi commit'lenir ve sonunda silinir.

| Senaryo | Tekrar | Beklenen |
|---|---|---|
| Aynı slota iki öğrenci aynı anda talep | 5 | Biri başarılı, diğeri 409; slotta tek aktif randevu |
| Farklı slotlar, ortak kişi: X'in slotuna Z talep açarken X öğrenci olarak Y'nin çakışan slotuna talep açar (Tuğba'nın sorusu) | 5 | Biri başarılı, diğeri 409; X'in tek aktif randevusu |
| Aynı öğrenci iki mentörün çakışan slotlarına aynı anda talep (çift rezervasyon) | 5 | Biri başarılı, diğeri 409 |
| Onay, kullanıcı kilidini beklerken randevu başlar (Tuğba'nın #35 incelemesi) | 1 | 409, durum `pending` kalır |
| Talep, kullanıcı kilidini beklerken slot başlar | 1 | 409, randevu oluşmaz |

Sonuç: **17/17 geçti.**

**Mutasyon kontrolü:** Testin gerçekten bir şey yakaladığını göstermek için koruma bilerek kaldırılıp testler yeniden çalıştırıldı. Kontrol, fonksiyonlar bölündükten sonra tekrarlandı.

| Mutasyon | Sonuç | Yorum |
|---|---|---|
| **M1:** Talepte kullanıcı kilidi kaldırıldı (`_lock_users`) | **11 başarısız**, 6 geçti | Ortak kişi ve çift rezervasyon senaryolarının hepsi (10/10) düştü: farklı slotlar arasındaki korumayı yalnız kullanıcı kilidi sağlıyor. "Kilit beklerken talep" testi de düştü, çünkü beklemeyi bu kilit oluşturuyor. Aynı slot senaryosu (5/5) geçti: onu ayrıca partial unique index koruyor (katmanlı savunma). |
| **M2:** Kilitten sonraki iki zaman kontrolü kaldırıldı | **2 başarısız** | Kilit beklerken başlamış randevu onaylandı ve başlamış slota talep kabul edildi. |
| Kod geri alındı | 17/17 geçti | |

Berat'ın #34 incelemesinden sonra yapılan değişiklikler yalnız yanıt biçimine dokunduğu (`allowed_actions`, `mentor.mentor_id`) ve kilit/zaman kodunu değiştirmediği için mutasyonlar tekrarlanmadı; 25 entegrasyon testinin tamamı son halde yeniden çalıştırılıp geçti.

## 6. Bulunan hatalar ve düzeltmeler

| Hata | Nasıl bulundu | Kök neden | Düzeltme | Regresyon testi |
|---|---|---|---|---|
| Kilit beklenirken başlangıç saati geçen randevu onaylanabiliyordu | Kod incelemesi (Tuğba, #35) | Zaman kontrolü kullanıcı kilitleri alınmadan önce yapılıyordu | Kilitten sonra güncel saatle yeniden kontrol (`_recheck_approval`) | PostgreSQL testi + M2 |
| Aynı sorun talep tarafında da vardı | Yukarıdaki düzeltme sırasında aynı kalıp arandı | Slotun başlayıp başlamadığı kilitten önce kontrol ediliyordu | Kilitten sonra `_ensure_not_started` | PostgreSQL testi + M2 |
| Üç fonksiyon kalite kapısını aşıyordu (CC 14, 14, 11) | Bu rapor için yapılan McCabe ölçümü | Kural türlerinin ve adımların tek fonksiyonda toplanması | Davranış değiştirmeden bölme (§2.2) | Tüm testler + M1/M2 tekrarı |
| Beş kod yolu test edilmiyordu | Bu rapor için yapılan kapsam ölçümü | Doğrulanmamış/profilsiz mentörün slotu (404), `role=mentee` filtresi, olmayan randevuya işlem (404), `request_note: null`, işlemi yapana bildirim gönderilmemesi | 5 test eklendi | — |
| Yanıt, henüz olmayan bir işlemi (`message`) sunuyordu; `mentor.id` (kullanıcı) ile arama/boş slot yolundaki `mentor_id` (profil) karışıyordu; 409 durumlarının metinleri ve bir çakışma durumu sözleşmede yoktu | Kod incelemesi (Berat, #34'te frontend'i bağlarken) | Yanıt, motor yazılırken sözleşmenin ileri bir sürümüne göre tasarlanmıştı; hata metinleri yalnız kodda duruyordu | `message` §19 gelene kadar dönmüyor; `mentor.mentor_id` eklendi; §18 tablolarına tüm `detail` metinleri yazıldı (288b98d) | `allowed_actions` ve `mentor` beklentileri güncellendi |

**Tasarım sırasında elenen bir senaryo:** İlk eşzamanlılık testinde "çakışan iki bekleyen talebin eşzamanlı onayı" vardı. Bu durumun API üzerinden oluşamayacağı (talepte bekleyen talepler de sayılır) fark edilip senaryo, gerçekte yaşanabilecek "aynı öğrencinin çift rezervasyonu" ile değiştirildi.

## 7. Kara kutu testi

`tests/unit/test_appointments_api.py` (36 fonksiyon, 38 vaka) ve `tests/unit/test_notifications_api.py` (12 fonksiyon, 17 vaka).

| Teknik | Sınıf | Örnek testler |
|---|---|---|
| Durum geçişi testi | Geçerli geçişler: talep → onay/red/iptal; onay → iptal/tamamlama | `test_mentor_approves_and_mentee_is_notified`, `test_complete_only_after_end_by_mentor` |
| | Geçersiz geçişler: reddedileni onaylama, reddedileni iptal | `test_invalid_transition_returns_409` |
| Denklik sınıfı: rol | Taraf değil → 404; öğrenci mentör işlemi yapar → 403; mentör bekleyeni iptal eder → 403 | `test_non_party_gets_404`, `test_mentee_cannot_approve_or_reject_or_complete`, `test_mentor_cannot_cancel_pending` |
| Sınır değer: zaman | Başlangıçtan sonra onay/iptal; bitişten önce tamamlama; uç uca randevular | `test_cannot_approve_after_start`, `test_cannot_cancel_approved_after_start`, `test_back_to_back_appointments_are_allowed` |
| Denklik sınıfı: slot | Yok/pasif → 404; dolu → 409; red sonrası yeniden kullanılır; tamamlanan yeniden kullanılamaz; geçmiş → 409; kendi slotu → 409 | `test_slot_taken_then_reusable_after_rejection`, `test_completed_slot_cannot_be_requested_again` |
| Çakışma | Öğrencinin çakışan randevusu; rol bağımsız çakışma | `test_mentee_cannot_hold_overlapping_active_appointments`, `test_conflict_check_covers_both_roles` |
| Bildirim | Doğru alıcı ve tür; başarısız işlemde bildirim yok; işlemi yapana bildirim yok | `test_request_creates_pending_and_notifies_mentor`, `test_failed_action_creates_no_notification`, `test_add_notification_skips_the_actor` |
| Bildirim API'si | Yalnız kendi bildirimleri; sayfalama sınırları; tekrarlanabilir okundu işaretleme; başkasının bildirimine 404 | `test_notifications_api.py` |

## 8. Bilinen sınırlamalar

- Zaman koşullu PostgreSQL testleri gerçek bekleme kullanır (her biri ≈ 3 sn). Saat soyutlanırsa (sahte saat) hızlandırılabilir.
- Mutasyon kontrolü elle yapıldı (iki mutasyon). `mutmut` gibi bir araçla otomatikleştirilmesi sonraki adım olabilir.
- `IntegrityError` dalı (337–340) hiçbir testte çalışmıyor; ancak kilit kaldırıldığında bu index'in aynı slotu koruduğu M1 ile gösterildi.
- Engelleme kontrolü (Mert'in modülü) ve mesajlaşma (§19) henüz yok; geldiklerinde ölçüm tekrarlanmalı.

## 9. Yeniden üretme

```bash
cd backend && source .venv/bin/activate
python -m pip install radon pytest-cov   # yalnız ölçüm araçları; requirements.txt'e eklenmez
python -m radon cc app/services/appointment.py app/routers/appointments.py app/schemas/appointment.py app/services/notification.py app/routers/notifications.py app/schemas/notification.py -s -a
python -m radon mi app/services/appointment.py app/routers/appointments.py app/schemas/appointment.py app/services/notification.py app/routers/notifications.py app/schemas/notification.py -s
python -m pytest tests/unit/test_appointments_api.py tests/unit/test_notifications_api.py tests/unit/test_search_api.py --cov=app.services.appointment --cov=app.routers.appointments --cov=app.schemas.appointment --cov=app.services.notification --cov=app.routers.notifications --cov=app.schemas.notification --cov-branch --cov-report=term-missing
python -m pytest tests/integration/test_appointments_postgres.py -v   # PostgreSQL gerekir
```

Not: Kod, testler ve bu rapor YZ (Claude) desteğiyle hazırlanmıştır; tüm ölçümler, testler ve mutasyon kontrolleri yerelde tarafımdan çalıştırılmıştır. Tuğba'nın inceleme bulgusu ve kalite kapısı aşımı YZ'nin ilk sürümündeki hatalardır; test ve inceleme ile yakalanıp düzeltilmiştir.
