// 가는척항공 P2: 항공편 목록
// 보안 원칙
// - 검색 조건은 주소창에서 오지만 GC.parseSearch가 정해진 목록·형식으로 검증한 값만 쓴다.
// - 화면에는 textContent로만 넣는다(innerHTML 없음). 서버 통신 없음.
'use strict';

(() => {
  const GC = window.GC;
  const { h } = GC;
  const $ = (id) => document.getElementById(id);
  const won = new Intl.NumberFormat('ko-KR');
  const compact0 = new Intl.NumberFormat('ko-KR', { notation: 'compact', maximumFractionDigits: 0 });
  const compact1 = new Intl.NumberFormat('ko-KR', { notation: 'compact', maximumFractionDigits: 1 });
  const compact = (n) => (n < 1000000 ? compact1 : compact0).format(n); // 5.4만, 113만
  const shortDay = new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short' });

  const search = GC.parseSearch(window.location.search);
  if (!search.ok) {
    $('invalid-reason').textContent = search.reason;
    $('invalid').hidden = false;
    return;
  }

  // 항공편 계산은 flightdata.js (P3와 공유)
  const flightsFor = (from, to, date, dir) => window.GC_FLIGHTS.flightsFor(from, to, date, dir, GC.CABINS[search.cabin].mult);

  // ---------- 상태 (URL에 담아 새로고침해도 유지) ----------
  const round = search.trip === 'round';
  const S = { leg: 'out', sort: 'price', depart: search.depart, ret: search.ret, out: null, back: null };
  const legInfo = (leg) => (leg === 'out'
    ? { from: search.from, to: search.to, date: S.depart, name: '가는 편' }
    : { from: search.to, to: search.from, date: S.ret, name: '오는 편' });
  const flightsOf = (leg) => { const l = legInfo(leg); return flightsFor(l.from, l.to, l.date, leg); };
  const findFlight = (leg) => flightsOf(leg).find((f) => f.no === S[leg]) || null;

  (() => { // 주소창의 정렬·선택값 복원 (목록에 있는 값만)
    const p = new URLSearchParams(window.location.search);
    if (['price', 'duration', 'time'].includes(p.get('sort'))) S.sort = p.get('sort');
    const out = p.get('out');
    if (out && flightsOf('out').some((f) => f.no === out)) S.out = out;
    const back = p.get('back');
    if (round && back && flightsOf('back').some((f) => f.no === back)) S.back = back;
    if (round && S.out && !S.back) S.leg = 'back';
  })();

  function currentSearch() { return { ...search, depart: S.depart, ret: S.ret }; }
  function syncUrl() {
    const p = new URLSearchParams(GC.searchQuery(currentSearch()));
    p.set('sort', S.sort);
    if (S.out) p.set('out', S.out);
    if (round && S.back) p.set('back', S.back);
    window.history.replaceState(null, '', `?${p.toString()}`);
  }

  const cityOf = (code) => GC.airportByCode.get(code).city;
  const cityName = (code) => GC.ORIGIN_NAME[code] || cityOf(code);

  // ---------- 요약 ----------
  function renderSummary() {
    const t = $('summary-title');
    t.replaceChildren();
    t.append(h('span', { class: 'sr-only' }, `${cityName(search.from)}에서 ${cityName(search.to)}, ${round ? '왕복' : '편도'}`));
    const vis = h('span', { 'aria-hidden': 'true', class: 'sum-vis' });
    vis.append(h('span', { class: 'code', translate: 'no' }, search.from), h('span', { class: 'city' }, cityName(search.from)));
    vis.append(h('span', { class: 'arrow' }, round ? '⇄' : '→'));
    vis.append(h('span', { class: 'code', translate: 'no' }, search.to), h('span', { class: 'city' }, cityName(search.to)));
    t.append(vis);
    const when = round ? `${GC.dateLabel(S.depart)} ~ ${GC.dateLabel(S.ret)}` : `${GC.dateLabel(S.depart)} 출발`;
    $('sum-meta').textContent = `${when}, 성인 ${search.adults}명, ${GC.CABINS[search.cabin].name}`;
    $('change').href = `./?${GC.searchQuery(currentSearch())}`;
  }

  // ---------- 여정 탭 (왕복일 때만) ----------
  function renderLegs() {
    const ol = $('legs');
    ol.hidden = !round;
    if (!round) return;
    ol.replaceChildren();
    ['out', 'back'].forEach((leg) => {
      const l = legInfo(leg);
      const f = findFlight(leg);
      const b = h('button', { type: 'button', class: 'leg', 'aria-pressed': String(S.leg === leg) });
      b.append(h('span', { class: 'leg-name' }, l.name));
      b.append(h('span', { class: 'leg-route', translate: 'no' }, `${l.from} → ${l.to}`));
      b.append(h('span', { class: 'leg-pick' }, f ? `${f.no.replace('GC', 'GC ')}, ${f.dep} 출발` : `${GC.dateLabel(l.date)}, 고르는 중`));
      b.addEventListener('click', () => { S.leg = leg; renderAll(); $('list-title').focus(); });
      const li = h('li');
      li.append(b);
      ol.append(li);
    });
  }

  // ---------- 날짜별 최저가 ----------
  function renderDates() {
    const l = legInfo(S.leg);
    const box = $('datestrip');
    box.replaceChildren();
    const min = S.leg === 'out' ? GC.today() : S.depart;
    const max = S.leg === 'out' && round ? S.ret : GC.addDays(GC.today(), 365);
    for (let i = -3; i <= 3; i += 1) {
      const d = GC.addDays(l.date, i);
      const ok = d >= min && d <= max;
      const b = h('button', { type: 'button', class: 'day', 'aria-pressed': String(d === l.date) });
      b.append(h('span', { class: 'day-date' }, shortDay.format(GC.parseYmd(d))));
      if (ok) {
        const low = Math.min(...flightsFor(l.from, l.to, d, S.leg).map((f) => f.per));
        b.append(h('span', { class: 'day-price' }, `${compact(low)}원`));
        b.addEventListener('click', () => {
          if (S.leg === 'out') S.depart = d; else S.ret = d;
          S[S.leg] = null; // 날짜가 바뀌면 그 여정의 선택은 비운다
          syncUrl(); renderAll();
        });
      } else {
        b.disabled = true;
        b.append(h('span', { class: 'day-price' }, '선택 불가'));
      }
      box.append(b);
    }
  }

  // ---------- 항공편 목록 ----------
  const SORTERS = {
    price: (a, b) => a.per - b.per || a.slot - b.slot,
    duration: (a, b) => a.dur - b.dur || a.per - b.per,
    time: (a, b) => a.slot - b.slot,
  };
  function renderList() {
    const l = legInfo(S.leg);
    $('list-title').textContent = `${l.name}: ${cityName(l.from)} → ${cityName(l.to)}, ${GC.dateLabel(l.date)}`;
    $('flights-legend').textContent = `${l.name} 항공편`;
    const list = flightsOf(S.leg).sort(SORTERS[S.sort]);
    const other = round ? findFlight(S.leg === 'out' ? 'back' : 'out') : null;
    $('fare-note').textContent = other
      ? `운임은 성인 1명 기준이에요. 왕복 합계는 이미 고른 ${legInfo(S.leg === 'out' ? 'back' : 'out').name}(${other.no.replace('GC', 'GC ')})과 더한 금액이에요. 세금과 유류할증료는 결제 단계에서 더해져요.`
      : '카드의 운임은 편도, 성인 1명 기준이에요. 세금과 유류할증료는 결제 단계에서 더해져요.';
    $('count').textContent = `항공편 ${list.length}개, 모두 직항이에요.`;
    const ul = $('flights');
    ul.replaceChildren();
    list.forEach((f) => {
      const li = h('li');
      const lab = h('label', { class: 'flight' });
      const input = h('input', { type: 'radio', name: 'flight', value: f.no, class: 'sr-only' });
      input.checked = S[S.leg] === f.no;
      input.addEventListener('change', () => pick(f.no));
      lab.append(input);

      const times = h('span', { class: 'f-times', translate: 'no' });
      times.append(h('span', { class: 't' }, f.dep), h('span', { class: 'ap' }, l.from));
      times.append(h('span', { class: 'line', 'aria-hidden': 'true' }));
      const arr = h('span', { class: 't' }, f.arr);
      if (f.dayDiff) {
        arr.append(h('span', { class: 'plus', 'aria-hidden': 'true' }, f.dayDiff > 0 ? `+${f.dayDiff}` : `${f.dayDiff}`));
        arr.append(h('span', { class: 'sr-only' }, f.dayDiff > 0 ? `(현지 날짜로 ${f.dayDiff}일 뒤 도착)` : '(현지 날짜로 하루 전 도착)'));
      }
      times.append(arr, h('span', { class: 'ap' }, l.to));
      lab.append(times);

      const sub = h('span', { class: 'f-sub' });
      sub.append(h('span', {}, `직항 ${GC.fmtDuration(f.dur)}`), h('span', { translate: 'no' }, f.no.replace('GC', 'GC ')), h('span', { translate: 'no' }, f.aircraft));
      lab.append(sub);

      const side = h('span', { class: 'f-side' });
      const price = h('span', { class: 'f-price' });
      price.append(h('span', { class: 'f-kind' }, '편도'), document.createTextNode(`${won.format(f.per)}원`));
      side.append(price);
      // 왕복: 다른 여정을 이미 골랐으면 이 편과 합친 왕복 금액(1인)도 보여 준다
      if (other) side.append(h('span', { class: 'f-round' }, `왕복 합계 ${won.format(other.per + f.per)}원`));
      const tags = h('span', { class: 'f-tags' });
      if (f.deal) tags.append(h('span', { class: 'tag-deal' }, '특가'));
      if (f.seats <= 4) tags.append(h('span', { class: 'tag-seats' }, `남은 좌석 ${f.seats}`));
      side.append(tags);
      lab.append(side);

      li.append(lab);
      ul.append(li);
    });
  }

  function pick(no) {
    S[S.leg] = no;
    $('status').textContent = '';
    syncUrl();
    if (round && S.leg === 'out' && !S.back) { // 가는 편을 고르면 오는 편으로 넘어간다
      S.leg = 'back';
      renderAll();
      $('list-title').focus();
      return;
    }
    renderLegs(); renderCheckout();
  }

  // ---------- 아래 결제 바 ----------
  function renderCheckout() {
    $('checkout').hidden = false;
    const dl = $('picked');
    dl.replaceChildren();
    const legs = round ? ['out', 'back'] : ['out'];
    let total = 0;
    legs.forEach((leg) => {
      const f = findFlight(leg);
      const row = h('div');
      row.append(h('dt', {}, legInfo(leg).name));
      row.append(h('dd', {}, f ? `${f.no.replace('GC', 'GC ')}  ${f.dep} → ${f.arr}` : '고르는 중'));
      dl.append(row);
      if (f) total += f.per;
    });
    const done = legs.filter((leg) => S[leg]).length;
    $('total-label').textContent = round && done < 2
      ? `고른 편까지 운임 (${done ? legInfo(S.out ? 'out' : 'back').name + '만' : '아직 없음'}, 성인 ${search.adults}명)`
      : `총 운임 (${round ? '왕복' : '편도'}, 성인 ${search.adults}명)`;
    $('total').textContent = `${won.format(total * search.adults)}원`;
  }

  $('next').addEventListener('click', () => {
    const missing = (round ? ['out', 'back'] : ['out']).find((leg) => !S[leg]);
    if (missing) {
      S.leg = missing;
      renderAll();
      $('status').textContent = `${legInfo(missing).name}을 골라 주세요.`;
      $('list-title').focus();
      return;
    }
    // P3로 이동. 주소에는 검증된 검색 조건과 고른 편명만 담긴다.
    syncUrl();
    $('status').textContent = '좌석 배치도를 여는 중…';
    window.location.assign(`seats.html${window.location.search}`);
  });

  document.querySelectorAll('input[name="sort"]').forEach((r) => {
    r.checked = r.value === S.sort;
    r.addEventListener('change', () => { S.sort = r.value; syncUrl(); renderList(); });
  });

  function renderAll() { renderSummary(); renderLegs(); renderDates(); renderList(); renderCheckout(); }

  document.title = `가는척항공 | ${cityName(search.from)} → ${cityName(search.to)} 항공편`;
  $('app').hidden = false;
  renderAll();
  syncUrl();
})();
