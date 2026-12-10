// 가는척항공 P8: 내 여권
// 보안 원칙
// - 여권 기록(localStorage)은 사용자가 직접 고칠 수 있으므로 믿지 않는다.
//   기록에서는 공항 코드·날짜·편명·숫자만 읽고, 도시·나라 이름은 사이트의 공항 데이터에서 다시 찾는다.
// - 화면에는 textContent로만 넣는다. 서버 통신 없음.
'use strict';

(() => {
  const GC = window.GC;
  const { h } = GC;
  const $ = (id) => document.getElementById(id);
  const nf = new Intl.NumberFormat('ko-KR');
  const KEY = 'gc-passport';

  // ---------- 기록 읽기·검증 ----------
  function load() {
    let raw = [];
    try { raw = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { raw = []; }
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const s of raw.slice(-200)) {
      if (!s || typeof s !== 'object') continue;
      const dest = typeof s.code === 'string' ? GC.airportByCode.get(s.code) : null; // 도착지 + 인천·김포(귀국)
      if (!dest || !GC.isYmd(s.date) || typeof s.flight !== 'string' || !/^GC\d{4}$/.test(s.flight)) continue;
      const key = `${s.flight}@${s.date}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const from = typeof s.from === 'string' && GC.airportByCode.has(s.from) ? GC.airportByCode.get(s.from) : null;
      const km = Number.isFinite(s.km) && s.km > 0 && s.km < 25000 ? Math.round(s.km) : (from ? GC.distanceKm(from, dest) : 0);
      const saved = Number.isFinite(s.saved) && s.saved >= 0 && s.saved < 1e9 ? Math.round(s.saved) : 0;
      out.push({ key, dest, from, home: Object.hasOwn(GC.ORIGIN_NAME, dest.code), date: s.date, flight: s.flight, km, saved, at: Number.isFinite(s.at) ? s.at : 0 });
    }
    return out.sort((a, b) => (a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1));
  }

  const cityOf = (ap) => GC.ORIGIN_NAME[ap.code] || ap.city;
  const stampColors = ['#2453D6', '#B42318', '#15803D', '#7C3AED', '#B54708', '#0E7490'];

  // ---------- 요약 ----------
  function renderStats(list) {
    const dl = $('stats');
    dl.replaceChildren();
    const trips = list.filter((s) => !s.home); // 귀국 도장은 '다녀온 곳'에서 뺀다
    const countries = new Set(trips.map((s) => s.dest.cc));
    const cities = new Set(trips.map((s) => cityOf(s.dest)));
    const km = list.reduce((n, s) => n + s.km, 0);
    const saved = list.reduce((n, s) => n + s.saved, 0);
    const items = [
      ['다녀온 척한 나라', `${countries.size}개국`],
      ['도시', `${cities.size}곳`],
      ['총 비행거리', `${nf.format(km)}km`],
      ['총 아낀 돈', `${nf.format(saved)}원`],
    ];
    items.forEach(([k, v], i) => {
      const d = h('div', { class: i === 3 ? 'stat stat-money' : 'stat' });
      d.append(h('dt', {}, k), h('dd', {}, v));
      dl.append(d);
    });
    if (km > 0) {
      const laps = km / 40075; // 지구 둘레
      const p = h('p', { class: 'stat-fun' }, laps >= 0.1 ? `지구를 ${laps.toFixed(1)}바퀴 돈 거리예요.` : `서울과 부산을 ${Math.max(1, Math.round(km / 325))}번 오간 거리예요.`);
      dl.append(p);
    }
  }

  // ---------- 도장 ----------
  const detail = $('detail');
  let lastTrigger = null;
  function openDetail(s, trigger) {
    lastTrigger = trigger;
    const city = cityOf(s.dest);
    $('detail-title').textContent = `${city} 도장`;
    $('detail-sub').textContent = `${s.dest.country}, ${s.dest.name}`;
    const flag = $('detail-flag');
    flag.hidden = true;
    if (/^[A-Z]{2}$/.test(s.dest.cc)) {
      flag.alt = `${s.dest.country} 국기`;
      flag.referrerPolicy = 'no-referrer';
      flag.onload = () => { flag.hidden = false; };
      flag.src = `https://flagcdn.com/${s.dest.cc.toLowerCase()}.svg`;
    }
    const rows = $('detail-rows');
    rows.replaceChildren();
    const row = (k, v) => { const d = h('div'); d.append(h('dt', {}, k), h('dd', {}, v)); rows.append(d); };
    row('도착한 날', GC.dateLabel(s.date));
    row('편명', s.flight.replace('GC', 'GC '));
    if (s.from) row('출발', `${cityOf(s.from)} (${s.from.code})`);
    row('비행거리', s.km ? `${nf.format(s.km)}km` : '기록 없음');
    row('아낀 돈', s.saved ? `${nf.format(s.saved)}원` : '기록 없음');
    detail.showModal();
  }
  $('detail-close').addEventListener('click', () => detail.close());
  detail.addEventListener('click', (e) => { if (e.target === detail) detail.close(); });
  detail.addEventListener('close', () => { lastTrigger?.focus(); });

  function renderStamps(list) {
    const ul = $('stamp-grid');
    ul.replaceChildren();
    $('empty').hidden = list.length > 0;
    $('stamps-help').hidden = list.length === 0;
    $('stamps-count').textContent = `${list.length}개`;
    list.forEach((s) => {
      let hash = 0;
      for (const ch of s.key) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
      const angle = ((Math.abs(hash) % 25) - 12); // -12°~12°, 도장마다 고정
      const color = stampColors[Math.abs(hash) % stampColors.length];
      const city = cityOf(s.dest);
      const li = h('li');
      const b = h('button', { type: 'button', class: 'pp-stamp', 'aria-label': `${city} 도장, ${GC.dateLabel(s.date)} ${s.flight.replace('GC', 'GC ')}. 눌러서 자세히 보기` });
      b.style.setProperty('--angle', `${angle}deg`);
      b.style.setProperty('--ink-c', color);
      const inner = h('span', { class: 'pp-ring', 'aria-hidden': 'true' });
      inner.append(h('span', { class: 'pp-code', translate: 'no' }, s.home ? `${s.dest.code} 귀국` : s.dest.code));
      inner.append(h('span', { class: city.length >= 5 ? 'pp-city pp-long' : 'pp-city' }, city)); // 긴 이름은 작게
      inner.append(h('span', { class: 'pp-date', translate: 'no' }, s.date.slice(2).replace(/-/g, '.')));
      b.append(inner);
      b.addEventListener('click', () => openDetail(s, b));
      li.append(b);
      ul.append(li);
    });
    // 빈칸: 9칸 단위로 채워 두어 "다음 도장 자리"가 보이게 (장식, 화면 읽기 제외)
    const blanks = list.length === 0 ? 9 : (9 - (list.length % 9)) % 9 || 3;
    for (let i = 0; i < blanks; i += 1) {
      const li = h('li', { class: 'pp-blank', 'aria-hidden': 'true' });
      li.append(h('span', {}, '?'));
      ul.append(li);
    }
  }

  // ---------- 기록 지우기 (확인 창 필수) ----------
  const confirmBox = $('confirm');
  $('reset').addEventListener('click', () => {
    const n = load().length;
    if (!n) { $('status').textContent = '지울 기록이 없어요.'; return; }
    $('confirm-count').textContent = String(n);
    confirmBox.showModal();
    $('confirm-no').focus(); // 기본 선택은 안전한 쪽
  });
  $('confirm-no').addEventListener('click', () => confirmBox.close());
  confirmBox.addEventListener('click', (e) => { if (e.target === confirmBox) confirmBox.close(); });
  confirmBox.addEventListener('close', () => { if (!confirmBox.dataset.cleared) $('reset').focus(); delete confirmBox.dataset.cleared; });
  $('confirm-yes').addEventListener('click', () => {
    try { localStorage.removeItem(KEY); } catch (e) { /* 저장소 접근 불가 */ }
    confirmBox.dataset.cleared = '1';
    confirmBox.close();
    render();
    $('status').textContent = '여권 기록을 지웠어요. 새로 떠나는 척해 보세요.';
    $('stamps-title').focus();
  });

  function render() { const list = load(); renderStats(list); renderStamps(list); $('reset').hidden = list.length === 0; }
  render();
  // 다른 탭에서 도장을 찍으면 바로 반영
  window.addEventListener('storage', (e) => { if (e.key === KEY) render(); });
})();
