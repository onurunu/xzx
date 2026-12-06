# Nerede İzlenir?

Bir film ya da dizinin hangi ülkede, hangi platformda izlenebildiğini gösterir. Önce Türkiye, sonra ABD, Almanya ve Hollanda, ardından diğer tüm ülkeler listelenir. İzleme listesine eklenen başlıklar her gün kontrol edilir; yeni bir ülkede abonelik çıkınca telefona bildirim gelir.

İzleme verileri JustWatch tarafından sağlanır ve TMDB API'si üzerinden okunur.

## Klasörler

| Yol | Ne işe yarar |
| --- | --- |
| `public/` | Site: `index.html`, bildirimleri gösteren `sw.js`, ana ekran simgeleri ve `manifest.webmanifest` |
| `netlify/functions/api.mjs` | `/api/*`: liste, ekle/çıkar, bildirim aboneliği, test bildirimi, elle kontrol |
| `netlify/functions/check.mjs` | Her gün 06:00 UTC'de (Türkiye saatiyle 09:00) tüm listeleri kontrol eden zamanlanmış görev |
| `netlify/lib/shared.mjs` | TMDB sorgusu, değişiklik bulma, bildirim gönderme, Netlify Blobs depolama |

## Netlify'a kurulum (bir kez)

1. Netlify'da siteyi aç: **Project configuration → Build & deploy → Link repository** ile bu GitHub deposunu bağla.
2. Ayarları olduğu gibi bırak; `netlify.toml` her şeyi tanımlıyor (yayın klasörü `public`, fonksiyonlar `netlify/functions`). Ortam değişkeni gerekmez.
3. Yayın bitince siteyi aç, **Listem → Bildirimleri aç** de.

Bildirim anahtarları (VAPID) ilk kullanımda otomatik üretilir ve Netlify Blobs'ta saklanır. Listeye ilk başlık eklendiğinde TMDB anahtarı da günlük kontrol için orada saklanır.

## iPhone

iOS'ta web bildirimleri yalnızca ana ekrana eklenmiş sitelerde çalışır: Safari → Paylaş → **Ana Ekrana Ekle**, sonra siteyi ana ekrandaki simgeden açıp bildirimleri aç.

## Bildirim kuralı

Bir başlık listeye eklendiğinde o anki abonelik (flatrate) durumu kaydedilir. Sonraki her kontrolde, daha önce olmayan her yeni **ülke + platform** çifti için bildirim gönderilir. Türkiye, ABD, Almanya ve Hollanda bildirim metninde önce gelir. Bir platform ayrılıp sonra geri gelirse yeniden bildirim gönderilir.
