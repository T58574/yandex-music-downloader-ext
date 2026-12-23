# AMO Submission Checklist & Store Listing

Ready-to-paste copy and review notes for submitting **Yandex Music Downloader** to [addons.mozilla.org](https://addons.mozilla.org/developers/).

## Listing metadata

- **Name**: `Yandex Music Downloader`
- **Add-on ID (`gecko.id`)**: `yandex-music-downloader-ext@t58574.github.io`
- **Summary (RU)**: `Неофициальное расширение для скачивания треков из Яндекс.Музыки с очередью загрузок, историей и тегами.`
- **Summary (EN)**: `Unofficial extension for downloading Yandex Music tracks with a queue, local history, and metadata tagging.`
- **Categories**: `Управление скачиванием файлов` (`Download Management`) and `Фотографии, музыка и видео` (`Photos, Music & Videos`)
- **Compatibility**: Desktop **Firefox** only (`strict_min_version: 140.0`)
- **License**: `MIT`
- **Support / Homepage URL**: `https://github.com/T58574/yandex-music-downloader-ext`
- **Privacy Policy URL**: `https://github.com/T58574/yandex-music-downloader-ext/blob/main/PRIVACY.md`
- **Data collection**: `None` (`data_collection_permissions.required = ["none"]`)

## Description (RU, AMO-safe Markdown)

```markdown
Неофициальное расширение для удобного личного скачивания треков, альбомов, плейлистов и популярных треков артистов из **Яндекс.Музыки** прямо в браузере.

**Что умеет:**
- **Кнопки везде, где слушаете** — на карточках треков, в нижнем плеере, в **Моей волне**, в окне трека и в шапках альбомов/плейлистов (с сохранением активного фильтра плейлиста).
- **Умная очередь загрузок** — плавающая панель с прогрессом, паузой и возобновлением, отменой отдельных треков и всей очереди, повтором ошибок, лимитом потоков (`1–5`), задержкой между стартами (`0–3000 мс`) и автоповтором при `429`/`5xx`.
- **Качество и форматы** — `MP3` (192 / 320 kbps), `M4A/AAC` (64 / 192 / 256 kbps) и `FLAC` (Lossless с автоматическим переключением на запасной формат).
- **Полноценные метатеги** — ID3v2.3 (`TDAT` и синхронные тексты `SYLT`), атомы M4A/iTunes, Vorbis Comments для FLAC и встроенная обложка (до `1000×1000`).
- **Файлы и структура библиотеки** — автоматическая раскладка по папкам `tracks/`, `albums/`, `playlists/` и `popular-tracks/`, нумерация треков, Unicode-аналоги спецсимволов, сохранение обложки `cover.jpg` и текстов `.lrc`/`.txt`, экспорт списка треков в `.txt`.
- **История скачанных треков** — до 1 000 записей локально в браузере: зелёная отметка на уже скачанных треках, пропуск дубликатов при массовой загрузке, поиск, экспорт в `.txt` и очистка в один двойной клик.
- **Продуманное управление** — горячее закрытие очереди по `Escape` с возвратом фокуса, поддержка свайпов и системной настройки *prefers-reduced-motion*.

**Приватность:**
Расширение **не собирает и не отправляет** никакие данные, телеметрию или историю браузера на сторонние серверы. Все настройки и история хранятся исключительно локально в `browser.storage.local`.

**Отказ от ответственности:**
Проект не аффилирован с Яндексом и не поддерживается им. Расширение предназначено только для личного использования; ответственность за соблюдение авторских прав и условий сервиса несёт пользователь.

Исходный код и поддержка: [GitHub — yandex-music-downloader-ext](https://github.com/T58574/yandex-music-downloader-ext)
```

## Notes for AMO reviewer

```text
Unofficial personal-use downloader for Yandex Music (music.yandex.{ru,by,kz,uz,com}). Collects zero user data and only contacts Yandex Music endpoints (api.music.yandex.* and *.strm.yandex.net).

Permissions:
- storage: saves user settings and optional local download history (never transmitted externally).
- downloads: saves audio files, cover art, and lyrics into user-configured subdirectories inside Downloads (browser.downloads.download).
- api.music.yandex.* / *.strm.yandex.net: fetches track metadata, stream URLs, lyrics, and audio bytes directly from the user's signed-in session.

Architecture & source:
- No build step or custom obfuscation. All extension scripts (sw.js, shared.js, media.js, queue.js, content.js, page-script.js, options/options.js) are unminified plain JavaScript.
- src/page-script.js reads React props for track IDs and renders buttons/queue UI. Cross-world communication uses CustomEvent on document with primitive JSON strings (no eval, no cloneInto, no remote code).
- Dynamic UI uses createElement/textContent/replaceChildren; static SVGs use DOMParser (image/svg+xml). Zero innerHTML assignments anywhere in src/.
- src/tag.js is the unmodified browser-id3-writer bundle (MIT License) for client-side ID3v2.3 tagging of MP3 files.
- Full source: https://github.com/T58574/yandex-music-downloader-ext
```

## Pre-upload steps

1. Run `python3 scripts/pack.py` to build `dist/yandex-music-downloader-ext-1.0.0.xpi`.
2. Run `npx --yes addons-linter dist/yandex-music-downloader-ext-1.0.0.xpi` (expect `0 errors / 0 notices / 0 warnings`).
3. Upload `dist/yandex-music-downloader-ext-1.0.0.xpi` to AMO and attach screenshots of the player button, queue drawer, and options page.
