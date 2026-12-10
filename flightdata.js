// 가는척항공 항공편 계산 (P2 항공편 목록·P3 좌석 선택이 함께 쓴다)
// 같은 노선·날짜면 언제나 같은 항공편이 나온다. 서버 통신 없음.
'use strict';

(() => {
  const GC = window.GC;
  // ---------- 시간대 계산 (Intl이 일광절약시간까지 처리) ----------
  const fmtCache = new Map();
  function partsIn(tz, utcMs) {
    if (!fmtCache.has(tz)) {
      fmtCache.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
    }
    const o = {};
    for (const p of fmtCache.get(tz).formatToParts(new Date(utcMs))) o[p.type] = p.value;
    return { ymd: `${o.year}-${o.month}-${o.day}`, hm: `${o.hour}:${o.minute}`, y: +o.year, m: +o.month, d: +o.day, hh: +o.hour, mm: +o.minute };
  }
  const offsetMin = (tz, utcMs) => { const p = partsIn(tz, utcMs); return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm) - utcMs) / 60000); };
  function zonedToUtc(dateStr, minutes, tz) { // 현지 날짜+시각 → UTC
    const [y, m, d] = dateStr.split('-').map(Number);
    const guess = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
    let utc = guess - offsetMin(tz, guess) * 60000;
    utc = guess - offsetMin(tz, utc) * 60000;
    return utc;
  }

  // ---------- 같은 조건이면 언제나 같은 항공편이 나오도록 하는 난수 ----------
  function rng(seed) {
    let x = 2166136261 >>> 0;
    for (const ch of seed) { x ^= ch.codePointAt(0); x = Math.imul(x, 16777619) >>> 0; }
    return () => {
      x = (x + 0x6D2B79F5) >>> 0;
      let t = x;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const WIDE = ['A350-900', 'B777-300ER', 'B787-9', 'A330-300'];
  const NARROW = ['A321neo', 'B737-8', 'A220-300'];

  // 항공편 만들기: 거리로 비행시간·운임을 정하고, 출발 시각은 하루에 고르게 나눈다.
  function flightsFor(fromCode, toCode, date, dir, mult = 1) {
    const A = GC.airportByCode.get(fromCode), B = GC.airportByCode.get(toCode);
    const km = GC.distanceKm(A, B);
    const rnd = rng(`${fromCode}>${toCode}@${date}`);
    const routeNo = 100 + Math.floor(rng([fromCode, toCode].sort().join(''))() * 380); // 노선마다 고정된 편명
    const domestic = A.cc === 'KR' && B.cc === 'KR';
    const count = domestic ? 8 : km < 3000 ? 6 : km < 7000 ? 5 : 4;
    const base = GC.baseMinutes(km);
    const fleet = km > 4500 ? WIDE : NARROW;
    // 날짜마다 운임이 조금씩 다르고, 금·토·일은 6% 비싸다
    const dow = GC.parseYmd(date).getDay();
    const dayFactor = (0.92 + rng(`${fromCode}${toCode}#${date}`)() * 0.16) * (dow === 0 || dow >= 5 ? 1.06 : 1);
    const span = 17 * 60; // 06:00 ~ 23:00
    const list = [];
    for (let i = 0; i < count; i += 1) {
      const slot = 6 * 60 + Math.round((span / count) * (i + 0.15 + rnd() * 0.7) / 5) * 5;
      const dur = Math.max(40, base + Math.round(((rnd() - 0.5) * 40) / 5) * 5);
      const hh = Math.floor(slot / 60);
      const factor = hh < 8 ? 0.86 : hh >= 21 ? 0.9 : (hh >= 9 && hh < 12) ? 1.08 : 0.95 + rnd() * 0.12;
      const raw = km * 140 * factor * dayFactor; // 이코노미 1인 원가
      const per = fare(raw, mult);
      const depUtc = zonedToUtc(date, slot, A.tz);
      const dep = partsIn(A.tz, depUtc), arr = partsIn(B.tz, depUtc + dur * 60000);
      list.push({
        no: `GC${String((routeNo + i) * 2 + (dir === 'out' ? 1 : 0)).padStart(4, '0')}`, // 가는 편 홀수, 오는 편 짝수
        slot, dep: dep.hm, arr: arr.hm,
        dayDiff: Math.round((GC.parseYmd(arr.ymd) - GC.parseYmd(dep.ymd)) / 86400000),
        dur, raw, per, seats: 1 + Math.floor(rnd() * 14), aircraft: fleet[Math.floor(rnd() * fleet.length)],
      });
    }
    const low = Math.min(...list.map((f) => f.per));
    list.forEach((f) => { f.deal = f.per === low; });
    return list;
  }

  // 운임: 이코노미 원가 × 등급 배수, 최소 49,000원, 천 원 단위
  function fare(raw, mult = 1) { return Math.max(49000, Math.round((raw * mult) / 1000) * 1000); }

  // ---------- 기종별 좌석 배치 ----------
  function range(a, b) { const r = []; for (let i = a; i <= b; i += 1) r.push(i); return r; }
  function layoutFor(aircraft, seed) {
    const wide = ['A350-900', 'B777-300ER', 'B787-9', 'A330-300'].includes(aircraft);
    const cabins = wide
      ? [{ key: 'biz', name: '비즈니스', rows: range(1, 7), cols: ['A', '|', 'D', 'G', '|', 'K'] },
        { key: 'eco', name: '이코노미', rows: range(28, 50), cols: ['A', 'B', 'C', '|', 'D', 'E', 'F', '|', 'G', 'H', 'K'] }]
      : [{ key: 'biz', name: '비즈니스', rows: range(1, 3), cols: ['A', 'C', '|', 'D', 'F'] },
        { key: 'eco', name: '이코노미', rows: range(7, 30), cols: ['A', 'B', 'C', '|', 'D', 'E', 'F'] }];
    const exits = new Set(wide ? [28, 41] : [7, 16]);
    const ecoFirst = cabins[1].rows[0];
    const rnd = rng(`${seed}#seats`);
    const seats = new Map();
    const rows = [];
    for (const c of cabins) {
      const letters = c.cols.filter((x) => x !== '|');
      for (const r of c.rows) {
        const rowSeats = [];
        c.cols.forEach((col, i) => {
          if (col === '|') return;
          const pos = (col === letters[0] || col === letters[letters.length - 1]) ? '창가'
            : (c.cols[i - 1] === '|' || c.cols[i + 1] === '|') ? '복도' : '가운데';
          // 좌석 등급: biz(비즈니스) / extra(비상구 앞, 넓은 좌석) / front(이코노미 앞 5줄) / std(일반석)
          const tier = c.key === 'biz' ? 'biz' : exits.has(r) ? 'extra' : r < ecoFirst + 5 ? 'front' : 'std';
          const s = { id: `${r}${col}`, row: r, col, cabin: c.key, cabinName: c.name, pos, exit: exits.has(r), tier, taken: rnd() < (c.key === 'biz' ? 0.3 : 0.4) };
          seats.set(s.id, s);
          rowSeats.push(s);
        });
        rows.push(rowSeats);
      }
    }
    return { wide, cabins, seats, rows };
  }

  // 예약 확인: 검색 조건 + 주소창의 편명·좌석을 다시 계산해 대조한다(P4·P5가 함께 쓴다).
  function loadBooking(search, params) {
    const round = search.trip === 'round';
    const LEGS = round ? ['out', 'back'] : ['out'];
    const legs = {};
    for (const leg of LEGS) {
      const info = leg === 'out'
        ? { from: search.from, to: search.to, date: search.depart, name: '가는 편' }
        : { from: search.to, to: search.from, date: search.ret, name: '오는 편' };
      const no = params.get(leg);
      const f = no ? flightsFor(info.from, info.to, info.date, leg, 1).find((x) => x.no === no) : null;
      if (!f) return { ok: false, step: 'flights', reason: `${info.name} 항공편이 정해지지 않았어요.` };
      const layout = layoutFor(f.aircraft, `${f.no}@${info.date}`);
      const raw = (params.get(leg === 'out' ? 'so' : 'sb') || '').split(',');
      const seats = [];
      for (let i = 0; i < search.adults; i += 1) {
        const id = raw[i] || '';
        const s = /^\d{1,2}[A-K]$/.test(id) ? layout.seats.get(id) : null;
        if (!s || s.taken || seats.includes(id)) return { ok: false, step: 'seats', reason: `${info.name} 탑승객 ${i + 1}의 좌석이 정해지지 않았어요.` };
        seats.push(id);
      }
      legs[leg] = { ...info, f, layout, seats };
    }
    return { ok: true, round, LEGS, legs };
  }

  // 이코노미 좌석 지정 요금(1인 1구간). 실제 항공사처럼 노선 거리에 따라 다르다. 일반석은 무료.
  const SEAT_FEE = { front: [5000, 15000, 30000, 50000], extra: [10000, 30000, 60000, 100000] };
  const SEAT_TIER_NAME = { std: '일반석', front: '앞쪽 선호 좌석', extra: '비상구 좌석', biz: '비즈니스석' };
  function seatFee(tier, from, to) {
    if (!SEAT_FEE[tier]) return 0;
    const A = GC.airportByCode.get(from), B = GC.airportByCode.get(to);
    const km = GC.distanceKm(A, B);
    const band = A.cc === 'KR' && B.cc === 'KR' ? 0 : km < 3000 ? 1 : km < 7000 ? 2 : 3;
    return SEAT_FEE[tier][band];
  }

  // 요금: 운임 + 비즈니스 업그레이드 + 좌석 지정 + 유류할증료 + 세금·공항이용료 (P4 결제·P7 도착·P8 여권이 함께 쓴다)
  function priceOf(search, booking) {
    const mult = GC.CABINS[search.cabin].mult;
    const lines = { fare: 0, upgrade: 0, seat: 0, fuel: 0, tax: 0, upgradeSeats: 0, seatCount: 0, legs: {} };
    const sum = () => lines.fare + lines.upgrade + lines.seat + lines.fuel + lines.tax;
    for (const leg of booking.LEGS) {
      const before = sum();
      const l = booking.legs[leg];
      const A = GC.airportByCode.get(l.from), B = GC.airportByCode.get(l.to);
      const km = GC.distanceKm(A, B);
      const domestic = A.cc === 'KR' && B.cc === 'KR';
      lines.fare += fare(l.f.raw, mult) * search.adults;
      if (search.cabin === 'economy') {
        const biz = l.seats.filter((id) => l.layout.seats.get(id).cabin === 'biz').length;
        lines.upgrade += biz * (fare(l.f.raw, 3) - fare(l.f.raw, 1));
        lines.upgradeSeats += biz;
        for (const id of l.seats) { // 이코노미로 샀을 때만 좌석 지정 요금이 붙는다
          const fee = seatFee(l.layout.seats.get(id).tier, l.from, l.to);
          if (fee) { lines.seat += fee; lines.seatCount += 1; }
        }
      }
      lines.fuel += (domestic ? 7700 : km < 1500 ? 15000 : km < 3000 ? 30000 : km < 5000 ? 60000 : km < 8000 ? 100000 : 140000) * search.adults;
      lines.tax += (domestic ? 4000 : A.cc === 'KR' ? 28000 : 40000) * search.adults;
      lines.legs[leg] = sum() - before;
    }
    lines.total = sum();
    return lines;
  }

  window.GC_FLIGHTS = Object.freeze({ flightsFor, fare, rng, layoutFor, loadBooking, priceOf, seatFee, SEAT_TIER_NAME, zonedToUtc, partsIn });
})();
