// 가는척항공 P6: 기내 모드
// 외부 자료: Leaflet(지도 라이브러리, vendor/에 검증 후 보관) + OpenStreetMap 지도 타일,
//            Web Speech API(기내 방송, 브라우저 내장), Web Audio API(차임 소리, 브라우저 내장)
// 보안 원칙
// - 주소창 예약 정보는 GC_FLIGHTS.loadBooking으로 다시 계산해 대조한다. leg는 out/back만.
// - 화면 글자는 textContent로만 넣는다. 지도 위 비행기 아이콘도 DOM으로 만든다(HTML 문자열 없음).
'use strict';

(() => {
  const GC = window.GC, GF = window.GC_FLIGHTS, L = window.L;
  const { h } = GC;
  const $ = (id) => document.getElementById(id);
  const nf = new Intl.NumberFormat('ko-KR');
  const fmtNo = (no) => no.replace('GC', 'GC ');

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
  const A = GC.airportByCode.get(leg.from), B = GC.airportByCode.get(leg.to);
  const cityName = (ap) => GC.ORIGIN_NAME[ap.code] || ap.city;
  const domestic = A.cc === 'KR' && B.cc === 'KR';
  const DUR = leg.f.dur; // 분
  const CRUISE_ALT = domestic ? 8500 : 11000;

  // 다음 화면(P7) 주소: 같은 예약 정보 + leg
  const baseQuery = (() => { const p = new URLSearchParams(window.location.search); p.set('leg', legKey); return p.toString(); })();
  $('arrive').href = `arrival.html?${baseQuery}`;

  $('cabin-title').textContent = `${leg.name} ${fmtNo(leg.f.no)} ${cityName(A)} → ${cityName(B)}`;
  $('pg-from').textContent = A.code;
  $('pg-to').textContent = B.code;
  $('st-local-label').textContent = `${cityName(B)} 현지 시각`;
  document.title = `가는척항공 | 기내 모드 ${cityName(A)} → ${cityName(B)}`;

  // ---------- 대권 항로 (지구 곡면을 따라 휘는 실제 항로 모양, 직접 계산) ----------
  const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
  function greatCircle(a, b, n) {
    const p1 = [rad(a.lat), rad(a.lon)], p2 = [rad(b.lat), rad(b.lon)];
    const d = 2 * Math.asin(Math.sqrt(Math.sin((p2[0] - p1[0]) / 2) ** 2 + Math.cos(p1[0]) * Math.cos(p2[0]) * Math.sin((p2[1] - p1[1]) / 2) ** 2));
    const pts = [];
    let prevLon = null;
    for (let i = 0; i <= n; i += 1) {
      const f = i / n;
      const A1 = Math.sin((1 - f) * d) / Math.sin(d), B1 = Math.sin(f * d) / Math.sin(d);
      const x = A1 * Math.cos(p1[0]) * Math.cos(p1[1]) + B1 * Math.cos(p2[0]) * Math.cos(p2[1]);
      const y = A1 * Math.cos(p1[0]) * Math.sin(p1[1]) + B1 * Math.cos(p2[0]) * Math.sin(p2[1]);
      const z = A1 * Math.sin(p1[0]) + B1 * Math.sin(p2[0]);
      let lon = deg(Math.atan2(y, x));
      const lat = deg(Math.atan2(z, Math.sqrt(x * x + y * y)));
      if (prevLon !== null) { while (lon - prevLon > 180) lon -= 360; while (lon - prevLon < -180) lon += 360; } // 날짜변경선 넘을 때 이어지게
      prevLon = lon;
      pts.push([lat, lon]);
    }
    return pts;
  }
  const N = 160;
  const route = greatCircle(A, B, N);

  // ---------- 지도 (Leaflet + OpenStreetMap) ----------
  const map = L.map('flightmap', { zoomControl: true, scrollWheelZoom: false, worldCopyJump: false, attributionControl: true });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 10, minZoom: 1,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank">OpenStreetMap</a> 기여자',
    referrerPolicy: 'strict-origin-when-cross-origin', // OSM 타일 이용 정책: 출처(사이트 주소)만 보낸다. 예약 정보가 담긴 전체 주소는 보내지 않는다.
  }).addTo(map);
  L.polyline(route, { color: '#9DB2CE', weight: 3, dashArray: '6 8' }).addTo(map);
  const flown = L.polyline([route[0]], { color: '#FFC629', weight: 4 }).addTo(map);
  L.circleMarker(route[0], { radius: 6, color: '#14213D', weight: 2, fillColor: '#FFFFFF', fillOpacity: 1 }).addTo(map).bindTooltip(`${A.code} ${cityName(A)}`, { permanent: true, direction: 'bottom', className: 'ap-tip' });
  L.circleMarker(route[N], { radius: 6, color: '#14213D', weight: 2, fillColor: '#FFC629', fillOpacity: 1 }).addTo(map).bindTooltip(`${B.code} ${cityName(B)}`, { permanent: true, direction: 'bottom', className: 'ap-tip' });

  const planeEl = document.createElement('span');
  planeEl.className = 'plane-icon';
  const svgNS = 'http://www.w3.org/2000/svg';
  const psvg = document.createElementNS(svgNS, 'svg');
  psvg.setAttribute('viewBox', '0 0 24 24'); psvg.setAttribute('width', '30'); psvg.setAttribute('height', '30'); psvg.setAttribute('aria-hidden', 'true');
  const ppath = document.createElementNS(svgNS, 'path');
  ppath.setAttribute('d', 'M21 12 3 5l3 7-3 7z');
  psvg.append(ppath); planeEl.append(psvg);
  const plane = L.marker(route[0], { icon: L.divIcon({ html: planeEl, className: 'plane-marker', iconSize: [30, 30], iconAnchor: [15, 15] }), keyboard: false, interactive: false }).addTo(map);
  map.fitBounds(L.latLngBounds(route), { padding: [36, 36] });

  // 화면상 진행 방향 각도
  function bearingAt(i) {
    const a = map.latLngToLayerPoint(route[Math.max(0, i - 1)]), b = map.latLngToLayerPoint(route[Math.min(N, i + 1)]);
    return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  }

  // ---------- 소리: 차임(Web Audio)과 기내 방송(Web Speech) ----------
  let soundOn = true, audio = null;
  function chime() {
    if (!soundOn) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const t = audio.currentTime;
      [[659.25, 0], [523.25, 0.42]].forEach(([freq, at]) => { // 띵-동
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = 'sine'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t + at);
        g.gain.exponentialRampToValueAtTime(0.25, t + at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + at + 1.1);
        o.connect(g).connect(audio.destination);
        o.start(t + at); o.stop(t + at + 1.2);
      });
    } catch (e) { /* 소리를 못 내는 환경이면 자막만 */ }
  }
  let koVoice = null;
  const pickVoice = () => { koVoice = (window.speechSynthesis?.getVoices() || []).find((v) => v.lang && v.lang.toLowerCase().startsWith('ko')) || null; };
  if ('speechSynthesis' in window) { pickVoice(); window.speechSynthesis.onvoiceschanged = pickVoice; }
  let lastAnnouncement = '';
  function announce(text) {
    lastAnnouncement = text;
    const li = h('li');
    li.append(h('span', { class: 'pa-time' }, fmtClock(elapsed)), document.createTextNode(text));
    $('pa-log').prepend(li);
    chime();
    if (!soundOn || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ko-KR'; u.rate = 1; u.pitch = 1;
    if (koVoice) u.voice = koVoice;
    setTimeout(() => window.speechSynthesis.speak(u), 900); // 차임이 끝난 뒤
  }

  // ---------- 비행 시뮬레이션 ----------
  let elapsed = 0, running = false, started = false, speed = 1, last = 0, landed = false;
  const climb = Math.min(20, DUR * 0.25), descend = Math.min(25, DUR * 0.3);
  const fired = new Set();
  const fmtClock = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(Math.floor(min % 60)).padStart(2, '0')}`;
  const depUtc = GF.zonedToUtc(leg.date, Number(leg.f.dep.slice(0, 2)) * 60 + Number(leg.f.dep.slice(3)), A.tz);
  const localFmt = new Intl.DateTimeFormat('ko-KR', { timeZone: B.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

  function altitudeAt(m) {
    if (m <= climb) return CRUISE_ALT * (m / climb);
    if (m >= DUR - descend) return CRUISE_ALT * Math.max(0, (DUR - m) / descend);
    return CRUISE_ALT;
  }
  function speedAt(m) {
    if (m <= climb) return 280 + (870 - 280) * (m / climb);
    if (m >= DUR - descend) return 250 + (870 - 250) * Math.max(0, (DUR - m) / descend);
    return 870;
  }
  function milestones(m) {
    const once = (key, cond, text) => { if (cond && !fired.has(key)) { fired.add(key); announce(text); } };
    once('cruise', m >= climb, '좌석벨트 표시등이 꺼졌습니다. 기내에서는 자유롭게 움직이셔도 좋지만, 앉아 계실 때는 좌석벨트를 매 주세요.');
    if (!domestic) once('meal', m >= DUR * 0.3, '잠시 뒤 기내식을 준비해 드리겠습니다. 화면 아래 기내식 받기 버튼을 눌러 메뉴를 골라 주세요.');
    once('descent', m >= DUR - descend, `손님 여러분, 우리 비행기는 곧 ${cityName(B)}에 착륙하겠습니다. 좌석 등받이와 테이블을 제자리로 해 주시고 좌석벨트를 매 주세요.`);
  }

  function render() {
    const p = Math.min(Math.max(elapsed / DUR, 0), 1);
    const idx = Math.min(N, Math.max(0, Math.round(p * N)));
    flown.setLatLngs(route.slice(0, idx + 1));
    plane.setLatLng(route[idx]);
    planeEl.style.transform = `rotate(${bearingAt(idx).toFixed(1)}deg)`;
    $('pg-fill').style.transform = `scaleX(${p})`;
    $('st-left').textContent = GC.fmtDuration(Math.max(0, Math.ceil((DUR - elapsed) / 5) * 5));
    $('st-gone').textContent = GC.fmtDuration(Math.floor(elapsed / 5) * 5);
    $('st-alt').textContent = started ? `${nf.format(Math.round(altitudeAt(elapsed) / 100) * 100)}m` : '0m';
    $('st-spd').textContent = started ? `${nf.format(Math.round(speedAt(elapsed) / 10) * 10)}km/h` : '0km/h';
    $('st-local').textContent = localFmt.format(new Date(depUtc + elapsed * 60000));
  }

  function phaseText() {
    if (!started) return `탑승 완료. ${cityName(B)}까지 ${GC.fmtDuration(DUR)} 비행 예정이에요.`;
    if (landed) return `${cityName(B)}에 도착했어요.`;
    if (!running) return '일시정지 중이에요.';
    if (elapsed < climb) return '이륙 후 올라가는 중';
    if (elapsed >= DUR - descend) return '착륙을 위해 내려가는 중';
    return '순항 중';
  }
  let lastPhase = '';
  function setPhase() { const t = phaseText(); if (t !== lastPhase) { $('phase').textContent = t; lastPhase = t; } }

  function tick(now) {
    if (!running) return;
    const dt = Math.max(0, Math.min((now - last) / 1000, 1)); // 프레임 시각이 버튼 누른 시각보다 이를 수 있어 0 아래로는 안 내려가게 // 탭이 오래 숨겨졌다 돌아와도 한 번에 튀지 않게(최대 1초분)
    last = now;
    elapsed = Math.min(DUR, elapsed + dt * speed); // 기본: 실제 1초 = 비행 1분
    milestones(elapsed);
    render();
    setPhase();
    const pct = Math.floor((elapsed / DUR) * 4);
    if (pct > 0 && !fired.has(`q${pct}`) && pct < 4) { fired.add(`q${pct}`); $('progress-text').textContent = `비행 ${pct * 25}% 지점을 지났어요.`; }
    if (elapsed >= DUR) { land(); return; }
    requestAnimationFrame(tick);
  }

  function land() {
    running = false; landed = true;
    render(); setPhase();
    const now = localFmt.format(new Date(depUtc + DUR * 60000));
    announce(`${cityName(B)}에 도착했습니다. 현지 시각은 ${now}입니다. 실제로는 아무 데도 가지 않았지만, 즐거운 여행 되세요. 가는척항공을 이용해 주셔서 감사합니다.`);
    $('fly').hidden = true;
    const link = $('arrive');
    link.hidden = false;
    link.focus();
  }

  $('fly').addEventListener('click', () => {
    if (landed) return;
    if (!started) {
      started = true;
      announce(`손님 여러분, 가는척항공 ${fmtNo(leg.f.no)}편 ${cityName(B)}행에 탑승해 주셔서 감사합니다. 우리 비행기는 곧 이륙하겠습니다. 좌석벨트를 매 주세요.`);
    }
    running = !running;
    $('fly').textContent = running ? '일시정지' : '계속 비행하기';
    if (running) { last = performance.now(); requestAnimationFrame(tick); }
    setPhase();
  });

  document.querySelectorAll('input[name="speed"]').forEach((r) => r.addEventListener('change', () => { speed = Number(r.value); }));
  $('announce').addEventListener('click', () => {
    if (!lastAnnouncement) { announce('가는척항공에 오신 것을 환영합니다. 이륙하기 버튼을 누르면 출발합니다.'); return; }
    announce(lastAnnouncement);
  });
  $('shade-btn').addEventListener('click', () => {
    const on = $('shade-btn').getAttribute('aria-pressed') !== 'true';
    $('shade-btn').setAttribute('aria-pressed', String(on));
    $('screen').classList.toggle('shaded', on);
  });
  $('sound-btn').addEventListener('click', () => {
    soundOn = !soundOn;
    $('sound-btn').setAttribute('aria-pressed', String(soundOn));
    $('sound-btn').querySelector('.onoff').textContent = soundOn ? '켜짐' : '꺼짐'; // 이름은 그대로, 상태는 aria-pressed로
    if (!soundOn && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  });

  // ---------- 기내식 ----------
  const meal = $('meal');
  const MEALS = domestic
    ? [['water', '생수'], ['juice', '오렌지 주스'], ['coffee', '커피']]
    : [['bibimbap', '비빔밥과 고추장'], ['chicken', '닭고기 덮밥'], ['pasta', '토마토 파스타']];
  $('meal-title').textContent = domestic ? '음료를 골라 주세요' : '기내식을 골라 주세요';
  $('meal-sub').textContent = domestic ? '국내선은 음료만 드려요.' : '오늘의 메뉴예요. 실제로는 나오지 않아요.';
  MEALS.forEach(([id, name]) => {
    const b = h('button', { type: 'button', class: 'meal-opt' }, name);
    b.addEventListener('click', () => {
      meal.close();
      const card = $('meal-card');
      card.hidden = false;
      card.textContent = `${name}${domestic ? '를' : '을'} 골랐어요. 승무원이 곧 가져다드리는 척할 거예요.`;
      $('meal-btn').textContent = domestic ? '음료 다시 고르기' : '기내식 다시 고르기';
    });
    $('meal-opts').append(b);
  });
  $('meal-btn').textContent = domestic ? '음료 받기' : '기내식 받기';
  $('meal-btn').addEventListener('click', () => meal.showModal());
  $('meal-later').addEventListener('click', () => meal.close());
  meal.addEventListener('click', (e) => { if (e.target === meal) meal.close(); });
  meal.addEventListener('close', () => $('meal-btn').focus());

  // 지도가 화면 크기에 맞게 다시 그려지도록
  new ResizeObserver(() => { map.invalidateSize(); render(); }).observe($('flightmap'));

  $('app').hidden = false;
  map.invalidateSize();
  map.fitBounds(L.latLngBounds(route), { padding: [36, 36] });
  render(); setPhase();
})();
