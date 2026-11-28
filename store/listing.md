# Store listing

Text and images used for the Chrome Web Store, Microsoft Edge Add-ons and Firefox Add-ons (AMO).
Images: `store/images/` (rendered by `node scripts/store-assets.mjs`). Packages: `npm run build` → `dist/*.zip`.

- **Name:** Glint Authenticator
- **Category:** Privacy & Security (Chrome) · Productivity (Edge) · Privacy & Security (Firefox)
- **Homepage / support:** https://github.com/azorkai/glint-authenticator
- **Privacy policy:** https://github.com/azorkai/glint-authenticator/blob/main/PRIVACY.md
- **License:** MIT

## Summary (≤132 characters)

Private, open-source 2FA authenticator. Fills codes on the right site, scans QR codes from screen or images, imports and exports.

## Description (English)

Glint is a private, open-source two-factor authenticator (TOTP) that lives in your browser and keeps your secrets on your device.

ADD ACCOUNTS IN SECONDS
• Scan the page you are on: open a site's "enable 2FA" page and click Scan. The screenshot is decoded on your device.
• Drop, pick or paste (Ctrl+V) screenshots and photos. Several QR codes in one image are all found.
• Account transfer QR codes that hold several accounts are added in one go.
• Manual entry: TOTP, HOTP, Steam Guard, SHA-1/256/512, 6–8 digits, custom period.

SMART, PHISHING-AWARE AUTOFILL
• Detects one-time-code fields, split 6-box inputs and iframes.
• Automatic, Suggest or Off. Also from the popup, the right-click menu or Alt+Shift+F.
• Codes are filled automatically only on sites you approved or known domains of the service. Look-alike domains are never filled automatically.

IMPORT & EXPORT
• Import backups from other authenticator apps or a list of otpauth:// links. The format is detected automatically and duplicates are skipped.
• Export password-encrypted backups, QR codes for your phone or a plain otpauth:// list.

PRIVATE BY DESIGN
• Optional master password: AES-256-GCM with PBKDF2-SHA256 (600,000 iterations) and auto-lock.
• No servers, no accounts, no analytics. Your secrets never leave the browser.
• Service logos: well-known brands are built in; others are fetched once from the service's own website. One switch makes Glint fully offline.
• Web pages never see your secrets.

Light and dark themes, five accent colors, compact mode, blur until hover, next-code preview, pinning and drag & drop ordering. English and Turkish.

Source code: https://github.com/azorkai/glint-authenticator

## Açıklama (Türkçe)

Glint, tarayıcında çalışan, gizli anahtarlarını cihazından çıkarmayan, açık kaynak bir iki adımlı doğrulama (TOTP) uygulamasıdır.

• Bulunduğun sayfadaki QR kodu tek tıkla tara; ekran görüntüsünü ya da fotoğrafı bırak, yapıştır. Görsel cihazında çözülür.
• Birden çok hesap taşıyan aktarım QR kodlarındaki bütün hesapları tek seferde ekler.
• Kodu doğru siteye kendisi doldurur; benzer görünen sahte alan adlarına otomatik doldurma yapmaz.
• Başka doğrulama uygulamalarının yedeklerini içe aktarır; şifreli yedek, telefon için QR ve otpauth:// listesi olarak dışa aktarır.
• İsteğe bağlı ana parola: AES-256-GCM, PBKDF2-SHA256 (600.000 tur), otomatik kilit.
• Sunucu yok, hesap yok, analiz yok; gizli anahtarların tarayıcıdan çıkmaz.
• Servis logoları: bilinen markalar eklentide hazır, kalanlar bir kez servisin kendi sitesinden alınır. Tek anahtarla tamamen çevrimdışı çalışır.

## Store review notes

- Chrome Web Store rejected the first submission for keyword spam (reference "Yellow Argon"): the description listed the names of other authenticator apps. The description and screenshot 5 no longer name other apps; keep it that way.

## Permission justifications (Chrome Web Store)

- **storage:** keeps the encrypted account vault and settings on the device.
- **activeTab:** reads the visible tab when the user clicks Scan, to find a 2FA QR code on screen.
- **scripting:** inserts the fill script into a tab when the user asks to fill a code there and it was not loaded yet.
- **contextMenus:** adds "Fill 2FA code" to the right-click menu.
- **alarms:** locks the vault after the chosen idle time.
- **Host permission (all sites):** detects one-time-code fields on the sites where the user logs in and fills the code, and (optional setting) downloads a service's logo from its own website. No page content or user data is sent anywhere.
- **Remote code:** none. All code is in the package.
- **Data usage:** collects no user data.
