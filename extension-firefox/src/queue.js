(() => {
  const YMD = globalThis.YMD;
  const log = YMD.log;

  const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
  const MAX_RETRIES = 3;
  const MAX_UI_ITEMS = 60;

  function clamp(value, min, max, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, Math.round(num)));
  }

  function isRetryable(err) {
    if (!err || err.cancelled) return false;
    if (typeof err.status === 'number' && RETRYABLE_STATUS.has(err.status)) return true;
    return err.name === 'TimeoutError' || err.name === 'TypeError';
  }

  function createQueue(executeJob) {
    const items = []; // ordered queue entries (active + pending + recent finished)
    const itemsById = new Map();
    const groups = new Map();
    let seq = 1;
    let paused = false;
    let activeCount = 0;
    let lastStartAt = 0;
    let timerId = null;
    let emitScheduled = false;
    let config = {
      maxConcurrent: 3,
      delayMs: 400,
    };

    function refreshConfigFromSettings(settings) {
      if (!settings) return;
      if (settings.multithread === false) {
        config.maxConcurrent = 1;
      } else {
        config.maxConcurrent = clamp(settings.maxConcurrent, 1, 5, 3);
      }
      config.delayMs = clamp(settings.queueDelayMs, 0, 5000, 400);
    }

    function trimHistory() {
      if (items.length <= MAX_UI_ITEMS) return;
      for (let i = 0; i < items.length && items.length > MAX_UI_ITEMS; ) {
        const entry = items[i];
        if (entry.state === 'done' || entry.state === 'cancelled' || entry.state === 'error') {
          items.splice(i, 1);
          itemsById.delete(entry.id);
        } else {
          i++;
        }
      }
    }

    function buildSnapshot() {
      let queued = 0;
      let active = 0;
      let done = 0;
      let failed = 0;
      let cancelled = 0;

      for (const item of items) {
        if (item.state === 'queued') queued++;
        else if (item.state === 'fetching' || item.state === 'tagging' || item.state === 'saving') active++;
        else if (item.state === 'done') done++;
        else if (item.state === 'error') failed++;
        else if (item.state === 'cancelled') cancelled++;
      }

      const uiItems = items.slice(-MAX_UI_ITEMS).reverse().map((item) => ({
        id: item.id,
        trackId: item.trackId,
        title: item.title,
        artist: item.artist,
        state: item.state,
        percent: item.percent,
        error: item.error || '',
        groupId: item.groupId || null,
      }));

      return {
        paused,
        maxConcurrent: config.maxConcurrent,
        delayMs: config.delayMs,
        stats: { queued, active, done, failed, cancelled, total: items.length },
        items: uiItems,
      };
    }

    function emitNow() {
      emitScheduled = false;
      YMD.emit('ymd:queue-update', buildSnapshot());
    }

    function scheduleEmit() {
      if (emitScheduled) return;
      emitScheduled = true;
      setTimeout(emitNow, 60);
    }

    function notifyGroup(groupId) {
      if (!groupId) return;
      const group = groups.get(groupId);
      if (!group) return;

      let completed = 0;
      let failed = 0;
      let cancelled = 0;
      let percentSum = 0;
      let lastTitle = '';

      for (const id of group.itemIds) {
        const item = itemsById.get(id);
        if (!item) {
          completed++;
          percentSum += 100;
          continue;
        }
        if (item.state === 'done') {
          completed++;
          percentSum += 100;
          lastTitle = item.title;
        } else if (item.state === 'error') {
          failed++;
          percentSum += 100;
          lastTitle = item.title;
        } else if (item.state === 'cancelled') {
          cancelled++;
          percentSum += 100;
        } else {
          percentSum += item.percent || 0;
        }
      }

      const total = group.itemIds.length;
      const finished = completed + failed + cancelled;
      const overallPercent = total > 0 ? Math.round(percentSum / total) : 0;

      if (group.onProgress) {
        group.onProgress({
          current: completed + failed,
          completed,
          failed,
          cancelled,
          total,
          percent: overallPercent,
          lastTitle,
        });
      }

      if (finished >= total) {
        groups.delete(groupId);
        if (group.onDone) {
          group.onDone({
            success: completed > 0 || failed === 0,
            completed,
            failed,
            cancelled: group.cancelled || (cancelled > 0 && completed === 0 && failed === 0),
            total,
          });
        }
      }
    }

    function findActiveOrQueuedByTrack(trackId) {
      const normalized = YMD.normalizeTrackId(trackId);
      for (const item of items) {
        if (
          item.trackId === normalized &&
          (item.state === 'queued' || item.state === 'fetching' || item.state === 'tagging' || item.state === 'saving')
        ) {
          return item;
        }
      }
      return null;
    }

    function emitTrackEvent(item) {
      YMD.emit('ymd:download-progress', {
        trackId: item.trackId,
        rawTrackId: item.rawTrackId,
        state: item.state,
        percent: item.percent,
      });
    }

    function finishTrackItem(item, success, errorMessage = '', wasCancelled = false) {
      item.controller = null;
      item.state = wasCancelled ? 'cancelled' : success ? 'done' : 'error';
      item.percent = success ? 100 : item.percent;
      item.error = errorMessage;

      YMD.emit('ymd:download-done', {
        trackId: item.trackId,
        rawTrackId: item.rawTrackId,
        success,
        cancelled: wasCancelled,
        error: errorMessage,
      });

      if (item.groupId) notifyGroup(item.groupId);
      trimHistory();
      scheduleEmit();
    }

    async function runItem(item) {
      const controller = new AbortController();
      item.controller = controller;
      item.state = 'fetching';
      item.percent = 0;
      item.error = '';
      emitTrackEvent(item);
      scheduleEmit();

      try {
        for (let attempt = 0; ; attempt++) {
          if (controller.signal.aborted) {
            const err = new Error('Cancelled');
            err.cancelled = true;
            throw err;
          }
          try {
            const result = await executeJob(item, {
              signal: controller.signal,
              onProgress(percent) {
                if (controller.signal.aborted) return;
                const clamped = Math.max(0, Math.min(100, Math.round(percent)));
                if (clamped === item.percent) return;
                item.percent = clamped;
                item.state = 'fetching';
                emitTrackEvent(item);
                if (item.groupId) notifyGroup(item.groupId);
                scheduleEmit();
              },
              onStage(stage) {
                if (controller.signal.aborted) return;
                item.state = stage;
                emitTrackEvent(item);
                scheduleEmit();
              },
              onMeta(meta) {
                if (meta?.title) item.title = meta.title;
                if (meta?.artist) item.artist = meta.artist;
                scheduleEmit();
              },
            });
            if (result?.title) item.title = result.title;
            if (result?.artist) item.artist = result.artist;
            finishTrackItem(item, true);
            return;
          } catch (err) {
            if (err?.cancelled || controller.signal.aborted) {
              finishTrackItem(item, false, '', true);
              return;
            }
            if (!isRetryable(err) || attempt >= MAX_RETRIES) {
              throw err;
            }
            const delay = Math.min(8000, 600 * 2 ** attempt) + Math.round(Math.random() * 300);
            item.error = `Повтор ${attempt + 1}/${MAX_RETRIES}...`;
            log.warn('Retrying track download', { trackId: item.trackId, attempt: attempt + 1, delay, err });
            scheduleEmit();
            await YMD.sleep(delay, controller.signal);
          }
        }
      } catch (err) {
        if (err?.cancelled || controller.signal.aborted) {
          finishTrackItem(item, false, '', true);
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        log.error('Track download failed', { trackId: item.trackId, error: message });
        finishTrackItem(item, false, message, false);
        if (!item.groupId) {
          YMD.toast(`Не удалось скачать «${item.title}»: ${message}`, 'error');
        }
      } finally {
        activeCount = Math.max(0, activeCount - 1);
        pump();
      }
    }

    function schedulePump(waitMs) {
      if (timerId !== null) return;
      timerId = setTimeout(() => {
        timerId = null;
        pump();
      }, waitMs);
    }

    function pump() {
      if (paused) return;
      if (activeCount >= config.maxConcurrent) return;

      const next = items.find((item) => item.state === 'queued');
      if (!next) return;

      const elapsed = Date.now() - lastStartAt;
      if (lastStartAt > 0 && elapsed < config.delayMs) {
        schedulePump(config.delayMs - elapsed);
        return;
      }

      lastStartAt = Date.now();
      activeCount++;
      runItem(next);

      if (activeCount < config.maxConcurrent && items.some((item) => item.state === 'queued')) {
        schedulePump(Math.max(10, config.delayMs));
      }
    }

    function enqueue(entry) {
      const normalizedTrackId = YMD.normalizeTrackId(entry.trackId);
      if (!normalizedTrackId) return null;

      if (!entry.allowDuplicate) {
        const existing = findActiveOrQueuedByTrack(normalizedTrackId);
        if (existing) {
          return { item: existing, duplicate: true };
        }
      }

      const item = {
        id: `q-${seq++}`,
        trackId: normalizedTrackId,
        rawTrackId: String(entry.trackId),
        position: entry.position || 0,
        trackData: entry.trackData || null,
        bulkContext: entry.bulkContext || null,
        groupId: entry.groupId || null,
        title: entry.title || entry.trackData?.title || `Трек #${normalizedTrackId}`,
        artist:
          entry.artist ||
          entry.trackData?.artists?.map((a) => a.name).join(', ') ||
          '',
        state: 'queued',
        percent: 0,
        error: '',
        controller: null,
      };

      items.push(item);
      itemsById.set(item.id, item);
      trimHistory();
      emitTrackEvent(item);
      scheduleEmit();
      pump();
      return { item, duplicate: false };
    }

    function enqueueGroup(entries, callbacks = {}) {
      const groupId = `grp-${seq++}`;
      const itemIds = [];
      groups.set(groupId, {
        id: groupId,
        itemIds,
        cancelled: false,
        onProgress: callbacks.onProgress || null,
        onDone: callbacks.onDone || null,
      });

      for (const entry of entries) {
        const result = enqueue({ ...entry, groupId, allowDuplicate: true });
        if (result?.item) itemIds.push(result.item.id);
      }

      if (itemIds.length === 0) {
        groups.delete(groupId);
        callbacks.onDone?.({ success: false, completed: 0, failed: 0, cancelled: false, total: 0 });
        return null;
      }

      notifyGroup(groupId);
      return groupId;
    }

    function cancelItem(itemId) {
      const item = itemsById.get(itemId);
      if (!item) return;
      if (item.state === 'queued') {
        finishTrackItem(item, false, '', true);
      } else if (item.controller) {
        item.controller.abort();
      }
    }

    function cancelGroup(groupId) {
      const group = groups.get(groupId);
      if (!group) return;
      group.cancelled = true;
      for (const id of group.itemIds) {
        const item = itemsById.get(id);
        if (!item) continue;
        if (item.state === 'queued') {
          finishTrackItem(item, false, '', true);
        } else if (item.controller) {
          item.controller.abort();
        }
      }
    }

    function cancelAll() {
      for (const group of groups.values()) group.cancelled = true;
      for (const item of items) {
        if (item.state === 'queued') {
          finishTrackItem(item, false, '', true);
        } else if (item.controller) {
          item.controller.abort();
        }
      }
      scheduleEmit();
    }

    function retryItem(itemId) {
      const item = itemsById.get(itemId);
      if (!item || (item.state !== 'error' && item.state !== 'cancelled')) return;
      item.state = 'queued';
      item.percent = 0;
      item.error = '';
      emitTrackEvent(item);
      scheduleEmit();
      pump();
    }

    function retryAllFailed() {
      let count = 0;
      for (const item of items) {
        if (item.state === 'error' || item.state === 'cancelled') {
          item.state = 'queued';
          item.percent = 0;
          item.error = '';
          emitTrackEvent(item);
          count++;
        }
      }
      if (count > 0) {
        scheduleEmit();
        pump();
      }
    }

    function clearFinished() {
      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        if (item.state === 'done' || item.state === 'cancelled' || item.state === 'error') {
          itemsById.delete(item.id);
          items.splice(i, 1);
        }
      }
      emitNow();
    }

    function setPaused(nextPaused) {
      paused = Boolean(nextPaused);
      emitNow();
      if (!paused) pump();
    }

    function togglePause() {
      setPaused(!paused);
    }

    return {
      refreshConfigFromSettings,
      enqueue,
      enqueueGroup,
      cancelItem,
      cancelGroup,
      cancelAll,
      retryItem,
      retryAllFailed,
      clearFinished,
      setPaused,
      togglePause,
      getSnapshot: buildSnapshot,
      emitNow,
    };
  }

  YMD.createQueue = createQueue;
})();
