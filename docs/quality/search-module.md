# Kalite Raporu: Mentör Arama Modülü (UC-3)

Sorumlu: Yusuf Deligöz · Faz 4, Sistematik Test ve Kalite Güvencesi

## 1. Kapsam

| Dosya | İçerik |
|---|---|
| `backend/app/routers/search.py` | `GET /mentors/search?course_name=...` uç noktası ve yardımcı fonksiyonlar |
| `backend/app/schemas/search.py` | Yanıt şemaları (`SearchCourse`, `MentorSearchResult`) |
| `backend/tests/unit/test_search_api.py` | Modülün birim/API testleri |

Ölçüm ortamı: Python 3.13, radon 6.0.1, pytest 9.2, pytest-cov 7.1 (coverage 7.18), `develop` dalı (8 Aralık 2026).

## 2. McCabe çevrimsel karmaşıklığı

Komut: `python -m radon cc app/routers/search.py app/schemas/search.py -s -a`

| Blok | Tür | McCabe (CC) | Derece |
|---|---|---|---|
| `search_mentors` | fonksiyon | 4 | A |
| `_fold_i` | fonksiyon | 1 | A |
| `_fold_i_column` | fonksiyon | 1 | A |
| `_escape_like` | fonksiyon | 1 | A |
| `SearchCourse` | sınıf (şema) | 1 | A |
| `MentorSearchResult` | sınıf (şema) | 1 | A |
| **Ortalama (6 blok)** | | **1,5** | **A** |

**`search_mentors` neden 4:** temel değer 1; `if not query_text` (+1); sonuç listesini kuran `for profile in profiles` (+1); her mentorun derslerini sıralayan iç `for item in ...` (+1).

**Yorum:** Değerler ekibin kalite kapısının (yeni fonksiyonlarda CC ≤ 10) çok altında. Ancak bu modülde McCabe gerçek mantık karmaşıklığını **olduğundan düşük gösterir**: aramanın asıl kuralları Python'da dal olarak değil, SQL sorgusunun `WHERE` koşullarında yazılıdır ve radon bunları saymaz:

1. Hesap doğrulanmış olmalı (`User.is_verified`)
2. Kullanıcının kendi profili hariç (`MentorProfile.user_id != current_user.id`)
3. En az bir ders adı eşleşmeli (`.any()` / EXISTS, mentor tekrar etmez)
4. Türkçe İ/I/ı → i indirgemesi ve büyük/küçük harf duyarsız `ILIKE`
5. `%` ve `_` karakterlerinin kaçışı (joker olarak çalışmaz)

Bu nedenle "karmaşıklık düşük, az test yeter" sonucu çıkarılmamış; bu koşulların her biri aşağıdaki kara kutu testleriyle ayrıca doğrulanmıştır.

## 3. Bakım yapılabilirlik endeksi (MI)

Komut: `python -m radon mi app/routers/search.py app/schemas/search.py -s`

| Dosya | MI | Derece |
|---|---|---|
| `routers/search.py` | 81,83 | A |
| `schemas/search.py` | 100,00 | A |

## 4. Beyaz kutu testi

### 4.1 Kod kapsamı

Komut: `python -m pytest tests/unit/test_search_api.py --cov=app.routers.search --cov=app.schemas.search --cov-branch --cov-report=term-missing`

| Dosya | Satır | Eksik | Dal | Kısmi dal | Kapsam |
|---|---|---|---|---|---|
| `routers/search.py` | 28 | 0 | 2 | 0 | %100 |
| `schemas/search.py` | 12 | 0 | 0 | 0 | %100 |

### 4.2 Temel yollar (CC = 4 → en fazla 4 bağımsız yol)

| # | Yol | Test | Durum |
|---|---|---|---|
| Y1 | Girdi boşluktan ibaret → `if` doğru → 422 | `test_invalid_course_name_returns_422["   "]` | ✅ |
| Y2 | Geçerli girdi, sonuç yok → dış döngü 0 kez | `test_no_match_returns_empty_list`, `test_own_profile_is_excluded` | ✅ |
| Y3 | Sonuç var → dış ve iç döngü çalışır | `test_match_returns_mentor_once_with_contract_fields` | ✅ |
| Y4 | Sonuç var ama mentorun dersi yok → iç döngü 0 kez | — | **Ulaşılamaz**: sorgu en az bir eşleşen ders şartı koyduğu için dönen her mentorun en az bir dersi vardır |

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

Toplam: 10 test fonksiyonu, 18 test vakası, hepsi geçiyor.

**Gerçek PostgreSQL ile elle test:** Birim testler SQLite kullanır. Veritabanına özgü davranışlar (ILIKE, locale, Türkçe İ) için 8 senaryo gerçek PostgreSQL üzerinde curl ile ayrıca denenmiş, sonuçlar PR #13 açıklamasına kaydedilmiştir.

## 6. Bulunan hatalar ve düzeltmeler

| Hata | Nasıl bulundu | Kök neden | Düzeltme | Regresyon testi |
|---|---|---|---|---|
| "SİSTEMLERİ" araması boş liste dönüyordu | Kod incelemesi (Tuğba, PR #13), gerçek PostgreSQL | PostgreSQL, Türkçe olmayan locale'de "İ"yi "i + birleşik nokta" olarak küçültüyor | Sorguda ve ders adında İ/I/ı → i indirgemesi (`_fold_i`, `_fold_i_column`). SQLite'ta `translate()` olmadığı için iç içe `replace()` | 6 parametreli test |
| Arama için otomatik test yoktu | Kod incelemesi (Miraç, PR #13) | İlk sürümde yalnız elle test yapılmıştı | `test_search_api.py` eklendi | — |
| Geçerli sınır değerleri (1 ve 100 karakter) test edilmiyordu | Bu rapor için yapılan sınır değer analizi | Testler yalnız geçersiz sınırları deniyordu | 2 test eklendi | — |
| pytest'te `HTTP_422_UNPROCESSABLE_ENTITY` kullanımdan kalkma uyarısı | pytest çıktısı | Starlette'te sabitin adı değişti | PR #21 (Tuğba) ile `422` olarak düzeltiliyor | — |

**Bilinçli ödünleşim:** İ/I/ı indirgemesi nedeniyle "ısı" araması "isi" ile de eşleşir. Arama için kabul edilebilir bir esneklik olarak bırakılmıştır.

## 7. Bilinen sınırlamalar

- Birim testler SQLite üzerinde çalışır; PostgreSQL'e özgü davranışlar yalnızca elle test edilmiştir. Entegrasyon testi olarak otomatikleştirilmesi sonraki adım olabilir.
- Sonuçlar sayfalanmaz; ders/mentor sayısı büyürse yanıt boyutu artar.

## 8. Yeniden üretme

```bash
cd backend && source .venv/bin/activate
python -m pip install radon pytest-cov   # yalnız ölçüm araçları; requirements.txt'e eklenmez
python -m radon cc app/routers/search.py app/schemas/search.py -s -a
python -m radon mi app/routers/search.py app/schemas/search.py -s
python -m pytest tests/unit/test_search_api.py --cov=app.routers.search --cov=app.schemas.search --cov-branch --cov-report=term-missing
```

Not: Bu rapor ve eklenen testler YZ (Claude) desteğiyle hazırlanmıştır; tüm ölçümler ve testler yerelde tarafımdan çalıştırılmıştır.
