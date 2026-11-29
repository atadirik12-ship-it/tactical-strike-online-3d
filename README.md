# Tactical Strike Online V19 – Universal Edition

Bu kaynak paket Windows, Linux, macOS, Android ve iOS hedefleri için ortak oyun projesi içerir. Mevcut oyun kodu, silah modelleri ve NPC yapısı korunmuştur.

## Modlar
- **Çevrimdışı:** Giriş ekranındaki “ÇEVRİMDIŞI OYNA” ile yerel NPC oyununa girilir. Donanım ve oyuncu adı cihazın yerel depolamasında tutulur.
- **Çevrimiçi:** Hesapla giriş yaptıktan sonra çevrimiçi sunucu adresi girilir. Sunucu adresi `https://...` biçiminde olmalı ve Socket.IO/oyun API'sini sunmalıdır. Sunucu kaynak kodu `server.js` içindedir; bu kaynak paketi kendiliğinden herkese açık internet sunucusu sağlamaz.

## Masaüstü derleme
Node.js 20+ gerekir. Proje klasöründe `npm install` çalıştırın.
- Windows: `BUILD-WINDOWS.bat` veya `npm run build:win`
- Linux: `chmod +x BUILD-LINUX.sh && ./BUILD-LINUX.sh`
- macOS: `chmod +x BUILD-MAC.command && ./BUILD-MAC.command`
Çıktılar `release/` klasörüne gelir.

## Android
Android Studio, Android SDK ve JDK gerekir. `npm install`, ardından `npm run android` çalıştırın. Android Studio açılınca APK'yı Build menüsünden oluşturun.

## iOS
Yalnızca macOS üzerinde Xcode gerekir. `npm install`, ardından `npm run ios` çalıştırın. Xcode'da imza/Team seçip cihaz veya arşiv derlemesi yapın.

## Önemli sınırlar
- Three.js, GLTF/FBX loader'ları ve Socket.IO tarayıcı istemcisi yerel paketlerden hazırlanır; oyun açılışında CDN gerekmez.
- Offline mod NPC'leri yerel çalıştırır; çevrimiçi oyuncu bağlantısı için ayrıca internette erişilebilir sunucu gerekir.
- Mobil uygulamaların gerçek APK/IPA çıktısı bu ZIP'in içinde hazır değildir; Android SDK/Xcode bulunan ilgili işletim sisteminde derlenmelidir. iOS için macOS + Xcode zorunludur.
- Bu ortamda uygulama cihaz üzerinde çalıştırılarak test edilmedi.


## V19.1 model update
See `V19.1-MODEL-AND-WEAPON-FIX.txt` for the added GLB weapons, rigged NPC soldier, optional town map, weapon-pack keyboard controls, and missing-material fallback.
