// 가는척항공 P7: 도착
// 외부 자료: Open-Meteo(현재 날씨), 위키백과 REST API(도시 사진·소개), flagcdn(국기 이미지)
// 보안 원칙
// - 셋 다 API 키가 필요 없는 무료 서비스. 코드에 비밀 값이 없다.
// - 외부 응답은 믿지 않는다: 숫자는 숫자인지, 주소는 허용한 서버인지 확인하고, 글자는 textContent로만 넣는다.
// - 요청에는 도착 도시 이름·좌표만 들어간다. 이름·예약 정보는 보내지 않는다(referrer도 끔).
// - 여권 도장은 이 기기의 localStorage에만 저장한다(개인정보 없음: 도시·날짜·편명).
'use strict';

(() => {
  const GC = window.GC, GF = window.GC_FLIGHTS, DEST = window.GC_DEST;
  const { h } = GC;
  const $ = (id) => document.getElementById(id);
  const won = new Intl.NumberFormat('ko-KR');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function fail(reason, href, text) {
    $('invalid-reason').textContent = reason;
    $('invalid-link').href = href;
    $('invalid-link').textContent = text;
    $('invalid').hidden = false;
  }
  const search = GC.parseSearch(window.location.search);
  if (!search.ok) { fail(search.reason, './', '처음 화면으로'); return; }
  const params = new URLSearchParams(window.location.search);
  const booking = GF.loadBooking(search, params);
  if (!booking.ok) { fail(booking.reason, './', '처음 화면으로'); return; }
  const legKey = params.get('leg') === 'back' && booking.round ? 'back' : 'out';
  const leg = booking.legs[legKey];
  const B = GC.airportByCode.get(leg.to);
  const city = GC.ORIGIN_NAME[B.code] || B.city;
  const country = B.country;
  const cc = B.cc;

  // ---------- 제목 ----------
  $('arrive-title').textContent = `${city}에 도착했어요`;
  $('arrive-sub').textContent = `${country}, ${B.name}`;
  $('about-title').textContent = `${city}는 어떤 곳일까요`;
  document.title = `가는척항공 | ${city} 도착`;

  // ---------- 현지 시각 (브라우저 Intl 시간대) ----------
  const clockFmt = new Intl.DateTimeFormat('ko-KR', { timeZone: B.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const dayFmt = new Intl.DateTimeFormat('ko-KR', { timeZone: B.tz, month: 'long', day: 'numeric', weekday: 'short' });
  const tick = () => { const now = new Date(); $('local-time').textContent = clockFmt.format(now); $('local-time').dateTime = now.toISOString(); };
  tick(); setInterval(tick, 20000);
  const offset = (tz) => { const p = GF.partsIn(tz, Date.now()); return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm) - Date.now()) / 3600000 * 2) / 2; };
  const diff = offset(B.tz) - offset('Asia/Seoul');
  $('clock-diff').textContent = `${dayFmt.format(new Date())}, ${diff === 0 ? '한국과 시간이 같아요' : `한국보다 ${Math.abs(diff)}시간 ${diff < 0 ? '느려요' : '빨라요'}`}`;

  // ---------- 나라 정보 (정적 표 + flagcdn 국기) ----------
  const info = DEST.COUNTRY[cc];
  const facts = $('country-facts');
  [['나라', country], ['수도', info ? info[0] : '-'], ['통화', info ? info[1] : '-'], ['언어', info ? info[2] : '-']].forEach(([k, v]) => {
    const d = h('div'); d.append(h('dt', {}, k), h('dd', {}, v)); facts.append(d);
  });
  if (/^[A-Z]{2}$/.test(cc)) {
    const flag = $('flag');
    flag.alt = `${country} 국기`;
    flag.src = `https://flagcdn.com/${cc.toLowerCase()}.svg`;
    flag.referrerPolicy = 'no-referrer';
    flag.addEventListener('load', () => { flag.hidden = false; });
  }

  // ---------- 외부 요청 도우미: 시간 제한 + 오류 처리 ----------
  async function getJson(url, ms = 8000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctl.signal, referrerPolicy: 'no-referrer', credentials: 'omit', headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally { clearTimeout(timer); }
  }

  // ---------- 위키백과: 도시 사진·소개 ----------
  (async () => {
    const title = DEST.WIKI[B.code];
    const text = $('about-text');
    if (!title) { text.textContent = '이 도시의 소개는 아직 준비하지 못했어요.'; return; }
    try {
      const d = await getJson(`https://ko.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
      if (!d || d.type !== 'standard' || typeof d.extract !== 'string') throw new Error('unexpected');
      // 소개: 앞의 두 문장, 최대 260자
      const sentences = d.extract.replace(/\s+/g, ' ').trim().split(/(?<=[.?!])\s+/).slice(0, 2).join(' ');
      text.textContent = sentences.length > 260 ? `${sentences.slice(0, 259)}…` : sentences;
      const page = d.content_urls?.desktop?.page;
      if (typeof page === 'string' && page.startsWith('https://ko.wikipedia.org/wiki/')) { $('about-link').href = page; $('about-link').hidden = false; }
      // 사진: 위키미디어 서버 주소만 허용
      const t = d.thumbnail;
      const okHost = (u) => typeof u === 'string' && (u.startsWith('https://upload.wikimedia.org/') || u.startsWith('https://thumb.wikimedia.org/'));
      if (t && okHost(t.source)
        && Number.isInteger(t.width) && Number.isInteger(t.height) && t.width > 0 && t.height > 0 && t.width < 5000 && t.height < 5000) {
        const img = $('photo-img');
        // 큰 화면용으로 960px 썸네일 요청 (위키미디어 표준 크기). 비율은 같으니 크기 정보도 같은 비율로.
        const big = t.width === 330 && /\/330px-/.test(t.source) ? t.source.replace('/330px-', '/960px-') : t.source;
        const scale = big === t.source ? 1 : 960 / 330;
        img.width = Math.round(t.width * scale); img.height = Math.round(t.height * scale); // 자리 미리 잡기(화면 밀림 방지)
        img.alt = `${city} 대표 사진 (위키백과)`;
        img.referrerPolicy = 'no-referrer';
        img.decoding = 'async';
        img.fetchPriority = 'high'; // 첫 화면 큰 사진은 먼저 받기
        img.addEventListener('load', () => { img.hidden = false; $('photo-ph').hidden = true; $('photo').classList.add('has-img'); });
        img.src = big;
      }
    } catch (e) {
      text.textContent = '위키백과 소개를 불러오지 못했어요. 인터넷 연결을 확인한 뒤 새로고침해 주세요.';
    }
  })();

  // ---------- Open-Meteo: 지금 날씨 ----------
  const WMO = [
    [[0], '맑음', 'sun'], [[1], '대체로 맑음', 'sun'], [[2], '구름 조금', 'cloud'], [[3], '흐림', 'cloud'],
    [[45, 48], '안개', 'fog'], [[51, 53, 55, 56, 57], '이슬비', 'rain'], [[61, 63, 65, 66, 67], '비', 'rain'],
    [[71, 73, 75, 77], '눈', 'snow'], [[80, 81, 82], '소나기', 'rain'], [[85, 86], '눈보라', 'snow'], [[95, 96, 99], '뇌우', 'storm'],
  ];
  const ICON = { // 단순한 선 아이콘 (이모지 대신)
    sun: ['M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z', 'M12 1v3M12 20v3M1 12h3M20 12h3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1'],
    cloud: ['M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.5A3.3 3.3 0 0 0 7 18z'],
    fog: ['M4 9h16M2 13h20M4 17h16'],
    rain: ['M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.5A3.3 3.3 0 0 0 7 14z', 'M8 17l-1 3M12 17l-1 3M16 17l-1 3'],
    snow: ['M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.5A3.3 3.3 0 0 0 7 14z', 'M8 18h.01M12 20h.01M16 18h.01'],
    storm: ['M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.5A3.3 3.3 0 0 0 7 14z', 'M12 15l-2 4h3l-2 4'],
  };
  function icon(kind) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '52'); svg.setAttribute('height', '52'); svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.8'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
    ICON[kind].forEach((d) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); svg.append(p); });
    return svg;
  }
  (async () => {
    const box = $('wx');
    const num = (v) => typeof v === 'number' && Number.isFinite(v);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${B.lat.toFixed(2)}&longitude=${B.lon.toFixed(2)}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=auto`;
      const d = await getJson(url);
      const c = d && d.current;
      if (!c || !num(c.temperature_2m) || !num(c.weather_code)) throw new Error('unexpected');
      const w = WMO.find(([codes]) => codes.includes(c.weather_code)) || [[], '날씨 정보 없음', 'cloud'];
      box.replaceChildren();
      const main = h('div', { class: 'wx-main' });
      const ic = h('span', { class: `wx-icon wx-${w[2]}` }); ic.append(icon(w[2]));
      main.append(ic, h('span', { class: 'wx-temp' }, `${Math.round(c.temperature_2m)}°C`));
      box.append(main, h('p', { class: 'wx-desc' }, w[1]));
      const sub = [];
      if (num(c.apparent_temperature)) sub.push(`체감 ${Math.round(c.apparent_temperature)}°C`);
      if (num(c.wind_speed_10m)) sub.push(`바람 ${Math.round(c.wind_speed_10m)}km/h`);
      if (sub.length) box.append(h('p', { class: 'wx-sub' }, sub.join(', ')));
    } catch (e) {
      box.replaceChildren(h('p', { class: 'wx-error' }, '날씨를 불러오지 못했어요. 인터넷 연결을 확인한 뒤 새로고침해 주세요.'));
    }
  })();

  // ---------- 아낀 돈 ----------
  const price = GF.priceOf(search, booking);
  $('saved').textContent = `${won.format(price.total)}원`;
  $('saved-note').textContent = booking.round ? '가는 편과 오는 편을 합친 금액이에요. 실제로 낸 돈은 0원이에요.' : '실제로 낸 돈은 0원이에요.';

  // ---------- 입국 도장 (localStorage 여권) ----------
  const KEY = 'gc-passport';
  const readPassport = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(v) ? v.filter((s) => s && typeof s.code === 'string' && /^[A-Z]{3}$/.test(s.code)).slice(-200) : [];
    } catch (e) { return []; }
  };
  const stampKey = `${leg.f.no}@${leg.date}`;
  $('stamp-city').textContent = city;
  $('stamp-date').textContent = `${B.code} ${leg.date.replace(/-/g, '.')}`;
  const already = readPassport().some((s) => s.key === stampKey);
  if (already) {
    $('stamp').classList.add('on');
    $('stamp-btn').hidden = true;
    $('stamp-status').textContent = `${city} 도장은 이미 여권에 찍혀 있어요.`;
  }

  let audio = null;
  function thump() { // "쾅" 소리 (Web Audio)
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const t = audio.currentTime;
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
      g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.3);
    } catch (e) { /* 소리 없이 진행 */ }
  }
  $('stamp-btn').addEventListener('click', () => {
    const list = readPassport();
    if (!list.some((s) => s.key === stampKey)) {
      const km = GC.distanceKm(GC.airportByCode.get(leg.from), B);
      list.push({ key: stampKey, code: B.code, from: leg.from, date: leg.date, flight: leg.f.no, km, saved: price.legs[legKey], at: Date.now() });
      try { localStorage.setItem(KEY, JSON.stringify(list.slice(-200))); } catch (e) { /* 저장 불가 환경 */ }
    }
    const st = $('stamp');
    if (!reduceMotion) st.classList.add('play');
    st.classList.add('on');
    thump();
    $('stamp-btn').hidden = true;
    $('stamp-status').textContent = `여권에 ${city} 도장이 찍혔어요. 지금까지 모은 도장은 ${readPassport().length}개예요.`;
    // 버튼이 사라져도 키보드 포커스가 길을 잃지 않게 다음 행동으로 옮긴다
    ($('next-leg').hidden ? $('passport') : $('next-leg')).focus();
  });

  // ---------- 다음 행동 ----------
  if (booking.round && legKey === 'out') {
    const p = new URLSearchParams(window.location.search);
    p.set('leg', 'back');
    $('next-leg').href = `cabin.html?${p}`;
    $('next-leg').hidden = false;
  }

  $('app').hidden = false;
})();
