# Yandex Music Downloader (Firefox)

Unofficial Firefox extension for downloading tracks, albums, playlists, and artist popular tracks from Yandex Music for personal offline use.

> Not affiliated with, endorsed by, or sponsored by Yandex. Users are responsible for complying with applicable copyright laws and terms of service.

## Features

- Download single tracks from track cards, the bottom player bar, My Wave (`Моя волна`), and track modals.
- Bulk download albums, playlists (respecting active playlist filters), and artist track lists.
- Unified download queue with configurable concurrency (1 to 5), startup delay (0 to 3000 ms), automatic retry with exponential backoff for `429`/`5xx`, pause/resume, cancel, and retry failed items.
- Formats: MP3 (192/320 kbps), M4A/AAC (64/192/256 kbps), and FLAC (lossless with configurable fallback).
- Metadata tagging: ID3v2.3 (with `TDAT` and synced `SYLT`), M4A/iTunes atoms, and FLAC Vorbis comments + embedded cover art.
- Optional synced/plain lyrics files (`.lrc` / `.txt`) and album `cover.jpg` files.
- Structured folder output (`tracks/`, `albums/`, `playlists/`, `popular-tracks/`) via Firefox's `downloads.download` API.
- Local download history (up to 1,000 tracks) with "already downloaded" badges, bulk duplicate skipping, search, TXT export, and one-click clear.
- Tracklist export to `.txt`.
- Full keyboard (`Escape` closes queue and restores focus, `:focus-visible` outlines), touch swipe, and `prefers-reduced-motion` support.

## Requirements

- Firefox 140.0 or newer (uses Manifest V2 with `data_collection_permissions`).
- No build step required.

## Install for development

1. Open `about:debugging#/runtime/this-firefox` in Firefox.
2. Click **Load Temporary Add-on…**.
3. Select `extension-firefox/manifest.json`.

## Package `.xpi` for Firefox Add-ons (AMO)

```bash
python3 scripts/pack.py
```

Outputs `dist/yandex-music-downloader-ext-<version>.xpi` ready for upload to [addons.mozilla.org](https://addons.mozilla.org/developers/). See [AMO_LISTING.md](AMO_LISTING.md) for store copy, permission justifications, and reviewer notes.

## Third-party code

- `extension-firefox/src/tag.js` bundles `browser-id3-writer` (MIT License) for client-side ID3v2.3 writing.

## Privacy

Zero telemetry, zero external servers. See [PRIVACY.md](PRIVACY.md).

## License

MIT — see [LICENSE](LICENSE).
