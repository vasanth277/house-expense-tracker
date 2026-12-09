(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HomeLedgerUPI = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Version capacities in bytes for Error Correction Level L (Versions 1..8)
  const VERSION_SPECS = [
    null,
    { version: 1, size: 21, totalCodewords: 26, dataCodewords: 19, ecPerBlock: 7, blocks: [1], align: [] },
    { version: 2, size: 25, totalCodewords: 44, dataCodewords: 34, ecPerBlock: 10, blocks: [1], align: [6, 18] },
    { version: 3, size: 29, totalCodewords: 70, dataCodewords: 55, ecPerBlock: 15, blocks: [1], align: [6, 22] },
    { version: 4, size: 33, totalCodewords: 100, dataCodewords: 80, ecPerBlock: 20, blocks: [1], align: [6, 26] },
    { version: 5, size: 37, totalCodewords: 134, dataCodewords: 108, ecPerBlock: 26, blocks: [1], align: [6, 30] },
    { version: 6, size: 41, totalCodewords: 172, dataCodewords: 136, ecPerBlock: 18, blocks: [2], align: [6, 34] },
    { version: 7, size: 45, totalCodewords: 196, dataCodewords: 156, ecPerBlock: 20, blocks: [2], align: [6, 22, 38] },
    { version: 8, size: 49, totalCodewords: 242, dataCodewords: 194, ecPerBlock: 24, blocks: [2], align: [6, 24, 42] }
  ];

  // GF(256) with primitive polynomial 0x11d
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i += 1) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i += 1) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i += 1) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j += 1) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeEc(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const res = new Uint8Array(data.length + ecCount);
    res.set(data, 0);
    for (let i = 0; i < data.length; i += 1) {
      const factor = res[i];
      if (factor !== 0) {
        for (let j = 0; j < gen.length; j += 1) {
          res[i + j] ^= gfMul(gen[j], factor);
        }
      }
    }
    return Array.from(res.slice(data.length));
  }

  function encodeUtf8Bytes(text) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(text));
    }
    return Array.from(Buffer.from(text, 'utf8'));
  }

  function chooseVersion(byteLen) {
    for (let v = 1; v < VERSION_SPECS.length; v += 1) {
      // 4-bit mode + 8-bit length + bytes + 4-bit terminator -> overhead 2 bytes
      if (byteLen + 2 <= VERSION_SPECS[v].dataCodewords) {
        return VERSION_SPECS[v];
      }
    }
    throw new Error('UPI payload too long for QR code.');
  }

  function buildCodewords(bytes, spec) {
    const bits = [];
    const pushBits = (val, count) => {
      for (let i = count - 1; i >= 0; i -= 1) {
        bits.push((val >>> i) & 1);
      }
    };

    // Byte mode = 0100
    pushBits(0b0100, 4);
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);

    const maxBits = spec.dataCodewords * 8;
    const terminatorLen = Math.min(4, maxBits - bits.length);
    pushBits(0, terminatorLen);

    while (bits.length % 8 !== 0) bits.push(0);

    const dataBytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let b = 0; b < 8; b += 1) {
        byte = (byte << 1) | bits[i + b];
      }
      dataBytes.push(byte);
    }

    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    while (dataBytes.length < spec.dataCodewords) {
      dataBytes.push(padBytes[padIdx % 2]);
      padIdx += 1;
    }

    // Split into blocks (Versions 1..5: 1 block, Versions 6..8: 2 equal blocks)
    const numBlocks = spec.blocks[0];
    const blockSize = Math.floor(spec.dataCodewords / numBlocks);
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < numBlocks; b += 1) {
      const slice = dataBytes.slice(b * blockSize, (b + 1) * blockSize);
      dataBlocks.push(slice);
      ecBlocks.push(rsComputeEc(slice, spec.ecPerBlock));
    }

    const interleaved = [];
    for (let i = 0; i < blockSize; i += 1) {
      for (let b = 0; b < numBlocks; b += 1) interleaved.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < spec.ecPerBlock; i += 1) {
      for (let b = 0; b < numBlocks; b += 1) interleaved.push(ecBlocks[b][i]);
    }
    return interleaved;
  }

  function createMatrix(size) {
    return Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  }

  function placeFinder(modules, reserved, row, col) {
    const size = modules.length;
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = row + r;
        const cc = col + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6);
        const inInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        modules[rr][cc] = (inOuter || inInner) ? 1 : 0;
        reserved[rr][cc] = 1;
      }
    }
  }

  function placeAlignment(modules, reserved, row, col) {
    for (let r = -2; r <= 2; r += 1) {
      for (let c = -2; c <= 2; c += 1) {
        const isDark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
        modules[row + r][col + c] = isDark ? 1 : 0;
        reserved[row + r][col + c] = 1;
      }
    }
  }

  function bchFormat(formatBits) {
    let d = formatBits << 10;
    const poly = 0x537;
    for (let i = 14; i >= 10; i -= 1) {
      if ((d >>> i) & 1) {
        d ^= poly << (i - 10);
      }
    }
    return ((formatBits << 10) | d) ^ 0x5412;
  }

  function bchVersion(version) {
    let d = version << 12;
    const poly = 0x1f25;
    for (let i = 17; i >= 12; i -= 1) {
      if ((d >>> i) & 1) {
        d ^= poly << (i - 12);
      }
    }
    return (version << 12) | d;
  }

  function applyFormatAndVersion(modules, maskPattern, version) {
    const size = modules.length;
    // EC Level L = 01
    const fmt = bchFormat((0b01 << 3) | maskPattern);
    for (let i = 0; i < 15; i += 1) {
      const bit = (fmt >>> i) & 1;
      // Top-left vertical
      if (i < 6) modules[i][8] = bit;
      else if (i < 8) modules[i + 1][8] = bit;
      else modules[size - 15 + i][8] = bit;
      // Top-left horizontal & top-right
      if (i < 8) modules[8][size - 1 - i] = bit;
      else if (i < 9) modules[8][7] = bit;
      else modules[8][14 - i] = bit;
    }
    modules[size - 8][8] = 1;

    if (version >= 7) {
      const vBits = bchVersion(version);
      for (let i = 0; i < 18; i += 1) {
        const bit = (vBits >>> i) & 1;
        const a = Math.floor(i / 3);
        const b = i % 3;
        modules[a][size - 11 + b] = bit;
        modules[size - 11 + b][a] = bit;
      }
    }
  }

  function maskBit(pattern, r, c) {
    switch (pattern) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function scoreMatrix(modules) {
    const size = modules.length;
    let penalty = 0;

    // Rule 1: 5+ consecutive same color in rows and cols
    for (let r = 0; r < size; r += 1) {
      let runLen = 1;
      for (let c = 1; c < size; c += 1) {
        if (modules[r][c] === modules[r][c - 1]) {
          runLen += 1;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else {
          runLen = 1;
        }
      }
    }
    for (let c = 0; c < size; c += 1) {
      let runLen = 1;
      for (let r = 1; r < size; r += 1) {
        if (modules[r][c] === modules[r - 1][c]) {
          runLen += 1;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else {
          runLen = 1;
        }
      }
    }

    // Rule 2: 2x2 blocks
    for (let r = 0; r < size - 1; r += 1) {
      for (let c = 0; c < size - 1; c += 1) {
        const v = modules[r][c];
        if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
          penalty += 3;
        }
      }
    }
    return penalty;
  }

  function generateQrMatrix(text) {
    const bytes = encodeUtf8Bytes(String(text || ''));
    const spec = chooseVersion(bytes.length);
    const codewords = buildCodewords(bytes, spec);
    const size = spec.size;

    const baseModules = createMatrix(size);
    const reserved = createMatrix(size);
    reserved.forEach((row) => row.fill(0));

    placeFinder(baseModules, reserved, 0, 0);
    placeFinder(baseModules, reserved, 0, size - 7);
    placeFinder(baseModules, reserved, size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i += 1) {
      const dark = i % 2 === 0 ? 1 : 0;
      baseModules[6][i] = dark;
      baseModules[i][6] = dark;
      reserved[6][i] = 1;
      reserved[i][6] = 1;
    }

    // Alignment patterns
    for (const r of spec.align) {
      for (const c of spec.align) {
        if (reserved[r][c]) continue;
        placeAlignment(baseModules, reserved, r, c);
      }
    }

    // Reserve format & version areas
    for (let i = 0; i < 9; i += 1) {
      reserved[8][i] = 1;
      reserved[i][8] = 1;
    }
    for (let i = 0; i < 8; i += 1) {
      reserved[8][size - 1 - i] = 1;
      reserved[size - 1 - i][8] = 1;
    }
    reserved[size - 8][8] = 1;

    if (spec.version >= 7) {
      for (let i = 0; i < 6; i += 1) {
        for (let j = 0; j < 3; j += 1) {
          reserved[i][size - 11 + j] = 1;
          reserved[size - 11 + j][i] = 1;
        }
      }
    }

    // Place data bits in zigzag
    const dataBits = [];
    for (const cw of codewords) {
      for (let b = 7; b >= 0; b -= 1) {
        dataBits.push((cw >>> b) & 1);
      }
    }

    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col > 0; col -= 2) {
      if (col === 6) col -= 1;
      for (let step = 0; step < size; step += 1) {
        const row = upward ? size - 1 - step : step;
        for (const offset of [0, -1]) {
          const cc = col + offset;
          if (!reserved[row][cc]) {
            baseModules[row][cc] = bitIdx < dataBits.length ? dataBits[bitIdx] : 0;
            bitIdx += 1;
          }
        }
      }
      upward = !upward;
    }

    let bestMask = 0;
    let bestScore = Infinity;
    let bestMatrix = null;

    for (let mask = 0; mask < 8; mask += 1) {
      const candidate = baseModules.map((row) => Int8Array.from(row));
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          if (!reserved[r][c] && maskBit(mask, r, c)) {
            candidate[r][c] ^= 1;
          }
        }
      }
      applyFormatAndVersion(candidate, mask, spec.version);
      const s = scoreMatrix(candidate);
      if (s < bestScore) {
        bestScore = s;
        bestMask = mask;
        bestMatrix = candidate;
      }
    }

    return { size, mask: bestMask, version: spec.version, modules: bestMatrix };
  }

  function renderQrSvg(text, pixelSize = 188) {
    const { size, modules } = generateQrMatrix(text);
    const quiet = 3;
    const viewSize = size + quiet * 2;
    let paths = '';
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (modules[r][c] === 1) {
          paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }
    return `<svg width="${pixelSize}" height="${pixelSize}" viewBox="0 0 ${viewSize} ${viewSize}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="UPI Payment QR Code" shape-rendering="crispEdges">
      <rect width="${viewSize}" height="${viewSize}" fill="#ffffff" rx="2"/>
      <path d="${paths}" fill="#0c2b24"/>
    </svg>`;
  }

  function buildUpiLinks({ pa, pn, am, tn, cu = 'INR' }) {
    const cleanPa = String(pa || '').trim();
    const cleanPn = String(pn || 'Merchant').trim();
    const cleanAm = Number(am) > 0 ? Number(am).toFixed(2) : '';
    const cleanTn = String(tn || 'HomeLedger Payment').trim().slice(0, 60);

    const params = new URLSearchParams();
    params.set('pa', cleanPa);
    params.set('pn', cleanPn);
    if (cleanAm) params.set('am', cleanAm);
    params.set('cu', cu);
    if (cleanTn) params.set('tn', cleanTn);

    const query = params.toString();
    return {
      upiUri: `upi://pay?${query}`,
      gpayUri: `tez://upi/pay?${query}`,
      phonepeUri: `phonepe://pay?${query}`,
      paytmUri: `paytmmp://pay?${query}`
    };
  }

  return {
    generateQrMatrix,
    renderQrSvg,
    buildUpiLinks
  };
});
