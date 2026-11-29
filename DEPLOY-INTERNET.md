# Tactical Strike Online V19 — İnternete yayınlama

## Bu pakette ne var?
- Tanıtım sayfası: `/`
- Oyun: `/play`
- Platform indirme sayfası: `/downloads` (derlenmiş paketler şimdilik mevcut değil)
- Oyun sunucusu ve Socket.IO: aynı Node.js servisi
- Sağlık kontrolü: `/health`

## Render ile yayınlama
1. Bu klasörü GitHub'da yeni ve **public olmayan** bir depoya yükle.
2. Render hesabında **New + → Blueprint** seç ve depoyu bağla.
3. Render `render.yaml` içindeki web servisini ve kalıcı diski oluşturur.
4. Deploy tamamlanınca Render'ın verdiği `https://....onrender.com` adresini aç.
5. `/` tanıtım sitesi, `/play` oyun olur.

`render.yaml` kalıcı kullanıcı verileri için 1 GB disk tanımlar. Bu disk ücretli Render planı gerektirebilir. Ücretsiz planda kalıcı disk yoksa kullanıcı kayıtlarının yeniden başlatmada kaybolabileceğini unutma.

## Yayın öncesi kritik notlar
- Artık varsayılan `admin / 29102012` hesabı oluşturulmuyor. Kullanıcılar kendileri kayıt olur. Eski yerel `data/users.json` içindeki eski hesapları bu pakete taşımayın.
- Online oyun, hesap oturumu ve Socket.IO aynı sunucuyu kullanır. Harici bir online sunucu ayrıca tanımlamaya gerek yoktur; oyundaki sunucu adresi alanı dağıtım adresin olmalıdır.
- Sunucu şu anda bellekte oturum tutar. Sunucu yeniden başlarsa oyuncular tekrar giriş yapmalıdır.
- Çoklu sunucu instance/ölçekleme için ortak oturum deposu ve paylaşımlı Socket.IO adapter henüz eklenmedi; Render instance sayısını 1 tut.
- İlk yayın öncesi gerçek tarayıcıda kayıt, giriş, `/play`, NPC, model yükleme ve iki ayrı tarayıcıdan multiplayer testlerini yap.
- `public/site.css` içindeki Google Fonts satırı yalnızca tanıtım sayfasının fontu içindir. Oyun ekranı yerel Three.js hazırlığına bağlıdır.
- APK/EXE/DMG/AppImage/IPA henüz üretilmiş değildir. İndirme sayfası bunları dürüstçe “Yakında” gösterir.
