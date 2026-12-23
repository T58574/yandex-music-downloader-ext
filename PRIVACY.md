# Privacy Policy

Yandex Music Downloader (`yandex-music-downloader-ext`) does **not** collect, transmit, sell, or share any personal data, telemetry, analytics, or browsing history with any developer-controlled or third-party server.

## Data stored locally

All data is kept strictly inside your browser using `browser.storage.local`:

- Extension preferences (audio format, bitrate, concurrency, delay, folder layout, tagging options, log level).
- Optional download history (up to the 1,000 most recently downloaded tracks: track ID, title, artist, album, format, timestamp) used to display "already downloaded" badges and skip duplicates during bulk downloads. You can export or clear this history at any time from the extension settings page.

## Network requests

The extension only contacts Yandex Music domains that you already use while signed in (`music.yandex.*`, `api.music.yandex.*`, and `*.strm.yandex.net`) to resolve stream metadata, cover art, lyrics, and audio files directly into your local Downloads folder.

## Contact

For questions or removal requests, open an issue in the project repository: https://github.com/T58574/yandex-music-downloader-ext/issues
