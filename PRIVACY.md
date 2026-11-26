# Privacy Policy

_Last updated: 2026-11-26_

Glint Authenticator does not collect, transmit, sell or share any data.

- **No network access.** The extension makes no network requests. There are no servers, analytics, crash reporting, ads or remote code.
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
| Access to websites | Detect 2FA code fields so a code can be suggested or filled. Nothing is read from pages beyond what is needed to find those fields. |

Questions: open an issue on the project's GitHub repository.
