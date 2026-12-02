/* Token Radar — the page draws window.RADAR. Nothing here fetches anything: the numbers arrive in
   data.js, and every sentence on the page is composed here from those numbers. */

const RADAR = window.RADAR;
const $ = (id) => document.getElementById(id);

const CATEGORY_INK = [
  '#f2b73c', '#46d6a0', '#5aa9f0', '#c79bf0', '#e4695f',
  '#8fd14f', '#f08fb0', '#6fd6d0', '#d0b46f', '#8a9bf0',
];

const PART_LABEL = ['体量', '动能', '新鲜度', '链质量', '类目信心', '链广度'];

function money(value) {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

function pct(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '<span class="chg flat">—</span>';
  const cls = value > 0.05 ? 'up' : value < -0.05 ? 'down' : 'flat';
  return `<span class="chg ${cls}">${value > 0 ? '+' : ''}${value.toFixed(1)}%</span>`;
}

function tenure(days) {
  if (days === null || days === undefined) return '—';
  if (days < 90) return `${days} 天`;
  if (days < 730) return `${(days / 30).toFixed(0)} 个月`;
  return `${(days / 365).toFixed(1)} 年`;
}

/* ── sentences the page writes itself ──────────────────── */

function thesis(row) {
  const said = [];
  if (row.tvl >= 1e9) said.push('十亿美元级的 TVL 却还没有代币');
  else if (row.tvl >= 1e8) said.push('TVL 过亿而尚无代币');
  else said.push('TVL 仍在千万级，属于早期切口');
  if (row.chg !== null && row.chg > 5) said.push('7 日 TVL 在涨，资金先于公告进场');
  else if (row.chg !== null && row.chg < -5) said.push('7 日 TVL 在退，等它稳住再看');
  if (row.age !== null && row.age < 365) said.push('上线不到一年，估值窗口未被充分定价');
  if (row.chain.length >= 4) said.push(`${row.chain.length} 条链都有量，叙事不依赖单链`);
  if (row.mult >= 1) said.push(`按同类中位倍数算出来 ${row.mult.toFixed(2)}×，高于 1 说明每美元 TVL 买到的市值超过本金`);
  else said.push(`同类只给到 ${row.mult.toFixed(2)}×：这个类目的 TVL 本身不被市场当成稀缺品`);
  return `${said.join('；')}。`;
}

function steps(row) {
  const chain = row.chain[0] ?? 'Ethereum';
  const size = row.val >= 1e9 ? '主力仓' : row.val >= 1e8 ? '标准仓' : '试仓';
  return [
    `在 ${chain} 上把核心动作做一遍（存款、交易或提供流动性），${size}，成本主要是 gas。`,
    '留一份链上记录：一笔跨月重复动作加一笔跨链动作，用来证明不是一次性地址。',
    '只在官方公告或治理论坛出现代币讨论后再加仓，此前不再投入第二笔资金。',
  ];
}

function marketMedian() {
  const medians = RADAR.comps.map((c) => c.med).sort((a, b) => a - b);
  return medians.length === 0 ? 1 : medians[Math.floor(medians.length / 2)];
}

function categoryInk(category, fallback) {
  const at = RADAR.comps.findIndex((c) => c.cat === category);
  return CATEGORY_INK[(at >= 0 ? at : fallback) % CATEGORY_INK.length];
}

/* ── header ────────────────────────────────────────────── */

function paintHeader() {
  $('as-of').textContent = RADAR.as_of;
  $('model-version').textContent = RADAR.model_version;
  const kpis = [
    { label: '候选协议', value: String(RADAR.candidate_size), sub: `${RADAR.board_size} 个进看板、${RADAR.live_size} 个已发币作参照`, cls: '' },
    { label: '上市前 TVL', value: money(RADAR.totals.pre_token_tvl_usd), sub: `看板合计隐含 ${money(RADAR.totals.implied_value_usd)}`, cls: 'hot' },
    { label: '池内 TVL', value: money(RADAR.totals.watchlist_tvl_usd), sub: `${RADAR.watchlist_size} 个 slug 过了 ${money(RADAR.floor_usd)} 门槛`, cls: '' },
    { label: '7 日方向', value: `${RADAR.totals.rising}↑ / ${RADAR.totals.falling}↓`, sub: '资金先于公告进场时，这一列先动', cls: 'cool' },
  ];
  $('kpis').innerHTML = kpis
    .map(
      (k) => `<div class="kpi ${k.cls}">
        <div class="label">${k.label}</div>
        <div class="value">${k.value}</div>
        <div class="sub">${k.sub}</div>
      </div>`,
    )
    .join('');
}

/* ── scatter ───────────────────────────────────────────── */

const plotted = [];

function paintScatter() {
  const canvas = $('scatter');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth || 1280;
  const height = 460;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const pad = { top: 26, right: 26, bottom: 46, left: 74 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const points = RADAR.rows.filter((row) => row.tvl > 0 && row.mult > 0);
  const xs = points.map((p) => Math.log10(p.tvl));
  const ys = points.map((p) => Math.log10(p.mult));
  const xMin = Math.floor(Math.min(...xs)) - 0.1;
  const xMax = Math.ceil(Math.max(...xs)) + 0.1;
  const yMin = Math.floor(Math.min(...ys) * 2) / 2 - 0.1;
  const yMax = Math.ceil(Math.max(...ys) * 2) / 2 + 0.1;
  const sx = (v) => pad.left + ((Math.log10(v) - xMin) / (xMax - xMin)) * plotW;
  const sy = (v) => pad.top + plotH - ((Math.log10(v) - yMin) / (yMax - yMin)) * plotH;

  ctx.font = '11px ui-monospace, Consolas, monospace';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1;

  for (const tick of [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20]) {
    const log = Math.log10(tick);
    if (log < yMin || log > yMax) continue;
    const y = sy(tick);
    ctx.strokeStyle = '#1f2833';
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillStyle = '#6b7788';
    ctx.fillText(`${tick}×`, pad.left - 10, y);
  }

  for (let decade = Math.ceil(xMin); decade <= Math.floor(xMax); decade += 1) {
    const x = pad.left + ((decade - xMin) / (xMax - xMin)) * plotW;
    ctx.strokeStyle = '#1f2833';
    ctx.beginPath();
    ctx.moveTo(x, pad.top);
    ctx.lineTo(x, pad.top + plotH);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6b7788';
    ctx.fillText(money(10 ** decade), x, pad.top + plotH + 18);
  }

  const median = marketMedian();
  if (Math.log10(median) >= yMin && Math.log10(median) <= yMax) {
    ctx.strokeStyle = '#8a6a20';
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(pad.left, sy(median));
    ctx.lineTo(pad.left + plotW, sy(median));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8a6a20';
    ctx.fillText(`全市场 ${median.toFixed(2)}×`, pad.left + 8, sy(median) - 10);
  }

  ctx.save();
  ctx.translate(18, pad.top + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#6b7788';
  ctx.fillText('隐含倍数（对数）', 0, 0);
  ctx.restore();
  ctx.textAlign = 'right';
  ctx.fillText('TVL（对数）', pad.left + plotW, height - 8);

  plotted.length = 0;
  for (const row of points) {
    const x = sx(row.tvl);
    const y = sy(row.mult);
    const radius = 3.2 + (row.score / 100) * 9;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = `${categoryInk(row.cat, row.rank)}bb`;
    ctx.fill();
    if (row.rank <= 12) {
      ctx.strokeStyle = '#f2b73c';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    plotted.push({ x, y, radius, row });
  }

  ctx.textAlign = 'left';
  ctx.font = '10.5px ui-monospace, Consolas, monospace';
  for (const row of RADAR.rows.slice(0, 6)) {
    const point = plotted.find((p) => p.row.slug === row.slug);
    if (!point) continue;
    ctx.fillStyle = '#e7ecf3';
    ctx.fillText(`#${row.rank} ${row.name.slice(0, 18)}`, point.x + point.radius + 4, point.y - 1);
  }

  $('scatter-legend').textContent = `${points.length} 个候选 · 气泡大小 = 启动评分 · 金圈 = 前 12 名 · 虚线 = 全市场中位倍数`;
}

function wireScatterClicks() {
  const canvas = $('scatter');
  canvas.addEventListener('click', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    let best = null;
    let closest = Infinity;
    for (const point of plotted) {
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance < point.radius + 6 && distance < closest) {
        best = point;
        closest = distance;
      }
    }
    if (best) openDrawer(best.row);
  });
}

/* ── board ─────────────────────────────────────────────── */

const state = { search: '', chain: '', category: '' };

function fillFilters() {
  const chains = new Set();
  const categories = new Set();
  for (const row of RADAR.rows) {
    for (const chain of row.chain) chains.add(chain);
    if (row.cat !== null) categories.add(row.cat);
  }
  for (const chain of [...chains].sort()) {
    const option = document.createElement('option');
    option.value = chain;
    option.textContent = chain;
    $('chain-filter').append(option);
  }
  for (const category of [...categories].sort()) {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category;
    $('category-filter').append(option);
  }
}

function visibleRows() {
  const needle = state.search.trim().toLowerCase();
  return RADAR.rows.filter((row) => {
    if (state.chain !== '' && !row.chain.includes(state.chain)) return false;
    if (state.category !== '' && row.cat !== state.category) return false;
    if (needle === '') return true;
    return `${row.name} ${row.slug} ${row.cat ?? ''} ${row.chain.join(' ')}`.toLowerCase().includes(needle);
  });
}

function paintBoard() {
  const rows = visibleRows();
  const body = $('board').querySelector('tbody');
  body.innerHTML = rows
    .map(
      (row) => `<tr data-slug="${row.slug}" class="${row.floor ? 'on-floor' : ''}">
        <td class="rank">${row.rank}</td>
        <td>${row.name}<br><span class="slug">${row.chain.slice(0, 3).join(' · ')}</span></td>
        <td><span class="pill">${row.cat ?? '未分类'}</span></td>
        <td class="num">${money(row.tvl)}</td>
        <td class="num">${pct(row.chg)}</td>
        <td class="num">${row.mult.toFixed(2)}×</td>
        <td class="num">${money(row.val)}</td>
        <td class="num score">${row.score.toFixed(1)}<span class="scorebar"><i style="width:${row.score}%"></i></span></td>
        <td>${thesis(row)}</td>
      </tr>`,
    )
    .join('');
  $('row-count').textContent = `${rows.length} / ${RADAR.rows.length} 行`;
  $('board-note').textContent =
    rows.length === RADAR.rows.length
      ? '按启动评分排序，同分看隐含价值。点一行看推论。'
      : `筛选后 ${rows.length} 行；评分与排名仍是全表口径。`;
  for (const tr of body.querySelectorAll('tr')) {
    tr.addEventListener('click', () => {
      const row = RADAR.rows.find((candidate) => candidate.slug === tr.dataset.slug);
      if (row) openDrawer(row);
    });
  }
}

function wireControls() {
  $('search').addEventListener('input', (event) => {
    state.search = event.target.value;
    paintBoard();
  });
  $('chain-filter').addEventListener('change', (event) => {
    state.chain = event.target.value;
    paintBoard();
  });
  $('category-filter').addEventListener('change', (event) => {
    state.category = event.target.value;
    paintBoard();
  });
  $('reset').addEventListener('click', () => {
    state.search = '';
    state.chain = '';
    state.category = '';
    $('search').value = '';
    $('chain-filter').value = '';
    $('category-filter').value = '';
    paintBoard();
  });
}

/* ── comps + live ──────────────────────────────────────── */

function paintComps() {
  $('comps').querySelector('tbody').innerHTML = RADAR.comps
    .map(
      (c) => `<tr>
        <td>${c.cat}${c.borrowed ? ' <span class="pill">借全市场</span>' : ''}</td>
        <td class="num">${c.n}</td>
        <td class="num">${c.med.toFixed(2)}×</td>
        <td class="num">${c.low.toFixed(2)} – ${c.high.toFixed(2)}×</td>
      </tr>`,
    )
    .join('');
}

function paintLive() {
  $('live').querySelector('tbody').innerHTML = RADAR.live
    .map(
      (row) => `<tr>
        <td>${row.name}<br><span class="pill">${row.cat ?? '未分类'}</span></td>
        <td class="num">${money(row.tvl)}</td>
        <td class="num">${money(row.mcap)}</td>
        <td class="num">${row.mult.toFixed(2)}×</td>
      </tr>`,
    )
    .join('');
}

/* ── drawer ────────────────────────────────────────────── */

function openDrawer(row) {
  const comps = RADAR.comps.find((c) => c.cat === row.cat);
  const median = marketMedian();
  $('drawer-body').innerHTML = `
    <h3>${row.name}</h3>
    <div class="slug">${row.slug} · 排名 ${row.rank}</div>
    <p class="thesis" style="margin-top:16px">${thesis(row)}</p>
    <dl>
      <dt>类目</dt><dd>${row.cat ?? '未分类'}</dd>
      <dt>链</dt><dd>${row.chain.join(' · ') || '—'}</dd>
      <dt>TVL</dt><dd>${money(row.tvl)}</dd>
      <dt>7 日变化</dt><dd>${row.chg === null ? '—' : `${row.chg.toFixed(1)}%`}</dd>
      <dt>收录时长</dt><dd>${tenure(row.age)}</dd>
      <dt>同类中位倍数</dt><dd>${comps ? `${comps.med.toFixed(2)}×` : `全市场 ${median.toFixed(2)}×`}</dd>
      <dt>隐含倍数</dt><dd>${row.mult.toFixed(2)}×</dd>
      <dt>隐含价值</dt><dd>${money(row.val)}</dd>
      <dt>按 15% 的融资额</dt><dd>${money(Math.round(row.val * 0.15))}</dd>
      <dt>启动评分</dt><dd>${row.score.toFixed(1)}</dd>
    </dl>
    <div class="bars">
      ${row.parts
        .map(
          (value, at) => `<div class="row">
            <span>${PART_LABEL[at]}</span>
            <span class="track"><i style="width:${value}%"></i></span>
            <span class="val">${value}</span>
          </div>`,
        )
        .join('')}
    </div>
    <h2 style="margin-top:22px">三步动作</h2>
    <ol>${steps(row).map((step) => `<li>${step}</li>`).join('')}</ol>
  `;
  $('drawer').hidden = false;
}

function wireDrawer() {
  $('drawer-close').addEventListener('click', () => {
    $('drawer').hidden = true;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') $('drawer').hidden = true;
  });
}

/* ── boot ──────────────────────────────────────────────── */

function boot() {
  if (!RADAR) {
    document.body.innerHTML =
      '<p style="padding:40px;font-family:monospace">data.js 未加载：先跑 node main.ts --input input/snapshot.json</p>';
    return;
  }
  paintHeader();
  paintScatter();
  wireScatterClicks();
  fillFilters();
  wireControls();
  paintBoard();
  paintComps();
  paintLive();
  wireDrawer();
  window.addEventListener('resize', paintScatter);
}

boot();