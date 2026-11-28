# Privacy Policy

_Last updated: 2026-11-28_

Glint Authenticator does not collect, transmit, sell or share any data.

- **No servers of ours.** There are no servers, analytics, crash reporting, ads or remote code. Glint never sends your accounts, secrets or codes anywhere.
- **Service logos (optional, on by default).** Logos of well-known services are built into the extension. For other accounts Glint asks the service's own website (the account's saved site, or a site written in its name) for its icon once, and stores the image with the account. These requests carry no cookies, no referrer and no account data, and go only to that service's site and the icon addresses it lists; no third-party icon service is used. Turn off *Settings → Appearance → Fetch logos from service websites* and Glint makes no network requests at all.
- **Your accounts stay in your browser.** Secrets and settings are stored with the browser's extension storage (`storage.local`) on your device. If you set a password, the account list is encrypted (AES-256-GCM, PBKDF2-SHA256 with 600,000 iterations) before it is stored. While unlocked, the derived key is held in memory-only session storage and is discarded when the browser closes or the vault auto-locks.
- **Screen scanning is local.** "Scan this page" takes a screenshot of the visible tab only when you click it, decodes QR codes on your device and discards the image.
- **Web pages.** The content script runs on web pages to recognise one-time-code fields. It never receives your secret keys; it only receives the names of accounts that belong to the current site and, when a fill is requested, the current code.
- **Exports** are files you download yourself. Unencrypted exports contain your secrets in plain text; the extension warns you before creating them.

## Permissions

| Permission | Why |
|---|---|
| `storage` | Save your accounts and settings on your device. |
| `activeTab`, `scripting` | Fill a code into the current page and scan its QR code when you ask. |
| `contextMenus` | "Fill 2FA code" in the right-click menu. |
| `alarms` | Auto-lock timer. |
| Access to websites | Detect 2FA code fields so a code can be suggested or filled, and (if enabled) download a service's logo from its own website. Nothing is read from pages beyond what is needed to find those fields. |

Questions: open an issue on the project's GitHub repository.
