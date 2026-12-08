/**
 * Just enough ZIP for .xlsx files, with no native module and no dependency:
 * reading (stored and DEFLATE entries) and writing (stored entries).
 *
 * An .xlsx workbook is a ZIP archive of XML parts. Reading has to inflate DEFLATE data,
 * which is what Excel, Google Sheets and LibreOffice write; writing stores the parts
 * uncompressed, which every spreadsheet app opens.
 */

import { utf8Decode, utf8Encode } from "./utf8";

// ── DEFLATE (RFC 1951) decoder ───────────────────────────────────────────────

class Huffman {
  counts = new Uint16Array(16);
  symbols: Uint16Array;
  constructor(lengths: Uint8Array) {
    this.symbols = new Uint16Array(lengths.length);
    for (let i = 0; i < lengths.length; i++) this.counts[lengths[i]]++;
    this.counts[0] = 0;
    const offsets = new Uint16Array(16);
    for (let i = 1; i < 16; i++) offsets[i] = offsets[i - 1] + this.counts[i - 1];
    for (let i = 0; i < lengths.length; i++) if (lengths[i]) this.symbols[offsets[lengths[i]]++] = i;
  }
}

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

let fixedLiteral: Huffman | null = null;
let fixedDistance: Huffman | null = null;
function fixedTables(): [Huffman, Huffman] {
  if (!fixedLiteral || !fixedDistance) {
    const lengths = new Uint8Array(288);
    lengths.fill(8, 0, 144);
    lengths.fill(9, 144, 256);
    lengths.fill(7, 256, 280);
    lengths.fill(8, 280, 288);
    fixedLiteral = new Huffman(lengths);
    fixedDistance = new Huffman(new Uint8Array(30).fill(5));
  }
  return [fixedLiteral, fixedDistance];
}

/** Inflates raw DEFLATE data. `sizeHint` is the expected output size, when known. */
export function inflateRaw(input: Uint8Array, sizeHint = 0): Uint8Array {
  let out = new Uint8Array(Math.max(sizeHint, input.length * 4, 1024));
  let outLength = 0;
  let pos = 0;
  let bitBuffer = 0;
  let bitCount = 0;

  const ensure = (extra: number) => {
    if (outLength + extra <= out.length) return;
    const grown = new Uint8Array(Math.max(out.length * 2, outLength + extra));
    grown.set(out.subarray(0, outLength));
    out = grown;
  };
  const bits = (n: number): number => {
    while (bitCount < n) {
      if (pos >= input.length) throw new Error("ZIP_DATA_TRUNCATED");
      bitBuffer |= input[pos++] << bitCount;
      bitCount += 8;
    }
    const value = bitBuffer & ((1 << n) - 1);
    bitBuffer >>>= n;
    bitCount -= n;
    return value;
  };
  const decode = (table: Huffman): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      const count = table.counts[len];
      if (code - first < count) return table.symbols[index + code - first];
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    throw new Error("ZIP_DATA_CORRUPT");
  };

  let last = 0;
  while (!last) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuffer = 0;
      bitCount = 0;
      if (pos + 4 > input.length) throw new Error("ZIP_DATA_TRUNCATED");
      const len = input[pos] | (input[pos + 1] << 8);
      pos += 4;
      if (pos + len > input.length) throw new Error("ZIP_DATA_TRUNCATED");
      ensure(len);
      out.set(input.subarray(pos, pos + len), outLength);
      outLength += len;
      pos += len;
      continue;
    }
    let literal: Huffman;
    let distance: Huffman;
    if (type === 1) {
      [literal, distance] = fixedTables();
    } else if (type === 2) {
      const hlit = bits(5) + 257;
      const hdist = bits(5) + 1;
      const hclen = bits(4) + 4;
      const codeLengths = new Uint8Array(19);
      for (let i = 0; i < hclen; i++) codeLengths[CODE_LENGTH_ORDER[i]] = bits(3);
      const codeTable = new Huffman(codeLengths);
      const lengths = new Uint8Array(hlit + hdist);
      for (let i = 0; i < hlit + hdist; ) {
        const sym = decode(codeTable);
        if (sym < 16) lengths[i++] = sym;
        else {
          let repeat = 0;
          let value = 0;
          if (sym === 16) {
            if (i === 0) throw new Error("ZIP_DATA_CORRUPT");
            value = lengths[i - 1];
            repeat = 3 + bits(2);
          } else if (sym === 17) repeat = 3 + bits(3);
          else repeat = 11 + bits(7);
          if (i + repeat > lengths.length) throw new Error("ZIP_DATA_CORRUPT");
          lengths.fill(value, i, i + repeat);
          i += repeat;
        }
      }
      literal = new Huffman(lengths.subarray(0, hlit));
      distance = new Huffman(lengths.subarray(hlit));
    } else {
      throw new Error("ZIP_DATA_CORRUPT");
    }
    for (;;) {
      const sym = decode(literal);
      if (sym < 256) {
        ensure(1);
        out[outLength++] = sym;
      } else if (sym === 256) {
        break;
      } else {
        const li = sym - 257;
        if (li >= 29) throw new Error("ZIP_DATA_CORRUPT");
        const length = LENGTH_BASE[li] + bits(LENGTH_EXTRA[li]);
        const di = decode(distance);
        if (di >= 30) throw new Error("ZIP_DATA_CORRUPT");
        const dist = DIST_BASE[di] + bits(DIST_EXTRA[di]);
        if (dist > outLength) throw new Error("ZIP_DATA_CORRUPT");
        ensure(length);
        for (let i = 0; i < length; i++, outLength++) out[outLength] = out[outLength - dist];
      }
    }
  }
  return out.subarray(0, outLength);
}

// ── CRC-32 ──────────────────────────────────────────────────────────────────

let crcTable: Uint32Array | null = null;
export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// ── ZIP container ───────────────────────────────────────────────────────────

/** Upper bound on what one archive may expand to, so a crafted file cannot exhaust memory. */
const MAX_UNCOMPRESSED_TOTAL = 60 * 1024 * 1024;

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

export function isZip(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/**
 * The entries of a ZIP archive, by name. Only the entries `wanted` accepts are inflated.
 * Throws for an archive that is not one (`ZIP_NOT_FOUND`), encrypted, or damaged.
 */
export function readZip(bytes: Uint8Array, wanted: (name: string) => boolean = () => true): Map<string, Uint8Array> {
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (u32(bytes, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("ZIP_NOT_FOUND");
  const entries = u16(bytes, eocd + 10);
  let offset = u32(bytes, eocd + 16);
  const files = new Map<string, Uint8Array>();
  let total = 0;
  for (let n = 0; n < entries; n++) {
    if (offset + 46 > bytes.length || u32(bytes, offset) !== 0x02014b50) throw new Error("ZIP_DATA_CORRUPT");
    const flags = u16(bytes, offset + 8);
    const method = u16(bytes, offset + 10);
    const compressedSize = u32(bytes, offset + 20);
    const size = u32(bytes, offset + 24);
    const nameLength = u16(bytes, offset + 28);
    const extraLength = u16(bytes, offset + 30);
    const commentLength = u16(bytes, offset + 32);
    const localOffset = u32(bytes, offset + 42);
    const name = utf8Decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extraLength + commentLength;
    if (!wanted(name)) continue;
    if (flags & 1) throw new Error("ZIP_ENCRYPTED");
    if (localOffset + 30 > bytes.length || u32(bytes, localOffset) !== 0x04034b50) throw new Error("ZIP_DATA_CORRUPT");
    const start = localOffset + 30 + u16(bytes, localOffset + 26) + u16(bytes, localOffset + 28);
    const data = bytes.subarray(start, start + compressedSize);
    total += size;
    if (total > MAX_UNCOMPRESSED_TOTAL) throw new Error("ZIP_TOO_LARGE");
    if (method === 0) files.set(name, data);
    else if (method === 8) files.set(name, inflateRaw(data, size));
    else throw new Error("ZIP_UNSUPPORTED_COMPRESSION");
  }
  return files;
}

/** A ZIP archive of the given files, stored without compression. */
export function writeZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  // 2026-01-01 00:00 in DOS time; a fixed stamp keeps the bytes reproducible.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const file of files) {
    const name = utf8Encode(file.name);
    const crc = crc32(file.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, file.data.length, true);
    lv.setUint32(22, file.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    parts.push(local, file.data);

    const entry = new Uint8Array(46 + name.length);
    const cv = new DataView(entry.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, file.data.length, true);
    cv.setUint32(24, file.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    entry.set(name, 46);
    central.push(entry);
    offset += local.length + file.data.length;
  }
  const centralSize = central.reduce((sum, e) => sum + e.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
