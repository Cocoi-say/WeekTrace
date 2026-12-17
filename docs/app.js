const el = id => document.getElementById(id);
const num = n => (n / 100).toLocaleString('en-GB', {minimumFractionDigits:2, maximumFractionDigits:2});
const gbp = n => n == null ? '—' : '£' + num(n);
const pct = n => (n * 100).toFixed(1) + '%';
const growth = (n, p) => n == null || !(p > 0) ? null : n / p - 1;
const direction = n => n == null ? '不可比' : n === 0 ? '持平' : (n > 0 ? '上升 ' : '下降 ') + pct(Math.abs(n));
const color = n => n > 0 ? 'pos' : n < 0 ? 'neg' : '';
const data = () => REPORT[el('region').value];
const index = () => el('week').selectedIndex;
const opening = '2011-01-17';

for (const d of data()) el('week').add(new Option(d.wk + ' 起', d.wk));
el('week').value = opening;

function plot(rows, selected) {
  const width = el('chart').clientWidth, height = 196;
  const left = 37, span = width-left-10, step = span/(rows.length-1);
  const x = i => left+i*step;
  const unit = 100000; // pence per thousand pounds
  const hi = Math.ceil(Math.max(...rows.map(r=>r.gross))/unit/4/5)*5;
  const lo = Math.min(0, Math.floor(Math.min(...rows.map(r=>r.net))/unit/hi));
  const y = v => 10+(4-v/unit/hi)*157/(4-lo);
  let svg = `<svg height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="每周销售额与净额，亦可通过周一日期下拉框选择">`;
  for (let i=lo;i<=4;i++) {
    const py = y(i*hi*unit);
    svg += `<path d="M${left} ${py}H${width-8}" stroke="#e4e9f1"/><text x="${left-7}" y="${py+4}" text-anchor="end" font-size="11" fill="#536981">${i*hi}</text>`;
  }
  for (let i=0;i<rows.length;i+=width<450?15:8) {
    svg += `<text x="${x(i)}" y="187" text-anchor="middle" fill="#536981" font-size="11">${rows[i].wk.slice(5).replace('-','/')}</text>`;
  }
  svg += `<path d="M${x(selected)} 6V170" stroke="#007769" stroke-dasharray="4 3"/>`;
  for (const [key,stroke] of [['gross','#acbddd'],['net','#4966d8']]) {
    const path = rows.map((d,i)=>d.days ? (rows[i-1]?.days?'L':'M')+x(i)+' '+y(d[key]) : '').join(' ');
    svg += `<path d="${path}" stroke="${stroke}" stroke-width="2.6" fill="none" stroke-linejoin="round"/>`;
    if (rows[selected].days) svg += `<circle cx="${x(selected)}" cy="${y(rows[selected][key])}" r="5" stroke="white" stroke-width="2" fill="${stroke}"/>`;
  }
  rows.forEach((d,i)=>{
    svg += `<rect x="${x(i)-step/2}" y="0" width="${step}" height="174" fill="transparent" data-i="${i}"><title>${d.wk} · 销售 ${gbp(d.gross)} · 净额 ${gbp(d.net)}</title></rect>`;
  });
  el('chart').innerHTML = svg + '</svg>';
}

function render() {
  const rows = data(), i = index(), d = rows[i], p = rows[i-1];
  plot(rows,i);
  el('kpis').innerHTML = [['商品销售额','gross'],['取消金额','cancels'],['商品净额','net'],['销售订单','orders']].map(([name,k])=>{
    const change = growth(d[k],p?.[k]);
    const value = k==='orders' ? (d.orders??'—') : gbp(d[k]);
    return `<section><span class="muted">${name}</span><div class="value">${value}</div><span class="muted">环比 <b class="${color(k==='cancels'?-change:change)}">${direction(change)}</b></span></section>`;
  }).join('');
  const gross = growth(d.gross,p?.gross), net = growth(d.net,d.previous);
  const max = d.items.reduce((a,b)=>b.cancels>a.cancels?b:a,{cancels:0});
  const comparable = d.days && d.previous != null;
  let title = '缺少上周基线', message = '上一周没有可比记录，暂不判断增长。', action = '先确认数据覆盖范围。';
  if (!d.days) {
    title = '本周没有记录';
    message = '无法区分停业和数据缺失。销售额、订单数和买家数均保留为空。';
    action = '核对营业日历与数据同步日志。';
  } else if (comparable) {
    title = gross*net < 0 ? (gross>0?'销售上涨，净额反降':'销售下降，净额反升') : '净额' + direction(net);
    const gap = d.cancels - p.cancels;
    message = `销售额环比${direction(gross)}，净额环比${direction(net)}。取消金额比上周${gap>=0?'多':'少'} ${gbp(Math.abs(gap))}。`;
    action = d.items.length ? `先复核 ${d.items[0].sku} 的订单明细，其净额变化绝对值最大。` : '核对营业日历与数据覆盖。';
    if (d.cancels && max.cancels/d.cancels >= 0.5) {
      message += `商品 ${max.sku} 占本周取消额的 ${pct(max.cancels/d.cancels)}。`;
      action = `核查 ${max.sku} 的原单与冲销关系。该商品净额变化为 ${gbp(max.delta)}。`;
    }
    if (d.days < 5 || p.days < 5) action = '至少一周记录不足 5 天，先排查停业或漏数。';
    if (d.wk===opening && el('region').value==='All') action = '23166 的销售与取消等额抵消。要解释净额下滑，先查 85123A 和 21108。';
    if (d.wk==='2011-06-06' && el('region').value==='All') action = '另有 £38,970 的 M 编码冲销未计入商品口径。先核实与 22502 的关系。';
  }
  el('summary').innerHTML = `<div class="tag">WEEK OF &nbsp; ${d.wk}</div><h2>${title}</h2><p>${message}</p><p>${action}</p>`;
  el('items').innerHTML = d.items.map(a=>`<tr class="${a===max?'highlight':''}"><td>${a.sku}</td><td>${num(a.gross)}</td><td>${num(a.cancels)}</td><td>${comparable?num(a.previous):'—'}</td><td class="${comparable?color(a.delta):''}">${comparable?num(a.delta):'—'}</td></tr>`).join('');
  el('note').textContent = !d.days ? '无记录' : (comparable?'按净额变化绝对值列前五项。':'无可比上周。') + (max.cancels?'蓝底补充标记本周取消额最高的商品。':'');
  el('customers').innerHTML = !d.days ? '<p>本周无记录</p>' : `<div class="value">${d.buyers?pct(d.repeaters/d.buyers):'—'}</div>
    <div class="muted">${d.buyers} 位可识别买家中，${d.repeaters} 位曾在更早的周下单</div>
    <div class="track"><div style="width:${d.buyers?pct(d.repeaters/d.buyers):'0%'}"></div></div>
    <dl><dt>缺少买家 ID 的销售行占比</dt><dd>${d.sale_lines?pct(d.unknown_lines/d.sale_lines):'—'}</dd>
    <dt>有记录的天数</dt><dd>${d.days} / 7</dd><dt>全编码原始净额</dt><dd>${gbp(d.raw)}</dd>
    <dt>原始净额与商品净额之差</dt><dd>${gbp(d.raw-d.net)}</dd></dl>
    <p class="muted">无 ID 的交易仍计入销售额。原始净额另含运费、手工调整等，差额较大时需先对账。</p>`;
}

el('chart').onclick = e => {
  if (e.target.dataset.i != null) {
    el('week').selectedIndex = Number(e.target.dataset.i);
    render();
  }
};
el('region').onchange = el('week').onchange = render;
el('reset').onclick = () => {
  el('region').value = 'All';
  el('week').value = opening;
  render();
};
el('download').onclick = () => {
  const lines = ['周一,市场,记录天数,销售额GBP,取消额GBP,商品净额GBP,上周商品净额GBP,销售发票数,可识别买家,回购买家,无ID销售行,销售行,全编码原始净额GBP'];
  const pounds = n => n==null?'':(n/100).toFixed(2);
  for (const d of data()) {
    lines.push([d.wk,el('region').value,d.days,pounds(d.gross),pounds(d.cancels),pounds(d.net),pounds(d.previous),d.orders,d.buyers,d.repeaters,d.unknown_lines,d.sale_lines,pounds(d.raw)].join(','));
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  a.download = 'WeekTrace-'+el('region').value+'.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
window.addEventListener('resize',()=>plot(data(),index()));
render();
