# Store listing

Text and images used for the Chrome Web Store, Microsoft Edge Add-ons and Firefox Add-ons (AMO).
Images: `store/images/` (rendered by `node scripts/store-assets.mjs`). Packages: `npm run build` → `dist/*.zip`.

- **Name:** Glint Authenticator
- **Category:** Productivity (Chrome, Edge) · Privacy & Security (Firefox)
- **Homepage / support:** https://github.com/azorkai/glint-authenticator
- **Privacy policy:** https://github.com/azorkai/glint-authenticator/blob/main/PRIVACY.md
- **License:** MIT

## Summary (≤132 characters)

Private, open-source 2FA authenticator. Fills codes on the right site, scans QR codes from screen or images, imports and exports.

## Description (English)

Glint is a private, open-source two-factor authenticator (TOTP) that lives in your browser and works fully offline.

ADD ACCOUNTS IN SECONDS
• Scan the page you are on: open a site's "enable 2FA" page and click Scan. The screenshot is decoded on your device.
• Drop, pick or paste (Ctrl+V) screenshots and photos. Several QR codes in one image are all found.
• Google Authenticator transfer QR codes are decoded into all of their accounts at once.
• Manual entry: TOTP, HOTP, Steam Guard, SHA-1/256/512, 6–8 digits, custom period.

SMART, PHISHING-AWARE AUTOFILL
• Detects one-time-code fields, split 6-box inputs and iframes.
• Automatic, Suggest or Off. Also from the popup, the right-click menu or Alt+Shift+F.
• Codes are filled automatically only on sites you approved or known domains of the service. Look-alike domains are never filled automatically.

IMPORT & EXPORT
• Import Glint, Aegis, 2FAS, andOTP, Bitwarden, Google Authenticator, Ente, Proton and any otpauth:// list. The format is detected automatically and duplicates are skipped.
• Export password-encrypted backups, QR codes for your phone, Aegis JSON or a plain otpauth:// list.

PRIVATE BY DESIGN
• Optional master password: AES-256-GCM with PBKDF2-SHA256 (600,000 iterations) and auto-lock.
• No servers, no accounts, no analytics, no network requests.
• Web pages never see your secrets.

Light and dark themes, five accent colors, compact mode, blur until hover, next-code preview, pinning and drag & drop ordering. English and Turkish.

Source code: https://github.com/azorkai/glint-authenticator

## Açıklama (Türkçe)

Glint, tarayıcında çalışan, tamamen çevrimdışı, açık kaynak bir iki adımlı doğrulama (TOTP) uygulamasıdır.

• Bulunduğun sayfadaki QR kodu tek tıkla tara; ekran görüntüsünü ya da fotoğrafı bırak, yapıştır. Görsel cihazında çözülür.
• Google Authenticator aktarım QR kodlarındaki bütün hesapları tek seferde ekler.
• Kodu doğru siteye kendisi doldurur; benzer görünen sahte alan adlarına otomatik doldurma yapmaz.
• Glint, Aegis, 2FAS, andOTP, Bitwarden, Google Authenticator, Ente, Proton yedeklerini içe aktarır; şifreli yedek, telefon için QR, Aegis JSON ve otpauth:// listesi olarak dışa aktarır.
• İsteğe bağlı ana parola: AES-256-GCM, PBKDF2-SHA256 (600.000 tur), otomatik kilit.
• Sunucu yok, hesap yok, analiz yok, ağ isteği yok.

## Permission justifications (Chrome Web Store)

- **storage:** keeps the encrypted account vault and settings on the device.
- **activeTab:** reads the visible tab when the user clicks Scan, to find a 2FA QR code on screen.
- **scripting:** inserts the fill script into a tab when the user asks to fill a code there and it was not loaded yet.
- **contextMenus:** adds "Fill 2FA code" to the right-click menu.
- **alarms:** locks the vault after the chosen idle time.
- **Host permission (all sites):** detects one-time-code fields on the sites where the user logs in and fills the code. No page content is sent anywhere.
- **Remote code:** none. All code is in the package.
- **Data usage:** collects no user data.
