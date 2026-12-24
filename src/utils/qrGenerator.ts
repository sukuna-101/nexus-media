// Self-contained ISO/IEC 18004 QR Code encoder (Byte mode, Error Correction L, Versions 1-6)

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function polyMul(p: number[], q: number[]): number[] {
  const res = new Array<number>(p.length + q.length - 1).fill(0);
  for (let i = 0; i < p.length; i++) {
    for (let j = 0; j < q.length; j++) {
      res[i + j] ^= gfMul(p[i], q[j]);
    }
  }
  return res;
}

function rsGeneratorPoly(ecCount: number): number[] {
  let g = [1];
  for (let i = 0; i < ecCount; i++) {
    g = polyMul(g, [1, GF_EXP[i]]);
  }
  return g;
}

function rsComputeEc(data: number[], ecCount: number): number[] {
  const gen = rsGeneratorPoly(ecCount);
  const msg = [...data, ...new Array<number>(ecCount).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const coef = msg[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        msg[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return msg.slice(data.length);
}

// Version specs for EC Level L (single block up to V4, 2 blocks for V5-V6)
const VERSION_SPECS: {
  version: number;
  size: number;
  maxBytes: number;
  blocks: { dataCount: number; ecCount: number }[];
  align: number[];
}[] = [
  { version: 1, size: 21, maxBytes: 17, blocks: [{ dataCount: 19, ecCount: 7 }], align: [] },
  { version: 2, size: 25, maxBytes: 32, blocks: [{ dataCount: 34, ecCount: 10 }], align: [6, 18] },
  { version: 3, size: 29, maxBytes: 53, blocks: [{ dataCount: 55, ecCount: 15 }], align: [6, 22] },
  { version: 4, size: 33, maxBytes: 78, blocks: [{ dataCount: 80, ecCount: 20 }], align: [6, 26] },
  {
    version: 5,
    size: 37,
    maxBytes: 106,
    blocks: [
      { dataCount: 54, ecCount: 13 },
      { dataCount: 54, ecCount: 13 },
    ],
    align: [6, 30],
  },
  {
    version: 6,
    size: 41,
    maxBytes: 134,
    blocks: [
      { dataCount: 68, ecCount: 18 },
      { dataCount: 68, ecCount: 18 },
    ],
    align: [6, 34],
  },
];

// Format info strings for EC Level L (01) and masks 0..7 (already BCH+XORed with 101010000010010)
const FORMAT_BITS_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976,
];

function encodeByteCodewords(bytes: Uint8Array, totalDataCodewords: number): number[] {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }
  const maxBits = totalDataCodewords * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    codewords.push(b);
  }
  const pads = [0xec, 0x11];
  let pIdx = 0;
  while (codewords.length < totalDataCodewords) {
    codewords.push(pads[pIdx % 2]);
    pIdx++;
  }
  return codewords;
}

export function generateQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const spec = VERSION_SPECS.find((s) => bytes.length <= s.maxBytes) ?? VERSION_SPECS[VERSION_SPECS.length - 1];
  const clampedBytes = bytes.slice(0, spec.maxBytes);
  const totalData = spec.blocks.reduce((a, b) => a + b.dataCount, 0);
  const dataCodewords = encodeByteCodewords(clampedBytes, totalData);

  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (const b of spec.blocks) {
    const slice = dataCodewords.slice(offset, offset + b.dataCount);
    offset += b.dataCount;
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeEc(slice, b.ecCount));
  }

  const finalBytes: number[] = [];
  const maxD = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxD; i++) {
    for (const db of dataBlocks) {
      if (i < db.length) finalBytes.push(db[i]);
    }
  }
  const maxE = Math.max(...ecBlocks.map((b) => b.length));
  for (let i = 0; i < maxE; i++) {
    for (const eb of ecBlocks) {
      if (i < eb.length) finalBytes.push(eb[i]);
    }
  }

  const size = spec.size;
  const modules: (boolean | null)[][] = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setModule = (r: number, c: number, dark: boolean, lock = true) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r][c] = dark;
    if (lock) reserved[r][c] = true;
  };

  const placeFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        const inSquare = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        setModule(r, c, inSquare && (inOuter || inInner));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (!reserved[6][i]) setModule(6, i, i % 2 === 0);
    if (!reserved[i][6]) setModule(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const r of spec.align) {
    for (const c of spec.align) {
      if (reserved[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setModule(r + dr, c + dc, dark);
        }
      }
    }
  }

  // Dark module & reserve format areas
  setModule(size - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = true;
    if (!reserved[i][8]) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }

  // Place data bits in zigzag
  const bitStream: number[] = [];
  for (const b of finalBytes) {
    for (let i = 7; i >= 0; i--) bitStream.push((b >> i) & 1);
  }

  let bitIdx = 0;
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = up ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!reserved[r][c]) {
          const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
          // Apply mask 0: (r + c) % 2 === 0
          const masked = ((r + c) % 2 === 0 ? bit ^ 1 : bit) === 1;
          modules[r][c] = masked;
        }
      }
    }
    up = !up;
  }

  // Write format info for mask 0 (index 0)
  const fmt = FORMAT_BITS_L[0];
  for (let i = 0; i <= 5; i++) modules[8][i] = ((fmt >> (14 - i)) & 1) === 1;
  modules[8][7] = ((fmt >> 8) & 1) === 1;
  modules[8][8] = ((fmt >> 7) & 1) === 1;
  modules[7][8] = ((fmt >> 6) & 1) === 1;
  for (let i = 0; i <= 5; i++) modules[5 - i][8] = ((fmt >> (5 - i)) & 1) === 1;

  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = ((fmt >> i) & 1) === 1;
  for (let i = 0; i < 7; i++) modules[size - 1 - i][8] = ((fmt >> (14 - i)) & 1) === 1;

  return modules.map((row) => row.map((cell) => Boolean(cell)));
}
