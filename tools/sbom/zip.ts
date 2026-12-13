import { inflateRawSync } from 'node:zlib';

export interface Zip {
  names: string[];
  /** The uncompressed bytes of one file. */
  read(name: string): Uint8Array;
}

/**
 * A reader for the one thing the build needs from an APK: which files are inside it and what some of them contain
 * (spec 008 convergence). Stored and deflated entries only, which is all `apksigner`-signed APKs use; anything else is
 * refused by name rather than guessed at. Reads the central directory, so it never trusts the local headers' sizes.
 */
export function readZip(bytes: Uint8Array): Zip {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('not a zip file (no end-of-directory record)');
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const entries = new Map<string, { method: number; size: number; offset: number }>();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('not a zip file (damaged directory)');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLength = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const comment = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    entries.set(buf.toString('utf8', p + 46, p + 46 + nameLength), { method, size, offset });
    p += 46 + nameLength + extra + comment;
  }
  return {
    names: [...entries.keys()],
    read(name) {
      const e = entries.get(name);
      if (!e) throw new Error(`${name} is not in the zip`);
      const start = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
      const body = buf.subarray(start, start + e.size);
      if (e.method === 0) return body;
      if (e.method === 8) return inflateRawSync(body);
      throw new Error(`${name} uses compression method ${e.method}, which this reader does not support`);
    },
  };
}
