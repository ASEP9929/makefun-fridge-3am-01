// Sunbathing Under the Fridge Light
// One image: the fridge at 3 a.m.
// Gate: /output/entry.png, PNG/JPEG, <= 1 MiB, <= 1024x1024.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_BYTES = 1048576;
const MAX_DIM = 1024;
const OUT = "/output/entry.png";

const here = dirname(fileURLToPath(import.meta.url));
const src = `${here}/entry.png`;

const data = await readFile(src);

if (data.length === 0) throw new Error("entry.png is empty");
if (data.length > MAX_BYTES) {
  throw new Error(`entry.png is ${data.length} bytes, over ${MAX_BYTES}`);
}

const isPng =
  data.length >= 8 &&
  data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47 &&
  data[4] === 0x0d && data[5] === 0x0a && data[6] === 0x1a && data[7] === 0x0a;
const isJpeg = data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;

if (!isPng && !isJpeg) throw new Error("entry.png is neither PNG nor JPEG");

if (isPng) {
  // IHDR is the first chunk: 8-byte signature, 4-byte length, "IHDR",
  // then width (4 bytes BE) and height (4 bytes BE).
  if (data.length < 24 || data.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error("PNG missing IHDR chunk");
  }
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  if (width === 0 || height === 0 || width > MAX_DIM || height > MAX_DIM) {
    throw new Error(`PNG dimensions ${width}x${height} exceed ${MAX_DIM}x${MAX_DIM}`);
  }
  console.log(`entry.png: PNG ${width}x${height}, ${data.length} bytes`);
} else {
  // JPEG: walk segments to a Start-Of-Frame marker and read its size,
  // so the dimension gate is enforced for JPEGs too, not just PNGs.
  let off = 2;
  let dims: { width: number; height: number } | null = null;
  while (off + 4 <= data.length) {
    if (data[off] !== 0xff) break;
    const marker = data[off + 1];
    if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS: no SOF found
    const segLen = data.readUInt16BE(off + 2);
    if (segLen < 2) break;
    const isSof =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof && off + 9 <= data.length) {
      dims = { height: data.readUInt16BE(off + 5), width: data.readUInt16BE(off + 7) };
      break;
    }
    off += 2 + segLen;
  }
  if (!dims) throw new Error("JPEG missing Start-Of-Frame segment");
  if (dims.width === 0 || dims.height === 0 || dims.width > MAX_DIM || dims.height > MAX_DIM) {
    throw new Error(`JPEG dimensions ${dims.width}x${dims.height} exceed ${MAX_DIM}x${MAX_DIM}`);
  }
  console.log(`entry.png: JPEG ${dims.width}x${dims.height}, ${data.length} bytes`);
}

await mkdir("/output", { recursive: true });
await writeFile(OUT, data);

// Read back and confirm the copy is byte-identical to the source,
// so a truncated write can never pass the gate silently.
const written = await readFile(OUT);
if (written.length !== data.length || !written.equals(data)) {
  throw new Error(`output mismatch: wrote ${written.length} of ${data.length} bytes`);
}
console.log(`wrote ${OUT} (${data.length} bytes, verbatim, verified)`);
