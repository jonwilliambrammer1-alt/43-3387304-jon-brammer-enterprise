export interface ZipEntryInput {
  name: string;
  data: Uint8Array | string;
}

interface PreparedZipEntry {
  nameBytes: Uint8Array;
  crc32: number;
  method: 0 | 8;
  rawSize: number;
  compressedBytes: Uint8Array;
}

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

const textEncoder = new TextEncoder();

export function toUtf8Bytes(input: string): Uint8Array {
  return textEncoder.encode(input);
}

export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function runCompressionStream(
  bytes: Uint8Array,
  format: 'gzip' | 'deflate-raw'
): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') {
    return null;
  }
  try {
    const stream = new CompressionStream(format);
    const writer = stream.writable.getWriter();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    await writer.write(copy);
    await writer.close();
    const reader = stream.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged;
  } catch {
    return null;
  }
}

export async function compressBytesGzip(bytes: Uint8Array): Promise<{
  bytes: Uint8Array;
  encoding: 'gzip' | 'plain';
}> {
  const compressed = await runCompressionStream(bytes, 'gzip');
  if (compressed && compressed.byteLength > 0) {
    return { bytes: compressed, encoding: 'gzip' };
  }
  return { bytes, encoding: 'plain' };
}

export async function compressBytesDeflateRaw(
  bytes: Uint8Array
): Promise<Uint8Array | null> {
  return runCompressionStream(bytes, 'deflate-raw');
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function computeCompressionRatio(
  rawBytes: number,
  compressedBytes: number
): number {
  if (rawBytes <= 0) return 0;
  const saved = ((rawBytes - compressedBytes) / rawBytes) * 100;
  return Math.max(0, Math.round(saved * 10) / 10);
}

function getDosDateTime(date = new Date()): { dosDate: number; dosTime: number } {
  const year = Math.max(1980, date.getUTCFullYear());
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  return { dosDate, dosTime };
}

/**
 * Builds a standards-compliant PKZIP archive using DEFLATE (method 8) when
 * CompressionStream('deflate-raw') is available, otherwise STORE (method 0).
 */
export async function buildZipArchive(
  entries: ZipEntryInput[],
  options?: { useDeflate?: boolean; timestamp?: Date }
): Promise<{
  zipBytes: Uint8Array;
  methodSummary: 'DEFLATE' | 'STORE' | 'MIXED';
  rawTotalBytes: number;
  compressedTotalBytes: number;
}> {
  const useDeflate = options?.useDeflate ?? true;
  const { dosDate, dosTime } = getDosDateTime(options?.timestamp ?? new Date());

  const prepared: PreparedZipEntry[] = [];
  let rawTotalBytes = 0;
  let usedDeflate = 0;
  let usedStore = 0;

  for (const entry of entries) {
    const rawBytes =
      typeof entry.data === 'string' ? toUtf8Bytes(entry.data) : entry.data;
    rawTotalBytes += rawBytes.byteLength;
    const crc = computeCrc32(rawBytes);
    let method: 0 | 8 = 0;
    let compressedBytes = rawBytes;

    // Skip compressing already-compressed binary formats like .gz or .png
    const skipDeflate = /\.(gz|zip|png|jpg|jpeg|webp)$/i.test(entry.name);
    if (useDeflate && !skipDeflate && rawBytes.byteLength > 64) {
      const deflated = await compressBytesDeflateRaw(rawBytes);
      if (deflated && deflated.byteLength < rawBytes.byteLength) {
        compressedBytes = deflated;
        method = 8;
        usedDeflate++;
      } else {
        usedStore++;
      }
    } else {
      usedStore++;
    }

    prepared.push({
      nameBytes: toUtf8Bytes(entry.name),
      crc32: crc,
      method,
      rawSize: rawBytes.byteLength,
      compressedBytes,
    });
  }

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const item of prepared) {
    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + item.nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed to extract (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, item.method, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, item.crc32, true);
    lv.setUint32(18, item.compressedBytes.byteLength, true);
    lv.setUint32(22, item.rawSize, true);
    lv.setUint16(26, item.nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra field len
    localHeader.set(item.nameBytes, 30);

    localParts.push(localHeader, item.compressedBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + item.nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, item.method, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, item.crc32, true);
    cv.setUint32(20, item.compressedBytes.byteLength, true);
    cv.setUint32(24, item.rawSize, true);
    cv.setUint16(28, item.nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra len
    cv.setUint16(32, 0, true); // comment len
    cv.setUint16(34, 0, true); // disk start
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true); // relative offset of local header
    centralHeader.set(item.nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.byteLength + item.compressedBytes.byteLength;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.byteLength;

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, prepared.length, true);
  ev.setUint16(10, prepared.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalBytes = offset + centralSize + eocd.byteLength;
  const zipBytes = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const part of localParts) {
    zipBytes.set(part, cursor);
    cursor += part.byteLength;
  }
  for (const part of centralParts) {
    zipBytes.set(part, cursor);
    cursor += part.byteLength;
  }
  zipBytes.set(eocd, cursor);

  const methodSummary =
    usedDeflate > 0 && usedStore > 0
      ? 'MIXED'
      : usedDeflate > 0
      ? 'DEFLATE'
      : 'STORE';

  return {
    zipBytes,
    methodSummary,
    rawTotalBytes,
    compressedTotalBytes: zipBytes.byteLength,
  };
}
