// 가는척항공 P5: 모바일 탑승권
// 보안 원칙
// - 예약 정보(주소창)는 GC_FLIGHTS.loadBooking으로 다시 계산해 대조한다.
// - 이름은 결제한 탭의 sessionStorage에서만 읽고, 형식(영문)을 다시 검사한다.
// - QR 코드에는 이름을 넣지 않는다. 화면에는 textContent로만 넣는다. 서버 통신 없음.
'use strict';

(() => {
  const GC = window.GC, GF = window.GC_FLIGHTS, QR = window.GC_QR;
  const { h } = GC;
  const $ = (id) => document.getElementById(id);
  const fmtNo = (no) => no.replace('GC', 'GC ');

  function fail(reason, href, linkText) {
    $('invalid-reason').textContent = reason;
    $('invalid-link').href = href;
    $('invalid-link').textContent = linkText;
    $('invalid').hidden = false;
  }

  const search = GC.parseSearch(window.location.search);
  if (!search.ok) { fail(search.reason, './', '처음 화면에서 다시 검색하기'); return; }
  const params = new URLSearchParams(window.location.search);
  const booking = GF.loadBooking(search, params);
  if (!booking.ok) { fail(booking.reason, './', '처음 화면으로'); return; }
  const { LEGS, legs, round } = booking;

  // ---------- 결제한 탭에 저장된 정보 확인 ----------
  const KEYS = ['from', 'to', 'trip', 'depart', 'return', 'adults', 'cabin', 'out', 'back', 'so', 'sb'];
  const canon = (qs) => { const p = new URLSearchParams(qs); return KEYS.map((k) => `${k}=${p.get(k) || ''}`).join('&'); };
  const NAME_RE = /^[A-Z][A-Z -]{0,29}$/;
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem('gc-booking') || 'null'); } catch (e) { saved = null; }
  const valid = saved && typeof saved.query === 'string' && canon(saved.query) === canon(window.location.search)
    && Array.isArray(saved.names) && saved.names.length === search.adults
    && saved.names.every((n) => n && NAME_RE.test(n.last || '') && NAME_RE.test(n.first || ''))
    && /^\d{8}$/.test(String(saved.approval || ''));
  if (!valid) {
    fail('결제한 탭을 닫았거나 다른 탭에서 열었어요. 이름은 보안을 위해 결제한 탭에만 잠깐 저장돼서, 결제를 다시 해야 탑승권이 나와요.',
      `pay.html${window.location.search}`, '결제 화면으로 가기');
    return;
  }

  // ---------- 탑승권 정보 만들기 ----------
  const pnrRnd = GF.rng(`PNR${saved.approval}`);
  const PNR_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pnr = Array.from({ length: 6 }, () => PNR_CHARS[Math.floor(pnrRnd() * PNR_CHARS.length)]).join('');
  const cityName = (code) => GC.ORIGIN_NAME[code] || GC.airportByCode.get(code).city;
  const minus = (hm, m) => { const [a, b] = hm.split(':').map(Number); const t = (a * 60 + b - m + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

  function legDetail(leg) {
    const l = legs[leg];
    const A = GC.airportByCode.get(l.from), B = GC.airportByCode.get(l.to);
    const domestic = A.cc === 'KR' && B.cc === 'KR';
    const r = GF.rng(`${l.f.no}@${l.date}#gate`);
    const gate = A.cc === 'KR' ? String(1 + Math.floor(r() * (l.from === 'ICN' ? 50 : 30))) : `${'ABCDE'[Math.floor(r() * 5)]}${1 + Math.floor(r() * 40)}`;
    return { ...l, A, B, domestic, gate, boarding: minus(l.f.dep, domestic ? 20 : 40), closes: minus(l.f.dep, domestic ? 10 : 15) };
  }
  const D = Object.fromEntries(LEGS.map((leg) => [leg, legDetail(leg)]));

  const first = D[LEGS[0]];
  $('pass-lede').textContent = `탑승권 ${LEGS.length * search.adults}장이 이 기기에만 저장돼 있어요. ${first.name}은 ${first.boarding}부터 ${first.gate}번 탑승구에서 탑승을 시작해요. 늦지 않게 가는 척해 주세요.`;

  // ---------- 탑승권 그리기 ----------
  const box = $('passes');
  for (const leg of LEGS) {
    const d = D[leg];
    saved.names.forEach((n, i) => {
      const seatId = d.seats[i];
      const seat = d.layout.seats.get(seatId);
      const biz = seat.cabin === 'biz';
      const group = biz ? '1' : String(2 + Math.min(3, Math.floor((seat.row - d.layout.rows.find((r) => r[0].cabin === 'eco')[0].row) / 6)));
      const id = `pass-${leg}-${i}`;
      const art = h('article', { class: `pass${biz ? ' pass-biz' : ''}`, 'aria-labelledby': `${id}-t` });

      const top = h('header', { class: 'pass-top' });
      top.append(h('span', { class: 'pass-brand', translate: 'no' }, '가는척항공'), h('span', { class: 'pass-kind' }, `${d.name} 탑승권`));
      art.append(top);
      art.append(h('h2', { class: 'sr-only', id: `${id}-t` }, `${d.name} ${fmtNo(d.f.no)} ${n.last} ${n.first} 탑승권, 좌석 ${seatId}`));

      const route = h('div', { class: 'pass-route', translate: 'no' });
      const end = (ap, time, extra) => {
        const e = h('div', { class: 'pr-end' });
        e.append(h('span', { class: 'pr-code' }, ap.code), h('span', { class: 'pr-city' }, cityName(ap.code)));
        const t = h('span', { class: 'pr-time' }, time);
        if (extra) t.append(h('span', { class: 'pr-plus' }, extra));
        e.append(t);
        return e;
      };
      route.append(end(d.A, d.f.dep));
      route.append(h('span', { class: 'pr-mid', 'aria-hidden': 'true' }, '✈'));
      const arrEnd = end(d.B, d.f.arr, d.f.dayDiff ? (d.f.dayDiff > 0 ? `+${d.f.dayDiff}` : `${d.f.dayDiff}`) : '');
      arrEnd.classList.add('pr-arr');
      route.append(arrEnd);
      art.append(route);

      const dl = h('dl', { class: 'pass-fields' });
      const field = (k, v, cls) => { const w = h('div', { class: cls || '' }); w.append(h('dt', {}, k), h('dd', { translate: 'no' }, v)); dl.append(w); };
      field('승객', `${n.last} ${n.first}`, 'wide');
      field('편명', fmtNo(d.f.no));
      field('날짜', GC.dateLabel(d.date));
      field('탑승 시각', d.boarding, 'hl');
      field('게이트', d.gate, 'hl');
      field('좌석', seatId, 'hl');
      field('등급', biz ? '비즈니스' : '이코노미');
      field('탑승 그룹', group);
      field('탑승 마감', d.closes);
      art.append(dl);

      const stub = h('div', { class: 'pass-stub' });
      const qrText = `GANEUNCHEOK|${d.f.no}|${d.from}-${d.to}|${d.date}|SEAT ${seatId}|PNR ${pnr}`;
      const qr = h('div', { class: 'pass-qr' });
      qr.append(QR.toSvg(qrText, { label: `탑승권 QR 코드, ${fmtNo(d.f.no)} 좌석 ${seatId}` }));
      stub.append(qr);
      const meta = h('div', { class: 'pass-meta' });
      meta.append(h('span', { class: 'pm-label' }, '예약번호'), h('span', { class: 'pm-pnr', translate: 'no' }, pnr));
      meta.append(h('span', { class: 'pm-help' }, '탑승구에서 QR을 보여 주세요'));
      stub.append(meta);
      art.append(stub);
      box.append(art);
    });
  }

  // ---------- 버튼 ----------
  $('print').addEventListener('click', () => window.print());
  // P6 기내 모드로. 가는 편부터 탄다.
  $('board').addEventListener('click', () => {
    $('status').textContent = '탑승구로 가는 척하는 중…';
    window.location.assign(`cabin.html${window.location.search}&leg=out`);
  });

  document.title = `가는척항공 | ${cityName(search.from)} → ${cityName(search.to)} 탑승권`;
  $('app').hidden = false;
})();
