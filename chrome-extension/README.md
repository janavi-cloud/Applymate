# ApplyMate AI Chrome extension

Manifest V3 extension that will connect to a signed-in ApplyMate account,
detect fields on supported job application pages, and fill values the user
has approved. It never submits a form, and never bypasses CAPTCHA, OTP or
login checks.

## Current state

Only `manifest.json` exists. It declares no permissions, so Chrome accepts
it as a valid extension that does nothing yet. Phase 10 adds:

| File | Purpose |
| --- | --- |
| `popup.html`, `popup.js`, `styles.css` | Connect account, start detection, review and approve values |
| `background.js` | Service worker: holds the extension session and calls the backend |
| `content.js` | Reads form fields on the page and fills approved values |
| `icons/` | 16, 32, 48 and 128 px PNG icons |

Host permissions will be limited to the sites that are actually supported
(see `docs/` once Phase 12 is done). The extension will never contain the
Supabase service-role key or the Gemini API key: it only talks to the
ApplyMate backend with a short-lived session.

## Load it in Chrome (developer mode)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose this `chrome-extension` folder.
