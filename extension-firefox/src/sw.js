(() => {
  const usePromiseApi =
    typeof globalThis.browser !== 'undefined' &&
    typeof globalThis.browser.runtime?.getURL === 'function';
  const ext = usePromiseApi ? globalThis.browser : globalThis.chrome;

  const LOG_LEVELS = {
    off: 0,
    error: 1,
    warn: 2,
    info: 3,
    debug: 4,
  };

  const DEFAULT_SETTINGS = {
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

  const API_TIMEOUT_MS = 15000;
  const BLOB_REVOKE_FALLBACK_MS = 120000;
  const activeBlobUrls = new Map();

  function normalizeLogLevel(level) {
    return typeof level === 'string' && level in LOG_LEVELS ? level : 'off';
  }

  async function log(level, ...args) {
    try {
      const data = await storageGet('logLevel');
      if (LOG_LEVELS[normalizeLogLevel(data?.logLevel)] >= LOG_LEVELS[level]) {
        const method = level === 'debug' ? 'debug' : level;
        console[method]('[YMD bg]', ...args);
      }
    } catch {
      // ignore logging failures
    }
  }

  function storageGet(keys) {
    if (usePromiseApi) {
      return ext.storage.local.get(keys).then((value) => value || {}).catch(() => ({}));
    }
    return new Promise((resolve) => {
      try {
        ext.storage.local.get(keys, (value) => {
          if (ext.runtime.lastError) resolve({});
          else resolve(value || {});
        });
      } catch {
        resolve({});
      }
    });
  }

  function storageSet(items) {
    if (usePromiseApi) {
      return ext.storage.local.set(items).catch(() => {});
    }
    return new Promise((resolve) => {
      try {
        ext.storage.local.set(items, () => resolve());
      } catch {
        resolve();
      }
    });
  }

  async function ensureDefaults() {
    const existing = await storageGet(Object.keys(DEFAULT_SETTINGS));
    const missing = {};
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      if (existing[key] === undefined) {
        missing[key] = value;
      }
    }
    if (Object.keys(missing).length > 0) {
      await storageSet(missing);
    }
  }

  function fetchWithTimeout(url, options, timeoutMs = API_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
  }

  function revokeLater(downloadId, url) {
    if (typeof downloadId === 'number') {
      activeBlobUrls.set(downloadId, url);
    }
    setTimeout(() => {
      if (typeof downloadId === 'number' && !activeBlobUrls.has(downloadId)) return;
      if (typeof downloadId === 'number') activeBlobUrls.delete(downloadId);
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }, BLOB_REVOKE_FALLBACK_MS);
  }

  if (ext.downloads?.onChanged) {
    ext.downloads.onChanged.addListener((delta) => {
      const state = delta?.state?.current;
      if (state !== 'complete' && state !== 'interrupted') return;
      const url = activeBlobUrls.get(delta.id);
      if (!url) return;
      activeBlobUrls.delete(delta.id);
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    });
  }

  async function handleDownloadFile(message) {
    if (!ext.downloads?.download) {
      return { ok: false, error: 'downloads API unavailable' };
    }
    const { buffer, mimeType, filename } = message;
    if (!buffer || !filename) {
      return { ok: false, error: 'missing buffer or filename' };
    }
    const cleanFilename = String(filename).replace(/^[/\\]+/, '');
    const blob = new Blob([buffer], { type: mimeType || 'application/octet-stream' });
    const blobUrl = URL.createObjectURL(blob);

    try {
      const opts = {
        url: blobUrl,
        filename: cleanFilename,
        conflictAction: 'uniquify',
        saveAs: false,
      };
      const downloadId = usePromiseApi
        ? await ext.downloads.download(opts)
        : await new Promise((resolve, reject) => {
            ext.downloads.download(opts, (id) => {
              if (ext.runtime.lastError) reject(new Error(ext.runtime.lastError.message));
              else resolve(id);
            });
          });
      revokeLater(downloadId, blobUrl);
      return { ok: true, downloadId };
    } catch (err) {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // ignore
      }
      await log('warn', 'downloads.download failed', cleanFilename, err?.message || err);
      return { ok: false, error: err?.message || String(err) };
    }
  }

  ext.browserAction.onClicked.addListener(() => {
    const url = ext.runtime.getURL('src/options/options.html');
    const result = ext.tabs.create({ url });
    if (result && typeof result.catch === 'function') {
      result.catch(() => {});
    }
  });

  ext.runtime.onInstalled.addListener(async (details) => {
    if (details?.reason === 'install') {
      try {
        ext.tabs.create({ url: ext.runtime.getURL('src/welcome/welcome.html') });
      } catch {
        // ignore
      }
    }
    await ensureDefaults();
  });

  ext.runtime.onStartup.addListener(async () => {
    await ensureDefaults();
  });

  ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (message.message === 'downloadInfo') {
      fetchWithTimeout(message.url, { headers: message.headers || {} })
        .then(async (response) => {
          if (!response.ok) {
            sendResponse({ error: `HTTP ${response.status}`, status: response.status });
            return;
          }
          try {
            sendResponse(await response.json());
          } catch {
            sendResponse({ error: 'Invalid JSON response from Yandex API' });
          }
        })
        .catch((err) => {
          log('error', 'API proxy fetch failed', err);
          sendResponse({
            error: err?.name === 'AbortError' ? 'API request timed out' : String(err?.message || err),
          });
        });
      return true;
    }

    if (message.message === 'downloadFile') {
      handleDownloadFile(message)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true;
    }

    return false;
  });
})();
