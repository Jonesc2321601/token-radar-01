/* Token Radar — the page draws window.RADAR. Nothing here fetches anything. */

const RADAR = window.RADAR;
const $ = (id) => document.getElementById(id);

const CATEGORY_INK = [
  '#f2b73c', '#46d6a0', '#5aa9f0', '#c79bf0', '#e4695f',
  '#8fd14f', '#f08fb0', '#6fd6d0', '#d0b46f', '#8a9bf0',
];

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
  const sign = value > 0 ? '+' : '';
  return `<span class="chg ${cls}">${sign}${value.toFixed(1)}%</span>`;
}

function days(value) {
  if (value === null || value === undefined) return '—';
  if (value < 90) return `${value} 天`;
  if (value < 730) return `${(value / 30).toFixed(0)} 个月`;
  return `${(value / 365).toFixed(1)} 年`;
}

function categoryInk(category, index) {
  const known = RADAR.comps.findIndex((c) => c.category === category);
  if (known >= 0) return CATEGORY_INK[known % CATEGORY_INK.length];
  return CATEGORY_INK[index % CATEGORY_INK.length];
}

/* ── header + kpis ─────────────────────────────────────── */

function paintHeader() {
  $('as-of').textContent = RADAR.as_of;
  $('model-version').textContent = RADAR.model_version;
  $('method-note').textContent =
    '隐含价值 = TVL × 同类已发币协议中位倍数 × 成长调整 × 成熟度调整';

  const rising = RADAR.totals.rising;
  const falling = RADAR.totals.falling;
  const kpis = [
    { label: '候选协议', value: RADAR.candidate_size, sub: `其中 ${RADAR.board_size} 个进看板、${RADAR.live_size} 个已发币作参照`, cls: '' },
    { label: '上市前 TVL', value: money(RADAR.totals.pre_token_tvl_usd), sub: `看板合计隐含 ${money(RADAR.totals.implied_value_usd)}`, cls: 'hot' },
    { label: 'ATL 池内 TVL', value: money(RADAR.totals.watchlist_tvl_usd), sub: `${RADAR.watchlist_size} 个 slug 过了 ${money(RADAR.floor_usd)} 门槛`, cls: '' },
    { label: '7 日方向', value: `${rising}↑ / ${falling}↓`, sub: '资金先于公告进场时，这一列会先动', cls: 'cool' },
  ];

  $('kpis').innerHTML = kpis
    .map(
      (k) => `<div class="kpi ${k.cls}">
        <div class="label">${k.label}</div>
        <div class="value">${typeof k.value === 'number' ? k.value.toLocaleString('en-US') : k.value}</div>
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
  const cssWidth = canvas.clientWidth || 1280;
  const cssHeight = 460;
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const pad = { top: 26, right: 26, bottom: 46, left: 74 };
  const plotW = cssWidth - pad.left - pad.right;
  const plotH = cssHeight - pad.top - pad.bottom;

  const points = RADAR.rows.filter((row) => row.tvl_usd > 0 && row.implied_multiple > 0);
  const xs = points.map((p) => Math.log10(p.tvl_usd));
  const ys = points.map((p) => Math.log10(p.implied_multiple));
  const xMin = Math.floor(Math.min(...xs)) - 0.1;
  const xMax = Math.ceil(Math.max(...xs)) + 0.1;
  const yMin = Math.floor(Math.min(...ys) * 2) / 2 - 0.1;
  const yMax = Math.ceil(Math.max(...ys) * 2) / 2 + 0.1;

  const sx = (v) => pad.left + ((Math.log10(v) - xMin) / (xMax - xMin)) * plotW;
  const sy = (v) => pad.top + plotH - ((Math.log10(v) - yMin) / (yMax - yMin)) * plotH;

  ctx.font = '11px ui-monospace, Consolas, monospace';
  ctx.textBaseline = 'middle';

  // horizontal grid: multiples
  const ticks = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20].filter((t) => Math.log10(t) >= yMin && Math.log10(t) <= yMax);
  ctx.strokeStyle = '#1f2833';
  ctx.fillStyle = '#6b7788';
  ctx.lineWidth = 1;
  for (const tick of ticks) {
    const y = sy(tick);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(`${tick}×`, pad.left - 10, y);
  }

  // vertical grid: TVL decades
  for (let decade = Math.ceil(xMin); decade <= Math.floor(xMax); decade += 1) {
    const x = pad.left + ((decade - xMin) / (xMax - xMin)) * plotW;
    ctx.beginPath();
    ctx.moveTo(x, pad.top);
    ctx.lineTo(x, pad.top + plotH);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillText(money(10 ** decade), x, pad.top + plotH + 18);
  }

  // median line
  const median = RADAR.comps.length > 0 ? RADAR.comps[Math.floor(RADAR.comps.length / 2)].median_multiple : 1;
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
  ctx.fillStyle = '#6b7788';
  ctx.fillText('TVL（对数）', pad.left + plotW, cssHeight - 8);

  plotted.length = 0;
  for (const row of points) {
    const x = sx(row.tvl_usd);
    const y = sy(row.implied_multiple);
    const radius = 3.2 + (row.launch_score / 100) * 9;
    const ink = categoryInk(row.category, row.rank);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = `${ink}bb`;
    ctx.fill();
    if (row.rank <= 12) {
      ctx.strokeStyle = '#f2b73c';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    plotted.push({ x, y, radius, row });
  }

  const top = RADAR.rows.slice(0, 6);
  ctx.textAlign = 'left';
  ctx.font = '10.5px ui-monospace, Consolas, monospace';
  for (const row of top) {
    const point = plotted.find((p) => p.row.slug === row.slug);
    if (!point) continue;
    ctx.fillStyle = '#e7ecf3';
    ctx.fillText(`#${row.rank} ${row.name.slice(0, 18)}`, point.x + point.radius + 4, point.y - 1);
  }

  $('scatter-legend').textContent =
    `${points.length} 个候选 · 气泡大小 = 启动评分 · 金圈 = 前 12 名 · 虚线 = 全市场中位倍数`;
}

function wireScatterClicks() {
  const canvas = $('scatter');
  canvas.addEventListener('click', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    let best = null;
    let bestDistance = Infinity;
    for (const point of plotted) {
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance < point.radius + 6 && distance < bestDistance) {
        best = point;
        bestDistance = distance;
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
    for (const chain of row.chains) chains.add(chain);
    if (row.category !== null) categories.add(row.category);
  }
  const chainSelect = $('chain-filter');
  for (const chain of [...chains].sort()) {
    const option = document.createElement('option');
    option.value = chain;
    option.textContent = chain;
    chainSelect.append(option);
  }
  const categorySelect = $('category-filter');
  for (const category of [...categories].sort()) {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category;
    categorySelect.append(option);
  }
}

function visibleRows() {
  const needle = state.search.trim().toLowerCase();
  return RADAR.rows.filter((row) => {
    if (state.chain !== '' && !row.chains.includes(state.chain)) return false;
    if (state.category !== '' && row.category !== state.category) return false;
    if (needle === '') return true;
    const haystack = `${row.name} ${row.slug} ${row.category ?? ''} ${row.chains.join(' ')}`.toLowerCase();
    return haystack.includes(needle);
  });
}

function paintBoard() {
  const rows = visibleRows();
  const body = $('board').querySelector('tbody');
  body.innerHTML = rows
    .map(
      (row) => `<tr data-slug="${row.slug}" class="${row.on_watchlist ? 'on-floor' : ''}">
        <td class="rank">${row.rank}</td>
        <td>${row.name}<br><span class="slug">${row.chains.slice(0, 3).join(' · ')}</span></td>
        <td><span class="pill">${row.category ?? '未分类'}</span></td>
        <td class="num">${money(row.tvl_usd)}</td>
        <td class="num">${pct(row.change_7d)}</td>
        <td class="num">${row.implied_multiple.toFixed(2)}×</td>
        <td class="num">${money(row.implied_value_usd)}</td>
        <td class="num score">${row.launch_score.toFixed(1)}<span class="scorebar"><i style="width:${row.launch_score}%"></i></span></td>
        <td>${row.thesis}</td>
      </tr>`,
    )
    .join('');

  $('row-count').textContent = `${rows.length} / ${RADAR.rows.length} 行`;
  $('board-note').textContent =
    rows.length === RADAR.rows.length
      ? '按启动评分排序，同分看隐含价值。点一行看推论。'
      : `筛选后 ${rows.length} 行，评分与排名仍是全表口径。`;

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
  const body = $('comps').querySelector('tbody');
  body.innerHTML = RADAR.comps
    .map(
      (c) => `<tr>
        <td>${c.category}${c.borrowed ? ' <span class="pill">借全市场</span>' : ''}</td>
        <td class="num">${c.protocols}</td>
        <td class="num">${c.median_multiple.toFixed(2)}×</td>
        <td class="num">${c.low_multiple.toFixed(2)} – ${c.high_multiple.toFixed(2)}×</td>
      </tr>`,
    )
    .join('');
}

function paintLive() {
  const body = $('live').querySelector('tbody');
  body.innerHTML = RADAR.live
    .map(
      (row) => `<tr>
        <td>${row.name}<br><span class="pill">${row.category ?? '未分类'}</span></td>
        <td class="num">${money(row.tvl_usd)}</td>
        <td class="num">${money(row.mcap_usd)}</td>
        <td class="num">${row.multiple.toFixed(2)}×</td>
      </tr>`,
    )
    .join('');
}

/* ── drawer ────────────────────────────────────────────── */

const PARTS = [
  ['size', '体量'],
  ['momentum', '动能'],
  ['freshness', '新鲜度'],
  ['chain', '链质量'],
  ['conviction', '类目信心'],
  ['breadth', '链广度'],
];

function openDrawer(row) {
  const drawer = $('drawer');
  const comps = RADAR.comps.find((c) => c.category === row.category);
  $('drawer-body').innerHTML = `
    <h3>${row.name}</h3>
    <div class="slug">${row.slug} · 排名 ${row.rank}</div>
    <p class="thesis" style="margin-top:16px">${row.thesis}</p>
    <dl>
      <dt>类目</dt><dd>${row.category ?? '未分类'}</dd>
      <dt>链</dt><dd>${row.chains.join(' · ') || '—'}</dd>
      <dt>TVL</dt><dd>${money(row.tvl_usd)}</dd>
      <dt>7 日变化</dt><dd>${row.change_7d === null ? '—' : `${row.change_7d.toFixed(1)}%`}</dd>
      <dt>收录时长</dt><dd>${days(row.age_days)}</dd>
      <dt>同类中位倍数</dt><dd>${comps ? `${comps.median_multiple.toFixed(2)}×` : '—'}</dd>
      <dt>成长调整</dt><dd>${row.growth_multiple.toFixed(2)}×</dd>
      <dt>成熟度调整</dt><dd>${row.maturity_multiple.toFixed(2)}×</dd>
      <dt>隐含价值</dt><dd>${money(row.implied_value_usd)}</dd>
      <dt>按 15% 的融资额</dt><dd>${money(row.raise_target_usd)}</dd>
      <dt>启动评分</dt><dd>${row.launch_score.toFixed(1)}</dd>
    </dl>
    <div class="bars">
      ${PARTS.map(
        ([key, label]) => `<div class="row">
          <span>${label}</span>
          <span class="track"><i style="width:${(row.score_parts[key] * 100).toFixed(0)}%"></i></span>
          <span class="val">${(row.score_parts[key] * 100).toFixed(0)}</span>
        </div>`,
      ).join('')}
    </div>
    <h2 style="margin-top:22px">三步动作</h2>
    <ol>${row.farm_steps.map((step) => `<li>${step}</li>`).join('')}</ol>
  `;
  drawer.hidden = false;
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
    document.body.innerHTML = '<p style="padding:40px;font-family:monospace">data.js 未加载：先跑 node main.ts --input input/snapshot.json</p>';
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
  window.addEventListener('resize', () => paintScatter());
}

boot();