(() => {
  const YMD = globalThis.YMD;
  const log = YMD.log;

  const TEXT_ENCODER = new TextEncoder();
  const COVER_JPEG_QUALITY = 0.95;
  const COVER_MAX_RETRIES = 3;
  const COVER_RETRY_BASE_MS = 500;
  const COVER_TIMEOUT_MS = 15000;

  const FULL_BOXES = new Set([
    'mvhd', 'tkhd', 'mdhd', 'hdlr', 'vmhd', 'smhd', 'dref',
    'stsd', 'stts', 'stsc', 'stsz', 'stco', 'co64', 'esds', 'dfLa',
  ]);

  const MP4_ATOM = {
    moov: 0x6d6f6f76,
    meta: 0x6d657461,
    ilst: 0x696c7374,
    mdat: 0x6d646174,
    hdlr: 0x68646c72,
    stco: 0x7374636f,
    co64: 0x636f3634,
    trak: 0x7472616b,
    mdia: 0x6d646961,
    minf: 0x6d696e66,
    stbl: 0x7374626c,
    udta: 0x75647461,
    data: 0x64617461,
    mean: 0x6d65616e,
    name: 0x6e616d65,
    freeform: 0x2d2d2d2d,
    covr: 0x636f7672,
    trkn: 0x74726b6e,
    disk: 0x6469736b,
    aART: 0x61415254,
    nam: 0xa96e616d,
    ART: 0xa9415254,
    alb: 0xa9616c62,
    day: 0xa9646179,
    gen: 0xa967656e,
    wrt: 0xa9777274,
    lyr: 0xa96c7972,
    pub: 0xa9707562,
  };

  function readUint32(bytes, offset) {
    return (
      ((bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3]) >>> 0
    );
  }

  function readUint64BigInt(bytes, offset) {
    const hi = BigInt(readUint32(bytes, offset));
    const lo = BigInt(readUint32(bytes, offset + 4));
    return (hi << 32n) | lo;
  }

  function concatBytes(chunks) {
    let total = 0;
    for (const chunk of chunks) total += chunk.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return out;
  }

  function* iterBoxes(bytes, start, end) {
    let pos = start;
    while (pos + 8 <= end) {
      let size = readUint32(bytes, pos);
      const type = String.fromCharCode(
        bytes[pos + 4],
        bytes[pos + 5],
        bytes[pos + 6],
        bytes[pos + 7]
      );
      let dataStart = pos + 8;

      if (size === 1) {
        if (pos + 16 > end) break;
        size = Number(readUint64BigInt(bytes, pos + 8));
        dataStart = pos + 16;
      } else if (size === 0) {
        size = end - pos;
      }

      if (size < 8 || pos + size > end) break;
      yield { type, start: pos, size, dataStart };
      pos += size;
    }
  }

  function findBox(bytes, start, end, targetType) {
    for (const box of iterBoxes(bytes, start, end)) {
      if (box.type === targetType) return box;
      const childStart = box.dataStart + (FULL_BOXES.has(box.type) ? 4 : 0);
      if (childStart < box.start + box.size) {
        const found = findBox(bytes, childStart, box.start + box.size, targetType);
        if (found) return found;
      }
    }
    return null;
  }

  function findAllBoxes(bytes, start, end, targetType) {
    const out = [];
    for (const box of iterBoxes(bytes, start, end)) {
      if (box.type === targetType) out.push(box);
      const childStart = box.dataStart + (FULL_BOXES.has(box.type) ? 4 : 0);
      if (childStart < box.start + box.size) {
        out.push(...findAllBoxes(bytes, childStart, box.start + box.size, targetType));
      }
    }
    return out;
  }

  function flacBlockHeader(type, length, isLast) {
    const header = new Uint8Array(4);
    header[0] = (isLast ? 0x80 : 0) | (type & 0x7f);
    header[1] = (length >> 16) & 0xff;
    header[2] = (length >> 8) & 0xff;
    header[3] = length & 0xff;
    return header;
  }

  function encodeUint32LE(value) {
    const out = new Uint8Array(4);
    out[0] = value & 0xff;
    out[1] = (value >> 8) & 0xff;
    out[2] = (value >> 16) & 0xff;
    out[3] = (value >> 24) & 0xff;
    return out;
  }

  function buildVorbisCommentBlock(tags) {
    const vendor = TEXT_ENCODER.encode('YandexMusicDownloader');
    const entries = Object.entries(tags).filter(([, value]) => Boolean(value));
    const encodedEntries = entries.map(([key, value]) => {
      const pair = TEXT_ENCODER.encode(`${key}=${value}`);
      return concatBytes([encodeUint32LE(pair.length), pair]);
    });
    const body = concatBytes([
      encodeUint32LE(vendor.length),
      vendor,
      encodeUint32LE(entries.length),
      ...encodedEntries,
    ]);
    return concatBytes([flacBlockHeader(4, body.length, false), body]);
  }

  function buildFlacPictureBlock(mimeType, imageBuffer) {
    const mimeBytes = TEXT_ENCODER.encode(mimeType);
    const imageBytes = new Uint8Array(imageBuffer);
    const body = new Uint8Array(32 + mimeBytes.length + imageBytes.length);
    const view = new DataView(body.buffer);
    let offset = 0;

    view.setUint32(offset, 3, false); offset += 4; // Front cover
    view.setUint32(offset, mimeBytes.length, false); offset += 4;
    body.set(mimeBytes, offset); offset += mimeBytes.length;
    view.setUint32(offset, 0, false); offset += 4; // empty description
    view.setUint32(offset, 0, false); offset += 4; // width
    view.setUint32(offset, 0, false); offset += 4; // height
    view.setUint32(offset, 0, false); offset += 4; // depth
    view.setUint32(offset, 0, false); offset += 4; // indexed colors
    view.setUint32(offset, imageBytes.length, false); offset += 4;
    body.set(imageBytes, offset);

    return concatBytes([flacBlockHeader(6, body.length, false), body]);
  }

  function findDfLaBox(bytes, parentBox) {
    const end = parentBox.start + parentBox.size;
    for (let i = parentBox.dataStart; i <= end - 8; i++) {
      if (
        bytes[i + 4] === 0x64 && // d
        bytes[i + 5] === 0x66 && // f
        bytes[i + 6] === 0x4c && // L
        bytes[i + 7] === 0x61    // a
      ) {
        const size = readUint32(bytes, i);
        if (size >= 8 && i + size <= end) {
          return { type: 'dfLa', start: i, size, dataStart: i + 8 };
        }
      }
    }
    return null;
  }

  function parseStsz(box, bytes) {
    const data = bytes.subarray(box.dataStart + 4, box.start + box.size);
    if (data.length < 8) return null;
    const sampleSize = readUint32(data, 0);
    const count = readUint32(data, 4);
    if (count === 0) return [];
    if (sampleSize !== 0) return Array.from({ length: count }, () => sampleSize);
    const sizes = [];
    for (let i = 0, pos = 8; i < count && pos + 4 <= data.length; i++, pos += 4) {
      sizes.push(readUint32(data, pos));
    }
    return sizes;
  }

  function parseStsc(box, bytes) {
    const data = bytes.subarray(box.dataStart + 4, box.start + box.size);
    if (data.length < 4) return [];
    const count = readUint32(data, 0);
    const entries = [];
    for (let i = 0, pos = 4; i < count && pos + 12 <= data.length; i++, pos += 12) {
      entries.push({
        firstChunk: readUint32(data, pos),
        samplesPerChunk: readUint32(data, pos + 4),
      });
    }
    return entries;
  }

  function parseChunkOffsets(box, bytes, is64Bit) {
    const data = bytes.subarray(box.dataStart + 4, box.start + box.size);
    if (data.length < 4) return [];
    const count = readUint32(data, 0);
    const step = is64Bit ? 8 : 4;
    const offsets = [];
    for (let i = 0, pos = 4; i < count && pos + step <= data.length; i++, pos += step) {
      offsets.push(is64Bit ? Number(readUint64BigInt(data, pos)) : readUint32(data, pos));
    }
    return offsets;
  }

  function getSamplesPerChunk(chunkIndex1Based, stscEntries) {
    for (let i = stscEntries.length - 1; i >= 0; i--) {
      if (chunkIndex1Based >= stscEntries[i].firstChunk) {
        return stscEntries[i].samplesPerChunk;
      }
    }
    return stscEntries[0]?.samplesPerChunk ?? 0;
  }

  function extractFlacFrames(bytes, mdatBox) {
    const stszBox = findBox(bytes, 0, bytes.length, 'stsz');
    const stscBox = findBox(bytes, 0, bytes.length, 'stsc');
    const co64Box = findBox(bytes, 0, bytes.length, 'co64');
    const stcoBox = findBox(bytes, 0, bytes.length, 'stco');

    if (!stszBox || !stscBox || (!co64Box && !stcoBox)) {
      log.warn('FLAC sample tables missing, falling back to raw mdat');
      return bytes.subarray(mdatBox.dataStart, mdatBox.start + mdatBox.size);
    }

    const sampleSizes = parseStsz(stszBox, bytes);
    const stscEntries = parseStsc(stscBox, bytes);
    const chunkOffsets = co64Box
      ? parseChunkOffsets(co64Box, bytes, true)
      : parseChunkOffsets(stcoBox, bytes, false);

    if (!sampleSizes?.length || !chunkOffsets.length || !stscEntries.length) {
      log.warn('Incomplete FLAC sample tables, falling back to raw mdat');
      return bytes.subarray(mdatBox.dataStart, mdatBox.start + mdatBox.size);
    }

    let totalSize = 0;
    for (const size of sampleSizes) totalSize += size;
    if (totalSize === 0) {
      return bytes.subarray(mdatBox.dataStart, mdatBox.start + mdatBox.size);
    }

    const out = new Uint8Array(totalSize);
    let writePos = 0;
    let sampleIndex = 0;

    for (let chunkIdx = 0; chunkIdx < chunkOffsets.length && sampleIndex < sampleSizes.length; chunkIdx++) {
      let readPos = chunkOffsets[chunkIdx];
      const spc = getSamplesPerChunk(chunkIdx + 1, stscEntries);
      if (readPos + (spc > 0 ? sampleSizes[sampleIndex] : 0) > bytes.length) {
        log.warn(`FLAC chunk ${chunkIdx + 1} offset out of bounds`);
        break;
      }
      for (let i = 0; i < spc && sampleIndex < sampleSizes.length; i++, sampleIndex++) {
        const size = sampleSizes[sampleIndex];
        if (readPos + size > bytes.length) {
          log.warn(`FLAC sample ${sampleIndex} exceeds buffer, truncating`);
          break;
        }
        out.set(bytes.subarray(readPos, readPos + size), writePos);
        readPos += size;
        writePos += size;
      }
    }

    if (writePos !== totalSize) {
      log.warn(`FLAC extracted ${writePos} bytes, expected ${totalSize}`);
    }
    return out.subarray(0, writePos);
  }

  function parseFlacStreamInfo(data) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const minBlockSize = view.getUint16(0, false);
    const maxBlockSize = view.getUint16(2, false);
    const minFrameSize = (view.getUint32(4, false) >> 8) & 0xffffff;
    const maxFrameSize = (view.getUint32(7, false) >> 8) & 0xffffff;
    // Use BigInt so shifts above 31 bits do not wrap modulo 32 in JS.
    const packed = readUint64BigInt(data, 10);
    return {
      minBlockSize,
      maxBlockSize,
      minFrameSize,
      maxFrameSize,
      sampleRate: Number((packed >> 44n) & 0x1fffffn),
      channels: Number((packed >> 41n) & 0x7n) + 1,
      bitsPerSample: Number((packed >> 36n) & 0x1fn) + 1,
      totalSamples: Number(packed & 0xfffffffffn),
      md5: data.subarray(18, 34),
    };
  }

  function buildSeekTableBlock(frames, sampleRate, minBlockSize, totalSamples) {
    const points = [{ sampleNumber: 0, offset: 0, samplesInFrame: minBlockSize }];
    const safeSampleRate = sampleRate > 0 ? sampleRate : 44100;
    const maxPoints = Math.max(2, Math.floor(totalSamples / (safeSampleRate * 10)));
    const interval = Math.max(1, Math.floor(totalSamples / maxPoints));

    let pos = 0;
    let currentSample = 0;

    while (pos + 6 < frames.length) {
      const frameStart = pos;
      if (((frames[pos] << 6) | (frames[pos + 1] >> 2)) !== 0x3ffe) break;

      const blockSizeCode = (frames[pos + 2] >> 4) & 0x0f;
      let samplesInFrame;
      let headerOffset = 5;

      if (blockSizeCode === 1) {
        samplesInFrame = 192;
      } else if (blockSizeCode >= 2 && blockSizeCode <= 5) {
        samplesInFrame = 576 * 2 ** (blockSizeCode - 2);
      } else if (blockSizeCode === 6) {
        samplesInFrame = frames[pos + 5] + 1;
        headerOffset = 6;
      } else if (blockSizeCode === 7) {
        samplesInFrame = (frames[pos + 5] << 8) + frames[pos + 6] + 1;
        headerOffset = 7;
      } else {
        break;
      }

      let nextPos = frameStart + headerOffset + samplesInFrame + 2;
      while (nextPos + 2 <= frames.length && ((frames[nextPos] << 6) | (frames[nextPos + 1] >> 2)) !== 0x3ffe) {
        nextPos++;
      }
      if (nextPos > frames.length) nextPos = frames.length;

      if (currentSample > 0 && currentSample % interval < samplesInFrame && points.length < maxPoints) {
        points.push({ sampleNumber: currentSample, offset: frameStart, samplesInFrame });
      }

      pos = nextPos;
      currentSample += samplesInFrame;
      if (totalSamples > 0 && currentSample >= totalSamples) break;
    }

    points.push({
      sampleNumber: 0xffffffffffffffffn,
      offset: 0,
      samplesInFrame: 0,
    });

    const body = new Uint8Array(points.length * 18);
    const view = new DataView(body.buffer);
    points.forEach((point, i) => {
      const off = i * 18;
      view.setBigUint64(off, BigInt.asUintN(64, BigInt(point.sampleNumber)), false);
      view.setBigUint64(off + 8, BigInt.asUintN(64, BigInt(point.offset)), false);
      view.setUint16(off + 16, point.samplesInFrame, false);
    });

    return concatBytes([flacBlockHeader(3, body.length, false), body]);
  }

  YMD.demuxFlacFromMp4 = function demuxFlacFromMp4(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const mdats = findAllBoxes(bytes, 0, bytes.length, 'mdat');
    if (mdats.length === 0) throw new Error('MP4 demux: mdat box not found');

    const stsd = findBox(bytes, 0, bytes.length, 'stsd');
    if (!stsd) throw new Error('MP4 demux: stsd box not found');

    const entryCountOffset = stsd.dataStart + 4;
    if (readUint32(bytes, entryCountOffset) === 0) {
      throw new Error('MP4 demux: no sample entries');
    }

    let flacEntry = null;
    for (const box of iterBoxes(bytes, entryCountOffset + 4, stsd.start + stsd.size)) {
      if (box.type === 'fLaC') {
        flacEntry = box;
        break;
      }
    }
    if (!flacEntry) throw new Error('MP4 demux: fLaC sample entry not found');

    const dfLa = findDfLaBox(bytes, flacEntry);
    if (!dfLa) throw new Error('MP4 demux: dfLa box not found');

    const metaSlice = bytes.subarray(dfLa.dataStart + 4, dfLa.start + dfLa.size);
    const blocks = [];
    for (let pos = 0; pos + 4 <= metaSlice.length;) {
      const isLast = Boolean(metaSlice[pos] & 0x80);
      const length = (metaSlice[pos + 1] << 16) | (metaSlice[pos + 2] << 8) | metaSlice[pos + 3];
      if (pos + 4 + length > metaSlice.length) break;
      blocks.push(metaSlice.subarray(pos, pos + 4 + length));
      pos += 4 + length;
      if (isLast) break;
    }
    if (blocks.length === 0) throw new Error('MP4 demux: no FLAC metadata blocks');

    const streamInfoBlock = new Uint8Array(blocks[0]);
    streamInfoBlock[0] &= 0x7f;
    const streamInfo = parseFlacStreamInfo(streamInfoBlock.subarray(4));
    const audioFrames = extractFlacFrames(bytes, mdats[0]);
    const seekTable = buildSeekTableBlock(
      audioFrames,
      streamInfo.sampleRate,
      streamInfo.minBlockSize,
      streamInfo.totalSamples
    );
    seekTable[0] |= 0x80;

    return concatBytes([
      TEXT_ENCODER.encode('fLaC'),
      streamInfoBlock,
      seekTable,
      audioFrames,
    ]).buffer;
  };

  YMD.addFlacMetadata = function addFlacMetadata(arrayBuffer, vorbisBlock, pictureBlock) {
    const bytes = new Uint8Array(arrayBuffer);
    const existingBlocks = [];
    let audioOffset = 4;

    for (let pos = 4; pos + 4 <= bytes.length;) {
      const headerByte = bytes[pos];
      const length = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
      if (pos + 4 + length > bytes.length) break;
      const copy = bytes.slice(pos, pos + 4 + length);
      copy[0] &= 0x7f;
      existingBlocks.push(copy);
      pos += 4 + length;
      if (headerByte & 0x80) {
        audioOffset = pos;
        break;
      }
    }

    const parts = [bytes.subarray(0, 4), ...existingBlocks];
    if (vorbisBlock?.length) {
      const copy = new Uint8Array(vorbisBlock);
      copy[0] &= 0x7f;
      parts.push(copy);
    }
    if (pictureBlock?.length) {
      const copy = new Uint8Array(pictureBlock);
      copy[0] &= 0x7f;
      parts.push(copy);
    }

    if (parts.length > 1) {
      parts[parts.length - 1][0] |= 0x80;
    }

    parts.push(bytes.subarray(audioOffset));
    return concatBytes(parts).buffer;
  };

  function parseLrc(lrcText) {
    const lines = [];
    let globalOffsetMs = 0;

    for (const rawLine of String(lrcText || '').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;

      const offsetMatch = line.match(/^\[offset:\s*([+-]?\d+)\s*\]$/i);
      if (offsetMatch) {
        globalOffsetMs = parseInt(offsetMatch[1], 10) || 0;
        continue;
      }

      const timestampRegex = /\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
      const times = [];
      let cursor = 0;
      let match;

      while (
        (match = timestampRegex.exec(line)) !== null &&
        (match.index === cursor || line.slice(cursor, match.index).trim() === '')
      ) {
        const minutes = parseInt(match[1], 10);
        const seconds = parseInt(match[2], 10);
        const fraction = match[3] || '';
        const fracSec = fraction ? parseInt(fraction, 10) / 10 ** fraction.length : 0;
        times.push(Math.max(0, Math.round((minutes * 60 + seconds + fracSec) * 1000) + globalOffsetMs));
        cursor = timestampRegex.lastIndex;
      }

      if (times.length > 0) {
        const text = line.slice(cursor).trim();
        for (const timeMs of times) lines.push({ text, timeMs });
      }
    }

    lines.sort((a, b) => a.timeMs - b.timeMs);
    return lines;
  }

  function encodeUtf16LEWithBom(text) {
    const out = new Uint8Array(2 + text.length * 2);
    out[0] = 0xff;
    out[1] = 0xfe;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      out[2 + i * 2] = code & 0xff;
      out[2 + i * 2 + 1] = (code >>> 8) & 0xff;
    }
    return out;
  }

  function buildSyltFrame(entries, lang = 'eng', description = '') {
    const descBytes = encodeUtf16LEWithBom(description);
    const encoded = entries.map((entry) => ({
      textBytes: encodeUtf16LEWithBom(entry.text),
      timeMs: entry.timeMs >>> 0,
    }));
    const entriesSize = encoded.reduce((sum, item) => sum + item.textBytes.length + 2 + 4, 0);
    const bodySize = 6 + descBytes.length + 2 + entriesSize;

    const frame = new Uint8Array(10 + bodySize);
    const view = new DataView(frame.buffer);
    frame[0] = 0x53; frame[1] = 0x59; frame[2] = 0x4c; frame[3] = 0x54; // SYLT
    view.setUint32(4, bodySize, false);
    frame[8] = 0; frame[9] = 0;

    let pos = 10;
    frame[pos++] = 1; // UTF-16
    const isoLang = String(lang || 'eng').slice(0, 3).padEnd(3, ' ');
    frame[pos++] = isoLang.charCodeAt(0) & 0xff;
    frame[pos++] = isoLang.charCodeAt(1) & 0xff;
    frame[pos++] = isoLang.charCodeAt(2) & 0xff;
    frame[pos++] = 2; // ms timestamp
    frame[pos++] = 1; // lyrics content type
    frame.set(descBytes, pos); pos += descBytes.length;
    frame[pos++] = 0; frame[pos++] = 0;

    for (const item of encoded) {
      frame.set(item.textBytes, pos); pos += item.textBytes.length;
      frame[pos++] = 0; frame[pos++] = 0;
      view.setUint32(pos, item.timeMs, false); pos += 4;
    }
    return frame;
  }

  function buildTdatFrame(releaseDate) {
    const match = String(releaseDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    const ddmm = `${match[3]}${match[2]}`;
    const frame = new Uint8Array(15);
    const view = new DataView(frame.buffer);
    frame[0] = 0x54; frame[1] = 0x44; frame[2] = 0x41; frame[3] = 0x54; // TDAT
    view.setUint32(4, 5, false);
    frame[8] = 0; frame[9] = 0; frame[10] = 0;
    for (let i = 0; i < 4; i++) frame[11 + i] = ddmm.charCodeAt(i) & 0xff;
    return frame;
  }

  function injectId3Frame(arrayBuffer, frameBytes, padding = 4096) {
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.byteLength < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
      return arrayBuffer;
    }
    const tagSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    const insertAt = Math.max(10, 10 + tagSize - padding);
    const nextSize = tagSize + frameBytes.byteLength;

    const out = new Uint8Array(bytes.byteLength + frameBytes.byteLength);
    out.set(bytes.subarray(0, insertAt), 0);
    out.set(frameBytes, insertAt);
    out.set(bytes.subarray(insertAt), insertAt + frameBytes.byteLength);
    out[6] = (nextSize >>> 21) & 0x7f;
    out[7] = (nextSize >>> 14) & 0x7f;
    out[8] = (nextSize >>> 7) & 0x7f;
    out[9] = nextSize & 0x7f;
    return out.buffer;
  }

  YMD.tagMp3 = function tagMp3(arrayBuffer, meta, shouldTag) {
    const writer = new browserId3Writer(arrayBuffer);
    writer
      .setFrame('TIT2', meta.title)
      .setFrame('TPE1', [meta.artist])
      .setFrame('TPE2', meta.albumArtist || meta.artist)
      .setFrame('TALB', meta.album);

    const tryFrame = (name, value) => {
      if (!value) return;
      try {
        writer.setFrame(name, value);
      } catch {
        // ignore unsupported frame values
      }
    };

    tryFrame('TYER', meta.year);
    if (meta.genre) tryFrame('TCON', [meta.genre]);
    if (meta.trackNumber) {
      const trck =
        meta.trackTotal && !meta.trackNumber.includes('/')
          ? `${meta.trackNumber}/${meta.trackTotal}`
          : meta.trackNumber;
      tryFrame('TRCK', trck);
    }
    tryFrame('TPOS', meta.discNumber);
    if (meta.composer) tryFrame('TCOM', [meta.composer]);
    tryFrame('TEXT', meta.lyricist);
    tryFrame('TPUB', meta.publisher);

    let syltFrame = null;
    if (meta.lyrics?.text) {
      if (meta.lyrics.format === 'LRC') {
        const parsed = parseLrc(meta.lyrics.text);
        if (parsed.length > 0) {
          syltFrame = buildSyltFrame(parsed);
        } else {
          tryFrame('USLT', { description: '', lyrics: meta.lyrics.text });
        }
      } else {
        tryFrame('USLT', { description: '', lyrics: meta.lyrics.text });
      }
    }

    if (meta.coverBuffer) {
      tryFrame('APIC', { type: 3, data: meta.coverBuffer, description: '' });
    }

    const tdatFrame = meta.releaseDate ? buildTdatFrame(meta.releaseDate) : null;
    if (shouldTag) {
      writer.addTag();
      if (tdatFrame) writer.arrayBuffer = injectId3Frame(writer.arrayBuffer, tdatFrame, writer.padding ?? 4096);
      if (syltFrame) writer.arrayBuffer = injectId3Frame(writer.arrayBuffer, syltFrame, writer.padding ?? 4096);
    }
    return writer.arrayBuffer;
  };

  function findAtom(bytes, atomType, start = 0, end = bytes.length) {
    let pos = start;
    while (pos + 8 <= end) {
      const size = readUint32(bytes, pos);
      const type = readUint32(bytes, pos + 4);
      if (size < 8 || pos + size > end) return null;
      if (type === atomType) return { offset: pos, size };
      pos += size;
    }
    return null;
  }

  function findAtomPath(bytes, path, start = 0, end = bytes.length) {
    let curStart = start;
    let curEnd = end;
    for (const atomType of path) {
      const found = findAtom(bytes, atomType, curStart + 8, curEnd);
      if (!found) return null;
      curStart = found.offset;
      curEnd = found.offset + found.size;
    }
    return { offset: curStart, size: curEnd - curStart };
  }

  function makeBox(type, payload) {
    const out = new Uint8Array(8 + payload.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, out.length, false);
    view.setUint32(4, type, false);
    out.set(payload, 8);
    return out;
  }

  function makeFullBox(type, version, flags, payload) {
    const out = new Uint8Array(12 + payload.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, out.length, false);
    view.setUint32(4, type, false);
    out[8] = version;
    out[9] = (flags >>> 16) & 0xff;
    out[10] = (flags >>> 8) & 0xff;
    out[11] = flags & 0xff;
    out.set(payload, 12);
    return out;
  }

  function makeDataAtom(dataFlag, bytes) {
    const payload = new Uint8Array(8 + bytes.length);
    const view = new DataView(payload.buffer);
    view.setUint32(0, dataFlag, false);
    view.setUint32(4, 0, false);
    payload.set(bytes, 8);
    return makeBox(MP4_ATOM.data, payload);
  }

  function makeTextAtom(type, text) {
    return makeBox(type, makeDataAtom(1, TEXT_ENCODER.encode(text)));
  }

  function makePairAtom(type, value, totalFallback, byteLength) {
    const match = String(value).match(/^(\d+)(?:\/(\d+))?$/);
    const num = match ? parseInt(match[1], 10) : 0;
    const total = match?.[2] ? parseInt(match[2], 10) : parseInt(totalFallback || '0', 10) || 0;
    const data = new Uint8Array(byteLength);
    const view = new DataView(data.buffer);
    view.setUint16(2, num, false);
    view.setUint16(4, total, false);
    return makeBox(type, makeDataAtom(0, data));
  }

  function makeFreeformAtom(name, value, mean = 'com.apple.iTunes') {
    return makeBox(
      MP4_ATOM.freeform,
      concatBytes([
        makeFullBox(MP4_ATOM.mean, 0, 0, TEXT_ENCODER.encode(mean)),
        makeFullBox(MP4_ATOM.name, 0, 0, TEXT_ENCODER.encode(name)),
        makeDataAtom(1, TEXT_ENCODER.encode(value)),
      ])
    );
  }

  function shiftChunkOffsets(moovBytes, delta) {
    const moov = findAtom(moovBytes, MP4_ATOM.moov, 0, moovBytes.length);
    if (!moov) return;
    let pos = moov.offset + 8;
    const end = moov.offset + moov.size;
    const view = new DataView(moovBytes.buffer, moovBytes.byteOffset, moovBytes.byteLength);

    while (true) {
      const trak = findAtom(moovBytes, MP4_ATOM.trak, pos, end);
      if (!trak) break;
      const stco = findAtomPath(
        moovBytes,
        [MP4_ATOM.mdia, MP4_ATOM.minf, MP4_ATOM.stbl, MP4_ATOM.stco],
        trak.offset,
        trak.offset + trak.size
      );
      if (stco) {
        const count = view.getUint32(stco.offset + 12, false);
        for (let i = 0; i < count; i++) {
          const off = stco.offset + 16 + i * 4;
          view.setUint32(off, view.getUint32(off, false) + delta, false);
        }
      }
      const co64 = findAtomPath(
        moovBytes,
        [MP4_ATOM.mdia, MP4_ATOM.minf, MP4_ATOM.stbl, MP4_ATOM.co64],
        trak.offset,
        trak.offset + trak.size
      );
      if (co64) {
        const count = view.getUint32(co64.offset + 12, false);
        for (let i = 0; i < count; i++) {
          const off = co64.offset + 16 + i * 8;
          view.setBigUint64(off, view.getBigUint64(off, false) + BigInt(delta), false);
        }
      }
      pos = trak.offset + trak.size;
    }
  }

  YMD.tagM4a = function tagM4a(arrayBuffer, meta, shouldTag) {
    if (!shouldTag) return arrayBuffer;
    const bytes = new Uint8Array(arrayBuffer);
    const moov = findAtom(bytes, MP4_ATOM.moov);
    const mdat = findAtom(bytes, MP4_ATOM.mdat);
    if (!moov || !mdat) {
      log.warn('M4A moov or mdat not found, returning untagged buffer');
      return arrayBuffer;
    }

    const atoms = [];
    if (meta.title) atoms.push(makeTextAtom(MP4_ATOM.nam, meta.title));
    if (meta.artist) atoms.push(makeTextAtom(MP4_ATOM.ART, meta.artist));
    if (meta.albumArtist) atoms.push(makeTextAtom(MP4_ATOM.aART, meta.albumArtist));
    if (meta.album) atoms.push(makeTextAtom(MP4_ATOM.alb, meta.album));
    const dateVal = meta.releaseDate || meta.year;
    if (dateVal) atoms.push(makeTextAtom(MP4_ATOM.day, dateVal));
    if (meta.genre) atoms.push(makeTextAtom(MP4_ATOM.gen, meta.genre));
    if (meta.composer) atoms.push(makeTextAtom(MP4_ATOM.wrt, meta.composer));
    if (meta.lyricist) atoms.push(makeFreeformAtom('LYRICIST', meta.lyricist));
    if (meta.publisher) atoms.push(makeTextAtom(MP4_ATOM.pub, meta.publisher));
    if (meta.lyrics?.text) atoms.push(makeTextAtom(MP4_ATOM.lyr, meta.lyrics.text));
    if (meta.trackNumber) atoms.push(makePairAtom(MP4_ATOM.trkn, meta.trackNumber, meta.trackTotal, 8));
    if (meta.discNumber) atoms.push(makePairAtom(MP4_ATOM.disk, meta.discNumber, 0, 6));
    if (meta.coverBuffer) {
      const mime = YMD.detectImageMime(meta.coverBuffer);
      const flag = mime === 'image/png' ? 14 : 13;
      atoms.push(makeBox(MP4_ATOM.covr, makeDataAtom(flag, new Uint8Array(meta.coverBuffer))));
    }

    const hdlrPayload = new Uint8Array(21);
    hdlrPayload.set([0x6d, 0x64, 0x69, 0x72, 0x61, 0x70, 0x70, 0x6c], 4); // mdirappl
    const metaBox = makeFullBox(
      MP4_ATOM.meta,
      0,
      0,
      concatBytes([makeFullBox(MP4_ATOM.hdlr, 0, 0, hdlrPayload), makeBox(MP4_ATOM.ilst, concatBytes(atoms))])
    );
    const udtaBox = makeBox(MP4_ATOM.udta, metaBox);

    const moovContentStart = moov.offset + 8;
    const moovEnd = moov.offset + moov.size;
    const existingUdta = findAtom(bytes, MP4_ATOM.udta, moovContentStart, moovEnd);
    const nextMoovContent = existingUdta
      ? concatBytes([
          bytes.subarray(moovContentStart, existingUdta.offset),
          udtaBox,
          bytes.subarray(existingUdta.offset + existingUdta.size, moovEnd),
        ])
      : concatBytes([bytes.subarray(moovContentStart, moovEnd), udtaBox]);

    const nextMoov = makeBox(MP4_ATOM.moov, nextMoovContent);
    const delta = nextMoov.length - moov.size;
    if (delta !== 0) shiftChunkOffsets(nextMoov, delta);

    const parts = [];
    if (moov.offset > 0) parts.push(bytes.subarray(0, moov.offset));
    parts.push(nextMoov);
    parts.push(bytes.subarray(mdat.offset, mdat.offset + mdat.size));
    const afterMdat = mdat.offset + mdat.size;
    if (afterMdat < bytes.length) parts.push(bytes.subarray(afterMdat));

    return concatBytes(parts).buffer;
  };

  YMD.tagFlac = function tagFlac(arrayBuffer, meta, shouldTag, coverBuffer) {
    const flacBuffer = YMD.demuxFlacFromMp4(arrayBuffer);
    if (!shouldTag && !coverBuffer) return flacBuffer;

    const vorbisTags = {
      TITLE: meta.title,
      ARTIST: meta.artist,
      ALBUMARTIST: meta.albumArtist,
      ALBUM: meta.album,
      DATE: meta.releaseDate || meta.year,
      YEAR: meta.year,
      GENRE: meta.genre,
      TRACKNUMBER: meta.trackNumber,
      TRACKTOTAL: meta.trackTotal,
      DISCNUMBER: meta.discNumber,
      COMPOSER: meta.composer,
      LYRICIST: meta.lyricist,
      ORGANIZATION: meta.publisher,
    };
    if (meta.lyrics?.text) {
      vorbisTags[meta.lyrics.format === 'LRC' ? 'LYRICS' : 'UNSYNCEDLYRICS'] = meta.lyrics.text;
    }

    const vorbisBlock = shouldTag ? buildVorbisCommentBlock(vorbisTags) : new Uint8Array(0);
    const pictureBlock = coverBuffer ? buildFlacPictureBlock(YMD.detectImageMime(coverBuffer), coverBuffer) : null;
    if (!vorbisBlock.length && !pictureBlock) return flacBuffer;
    return YMD.addFlacMetadata(flacBuffer, vorbisBlock, pictureBlock);
  };

  YMD.detectImageMime = function detectImageMime(buffer) {
    const bytes = new Uint8Array(buffer);
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'image/gif';
    if (bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
    return 'image/jpeg';
  };

  YMD.mimeToExtension = function mimeToExtension(mime) {
    if (mime === 'image/png') return '.png';
    if (mime === 'image/webp') return '.webp';
    if (mime === 'image/gif') return '.gif';
    return '.jpg';
  };

  async function normalizeCoverToJpeg(buffer) {
    const mime = YMD.detectImageMime(buffer);
    if (mime === 'image/jpeg') return buffer;

    try {
      const bitmap = await createImageBitmap(new Blob([buffer], { type: mime }));
      try {
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return buffer;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bitmap, 0, 0);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', COVER_JPEG_QUALITY));
        if (!blob) return buffer;
        if (mime === 'image/png' && blob.size >= buffer.byteLength) return buffer;
        return await blob.arrayBuffer();
      } finally {
        bitmap.close();
      }
    } catch (err) {
      log.warn('Failed to re-encode cover to JPEG, keeping original', err);
      return buffer;
    }
  }

  const coverCache = new Map();
  const savedCoverFiles = new Set();

  YMD.resetBulkMediaCache = function resetBulkMediaCache() {
    coverCache.clear();
    savedCoverFiles.clear();
  };

  YMD.hasSavedCoverFile = function hasSavedCoverFile(key) {
    return savedCoverFiles.has(key);
  };

  YMD.markCoverFileSaved = function markCoverFileSaved(key) {
    savedCoverFiles.add(key);
  };

  async function fetchCoverWithRetry(url, signal) {
    for (let attempt = 1; attempt <= COVER_MAX_RETRIES; attempt++) {
      if (signal?.aborted) return null;
      try {
        const response = await YMD.fetchWithTimeout(
          url,
          { cache: 'no-store', headers: { Accept: 'image/jpeg,image/*;q=0.8' } },
          COVER_TIMEOUT_MS,
          signal
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await normalizeCoverToJpeg(await response.arrayBuffer());
      } catch (err) {
        if (err?.cancelled) return null;
        if (attempt < COVER_MAX_RETRIES) {
          log.warn(`Cover fetch attempt ${attempt}/${COVER_MAX_RETRIES} failed`, url, err);
          await YMD.sleep(COVER_RETRY_BASE_MS * attempt, signal);
        } else {
          log.error(`Cover fetch failed after ${COVER_MAX_RETRIES} attempts`, url, err);
        }
      }
    }
    return null;
  }

  YMD.fetchCover = async function fetchCover(rawUri, size, useCache, signal) {
    if (!rawUri) return null;
    const url = (rawUri.startsWith('http') ? rawUri : `https://${rawUri}`).replace('%%', size);
    if (!useCache) return fetchCoverWithRetry(url, signal);

    if (coverCache.has(url)) return coverCache.get(url);
    const promise = fetchCoverWithRetry(url, signal).then((result) => {
      if (!result) coverCache.delete(url);
      return result;
    });
    coverCache.set(url, promise);
    return promise;
  };
})();
