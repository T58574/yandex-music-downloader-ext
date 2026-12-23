(() => {
  const usePromiseApi =
    typeof globalThis.browser !== 'undefined' &&
    typeof globalThis.browser.runtime?.getURL === 'function';
  const ext = usePromiseApi ? globalThis.browser : globalThis.chrome;

  const YMD = (globalThis.YMD = globalThis.YMD || {});

  YMD.ext = ext;

  YMD.DEFAULT_SETTINGS = {
    quality: 'hq',
    format: 'mp3',
    fallbackFormat: 'mp3',
    tags: true,
    lyrics: false,
    saveLyricsFile: false,
    folder: false,
    path: 'YMD',
    position: false,
    cover: '400x400',
    saveCoverFile: false,
    coverFileSize: '1000x1000',
    logLevel: 'off',
    multithread: true,
    maxConcurrent: 3,
    queueDelayMs: 400,
    unicodeFilenames: false,
    skipDownloaded: true,
  };

  YMD.HISTORY_KEY = 'downloadedHistory';
  YMD.HISTORY_MAX_ITEMS = 1000;

  YMD.HEADERS = {
    'x-yandex-music-client': 'YandexMusicWebNext/1.0.0',
    'x-yandex-music-without-invocation-info': '1',
    'X-Requested-With': 'XMLHttpRequest',
  };

  YMD.SIGN_SECRET = '7tvSmFbyf5hJnIHhCimDDD';
  YMD.MIME_BINARY = 'application/octet-stream';

  const LOG_LEVELS = {
    off: 0,
    error: 1,
    warn: 2,
    info: 3,
    debug: 4,
  };

  let currentLogLevel = 'off';

  function normalizeLogLevel(level) {
    return typeof level === 'string' && level in LOG_LEVELS ? level : 'off';
  }

  YMD.setLogLevel = function setLogLevel(level) {
    currentLogLevel = normalizeLogLevel(level);
  };

  YMD.getLogLevel = function getLogLevel() {
    return currentLogLevel;
  };

  YMD.storageGet = function storageGet(keys) {
    if (usePromiseApi) {
      return ext.storage.local
        .get(keys)
        .then((value) => value || {})
        .catch((err) => {
          console.error('[YMD] storage.get failed', err);
          return {};
        });
    }
    return new Promise((resolve) => {
      try {
        ext.storage.local.get(keys, (value) => {
          if (ext.runtime.lastError) {
            console.error('[YMD] storage.get failed', ext.runtime.lastError);
            resolve({});
          } else {
            resolve(value || {});
          }
        });
      } catch (err) {
        console.error('[YMD] storage.get failed', err);
        resolve({});
      }
    });
  };

  YMD.storageSet = function storageSet(items) {
    if (usePromiseApi) {
      return ext.storage.local.set(items).catch((err) => {
        console.error('[YMD] storage.set failed', err);
      });
    }
    return new Promise((resolve) => {
      try {
        ext.storage.local.set(items, () => {
          if (ext.runtime.lastError) {
            console.error('[YMD] storage.set failed', ext.runtime.lastError);
          }
          resolve();
        });
      } catch (err) {
        console.error('[YMD] storage.set failed', err);
        resolve();
      }
    });
  };

  YMD.sendMessage = function sendMessage(payload, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('Extension background request timed out'));
      }, timeoutMs);

      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(value);
      };

      try {
        if (usePromiseApi) {
          ext.runtime
            .sendMessage(payload)
            .then((response) => finish(resolve, response))
            .catch((err) => finish(reject, err));
          return;
        }
        ext.runtime.sendMessage(payload, (response) => {
          if (ext.runtime.lastError) {
            finish(reject, new Error(ext.runtime.lastError.message));
          } else {
            finish(resolve, response);
          }
        });
      } catch (err) {
        finish(reject, err);
      }
    });
  };

  YMD.loadLogLevel = async function loadLogLevel() {
    const data = await YMD.storageGet('logLevel');
    YMD.setLogLevel(data.logLevel);
  };

  YMD.log = {
    error(...args) {
      if (LOG_LEVELS[currentLogLevel] >= LOG_LEVELS.error) console.error('[YMD]', ...args);
    },
    warn(...args) {
      if (LOG_LEVELS[currentLogLevel] >= LOG_LEVELS.warn) console.warn('[YMD]', ...args);
    },
    info(...args) {
      if (LOG_LEVELS[currentLogLevel] >= LOG_LEVELS.info) console.info('[YMD]', ...args);
    },
    debug(...args) {
      if (LOG_LEVELS[currentLogLevel] >= LOG_LEVELS.debug) console.debug('[YMD]', ...args);
    },
  };

  YMD.getApiHost = function getApiHost() {
    const host = typeof location !== 'undefined' ? location.host : '';
    const match = host.match(/music\.yandex\.([a-z]+)/i);
    return match?.[1] ? `api.music.yandex.${match[1]}` : 'api.music.yandex.ru';
  };

  YMD.getOrigin = function getOrigin() {
    const host = typeof location !== 'undefined' ? location.host : 'music.yandex.ru';
    return `https://${host}`;
  };

  YMD.normalizeTrackId = function normalizeTrackId(rawId) {
    if (rawId === null || rawId === undefined) return '';
    return String(rawId).split(':')[0].trim();
  };

  const INVALID_FS_CHARS = /[?:"<>/\\|*]/g;
  const UNICODE_LOOKALIKES = {
    '?': '？',
    ':': '：',
    '"': '＂',
    '<': '＜',
    '>': '＞',
    '/': '⧸',
    '\\': '⧹',
    '|': '｜',
    '*': '＊',
  };

  YMD.replaceInvalidChars = function replaceInvalidChars(value, options) {
    return String(value || '').replace(INVALID_FS_CHARS, (ch) =>
      options?.unicodeLookalikes ? UNICODE_LOOKALIKES[ch] : '_'
    );
  };

  YMD.sanitizeFilenamePart = function sanitizeFilenamePart(value, options) {
    return YMD.replaceInvalidChars(value, options)
      .replace(/^\s+/, '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '_');
  };

  YMD.sanitizeFolderSegment = function sanitizeFolderSegment(value, options) {
    return (
      YMD.replaceInvalidChars(value, options)
        .replace(/[\x00-\x1f\x7f]|[\u200B-\u200D\uFEFF]/g, '_')
        .trim()
        .replace(/[.\s]+$/g, '')
        .trim() || '_'
    );
  };

  YMD.formatTrackTitle = function formatTrackTitle(title, version) {
    const baseTitle = String(title || '').trim() || 'Unknown Track';
    const cleanVersion = String(version || '').trim();
    if (!cleanVersion || baseTitle.toLowerCase().includes(cleanVersion.toLowerCase())) {
      return baseTitle;
    }
    return `${baseTitle} (${cleanVersion})`;
  };

  YMD.codecToExtension = function codecToExtension(codec) {
    const normalized = String(codec || '').toLowerCase();
    if (normalized.includes('flac')) return 'flac';
    if (normalized.includes('mp4') || normalized === 'm4a') return 'm4a';
    return 'mp3';
  };

  YMD.buildFolderPath = function buildFolderPath(rootPath, context, options) {
    const cleanRoot = String(rootPath || '')
      .split(/[/\\]+/)
      .map((seg) => YMD.sanitizeFolderSegment(seg))
      .filter(Boolean)
      .join('/');

    if (!cleanRoot) return '';
    if (!context) return `${cleanRoot}/tracks/`;

    const title = YMD.sanitizeFolderSegment(context.title, options);
    if (context.type === 'artistPopularTracks') {
      return `${cleanRoot}/popular-tracks/${YMD.sanitizeFolderSegment(context.artistName || context.title, options)}/`;
    }
    if (context.type === 'playlist') {
      return `${cleanRoot}/playlists/${title}/`;
    }
    if (context.type === 'album') {
      const year = String(context.year || '').trim();
      const folderName = year && !title.includes(`(${year})`) ? `${title} (${year})` : title;
      return `${cleanRoot}/albums/${YMD.sanitizeFolderSegment(folderName, options)}/`;
    }
    return `${cleanRoot}/tracks/`;
  };

  YMD.formatPositionPrefix = function formatPositionPrefix(position, context) {
    if (!context || !position || position <= 0) return '';
    const width = Math.max(2, String(context.totalTracks || 0).length);
    return `${String(position).padStart(width, '0')}. `;
  };

  YMD.hmacSha256Base64 = async function hmacSha256Base64(payload) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(YMD.SIGN_SECRET),
      { name: 'HMAC', hash: { name: 'SHA-256' } },
      false,
      ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
    return btoa(String.fromCharCode(...new Uint8Array(sig)));
  };

  YMD.fetchWithTimeout = async function fetchWithTimeout(url, options = {}, timeoutMs = 15000, externalSignal) {
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        const err = new Error('Download cancelled');
        err.name = 'AbortError';
        err.cancelled = true;
        throw err;
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
      if (timedOut) {
        const timeoutErr = new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
        timeoutErr.name = 'TimeoutError';
        timeoutErr.status = 504;
        throw timeoutErr;
      }
      if (externalSignal?.aborted) {
        const cancelErr = new Error('Download cancelled');
        cancelErr.name = 'AbortError';
        cancelErr.cancelled = true;
        throw cancelErr;
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };

  // Pass a primitive JSON string via CustomEvent on document so payloads cross
  // Firefox Xray boundaries cleanly without cloneInto/postMessage quirks.
  YMD.emit = function emit(name, detail) {
    let serialized = 'null';
    try {
      serialized = JSON.stringify(detail === undefined ? null : detail);
    } catch (err) {
      console.error('[YMD] Failed to serialize event', name, err);
    }
    const target = typeof document !== 'undefined' ? document : window;
    target.dispatchEvent(new CustomEvent(name, { detail: serialized }));
  };

  YMD.onPageMessage = function onPageMessage(eventName, handler) {
    const target = typeof document !== 'undefined' ? document : window;
    target.addEventListener(eventName, (event) => {
      let detail = {};
      try {
        if (typeof event.detail === 'string') {
          detail = JSON.parse(event.detail) || {};
        } else if (event.detail && typeof event.detail === 'object') {
          detail = event.detail;
        }
      } catch (err) {
        console.error('[YMD] Failed to parse page event', eventName, err);
        return;
      }
      try {
        handler(detail);
      } catch (err) {
        console.error('[YMD] Page event handler failed', eventName, err);
      }
    });
  };

  YMD.toast = function toast(message, kind = 'info') {
    YMD.emit('ymd:toast', { message: String(message || ''), kind });
  };

  YMD.sleep = function sleep(ms, signal) {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      if (signal?.aborted) {
        resolve();
        return;
      }
      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
    });
  };
})();
