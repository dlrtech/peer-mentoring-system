# Kalite Raporu: Kimlik ve E-posta Doğrulama Modülü (UC-1)

Sorumlu: Dilara · Faz 4, Sistematik Test ve Kalite Güvencesi

## 1. Kapsam

| Dosya | İçerik |
|---|---|
| `backend/app/routers/auth.py` | Kayıt, giriş, `/auth/me`, e-posta doğrulama, yeniden gönderme |
| `backend/app/services/email_verification.py` | Token üretme/tüketme, gönderim sınırları |
| `backend/app/services/email.py` | console ve SMTP ile e-posta gönderimi |
| `backend/app/schemas/auth.py` | İstek/yanıt şemaları ve alan doğrulamaları |
| `backend/app/models/email_verification_token.py` | Token tablosu |

Testler: `test_auth_api.py`, `test_email_verification.py`, `test_email_service.py` (`backend/tests/unit`).

Ölçüm ortamı: Python 3.12.10, radon 6.0.1, pytest 9.2.0, `develop` dalı (8 Aralık 2026).

## 2. McCabe çevrimsel karmaşıklığı

| Blok | Dosya | CC | Derece |
|---|---|---|---|
| `seconds_until_resend` | `services/email_verification.py` | 5 | A |
| `verify_token` | `services/email_verification.py` | 5 | A |
| `register_user` | `routers/auth.py` | 3 | A |
| `login_user` | `routers/auth.py` | 3 | A |
| `resend_verification` | `routers/auth.py` | 3 | A |
| `send_email` | `services/email.py` | 3 | A |
| `_normalize_email` | `schemas/auth.py` | 3 | A |
| `RegisterRequest` | `schemas/auth.py` | 3 | A |

Toplam 25 blok, ortalama **2,04 (A)**, en yüksek 5. Kalan 17 blok 1 veya 2. Hepsi ekibin kalite kapısının (CC ≤ 10) altında.

**Yorum:** En yüksek iki fonksiyon güvenlik kurallarının toplandığı yerlerdir: `seconds_until_resend` iki gönderim sınırını (60 sn ve 24 saatte 5), `verify_token` üç ret koşulunu (bilinmeyen, kullanılmış, süresi dolmuş) uygular. Bu nedenle ikisi için temel yol analizi yapılmıştır.

## 3. Bakım yapılabilirlik endeksi (MI)

| Dosya | MI | Derece |
|---|---|---|
| `models/email_verification_token.py` | 100,00 | A |
| `services/email.py` | 86,59 | A |
| `schemas/auth.py` | 67,50 | A |
| `routers/auth.py` | 66,76 | A |
| `services/email_verification.py` | 56,96 | A |

## 4. Beyaz kutu testi: temel yollar

### `seconds_until_resend`

| Yol | Durum | Test |
|---|---|---|
| Y1 | Önceki gönderim yok → 0 | `test_resend_without_previous_email_is_allowed` **(yeni)** |
| Y2 | 5'ten az kayıt, 60 sn dolmamış → bekle | `test_resend_within_cooldown_returns_429` |
| Y3 | 5'ten az kayıt, 60 sn dolmuş → 0 | `test_resend_sends_new_token_and_invalidates_old` |
| Y4 | 5 kayıt, 24 saat dolmamış → bekle | `test_resend_daily_limit_returns_429` |
| Y5 | 5 kayıt, 24 saat dolmuş → 0 | `test_resend_allowed_again_after_daily_window` |

### `verify_token`

| Yol | Durum | Test |
|---|---|---|
| Y1 | Token bulunamadı | `test_unknown_token_returns_400` |
| Y2 | Token kullanılmış | `test_token_cannot_be_reused` |
| Y3 | Token süresi dolmuş | `test_expired_token_returns_400` |
| Y4 | Token var, kullanıcı yok | Test yok: `user_id` yabancı anahtarı `ON DELETE CASCADE` olduğu için PostgreSQL'de oluşmaz |
| Y5 | Geçerli token → hesap doğrulanır | `test_verify_email_marks_user_verified` |

Satır/dal kapsamı yüzdesi bu raporda ölçülmemiştir.

## 5. Kara kutu testi

| Teknik | Sınıf / değer | Beklenen | Test |
|---|---|---|---|
| Sınır değer: parola | 7 ve 129 karakter | 422 | `test_register_invalid_password_length_returns_422` |
| | 8 ve 128 karakter | 201 | `test_register_boundary_values_are_accepted` **(yeni)** |
| Sınır değer: ad soyad | 1 ve 101 karakter | 422 | `test_register_invalid_full_name_returns_422` |
| | 2 ve 100 karakter | 201 | `test_register_boundary_values_are_accepted` **(yeni)** |
| Sınır değer: token | 19, 20, 128, 129 karakter | 422, 400, 400, 422 | `test_verify_email_token_length_boundaries` **(yeni)** |
| Denklik sınıfı: e-posta | Geçersiz biçimler | 422 | `test_register_invalid_email_returns_422` |
| | Kayıtlı adres (büyük/küçük harf farklı) | 409 | `test_register_duplicate_email_ignores_case` |
| İş kuralı | Yetki alanlarını istemciden gönderme | 422 | `test_register_rejects_privileged_fields_from_client` |
| | Bilinmeyen e-posta ve yanlış parola | aynı 401 | `test_login_unknown_email_returns_same_401_as_wrong_password` |
| | Doğrulanmış hesap yeniden gönderme ister | 409 | `test_resend_for_verified_user_returns_409` |
| Hata tahmini | E-posta sunucusu çalışmıyor | kayıt yine 201 | `test_register_succeeds_even_if_email_sending_fails` |

## 6. Bulunan hatalar ve düzeltmeler

Üçü de PR #17 güvenlik incelemesinde (Mert) bulunmuş ve aynı PR'da düzeltilmiştir.

| Hata | Düzeltme | Regresyon testi |
|---|---|---|
| SMTP bağlantısında sunucu sertifikası doğrulanmıyordu | `starttls(context=ssl.create_default_context())` | `test_smtp_starttls_verifies_certificates` |
| Console modunda doğrulama bağlantısı hiçbir yerde görünmüyordu | `logger.info` yerine `print(..., flush=True)` | `test_console_backend_prints_link_to_stdout` |
| Yeniden göndermede günlük üst sınır yoktu | 24 saatte en fazla 5 e-posta | `test_resend_daily_limit_returns_429` |

## 7. Bilinen sınırlamalar

- Aynı kullanıcıdan eş zamanlı iki yeniden gönderme isteği 60 sn sınırını aşabilir.
- `issue_token`, e-posta gönderimindeki `try` bloğunun dışındadır; veritabanı hatasında hesap oluşmuş olsa da istemci 500 alır.
- SMTP gönderimi isteği en fazla 10 sn bekletebilir.
- Birim testler SQLite üzerinde çalışır.

## 8. Yeniden üretme

`backend` klasöründe (radon yalnızca ölçüm aracıdır, `requirements.txt`'e eklenmez):

```bash
python -m pip install radon
python -m radon cc app/routers/auth.py app/services/email.py app/services/email_verification.py app/schemas/auth.py app/models/email_verification_token.py -s -a
python -m radon mi app/routers/auth.py app/services/email.py app/services/email_verification.py app/schemas/auth.py app/models/email_verification_token.py -s
python -m pytest tests/unit/test_auth_api.py tests/unit/test_email_verification.py tests/unit/test_email_service.py
```

Not: Bu rapor ve yeni testler YZ (Claude) desteğiyle hazırlanmıştır.
