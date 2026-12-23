# AMO Submission Checklist & Store Listing

Ready-to-paste copy and review notes for submitting **Yandex Music Downloader** to [addons.mozilla.org](https://addons.mozilla.org/developers/).

## Listing metadata

- **Name**: `Yandex Music Downloader`
- **Slug suggestion**: `ymd-firefox` (note: avoid trademark confusion in branding)
- **Summary** (RU): `Неофициальное расширение для скачивания треков из Яндекс.Музыки с очередью загрузок, историей и тегами.`
- **Summary** (EN): `Unofficial extension for downloading Yandex Music tracks with a queue, local history, and metadata tagging.`
- **Category**: `Music & Video` (or `Download Management`)
- **License**: `MIT`
- **Homepage / Support URL**: `https://github.com/T58574/yandex-music-downloader-ext`
- **Privacy Policy**: Link to `https://github.com/T58574/yandex-music-downloader-ext/blob/main/PRIVACY.md`
- **Data collection**: `None` (declared via `browser_specific_settings.gecko.data_collection_permissions.required = ["none"]`).

## Notes for AMO reviewer

Paste this into the "Notes to Reviewer" field during upload:

> This is an unofficial personal-use downloader for Yandex Music (`music.yandex.{ru,by,kz,uz,com}`). It collects zero user data and contacts no external servers other than Yandex Music endpoints (`api.music.yandex.*` and `*.strm.yandex.net`).
>
> **Permissions justification:**
> - `storage`: saves user settings and optional local download history (never transmitted externally).
> - `downloads`: saves audio files, lyrics, and cover art into user-configured subdirectories inside Downloads (`browser.downloads.download`).
> - `api.music.yandex.*` / `*.strm.yandex.net`: fetches track metadata, stream URLs, lyrics, and audio bytes directly from the user's active session.
>
> **Architecture:**
> - No build step or custom obfuscation. All extension scripts (`sw.js`, `shared.js`, `media.js`, `queue.js`, `content.js`, `page-script.js`, `options/options.js`) are unminified plain JavaScript.
> - `src/page-script.js` is injected into the Yandex Music page solely to read React props for track IDs and render download buttons and the queue UI. Cross-world communication uses `CustomEvent` on `document` with primitive JSON strings (no `eval`, no `cloneInto`, no remote code).
> - Dynamic queue and history rows are built via `createElement` / `textContent` / `replaceChildren` (no dynamic `innerHTML`).
> - `src/tag.js` is the unmodified `browser-id3-writer` (MIT License) bundle used for client-side ID3v2.3 tagging of MP3 files.

## Pre-upload steps

1. Run `python3 scripts/pack.py` to build `dist/yandex-music-downloader-ext-1.0.0.xpi`.
2. (Recommended) Run Mozilla's official linter if Node/npm is available:
   ```bash
   npx --yes addons-linter dist/yandex-music-downloader-ext-1.0.0.xpi
   ```
3. Upload `dist/yandex-music-downloader-ext-1.0.0.xpi` to AMO and attach `README.md` screenshots of the player button, queue drawer, and options page.
4. Keep an eye on AMO policy feedback regarding trademark usage (`Yandex`) and media downloading rights; be prepared to rename to a generic title (e.g., `YMD Audio Downloader`) if a reviewer requests it.
