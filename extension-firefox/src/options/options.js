(() => {
  const usePromiseApi =
    typeof globalThis.browser !== 'undefined' &&
    typeof globalThis.browser.runtime?.getURL === 'function';
  const ext = usePromiseApi ? globalThis.browser : globalThis.chrome;

  const DEFAULTS = {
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

  const HISTORY_KEY = 'downloadedHistory';

  const el = {
    versionBadge: document.getElementById('versionBadge'),
    format: document.getElementById('audioFormat'),
    fallbackRow: document.getElementById('fallbackRow'),
    fallback: document.getElementById('fallbackFormat'),
    bitrateRow: document.getElementById('bitrateRow'),
    quality: document.getElementById('bitrateQuality'),
    bitrateLq: document.getElementById('bitrateLq'),
    bitrateNq: document.getElementById('bitrateNq'),
    bitrateHq: document.getElementById('bitrateHq'),
    cover: document.getElementById('coverSize'),
    logLevel: document.getElementById('logLevel'),
    multithread: document.getElementById('multithread'),
    concurrencyRow: document.getElementById('concurrencyRow'),
    maxConcurrent: document.getElementById('maxConcurrent'),
    queueDelayMs: document.getElementById('queueDelayMs'),
    tags: document.getElementById('tags'),
    lyrics: document.getElementById('lyrics'),
    saveLyricsFile: document.getElementById('saveLyricsFile'),
    position: document.getElementById('position'),
    unicodeFilenames: document.getElementById('unicodeFilenames'),
    folder: document.getElementById('userFolder'),
    folderPanel: document.getElementById('folderPanel'),
    folderName: document.getElementById('folderName'),
    saveCoverFile: document.getElementById('saveCoverFile'),
    coverFileResolutionRow: document.getElementById('coverFileResolutionRow'),
    coverFileSize: document.getElementById('coverFileSize'),
    folderSchema: document.getElementById('folderSchema'),
    savedIndicator: document.getElementById('savedIndicator'),
    skipDownloaded: document.getElementById('skipDownloaded'),
    historyCount: document.getElementById('historyCount'),
    historySearch: document.getElementById('historySearch'),
    historyExport: document.getElementById('historyExport'),
    historyClear: document.getElementById('historyClear'),
    historyList: document.getElementById('historyList'),
  };

  let historyMap = {};
  let clearArmed = false;
  let clearTimer = null;

  let savedTimer = null;

  function showSaved() {
    el.savedIndicator.classList.add('is-visible');
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => el.savedIndicator.classList.remove('is-visible'), 1400);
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

  function storageSet(patch) {
    if (usePromiseApi) {
      return ext.storage.local.set(patch).then(() => showSaved()).catch(() => {});
    }
    return new Promise((resolve) => {
      try {
        ext.storage.local.set(patch, () => {
          showSaved();
          resolve();
        });
      } catch {
        resolve();
      }
    });
  }

  function sanitizeFolderName(value) {
    return String(value || '')
      .replace(/[^a-zA-Z0-9а-яА-ЯёЁ\s\-_]/g, '')
      .replace(/\s{2,}/g, ' ')
      .trimStart();
  }

  function updateSchemaPreview() {
    const root = (el.folderName.value || 'YMD').trim() || 'YMD';
    const index = el.position.checked ? '01. ' : '';
    const extName = el.format.value === 'flac' ? '.flac' : el.format.value === 'm4a' ? '.m4a' : '.mp3';
    const albumBlock = el.saveCoverFile.checked
      ? `├── cover.jpg\n    │       └── ${index}Исполнитель - Трек${extName}`
      : `└── ${index}Исполнитель - Трек${extName}`;

    el.folderSchema.textContent =
      `Downloads/\n` +
      `└── ${root}/\n` +
      `    ├── tracks/\n` +
      `    │   └── Исполнитель - Трек${extName}\n` +
      `    ├── albums/\n` +
      `    │   └── Название Альбома (2026)/\n` +
      `    │       ${albumBlock}\n` +
      `    └── playlists/\n` +
      `        └── Название Плейлиста/\n` +
      `            └── ${index}Исполнитель - Трек${extName}`;
  }

  function syncVisibility() {
    const format = el.format.value;
    const isFlac = format === 'flac';
    const isM4a = format === 'm4a';

    el.fallbackRow.hidden = !isFlac;
    el.bitrateRow.hidden = isFlac;
    el.bitrateLq.hidden = !isM4a;
    el.bitrateLq.disabled = !isM4a;

    if (isM4a) {
      el.bitrateLq.textContent = 'LQ (64 kbps)';
      el.bitrateNq.textContent = 'NQ (192 kbps)';
      el.bitrateHq.textContent = 'HQ (256 kbps)';
    } else {
      el.bitrateNq.textContent = 'NQ (192 kbps)';
      el.bitrateHq.textContent = 'HQ (320 kbps)';
      if (el.quality.value === 'lq') {
        el.quality.value = 'hq';
        storageSet({ quality: 'hq' });
      }
    }

    el.concurrencyRow.hidden = !el.multithread.checked;
    el.folderPanel.hidden = !el.folder.checked;
    el.coverFileResolutionRow.hidden = !el.saveCoverFile.checked;
    updateSchemaPreview();
  }

  async function load() {
    const manifest = ext.runtime.getManifest?.();
    if (manifest?.version && el.versionBadge) {
      el.versionBadge.textContent = `v${manifest.version}`;
    }

    const stored = await storageGet(Object.keys(DEFAULTS));
    const settings = { ...DEFAULTS, ...stored };

    el.format.value = settings.format;
    el.fallback.value = settings.fallbackFormat;
    el.quality.value = settings.quality;
    el.cover.value = settings.cover;
    el.logLevel.value = settings.logLevel;
    el.multithread.checked = settings.multithread !== false;
    el.maxConcurrent.value = String(settings.maxConcurrent);
    el.queueDelayMs.value = String(settings.queueDelayMs);
    el.tags.checked = settings.tags !== false;
    el.lyrics.checked = settings.lyrics === true;
    el.saveLyricsFile.checked = settings.saveLyricsFile === true;
    el.position.checked = settings.position === true;
    el.unicodeFilenames.checked = settings.unicodeFilenames === true;
    el.skipDownloaded.checked = settings.skipDownloaded !== false;
    el.folder.checked = settings.folder === true;
    el.folderName.value = settings.path || 'YMD';
    el.saveCoverFile.checked = settings.saveCoverFile === true;
    el.coverFileSize.value = settings.coverFileSize || '1000x1000';

    const histData = await storageGet(HISTORY_KEY);
    historyMap = histData?.[HISTORY_KEY] && typeof histData[HISTORY_KEY] === 'object' ? histData[HISTORY_KEY] : {};
    renderHistory();

    syncVisibility();
  }

  function formatHistoryDate(ts) {
    if (!ts) return '';
    try {
      const d = new Date(ts);
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      return `${day}.${month}.${String(d.getFullYear()).slice(-2)}`;
    } catch {
      return '';
    }
  }

  function renderHistory() {
    const query = (el.historySearch.value || '').trim().toLowerCase();
    const entries = Object.entries(historyMap)
      .sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0));

    el.historyCount.textContent = String(entries.length);

    const filtered = query
      ? entries.filter(([, item]) =>
          `${item?.artist || ''} ${item?.title || ''} ${item?.album || ''}`.toLowerCase().includes(query)
        )
      : entries;

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = entries.length === 0 ? 'История пока пуста.' : 'Ничего не найдено.';
      el.historyList.replaceChildren(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const [, item] of filtered.slice(0, 100)) {
      const row = document.createElement('div');
      row.className = 'history-item';

      const main = document.createElement('div');
      main.className = 'history-item-main';

      const titleEl = document.createElement('div');
      titleEl.className = 'history-item-title';
      titleEl.textContent = item?.title || 'Без названия';

      const subEl = document.createElement('div');
      subEl.className = 'history-item-sub';
      subEl.textContent = [item?.artist, item?.album].filter(Boolean).join(' · ') || 'Yandex Music';

      main.append(titleEl, subEl);

      const metaEl = document.createElement('div');
      metaEl.className = 'history-item-meta';
      metaEl.textContent = [item?.format || 'mp3', formatHistoryDate(item?.ts)].filter(Boolean).join(' · ');

      row.append(main, metaEl);
      fragment.appendChild(row);
    }
    el.historyList.replaceChildren(fragment);
  }

  function exportHistoryTxt() {
    const entries = Object.values(historyMap).sort((a, b) => (b?.ts || 0) - (a?.ts || 0));
    if (entries.length === 0) return;
    const lines = entries.map((item) => `${item?.artist || 'Unknown'} — ${item?.title || 'Unknown'}`);
    const url = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ymd-history.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function bind() {
    el.format.addEventListener('change', () => {
      storageSet({ format: el.format.value });
      syncVisibility();
    });
    el.fallback.addEventListener('change', () => storageSet({ fallbackFormat: el.fallback.value }));
    el.quality.addEventListener('change', () => storageSet({ quality: el.quality.value }));
    el.cover.addEventListener('change', () => storageSet({ cover: el.cover.value }));
    el.logLevel.addEventListener('change', () => storageSet({ logLevel: el.logLevel.value }));
    el.multithread.addEventListener('change', () => {
      storageSet({ multithread: el.multithread.checked });
      syncVisibility();
    });
    el.maxConcurrent.addEventListener('change', () =>
      storageSet({ maxConcurrent: Number(el.maxConcurrent.value) })
    );
    el.queueDelayMs.addEventListener('change', () =>
      storageSet({ queueDelayMs: Number(el.queueDelayMs.value) })
    );
    el.tags.addEventListener('change', () => storageSet({ tags: el.tags.checked }));
    el.lyrics.addEventListener('change', () => storageSet({ lyrics: el.lyrics.checked }));
    el.saveLyricsFile.addEventListener('change', () => storageSet({ saveLyricsFile: el.saveLyricsFile.checked }));
    el.position.addEventListener('change', () => {
      storageSet({ position: el.position.checked });
      updateSchemaPreview();
    });
    el.unicodeFilenames.addEventListener('change', () =>
      storageSet({ unicodeFilenames: el.unicodeFilenames.checked })
    );
    el.skipDownloaded.addEventListener('change', () =>
      storageSet({ skipDownloaded: el.skipDownloaded.checked })
    );
    el.historySearch.addEventListener('input', renderHistory);
    el.historyExport.addEventListener('click', exportHistoryTxt);
    el.historyClear.addEventListener('click', () => {
      if (!clearArmed) {
        clearArmed = true;
        el.historyClear.classList.add('is-armed');
        el.historyClear.textContent = 'Точно очистить?';
        clearTimeout(clearTimer);
        clearTimer = setTimeout(() => {
          clearArmed = false;
          el.historyClear.classList.remove('is-armed');
          el.historyClear.textContent = 'Очистить';
        }, 3000);
        return;
      }
      clearTimeout(clearTimer);
      clearArmed = false;
      el.historyClear.classList.remove('is-armed');
      el.historyClear.textContent = 'Очистить';
      historyMap = {};
      storageSet({ [HISTORY_KEY]: {} });
      renderHistory();
    });
    if (ext.storage?.onChanged) {
      ext.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[HISTORY_KEY]) {
          const val = changes[HISTORY_KEY].newValue;
          historyMap = val && typeof val === 'object' ? val : {};
          renderHistory();
        }
      });
    }
    el.folder.addEventListener('change', () => {
      storageSet({ folder: el.folder.checked });
      syncVisibility();
    });
    el.folderName.addEventListener('input', () => {
      const clean = sanitizeFolderName(el.folderName.value);
      if (clean !== el.folderName.value) el.folderName.value = clean;
      storageSet({ path: clean.trim() || 'YMD' });
      updateSchemaPreview();
    });
    el.saveCoverFile.addEventListener('change', () => {
      storageSet({ saveCoverFile: el.saveCoverFile.checked });
      syncVisibility();
    });
    el.coverFileSize.addEventListener('change', () => storageSet({ coverFileSize: el.coverFileSize.value }));
  }

  load();
  bind();
})();
