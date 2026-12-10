// 가는척항공 QR 코드 생성기 (직접 구현, 외부 라이브러리 없음)
// 표준: QR Code Model 2 (ISO/IEC 18004), 바이트 모드, 오류 정정 L, 버전 1~5(블록 1개)
// 짧은 탑승권 문자열(최대 106바이트)만 담는 용도로 일부러 범위를 좁혔다.
'use strict';

(() => {
  // ---------- GF(256) 연산 (원시 다항식 0x11D) ----------
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i += 1) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

  // 리드-솔로몬 생성 다항식 (최고차 계수부터)
  function generator(n) {
    let g = [1];
    for (let i = 0; i < n; i += 1) {
      const next = new Array(g.length + 1).fill(0);
      for (let j = 0; j < g.length; j += 1) { next[j] ^= g[j]; next[j + 1] ^= mul(g[j], EXP[i]); }
      g = next;
    }
    return g.slice(1);
  }
  function ecc(data, n) {
    const div = generator(n);
    const res = new Array(n).fill(0);
    for (const b of data) {
      const factor = b ^ res.shift();
      res.push(0);
      for (let i = 0; i < n; i += 1) res[i] ^= mul(div[i], factor);
    }
    return res;
  }

  // 버전별 [데이터 코드워드 수, 오류 정정 코드워드 수] (오류 정정 L, 블록 1개)
  const SPEC = { 1: [19, 7], 2: [34, 10], 3: [55, 15], 4: [80, 20], 5: [108, 26] };
  const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30] };

  function encode(text) {
    const bytes = new TextEncoder().encode(text);
    let version = 0;
    for (let v = 1; v <= 5; v += 1) if (bytes.length <= SPEC[v][0] - 2) { version = v; break; }
    if (!version) throw new Error('QR에 담기에는 글자가 너무 길어요.');
    const [dataCw, eccCw] = SPEC[version];

    // 비트열: 모드(0100) + 글자 수(8비트) + 데이터 + 종료 + 채움
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1); };
    put(0b0100, 4);
    put(bytes.length, 8);
    bytes.forEach((b) => put(b, 8));
    const cap = dataCw * 8;
    put(0, Math.min(4, cap - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let pad = 0xEC; data.length < dataCw; pad ^= 0xEC ^ 0x11) data.push(pad);
    const codewords = data.concat(ecc(data, eccCw));

    // ---------- 모듈 배치 ----------
    const size = version * 4 + 17;
    const grid = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => { grid[y][x] = dark; fn[y][x] = true; };

    for (let i = 0; i < size; i += 1) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // 타이밍 패턴
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) { // 파인더 + 분리대
      for (let dy = -4; dy <= 4; dy += 1) {
        for (let dx = -4; dx <= 4; dx += 1) {
          const x = cx + dx, y = cy + dy;
          if (x < 0 || y < 0 || x >= size || y >= size) continue;
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          set(x, y, d !== 2 && d !== 4);
        }
      }
    }
    const al = ALIGN[version];
    for (let i = 0; i < al.length; i += 1) { // 정렬 패턴
      for (let j = 0; j < al.length; j += 1) {
        if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy += 1) {
          for (let dx = -2; dx <= 2; dx += 1) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
    const drawFormat = (mask) => { // 형식 정보 (오류 정정 L = 01)
      const d = (1 << 3) | mask;
      let rem = d;
      for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const f = ((d << 10) | rem) ^ 0x5412;
      const bit = (i) => ((f >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i += 1) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i += 1) set(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i += 1) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true); // 다크 모듈
    };
    drawFormat(0); // 자리만 잡아 둔다

    let k = 0; // 지그재그로 데이터 채우기
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert += 1) {
        for (let j = 0; j < 2; j += 1) {
          const x = right - j;
          const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
          if (fn[y][x]) continue;
          if (k < codewords.length * 8) grid[y][x] = ((codewords[k >>> 3] >>> (7 - (k & 7))) & 1) === 1;
          k += 1;
        }
      }
    }

    // ---------- 마스크 8개 중 벌점이 가장 낮은 것 ----------
    const MASKS = [
      (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    const applyMask = (m) => {
      for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (!fn[y][x] && MASKS[m](x, y)) grid[y][x] = !grid[y][x];
    };
    const penalty = () => {
      let p = 0;
      const lines = [];
      for (let i = 0; i < size; i += 1) { lines.push(grid[i]); lines.push(grid.map((r) => r[i])); }
      const P1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], P2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
      for (const line of lines) {
        let run = 1;
        for (let i = 1; i <= line.length; i += 1) {
          if (i < line.length && line[i] === line[i - 1]) run += 1;
          else { if (run >= 5) p += 3 + (run - 5); run = 1; }
        }
        for (let i = 0; i + 11 <= line.length; i += 1) {
          const m = (pat) => pat.every((b, t) => (line[i + t] ? 1 : 0) === b);
          if (m(P1) || m(P2)) p += 40;
        }
      }
      for (let y = 0; y < size - 1; y += 1) {
        for (let x = 0; x < size - 1; x += 1) {
          const c = grid[y][x];
          if (c === grid[y][x + 1] && c === grid[y + 1][x] && c === grid[y + 1][x + 1]) p += 3;
        }
      }
      const dark = grid.flat().filter(Boolean).length, total = size * size;
      p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
      return p;
    };
    let best = 0, bestScore = Infinity;
    for (let m = 0; m < 8; m += 1) {
      applyMask(m); drawFormat(m);
      const s = penalty();
      if (s < bestScore) { bestScore = s; best = m; }
      applyMask(m); // 되돌리기 (XOR 두 번)
    }
    applyMask(best); drawFormat(best);
    return { size, version, mask: best, modules: grid };
  }

  // SVG로 그리기 (조용한 여백 4칸 포함)
  function toSvg(text, { label } = {}) {
    const q = encode(text);
    const NS = 'http://www.w3.org/2000/svg';
    const n = q.size + 8;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${n} ${n}`);
    svg.setAttribute('shape-rendering', 'crispEdges');
    if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); } else svg.setAttribute('aria-hidden', 'true');
    const bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('width', n); bg.setAttribute('height', n); bg.setAttribute('fill', '#fff');
    const path = document.createElementNS(NS, 'path');
    let d = '';
    q.modules.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
    path.setAttribute('d', d);
    path.setAttribute('fill', '#14213D');
    svg.append(bg, path);
    return svg;
  }

  window.GC_QR = Object.freeze({ encode, toSvg });
})();
