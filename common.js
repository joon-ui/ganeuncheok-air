// 가는척항공 공통 도구 (P1·P2가 함께 쓴다)
// 보안 원칙
// - 주소창(URL) 값은 누구나 고칠 수 있으므로 믿지 않는다. 정해진 목록·형식에 맞는 값만 통과시킨다.
// - 화면에는 검증을 통과한 값만, textContent로 넣는다.
'use strict';

(() => {
  const AIRPORTS = window.GC_AIRPORTS;
  const ORIGINS = window.GC_ORIGINS;
  const ORIGIN_NAME = Object.freeze({ ICN: '인천', GMP: '김포' });
  const CABINS = Object.freeze({
    economy: Object.freeze({ name: '이코노미', mult: 1 }),
    business: Object.freeze({ name: '비즈니스', mult: 3 }),
    first: Object.freeze({ name: '퍼스트', mult: 5 }),
  });
  const airportByCode = new Map([...AIRPORTS, ...ORIGINS].map((a) => [a.code, a]));
  const destByCode = new Map(AIRPORTS.map((a) => [a.code, a]));

  function h(tag, props = {}, text) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v; else e.setAttribute(k, v);
    }
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function distanceKm(a, b) {
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return Math.round(2 * 6371 * Math.asin(Math.sqrt(x)));
  }
  // 비행시간(분) = 거리 ÷ 800km/h + 30분, 10분 단위
  const baseMinutes = (km) => Math.round((km / 800 * 60 + 30) / 10) * 10;
  function fmtDuration(mins) {
    const hr = Math.floor(mins / 60), mn = mins % 60;
    if (!hr) return `${mn}분`;
    return mn ? `${hr}시간 ${mn}분` : `${hr}시간`;
  }

  // ---------- 날짜 ----------
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  function isYmd(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    return ymd(parseYmd(s)) === s; // 2월 30일 같은 없는 날짜 거르기
  }
  const today = () => ymd(new Date());
  const dayFmt = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
  const dateLabel = (s) => dayFmt.format(parseYmd(s)); // 예: 12월 9일 (수)

  // ---------- 검색 조건 (URL) ----------
  // 성공: { ok: true, from, to, trip, depart, ret, adults, cabin }
  // 실패: { ok: false, reason }
  function parseSearch(search) {
    const p = new URLSearchParams(search);
    const from = p.get('from'), to = p.get('to'), trip = p.get('trip') || 'round';
    const depart = p.get('depart'), ret = p.get('return');
    const adults = Number(p.get('adults') || '1'), cabin = p.get('cabin') || 'economy';
    const t = today(), max = addDays(t, 365);

    if (!Object.hasOwn(ORIGIN_NAME, from || '')) return { ok: false, reason: '출발 공항이 올바르지 않아요.' };
    const dest = destByCode.get(to || '');
    if (!dest) return { ok: false, reason: '도착 공항이 올바르지 않아요.' };
    if (!dest.from.includes(from)) return { ok: false, reason: `${ORIGIN_NAME[from]}에서 ${dest.city}(${dest.code})행 노선은 없어요.` };
    if (trip !== 'round' && trip !== 'oneway') return { ok: false, reason: '왕복·편도 정보가 올바르지 않아요.' };
    if (!isYmd(depart) || depart < t || depart > max) return { ok: false, reason: '가는 날이 올바르지 않아요. 오늘부터 1년 안의 날짜만 고를 수 있어요.' };
    if (trip === 'round' && (!isYmd(ret) || ret < depart || ret > max)) return { ok: false, reason: '오는 날이 올바르지 않아요. 가는 날과 같거나 뒤여야 해요.' };
    if (!Number.isInteger(adults) || adults < 1 || adults > 4) return { ok: false, reason: '탑승객 수가 올바르지 않아요.' };
    if (!Object.hasOwn(CABINS, cabin)) return { ok: false, reason: '좌석 등급이 올바르지 않아요.' };
    return { ok: true, from, to, trip, depart, ret: trip === 'round' ? ret : null, adults, cabin };
  }
  function searchQuery(s) {
    const p = new URLSearchParams({ from: s.from, to: s.to, trip: s.trip, depart: s.depart });
    if (s.trip === 'round' && s.ret) p.set('return', s.ret);
    p.set('adults', String(s.adults));
    p.set('cabin', s.cabin);
    return p.toString();
  }

  window.GC = Object.freeze({
    ORIGIN_NAME, CABINS, airportByCode, destByCode,
    h, distanceKm, baseMinutes, fmtDuration,
    ymd, parseYmd, addDays, isYmd, today, dateLabel,
    parseSearch, searchQuery,
  });
})();
