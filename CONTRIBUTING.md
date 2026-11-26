# Contributing

Thanks for helping! A few guidelines keep Glint small, safe and easy to review.

## Ground rules

- **No runtime dependencies and no build step for the extension.** Source in `src/` is what ships. Third-party code goes in `src/vendor/` unmodified, with its license.
- **No network requests.** Not for icons, fonts, analytics or updates.
- **Never send secrets to content scripts.** Anything running inside a web page gets account names and codes only, and only for the matching site.
- Keep the UI accessible (keyboard, focus states, `prefers-reduced-motion`) and translated.

## Workflow

```bash
npm test          # unit tests (no install required)
npm install       # once, for Playwright
npm run build
npm run e2e       # end-to-end test in headless Chromium
```

Please add or update tests with your change. New import formats need a unit test with a small sample file (use made-up secrets only).

## Translations

UI strings live in `src/_locales/<lang>/messages.json`. Copy `en/messages.json`, translate the `message` values, keep the `$1`/`$2` placeholders, and open a pull request.

## Brand domains

To help autofill recognise a service, add it to `src/lib/brands.js` with the domains where its codes are entered. Only add domains owned by that service.
