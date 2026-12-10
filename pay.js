// 가는척항공 P4: 탑승객 정보·결제
// 보안 원칙
// - 카드 번호·비밀번호·유효기간 입력칸은 만들지 않는다. 카드는 고르기만 하는 그림이다.
// - 주소창의 예약 정보는 GC_FLIGHTS.loadBooking으로 다시 계산해 대조한 값만 쓴다.
// - 탑승객 이름은 주소창에 넣지 않고 sessionStorage(이 탭에서만, 닫으면 삭제)에만 둔다.
// - 화면에는 textContent로만 넣는다(innerHTML 없음). 서버 통신 없음.
'use strict';

(() => {
  const GC = window.GC, GF = window.GC_FLIGHTS;
  const { h } = GC;
  const $ = (id) => document.getElementById(id);
  const won = new Intl.NumberFormat('ko-KR');
  const fmtNo = (no) => no.replace('GC', 'GC ');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
  const flightsQuery = GC.searchQuery(search);
  if (!booking.ok) {
    const back = new URLSearchParams(flightsQuery);
    ['out', 'back', 'so', 'sb'].forEach((k) => { if (/^[A-Z0-9,-]{1,40}$/.test(params.get(k) || '')) back.set(k, params.get(k)); });
    fail(booking.reason, `${booking.step === 'flights' ? 'flights' : 'seats'}.html?${back}`, booking.step === 'flights' ? '항공편 고르러 가기' : '좌석 고르러 가기');
    return;
  }
  const { LEGS, legs, round } = booking;
  const cityName = (code) => GC.ORIGIN_NAME[code] || GC.airportByCode.get(code).city;

  // ---------- 요금 계산은 flightdata.js의 priceOf (P7과 공유). 세금·유류할증료는 실제 수준을 흉내 낸 예시 금액 ----------
  const lines = GF.priceOf(search, booking);
  const { total } = lines;

  // ---------- 요약 ----------
  (() => {
    const t = $('summary-title');
    t.append(h('span', { class: 'sr-only' }, `${cityName(search.from)}에서 ${cityName(search.to)}, ${round ? '왕복' : '편도'} 결제`));
    const vis = h('span', { 'aria-hidden': 'true', class: 'sum-vis' });
    vis.append(h('span', { class: 'code', translate: 'no' }, search.from), h('span', { class: 'city' }, cityName(search.from)));
    vis.append(h('span', { class: 'arrow' }, round ? '⇄' : '→'));
    vis.append(h('span', { class: 'code', translate: 'no' }, search.to), h('span', { class: 'city' }, cityName(search.to)));
    t.append(vis);
    $('sum-meta').textContent = LEGS.map((leg) => `${legs[leg].name} ${fmtNo(legs[leg].f.no)} ${GC.dateLabel(legs[leg].date)} ${legs[leg].f.dep}, 좌석 ${legs[leg].seats.join(', ')}`).join(' / ')
      + `, ${GC.CABINS[search.cabin].name}`;
    $('back-link').href = `seats.html${window.location.search}`;
  })();

  // ---------- 요금 내역 ----------
  (() => {
    const dl = $('fare-rows');
    const row = (label, value, note) => {
      const d = h('div');
      const dt = h('dt', {}, label);
      if (note) dt.append(h('span', { class: 'fare-note-sm' }, note));
      d.append(dt, h('dd', {}, `${won.format(value)}원`));
      dl.append(d);
    };
    row(`항공 운임 (${GC.CABINS[search.cabin].name})`, lines.fare, `${round ? '왕복' : '편도'}, 성인 ${search.adults}명`);
    if (lines.upgrade) row('비즈니스 좌석 업그레이드', lines.upgrade, `${lines.upgradeSeats}석`);
    if (lines.seat) row('좌석 지정 요금', lines.seat, `선호·비상구 좌석 ${lines.seatCount}석`);
    row('유류할증료', lines.fuel);
    row('세금·공항이용료', lines.tax);
    $('fare-total').textContent = `${won.format(total)}원`;
  })();

  // ---------- 탑승객 이름 ----------
  const NAME_RE = /^[A-Za-z][A-Za-z -]{0,29}$/;
  (() => {
    const box = $('pax-fields');
    for (let i = 0; i < search.adults; i += 1) {
      const fs = h('fieldset', { class: 'pax-fs' });
      fs.append(h('legend', {}, `탑승객 ${i + 1}`));
      fs.append(h('span', { class: 'pax-seats', translate: 'no' }, LEGS.map((leg) => `${legs[leg].name} ${legs[leg].seats[i]}`).join(', ')));
      const row = h('div', { class: 'row' });
      [['last', '영문 성', '예: HONG…'], ['first', '영문 이름', '예: GILDONG…']].forEach(([k, label, ph]) => {
        const id = `${k}-${i}`;
        const f = h('div', { class: 'field' });
        f.append(h('label', { for: id }, label));
        const input = h('input', { id, name: id, type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: ph, maxlength: '30', 'aria-describedby': `${id}-error` });
        input.addEventListener('input', () => { setError(id, ''); if (i === 0) renderCards(); });
        f.append(input, h('p', { class: 'error', id: `${id}-error`, hidden: '' }));
        row.append(f);
      });
      fs.append(row);
      box.append(fs);
    }
  })();

  function setError(id, msg) {
    const box = $(`${id}-error`);
    box.textContent = msg;
    box.hidden = !msg;
    if (id !== 'agree') { if (msg) $(id).setAttribute('aria-invalid', 'true'); else $(id).removeAttribute('aria-invalid'); }
  }
  const holderName = () => {
    const l = $('last-0').value.trim().toUpperCase(), f = $('first-0').value.trim().toUpperCase();
    return (l || f) && NAME_RE.test(`${l}${f}` || 'A') ? `${l} ${f}`.trim() : 'YOUR NAME';
  };

  // ---------- 카드 지갑 (그림일 뿐, 카드 정보 입력 없음) ----------
  const CARDS = [
    { id: 'black', name: '가는척 블랙', perk: '한도 없음', num: '5017', brand: 'BLACK' },
    { id: 'platinum', name: '가는척 플래티넘', perk: '공항 라운지 무료', num: '4920', brand: 'PLATINUM' },
    { id: 'gold', name: '마일리지 골드', perk: '마일리지 2배 적립', num: '3711', brand: 'GOLD' },
    { id: 'check', name: '알뜰 체크카드', perk: '잔액 3,200원', num: '9410', brand: 'CHECK' },
  ];
  let cardId = 'black';
  function renderCards() {
    const fs = $('wallet-list'); // fieldset은 가로 스크롤이 잘 안 돼서 안쪽 div가 스크롤을 맡는다
    [...fs.querySelectorAll('.card-opt')].forEach((n) => n.remove());
    const holder = holderName();
    CARDS.forEach((c) => {
      const lab = h('label', { class: `card-opt card-${c.id}` });
      const input = h('input', { type: 'radio', name: 'card', value: c.id, class: 'sr-only' });
      input.checked = c.id === cardId;
      input.addEventListener('change', () => { cardId = c.id; renderCards(); fs.querySelector('input:checked').focus(); });
      lab.append(input);
      const card = h('span', { class: 'card', 'aria-hidden': 'true' });
      const top = h('span', { class: 'card-top' });
      top.append(h('span', { class: 'card-brand', translate: 'no' }, 'GANEUNCHEOK'), h('span', { class: 'card-tier', translate: 'no' }, c.brand));
      card.append(top, h('span', { class: 'card-chip' }));
      card.append(h('span', { class: 'card-num', translate: 'no' }, `${c.num} •••• •••• ${legs.out.f.no.slice(-4)}`));
      card.append(h('span', { class: 'card-holder', translate: 'no' }, holder));
      lab.append(card);
      const cap = h('span', { class: 'card-cap' });
      cap.append(h('b', {}, c.name), h('span', {}, c.perk));
      lab.append(cap);
      fs.append(lab);
    });
  }
  renderCards();

  // ---------- 할부 ----------
  const inst = $('installment');
  const renderInst = () => {
    const m = Number(inst.value);
    $('inst-hint').textContent = m ? `매달 ${won.format(Math.ceil(total / m / 10) * 10)}원씩 ${m}개월` : `한 번에 ${won.format(total)}원`;
  };
  inst.addEventListener('change', renderInst);
  renderInst();
  $('hold-label').textContent = `길게 눌러 ${won.format(total)}원 결제하기`;
  $('agree').addEventListener('change', () => setError('agree', ''));

  // ---------- 검사 ----------
  function validate() {
    const errors = [];
    for (let i = 0; i < search.adults; i += 1) {
      for (const [k, label] of [['last', '영문 성'], ['first', '영문 이름']]) {
        const id = `${k}-${i}`;
        const v = $(id).value.trim();
        $(id).value = v.toUpperCase();
        setError(id, '');
        if (!v) errors.push([id, `탑승객 ${i + 1}의 ${label}을 적어 주세요.`]);
        else if (!NAME_RE.test(v)) errors.push([id, '영문 알파벳으로만 적어 주세요. 예: HONG']);
      }
    }
    setError('agree', '');
    if (!$('agree').checked) errors.push(['agree', '운송약관에 동의해야 결제할 수 있어요.']);
    errors.forEach(([id, msg]) => setError(id, msg));
    if (errors.length) {
      $('status').textContent = `고칠 곳이 ${errors.length}개 있어요.`;
      $(errors[0][0]).focus();
      return false;
    }
    $('status').textContent = '';
    renderCards();
    return true;
  }

  // ---------- 길게 눌러 결제 ----------
  const HOLD_MS = 1200;
  const btn = $('hold'), fill = btn.querySelector('.hold-fill');
  let holding = false, started = 0, frame = 0, viaGesture = false, done = false;

  function startHold() {
    if (done || holding) return;
    if (!validate()) return;
    holding = true;
    started = performance.now();
    btn.classList.add('is-holding');
    $('status').textContent = '계속 누르고 있어요…';
    const tick = (now) => {
      if (!holding) return;
      const p = Math.min((now - started) / HOLD_MS, 1);
      fill.style.transform = `scaleX(${p})`;
      if (p >= 1) { holding = false; pay(); return; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }
  function cancelHold() {
    if (!holding) return;
    holding = false;
    cancelAnimationFrame(frame);
    btn.classList.remove('is-holding');
    fill.style.transform = 'scaleX(0)';
    $('status').textContent = '끝까지 누르고 있어야 결제돼요.';
  }
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    viaGesture = true;
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* 캡처가 안 되는 환경이면 그냥 진행 */ }
    startHold();
  });
  ['pointerup', 'pointercancel'].forEach((t) => btn.addEventListener(t, cancelHold));
  btn.addEventListener('contextmenu', (e) => e.preventDefault()); // 길게 누를 때 휴대폰 메뉴가 뜨지 않게
  btn.addEventListener('keydown', (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (e.repeat) return;
    viaGesture = true;
    startHold();
  });
  btn.addEventListener('keyup', (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    cancelHold();
  });
  // 화면 읽기 프로그램 등 "누르고 있기"가 어려운 보조기기는 한 번 누르면 바로 결제
  btn.addEventListener('click', () => {
    if (viaGesture) { viaGesture = false; return; }
    if (!done && validate()) pay();
  });
  // 길게 누르기가 어려운 사람을 위한 대체 방법 (제스처만으로 결제하지 않게)
  $('tap-pay').addEventListener('click', () => { if (!done && validate()) { $('tap-pay').hidden = true; pay(); } });

  // ---------- 승인 연출 ----------
  const wait = (ms) => new Promise((r) => { setTimeout(r, reduceMotion ? Math.min(ms, 250) : ms); });
  async function pay() {
    done = true;
    $('status').textContent = '';
    btn.classList.remove('is-holding');
    btn.disabled = true;
    $('pay-form').querySelectorAll('input, select').forEach((n) => { n.disabled = true; });
    const card = CARDS.find((c) => c.id === cardId);
    const proc = $('process');
    const ol = $('process-steps');
    proc.hidden = false;
    proc.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    const step = (text) => { const li = h('li', {}, text); ol.append(li); return li; };

    step(`${card.name} 카드사에 연결하는 중…`);
    await wait(700);
    if (card.id === 'check') step('잔액 3,200원 확인… 이지만 가는척항공은 잔액을 보지 않아요.');
    else if (card.id === 'black') step('한도 확인 중… 한도 없음.');
    else step('한도 확인 중… 여유 있음.');
    await wait(800);
    step(`${won.format(total)}원 승인 요청…`);
    await wait(700);
    const ok = step('승인 완료');
    ok.className = 'ok';
    await wait(400);
    showReceipt(card);
  }

  function showReceipt(card) {
    const approval = String(crypto.getRandomValues(new Uint32Array(1))[0] % 100000000).padStart(8, '0');
    const m = Number(inst.value);
    const dl = $('receipt-rows');
    const row = (k, v) => { const d = h('div'); d.append(h('dt', {}, k), h('dd', {}, v)); dl.append(d); };
    row('승인번호', approval);
    row('카드', `${card.name} (${card.num}••••)`);
    row('할부', m ? `${m}개월 무이자` : '일시불');
    row('결제 요청 금액', `${won.format(total)}원`);
    $('pay-form').hidden = true;
    $('process').hidden = true;
    $('receipt').hidden = false;
    $('step-pay').classList.add('done');
    $('step-pay').querySelector('.n').textContent = '✓';
    $('step-pay').querySelector('.n').setAttribute('aria-hidden', 'true');
    $('step-pay').prepend(h('span', { class: 'sr-only' }, '완료: '));
    $('back-link').hidden = true; // 결제 뒤에는 좌석을 바꿀 수 없다
    $('step-pay').removeAttribute('aria-current');
    $('step-pass').setAttribute('aria-current', 'step');
    $('receipt').focus();

    // 아낀 돈 숫자가 올라가는 연출 (한 번만, 움직임 줄이기 설정이면 바로 표시)
    const saved = $('saved');
    if (reduceMotion) { saved.textContent = `${won.format(total)}원`; } else {
      $('reveal').classList.add('play');
      const t0 = performance.now();
      const run = (now) => {
        const p = Math.min((now - t0) / 1100, 1);
        saved.textContent = `${won.format(Math.round(total * (1 - (1 - p) ** 3) / 1000) * 1000)}원`;
        if (p < 1) requestAnimationFrame(run); else saved.textContent = `${won.format(total)}원`;
      };
      requestAnimationFrame(run);
    }

    // P5 탑승권에 쓸 정보: 이 탭에서만 보관(sessionStorage), 서버로 보내지 않음
    const names = [];
    for (let i = 0; i < search.adults; i += 1) names.push({ last: $(`last-${i}`).value.trim().toUpperCase(), first: $(`first-${i}`).value.trim().toUpperCase() });
    try {
      sessionStorage.setItem('gc-booking', JSON.stringify({ query: window.location.search, names, card: card.id, approval, total, at: Date.now() }));
    } catch (e) { /* 저장이 막힌 브라우저에서는 그냥 넘어간다 */ }
  }

  // P5로 이동. 이름은 주소에 넣지 않는다(이 탭의 sessionStorage에만 있음).
  $('to-pass').addEventListener('click', () => {
    $('pass-status').textContent = '탑승권을 발급하는 중…';
    window.location.assign(`pass.html${window.location.search}`);
  });

  document.title = `가는척항공 | ${cityName(search.from)} → ${cityName(search.to)} 결제`;
  $('app').hidden = false;
})();
