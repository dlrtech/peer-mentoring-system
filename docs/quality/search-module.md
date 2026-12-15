# Kalite Raporu: Mentör Arama Modülü (UC-3)

Sorumlu: Yusuf Deligöz · Faz 4, Sistematik Test ve Kalite Güvencesi · Faz 5 puan güncellemesi (#66)

## 1. Kapsam

| Dosya | İçerik |
|---|---|
| `backend/app/routers/search.py` | `GET /mentors/search?course_name=...` uç noktası ve yardımcı fonksiyonlar |
| `backend/app/schemas/search.py` | Yanıt şemaları (`SearchCourse`, `MentorSearchResult`) |
| `backend/tests/unit/test_search_api.py` | Modülün birim/API testleri |
| `backend/app/services/rating.py` | Puan ortalaması alt sorgusu, 3 değerlendirme eşiği ve yuvarlama (Faz 5, #66) |
| `backend/tests/unit/test_search_rating.py` | Puan alanları ve `min_rating` testleri (Faz 5) |
| `backend/tests/integration/test_search_rating_postgres.py` | Puan hesabının gerçek PostgreSQL testi (Faz 5) |

Ölçüm ortamı: Python 3.13, radon 6.0.1, pytest 9.2, pytest-cov 7.1 (coverage 7.18), `develop` dalı (8 Aralık 2026). Saat filtresi sonrası değerler 9 Aralık 2026'da, puan alanları ve `min_rating` (#66) sonrası değerler 15 Aralık 2026'da yeniden ölçüldü.

## 2. McCabe çevrimsel karmaşıklığı

Komut: `python -m radon cc app/routers/search.py app/schemas/search.py -s -a`

| Blok | Tür | McCabe (CC) | Derece |
|---|---|---|---|
| `search_mentors` | fonksiyon | 7 | B |
| `_fold_i` | fonksiyon | 1 | A |
| `_fold_i_column` | fonksiyon | 1 | A |
| `_escape_like` | fonksiyon | 1 | A |
| `SearchCourse` | sınıf (şema) | 1 | A |
| `MentorSearchResult` | sınıf (şema) | 1 | A |
| `rating_stats` (`services/rating.py`) | fonksiyon | 1 | A |
| `as_rating` (`services/rating.py`) | fonksiyon | 2 | A |
| **Ortalama (8 blok)** | | **1,88** | **A** |

**`search_mentors` neden 7:** temel değer 1; `if not query_text` (+1); saat filtresi verildiyse slot koşulunu ekleyen `if window_start is not None` (+1, Faz 4); `min_rating` verildiyse puan koşulunu ekleyen `if min_rating is not None` (+1, Faz 5); sonuç listesini kuran `for ... in rows` (+1); her mentorun derslerini sıralayan iç `for item in ...` (+1); puanı olmayan mentörde LEFT JOIN'in döndürdüğü `NULL` sayıyı 0 yapan `count or 0` (+1, Faz 5).

*Faz 5 güncellemesi:* Puan alanları öncesi değer 5 idi. Ortalama, sayı, 3 değerlendirme eşiği ve 0,5 adımına yuvarlama Python'da değil `services/rating.py`'deki tek SQL alt sorgusunda yapılır (`CASE` + `ROUND(AVG() * 2) / 2`); radon bunları saymaz. Kalite kapısının (≤ 10) altında kalır.

*Faz 4 güncellemesi:* Saat filtresi eklenmeden önceki değer 4 (ortalama 1,5) idi. Filtrenin tarih doğrulaması ve "talep edilebilir slot" kuralı randevu motorundaki `validate_time_range` ve `free_slot_conditions` fonksiyonlarından gelir; kural iki yerde ayrı yazılmadığı için arama fonksiyonuna yalnız bir karar noktası eklenmiştir.

**Yorum:** Değerler ekibin kalite kapısının (yeni fonksiyonlarda CC ≤ 10) çok altında. Ancak bu modülde McCabe gerçek mantık karmaşıklığını **olduğundan düşük gösterir**: aramanın asıl kuralları Python'da dal olarak değil, SQL sorgusunun `WHERE` koşullarında yazılıdır ve radon bunları saymaz:

1. Hesap doğrulanmış olmalı (`User.is_verified`)
2. Kullanıcının kendi profili hariç (`MentorProfile.user_id != current_user.id`)
3. En az bir ders adı eşleşmeli (`.any()` / EXISTS, mentor tekrar etmez)
4. Türkçe İ/I/ı → i indirgemesi ve büyük/küçük harf duyarsız `ILIKE`
5. `%` ve `_` karakterlerinin kaçışı (joker olarak çalışmaz)
6. Kullanıcının engellediği mentör hariç (#47, Mert)
7. Puan (Faz 5): ortalama 3'ten az değerlendirmede `NULL`, 0,5 adımlarına yuvarlanmış; `min_rating` bu gösterilen değere uygulanır; puansız mentör LEFT JOIN ile listede kalır

Bu nedenle "karmaşıklık düşük, az test yeter" sonucu çıkarılmamış; bu koşulların her biri aşağıdaki kara kutu testleriyle ayrıca doğrulanmıştır.

## 3. Bakım yapılabilirlik endeksi (MI)

Komut: `python -m radon mi app/routers/search.py app/schemas/search.py -s`

| Dosya | MI | Derece |
|---|---|---|
| `routers/search.py` | 74,25 (Faz 4'te 77,26, filtre öncesi 81,83) | A |
| `schemas/search.py` | 79,64 (Faz 4'te 100,00; iki yorumlu alan eklendi) | A |
| `services/rating.py` | 92,46 (Faz 5, yeni) | A |

## 4. Beyaz kutu testi

### 4.1 Kod kapsamı

Komut: `python -m pytest tests/unit/test_search_api.py tests/unit/test_search_rating.py --cov=app.routers.search --cov=app.schemas.search --cov=app.services.rating --cov-branch --cov-report=term-missing`

| Dosya | Satır | Eksik | Dal | Kısmi dal | Kapsam |
|---|---|---|---|---|---|
| `routers/search.py` | 39 | 0 | 6 | 0 | %100 |
| `schemas/search.py` | 14 | 0 | 0 | 0 | %100 |
| `services/rating.py` | 10 | 0 | 0 | 0 | %100 |

### 4.2 Temel yollar (CC = 7 → en fazla 7 bağımsız yol)

| # | Yol | Test | Durum |
|---|---|---|---|
| Y1 | Girdi boşluktan ibaret → `if` doğru → 422 | `test_invalid_course_name_returns_422["   "]` | ✅ |
| Y2 | Geçerli girdi, sonuç yok → dış döngü 0 kez | `test_no_match_returns_empty_list`, `test_own_profile_is_excluded` | ✅ |
| Y3 | Sonuç var → dış ve iç döngü çalışır | `test_match_returns_mentor_once_with_contract_fields` | ✅ |
| Y4 | Sonuç var ama mentorun dersi yok → iç döngü 0 kez | — | **Ulaşılamaz**: sorgu en az bir eşleşen ders şartı koyduğu için dönen her mentorun en az bir dersi vardır |
| Y5 | Saat filtresi verildi → `if window_start` doğru → slot koşulu eklenir | `test_time_filter_returns_mentor_with_free_slot_in_window`, `test_time_filter_ignores_taken_inactive_and_past_slots` | ✅ (Faz 4) |
| Y6 | `min_rating` verildi → `if min_rating` doğru → puan koşulu eklenir | `test_min_rating_uses_shown_rounded_average`, `test_min_rating_combines_with_time_filter` | ✅ (Faz 5) |
| Y7 | Mentörün değerlendirmesi yok → LEFT JOIN `NULL` → `count or 0` | `test_average_is_hidden_below_three_reviews` ("Puansiz": `null`, 0) | ✅ (Faz 5) |

Not: Boş metin (`""`) ve 100 karakteri aşan girdi fonksiyona hiç girmez; FastAPI'nin `Query(min_length=1, max_length=100)` doğrulaması 422 döndürür.

**%100 kapsamın sınırı:** Kapsam her satırın en az bir kez çalıştığını gösterir, doğru çalıştığını değil. Türkçe "İ" hatası (bkz. §6) %100 kapsamlı kodda ortaya çıkmıştır; hatayı yakalayan satır kapsamı değil, doğru girdiyi seçen kara kutu testi ve kod incelemesi olmuştur.

## 5. Kara kutu testi

| Teknik | Sınıf / değer | Beklenen | Test |
|---|---|---|---|
| Denklik sınıfı: kimlik | Token yok | 401 | `test_search_without_token_returns_401` |
| | Doğrulanmamış hesap | 403 | `test_unverified_user_gets_403` |
| | Doğrulanmış hesap | 200 | diğer tüm testler |
| Sınır değer: uzunluk | 0 karakter | 422 | `test_invalid_course_name_returns_422[""]` |
| | 1 karakter (alt sınır) | 200 | `test_one_character_query_is_accepted` **(yeni)** |
| | 100 karakter (üst sınır) | 200 | `test_hundred_character_query_is_accepted` **(yeni)** |
| | 101 karakter | 422 | `test_invalid_course_name_returns_422[course_name2]` |
| Denklik sınıfı: içerik | Yalnız boşluk | 422 | `test_invalid_course_name_returns_422["   "]` |
| | Eşleşmeyen ders | `[]` | `test_no_match_returns_empty_list` |
| | Eşleşen ders | mentor bir kez, sözleşme alanlarıyla | `test_match_returns_mentor_once_with_contract_fields` |
| İş kuralı | Kendi profilini arama | `[]` | `test_own_profile_is_excluded` |
| Hata tahmini | Büyük/küçük harf, Türkçe İ/I/ı (6 girdi) | eşleşir | `test_case_insensitive_including_turkish_i[...]` |
| | `%`, `_` joker karakterleri | `[]` | `test_like_wildcards_are_literal[...]` |
| Saat filtresi: denklik sınıfı (Faz 4) | Aralıkta boş slotu olan mentör | listelenir | `test_time_filter_returns_mentor_with_free_slot_in_window` |
| | Dolu, pasif veya geçmiş slot | `[]` | `test_time_filter_ignores_taken_inactive_and_past_slots` |
| | Reddedilen randevunun slotu | yeniden sayılır | `test_time_filter_slot_reopens_after_rejection` |
| | Filtre verilmedi | Faz 3 davranışı | `test_without_time_filter_search_is_unchanged` |
| Saat filtresi: sınır değer | Slot aralığa kısmen taşıyor | eşleşmez | `test_time_filter_requires_slot_fully_inside_window` |
| Saat filtresi: geçersiz girdi | Yalnız biri, saat dilimsiz, ters aralık (4 girdi) | 422 | `test_time_filter_invalid_params_return_422[...]` |
| Puan: denklik sınıfı (Faz 5) | 0 değerlendirme | `null`, 0; filtresiz listelenir | `test_average_is_hidden_below_three_reviews` |
| | 1-2 değerlendirme (eşik altı) | `null`, gerçek sayı; `min_rating` ile elenir | `test_average_is_hidden_below_three_reviews`, `test_min_rating_uses_shown_rounded_average` |
| | 3+ değerlendirme | 0,5 adımı (4,33 → 4.5, 4,2 → 4.0, 2,33 → 2.5) | `test_average_is_rounded_to_half_star[...]` |
| Puan: sınır değer | Yarım yukarı: 4,25 → 4.5 | 4.5 | `test_average_is_rounded_to_half_star[ratings1-4.5]` |
| | Ham 4,25 → gösterilen 4.5; `min_rating` 4.5 / 4.51 | listelenir / listelenmez (filtre gösterilen değere) | `test_min_rating_uses_shown_rounded_average` |
| | `min_rating` = gösterilen ortalama (5.0) | listelenir (sınır dahil) | `test_min_rating_uses_shown_rounded_average` |
| | `min_rating` 1, 3.5, 5 | kabul | `test_boundary_min_rating_is_accepted[...]` |
| Puan: geçersiz girdi | 0, 0.99, 5.01, 6, -1, "dort", "nan" | 422 | `test_invalid_min_rating_returns_422[...]` |
| Puan: iş kuralı | Ortalama mentör başına, derse göre değişmez; saat filtresiyle birlikte | — | `test_average_is_per_mentor`, `test_reviews_of_any_course_count_for_mentor`, `test_min_rating_combines_with_time_filter` |

Toplam: 25 test fonksiyonu, 44 test vakası (`test_search_api.py` 17/28, `test_search_rating.py` 8/16) ve 1 PostgreSQL entegrasyon testi, hepsi geçiyor (Faz 5 puan alanlarıyla birlikte güncellendi).

**Puan için PostgreSQL entegrasyon testi (Faz 5):** PostgreSQL `ROUND(AVG())` sonucunu `Decimal` döndürür, SQLite `float`; `test_search_rating_postgres.py` yanıtın sayı olduğunu, yarım yukarı yuvarlamanın (4,25 → 4.5; çarpan `float` bağlansaydı double precision'da yarım çifte olup 4.0 verebilirdi), 3 eşiğinin ve gösterilen değere filtrenin gerçek veritabanında da aynı çalıştığını doğrular.

**Mutasyon kontrolü (Faz 5):**

| Mutasyon | Yakalayan |
|---|---|
| `min_rating` sınırı `>=` → `>` | 1 birim + 1 PostgreSQL |
| LEFT JOIN → JOIN (puansız mentörler kaybolur) | 15 test (puan ve Faz 3 arama testleri) |
| 3 değerlendirme eşiği kaldırıldı | 2 birim + 1 PostgreSQL |
| Yuvarlama kaldırıldı (filtre ham değere) | 4 birim + 1 PostgreSQL |
| Yarım yıldız → 0,1 adımı (`STEPS_PER_POINT` 2 → 10) | 7 birim + 1 PostgreSQL |

**Gerçek PostgreSQL ile elle test:** Birim testler SQLite kullanır. Veritabanına özgü davranışlar (ILIKE, locale, Türkçe İ) için 8 senaryo gerçek PostgreSQL üzerinde curl ile ayrıca denenmiş, sonuçlar PR #13 açıklamasına kaydedilmiştir.

## 6. Bulunan hatalar ve düzeltmeler

| Hata | Nasıl bulundu | Kök neden | Düzeltme | Regresyon testi |
|---|---|---|---|---|
| "SİSTEMLERİ" araması boş liste dönüyordu | Kod incelemesi (Tuğba, PR #13), gerçek PostgreSQL | PostgreSQL, Türkçe olmayan locale'de "İ"yi "i + birleşik nokta" olarak küçültüyor | Sorguda ve ders adında İ/I/ı → i indirgemesi (`_fold_i`, `_fold_i_column`). SQLite'ta `translate()` olmadığı için iç içe `replace()` | 6 parametreli test |
| Arama için otomatik test yoktu | Kod incelemesi (Miraç, PR #13) | İlk sürümde yalnız elle test yapılmıştı | `test_search_api.py` eklendi | — |
| Geçerli sınır değerleri (1 ve 100 karakter) test edilmiyordu | Bu rapor için yapılan sınır değer analizi | Testler yalnız geçersiz sınırları deniyordu | 2 test eklendi | — |
| Ham ortalama ve sayı birlikte dönünce tek tek puanlar hesaplanabiliyordu (gizlilik) | Güvenlik incelemesi (Mert, #66) | Mentör kendi kartına seans öncesi/sonrası bakarak son puanı bulabilir (2 değerlendirme 4,5 → 3,666 ise son puan 2); filtre ham değere uygulanınca eşiklerle sorgulanarak ham değer çıkarılabilir | 3'ten az değerlendirmede ortalama `NULL`; `min_rating` gösterilen değere (Tuğba önerdi, Dilara onayladı; Faz 5 "ham ortalamaya filtre" kuralı değişti, §13.1) | Eşik ve yuvarlama mutasyonları (yukarıda) |
| İlk düzeltmedeki 0,1 yuvarlama 3-9 değerlendirmede hiç koruma sağlamıyordu | Güvenlik incelemesi (Mert, #66): bütün puan kombinasyonları denendi; aynı hesap tarafımdan tekrarlanıp doğrulandı | `review_count` tam döndüğü için 0,1 adımı, n ve n+1 değerlendirmedeki ortalamalardan yeni puanı tek değere indiriyor | 0,5 adımına (yarım yıldız) yuvarlama: kesin çıkarım oranı %100'den %2-14'e indi (tablo §7) | `test_average_is_rounded_to_half_star`, PostgreSQL testi |
| pytest'te `HTTP_422_UNPROCESSABLE_ENTITY` kullanımdan kalkma uyarısı | pytest çıktısı | Starlette'te sabitin adı değişti | PR #21 (Tuğba) ile `422` olarak düzeltiliyor | — |

**Bilinçli ödünleşim:** İ/I/ı indirgemesi nedeniyle "ısı" araması "isi" ile de eşleşir. Arama için kabul edilebilir bir esneklik olarak bırakılmıştır.

## 7. Bilinen sınırlamalar

- Birim testler SQLite üzerinde çalışır. Puan hesabı PostgreSQL entegrasyon testiyle otomatikleştirildi (Faz 5); ILIKE ve Türkçe İ davranışları hâlâ yalnızca elle test edilmiştir.
- **Puan gizliliğinde kalan risk (Faz 5):** 3 değerlendirme eşiği ilk iki değerlendirmeyi tam korur. Sonrasında, mentör kendi kartına yeni bir değerlendirmeden önce ve sonra bakarsa son öğrencinin puanının kesin hesaplanabildiği durumların oranı (bütün kombinasyonlar):

| Değerlendirme sayısı | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|
| 0,1'e yuvarlama | %100 | %100 | %100 | %100 | %100 | %100 | %100 | %85 |
| 0,5'e yuvarlama | %14 | %8 | %5 | %4 | %3 | %3 | %2 | %2 |

  0,5 adımıyla risk azaltıldı ama sıfırlanmadı; kesin bulunamayan durumlarda puan bir aralığa daraltılabilir. Tam koruma için ortalamanın gecikmeli veya toplu güncellenmesi gibi ayrı bir tasarım gerekir; bu fazın kapsamı dışındadır (ekip kararı, #66).
- Puan alt sorgusu tüm mentörler için hesaplanıp birleştirilir; proje ölçeğinde sorun değildir. Mentör sayısı çok artarsa alt sorgu eşleşen mentörlerle sınırlanabilir (Mert'in #66 notu).
- Sonuçlar sayfalanmaz; ders/mentor sayısı büyürse yanıt boyutu artar.

## 8. Yeniden üretme

```bash
cd backend && source .venv/bin/activate
python -m pip install radon pytest-cov   # yalnız ölçüm araçları; requirements.txt'e eklenmez
python -m radon cc app/routers/search.py app/schemas/search.py app/services/rating.py -s -a
python -m radon mi app/routers/search.py app/schemas/search.py app/services/rating.py -s
python -m pytest tests/unit/test_search_api.py tests/unit/test_search_rating.py --cov=app.routers.search --cov=app.schemas.search --cov=app.services.rating --cov-branch --cov-report=term-missing
python -m pytest tests/integration/test_search_rating_postgres.py -v   # PostgreSQL gerekir
```

Not: Bu rapor ve eklenen testler YZ (Claude) desteğiyle hazırlanmıştır; tüm ölçümler ve testler yerelde tarafımdan çalıştırılmıştır.
