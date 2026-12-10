// 가는척항공 P3: 좌석 선택
// 보안 원칙
// - 주소창의 검색 조건·편명·좌석 번호는 모두 검증한 뒤에만 쓴다(목록에 있는 값, 정해진 형식만).
// - 화면에는 textContent로만 넣는다(innerHTML 없음). 서버 통신 없음.
'use strict';

(() => {
  const GC = window.GC, GF = window.GC_FLIGHTS;
  const { h } = GC;
  const $ = (id) => document.getElementById(id);
  const won = new Intl.NumberFormat('ko-KR');
  const fmtNo = (no) => no.replace('GC', 'GC ');

  function fail(title, reason, href, linkText) {
    $('invalid-title').textContent = title;
    $('invalid-reason').textContent = reason;
    $('invalid-link').href = href;
    $('invalid-link').textContent = linkText;
    $('invalid').hidden = false;
  }

  const search = GC.parseSearch(window.location.search);
  if (!search.ok) { fail('검색 조건을 다시 골라 주세요', search.reason, './', '처음 화면에서 다시 검색하기'); return; }
  const params = new URLSearchParams(window.location.search);
  const round = search.trip === 'round';
  const LEGS = round ? ['out', 'back'] : ['out'];
  const flightsQuery = GC.searchQuery(search);

  // ---------- 고른 항공편 확인 (P2와 같은 계산으로 다시 만들어 대조) ----------
  const legInfo = (leg) => (leg === 'out'
    ? { from: search.from, to: search.to, date: search.depart, name: '가는 편' }
    : { from: search.to, to: search.from, date: search.ret, name: '오는 편' });
  const L = {};
  for (const leg of LEGS) {
    const info = legInfo(leg);
    const no = params.get(leg);
    const f = no ? GF.flightsFor(info.from, info.to, info.date, leg, 1).find((x) => x.no === no) : null;
    if (!f) {
      const back = new URLSearchParams(flightsQuery);
      if (leg === 'back' && L.out) back.set('out', L.out.f.no);
      fail('항공편을 먼저 골라 주세요', `${info.name} 항공편이 정해지지 않았어요. 항공편 목록에서 골라 주세요.`, `flights.html?${back}`, '항공편 고르러 가기');
      return;
    }
    L[leg] = { ...info, f, layout: GF.layoutFor(f.aircraft, `${f.no}@${info.date}`) };
  }


  // ---------- 상태 ----------
  const S = { leg: 'out', pax: 0, seats: {} };
  for (const leg of LEGS) {
    S.seats[leg] = Array(search.adults).fill(null);
    // 주소창 복원: "23A,23B" 또는 빈자리는 "-". 형식·존재·예약 여부·중복을 모두 확인.
    const raw = (params.get(leg === 'out' ? 'so' : 'sb') || '').split(',').slice(0, search.adults);
    raw.forEach((id, i) => {
      const s = /^\d{1,2}[A-K]$/.test(id) ? L[leg].layout.seats.get(id) : null;
      if (s && !s.taken && !S.seats[leg].includes(id)) S.seats[leg][i] = id;
    });
  }
  const firstEmpty = (leg) => S.seats[leg].findIndex((x) => !x);
  const legDone = (leg) => firstEmpty(leg) === -1;
  if (round && legDone('out') && !legDone('back')) S.leg = 'back';
  S.pax = Math.max(0, firstEmpty(S.leg));

  function syncUrl() {
    const p = new URLSearchParams(flightsQuery);
    for (const leg of LEGS) p.set(leg, L[leg].f.no);
    for (const leg of LEGS) {
      if (S.seats[leg].some(Boolean)) p.set(leg === 'out' ? 'so' : 'sb', S.seats[leg].map((x) => x || '-').join(','));
    }
    window.history.replaceState(null, '', `?${p}`);
  }

  // 업그레이드: 이코노미로 검색했는데 비즈니스석을 고르면 1인당 운임 차액이 붙는다. (0원 공개는 P4 결제 뒤)
  const upgradePer = (leg) => GF.fare(L[leg].f.raw, 3) - GF.fare(L[leg].f.raw, 1);

  // 좌석 하나의 추가 요금(1인): 이코노미로 샀을 때 비즈니스는 업그레이드 차액, 이코노미는 좌석 지정 요금
  function seatPrice(leg, s) {
    if (search.cabin !== 'economy') return 0;
    return s.tier === 'biz' ? upgradePer(leg) : GF.seatFee(s.tier, L[leg].from, L[leg].to);
  }
  const priceText = (n) => (n ? `+${won.format(n)}원` : '무료');
  function seatSummary(leg, s) {
    const name = s.tier === 'biz' && search.cabin === 'economy' ? '비즈니스 업그레이드' : GF.SEAT_TIER_NAME[s.tier];
    return search.cabin === 'economy' ? `${name} ${priceText(seatPrice(leg, s))}` : name;
  }

  const cityName = (code) => GC.ORIGIN_NAME[code] || GC.airportByCode.get(code).city;

  // ---------- 요약 ----------
  function renderSummary() {
    const t = $('summary-title');
    t.replaceChildren();
    t.append(h('span', { class: 'sr-only' }, `${cityName(search.from)}에서 ${cityName(search.to)}, ${round ? '왕복' : '편도'} 좌석 선택`));
    const vis = h('span', { 'aria-hidden': 'true', class: 'sum-vis' });
    vis.append(h('span', { class: 'code', translate: 'no' }, search.from), h('span', { class: 'city' }, cityName(search.from)));
    vis.append(h('span', { class: 'arrow' }, round ? '⇄' : '→'));
    vis.append(h('span', { class: 'code', translate: 'no' }, search.to), h('span', { class: 'city' }, cityName(search.to)));
    t.append(vis);
    $('sum-meta').textContent = LEGS.map((leg) => `${L[leg].name} ${fmtNo(L[leg].f.no)} ${GC.dateLabel(L[leg].date)} ${L[leg].f.dep}, ${L[leg].f.aircraft}`).join(' / ')
      + `, 성인 ${search.adults}명`;
    const back = new URLSearchParams(flightsQuery);
    for (const leg of LEGS) back.set(leg, L[leg].f.no);
    $('back-link').href = `flights.html?${back}`;
  }

  // ---------- 여정 탭 ----------
  function renderLegs() {
    const ol = $('legs');
    ol.hidden = !round;
    if (!round) return;
    ol.replaceChildren();
    for (const leg of LEGS) {
      const b = h('button', { type: 'button', class: 'leg', 'aria-pressed': String(S.leg === leg) });
      b.append(h('span', { class: 'leg-name' }, L[leg].name));
      b.append(h('span', { class: 'leg-route', translate: 'no' }, `${L[leg].from} → ${L[leg].to}  ${fmtNo(L[leg].f.no)}`));
      const chosen = S.seats[leg].filter(Boolean);
      b.append(h('span', { class: 'leg-pick' }, legDone(leg) ? `좌석 ${chosen.join(', ')}` : `좌석 ${chosen.length}/${search.adults} 고름`));
      b.addEventListener('click', () => { S.leg = leg; S.pax = Math.max(0, firstEmpty(leg)); renderAll(); $('map-title').focus(); });
      const li = h('li');
      li.append(b);
      ol.append(li);
    }
  }

  // ---------- 탑승객 탭 ----------
  function renderPax() {
    const ul = $('pax-tabs');
    ul.replaceChildren();
    S.seats[S.leg].forEach((id, i) => {
      const b = h('button', { type: 'button', class: 'pax-tab', 'aria-pressed': String(S.pax === i) });
      b.append(h('span', { class: 'pax-name' }, `탑승객 ${i + 1}`));
      b.append(h('span', { class: 'pax-seat', translate: 'no' }, id || '자리 미정'));
      b.addEventListener('click', () => { S.pax = i; renderPax(); renderMap(); });
      const li = h('li');
      li.append(b);
      ul.append(li);
    });
    $('pax-tabs').parentElement.hidden = search.adults === 1;
  }

  // ---------- 좌석 배치도 ----------
  let focusId = null;
  function seatLabel(s, owner) {
    const parts = [`${s.id}`, s.pos, s.cabinName];
    if (s.exit) parts.push('다리 공간 넓음');
    if (!s.taken) parts.push(seatSummary(S.leg, s));
    if (s.taken) parts.push('예약됨');
    else if (owner === S.pax) parts.push(`탑승객 ${owner + 1}의 자리, 다시 누르면 취소`);
    else if (owner >= 0) parts.push(`탑승객 ${owner + 1}의 자리`);
    else parts.push('선택 가능');
    return parts.join(', ');
  }

  function renderLegend() {
    const eco = search.cabin === 'economy';
    const f = (tier) => GF.seatFee(tier, L[S.leg].from, L[S.leg].to);
    $('lg-std').textContent = eco ? '일반석 무료' : '선택 가능';
    $('lg-front').parentElement.hidden = !eco;
    $('lg-front').textContent = `앞쪽 선호 좌석 +${won.format(f('front'))}원`;
    $('lg-extra').textContent = eco ? `비상구 좌석 +${won.format(f('extra'))}원, 다리 공간 넓음` : '비상구 앞, 다리 공간 넓음';
  }
  const peek = (b) => {
    const s = b && L[S.leg].layout.seats.get(b.dataset.id);
    if (!s) return;
    $('seat-peek').textContent = s.taken ? `${s.id} 예약된 자리` : `${s.id} ${s.pos}, ${seatSummary(S.leg, s)}`;
  };
  $('fuselage').addEventListener('mouseover', (e) => peek(e.target.closest('button.seat')));
  $('fuselage').addEventListener('focusin', (e) => peek(e.target.closest('button.seat')));

  function renderMap() {
    renderLegend();
    const leg = L[S.leg];
    $('map-title').textContent = `${leg.name} ${fmtNo(leg.f.no)} 좌석 배치도, ${leg.f.aircraft}`;
    const note = $('cabin-note');
    note.hidden = search.cabin !== 'first';
    note.textContent = '이 항공기에는 퍼스트석이 없어요. 비즈니스석을 고르면 같은 운임으로 안내해요.';

    const box = $('fuselage');
    const hadFocus = box.contains(document.activeElement);
    box.replaceChildren();
    const mine = S.seats[S.leg];
    const ownerOf = (id) => mine.indexOf(id);
    if (!focusId || !leg.layout.seats.has(focusId)) {
      focusId = mine[S.pax] || [...leg.layout.seats.values()].find((s) => !s.taken).id;
    }

    for (const c of leg.layout.cabins) {
      const sec = h('div', { class: `cabin cabin-${c.key}${leg.layout.wide ? ' wide' : ''}` });
      const title = h('p', { class: 'cabin-title' }, c.name);
      if (c.key === 'biz' && search.cabin === 'economy') title.append(h('span', { class: 'cabin-badge' }, `업그레이드 1인 +${won.format(upgradePer(S.leg))}원`));
      sec.append(title);
      const grid = h('div', { class: 'cabin-grid' });
      grid.style.gridTemplateColumns = ['var(--label)', ...c.cols.map((x) => (x === '|' ? 'var(--aisle)' : 'var(--seat)'))].join(' ');
      // 열 머리글
      grid.append(h('span', { class: 'col-head', 'aria-hidden': 'true' }));
      c.cols.forEach((x) => grid.append(h('span', { class: 'col-head', 'aria-hidden': 'true' }, x === '|' ? '' : x)));
      for (const r of c.rows) {
        const exit = leg.layout.seats.get(`${r}${c.cols[0]}`).exit;
        if (exit) grid.append(h('span', { class: 'exit-line', 'aria-hidden': 'true' }, '비상구'));
        grid.append(h('span', { class: 'row-label', 'aria-hidden': 'true' }, String(r)));
        c.cols.forEach((x) => {
          if (x === '|') { grid.append(h('span', { class: 'aisle', 'aria-hidden': 'true' })); return; }
          const s = leg.layout.seats.get(`${r}${x}`);
          const owner = ownerOf(s.id);
          const cls = ['seat', s.cabin === 'biz' ? 'biz' : '', s.exit ? 'exit' : '', s.tier === 'front' && search.cabin === 'economy' ? 'front' : '', s.taken ? 'taken' : '', owner === S.pax ? 'mine' : owner >= 0 ? 'other' : ''].filter(Boolean).join(' ');
          const b = h('button', { type: 'button', class: cls, 'data-id': s.id, 'aria-label': seatLabel(s, owner), tabindex: s.id === focusId ? '0' : '-1' });
          if (s.taken) b.setAttribute('aria-disabled', 'true');
          if (owner >= 0) { b.setAttribute('aria-pressed', 'true'); b.textContent = String(owner + 1); } else b.setAttribute('aria-pressed', 'false');
          grid.append(b);
        });
      }
      sec.append(grid);
      box.append(sec);
    }
    if (hadFocus) box.querySelector(`[data-id="${focusId}"]`)?.focus();
  }

  // 좌석 누르기
  $('fuselage').addEventListener('click', (e) => {
    const b = e.target.closest('button.seat');
    if (!b) return;
    const s = L[S.leg].layout.seats.get(b.dataset.id);
    focusId = s.id;
    const mine = S.seats[S.leg];
    const owner = mine.indexOf(s.id);
    const live = $('seat-live');
    if (s.taken) { live.textContent = `${s.id}는 이미 예약된 자리예요. 다른 자리를 골라 주세요.`; return; }
    if (owner >= 0 && owner !== S.pax) { live.textContent = `${s.id}는 탑승객 ${owner + 1}의 자리예요. 위에서 탑승객 ${owner + 1}을 누르면 바꿀 수 있어요.`; return; }
    if (owner === S.pax) {
      mine[S.pax] = null;
      live.textContent = `탑승객 ${S.pax + 1}의 ${s.id} 선택을 취소했어요.`;
    } else {
      mine[S.pax] = s.id;
      const fee = seatPrice(S.leg, s);
      const up = search.cabin !== 'economy' ? '' : fee ? ` ${seatSummary(S.leg, s).replace(/ \+.*$/, '')} 요금 ${won.format(fee)}원이 더해져요.` : ' 추가 요금이 없는 자리예요.';
      live.textContent = `탑승객 ${S.pax + 1}: ${s.id} ${s.pos}, ${s.cabinName}.${up}`;
      const next = firstEmpty(S.leg);
      if (next >= 0) S.pax = next; // 다음 탑승객으로
    }
    $('status').textContent = '';
    syncUrl();
    renderLegs(); renderPax(); renderMap(); renderCheckout();
  });

  // 화살표 키로 좌석 사이 움직이기 (좌석이 많아 Tab으로 하나씩 거치지 않게)
  $('fuselage').addEventListener('keydown', (e) => {
    const dirs = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    if (!dirs[e.key] && e.key !== 'Home' && e.key !== 'End') return;
    const b = e.target.closest('button.seat');
    if (!b) return;
    e.preventDefault();
    const rows = L[S.leg].layout.rows;
    let ri = rows.findIndex((row) => row.some((s) => s.id === b.dataset.id));
    let ci = rows[ri].findIndex((s) => s.id === b.dataset.id);
    if (e.key === 'Home') ci = 0;
    else if (e.key === 'End') ci = rows[ri].length - 1;
    else {
      const [dr, dc] = dirs[e.key];
      if (dc) ci = Math.min(Math.max(ci + dc, 0), rows[ri].length - 1);
      if (dr) {
        const col = rows[ri][ci].col;
        const nri = Math.min(Math.max(ri + dr, 0), rows.length - 1);
        if (nri !== ri) { // 같은 열 글자가 있으면 그 자리, 없으면 비슷한 위치
          const same = rows[nri].findIndex((s) => s.col === col);
          ci = same >= 0 ? same : Math.round((ci / Math.max(rows[ri].length - 1, 1)) * (rows[nri].length - 1));
          ri = nri;
        }
      }
    }
    const target = $('fuselage').querySelector(`[data-id="${rows[ri][ci].id}"]`);
    b.tabIndex = -1;
    target.tabIndex = 0;
    focusId = rows[ri][ci].id;
    target.focus();
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  // 빈자리 알아서 고르기: 일행이 한 줄에 붙어 앉을 수 있는 자리를 찾는다
  $('auto').addEventListener('click', () => {
    const lay = L[S.leg].layout;
    const mine = S.seats[S.leg];
    const need = mine.filter((x) => !x).length;
    const live = $('seat-live');
    if (!need) { live.textContent = '모든 탑승객의 자리가 이미 정해졌어요. 바꾸려면 좌석을 다시 눌러 주세요.'; return; }
    const prefer = search.cabin === 'economy' ? 'eco' : 'biz';
    const free = (s) => !s.taken && !mine.includes(s.id);
    const freeNoFee = (s) => free(s) && (prefer === 'biz' || s.tier === 'std'); // 실제 항공사처럼 자동 배정은 무료 일반석부터
    let picks = null;
    const rows = lay.rows.filter((row) => row[0].cabin === prefer);
    const cols = lay.cabins.find((x) => x.key === prefer).cols;
    const blocks = cols.join('').split('|').map((blk) => [...blk]);
    const together = (ok) => { // 복도를 건너지 않고 붙은 자리
      for (const row of rows) {
        for (const blk of blocks) {
          const seq = blk.map((col) => row.find((s) => s.col === col));
          for (let i = 0; i + need <= seq.length; i += 1) { const run = seq.slice(i, i + need); if (run.every(ok)) return run; }
        }
      }
      return null;
    };
    const sameRow = (ok) => { for (const row of rows) { const f = row.filter(ok); if (f.length >= need) return f.slice(0, need); } return null; };
    picks = together(freeNoFee) || sameRow(freeNoFee) || together(free) || sameRow(free);
    if (!picks) picks = [...lay.seats.values()].filter(free).slice(0, need); // 마지막: 어디든
    picks.forEach((s) => { mine[mine.indexOf(null)] = s.id; });
    focusId = picks[0].id;
    S.pax = Math.max(0, firstEmpty(S.leg));
    live.textContent = `${picks.map((s) => s.id).join(', ')} 자리를 골랐어요.`;
    syncUrl();
    renderLegs(); renderPax(); renderMap(); renderCheckout();
  });

  // ---------- 아래 결제 바 ----------
  function renderCheckout() {
    $('checkout').hidden = false;
    const dl = $('picked');
    dl.replaceChildren();
    let was = 0;
    const counts = {};
    for (const leg of LEGS) {
      const row = h('div');
      row.append(h('dt', {}, L[leg].name));
      const chosen = S.seats[leg].filter(Boolean);
      row.append(h('dd', {}, legDone(leg) ? chosen.join(', ') : `${chosen.length}/${search.adults} 고름`));
      dl.append(row);
      for (const id of chosen) {
        const s = L[leg].layout.seats.get(id);
        const fee = seatPrice(leg, s);
        if (fee) { was += fee; counts[s.tier] = (counts[s.tier] || 0) + 1; }
      }
    }
    $('upgrade').textContent = `${won.format(was)}원`;
    const names = { biz: '비즈니스', extra: '비상구', front: '선호 좌석' };
    $('was').textContent = Object.entries(counts).map(([t, n]) => `${names[t]} ${n}석`).join(', ');
  }

  $('next').addEventListener('click', () => {
    const missing = LEGS.find((leg) => !legDone(leg));
    if (missing) {
      S.leg = missing;
      S.pax = firstEmpty(missing);
      renderAll();
      $('status').textContent = `${L[missing].name} 탑승객 ${S.pax + 1}의 자리를 골라 주세요.`;
      $('map-title').focus();
      return;
    }
    // P4로 이동. 주소에는 검증된 검색 조건·편명·좌석 번호만 담긴다.
    syncUrl();
    $('status').textContent = '결제 화면으로 가는 중…';
    window.location.assign(`pay.html${window.location.search}`);
  });

  function renderAll() { renderSummary(); renderLegs(); renderPax(); renderMap(); renderCheckout(); }

  document.title = `가는척항공 | ${cityName(search.from)} → ${cityName(search.to)} 좌석 선택`;
  $('app').hidden = false;
  renderAll();
  syncUrl();
})();
