(() => {
  const YMD = globalThis.YMD;
  const log = YMD.log;

  const API_TIMEOUT_MS = 15000;
  const STREAM_TIMEOUT_MS = 60000;
  const BLOB_REVOKE_DELAY_MS = 60000;
  const SAVE_SPACING_MS = 120;

  const CODEC_MAP = {
    flac: 'flac-mp4',
    m4a: 'aac-mp4',
    mp3: 'mp3',
  };
  const AAC_LQ_CODEC = 'he-aac-mp4';

  const SVG_PARSER = new DOMParser();

  function parseSvgNode(markup) {
    const doc = SVG_PARSER.parseFromString(markup, 'image/svg+xml');
    return document.importNode(doc.documentElement, true);
  }

  function setButtonContent(el, svgMarkup, labelText, labelClass) {
    const nodes = [parseSvgNode(svgMarkup)];
    if (labelText !== undefined) {
      const span = document.createElement('span');
      if (labelClass) span.className = labelClass;
      span.textContent = labelText;
      nodes.push(span);
    }
    el.replaceChildren(...nodes);
  }

  const ICON_DOWNLOAD =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" width="20" height="20"><path fill-rule="evenodd" clip-rule="evenodd" d="M10.8333 12.7791C10.9784 12.5958 11.1318 12.409 11.2927 12.22C12.5317 10.7655 14.2728 9.12663 16.2619 8.02154L17.0714 9.47847C15.3105 10.4567 13.7183 11.9428 12.5614 13.3008C11.9853 13.9771 11.5301 14.6065 11.2243 15.1042C11.0708 15.3541 10.9624 15.5587 10.8953 15.711C10.8712 15.7658 10.8559 15.806 10.8464 15.8333H18.3333V17.5H1.66666V15.8333H9.15355C9.14404 15.806 9.12879 15.7658 9.10466 15.711C9.03759 15.5587 8.92917 15.3541 8.77565 15.1042C8.46983 14.6065 8.01465 13.9771 7.43853 13.3008C6.2817 11.9428 4.68945 10.4567 2.92861 9.47847L3.73802 8.02154C5.72719 9.12663 7.46827 10.7655 8.70727 12.22C8.8682 12.409 9.02154 12.5958 9.16664 12.7791V2.5H10.8333V12.7791Z" fill="currentColor"/></svg>';
  const ICON_PROGRESS =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" stroke-width="4" opacity="0.28"/><circle class="ymd-progress" cx="18" cy="18" r="16" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="0, 100"/></svg>';
  const ICON_CHECK =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
  const ICON_CANCEL =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
  const ICON_EXPORT =
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>';
  const ICON_SPIN =
    '<svg class="animate-spin" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>';

  // --- API helpers ---

  async function fetchJson(url, options = {}, signal) {
    try {
      const response = await YMD.fetchWithTimeout(
        url,
        { credentials: 'include', ...options },
        API_TIMEOUT_MS,
        signal
      );
      if (!response.ok) return null;
      return await response.json();
    } catch (err) {
      if (err?.cancelled) throw err;
      return null;
    }
  }

  async function postFormJson(url, body, signal) {
    return fetchJson(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          ...YMD.HEADERS,
        },
        body,
      },
      signal
    );
  }

  async function signNoPad(payload) {
    return (await YMD.hmacSha256Base64(payload)).replace(/=+$/, '');
  }

  async function fetchTrackMetadata(trackId, signal) {
    const data = await postFormJson(
      `https://${YMD.getApiHost()}/tracks`,
      `trackIds=${trackId}&removeDuplicates=false&withProgress=true`,
      signal
    );
    const list = Array.isArray(data?.result) ? data.result : Array.isArray(data) ? data : [];
    if (!list[0]) throw new Error(`Metadata unavailable for track ${trackId}`);
    return list[0];
  }

  async function fetchCredits(trackId, signal) {
    const id = YMD.normalizeTrackId(trackId);
    if (!id) return null;
    try {
      const data = await fetchJson(
        `https://${YMD.getApiHost()}/tracks/${id}/credits`,
        { headers: { ...YMD.HEADERS, 'Accept-Language': 'ru' } },
        signal
      );
      const list = Array.isArray(data?.credits)
        ? data.credits
        : Array.isArray(data?.result?.credits)
          ? data.result.credits
          : [];
      if (list.length === 0) return null;

      const result = {};
      for (const item of list) {
        const title = String(item?.title || '').trim().toLowerCase();
        const raw = typeof item?.value === 'string' ? item.value.trim() : '';
        const value = raw && raw !== '-' ? raw : '';
        if (!title || !value) continue;

        if (['автор музыки', 'композитор', 'music by', 'composer'].includes(title)) {
          result.composer = value;
        } else if (['автор текста', 'автор слов', 'слова', 'lyrics by', 'lyricist', 'writer'].includes(title)) {
          result.lyricist = value;
        } else if (title === 'лейбл' || title === 'label') {
          result.label = value;
        } else if (title === 'источник фонограммы' || title === 'backing track source') {
          result.phonogramSource = value;
        }
      }
      return result;
    } catch (err) {
      if (err?.cancelled) throw err;
      log.warn('Failed to fetch credits', id, err);
      return null;
    }
  }

  async function fetchLyrics(trackId, lyricsInfo, signal) {
    const hasSync = Boolean(lyricsInfo?.hasAvailableSyncLyrics);
    const hasText = Boolean(lyricsInfo?.hasAvailableTextLyrics);
    if (!hasSync && !hasText) return null;

    const id = YMD.normalizeTrackId(trackId);
    if (!id) return null;

    const formats = [];
    if (hasSync) formats.push('LRC');
    if (hasText) formats.push('TEXT');

    const apiHost = YMD.getApiHost();
    for (const format of formats) {
      try {
        const timeStamp = Math.floor(Date.now() / 1000);
        const sign = await YMD.hmacSha256Base64(`${id}${timeStamp}`);
        const params = new URLSearchParams({ sign, timeStamp: String(timeStamp), format });
        const meta = await fetchJson(
          `https://${apiHost}/tracks/${id}/lyrics?${params.toString()}`,
          { headers: YMD.HEADERS },
          signal
        );
        const downloadUrl = meta?.downloadUrl || meta?.result?.downloadUrl;
        if (!downloadUrl) continue;

        const resp = await YMD.fetchWithTimeout(downloadUrl, {}, API_TIMEOUT_MS, signal);
        if (!resp.ok) continue;
        const text = (await resp.text()).replace(/\r\n?/g, '\n').trim();
        if (text) return { text, format };
      } catch (err) {
        if (err?.cancelled) throw err;
        log.warn('Failed to fetch lyrics', id, format, err);
      }
    }
    return null;
  }

  function resolveCodec(format, quality) {
    if (format === 'm4a' && quality === 'lq') return AAC_LQ_CODEC;
    return CODEC_MAP[format] || CODEC_MAP.mp3;
  }

  function buildStreamRequest(format, quality, fallbackFormat) {
    const primary = resolveCodec(format, quality);
    const codecs = format === 'flac'
      ? Array.from(new Set([primary, resolveCodec(fallbackFormat, quality)]))
      : [primary];
    return {
      quality: format === 'flac' ? 'lossless' : quality,
      codecs,
      fallbackCodec: codecs[0],
      transport: 'raw',
    };
  }

  async function requestStreamInfo(trackId, req) {
    const id = YMD.normalizeTrackId(trackId);
    const ts = Math.floor(Date.now() / 1000);
    const codecsParam = req.codecs.join(',');
    const sign = await signNoPad(`${ts}${id}${req.quality}${req.codecs.join('')}${req.transport}`);
    const url =
      `https://${YMD.getApiHost()}/get-file-info?ts=${ts}&trackId=${id}` +
      `&quality=${req.quality}&codecs=${codecsParam}&transports=${req.transport}` +
      `&sign=${encodeURIComponent(sign)}`;

    const response = await YMD.sendMessage(
      {
        message: 'downloadInfo',
        url,
        headers: { ...YMD.HEADERS, Referer: `${YMD.getOrigin()}/` },
      },
      API_TIMEOUT_MS + 5000
    );

    if (response?.status === 429 || (response?.status >= 500 && response?.status < 600)) {
      const err = new Error(`Yandex API HTTP ${response.status}`);
      err.status = response.status;
      throw err;
    }

    if (!response?.downloadInfo?.url) return null;
    return {
      url: decodeURIComponent(response.downloadInfo.url),
      codec: response.downloadInfo.codec || req.fallbackCodec,
      transport: response.downloadInfo.transport || req.transport,
    };
  }

  async function getStreamInfo(trackId, format, quality = 'hq', fallbackFormat = 'mp3') {
    const primary = await requestStreamInfo(trackId, buildStreamRequest(format, quality, fallbackFormat));
    if (primary) return primary;
    if (format === 'flac') {
      log.info('FLAC unavailable, falling back', { trackId, fallbackFormat });
      return requestStreamInfo(trackId, buildStreamRequest(fallbackFormat, quality, 'mp3'));
    }
    return null;
  }

  async function fetchStreamBuffer(url, onProgress, signal) {
    const response = await YMD.fetchWithTimeout(url, {}, STREAM_TIMEOUT_MS, signal);
    if (!response.ok) {
      const err = new Error(`HTTP ${response.status} while fetching stream`);
      err.status = response.status;
      throw err;
    }

    const totalBytes = parseInt(response.headers.get('Content-Length') || '0', 10);
    if (!totalBytes || !response.body) {
      const buf = await response.arrayBuffer();
      onProgress?.(100);
      return buf;
    }

    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;

    try {
      while (true) {
        if (signal?.aborted) {
          await reader.cancel().catch(() => {});
          const err = new Error('Download cancelled');
          err.cancelled = true;
          throw err;
        }
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.length;
        onProgress?.(Math.round((received / totalBytes) * 100));
      }
    } finally {
      reader.releaseLock();
    }

    const out = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return out.buffer;
  }

  // --- Saving helpers ---

  let saveChain = Promise.resolve();
  let lastSaveAt = 0;

  function throttleSave() {
    const next = saveChain.then(async () => {
      const wait = lastSaveAt + SAVE_SPACING_MS - Date.now();
      if (wait > 0) await YMD.sleep(wait);
      lastSaveAt = Date.now();
    });
    saveChain = next.catch(() => {});
    return next;
  }

  function triggerAnchorDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.split('/').pop() || filename;
    link.style.display = 'none';
    (document.body || document.documentElement).appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), BLOB_REVOKE_DELAY_MS);
  }

  async function saveBuffer(arrayBuffer, filename, mimeType, useFolders) {
    await throttleSave();
    if (useFolders && filename.includes('/')) {
      try {
        const res = await YMD.sendMessage(
          {
            message: 'downloadFile',
            buffer: arrayBuffer,
            mimeType: mimeType || YMD.MIME_BINARY,
            filename,
          },
          30000
        );
        if (res?.ok) return;
        log.warn('Folder download via background failed, falling back to anchor download', res?.error);
      } catch (err) {
        log.warn('Folder download message failed, falling back to anchor download', err);
      }
    }
    triggerAnchorDownload(new Blob([arrayBuffer], { type: mimeType || YMD.MIME_BINARY }), filename);
  }

  // --- Metadata builder & track execution ---

  function buildTrackMeta(trackData, position, bulkContext, credits) {
    const title = YMD.formatTrackTitle(trackData.title || 'Unknown Track', trackData.version);
    const artist = trackData.artists?.map((a) => a.name).join(', ') || 'Unknown Artist';
    const album = trackData.albums?.[0] || null;
    const albumArtist =
      album?.artists?.filter((a) => a?.name && !a?.various).map((a) => a.name).join(', ') || artist;
    const releaseDate = String(album?.releaseDate || '').match(/^\d{4}-\d{2}-\d{2}/)?.[0] || '';
    const year = album?.year ? String(album.year) : releaseDate.slice(0, 4);
    const trackPos = album?.trackPosition;
    const trackIndex = trackPos?.index || 0;
    const composerFromArtists =
      trackData.artists?.filter((a) => a?.composer && a?.name).map((a) => a.name).join(', ') || '';

    return {
      title,
      artist,
      albumArtist,
      album: album?.title || '',
      year,
      releaseDate,
      position: bulkContext?.type === 'album' && trackIndex ? trackIndex : position,
      genre: album?.genre || '',
      publisher:
        album?.labels?.map((l) => l.name).join(', ') ||
        credits?.label ||
        credits?.phonogramSource ||
        '',
      trackNumber: trackIndex ? String(trackIndex) : '',
      trackTotal: album?.trackCount ? String(album.trackCount) : '',
      discNumber: trackPos?.volume ? String(trackPos.volume) : '',
      composer: credits?.composer || composerFromArtists,
      lyricist: credits?.lyricist || '',
      coverRawUri: trackData.coverUri || album?.coverUri || trackData.ogImage,
      lyricsInfo: trackData.lyricsInfo
        ? {
            hasAvailableSyncLyrics: Boolean(trackData.lyricsInfo.hasAvailableSyncLyrics),
            hasAvailableTextLyrics: Boolean(trackData.lyricsInfo.hasAvailableTextLyrics),
          }
        : undefined,
    };
  }

  async function downloadTrackJob(item, hooks) {
    const { signal, onProgress, onStage, onMeta } = hooks;
    const settings = await YMD.storageGet(Object.keys(YMD.DEFAULT_SETTINGS));
    const format = settings.format || 'mp3';
    const fallbackFormat = settings.fallbackFormat || 'mp3';
    const quality = settings.quality || 'hq';
    const shouldTag = settings.tags !== false;
    const embedLyrics = shouldTag && settings.lyrics === true;
    const saveLyricsFile = settings.saveLyricsFile === true;
    const coverSize = settings.cover || '400x400';
    const filenameOpts = { unicodeLookalikes: settings.unicodeFilenames === true };

    const trackData = item.trackData || (await fetchTrackMetadata(item.trackId, signal));
    const realTrackId = YMD.normalizeTrackId(trackData.id || item.trackId);

    const previewTitle = YMD.formatTrackTitle(trackData.title || 'Unknown Track', trackData.version);
    const previewArtist = trackData.artists?.map((a) => a.name).join(', ') || 'Unknown Artist';
    onMeta({ title: previewTitle, artist: previewArtist });

    const [streamInfo, credits] = await Promise.all([
      getStreamInfo(realTrackId, format, quality, fallbackFormat),
      shouldTag ? fetchCredits(realTrackId, signal) : Promise.resolve(null),
    ]);

    if (!streamInfo) {
      throw new Error('Не удалось получить ссылку на аудиопоток');
    }

    const meta = buildTrackMeta(trackData, item.position, item.bulkContext, credits);
    const audioBuffer = await fetchStreamBuffer(streamInfo.url, onProgress, signal);

    onStage('tagging');

    const needLyrics =
      (embedLyrics || saveLyricsFile) &&
      (meta.lyricsInfo?.hasAvailableSyncLyrics || meta.lyricsInfo?.hasAvailableTextLyrics);

    const [coverBuffer, lyrics] = await Promise.all([
      shouldTag ? YMD.fetchCover(meta.coverRawUri, coverSize, item.bulkContext !== null, signal) : Promise.resolve(null),
      needLyrics ? fetchLyrics(realTrackId, meta.lyricsInfo, signal) : Promise.resolve(null),
    ]);

    const extName = YMD.codecToExtension(streamInfo.codec);
    const tagMeta = {
      title: meta.title,
      artist: meta.artist,
      albumArtist: meta.albumArtist,
      album: meta.album,
      year: meta.year,
      releaseDate: meta.releaseDate,
      genre: meta.genre,
      trackNumber: meta.trackNumber,
      trackTotal: meta.trackTotal,
      discNumber: meta.discNumber,
      publisher: meta.publisher,
      composer: meta.composer,
      lyricist: meta.lyricist,
      lyrics: embedLyrics ? lyrics : null,
      coverBuffer,
    };

    let outputBuffer;
    let outputMime;
    if (extName === 'flac') {
      outputBuffer = YMD.tagFlac(audioBuffer, tagMeta, shouldTag, coverBuffer);
      outputMime = 'audio/flac';
    } else if (extName === 'm4a') {
      outputBuffer = YMD.tagM4a(audioBuffer, tagMeta, shouldTag);
      outputMime = 'audio/mp4';
    } else {
      outputBuffer = YMD.tagMp3(audioBuffer, tagMeta, shouldTag);
      outputMime = 'audio/mpeg';
    }

    onStage('saving');

    const baseName = `${YMD.sanitizeFilenamePart(meta.artist, filenameOpts)} - ${YMD.sanitizeFilenamePart(meta.title, filenameOpts)}`;
    const prefix =
      settings.position === true && item.bulkContext && meta.position > 0
        ? YMD.formatPositionPrefix(meta.position, item.bulkContext)
        : '';
    const useFolders = settings.folder === true && Boolean(settings.path);
    const folderPath = useFolders ? YMD.buildFolderPath(settings.path, item.bulkContext, filenameOpts) : '';

    if (useFolders && settings.saveCoverFile === true && item.bulkContext?.type === 'album' && meta.coverRawUri) {
      const coverFileSize = settings.coverFileSize || '1000x1000';
      const cacheKey = `${folderPath}_${meta.coverRawUri}_${coverFileSize}`;
      if (!YMD.hasSavedCoverFile(cacheKey)) {
        YMD.markCoverFileSaved(cacheKey);
        const fileCover = await YMD.fetchCover(meta.coverRawUri, coverFileSize, true, signal);
        if (fileCover) {
          const mime = YMD.detectImageMime(fileCover);
          await saveBuffer(fileCover, `${folderPath}cover${YMD.mimeToExtension(mime)}`, mime, true);
        }
      }
    }

    await saveBuffer(outputBuffer, `${folderPath}${prefix}${baseName}.${extName}`, outputMime, useFolders);

    if (saveLyricsFile && lyrics?.text) {
      try {
        const lyricsExt = lyrics.format === 'LRC' ? '.lrc' : '.txt';
        const lyricsBytes = new TextEncoder().encode(lyrics.text);
        await saveBuffer(
          lyricsBytes.buffer,
          `${folderPath}${prefix}${baseName}${lyricsExt}`,
          'text/plain;charset=utf-8',
          useFolders
        );
      } catch (err) {
        log.error('Failed to save lyrics file', err);
      }
    }

    await recordDownloaded(realTrackId, {
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      format: extName,
      ts: Date.now(),
    });

    return { title: meta.title, artist: meta.artist };
  }

  // --- Downloaded history store ---

  let downloadedHistory = {};

  function trimHistoryMap(map) {
    const entries = Object.entries(map);
    if (entries.length <= YMD.HISTORY_MAX_ITEMS) return map;
    entries.sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0));
    const out = {};
    for (let i = 0; i < YMD.HISTORY_MAX_ITEMS; i++) {
      out[entries[i][0]] = entries[i][1];
    }
    return out;
  }

  function emitHistory() {
    YMD.emit('ymd:history-update', { history: downloadedHistory });
  }

  async function loadHistory() {
    const data = await YMD.storageGet(YMD.HISTORY_KEY);
    const raw = data?.[YMD.HISTORY_KEY];
    downloadedHistory = raw && typeof raw === 'object' ? { ...raw } : {};
  }

  async function recordDownloaded(trackId, info) {
    const id = YMD.normalizeTrackId(trackId);
    if (!id) return;
    downloadedHistory[id] = {
      title: info.title || '',
      artist: info.artist || '',
      album: info.album || '',
      format: info.format || 'mp3',
      ts: info.ts || Date.now(),
    };
    downloadedHistory = trimHistoryMap(downloadedHistory);
    emitHistory();
    await YMD.storageSet({ [YMD.HISTORY_KEY]: downloadedHistory });
  }

  async function filterBulkEntries(items) {
    const data = await YMD.storageGet('skipDownloaded');
    const shouldSkip = data.skipDownloaded !== false;
    if (!shouldSkip) return { entries: items, skipped: 0 };
    const entries = [];
    let skipped = 0;
    for (const item of items) {
      const id = YMD.normalizeTrackId(item.trackId);
      if (id && downloadedHistory[id]) skipped++;
      else entries.push(item);
    }
    return { entries, skipped };
  }

  // --- Playlist filter state ---

  const filterState = {
    currentFilterId: 'all',
    currentFilterName: 'Всё',
    filters: new Map(),
  };

  function updateFilterState(detail) {
    if (typeof detail.currentFilterId === 'string' && detail.currentFilterId) {
      filterState.currentFilterId = detail.currentFilterId;
    }
    if (typeof detail.currentFilterName === 'string' && detail.currentFilterName) {
      filterState.currentFilterName = detail.currentFilterName;
    }
    if (Array.isArray(detail.filters)) {
      for (const filter of detail.filters) {
        if (filter?.id && Array.isArray(filter.tracks)) {
          filterState.filters.set(filter.id, filter.tracks.map(String));
        }
      }
    }
  }

  function getTrackFilterKeys(item) {
    const id = YMD.normalizeTrackId(item.trackId || item.trackData?.id);
    const albumId = YMD.normalizeTrackId(item.trackData?.albums?.[0]?.id);
    const keys = [];
    if (id) keys.push(id);
    if (id && albumId) keys.push(`${id}:${albumId}`);
    return keys;
  }

  async function applyPlaylistFilter(items, context) {
    if (context.type !== 'playlist' || !filterState.currentFilterId || filterState.currentFilterId === 'all') {
      return items;
    }

    let filterTracks = filterState.filters.get(filterState.currentFilterId);
    if (!filterTracks) {
      const requestIds = items
        .map((item) => {
          const keys = getTrackFilterKeys(item);
          return keys.find((k) => k.includes(':')) || keys[0];
        })
        .filter(Boolean);
      if (requestIds.length > 0) {
        const resp = await fetchJson(`https://${YMD.getApiHost()}/filters/tracks`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...YMD.HEADERS },
          body: JSON.stringify({ trackIds: requestIds }),
        });
        const list = Array.isArray(resp?.filters)
          ? resp.filters
          : Array.isArray(resp?.result?.filters)
            ? resp.result.filters
            : [];
        updateFilterState({ filters: list });
        filterTracks = filterState.filters.get(filterState.currentFilterId);
      }
    }

    if (!filterTracks?.length) return items;

    const orderMap = new Map();
    filterTracks.forEach((raw, idx) => {
      const key = String(raw || '').trim();
      if (!key) return;
      orderMap.set(key, idx);
      const base = key.split(':')[0];
      if (base && !orderMap.has(base)) orderMap.set(base, idx);
    });

    const filtered = items
      .filter((item) => getTrackFilterKeys(item).some((k) => orderMap.has(k)))
      .sort((a, b) => {
        const getOrder = (entry) => {
          for (const key of getTrackFilterKeys(entry)) {
            if (orderMap.has(key)) return orderMap.get(key);
          }
          return Number.MAX_SAFE_INTEGER;
        };
        return getOrder(a) - getOrder(b);
      })
      .map((item, idx) => ({ ...item, position: idx + 1, bulkContext: context }));

    if (filtered.length === 0) return items;
    context.filterId = filterState.currentFilterId;
    context.filterName = filterState.currentFilterName;
    context.filtered = true;
    context.totalTracks = filtered.length;
    return filtered;
  }

  // --- Collection fetchers (album, playlist, artist) ---

  function formatPlaylistTitle(playlist) {
    const title = playlist?.title || 'Unknown Playlist';
    const owner = playlist?.owner;
    const ownerName = owner?.name || owner?.login;
    const isSystem = String(owner?.login || '').toLowerCase().startsWith('yamusic');
    return title.trim().toLowerCase() === 'мне нравится' && ownerName && !isSystem
      ? `${title} - ${ownerName}`
      : title;
  }

  async function fetchPlaylistCollection(baseUrl, title) {
    const items = [];
    const context = { type: 'playlist', title };
    let page = 0;
    let totalPages = 1;

    do {
      const sep = baseUrl.includes('?') ? '&' : '?';
      const data = await fetchJson(`${baseUrl}${sep}page=${page}`);
      const result = data?.result;
      if (!result?.tracks) return null;

      result.tracks.forEach((entry) => {
        const track = entry.track || entry;
        items.push({
          trackId: String(track.id),
          position: (entry.originalIndex ?? items.length) + 1,
          trackData: track,
          bulkContext: context,
        });
      });

      const pager = result.pager;
      if (pager?.total && pager?.perPage) {
        totalPages = Math.ceil(pager.total / pager.perPage);
      }
      page++;
    } while (page < totalPages);

    context.totalTracks = items.length;
    return { items: await applyPlaylistFilter(items, context), context };
  }

  async function fetchAlbumCollection(albumId) {
    const data = await fetchJson(
      `https://${YMD.getApiHost()}/albums/${albumId}/with-tracks?resumeStream=false&richTracks=true&withListeningFinished=true`
    );
    const album = data?.result;
    if (!album) return null;

    const year = String(album.year || '').trim() || String(album.releaseDate || '').match(/^\d{4}/)?.[0] || '';
    const context = {
      type: 'album',
      title: album.title || 'Unknown Album',
      year,
    };
    const items = [];

    if (Array.isArray(album.volumes)) {
      album.volumes.forEach((vol) => {
        if (Array.isArray(vol)) {
          vol.forEach((track) => {
            items.push({ trackId: String(track.id), position: items.length + 1, trackData: track, bulkContext: context });
          });
        }
      });
    }
    if (items.length === 0 && Array.isArray(album.tracks)) {
      album.tracks.forEach((track) => {
        items.push({ trackId: String(track.id), position: items.length + 1, trackData: track, bulkContext: context });
      });
    }
    if (items.length === 0) return null;

    context.totalTracks = items.length;
    return { items, context };
  }

  async function fetchCurrentCollection() {
    const path = window.location.pathname;
    const apiHost = YMD.getApiHost();

    const userPlaylist = path.match(/\/users\/([^/]+)\/playlists\/(\d+)/i);
    if (userPlaylist) {
      const url = `https://${apiHost}/users/${userPlaylist[1]}/playlists/${userPlaylist[2]}?resumeStream=false&richTracks=true`;
      const meta = await fetchJson(url);
      return fetchPlaylistCollection(url, formatPlaylistTitle(meta?.result));
    }

    const playlist = path.match(/\/playlists\/([^/]+)/i);
    if (playlist) {
      const url = `https://${apiHost}/playlist/${playlist[1]}?resumeStream=false&richTracks=true`;
      const meta = await fetchJson(url);
      return fetchPlaylistCollection(url, formatPlaylistTitle(meta?.result));
    }

    const album = path.match(/\/album\/(\d+)/i);
    if (album) return fetchAlbumCollection(album[1]);

    return null;
  }

  async function exportCurrentTracklist() {
    const collection = await fetchCurrentCollection();
    if (!collection?.items?.length) {
      YMD.toast('Откройте плейлист или альбом для экспорта списка треков.', 'warn');
      return false;
    }

    const lines = collection.items.map((item) => {
      const track = item.trackData;
      const artist = track?.artists?.map((a) => a.name).join(', ') || 'Unknown Artist';
      const title = YMD.formatTrackTitle(track?.title || 'Unknown Title', track?.version);
      return `${artist} — ${title}`;
    });

    const settings = await YMD.storageGet('unicodeFilenames');
    const filename = `${YMD.sanitizeFilenamePart(collection.context.title, { unicodeLookalikes: settings.unicodeFilenames === true })}.txt`;
    triggerAnchorDownload(new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }), filename);
    YMD.toast(`Экспортировано треков: ${lines.length}`, 'success');
    return true;
  }

  // --- Queue instance ---

  const queue = YMD.createQueue(downloadTrackJob);
  const artistGroups = new Map();

  async function enqueueArtistTracks(artistId) {
    try {
      const apiHost = YMD.getApiHost();
      const [idsResp, artistResp] = await Promise.all([
        fetchJson(`https://${apiHost}/artists/${artistId}/track-ids`),
        fetchJson(`https://${apiHost}/artists/${artistId}`),
      ]);
      const ids = (Array.isArray(idsResp?.result) ? idsResp.result : Array.isArray(idsResp) ? idsResp : []).map(String);
      if (ids.length === 0) {
        YMD.toast('Треки артиста не найдены.', 'warn');
        YMD.emit('ymd:artist-download-done', { success: false, cancelled: false });
        return;
      }

      const artistName =
        artistResp?.result?.artist?.name ||
        artistResp?.result?.name ||
        artistResp?.artist?.name ||
        'Unknown Artist';

      const tracksResp = await postFormJson(
        `https://${apiHost}/tracks`,
        `trackIds=${ids.join(',')}&removeDuplicates=false&withProgress=true`
      );
      const tracks = (Array.isArray(tracksResp?.result) ? tracksResp.result : Array.isArray(tracksResp) ? tracksResp : [])
        .filter((t) => t && t.id);

      if (tracks.length === 0) {
        YMD.toast('Не удалось загрузить метаданные треков артиста.', 'error');
        YMD.emit('ymd:artist-download-done', { success: false, cancelled: false });
        return;
      }

      YMD.resetBulkMediaCache();
      const context = {
        type: 'artistPopularTracks',
        title: `${artistName} — Popular tracks`,
        artistName,
        totalTracks: tracks.length,
      };
      const allEntries = tracks.map((track, idx) => ({
        trackId: String(track.id),
        position: idx + 1,
        trackData: track,
        bulkContext: context,
      }));
      const { entries, skipped } = await filterBulkEntries(allEntries);
      if (entries.length === 0) {
        YMD.toast(`Все треки уже скачаны (пропущено: ${skipped}).`, 'info');
        YMD.emit('ymd:artist-download-done', { success: true, cancelled: false });
        return;
      }

      const groupId = queue.enqueueGroup(entries, {
        onProgress(progress) {
          YMD.emit('ymd:artist-download-progress', {
            current: progress.current,
            total: progress.total,
            percent: progress.percent,
          });
        },
        onDone(summary) {
          artistGroups.delete(artistId);
          YMD.emit('ymd:artist-download-done', {
            success: summary.success,
            cancelled: summary.cancelled,
          });
          if (summary.cancelled) {
            YMD.toast(`Скачивание остановлено (${summary.completed}/${summary.total}).`, 'info');
          } else if (summary.failed > 0) {
            YMD.toast(`Готово: ${summary.completed}/${summary.total}, ошибок: ${summary.failed}.`, 'warn');
          } else {
            YMD.toast(`Скачаны треки артиста (${summary.completed}).`, 'success');
          }
        },
      });

      if (groupId) artistGroups.set(artistId, groupId);
      YMD.toast(
        skipped > 0
          ? `В очередь: ${entries.length} (пропущено уже скачанных: ${skipped})`
          : `Добавлено в очередь: ${entries.length} треков`,
        'info'
      );
    } catch (err) {
      log.error('Artist download failed', err);
      YMD.toast(`Ошибка загрузки артиста: ${err.message || err}`, 'error');
      YMD.emit('ymd:artist-download-done', { success: false, cancelled: false });
    }
  }

  // --- Album/Playlist header buttons (inline two-click confirm, no alert/confirm) ---

  function injectExportButton(container, anchor) {
    if (container.querySelector('.__ymd_export')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = '__ymd_export';
    btn.title = 'Экспортировать список треков в TXT';
    btn.setAttribute('aria-label', btn.title);
    setButtonContent(btn, ICON_EXPORT);

    btn.addEventListener('click', async (event) => {
      event.stopPropagation();
      event.preventDefault();
      if (btn.classList.contains('_loading')) return;
      btn.classList.add('_loading');
      setButtonContent(btn, ICON_SPIN);
      try {
        const ok = await exportCurrentTracklist();
        setButtonContent(btn, ok ? ICON_CHECK : ICON_EXPORT);
      } catch (err) {
        log.error('Export failed', err);
        YMD.toast(`Ошибка экспорта: ${err.message || err}`, 'error');
        setButtonContent(btn, ICON_EXPORT);
        btn.classList.remove('_loading');
        return;
      }
      setTimeout(() => {
        setButtonContent(btn, ICON_EXPORT);
        btn.classList.remove('_loading');
      }, 2000);
    });

    anchor.insertAdjacentElement('afterend', btn);
  }

  function injectBulkDownloadButton(container) {
    if (container.querySelector('.__ymd_download')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = '__ymd_download';
    btn.title = 'Скачать всё';
    btn.setAttribute('aria-label', 'Скачать всё');
    setButtonContent(btn, ICON_DOWNLOAD);

    let activeGroupId = null;
    let fetchingList = false;
    let confirmArmed = false;
    let confirmTimer = null;
    let hovering = false;
    let current = 0;
    let total = 0;

    function resetButton() {
      activeGroupId = null;
      fetchingList = false;
      confirmArmed = false;
      clearTimeout(confirmTimer);
      btn.classList.remove('_downloading', '_danger');
      setButtonContent(btn, ICON_DOWNLOAD);
      btn.title = 'Скачать всё';
    }

    function updateLabel() {
      const countEl = btn.querySelector('.ymd-count');
      if (!countEl) return;
      if (confirmArmed) {
        countEl.textContent = 'Стоп?';
      } else if (hovering && activeGroupId) {
        countEl.textContent = 'Прервать';
      } else {
        countEl.textContent = `${current}/${total}`;
      }
    }

    btn.addEventListener('mouseenter', () => {
      hovering = true;
      if (activeGroupId) {
        btn.classList.add('_danger');
        btn.title = 'Нажмите дважды, чтобы остановить';
        updateLabel();
      }
    });

    btn.addEventListener('mouseleave', () => {
      hovering = false;
      if (activeGroupId && !confirmArmed) {
        btn.classList.remove('_danger');
        btn.title = `Скачивание ${current}/${total}`;
        updateLabel();
      }
    });

    btn.addEventListener('click', async (event) => {
      event.stopPropagation();
      event.preventDefault();

      if (activeGroupId) {
        if (!confirmArmed) {
          confirmArmed = true;
          btn.classList.add('_danger');
          updateLabel();
          clearTimeout(confirmTimer);
          confirmTimer = setTimeout(() => {
            confirmArmed = false;
            if (!hovering) btn.classList.remove('_danger');
            updateLabel();
          }, 3000);
          return;
        }
        clearTimeout(confirmTimer);
        confirmArmed = false;
        const countEl = btn.querySelector('.ymd-count');
        if (countEl) countEl.textContent = 'Остановка…';
        queue.cancelGroup(activeGroupId);
        return;
      }

      if (fetchingList) return;
      fetchingList = true;
      btn.classList.add('_downloading');
      setButtonContent(btn, ICON_SPIN, '…', 'ymd-count');

      try {
        const collection = await fetchCurrentCollection();
        fetchingList = false;
        if (!collection?.items?.length) {
          YMD.toast('Не удалось получить список треков. Проверьте авторизацию.', 'error');
          resetButton();
          return;
        }

        YMD.resetBulkMediaCache();
        const { entries, skipped } = await filterBulkEntries(collection.items);
        if (entries.length === 0) {
          YMD.toast(`Все треки уже скачаны (пропущено: ${skipped}).`, 'info');
          resetButton();
          return;
        }
        total = entries.length;
        current = 0;
        setButtonContent(btn, ICON_PROGRESS, `0/${total}`, 'ymd-count');

        activeGroupId = queue.enqueueGroup(entries, {
          onProgress(progress) {
            current = progress.current;
            total = progress.total;
            const ring = btn.querySelector('.ymd-progress');
            if (ring) ring.setAttribute('stroke-dasharray', `${progress.percent}, 100`);
            updateLabel();
            if (!hovering && !confirmArmed) {
              btn.title = `Скачивание: ${progress.lastTitle || ''} (${current}/${total})`;
            }
          },
          onDone(summary) {
            activeGroupId = null;
            confirmArmed = false;
            clearTimeout(confirmTimer);
            btn.classList.remove('_danger');
            if (summary.cancelled) {
              setButtonContent(btn, ICON_CANCEL, 'Прервано');
            } else {
              setButtonContent(btn, ICON_CHECK, `${summary.completed}/${summary.total}`);
            }
            if (summary.cancelled) {
              YMD.toast(`Скачивание остановлено (${summary.completed}/${summary.total}).`, 'info');
            } else if (summary.failed > 0) {
              YMD.toast(`Готово: ${summary.completed}/${summary.total}, ошибок: ${summary.failed}.`, 'warn');
            } else {
              YMD.toast(`Скачано треков: ${summary.completed}`, 'success');
            }
            setTimeout(resetButton, 3000);
          },
        });

        YMD.toast(
          skipped > 0
            ? `В очередь: ${total} (пропущено уже скачанных: ${skipped})`
            : `Добавлено в очередь: ${total} треков`,
          'info'
        );
      } catch (err) {
        log.error('Bulk download failed', err);
        YMD.toast(`Ошибка скачивания: ${err.message || err}`, 'error');
        resetButton();
      }
    });

    container.prepend(btn);
    injectExportButton(container, btn);
  }

  function scanHeaderControls() {
    const header = document.querySelector(
      '[class*="CommonPageHeader_controls__"], [class*="PageHeaderPlaylist_mainControls"]'
    );
    if (header && !header.classList.contains('_ym_ready_hdr')) {
      header.classList.add('_ym_ready_hdr');
      injectBulkDownloadButton(header);
    }
  }

  // --- Inject page script ---

  function injectPageScript(id, path) {
    if (document.getElementById(id)) return Promise.resolve();
    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.id = id;
      script.src = YMD.ext.runtime.getURL(path);
      script.onload = () => {
        script.remove();
        resolve();
      };
      script.onerror = () => {
        script.remove();
        resolve();
      };
      document.documentElement.appendChild(script);
    });
  }

  async function init() {
    const settings = await YMD.storageGet(Object.keys(YMD.DEFAULT_SETTINGS));
    YMD.setLogLevel(settings.logLevel);
    queue.refreshConfigFromSettings(settings);
    await loadHistory();

    await injectPageScript('ymd-page-script', 'src/page-script.js');

    const pushConfig = () => {
      YMD.emit('ymd:page-config', { logLevel: YMD.getLogLevel() });
    };

    const syncAllToPage = () => {
      pushConfig();
      emitHistory();
      queue.emitNow();
    };

    YMD.ext.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.logLevel) {
        YMD.setLogLevel(changes.logLevel.newValue);
        pushConfig();
      }
      if (changes.multithread || changes.maxConcurrent || changes.queueDelayMs) {
        YMD.storageGet(['multithread', 'maxConcurrent', 'queueDelayMs']).then((next) => {
          queue.refreshConfigFromSettings(next);
          queue.emitNow();
        });
      }
      if (changes[YMD.HISTORY_KEY]) {
        const nextHistory = changes[YMD.HISTORY_KEY].newValue;
        downloadedHistory = nextHistory && typeof nextHistory === 'object' ? { ...nextHistory } : {};
        emitHistory();
      }
    });

    YMD.onPageMessage('ymd:page-ready', syncAllToPage);

    YMD.onPageMessage('ymd:request-download', (detail) => {
      const { trackId, position, title, artist } = detail || {};
      if (!trackId) return;
      const result = queue.enqueue({ trackId, position: position || 0, title, artist });
      if (result?.duplicate) {
        YMD.toast('Этот трек уже в очереди.', 'info');
      }
    });

    YMD.onPageMessage('ymd:download-artist-tracks', (detail) => {
      const artistId =
        detail?.artistId || window.location.pathname.match(/\/artist\/(\d+)\/tracks/i)?.[1];
      if (!artistId) {
        YMD.emit('ymd:artist-download-done', { success: false, cancelled: false });
        return;
      }
      enqueueArtistTracks(artistId);
    });

    YMD.onPageMessage('ymd:cancel-artist-download', (detail) => {
      const artistId = detail?.artistId;
      const groupId = artistGroups.get(artistId);
      if (groupId) queue.cancelGroup(groupId);
    });

    YMD.onPageMessage('ymd:playlist-filter-state', (detail) => {
      updateFilterState(detail || {});
    });

    YMD.onPageMessage('ymd:queue-toggle-pause', () => queue.togglePause());
    YMD.onPageMessage('ymd:queue-cancel-item', (detail) => queue.cancelItem(detail?.id));
    YMD.onPageMessage('ymd:queue-cancel-all', () => queue.cancelAll());
    YMD.onPageMessage('ymd:queue-retry-item', (detail) => queue.retryItem(detail?.id));
    YMD.onPageMessage('ymd:queue-retry-failed', () => queue.retryAllFailed());
    YMD.onPageMessage('ymd:queue-clear-finished', () => queue.clearFinished());

    syncAllToPage();

    let rafId = null;
    const scheduleScan = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        scanHeaderControls();
      });
    };

    const startObserver = () => {
      scanHeaderControls();
      new MutationObserver(scheduleScan).observe(document.body, {
        childList: true,
        subtree: true,
      });
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', startObserver);
    } else {
      startObserver();
    }
  }

  init().catch((err) => {
    console.error('[YMD] Initialization failed:', err);
  });
})();
