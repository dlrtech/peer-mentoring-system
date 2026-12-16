# Kalite Notu: Yönetim Paneli (Frontend, Faz 5)

Sorumlu: Miraç Arda Seçkin · Sözleşme: `docs/api-contract.md` §24 · Backend: #52 ve #61 (Mert)

## Kapsam

`/admin` sayfası (UC-7): genel sayılar, şikâyet kuyruğu, şikâyetin randevu mesajları (delil) ve gerekçeli karar. Şikâyeti açan ekran (Randevularım'daki "Şikâyet et") Berat'ın #48'indedir.

| Dosya | İçerik | En yüksek CC |
|---|---|---|
| `services/adminApi.js` | 4 uç (`GET /admin/complaints`, `GET /admin/complaints/{id}/messages`, `POST /admin/complaints/{id}/decision`, `GET /admin/stats`); karar doğrulaması, hata metni, örnek veri modu | 6 (`adminErrorMessage`) |
| `pages/AdminPanel.jsx` | Sayfa: yetki kontrolü (ilk istek), genel sayılar | 6 (`PanelBody`) |
| `components/admin/ComplaintQueue.jsx` | Durum sekmeleri, liste, sayfalama, kart, verilmiş karar | 6 (`ComplaintList`) |
| `components/admin/ComplaintDetail.jsx` | Randevu mesajları, karar formu | 6 (`handleSubmit`) |
| `components/admin/formatWhen.js` | Türkiye saatiyle tarih + saat | 1 |
| `App.jsx` | `/admin` rotası (`RequireAuth` içinde) | — |

## Davranış kararları

- **Yetki sunucuda.** `is_admin` `/auth/me` yanıtında yoktur (sözleşme: "password_hash ve is_admin asla yanıtta yer almaz"). Bu yüzden menüde bağlantı yoktur. Sayfa önce istatistikleri ister; 403 gelirse erişim engeli gösterilir ve şikâyet listesi hiç istenmez. Sunucu önce e-posta doğrulamasını denetlediği için doğrulanmamış hesap da 403 alır; bu durumda açıklama "yalnızca yönetici hesaplarına açıktır" demez, doğrulamayı ister (`useAuth`'taki `is_verified`; Mert, #73 incelemesi).
- **Hata metni.** `api.js`'in genel 403 metni ("Hesabın henüz doğrulanmadı…") admin için yanlış olur. Admin ekranı sunucunun Türkçe `detail` metnini gösterir ("Bu işlem için yönetici yetkisi gerekir.", "Bu şikâyet için zaten karar verilmiş."). 422 alan listesi genel mesaja bırakılır.
- **Kuyruk.** Liste eskiden yeniye sıralanır (en uzun bekleyen üstte), 20'şer kayıt gelir. Sonraki sayfa `offset = gösterilen kayıt sayısı` ile istenir. Karar verilen kart listeden düştüğü için bu sayı sunucunun sayımıyla uyumlu kalır. Tekrar gelen kayıt id'ye göre ayıklanır.
- **Sekme değişirken süren istekler.** Sekme değiştirilince ya da liste yeniden yüklenince süren "Daha fazla göster" isteği iptal edilir; geç gelen yanıt yok sayılır ve yeni sekmenin listesine eklenmez. Karar isteği sürerken sekme değişirse kart yalnızca "Açık" sekmesi gösteriliyorsa listeden çıkarılır. Bu iki durumu Tuğba #73 incelemesinde bildirdi; ikisi için de regresyon testi var.
- **Karar.** İstemci doğrulaması sunucuyla aynıdır: karar seçilmeli, gerekçe kırpıldıktan sonra 10–2000 karakter olmalı. Gerekçe kırpılarak gönderilir. Karar kesindir; formda bu yazılıdır.
  - 409 (başka admin karar vermiş) ve 404: kart listeden çıkar, sunucunun metni gösterilir.
  - 403 (admin şikâyetin tarafı): hata formda kalır, kart yerinde durur.
  - Başarılı karardan sonra sayılar ve sekme sayaçları sessizce yenilenir. Yenileme başarısız olursa eski sayılar kalır.
- **Delil.** Mesajlar düz metin basılır (QR-11): React metni kaçışlar, `dangerouslySetInnerHTML` yoktur. Şikâyet açıklaması, karar gerekçesi ve adlar da öyle; hepsi `<b>` ve `<img onerror>` içeren testlerle sınanır. Her mesajda "Şikâyet eden / Şikâyet edilen" rozeti vardır. Mesajlar 100'lük sayfalarla gelir; kalanlar "Daha fazla mesaj yükle" ile alınır.
- **Örnek veri.** Admin örnek verisi ilk kullanımda oluşturulur. Modül yüklenirken çağrı yapılmadığı için gerçek mod derlemesine girmez; derleme çıktısında örnek admin adı aranarak denetlendi (Mert, #73 incelemesi).
- **Erişilebilirlik.**
  - Sekmelerde `aria-pressed`, aç/kapa düğmesinde `aria-expanded` ve `aria-controls` kullanılır.
  - Karar seçenekleri `fieldset`/`legend` içindedir. Hatalar `aria-invalid` ve `aria-describedby` ile alana bağlıdır.
  - Geçersiz gönderimde odak ilk hatalı alana gider. Düzeltilen alanın hatası hemen kalkar.
  - Karar sonrası odak "Şikâyetler" başlığına döner; sonuç `role="status"` ile okunur.
  - Mesaj kenarındaki taraf rengi yalnızca süstür; bilgiyi rozetteki metin taşır.

## Ölçümler

| Ölçüt | Sonuç |
|---|---|
| McCabe (ESLint 9 `complexity`, README §1'deki yöntem) | 122 fonksiyon, ortalama 1,84, en yüksek 6 (dört fonksiyon). Kapı ≤ 10 |
| Kapsam (yeni dosyalar) | Satır %99,6, fonksiyon %100, dal %90,3. Kalan dallar: iptal edilen istek, `?? 0` yedekleri, örnek mod varsayılanları |
| Testler | `adminApi.test.js` 13, `AdminPanel.test.jsx` 22 (35 yeni test); frontend toplamı 558/558 |
| Lint / Prettier / build | Temiz |

**Kara kutu.** Gerekçe sınırları test edildi: kırpılınca 9 ve 10 karakter, 2000 ve 2001 karakter. Hata sınıfları da sınandı:

- 403 (admin değil)
- 403 (e-posta doğrulanmamış)
- 403 (taraf olunan şikâyet)
- 404 ve 409
- 422 ve 500
- Ağ hatası (status 0)

**Beyaz kutu.** `handleSubmit`'in yolları ayrı testlerle sınandı:

- Karar seçilmemiş: odak ilk seçeneğe gider.
- Gerekçe kısa: odak gerekçe alanına gider.
- Başarılı karar.
- 404 / 409: kart listeden çıkar.
- Diğer hata: mesaj formda gösterilir.

`PanelBody`'nin dört yolu da (yükleniyor, 403, diğer hata, hazır) test edildi.

**Mutasyon kontrolü.** Aşağıdaki değişiklikler tek tek yapıldı; her birinde en az bir test düştü:

1. 403'te erişim engeli kaldırıldı.
2. `detail` yerine genel hata metni gösterildi.
3. Gerekçe kırpılmadan gönderildi.
4. 409'da kart listede bırakıldı.
5. Alt sınır 10 yerine 9 yapıldı.
6. Düzeltilen alanın hatası temizlenmedi.
7. Sekme değişince süren "Daha fazla göster" isteği iptal edilmedi ve karar sonrası kart her sekmede listeden çıkarıldı (üç test düştü).
8. Karar sürerken sonucun sekmesine geçildiğinde, şikâyet o sekmenin listesinde yokken liste yeniden yüklenmedi (iki test düştü; sonuca uymayan sekme ve şikâyeti zaten içeren liste testleri, gereksiz yeniden yüklemeyi sınar).
9. Şikâyet açıklaması, karar gerekçesi ve şikâyet edenin adı ayrı ayrı `dangerouslySetInnerHTML` ile basıldı (her birinde XSS testi düştü).
10. Doğrulanmamış hesapta da "yalnızca yönetici hesaplarına açıktır" açıklaması gösterildi.

## Uçtan uca deneme (15 Aralık, gerçek backend ve PostgreSQL, Playwright)

- **Giriş.** `make_admin elif@ornek.edu.tr` çalıştırıldı. `/admin` adresine gidilince giriş istendi, girişten sonra panele dönüldü. Sayılar ve "Açık (1)" sekmesi doğru geldi.
- **Mesajlar ve form.** Şikâyetin 3 mesajı rozetleriyle göründü. Boş gönderimde iki hata çıktı ve odak seçeneğe gitti. Düzeltilen alanların hatası kalktı.
- **Haklı bul.** Bildirim göründü, sayaçlar "Açık (0)" ve "Haklı bulunan (1)" oldu, odak başlığa döndü. Karar kartında kararı veren, zaman ve gerekçe göründü.
- **Reddet.** Deniz şikâyeti arayüzden açtı ("Şikâyetin alındı · SK-2026-0001"), Elif reddetti.
- **Yetkisiz kullanıcı.** Ayşe (admin değil) `/admin` adresinde "Bu işlem için yönetici yetkisi gerekir." gördü; şikâyet verisi gelmedi.
- **Telefon genişliği.** 390 px'te yatay taşma olmadı.
- **Konsol.** JS hatası çıkmadı. Tek kayıt, Ayşe'nin isteğine dönen ve beklenen 403'ün ağ kaydıydı.
- **Örnek veri modu.** Karar ve sayaç güncellemesi çalıştı.

## Bilinen sınırlamalar

- Menüde bağlantı yok; admin adres çubuğuna `/admin` yazar. Bağlantı için `/auth/me`'nin `is_admin` döndürmesi gerekir; sözleşme bunu bilinçli olarak yasaklıyor.
- Karar taraflara bildirilmez (bildirim türü yok).
- Liste anlık değil. Başka bir admin karar verirse kart, liste yeniden yüklenene ya da karar denemesi 409 alana kadar görünür.
- Yaptırım (askıya alma, engelleme) yok. Faz 2 kararı gereği şikâyet otomatik ceza üretmez.
