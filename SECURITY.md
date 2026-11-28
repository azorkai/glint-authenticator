# Security

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Use GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
("Security" tab → "Report a vulnerability") on this repository. You will get a reply within a few days.

## Design and threat model

**What Glint protects against**

- *Malicious or compromised web pages.* Pages cannot talk to the extension directly. The content script that runs inside pages never holds secret keys. When it asks the background worker for accounts or a code, the worker decides using the frame URL reported by the browser (`sender.url`), not anything the page says, and only answers for accounts that match that site.
- *Phishing look-alikes.* Codes are filled **automatically** only when the site is one of the account's saved domains or a known domain of the service (`src/lib/brands.js`). A domain whose name merely resembles the issuer (e.g. `github.co` for "GitHub") is shown as a suggestion with a warning and requires a click. Remembering a new site is always an explicit user choice.
- *Someone reading your disk or browser profile.* With a password set, the vault is encrypted with AES-256-GCM using a key derived by PBKDF2-SHA256 (600,000 iterations, random 16-byte salt, fresh IV on every write). The key lives only in `storage.session` (memory) while unlocked and is cleared on browser exit or after the auto-lock timeout.

**What it cannot protect against**

- Malware on your computer, or another malicious extension with broad permissions, while the vault is unlocked.
- Someone with access to your unlocked browser.
- Without a password, secrets are stored unencrypted in the browser profile. The UI says so and recommends setting one.

Keeping the second factor in the same browser as your passwords reduces the protection 2FA gives against device compromise. For the most critical accounts, consider keeping another factor (phone app, hardware key) as well.

## Hardening notes

- Manifest V3, strict CSP (`script-src 'self'`), no remote code, no `eval`. The only network requests are optional logo downloads from a service's own website (no cookies, no referrer); they are stored only as small base64 images, rendered through `<img>` and never executed.
- The only third-party code is vendored and unmodified: jsQR 1.4.0 and qrcode-generator 1.4.4. Built-in brand logos are SVG path data from Simple Icons (CC0).
- Auto-fill never submits forms.
