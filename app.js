// 가는척항공 첫 화면 (P1)
// 보안 원칙
// - 서버 통신 없음(fetch 없음). 입력값은 이 기기 밖으로 나가지 않는다.
// - 화면에 글자를 넣을 때는 textContent / setAttribute만 쓴다. innerHTML은 쓰지 않는다.
// - API 키, 비밀번호 같은 비밀 값은 이 파일에 절대 넣지 않는다.
'use strict';

const AIRPORTS = window.GC_AIRPORTS;
const ORIGINS = window.GC_ORIGINS;
const REGIONS = window.GC_REGIONS;
const ORIGIN_NAME = { ICN: '인천', GMP: '김포' };
const POPULAR = {
  ICN: ['NRT', 'KIX', 'DAD', 'BKK', 'CDG', 'JFK', 'HNL', 'SYD'],
  GMP: ['CJU', 'PUS', 'HND', 'KIX', 'SHA', 'TSA'],
};
// 출발지별 안내판: [시각, 도착 코드, 편명, 상태, 상태 종류]
const BOARD = {
  ICN: [['09:10', 'CDG', 'GC0917', '탑승 중', 'board'], ['10:25', 'HND', 'GC0702', '출발하는 척', ''], ['11:40', 'JFK', 'GC0081', '마감 임박', 'last'], ['13:05', 'SYD', 'GC0610', '정시', ''], ['14:30', 'BCN', 'GC0455', '정시', '']],
  GMP: [['08:30', 'CJU', 'GC1201', '탑승 중', 'board'], ['09:40', 'HND', 'GC0291', '출발하는 척', ''], ['11:05', 'KIX', 'GC0215', '마감 임박', 'last'], ['13:20', 'SHA', 'GC0353', '정시', ''], ['15:45', 'TSA', 'GC0607', '정시', '']],
};
const DEAL = { ICN: 'CDG', GMP: 'CJU' };

const $ = (id) => document.getElementById(id);
const byCode = new Map(AIRPORTS.map((a) => [a.code, a]));
const originOf = (code) => ORIGINS.find((o) => o.code === code);
const destsFrom = (code) => AIRPORTS.filter((a) => a.from.includes(code));
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const nf = new Intl.NumberFormat('ko-KR');

const state = { from: 'ICN', to: null };

function h(tag, props = {}, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v; else e.setAttribute(k, v);
  }
  if (text !== undefined) e.textContent = text;
  return e;
}

const { distanceKm } = window.GC;
const flightTime = (km) => window.GC.fmtDuration(window.GC.baseMinutes(km));

// ---------- 노선 수 ----------
$('route-total').textContent = nf.format(ORIGINS.reduce((n, o) => n + destsFrom(o.code).length, 0));
ORIGINS.forEach((o) => { $(`count-${o.code}`).textContent = String(destsFrom(o.code).length); });

// ---------- 출발 안내판 (출발지에 따라 바뀌고, 바뀔 때 플랩이 넘어간다) ----------
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const randomChar = () => CHARS[Math.floor(Math.random() * CHARS.length)];

function flap(text, row, animate) {
  const el = h('span', { class: 'flap' });
  el.append(h('span', { class: 'sr-only' }, text)); // 화면 읽기 프로그램은 최종 글자만 읽는다
  [...text].forEach((ch, i) => {
    const c = h('span', { class: 'c', 'aria-hidden': 'true' }, animate ? randomChar() : ch);
    el.append(c);
    if (!animate) return;
    const stopAt = 380 + row * 90 + i * 70; // 위 줄부터, 왼쪽 글자부터 멈춘다
    const start = performance.now();
    const step = (t) => {
      if (t - start >= stopAt) { c.textContent = ch; return; }
      c.textContent = randomChar();
      setTimeout(() => requestAnimationFrame(step), 55);
    };
    requestAnimationFrame(step);
  });
  return el;
}

function renderBoard(animate) {
  $('board-origin').textContent = ORIGIN_NAME[state.from];
  const body = $('board-rows');
  body.replaceChildren();
  BOARD[state.from].forEach(([time, code, flight, status, kind], row) => {
    const a = byCode.get(code);
    const tr = h('tr');
    tr.append(h('td', { class: 'num' }, time));
    const dest = h('td');
    dest.append(flap(code, row, animate && !reduceMotion), document.createTextNode(` ${a.city}`));
    tr.append(dest);
    const fl = h('td', { class: 'num' });
    fl.append(flap(flight, row, animate && !reduceMotion));
    tr.append(fl);
    const st = h('td');
    st.append(h('span', { class: `st${kind ? ` st-${kind}` : ''}` }, status));
    tr.append(st);
    body.append(tr);
  });
}

// ---------- 특가 남은 좌석: 3 → 2 → 1 ----------
let seats = 3, seatTimer = 0;
function renderDeal() {
  $('deal-city').textContent = byCode.get(DEAL[state.from]).city;
  seats = 3;
  $('seats').textContent = '3';
  clearInterval(seatTimer);
  seatTimer = setInterval(() => {
    seats -= 1;
    $('seats').textContent = String(seats);
    if (seats <= 1) clearInterval(seatTimer);
  }, 9000);
}

// ---------- 도착지 정하기 ----------
const trigger = $('to-trigger');
function setDest(code) {
  state.to = code;
  $('to').value = code || '';
  const v = $('to-value');
  v.replaceChildren();
  const info = $('to-info');
  if (code) {
    const a = byCode.get(code);
    v.classList.remove('is-empty');
    v.append(document.createTextNode(`${a.city} ${a.name}`));
    v.append(h('span', { class: 'code', translate: 'no' }, a.code));
    const km = distanceKm(originOf(state.from), a);
    info.textContent = `${ORIGIN_NAME[state.from]}에서 ${nf.format(km)}km, 약 ${flightTime(km)} 비행`;
  } else {
    v.classList.add('is-empty');
    v.textContent = '도시나 공항을 골라 주세요';
    info.textContent = '';
  }
  setError('to', '');
  document.querySelectorAll('#popular button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.code === code)));
}

// ---------- 출발지 바꾸기 ----------
document.querySelectorAll('input[name="from"]').forEach((r) => r.addEventListener('change', () => {
  state.from = r.value;
  const hint = $('to-hint');
  hint.textContent = '';
  if (state.to && !byCode.get(state.to).from.includes(state.from)) {
    const gone = byCode.get(state.to);
    hint.textContent = `${ORIGIN_NAME[state.from]}에서는 ${gone.city}(${gone.code})행 노선이 없어서 도착지를 비웠어요.`;
    state.to = null;
  }
  setDest(state.to);
  renderPopular();
  renderBoard(true);
  renderDeal();
}));

// ---------- 자주 가는 곳 ----------
function renderPopular() {
  $('popular-origin').textContent = ORIGIN_NAME[state.from];
  const ul = $('popular');
  ul.replaceChildren();
  POPULAR[state.from].forEach((code) => {
    const a = byCode.get(code);
    const b = h('button', { type: 'button', 'aria-pressed': String(state.to === code) });
    b.dataset.code = code;
    b.append(document.createTextNode(a.city));
    b.append(h('span', { class: 'code', translate: 'no' }, code));
    b.addEventListener('click', () => { setDest(code); $('to-hint').textContent = ''; });
    const li = h('li');
    li.append(b);
    ul.append(li);
  });
}

// ---------- 도착지 선택 창 ----------
const picker = $('picker');
const q = $('q');
let region = '전체';

function matches(a, query) {
  if (!query) return true;
  const t = query.toLowerCase();
  return [a.code, a.city, a.name, a.country, a.region].some((v) => v.toLowerCase().includes(t));
}

function renderRegions() {
  const box = $('regions');
  box.replaceChildren();
  const have = new Set(destsFrom(state.from).map((a) => a.region));
  ['전체', ...REGIONS.filter((r) => have.has(r))].forEach((r) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(r === region) }, r);
    b.addEventListener('click', () => {
      region = r;
      box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      renderResults();
    });
    box.append(b);
  });
}

function renderResults() {
  const query = q.value.trim();
  const list = destsFrom(state.from).filter((a) => (region === '전체' || a.region === region) && matches(a, query));
  const box = $('results');
  box.replaceChildren();
  $('result-count').textContent = query ? `‘${query}’ 검색 결과 ${list.length}곳` : `${list.length}곳`;

  if (!list.length) {
    const p = h('p', { class: 'empty' });
    const elsewhere = AIRPORTS.find((a) => !a.from.includes(state.from) && matches(a, query));
    if (query && elsewhere) {
      p.append(document.createTextNode(`${elsewhere.city}(${elsewhere.code})행은 `));
      p.append(h('b', {}, `${ORIGIN_NAME[elsewhere.from[0]]} 출발`));
      p.append(document.createTextNode('에만 있어요. 창을 닫고 출발을 바꾼 뒤 다시 골라 주세요.'));
    } else {
      p.textContent = query
        ? `‘${query}’에 맞는 도착지가 없어요. 도시 이름, 나라, 공항 코드로 다시 찾아보세요.`
        : '이 지역에는 노선이 없어요. 다른 지역을 골라 주세요.';
    }
    box.append(p);
    return;
  }

  for (const r of REGIONS) {
    const group = list.filter((a) => a.region === r);
    if (!group.length) continue;
    const id = `grp-${REGIONS.indexOf(r)}`;
    box.append(h('h3', { id }, r));
    const ul = h('ul', { 'aria-labelledby': id });
    group.forEach((a) => {
      const b = h('button', { type: 'button' });
      if (a.code === state.to) b.setAttribute('aria-current', 'true');
      b.append(h('span', { class: 'r-city' }, a.city));
      b.append(h('span', { class: 'r-code', translate: 'no' }, a.code));
      b.append(h('span', { class: 'r-meta' }, `${a.name}, ${a.country}`));
      b.addEventListener('click', () => { picker.close(); setDest(a.code); $('to-hint').textContent = ''; });
      const li = h('li');
      li.append(b);
      ul.append(li);
    });
    box.append(ul);
  }
}

function openPicker() {
  region = '전체';
  q.value = '';
  $('picker-sub').textContent = `${ORIGIN_NAME[state.from]} 출발 노선 ${destsFrom(state.from).length}곳`;
  renderRegions();
  renderResults();
  document.documentElement.classList.add('lock');
  picker.showModal();
  if (window.matchMedia('(pointer: fine)').matches) q.focus(); // 휴대폰에서는 키보드가 바로 튀어나오지 않게
  $('results').scrollTop = 0;
}
trigger.addEventListener('click', openPicker);
$('picker-close').addEventListener('click', () => picker.close());
picker.addEventListener('click', (e) => { if (e.target === picker) picker.close(); }); // 바깥 클릭
picker.addEventListener('close', () => {
  document.documentElement.classList.remove('lock');
  trigger.focus();
});
q.addEventListener('input', renderResults);
q.addEventListener('keydown', (e) => {
  const first = $('results').querySelector('button');
  if (e.key === 'ArrowDown' && first) { e.preventDefault(); first.focus(); }
  if (e.key === 'Enter' && first) { e.preventDefault(); first.click(); }
});

// ---------- 날짜 ----------
const ymd = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const today = new Date();
const plus = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return d; };
$('depart').min = ymd(today);
$('return').min = ymd(today);
$('depart').value = ymd(plus(7));
$('return').value = ymd(plus(11));
$('depart').addEventListener('change', () => { $('return').min = $('depart').value || ymd(today); });
const dateFmt = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric' });
const dateText = (v) => { const [y, m, d] = v.split('-').map(Number); return dateFmt.format(new Date(y, m - 1, d)); };

// ---------- 왕복 / 편도 ----------
const returnField = $('return-field');
document.querySelectorAll('input[name="trip"]').forEach((r) => r.addEventListener('change', () => {
  const oneway = document.querySelector('input[name="trip"]:checked').value === 'oneway';
  returnField.hidden = oneway;
  returnField.parentElement.classList.toggle('oneway', oneway);
  if (oneway) setError('return', '');
}));

// ---------- 오류 표시 (해당 칸 바로 아래) ----------
function setError(id, message) {
  const target = id === 'to' ? trigger : $(id);
  const box = $(`${id}-error`);
  box.textContent = message;
  box.hidden = !message;
  if (message) target.setAttribute('aria-invalid', 'true'); else target.removeAttribute('aria-invalid');
}
['depart', 'return'].forEach((id) => $(id).addEventListener('input', () => setError(id, '')));

// ---------- 검색 ----------
$('search').addEventListener('submit', (e) => {
  e.preventDefault();
  const depart = $('depart').value;
  const ret = $('return').value;
  const oneway = document.querySelector('input[name="trip"]:checked').value === 'oneway';
  const errors = [];
  if (!state.to) errors.push(['to', '도착지를 골라 주세요. 버튼을 누르면 갈 수 있는 곳이 나와요.']);
  if (!depart) errors.push(['depart', '가는 날을 골라 주세요.']);
  else if (depart < ymd(today)) errors.push(['depart', '오늘 이후 날짜를 골라 주세요.']);
  if (!oneway) {
    if (!ret) errors.push(['return', '오는 날을 골라 주세요.']);
    else if (depart && ret < depart) errors.push(['return', '오는 날은 가는 날과 같거나 뒤여야 해요.']);
  }

  ['to', 'depart', 'return'].forEach((id) => setError(id, ''));
  const status = $('status');
  if (errors.length) {
    errors.forEach(([id, msg]) => setError(id, msg));
    status.textContent = '';
    (errors[0][0] === 'to' ? trigger : $(errors[0][0])).focus();
    return;
  }
  // P2로 이동. 주소에는 공항 코드·날짜·인원·등급만 담긴다(개인정보 없음).
  const query = window.GC.searchQuery({
    from: state.from, to: state.to, trip: oneway ? 'oneway' : 'round', depart, ret,
    adults: Number($('adults').value), cabin: $('cabin').value,
  });
  status.textContent = '항공편을 찾는 척하는 중…';
  window.location.assign(`flights.html?${query}`);
});

// ---------- P2에서 "조건 변경"으로 돌아왔을 때 이전 조건 채우기 (검증을 통과한 값만) ----------
function restoreFromUrl() {
  if (!window.location.search) return;
  const s = window.GC.parseSearch(window.location.search);
  if (!s.ok) return;
  document.querySelector(`input[name="from"][value="${s.from}"]`).checked = true;
  state.from = s.from;
  setDest(s.to);
  if (s.trip === 'oneway') {
    const r = document.querySelector('input[name="trip"][value="oneway"]');
    r.checked = true;
    r.dispatchEvent(new Event('change'));
  }
  $('depart').value = s.depart;
  $('return').min = s.depart;
  if (s.ret) $('return').value = s.ret;
  $('adults').value = String(s.adults);
  $('cabin').value = s.cabin;
}

// ---------- 시계 ----------
const clock = $('clock');
const timeFmt = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const tick = () => {
  const d = new Date();
  clock.textContent = timeFmt.format(d);
  clock.dateTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
tick();
setInterval(tick, 15000);

// ---------- 시작 ----------
restoreFromUrl();
renderPopular();
renderBoard(true);
renderDeal();
