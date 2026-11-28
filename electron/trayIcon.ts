import zlib from 'zlib';
import { nativeImage, NativeImage } from 'electron';
import { ConnectionState } from '../src/types/starlink';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = rowStart + 1 + x * 4;
      raw[dst] = rgba[src];
      raw[dst + 1] = rgba[src + 1];
      raw[dst + 2] = rgba[src + 2];
      raw[dst + 3] = rgba[src + 3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const STATE_COLORS: Record<ConnectionState, [number, number, number]> = {
  ONLINE: [16, 185, 129],
  DEMO: [56, 189, 248],
  SEARCHING: [245, 158, 11],
  BOOTING: [245, 158, 11],
  OBSTRUCTED: [249, 115, 22],
  STOWED: [148, 163, 184],
  DISCONNECTED: [239, 68, 68],
};

const iconCache = new Map<ConnectionState, NativeImage>();

export function getTrayIconForState(state: ConnectionState): NativeImage {
  const cached = iconCache.get(state);
  if (cached) return cached;

  const size = 32;
  const rgba = new Uint8Array(size * size * 4);
  const [r, g, b] = STATE_COLORS[state] ?? STATE_COLORS.ONLINE;
  const cx = 15.5;
  const cy = 15.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const idx = (y * size + x) * 4;

      if (dist <= 14.5) {
        let pr = 15;
        let pg = 23;
        let pb = 42;
        let pa = 255;

        if (dist >= 11.2 && dist <= 13.8) {
          pr = r;
          pg = g;
          pb = b;
        } else if (dist <= 5.2) {
          pr = r;
          pg = g;
          pb = b;
        } else if (dist >= 7.4 && dist <= 9.2 && dy < 2) {
          pr = 241;
          pg = 245;
          pb = 249;
        }

        if (dist > 13.5) {
          pa = Math.max(0, Math.min(255, Math.round((14.5 - dist) * 255)));
        }

        rgba[idx] = pr;
        rgba[idx + 1] = pg;
        rgba[idx + 2] = pb;
        rgba[idx + 3] = pa;
      }
    }
  }

  const png = encodePng(size, size, rgba);
  const img = nativeImage.createFromBuffer(png);
  iconCache.set(state, img);
  return img;
}
