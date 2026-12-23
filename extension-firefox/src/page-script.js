(() => {
  if (window.__ymd_page_script_installed__) return;
  window.__ymd_page_script_installed__ = true;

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
    '<svg class="ymd-ring" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" stroke-width="3.5" opacity="0.25"/><circle class="ymd-progress" cx="18" cy="18" r="15" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="22, 100"/></svg>';
  const ICON_QUEUED =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>';
  const ICON_CHECK =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
  const ICON_ERROR =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
  const ICON_CANCEL =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
  const ICON_PAUSE =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>';
  const ICON_PLAY =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>';
  const ICON_RETRY =
    '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><polyline points="21 3 21 8 16 8"/></svg>';
  const ICON_CLOSE =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

  const LOG_LEVELS = { off: 0, error: 1, warn: 2, info: 3, debug: 4 };
  let logLevel = 'off';

  // Pass primitive JSON strings via CustomEvent on document so payloads cross
  // Firefox Xray boundaries cleanly without cloneInto/postMessage quirks.
  const listenerMap = new WeakMap();

  function postToContent(eventName, detail) {
    let serialized = 'null';
    try {
      serialized = JSON.stringify(detail === undefined ? null : detail);
    } catch (err) {
      console.error('[YMD page] Failed to serialize event', eventName, err);
    }
    document.dispatchEvent(new CustomEvent(eventName, { detail: serialized }));
  }

  function onContentMessage(eventName, handler) {
    const wrapped = (event) => {
      let detail = {};
      try {
        if (typeof event.detail === 'string') {
          detail = JSON.parse(event.detail) || {};
        } else if (event.detail && typeof event.detail === 'object') {
          detail = event.detail;
        }
      } catch (err) {
        console.error('[YMD page] Failed to parse content event', eventName, err);
        return;
      }
      try {
        handler(detail);
      } catch (err) {
        console.error('[YMD page] Content event handler failed', eventName, err);
      }
    };
    listenerMap.set(handler, wrapped);
    document.addEventListener(eventName, wrapped);
  }

  function offContentMessage(eventName, handler) {
    const wrapped = listenerMap.get(handler);
    if (wrapped) {
      document.removeEventListener(eventName, wrapped);
      listenerMap.delete(handler);
    }
  }

  function setLogLevel(level) {
    logLevel = Object.prototype.hasOwnProperty.call(LOG_LEVELS, level) ? level : 'off';
  }

  function log(level, ...args) {
    if (LOG_LEVELS[logLevel] >= LOG_LEVELS[level]) {
      console[level === 'debug' ? 'debug' : level]('[YMD page]', ...args);
    }
  }

  function normalizeTrackId(raw) {
    if (raw === null || raw === undefined) return '';
    return String(raw).split(':')[0].trim();
  }

  function getApiHost() {
    const match = window.location.host.match(/music\.yandex\.([a-z]+)/i);
    return match?.[1] ? `api.music.yandex.${match[1]}` : 'api.music.yandex.ru';
  }

  // --- React props extraction ---

  function getReactProps(el) {
    if (!el) return null;
    const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
    return key ? el[key] : null;
  }

  function extractTrackFromElement(el) {
    const props = getReactProps(el);
    if (!props) return null;

    const children = Array.isArray(props.children) ? props.children : [props.children];

    // HorizontalCardContainer_root
    for (const child of children) {
      const track = child?.props?.track;
      if (track?.id) {
        return {
          trackId: normalizeTrackId(track.id),
          title: track.title || '',
          artist: track.artists?.map((a) => a.name).join(', ') || '',
          source: 'track-card',
        };
      }
    }

    // VibePage_playerBlock
    const vibeId =
      children[0]?.props?.children?.props?.objectId ||
      children[1]?.props?.children?.props?.trackId ||
      children[0]?.props?.mainObjectId;
    if (vibeId) {
      return {
        trackId: normalizeTrackId(vibeId),
        title: children[0]?.props?.children?.props?.title || '',
        artist: '',
        source: 'vibe-player',
      };
    }

    // PlayerBar / PageHeaderBase_controls
    const singleTrack =
      props.children?.props?.track ||
      props.children?.props?.afterTitle?.props?.children?.props?.track;
    if (singleTrack?.id) {
      return {
        trackId: normalizeTrackId(singleTrack.id),
        title: singleTrack.title || '',
        artist: singleTrack.artists?.map((a) => a.name).join(', ') || '',
        source: 'player',
      };
    }

    return null;
  }

  function extractActivePlayerTrack() {
    const desktop = document.querySelector('[class*="PlayerBarDesktopWithBackgroundProgressBar_description"]');
    const mobile = document.querySelector('[class*="PlayerBarMobile_description"]');
    return extractTrackFromElement(desktop) || extractTrackFromElement(mobile);
  }

  function extractVibeTrack() {
    const vibeBlock = document.querySelector('[class*="VibePage_playerBlock"]');
    const fromVibe = extractTrackFromElement(vibeBlock);
    if (fromVibe?.trackId) {
      const fromBar = extractActivePlayerTrack();
      if (fromBar?.trackId === fromVibe.trackId && fromBar.title) {
        return { ...fromVibe, title: fromBar.title, artist: fromBar.artist };
      }
      return fromVibe;
    }
    // Fallback: when VibePage DOM structure changes, use bottom player bar track.
    return extractActivePlayerTrack();
  }

  // --- Playlist filter fetch interceptor ---

  function parseUrl(input) {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
    if (!raw) return null;
    try {
      return new URL(raw, window.location.origin);
    } catch {
      return null;
    }
  }

  function handleFilterResponse(url, response) {
    if (!response.ok || url.hostname !== getApiHost()) return;
    if (url.pathname === '/filters/tracks') {
      response
        .clone()
        .json()
        .then((data) => {
          const filters = Array.isArray(data?.filters)
            ? data.filters
            : Array.isArray(data?.result?.filters)
              ? data.result.filters
              : [];
          if (filters.length === 0) return;
          postToContent('ymd:playlist-filter-state', {
            filters: filters.map((f) => ({
              id: f.id,
              name: f.name,
              tracks: Array.isArray(f.tracks) ? f.tracks : [],
            })),
          });
        })
        .catch(() => {});
      return;
    }
    const match = url.pathname.match(/^\/filters\/(.+)$/);
    if (match && match[1] !== 'tracks') {
      response
        .clone()
        .json()
        .then((data) => {
          const filter = data?.result || data;
          if (!filter?.id) return;
          postToContent('ymd:playlist-filter-state', {
            currentFilterId: String(filter.id),
            currentFilterName: String(filter.name || filter.id),
          });
        })
        .catch(() => {});
    }
  }

  function installFetchInterceptor() {
    if (window.__ymd_filter_fetch_interceptor_installed__) return;
    if (typeof window.fetch !== 'function') return;
    window.__ymd_filter_fetch_interceptor_installed__ = true;
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const response = await nativeFetch(...args);
      const url = parseUrl(args[0]);
      if (url) handleFilterResponse(url, response);
      return response;
    };
  }

  // --- Toast notifications ---

  let toastContainer = null;

  function ensureToastContainer() {
    if (toastContainer && toastContainer.isConnected) return toastContainer;
    toastContainer = document.createElement('div');
    toastContainer.className = 'ymd-toast-stack';
    toastContainer.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastContainer);
    return toastContainer;
  }

  function showToast(message, kind = 'info') {
    if (!document.body || !message) return;
    const host = ensureToastContainer();
    const el = document.createElement('div');
    el.className = `ymd-toast ymd-toast--${kind}`;
    el.textContent = message;
    host.appendChild(el);

    while (host.children.length > 4) {
      host.firstElementChild.remove();
    }

    requestAnimationFrame(() => el.classList.add('is-visible'));
    setTimeout(() => {
      el.classList.remove('is-visible');
      setTimeout(() => el.remove(), 220);
    }, kind === 'error' ? 5000 : 3200);
  }

  // --- Central track state, history & button registry ---

  const trackStates = new Map(); // trackId -> { state, percent, resetTimer }
  const buttonEntries = new Set(); // { button, resolveInfo, isDynamic }
  let historyMap = {}; // trackId -> { title, artist, album, format, ts }

  function formatShortDate(ts) {
    if (!ts) return '';
    try {
      const d = new Date(ts);
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      return `${day}.${month}`;
    } catch {
      return '';
    }
  }

  function syncAllButtons() {
    for (const entry of buttonEntries) {
      if (!entry.button.isConnected) {
        buttonEntries.delete(entry);
        continue;
      }
      syncButtonEntry(entry);
    }
  }

  function setTrackState(trackId, state, percent = 0) {
    const id = normalizeTrackId(trackId);
    if (!id) return;

    const prev = trackStates.get(id);
    if (prev?.resetTimer) clearTimeout(prev.resetTimer);

    const entry = { state, percent, resetTimer: null };
    if (state === 'done' || state === 'error' || state === 'cancelled') {
      const delay = state === 'done' ? 2500 : state === 'error' ? 4000 : 1200;
      entry.resetTimer = setTimeout(() => {
        const cur = trackStates.get(id);
        if (cur === entry) {
          trackStates.delete(id);
          syncButtonsForTrack(id);
        }
      }, delay);
    }

    trackStates.set(id, entry);
    syncButtonsForTrack(id);
  }

  function renderButtonState(button, stateInfo, fallbackTitle, historyEntry) {
    const state = stateInfo?.state || 'idle';
    const percent = stateInfo?.percent || 0;
    const prevState = button.dataset.ymdState;
    const isDownloaded = Boolean(historyEntry) && state === 'idle';

    button.dataset.ymdState = state;
    button.classList.toggle('_queued', state === 'queued');
    button.classList.toggle('_active', state === 'fetching' || state === 'tagging' || state === 'saving');
    button.classList.toggle('_done', state === 'done');
    button.classList.toggle('_error', state === 'error');
    button.classList.toggle('_downloaded', isDownloaded);
    button.setAttribute('aria-busy', String(state === 'queued' || state === 'fetching' || state === 'tagging' || state === 'saving'));

    if (state === 'idle' || state === 'cancelled') {
      if (prevState !== 'idle' && prevState !== 'cancelled') setButtonContent(button, ICON_DOWNLOAD);
      button.disabled = false;
      const dateStr = isDownloaded ? formatShortDate(historyEntry.ts) : '';
      button.title = isDownloaded
        ? `Уже скачано${dateStr ? ` (${dateStr})` : ''} — нажмите, чтобы скачать снова`
        : fallbackTitle;
      button.setAttribute('aria-label', button.title);
      button.removeAttribute('aria-valuenow');
      return;
    }

    if (state === 'queued') {
      if (prevState !== 'queued') setButtonContent(button, ICON_QUEUED);
      button.disabled = false; // clicking opens queue drawer instead of hanging
      button.title = 'В очереди (нажмите, чтобы открыть очередь)';
      button.setAttribute('aria-label', button.title);
      button.removeAttribute('aria-valuenow');
      return;
    }

    if (state === 'fetching' || state === 'tagging' || state === 'saving') {
      if (prevState !== 'fetching' && prevState !== 'tagging' && prevState !== 'saving') {
        setButtonContent(button, ICON_PROGRESS);
      }
      const svg = button.querySelector('.ymd-ring');
      const ring = button.querySelector('.ymd-progress');
      const isIndeterminate = state !== 'fetching' || percent <= 0;
      if (svg) svg.classList.toggle('is-spinning', isIndeterminate);
      if (ring) {
        const dash = isIndeterminate ? 24 : Math.max(8, percent);
        ring.setAttribute('stroke-dasharray', `${dash}, 100`);
      }
      button.disabled = false; // allow clicking to open queue drawer
      button.title =
        state === 'tagging'
          ? 'Запись тегов…'
          : state === 'saving'
            ? 'Сохранение…'
            : percent > 0
              ? `Скачивание ${percent}%`
              : 'Подготовка…';
      button.setAttribute('aria-label', button.title);
      if (!isIndeterminate) button.setAttribute('aria-valuenow', String(percent));
      else button.removeAttribute('aria-valuenow');
      return;
    }

    if (state === 'done') {
      if (prevState !== 'done') setButtonContent(button, ICON_CHECK);
      button.disabled = false;
      button.title = 'Скачано (нажмите, чтобы скачать ещё раз)';
      button.setAttribute('aria-label', button.title);
      button.removeAttribute('aria-valuenow');
      return;
    }

    if (state === 'error') {
      if (prevState !== 'error') setButtonContent(button, ICON_ERROR);
      button.disabled = false;
      button.title = 'Ошибка (нажмите, чтобы повторить)';
      button.setAttribute('aria-label', button.title);
      button.removeAttribute('aria-valuenow');
    }
  }

  function syncButtonEntry(entry) {
    if (!entry.button.isConnected) {
      buttonEntries.delete(entry);
      return;
    }
    const info = entry.isDynamic ? entry.resolveInfo() : { trackId: entry.staticTrackId };
    const trackId = normalizeTrackId(info?.trackId || entry.staticTrackId);
    entry.boundTrackId = trackId;
    const stateInfo = trackId ? trackStates.get(trackId) : null;
    const historyEntry = trackId ? historyMap[trackId] : null;
    renderButtonState(entry.button, stateInfo, entry.defaultTitle, historyEntry);
  }

  function syncButtonsForTrack(trackId) {
    for (const entry of buttonEntries) {
      if (!entry.button.isConnected) {
        buttonEntries.delete(entry);
        continue;
      }
      if (entry.isDynamic || entry.boundTrackId === trackId) {
        syncButtonEntry(entry);
      }
    }
  }

  function syncDynamicButtons() {
    for (const entry of buttonEntries) {
      if (!entry.button.isConnected) {
        buttonEntries.delete(entry);
        continue;
      }
      if (entry.isDynamic) {
        syncButtonEntry(entry);
      }
    }
  }

  function createTrackButton(options) {
    const {
      extraClasses = [],
      title = 'Скачать',
      source = 'unknown',
      staticTrackId = '',
      resolveInfo = () => null,
      isDynamic = false,
    } = options;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.classList.add('__ymd_download', ...extraClasses);
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.dataset.ymdSource = source;
    btn.dataset.ymdState = 'idle';
    setButtonContent(btn, ICON_DOWNLOAD);

    const entry = {
      button: btn,
      staticTrackId: normalizeTrackId(staticTrackId),
      boundTrackId: normalizeTrackId(staticTrackId),
      resolveInfo,
      isDynamic,
      defaultTitle: title,
    };
    buttonEntries.add(entry);

    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      event.preventDefault();

      const info = resolveInfo() || (entry.staticTrackId ? { trackId: entry.staticTrackId } : null);
      const trackId = normalizeTrackId(info?.trackId || entry.staticTrackId);

      if (!trackId) {
        showToast('Не удалось определить трек. Попробуйте обновить страницу.', 'error');
        return;
      }

      const currentState = trackStates.get(trackId)?.state;
      if (currentState === 'queued' || currentState === 'fetching' || currentState === 'tagging' || currentState === 'saving') {
        openQueueDrawer();
        return;
      }

      log('info', 'request download', trackId, source);
      setTrackState(trackId, 'queued', 0);
      postToContent('ymd:request-download', {
        trackId,
        position: 0,
        title: info?.title || '',
        artist: info?.artist || '',
      });
    });

    syncButtonEntry(entry);
    return btn;
  }

  // --- DOM injectors ---

  function injectTrackCard(card) {
    const bar = card.querySelector('[class*="CommonControlsBar_root"]');
    if (!bar || bar.querySelector('.__ymd_download')) return;
    const buttons = bar.querySelectorAll('button');
    if (buttons.length < 2 || buttons[1].disabled) return;

    const initial = extractTrackFromElement(card);
    const btn = createTrackButton({
      source: 'track-card',
      staticTrackId: initial?.trackId || '',
      resolveInfo: () => extractTrackFromElement(card),
    });

    const removeBtn = bar.querySelector('[class*="CommonControlsBar_removeButton"]');
    if (removeBtn) removeBtn.insertAdjacentElement('afterend', btn);
    else bar.insertBefore(btn, buttons[0]);
  }

  function injectPlayerBars() {
    document
      .querySelectorAll(
        '[class*="PlayerBarDesktopWithBackgroundProgressBar_meta"], [class*="PlayerBarMobile_infoButtons"]'
      )
      .forEach((host) => {
        if (host.querySelector('.__ymd_download_player')) return;
        const btn = createTrackButton({
          extraClasses: ['__ymd_download_player'],
          title: 'Скачать текущий трек',
          source: 'player',
          isDynamic: true,
          resolveInfo: extractActivePlayerTrack,
        });
        host.prepend(btn);
      });
  }

  function injectVibeButton() {
    const root = document.querySelector('[class*="VibePlayerBar_root"]');
    if (!root) return;
    const progress = root.querySelector('[class*="VibePlayerBar_progress"]');
    if (!progress || progress.querySelector('.__ymd_download_vibe')) return;

    const btn = createTrackButton({
      extraClasses: ['__ymd_download_vibe'],
      title: 'Скачать текущий трек',
      source: 'vibe-player',
      isDynamic: true,
      resolveInfo: extractVibeTrack,
    });
    progress.appendChild(btn);
  }

  function injectTrackModal() {
    const controls = document.querySelector(
      '[class*="TrackModalControls_controlsContainer"]:not(._ym_track_modal_ready)'
    );
    if (!controls) return;
    controls.classList.add('_ym_track_modal_ready');
    if (controls.querySelector('.__ymd_download_modal')) return;

    const header = controls.closest('[class*="PageHeaderBase_controls"]');
    const initial = extractTrackFromElement(header);
    const btn = createTrackButton({
      extraClasses: ['__ymd_download_modal'],
      source: 'track-modal',
      staticTrackId: initial?.trackId || '',
      resolveInfo: () => extractTrackFromElement(header),
    });
    controls.prepend(btn);
  }

  function injectArtistDownloadAll() {
    const artistId = window.location.pathname.match(/\/artist\/(\d+)\/tracks/i)?.[1];
    if (!artistId) return;
    const container = document.querySelector('[class*="TextHeader_staticItem"]:not(._ym_artist_ready_static)');
    if (!container) return;
    container.classList.add('_ym_artist_ready_static');
    if (container.querySelector('.__ymd_download')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = '__ymd_download __ymd_artist_download_all';
    btn.title = 'Скачать всё';
    btn.setAttribute('aria-label', 'Скачать всё');
    setButtonContent(btn, ICON_DOWNLOAD);
    btn.dataset.ymdArtistId = artistId;

    let running = false;
    let confirmArmed = false;
    let confirmTimer = null;
    let hovering = false;
    let current = 0;
    let total = 0;

    function reset() {
      running = false;
      confirmArmed = false;
      clearTimeout(confirmTimer);
      btn.classList.remove('_downloading', '_danger');
      setButtonContent(btn, ICON_DOWNLOAD);
      btn.title = 'Скачать всё';
    }

    function updateLabel() {
      const countEl = btn.querySelector('.ymd-count');
      if (!countEl) return;
      if (confirmArmed) countEl.textContent = 'Стоп?';
      else if (hovering && running) countEl.textContent = 'Прервать';
      else countEl.textContent = `${current}/${total}`;
    }

    const onProgress = (detail) => {
      if (!running) return;
      current = detail.current;
      total = detail.total;
      const ring = btn.querySelector('.ymd-progress');
      if (ring) ring.setAttribute('stroke-dasharray', `${detail.percent}, 100`);
      updateLabel();
    };

    const onDone = (detail) => {
      offContentMessage('ymd:artist-download-progress', onProgress);
      offContentMessage('ymd:artist-download-done', onDone);
      clearTimeout(confirmTimer);
      confirmArmed = false;
      running = false;
      btn.classList.remove('_danger');
      const { success, cancelled } = detail || {};
      if (cancelled) {
        setButtonContent(btn, ICON_CANCEL, 'Прервано');
        setTimeout(reset, 2000);
      } else if (success) {
        setButtonContent(btn, ICON_CHECK, 'Готово');
        setTimeout(reset, 2500);
      } else {
        reset();
      }
    };

    btn.addEventListener('mouseenter', () => {
      hovering = true;
      if (running) {
        btn.classList.add('_danger');
        updateLabel();
      }
    });

    btn.addEventListener('mouseleave', () => {
      hovering = false;
      if (running && !confirmArmed) {
        btn.classList.remove('_danger');
        updateLabel();
      }
    });

    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      event.preventDefault();
      if (running) {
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
        postToContent('ymd:cancel-artist-download', { artistId });
        return;
      }

      running = true;
      current = 0;
      total = 0;
      btn.classList.add('_downloading');
      setButtonContent(btn, ICON_PROGRESS, '…', 'ymd-count');
      onContentMessage('ymd:artist-download-progress', onProgress);
      onContentMessage('ymd:artist-download-done', onDone);
      postToContent('ymd:download-artist-tracks', { artistId });
    });

    const heading = container.querySelector('h1');
    if (heading?.parentNode) heading.parentNode.insertBefore(btn, heading);
    else container.prepend(btn);
  }

  // --- Floating Queue Dock & Drawer ---

  let queueRoot = null;
  let drawerOpen = false;
  let lastSnapshot = {
    paused: false,
    maxConcurrent: 3,
    delayMs: 400,
    stats: { queued: 0, active: 0, done: 0, failed: 0, cancelled: 0, total: 0 },
    items: [],
  };

  function statusText(item) {
    if (item.error && item.state !== 'error') return item.error;
    switch (item.state) {
      case 'queued':
        return 'В очереди';
      case 'fetching':
        return item.percent > 0 ? `${item.percent}%` : 'Подготовка';
      case 'tagging':
        return 'Теги…';
      case 'saving':
        return 'Сохранение…';
      case 'done':
        return 'Готово';
      case 'cancelled':
        return 'Отменено';
      case 'error':
        return item.error || 'Ошибка';
      default:
        return item.state;
    }
  }

  function prefersReducedMotion() {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  }

  function ensureQueueWidget() {
    if (queueRoot && queueRoot.isConnected) return queueRoot;
    queueRoot = document.createElement('div');
    queueRoot.className = 'ymd-queue-dock';
    queueRoot.hidden = true;
    const mk = (tag, cls, text) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text !== undefined) el.textContent = text;
      return el;
    };

    const drawer = mk('div', 'ymd-queue-drawer');
    drawer.id = 'ymd-queue-panel';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'false');
    drawer.setAttribute('aria-label', 'Очередь загрузок');
    drawer.setAttribute('aria-hidden', 'true');

    const handle = mk('div', 'ymd-queue-handle');
    handle.setAttribute('aria-hidden', 'true');
    handle.appendChild(mk('span'));

    const header = mk('div', 'ymd-queue-header');
    const titleWrap = mk('div', 'ymd-queue-title');
    titleWrap.append(mk('span', '', 'Очередь'), mk('span', 'ymd-queue-meta'));

    const actions = mk('div', 'ymd-queue-actions');
    const pauseAction = mk('button', 'ymd-qbtn');
    pauseAction.type = 'button';
    pauseAction.dataset.action = 'pause';
    pauseAction.title = 'Пауза';
    pauseAction.setAttribute('aria-label', 'Пауза');

    const retryAllBtn = mk('button', 'ymd-qbtn');
    retryAllBtn.type = 'button';
    retryAllBtn.dataset.action = 'retry-failed';
    retryAllBtn.title = 'Повторить ошибки';
    retryAllBtn.setAttribute('aria-label', 'Повторить ошибки');
    retryAllBtn.hidden = true;
    setButtonContent(retryAllBtn, ICON_RETRY);

    const clearBtn = mk('button', 'ymd-qbtn', 'Очистить');
    clearBtn.type = 'button';
    clearBtn.dataset.action = 'clear';
    clearBtn.title = 'Очистить завершённые';

    const cancelAllBtn = mk('button', 'ymd-qbtn', 'Стоп');
    cancelAllBtn.type = 'button';
    cancelAllBtn.dataset.action = 'cancel-all';
    cancelAllBtn.title = 'Отменить всё';
    cancelAllBtn.hidden = true;

    const closeBtn = mk('button', 'ymd-qbtn ymd-qbtn-icon');
    closeBtn.type = 'button';
    closeBtn.dataset.action = 'close';
    closeBtn.title = 'Свернуть';
    closeBtn.setAttribute('aria-label', 'Свернуть очередь');
    setButtonContent(closeBtn, ICON_CLOSE);

    actions.append(pauseAction, retryAllBtn, clearBtn, cancelAllBtn, closeBtn);
    header.append(titleWrap, actions);

    const list = mk('div', 'ymd-queue-list');
    list.setAttribute('role', 'list');
    drawer.append(handle, header, list);

    const pill = mk('button', 'ymd-queue-pill');
    pill.type = 'button';
    pill.setAttribute('aria-expanded', 'false');
    pill.setAttribute('aria-controls', 'ymd-queue-panel');
    const pillDot = mk('span', 'ymd-queue-pill-dot');
    pillDot.setAttribute('aria-hidden', 'true');
    const pillLabel = mk('span', 'ymd-queue-pill-label');
    const pillBar = mk('span', 'ymd-queue-pill-bar');
    pillBar.setAttribute('aria-hidden', 'true');
    pillBar.appendChild(mk('span'));
    pill.append(pillDot, pillLabel, pillBar);

    const announcer = mk('span', 'ymd-sr-only');
    announcer.setAttribute('aria-live', 'polite');
    announcer.dataset.announcer = '';

    queueRoot.append(drawer, pill, announcer);

    pill.addEventListener('click', () => {
      if (drawerOpen) closeQueueDrawer({ restoreFocus: true });
      else openQueueDrawer({ moveFocus: true });
    });

    // Touch drag gesture adapted from open-ui snippets/106 (resistance 0.35, -35px open / 45px dismiss).
    let dragStartY = null;
    let dragDelta = 0;

    const resetDrag = () => {
      dragStartY = null;
      dragDelta = 0;
      drawer.classList.remove('is-dragging');
      drawer.style.removeProperty('--ymd-drag-y');
    };

    header.addEventListener(
      'touchstart',
      (e) => {
        if (!drawerOpen || e.touches.length !== 1) return;
        dragStartY = e.touches[0].clientY;
        dragDelta = 0;
        drawer.classList.add('is-dragging');
      },
      { passive: true }
    );

    header.addEventListener(
      'touchmove',
      (e) => {
        if (dragStartY === null || e.touches.length !== 1) return;
        dragDelta = e.touches[0].clientY - dragStartY;
        if (!prefersReducedMotion() && dragDelta > 0) {
          drawer.style.setProperty('--ymd-drag-y', `${Math.round(dragDelta * 0.35)}px`);
        }
      },
      { passive: true }
    );

    header.addEventListener('touchend', () => {
      if (dragStartY === null) return;
      const shouldClose = dragDelta > 45;
      resetDrag();
      if (shouldClose) closeQueueDrawer({ restoreFocus: true });
    });

    header.addEventListener('touchcancel', resetDrag);

    let pillTouchStartY = null;
    pill.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) return;
        pillTouchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );
    pill.addEventListener(
      'touchend',
      (e) => {
        if (pillTouchStartY === null || e.changedTouches.length !== 1) return;
        const dy = e.changedTouches[0].clientY - pillTouchStartY;
        pillTouchStartY = null;
        if (dy < -35) openQueueDrawer({ moveFocus: false });
      },
      { passive: true }
    );

    queueRoot.addEventListener('click', (event) => {
      const actionBtn = event.target.closest('[data-action]');
      if (!actionBtn) return;
      const action = actionBtn.dataset.action;
      const id = actionBtn.dataset.id;

      if (action === 'close') {
        closeQueueDrawer({ restoreFocus: true });
      } else if (action === 'pause') {
        postToContent('ymd:queue-toggle-pause');
      } else if (action === 'retry-failed') {
        postToContent('ymd:queue-retry-failed');
      } else if (action === 'clear') {
        postToContent('ymd:queue-clear-finished');
      } else if (action === 'cancel-all') {
        postToContent('ymd:queue-cancel-all');
      } else if (action === 'cancel-item' && id) {
        postToContent('ymd:queue-cancel-item', { id });
      } else if (action === 'retry-item' && id) {
        postToContent('ymd:queue-retry-item', { id });
      }
    });

    // Keyboard Escape closes drawer and restores focus to the pill opener.
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && drawerOpen) {
        event.stopPropagation();
        closeQueueDrawer({ restoreFocus: true });
      }
    });

    // Click/tap outside collapses back into the pill (snippets/106 pattern).
    document.addEventListener('pointerdown', (event) => {
      if (!drawerOpen || !queueRoot) return;
      if (queueRoot.contains(event.target)) return;
      if (event.target.closest?.('.__ymd_download')) return;
      closeQueueDrawer({ restoreFocus: false });
    });

    document.body.appendChild(queueRoot);
    return queueRoot;
  }

  function closeQueueDrawer({ restoreFocus = false } = {}) {
    if (!queueRoot) return;
    drawerOpen = false;
    queueRoot.classList.remove('is-open');
    const drawer = queueRoot.querySelector('.ymd-queue-drawer');
    const pill = queueRoot.querySelector('.ymd-queue-pill');
    drawer.setAttribute('aria-hidden', 'true');
    pill.setAttribute('aria-expanded', 'false');
    if (restoreFocus) pill.focus();
  }

  function openQueueDrawer({ moveFocus = false } = {}) {
    if (!document.body) return;
    const root = ensureQueueWidget();
    root.hidden = false;
    drawerOpen = true;
    renderQueue(lastSnapshot);
    const drawer = root.querySelector('.ymd-queue-drawer');
    const pill = root.querySelector('.ymd-queue-pill');
    drawer.setAttribute('aria-hidden', 'false');
    pill.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      root.classList.add('is-open');
      if (moveFocus) {
        const firstBtn = drawer.querySelector('button:not([hidden]):not([disabled])');
        firstBtn?.focus();
      }
    });
  }

  function announce(text) {
    if (!queueRoot) return;
    const el = queueRoot.querySelector('[data-announcer]');
    if (!el) return;
    el.textContent = '';
    requestAnimationFrame(() => {
      el.textContent = text;
    });
  }

  function renderQueue(snapshot) {
    lastSnapshot = snapshot;
    if (!document.body) return;

    const { stats, paused, items } = snapshot;
    const inFlight = stats.active + stats.queued;
    const shouldShow = stats.total > 0 || drawerOpen;

    if (!queueRoot && !shouldShow) return;
    const root = ensureQueueWidget();
    root.hidden = !shouldShow;
    if (!shouldShow) return;

    const pill = root.querySelector('.ymd-queue-pill');
    const pillLabel = root.querySelector('.ymd-queue-pill-label');
    const pillDot = root.querySelector('.ymd-queue-pill-dot');
    const pillBarFill = root.querySelector('.ymd-queue-pill-bar > span');

    pillDot.className = 'ymd-queue-pill-dot';
    if (paused && inFlight > 0) {
      pillDot.classList.add('is-paused');
      pillLabel.textContent = `Пауза · ${inFlight}`;
    } else if (inFlight > 0) {
      pillDot.classList.add('is-active');
      pillLabel.textContent = stats.queued > 0 ? `${stats.active} в работе · ${stats.queued} ждёт` : `Загрузка · ${stats.active}`;
    } else if (stats.failed > 0) {
      pillDot.classList.add('is-error');
      pillLabel.textContent = `Готово ${stats.done} · ошибок ${stats.failed}`;
    } else {
      pillDot.classList.add('is-done');
      pillLabel.textContent = `Готово: ${stats.done}`;
    }

    const totalForBar = Math.max(1, items.length);
    const completedWeight = items.reduce((sum, item) => {
      if (item.state === 'done' || item.state === 'error' || item.state === 'cancelled') return sum + 100;
      if (item.state === 'tagging' || item.state === 'saving') return sum + 95;
      return sum + (item.percent || 0);
    }, 0);
    pillBarFill.style.width = `${Math.round(completedWeight / totalForBar)}%`;

    root.querySelector('.ymd-queue-meta').textContent = `${stats.done}/${stats.total}`;
    const pauseBtn = root.querySelector('[data-action="pause"]');
    setButtonContent(pauseBtn, paused ? ICON_PLAY : ICON_PAUSE);
    pauseBtn.title = paused ? 'Продолжить очередь' : 'Поставить на паузу';
    pauseBtn.setAttribute('aria-label', pauseBtn.title);
    root.querySelector('[data-action="retry-failed"]').hidden = stats.failed === 0;
    root.querySelector('[data-action="cancel-all"]').hidden = inFlight === 0;

    const list = root.querySelector('.ymd-queue-list');
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ymd-queue-empty';
      empty.textContent = 'Очередь пуста';
      list.replaceChildren(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const isActive = item.state === 'fetching' || item.state === 'tagging' || item.state === 'saving';
      const isQueued = item.state === 'queued';
      const isFailed = item.state === 'error' || item.state === 'cancelled';
      const barWidth = item.state === 'done' ? 100 : item.state === 'tagging' || item.state === 'saving' ? 95 : item.percent || 0;

      const row = document.createElement('div');
      row.className = `ymd-qitem is-${item.state}`;
      row.setAttribute('role', 'listitem');

      const main = document.createElement('div');
      main.className = 'ymd-qitem-main';

      const titleEl = document.createElement('div');
      titleEl.className = 'ymd-qitem-title';
      titleEl.textContent = item.title || '';

      const sub = document.createElement('div');
      sub.className = 'ymd-qitem-sub';

      const artistEl = document.createElement('span');
      artistEl.textContent = item.artist || 'Yandex Music';

      const statusEl = document.createElement('span');
      statusEl.className = 'ymd-qitem-status';
      statusEl.textContent = statusText(item);

      sub.append(artistEl, statusEl);

      const bar = document.createElement('div');
      bar.className = 'ymd-qitem-bar';
      const barFill = document.createElement('span');
      barFill.style.width = `${barWidth}%`;
      bar.appendChild(barFill);

      main.append(titleEl, sub, bar);

      const actionWrap = document.createElement('div');
      actionWrap.className = 'ymd-qitem-action';

      if (isActive || isQueued) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ymd-qitem-btn';
        btn.dataset.action = 'cancel-item';
        btn.dataset.id = String(item.id || '');
        btn.title = 'Отменить';
        btn.setAttribute('aria-label', 'Отменить');
        setButtonContent(btn, ICON_CLOSE);
        actionWrap.appendChild(btn);
      } else if (isFailed) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ymd-qitem-btn';
        btn.dataset.action = 'retry-item';
        btn.dataset.id = String(item.id || '');
        btn.title = 'Повторить';
        btn.setAttribute('aria-label', 'Повторить');
        setButtonContent(btn, ICON_RETRY);
        actionWrap.appendChild(btn);
      }

      row.append(main, actionWrap);
      fragment.appendChild(row);
    }
    list.replaceChildren(fragment);
  }

  // --- Event wiring (via Firefox-safe postMessage bridge) ---

  onContentMessage('ymd:page-config', (detail) => {
    setLogLevel(detail?.logLevel);
  });

  onContentMessage('ymd:log-level', (detail) => {
    setLogLevel(detail?.level);
  });

  onContentMessage('ymd:history-update', (detail) => {
    if (detail?.history && typeof detail.history === 'object') {
      historyMap = detail.history;
      syncAllButtons();
    }
  });

  onContentMessage('ymd:download-progress', (detail) => {
    const { trackId, state, percent } = detail || {};
    if (trackId) setTrackState(trackId, state || 'fetching', percent || 0);
  });

  onContentMessage('ymd:download-done', (detail) => {
    const { trackId, success, cancelled } = detail || {};
    if (!trackId) return;
    setTrackState(trackId, cancelled ? 'cancelled' : success ? 'done' : 'error', success ? 100 : 0);
    if (cancelled) announce('Загрузка отменена');
    else if (success) announce('Трек скачан');
    else announce('Ошибка при скачивании трека');
  });

  onContentMessage('ymd:queue-update', (detail) => {
    if (detail?.stats) renderQueue(detail);
  });

  onContentMessage('ymd:toast', (detail) => {
    if (detail?.message) showToast(detail.message, detail.kind || 'info');
  });

  // Handshake so content script replays config, queue, and history once listeners are ready.
  postToContent('ymd:page-ready');

  // --- Throttled DOM scanner ---

  function scanDom() {
    document.querySelectorAll('[class*="HorizontalCardContainer_root"]:not(._ym_ready)').forEach((card) => {
      card.classList.add('_ym_ready');
      injectTrackCard(card);
    });
    injectPlayerBars();
    injectVibeButton();
    injectTrackModal();
    injectArtistDownloadAll();
    syncDynamicButtons();
  }

  function start() {
    installFetchInterceptor();
    scanDom();

    let rafId = null;
    const scheduleScan = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        scanDom();
      });
    };

    const attachObserver = () => {
      new MutationObserver(scheduleScan).observe(document.body, {
        childList: true,
        subtree: true,
      });
      // Safety poll for My Wave / PlayerBar track changes without DOM mutations.
      setInterval(syncDynamicButtons, 900);
      renderQueue(lastSnapshot);
    };

    if (document.body) attachObserver();
    else document.addEventListener('DOMContentLoaded', attachObserver);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
