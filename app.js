/* ⑤-A v0.16.2 実働PWA — J-Quantsキーはブラウザに渡さない。正式150社は読取のみ。 */
'use strict';
const MAGIC='JQ5A1', ITER=200000;
const AXES=[['fundamental','ファンダ'],['ir','決算・IR'],['valuation','バリュエーション'],['supply','需給'],['rs','TOPIX相対'],['chart','チャート'],['target','+12%適合']];
const BASE_WEIGHTS={fundamental:20,ir:25,valuation:10,supply:20,rs:15,chart:20,target:0};
const PRESETS={
  '基本設定':BASE_WEIGHTS,
  '成長重視':{fundamental:30,ir:30,valuation:5,supply:10,rs:10,chart:15,target:0},
  '財務重視':{fundamental:40,ir:25,valuation:10,supply:10,rs:5,chart:10,target:0},
  'バリュー重視':{fundamental:15,ir:20,valuation:35,supply:10,rs:10,chart:10,target:0},
  'テクニカル重視':{fundamental:5,ir:10,valuation:5,supply:30,rs:20,chart:30,target:0},
  '+12%探索':{fundamental:10,ir:15,valuation:10,supply:20,rs:15,chart:20,target:20}
};
let DATA=null, computed=[], category='GENERAL', currentPage='home', returnPage='ranking', selectedCode=null;
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v==null||v===''||String(v).trim()===''||!Number.isFinite(Number(v))?null:Number(v);
const nice=v=>num(v)==null?'未取得':num(v).toLocaleString('ja-JP',{maximumFractionDigits:1});
function stars(p){if(p==null)return'未評価';if(p>=90)return'★★★★★';if(p>=70)return'★★★★☆';if(p>=40)return'★★★☆☆';if(p>=15)return'★★☆☆☆';return'★☆☆☆☆'}
function rating(p){if(p==null)return'未評価';if(p>=90)return'優良';if(p>=70)return'良好';if(p>=40)return'中立';if(p>=15)return'注意';return'警戒'}
function cls(r){return({優良:'excellent',良好:'good',中立:'neutral',注意:'caution',警戒:'alert'})[r]||'unknown'}
async function decrypt(password){
 const response=await fetch('data.bin',{cache:'no-store'});if(!response.ok)throw Error('配信データがありません');
 const b=new Uint8Array(await response.arrayBuffer());if(new TextDecoder().decode(b.slice(0,5))!==MAGIC)throw Error('データ形式が異なります');
 const keyBytes=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b.slice(5,21),iterations:ITER,hash:'SHA-256'},keyBytes,{name:'AES-GCM',length:256},false,['decrypt']);
 const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(21,33),additionalData:b.slice(0,5)},key,b.slice(33));
 return JSON.parse(new TextDecoder().decode(clear));
}
function navigate(page){
 currentPage=page;
 $$('.pane').forEach(n=>n.classList.add('hidden'));
 const elem=$('#pane-'+page);if(elem)elem.classList.remove('hidden');
 $$('#bottomNav button').forEach(b=>b.classList.toggle('active',b.dataset.goto===page));
 if(page==='ranking')renderRank();if(page==='list')renderList();if(page==='sector')renderSector();
 if(page==='settings')renderSavedProfiles();if(page==='update')renderUpdate();
 if(page==='home')renderHome();if(page==='cards')renderCards();if(page==='card')renderCard();
 window.scrollTo({top:0,behavior:'instant'});
}
function weights(){return Object.fromEntries(AXES.map(([k])=>[k,Number($('#w_'+k)?.value??0)]))}
function applyPreset(p){AXES.forEach(([k])=>{let v=Math.max(0,Math.min(100,Number(p[k]??0)));$('#w_'+k).value=v;$('#wv_'+k).textContent=v});updateTotal();recalc()}
function updateTotal(){const n=Object.values(weights()).reduce((a,b)=>a+b,0);$('#weightTotal').textContent=`配点合計：${n} ／ 100以外も既存の計算式で按分`;}
function builtInSettings(){return DATA.settings?.overall_weights||BASE_WEIGHTS}
function percentile(scores,n){const a=scores.filter(Number.isFinite);if(!Number.isFinite(n)||!a.length)return null;let less=0,equal=0;for(const v of a){if(v<n)less++;else if(v===n)equal++}return (less+(equal+1)/2)/a.length*100}
function recalc(){
 if(!DATA)return;
 const w=weights();const wsum=Object.values(w).reduce((sum,v)=>sum+Math.max(0,v),0)||1;
 computed=DATA.rows.map(r=>{
  let totalNumerator=0,weightedAvailable=0,cov=0;const valid=[];
  for(const [k] of AXES){const weight=Math.max(0,w[k]??0);if(weight===0)continue;const a=r.axes?.[k]||{};const score=num(a.score), coverage=num(a.coverage)??0;cov+=coverage*weight;if(score!=null){totalNumerator+=score*weight;weightedAvailable+=weight;valid.push(score)}}
  let total=weightedAvailable?totalNumerator/weightedAvailable:null;
  if(total!=null&&num(DATA.settings?.weak_penalty)>0&&valid.length)total-=Math.max(0,(num(DATA.settings.weak_floor)??20)-Math.min(...valid))*num(DATA.settings.weak_penalty);
  return {...r,total,coverage:cov/wsum};
 });
 const allScores=computed.map(r=>r.total).filter(Number.isFinite);
 for(const r of computed){r.pct=percentile(allScores,r.total);const rankClass=String(r.rankClass||'');const allowed=rankClass==='正式'||(!rankClass&&r.officialRankPC!=null);r.official=allowed&&r.coverage>=(num($('#minCoverage').value)??60);r.rating=r.official?rating(r.pct):'評価不足';r.star=r.official?stars(r.pct):'評価不足'}
 [...computed].filter(r=>r.official&&r.total!=null).sort((a,b)=>b.total-a.total).forEach((r,i)=>r.officialRank=i+1);
 [...computed].filter(r=>r.total!=null).sort((a,b)=>b.total-a.total).forEach((r,i)=>r.rank=i+1);
 renderHome();if(currentPage==='ranking')renderRank();if(currentPage==='list')renderList();if(currentPage==='sector')renderSector();if(currentPage==='detail')renderDetail();
}
function isRealestate(r){return r.universeClass==='REAL_ESTATE'||String(r.industry||'').includes('不動産')}
function rankingRows(){let rows=[...computed];if(category==='REAL_ESTATE')rows=rows.filter(isRealestate);const q=$('#search').value.trim().toLowerCase();if(q)rows=rows.filter(r=>(r.code+' '+r.name).toLowerCase().includes(q));const rt=$('#rating').value,ind=$('#industry').value,th=$('#theme').value;if(rt)rows=rows.filter(r=>r.rating===rt);if(ind)rows=rows.filter(r=>r.industry===ind);if(th)rows=rows.filter(r=>r.theme===th);const min=num($('#minScore').value)??0;rows=rows.filter(r=>r.total!=null&&r.total>=min);if($('#officialOnly').checked)rows=rows.filter(r=>r.official);if($('#hideWarning').checked)rows=rows.filter(r=>!r.warning);
 for(const[k]of AXES){const m=num($('#f_'+k)?.value)??0;if(m>0)rows=rows.filter(r=>(num(r.axes?.[k]?.score)??-1)>=m)}
 rows.sort((a,b)=>(ckOrder(a)-ckOrder(b))||(a.official===b.official?0:(a.official?-1:1))||((b.total??-1)-(a.total??-1)));return rows}
function ckOrder(r){return({'外す理由なし':0,'待ち':1,'外す':2})[r.check]??0}
/* v0.16.9：AIの点検の判定（残す／待ち／外す）。カードのファイルの checks。AIの案で、決めるのはオーナー */
function aiCk(code){return DATA&&DATA.cards&&DATA.cards.checks?(DATA.cards.checks[code]||null):null}
function aiMd(d){d=String(d||'');return d.length>=10?d.slice(5,7)+'/'+d.slice(8,10):d}
function aiTag(code){const k=aiCk(code);if(!k)return'';const st=({'外す':'background:#FCEBEB;color:#791F1F','待ち':'background:#FAEEDA;color:#633806','残す':'background:#EAF3DE;color:#27500A'})[k.v]||'';return`<span style="${st};padding:1px 6px;border-radius:4px">AI：${esc(k.v)}${k.d?'（'+esc(aiMd(k.d))+'）':''}</span>`}
function aiLine(code){const k=aiCk(code);if(!k)return'';return`<div class="subline">${aiTag(code)}<span>${esc(k.why||'')}</span></div>`}
/* v0.16.10：決算の見直し（進み・残りに要る伸び・通期の着地・来期の予想・前の期の達成）を点検の下に出す */
function ckBadge(r){if(!r.check)return aiLine(r.code);const st=({'外す':'background:#FCEBEB;color:#791F1F','待ち':'background:#FAEEDA;color:#633806','外す理由なし':'background:#EAF3DE;color:#27500A'})[r.check]||'';return`<div class="subline"><span style="${st};padding:1px 6px;border-radius:4px">点検：${esc(r.check)}</span><span>${esc(r.checkWhy&&r.checkWhy!=='—'?r.checkWhy:(r.salesMark||''))}</span></div>`+(r.earnReview&&r.earnReview!=='—'?`<div class="subline er-line"><span>決算の見直し：${esc(r.earnReview)}</span></div>`:'')+aiLine(r.code)}
function metrics(target,stats){$(target).innerHTML=stats.map(([label,value])=>`<div class="summary-card"><div class="n">${esc(value)}</div><div class="l">${esc(label)}</div></div>`).join('')}
function renderHome(){metrics('#homeSummary',[['選定企業',DATA?.rows?.length??0],['正式評価',computed.filter(r=>r.official).length],['配信基準日',DATA?.asOf||'未取得'],['配信生成日時',String(DATA?.generatedAt||'未取得').replace('T',' ')]]);}
function renderRank(){
 $('#rankingTitle').textContent=category==='REAL_ESTATE'?'不動産（既存150社内）':'一般企業 分析';$('#rankingStatus').textContent=category==='REAL_ESTATE'?'一部対応':'稼働中';$('#rankingStatus').className='status '+(category==='REAL_ESTATE'?'partial':'ok');
 metrics('#rankingSummary',[['対象150社',computed.length],['正式評価',computed.filter(r=>r.official).length],['評価日',DATA.asOf||'-'],['検索対象',rankingRows().length]]);
 const rows=rankingRows(),lim=Number($('#limit').value)||20;$('#resultCount').textContent=`表示 ${rows.length}社 ／ ${Math.min(rows.length,lim)}件`;
 $('#results').innerHTML=rows.slice(0,lim).map(card).join('')||'<div class="panel">条件に当てはまる銘柄がありません。</div>';
 $$('#results [data-detail]').forEach(btn=>btn.onclick=()=>openDetail(btn.dataset.detail,'ranking'));
}
function card(r){const rank=r.official?(r.officialRank+'位'):('参考 '+(r.rank??'-')+'位');const axes=AXES.map(([k,l])=>{const v=num(r.axes?.[k]?.score);return`<div class="axis"><span class="axis-name">${esc(l)}</span><span class="bar"><span style="width:${v==null?0:Math.max(0,Math.min(100,v))}%"></span></span><span class="axis-val">${v==null?'-':v.toFixed(0)}</span></div>`}).join('');return `<article class="stock-card"><div class="card-head"><div><span class="rank">${esc(rank)}</span><span class="code">${esc(r.code)}</span><span class="name">${esc(r.name)}</span></div><span class="badge ${cls(r.rating)}">${esc(r.rating)}</span></div><div class="scoreline"><strong class="total">${r.total==null?'未評価':r.total.toFixed(1)}</strong><span class="stars">${esc(r.star)}</span><span class="coverage">カバー${Math.round(r.coverage)}%</span></div>${ckBadge(r)}${axes}<div class="subline"><span>${esc(r.industry||r.theme||'業種未取得')}</span><span class="${r.warning?'warn':''}">${r.warning?'⚠ '+esc(r.warning):'警戒なし'}</span></div><button class="stock-action" data-detail="${esc(r.code)}">実データの詳細を見る ›</button></article>`}
function renderList(){const q=$('#listSearch').value.trim().toLowerCase();const rows=[...computed].sort((a,b)=>(a.officialRankPC??9999)-(b.officialRankPC??9999));$('#listResults').innerHTML=rows.filter(r=>(r.code+' '+r.name).toLowerCase().includes(q)).map(r=>`<button class="list-item" data-detail="${esc(r.code)}"><strong>${esc(r.officialRankPC??r.rankPC??'-')}</strong><span><b>${esc(r.code)}　${esc(r.name)}</b><small>${esc(r.industry||'業種未取得')}${r.check?'　点検：'+esc(r.check):''}${aiCk(r.code)?'　AI：'+esc(aiCk(r.code).v):''}</small></span><span class="list-score">${r.total==null?'未評価':r.total.toFixed(1)}</span></button>`).join('')||'<div class="panel">該当する銘柄がありません。</div>';$$('#listResults [data-detail]').forEach(b=>b.onclick=()=>openDetail(b.dataset.detail,'list'))}

/* v0.16.2: 割安度・PERの推移・分布図（PC版と同じ物差し。データはPCで計算済みの実データだけ） */
const VKEY={AdjFwdPER:'控除後予想PER',FwdPER:'予想PER',AdjPER:'控除後実績PER',PER:'実績PER',PBR:'PBR',PSR:'PSR'};
function vfix(v,key){v=num(v);if(v==null)return null;return key==='PSR'&&v<1e-3?v*1e6:v}
function valBlock(r){const v=r.valuation||{};if(!v.metric)return '<div class="notice">割安度は未評価です。</div>';const k=v.key;const cur=vfix(v.current,k),med=vfix(v.median,k);
 const rows=[['使った指標',v.metric],['現在',cur==null?'未取得':cur.toFixed(2)+'倍'],['過去'+(num(v.years)||3)+'年の中央値',med==null?'未取得':med.toFixed(2)+'倍'],['中央値比',num(v.index)==null?'未取得':num(v.index).toFixed(2)],['過去の位置',num(v.percentile)==null?'未取得':num(v.percentile).toFixed(0)+'%（低いほど割安）'],['判定',(v.label||'未評価')+'（中央値比0.70〜1.30を中央値周辺）']];
 return `<div class="detail-grid">${rows.map(([a,b])=>`<div class="detail-box"><div class="k">${esc(a)}</div><div class="v">${esc(b)}</div></div>`).join('')}</div>${v.reason?`<p class="muted">${esc(v.reason)}</p>`:''}<p class="muted">点数は「過去${num(v.years)||3}年の自分の値と比べて低いほど高い」。PERは特別損益を除いた控除後PERを優先し、作れない会社は会社予想のPERで評価します。</p>`}
function perChart(ph,years){const pts=(ph?.points||[]).map(p=>[String(p[0]),vfix(p[1],ph.key)]).filter(p=>p[1]!=null);if(pts.length<2)return '<div class="notice">PERなどの推移は未取得です。</div>';
 const end=new Date(pts[pts.length-1][0]);const from=new Date(end);from.setFullYear(end.getFullYear()-years);const a=pts.filter(p=>new Date(p[0])>=from);if(a.length<2)return '<div class="notice">この期間の推移はありません。</div>';
 const vals=a.map(p=>p[1]).slice().sort((x,y)=>x-y);const med=vals.length%2?vals[(vals.length-1)/2]:(vals[vals.length/2-1]+vals[vals.length/2])/2;
 const mn=Math.min(...vals,med),mx=Math.max(...vals,med),rg=(mx-mn)||1;const Y=v=>(118-96*(v-mn)/rg).toFixed(1);const X=i=>(15+i*330/(a.length-1)).toFixed(1);
 const cur=a[a.length-1][1];return `<div class="chart-wrap"><div class="chart-title">■ ${esc(VKEY[ph.key]||ph.key)}　現在 ${cur.toFixed(2)}倍　過去${years}年の中央値 ${med.toFixed(2)}倍（点線）　${cur<med?'中央値より低い':'中央値より高い'}</div><svg viewBox="0 0 360 132" role="img"><path d="M15 22H345M15 70H345M15 118H345" stroke="#e3ecf5" fill="none"/><line x1="15" x2="345" y1="${Y(med)}" y2="${Y(med)}" stroke="#7a8590" stroke-dasharray="5 4"/><polyline points="${a.map((p,i)=>X(i)+','+Y(p[1])).join(' ')}" fill="none" stroke="#1f4e79" stroke-width="2.2"/></svg><div class="chart-stat"><span>${esc(a[0][0])}</span><span>${esc(a[a.length-1][0])}</span></div></div>`}
function bubbleHtml(group){const rows=computed.filter(r=>num(r.axes?.valuation?.score)!=null&&num(r.growthPct)!=null);if(rows.length<3)return '<div class="notice">分布図に必要な値（成長・割安度）がまだありません。</div>';
 const g=rows.map(r=>num(r.growthPct)).sort((x,y)=>x-y);const rk=v=>{let lo=0;while(lo<g.length&&g[lo]<v)lo++;let hi=lo;while(hi<g.length&&g[hi]===v)hi++;return ((lo+hi+1)/2)/g.length*100};
 const key=r=>(group==='theme'?r.theme:group==='industry'?r.industry:r.subIndustry)||'未分類';const m=new Map();
 for(const r of rows){const k=key(r);if(!m.has(k))m.set(k,[]);m.get(k).push({r,x:num(r.axes.valuation.score),y:rk(num(r.growthPct))})}
 const bs=[...m].map(([k,a])=>({k,n:a.length,x:a.reduce((s,v)=>s+v.x,0)/a.length,y:a.reduce((s,v)=>s+v.y,0)/a.length}));
 const X=v=>(30+v*3.2).toFixed(1),Y=v=>(330-v*3.1).toFixed(1);
 const circ=bs.map(b=>`<g data-grp="${esc(b.k)}"><circle cx="${X(b.x)}" cy="${Y(b.y)}" r="${(3+Math.sqrt(b.n)*4).toFixed(1)}" fill="#1f4e79" fill-opacity=".55" stroke="#fff"/>${(b.n>=3||(b.x>50&&b.y>50))?`<text x="${X(b.x)}" y="${(Y(b.y)-8)}" font-size="9" text-anchor="middle">${esc(b.k.length>12?b.k.slice(0,12)+'…':b.k)} ${b.n>1?b.n+'社':''}</text>`:''}</g>`).join('');
 const hit=rows.filter(r=>num(r.axes.valuation.score)>50&&rk(num(r.growthPct))>50).sort((a,b)=>(b.total??0)-(a.total??0));
 return `<div class="chart-wrap"><svg viewBox="0 0 360 350" role="img"><rect x="${X(50)}" y="${Y(100)}" width="${(50*3.2).toFixed(1)}" height="${(50*3.1).toFixed(1)}" fill="#e3f1e8"/><line x1="${X(50)}" x2="${X(50)}" y1="${Y(0)}" y2="${Y(100)}" stroke="#9aa5b1" stroke-dasharray="4 4"/><line x1="${X(0)}" x2="${X(100)}" y1="${Y(50)}" y2="${Y(50)}" stroke="#9aa5b1" stroke-dasharray="4 4"/><text x="${X(98)}" y="${Y(97)}" font-size="9" text-anchor="end" fill="#2e7d32">狙い目</text><text x="${X(50)}" y="346" font-size="9" text-anchor="middle">割安度（右ほど過去比で割安）</text><text x="8" y="${Y(50)}" font-size="9" transform="rotate(-90 8 ${Y(50)})" text-anchor="middle">成長性（150社内の順位）</text>${circ}</svg></div>
 <p class="muted">丸1つ＝1分類、大きさ＝社数。縦横とも150社の中での順位（真ん中の点線が150社の真ん中）。丸を押すとその分類の銘柄を表示します。</p><div id="grpList"></div>
 <h2>狙い目に入った銘柄 ${hit.length}社</h2><div class="list-results">${hit.slice(0,40).map(r=>`<button class="list-item" data-code="${esc(r.code)}"><b>${esc(r.code)} ${esc(r.name)}</b><span>${esc(key(r))}　総合 ${r.total==null?'—':r.total.toFixed(1)}</span></button>`).join('')||'<div class="panel">該当なし</div>'}</div>`}

function renderSector(){const groups=new Map();for(const r of computed){if(r.total==null)continue;const k=r.industry||'業種未取得';if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r.total)}const rows=[...groups].map(([name,vals])=>({name,avg:vals.reduce((a,b)=>a+b,0)/vals.length,n:vals.length})).sort((a,b)=>b.avg-a.avg);const grp=localStorage.getItem('v162grp')||'sub';$('#sectorResults').innerHTML=`<div class="chart-actions">${[['sub','細かい業種'],['theme','国策テーマ'],['industry','33業種']].map(([k,l])=>`<button data-grp-mode="${k}" ${k===grp?'class="active"':''}>${l}</button>`).join('')}</div>`+bubbleHtml(grp)+'<h2>業種別の平均（総合点）</h2>'+rows.map(r=>`<div class="sector-item"><div class="sector-line"><span>${esc(r.name)}（${r.n}社）</span><b>${r.avg.toFixed(1)}</b></div><div class="bar"><span style="width:${Math.max(0,Math.min(r.avg,100))}%"></span></div></div>`).join('')||'<div class="panel">集計できるスコアがありません。</div>';
 $$('[data-grp-mode]').forEach(b=>b.onclick=()=>{localStorage.setItem('v162grp',b.dataset.grpMode);renderSector()});
 $$('#sectorResults [data-code]').forEach(b=>b.onclick=()=>openDetail(b.dataset.code));
 $$('#sectorResults [data-grp]').forEach(gn=>gn.onclick=()=>{const k=gn.dataset.grp;const key=r=>(grp==='theme'?r.theme:grp==='industry'?r.industry:r.subIndustry)||'未分類';const a=computed.filter(r=>key(r)===k).sort((x,y)=>(y.total??0)-(x.total??0));$('#grpList').innerHTML=`<h2>${esc(k)}（${a.length}社）</h2><div class="list-results">${a.map(r=>`<button class="list-item" data-code="${esc(r.code)}"><b>${esc(r.code)} ${esc(r.name)}</b><span>総合 ${r.total==null?'—':r.total.toFixed(1)}</span></button>`).join('')}</div>`;$$('#grpList [data-code]').forEach(b=>b.onclick=()=>openDetail(b.dataset.code))})}
function openDetail(code,from){selectedCode=code;returnPage=from||'ranking';navigate('detail');renderDetail()}
const IR_LABELS={ReviewStatus:'評価状態',CurrentProfitTrend:'利益傾向',EarningsCauseScore:'増減益理由',DemandOrderScore:'需要・受注',ForecastOutlookScore:'業績見通し',FutureCatalystScore:'将来材料',TimingVisibilityScore:'実現時期',ManagementCredibilityScore:'経営・計画信頼度',ShareholderReturnScore:'株主還元',RiskQualityScore:'リスクの質',ProfitReasonSummary:'増減益理由の根拠',DemandEvidence:'需要・受注の根拠',CatalystSummary:'将来材料の根拠',TimingSummary:'実現時期の根拠',ManagementPlanSummary:'経営・計画の根拠',RiskSummary:'リスクの根拠',ScenarioBreakCondition:'シナリオ崩壊条件',IRNote:'IRメモ',ReviewDate:'評価日'};
function irDetails(detail){const rows=Object.entries(detail||{}).filter(([,v])=>v!=null&&String(v).trim());return rows.map(([key,val])=>`<div class="ir-item"><b>${esc(IR_LABELS[key]||key)}</b><span>${/^https?:\/\//.test(String(val))?`<a href="${esc(val)}" target="_blank" rel="noopener noreferrer">${esc(val)}</a>`:esc(val)}</span></div>`).join('')||'<p class="muted">この銘柄の公式IR評価本文はまだ取得されていません。</p>'}
function priceChart(history,days=365){const raw=(history||[]).map(row=>[String(row[0]),num(row[1])]).filter(x=>x[1]!=null);const a=raw.slice(-Math.max(days,2));if(a.length<2)return '<div class="notice">対象期間の株価履歴は未取得です。架空のチャートは表示しません。</div>';const min=Math.min(...a.map(v=>v[1])),max=Math.max(...a.map(v=>v[1])),range=max-min||1;const points=a.map((v,i)=>`${(15+i*330/(a.length-1)).toFixed(2)},${(115-94*(v[1]-min)/range).toFixed(2)}`).join(' ');return `<div class="chart-wrap"><svg viewBox="0 0 360 138" role="img" aria-label="保存済み終値の推移"><path d="M15 21H345M15 68H345M15 115H345" stroke="#d6e5f9" fill="none"/><polyline points="${points}" fill="none" stroke="#0868f3" stroke-width="2.5" stroke-linejoin="round"/></svg><div class="chart-stat"><span>${esc(a[0][0])}</span><span>安値 ${nice(min)} ／ 高値 ${nice(max)}</span><span>${esc(a[a.length-1][0])}</span></div><p class="muted">保存済み終値の折れ線です。ローソク足・移動平均線ではありません。</p></div>`}
function renderDetail(){const r=computed.find(v=>v.code===selectedCode);if(!r){$('#stockDetail').innerHTML='<div class="panel">銘柄を取得できません。</div>';return}const detailRows=[['基準終値',r.close==null?'未取得':`${nice(r.close)}円`],['目標価格',r.targetPrice==null?'未取得':`${nice(r.targetPrice)}円`],['損切り価格',r.stopPrice==null?'未取得':`${nice(r.stopPrice)}円`],['信用状態',r.creditState||'未取得'],['業種',r.industry||'未取得'],['財務判定',r.financeDecision||'未取得']];$('#stockDetail').innerHTML=`<div class="panel"><div class="header-kicker">${esc(r.code)}</div><h1 class="detail-title">${esc(r.name)}</h1><span class="badge ${cls(r.rating)}">${esc(r.rating)}</span><h2>表示総合点　${r.total==null?'未評価':r.total.toFixed(1)}</h2></div><div class="detail-grid">${detailRows.map(([k,v])=>`<div class="detail-box"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join('')}</div><h2>株価履歴（保存データ）</h2><div class="chart-actions">${[['1M',22],['3M',66],['6M',132],['1Y',260]].map(([lab,n])=>`<button data-chartdays="${n}" ${n===260?'class="active"':''}>${lab}</button>`).join('')}</div><div id="detailChart">${priceChart(r.closeHistory,260)}</div><h2>割安度（点数に使った指標）</h2>${valBlock(r)}<h2>PERなどの推移</h2><div class="chart-actions">${[1,2,3].map(y=>`<button data-peryears="${y}" ${y===3?'class="active"':''}>過去${y}年</button>`).join('')}</div><div id="perChartBox">${perChart(r.perHistory,3)}</div><h2>各軸の評価</h2><div class="panel">${AXES.map(([k,l])=>{const v=num(r.axes?.[k]?.score);return`<div class="axis"><span class="axis-name">${esc(l)}</span><span class="bar"><span style="width:${v==null?0:v}%"></span></span><span class="axis-val">${v==null?'—':v.toFixed(0)}</span></div>`}).join('')}</div><h2>決算・IRの記録</h2><div class="panel">${irDetails(r.irDetail)}</div>`;$$('[data-peryears]').forEach(b=>b.onclick=()=>{$$('[data-peryears]').forEach(x=>x.classList.toggle('active',x===b));$('#perChartBox').innerHTML=perChart(r.perHistory,Number(b.dataset.peryears))});$$('[data-chartdays]').forEach(b=>b.onclick=()=>{$$('[data-chartdays]').forEach(x=>x.classList.toggle('active',x===b));$('#detailChart').innerHTML=priceChart(r.closeHistory,Number(b.dataset.chartdays))});try{cardInDetail(r)}catch(e){}}
function profiles(){try{const a=JSON.parse(localStorage.getItem('jq5a_named_profiles_v102')||'{}');return a&&typeof a==='object'&&!Array.isArray(a)?a:{}}catch{return {}}}
function renderSavedProfiles(){const saved=profiles();$('#savedProfiles').innerHTML=Object.entries(saved).map(([name,values])=>`<div class="saved-profile"><span>★ ${esc(name)}</span><button data-load-name="${esc(name)}">適用</button></div>`).join('')||'<div class="muted">保存済みの設定はありません。</div>';$$('[data-load-name]').forEach(btn=>btn.onclick=()=>{const p=profiles()[btn.dataset.loadName];if(p)applyPreset(p)})}
function saveProfile(){const name=$('#presetName').value.trim(),msg=$('#profileNotice');if(!name||name.length>60){msg.textContent='設定名を入力してください（60文字以内）。';return}const all=profiles();if(name in all||name in PRESETS){msg.textContent='同名の設定が存在します。別名で保存してください。';return}all[name]=weights();try{localStorage.setItem('jq5a_named_profiles_v102',JSON.stringify(all));msg.textContent=`「${name}」をこの携帯に保存しました。`;$('#presetName').value='';renderSavedProfiles()}catch(e){msg.textContent='保存できませんでした。ブラウザの保存設定を確認してください。'}}
function renderUpdate(){const s=DATA||{};const items=[['配信された企業',`${s.rows?.length??0}社`],['分析基準日',s.asOf||'未取得'],['携帯用データ生成日時',String(s.generatedAt||'未取得').replace('T',' ')],['元のファイル','PCの scores_latest.csv'],['配信方式','AES-GCM暗号化'],['更新操作','PC版で実施']];try{items.push(...freshRows())}catch(e){}$('#updateMeta').innerHTML=items.map(([k,v])=>`<div class="meta-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
function buildControls(){
 const w=builtInSettings();$('#weights').innerHTML=AXES.map(([k,l])=>`<label class="weight-row"><span>${esc(l)}</span><input id="w_${k}" type="range" min="0" max="100" step="5" value="${Math.max(0,Math.min(100,w[k]??0))}"><span id="wv_${k}" class="weight-value">${w[k]??0}</span></label>`).join('');for(const [k]of AXES){$('#w_'+k).addEventListener('input',e=>{$('#wv_'+k).textContent=e.target.value;updateTotal();recalc()})}
 $('#presetButtons').innerHTML=Object.keys(PRESETS).map((name,i)=>`<button data-built-in="${i}">${esc(name)}</button>`).join('');$$('[data-built-in]').forEach(b=>b.onclick=()=>applyPreset(PRESETS[Object.keys(PRESETS)[Number(b.dataset.builtIn)]]));
 $('#axisFilters').innerHTML=AXES.map(([k,l])=>`<label>${esc(l)}<input id="f_${k}" type="number" min="0" max="100" value="0"></label>`).join('');
 for(const[k]of AXES)$('#f_'+k).addEventListener('input',renderRank);
 const themes=[...new Set(DATA.rows.map(r=>r.theme).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja'));$('#theme').innerHTML='<option value="">全テーマ</option>'+themes.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('');
 const industries=[...new Set(DATA.rows.map(r=>r.industry).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja'));$('#industry').innerHTML='<option value="">全業種</option>'+industries.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('');
 $('#minCoverage').value=DATA.settings?.min_coverage_pct??60;
 for(const id of ['search','rating','industry','theme','minScore','officialOnly','hideWarning','limit'])$('#'+id).addEventListener(id==='search'?'input':'change',renderRank);
 $('#minScore').addEventListener('input',renderRank);$('#minCoverage').addEventListener('input',recalc);$('#listSearch').addEventListener('input',renderList);
 $('#resetDefault').onclick=()=>applyPreset(builtInSettings());$('#saveProfile').onclick=saveProfile;
 $('#reloadData').onclick=()=>location.reload();$('#backDetail').onclick=()=>navigate(returnPage);
 $('#goGeneral').onclick=()=>{category='GENERAL';navigate('ranking')};$('#goRealestate').onclick=()=>{category='REAL_ESTATE';navigate('ranking')};$('#goFinance').onclick=()=>navigate('finance');
 $$('[data-goto]').forEach(b=>b.onclick=()=>navigate(b.dataset.goto));
 renderSavedProfiles();updateTotal();
}
async function unlock(){const msg=$('#loginError');msg.textContent='';try{DATA=await decrypt($('#password').value);if(!Array.isArray(DATA.rows))throw Error('データの形式が不正です');$('#password').value='';$('#lock').classList.add('hidden');$('#app').classList.remove('hidden');$('#meta').textContent=`基準日 ${DATA.asOf||'未取得'} ／ 配信 ${String(DATA.generatedAt||'').replace('T',' ')}`;buildControls();try{cardsInit()}catch(e3){}recalc();navigate('home');try{freshOnUnlock()}catch(e2){}}catch(e){msg.textContent='パスワードが違うか、配信データを開けません。'+(String(e.message).includes('配信データ')?' data.binを確認してください。':'')}}
$('#unlock').onclick=unlock;$('#password').addEventListener('keydown',e=>{if(e.key==='Enter')unlock()});$('#logout').onclick=()=>{DATA=null;computed=[];$('#app').classList.add('hidden');$('#lock').classList.remove('hidden');try{freshOnLock()}catch(e2){}};
// 旧版のローカルストレージに平文で保存されていた閲覧パスワードは破棄する。
try{localStorage.removeItem('jq5a_pw')}catch{}
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});

/* ===== 2026-11-29 追加：今出ている物が最新かどうかを、どの画面でも分かるようにする =====
   ・この携帯が持っている物の「株価の日」と「作成の日時」を、いつも一番上に出す
   ・公開中の物の日時（build_info.json＝暗号化していない小さなファイル）を取りに行って、比べる
   ・株価の日の後に過ぎた平日を数える（今日の分は平日の16時から数える。祝日は見分けない）
   ・パスワードは今までどおり端末に残さない。入れ替える時は読み直して、パスワードを入れ直す
   ここで失敗しても、今までの画面は止めない（呼ぶ所は全部 try で囲む）。 */
const FRESH={pub:null,ok:null,at:'',busy:false,manual:false,lastTry:0};
const FRESH_WD=['日','月','火','水','木','金','土'],FRESH_CLOSE_MIN=16*60,FRESH_GAP_MS=20000,FRESH_MAX_DAYS=60;
function fYmd(s){const m=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(s??''));return m?[Number(m[1]),Number(m[2]),Number(m[3])]:null}
function fDayNo(p){return Math.round(Date.UTC(p[0],p[1]-1,p[2])/86400000)}
function fDayLabel(n){const d=new Date(n*86400000);return `${d.getUTCMonth()+1}/${d.getUTCDate()}（${FRESH_WD[d.getUTCDay()]}）`}
function fDay(s){const p=fYmd(s);return p?fDayLabel(fDayNo(p)):'未取得'}
function fStamp(s){const p=fYmd(s);if(!p)return '未取得';const t=/[T ](\d{1,2}):(\d{2})/.exec(String(s));return fDayLabel(fDayNo(p))+(t?`${t[1].padStart(2,'0')}:${t[2]}`:'')}
/* 今の日本の日付と時刻（携帯の時計の地域が日本でなくても、日本の時刻で数える） */
function fNow(){const d=new Date(Date.now()+9*3600000);return {day:Math.floor(d.getTime()/86400000),hm:d.getUTCHours()*60+d.getUTCMinutes(),label:`${String(d.getUTCHours()).padStart(2,'0')}:${String(d.getUTCMinutes()).padStart(2,'0')}`}}
function fIsWeekday(n){const w=new Date(n*86400000).getUTCDay();return w>=1&&w<=5}
/* 株価の日の後に過ぎた平日（＝入っていない平日）。今日は、平日の16時を過ぎてから数える */
function fMissing(asOf){const p=fYmd(asOf);if(!p)return null;const now=fNow();let last=now.day;if(!(fIsWeekday(last)&&now.hm>=FRESH_CLOSE_MIN))last-=1;const days=[];for(let d=fDayNo(p)+1;d<=last&&days.length<FRESH_MAX_DAYS;d++)if(fIsWeekday(d))days.push(d);return {days,todayOnly:days.length===1&&days[0]===now.day}}
function fMissText(m){if(!m||!m.days.length)return '';const a=fDayLabel(m.days[0]);if(m.todayOnly)return `今日 ${a}の分`;if(m.days.length===1)return `${a}の分`;return `${a}から ${m.days.length>=FRESH_MAX_DAYS?FRESH_MAX_DAYS+'日ぶん以上':m.days.length+'日ぶん'}`}
function fStatus(asOf){const m=fMissing(asOf);if(!m)return {cls:'',pill:'日付なし',m};if(!m.days.length)return {cls:'ok',pill:'最新',m};if(m.todayOnly)return {cls:'wait',pill:'今日の分はまだ',m};return {cls:'old',pill:`平日${m.days.length>=FRESH_MAX_DAYS?FRESH_MAX_DAYS+'日以上':m.days.length+'日ぶん'}古い`,m}}
function fNewer(){return !!(DATA&&FRESH.pub&&String(FRESH.pub.generatedAt)>String(DATA.generatedAt||''))}
function fHoliday(m){return m&&m.days.length&&!m.todayOnly?'祝日も平日に数えています。':''}
function fLockDom(){if($('#lockFresh'))return;const card=$('.lock-card');if(!card)return;const d=document.createElement('div');d.id='lockFresh';d.className='lock-fresh';const err=$('#loginError');if(err&&err.parentNode===card)card.insertBefore(d,err);else card.appendChild(d)}
function fDom(){
 const meta=$('#meta');
 if(meta&&!$('#fresh')){const box=document.createElement('div');box.id='fresh';box.className='fresh';box.setAttribute('role','status');
  box.innerHTML='<button id="freshMain" class="fresh-main" type="button" aria-label="公開中の物と比べ直す"><span id="freshPill" class="fresh-pill"></span><span id="freshDates" class="fresh-dates"></span></button><div id="freshNote" class="fresh-note"></div><button id="freshNew" class="fresh-new hidden" type="button"></button>';
  meta.insertAdjacentElement('afterend',box);meta.classList.add('hidden');
  $('#freshMain').onclick=()=>freshCheck(true,true);$('#freshNew').onclick=()=>location.reload()}
 const rb=$('#reloadData');
 if(rb&&!$('#freshNow')){const b=document.createElement('button');b.id='freshNow';b.type='button';b.className='wide-btn secondary';b.textContent='公開中の物と今すぐ比べる';rb.insertAdjacentElement('beforebegin',b);b.onclick=()=>freshCheck(true,true)}
}
function fLockRender(){const box=$('#lockFresh');if(!box)return;const p=FRESH.pub;
 if(!p){box.textContent=FRESH.ok===false?'公開中のデータの日付を取れません（通信できません）。':'公開中のデータの日付を確かめています…';return}
 const st=fStatus(p.asOf),miss=fMissText(st.m);
 box.innerHTML=`<b>公開中のデータ：株価の日 ${esc(fDay(p.asOf))}</b>作成 ${esc(fStamp(p.generatedAt))}<br>`+esc((!st.m?'':!st.m.days.length?'最新です。':`${miss}が、まだ公開されていません。`+fHoliday(st.m))+(FRESH.ok===false?'今は通信できません。':''))}
function freshRows(){const p=FRESH.pub;const res=!p?(FRESH.ok===false?'比べられません（通信できません）':'まだ比べていません'):(fNewer()?'新しい物が公開されています':'この携帯の物と同じです')+(FRESH.ok===false?'（今は通信できません）':'');
 return [['公開中の物：株価の日',p?fDay(p.asOf):'未確認'],['公開中の物：作成の日時',p?fStamp(p.generatedAt):'未確認'],['比べた結果',res],['比べた時刻',FRESH.at||'—']]}
function freshRender(){try{
 fLockRender();
 if(!DATA||!$('#fresh'))return;
 const st=fStatus(DATA.asOf),newer=fNewer(),miss=fMissText(st.m),hol=fHoliday(st.m);
 const pill=$('#freshPill'),note=$('#freshNote'),nb=$('#freshNew');
 pill.className='fresh-pill '+(newer?'new':st.cls);pill.textContent=newer?'新しい物あり':st.pill;
 $('#freshDates').innerHTML=`<span class="fresh-day">株価の日 ${esc(fDay(DATA.asOf))}</span><small>作成 ${esc(fStamp(DATA.generatedAt))}</small>`;
 let t='';
 if(FRESH.busy&&(FRESH.ok===null||FRESH.manual))t='公開中の物と比べています…';
 else if(newer)t='';
 else if(FRESH.ok)t=(miss?`${miss}が、まだ公開されていません`:'公開中の物と同じです')+`（${FRESH.at} に比べました）。`+hol;
 else if(FRESH.ok===false)t='公開中の物と比べられません（通信できません）。'+(FRESH.at?`最後に比べたのは ${FRESH.at}。`:'')+(miss?`この携帯の物には、${miss}が入っていません。`+hol:'');
 else t=miss?`この携帯の物には、${miss}が入っていません。`+hol:'';
 note.textContent=t;note.classList.toggle('hidden',!t);
 if(newer)nb.innerHTML=`<b>新しいデータが公開されています</b><span>株価の日 ${esc(fDay(FRESH.pub.asOf))} ／ 作成 ${esc(fStamp(FRESH.pub.generatedAt))}</span><span>ここを押すと読み直します（パスワードを入れ直します）</span>`;
 nb.classList.toggle('hidden',!newer);
 if(currentPage==='update')renderUpdate();
}catch(e){}}
async function freshCheck(force,manual){
 const t=Date.now();if(FRESH.busy||(!force&&Math.abs(t-FRESH.lastTry)<FRESH_GAP_MS))return;
 FRESH.busy=true;FRESH.manual=!!manual;FRESH.lastTry=t;freshRender();
 let timer=null;
 try{const ctl=typeof AbortController==='function'?new AbortController():null;if(ctl)timer=setTimeout(()=>ctl.abort(),12000);
  const r=await fetch('build_info.json?t='+t,ctl?{cache:'no-store',signal:ctl.signal}:{cache:'no-store'});
  if(!r.ok)throw Error('HTTP '+r.status);const j=await r.json();if(!j||!j.generatedAt)throw Error('形式が違います');
  FRESH.pub={generatedAt:String(j.generatedAt),asOf:String(j.asOf??''),count:j.count};FRESH.ok=true;FRESH.at=fNow().label;
 }catch(e){FRESH.ok=false}
 if(timer)clearTimeout(timer);FRESH.busy=false;FRESH.manual=false;freshRender();
}
function freshOnUnlock(){fDom();freshRender();freshCheck(true)}
function freshOnLock(){fLockDom();freshRender();freshCheck(false)}
try{
 fLockDom();freshRender();freshCheck(true);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){freshRender();freshCheck(false)}});
 window.addEventListener('pageshow',()=>{freshRender();freshCheck(false)});
 window.addEventListener('focus',()=>{freshRender();freshCheck(false)});
 window.addEventListener('online',()=>freshCheck(true));
 setInterval(()=>{if(document.visibilityState==='visible'){freshRender();freshCheck(false)}},5*60*1000);
}catch(e){}

/* ===== 2026-12-03 追加（cards v1.0）：会社の中身（カード）と、総合の順位 =====
   ・数字の順位＝PCのアプリが出した一覧（⑤-3〜⑤-6）の並び。ここでは作り直さない
   ・会社の中身と環境の評価＝AIが調べて書いたカード（PCの data/company_cards）。無い会社は「未調査」と出し、数字の順位のまま並べる
   ・総合の点＝数字の点×（1−重さ）＋環境の点×重さ。数字の点は対象の中の順位（1位100点〜最後0点）。PCの engine/cards.py と同じ式
   ここで失敗しても、今までの画面は止めない（呼ぶ所は全部 try で囲む）。 */
const CARD={kind:'seed',top:50,weight:30,dropSemi:false,code:null,from:'cards'};
function cData(){return DATA&&DATA.cards?DATA.cards:null}
function cCard(code){const c=cData();return c&&c.companies?(c.companies[code]||null):null}
function cScore(v){if(v==null||v==='')return null;const x=Number(v);return Number.isFinite(x)?Math.max(-2,Math.min(2,x)):null}
function cEnv(card){const c=cData();if(!c||!card||!card.env)return null;const v=(c.items||[]).map(it=>cScore((card.env[it.key]||{}).s)).filter(x=>x!=null);if(!v.length)return null;return Math.round((50+50*v.reduce((a,b)=>a+b,0)/(2*v.length))*10)/10}
function cDep(card){const v=String(((card||{}).sens||{}).semi?.v||'');if(v.includes('強'))return '強い';if(v.includes('中')||v.includes('少し'))return '中';if(v.includes('薄')||v.includes('無'))return '薄い';return ''}
function cReason(card,limit){const c=cData();if(!c||!card||!card.env)return '';const plus=[],minus=[];(c.items||[]).forEach((it,i)=>{const e=card.env[it.key]||{};const s=cScore(e.s);if(s==null||s===0)return;(s>0?plus:minus).push([-Math.abs(s),i,(s>0?'＋':'−')+String(e.why||it.label)])});const by=(a,b)=>a[0]-b[0]||a[1]-b[1];plus.sort(by);minus.sort(by);const rows=(plus.length&&minus.length)?[plus[0],minus[0]]:(plus.length?plus:minus);return rows.slice(0,limit||2).map(r=>r[2]).join('／')}
function cHeld(){const c=cData();return new Set(((c&&c.lists&&c.lists.hold&&c.lists.hold.rows)||[]).map(r=>r.c))}
/* 一覧（kind）に総合の順位を付ける。top＝数字の上位何社（0なら全部） */
function cCombine(kind,top,weight,dropSemi){const c=cData();const L=c&&c.lists?c.lists[kind]:null;if(!L)return [];
 let rows=[...(L.rows||[])].sort((a,b)=>a.r-b.r).map(r=>({code:r.c,name:r.n,ind:r.i,base:r.r,card:cCard(r.c)}));
 rows.forEach(r=>{r.dep=cDep(r.card)});
 if(dropSemi)rows=rows.filter(r=>r.dep!=='強い');
 if(top>0)rows=rows.slice(0,top);
 const n=rows.length,w=Math.max(0,Math.min(100,Number(weight)||0))/100;
 rows.forEach((r,i)=>{r.pos=i+1;r.numPt=n===1?100:100*(1-i/(n-1));r.env=cEnv(r.card);r.done=r.env!=null;r.total=r.numPt*(1-w)+(r.env==null?50:r.env)*w});
 rows.sort((a,b)=>(b.total-a.total)||(a.pos-b.pos));
 rows.forEach((r,i)=>{r.rank=i+1;r.move=r.pos-r.rank;r.reason=r.done?cReason(r.card,2):'未調査（数字の順位のまま）'});
 return rows}
function cMove(v){return v>0?`<span class="cd-move up">↑${v}</span>`:v<0?`<span class="cd-move down">↓${-v}</span>`:'<span class="cd-move">→</span>'}
function cRowHtml(r,held){return `<button class="cd-row" data-card="${esc(r.code)}"><span class="cd-rank"><b>${r.rank}</b><small>位</small></span><span class="cd-main"><b>${esc(r.code)}　${esc(r.name)}</b><small>${esc(r.ind||'業種未取得')}　／　数字 ${r.base}位 ${cMove(r.move)}${held.has(r.code)?' <span class="cd-tag held">持ち株</span>':''}${r.dep==='強い'?' <span class="cd-tag">半導体・AI頼り</span>':''}</small><span class="cd-why ${r.done?'':'none'}">${esc(r.reason)}</span>${aiCk(r.code)?`<span class="cd-why">${aiTag(r.code)} ${esc(aiCk(r.code).why||'')}</span>`:''}</span><span class="cd-env ${r.done?'':'none'}">${r.done?`環境<b>${Math.round(r.env)}</b><small>${esc((r.card||{}).status||'仮')}</small>`:'未調査'}</span></button>`}
function renderCards(){const c=cData(),box=$('#cardsResults'),info=$('#cardsInfo');if(!box)return;
 if(!c){box.innerHTML='<div class="notice">会社のカードと一覧は、まだ配信されていません（PCのアプリを新しくしてから「すべて更新」を押すと入ります）。</div>';$('#cardsKinds').innerHTML='';const c0=$('#cardsCount');if(c0)c0.textContent='';info.textContent='';return}
 $('#cardsKinds').innerHTML=(c.kinds||[]).map(k=>`<button data-cd-kind="${esc(k.key)}" ${k.key===CARD.kind?'class="active"':''}>${esc(k.label)}</button>`).join('');
 $$('[data-cd-kind]').forEach(b=>b.onclick=()=>{CARD.kind=b.dataset.cdKind;renderCards()});
 const L=(c.lists||{})[CARD.kind]||{rows:[]};const q=$('#cardsSearch').value.trim().toLowerCase();const held=cHeld();
 const rows=cCombine(CARD.kind,CARD.kind==='hold'?0:CARD.top,CARD.weight,CARD.dropSemi);const done=rows.filter(r=>r.done).length;
 const cnt=$('#cardsCount');if(cnt)cnt.innerHTML=`<b>${rows.length}社</b>（調査済み ${done}社・未調査 ${rows.length-done}社）　株価の日 ${esc(L.asOf?fDay(L.asOf):'未取得')}`;info.innerHTML=`<p>数字の順位（PCのアプリ）に、今の環境の評価（AIが調べたカード）を足した順位です。</p><p>総合の点＝数字の点×${100-CARD.weight}%＋環境の点×${CARD.weight}%。数字の点は、対象の中の順位（1位100点〜最後0点）。環境の点は、5つの項目の点（+2〜−2）の平均を50点を真ん中にして直した物。</p><p>未調査の会社は、環境50点（真ん中）で並べます。</p><p>環境の点の下の字：<b>確</b>＝会社の資料の本文で確かめた／<b>仮</b>＝会社ごとの決算の記事を確かめた／<b>下書き</b>＝会社ごとの記事はまだ確かめていない（アプリの決算の数字と業種の記事で書いた）。</p><p>数字の並び：${esc(L.order||'')}</p><p>元の一覧：${esc(L.file||'')}　／　カードの一番新しい調べた日 ${esc((c.meta||{}).newest||'—')}</p>`;
 let show=rows;if(q){show=rows.filter(r=>(r.code+' '+r.name).toLowerCase().includes(q));
  /* 検索は、対象の外の会社・一覧に無いカードも探す */
  const seen=new Set(show.map(r=>r.code));const extra=[];
  for(const k of Object.keys(c.lists||{}))for(const r of (c.lists[k].rows||[]))if(!seen.has(r.c)&&(r.c+' '+r.n).toLowerCase().includes(q)){seen.add(r.c);extra.push({code:r.c,name:r.n,ind:r.i})}
  for(const code of Object.keys(c.companies||{}))if(!seen.has(code)&&(code+' '+(c.companies[code].name||'')).toLowerCase().includes(q)){seen.add(code);extra.push({code,name:c.companies[code].name||'',ind:''})}
  box.innerHTML=(show.map(r=>cRowHtml(r,held)).join('')||'')+(extra.length?`<h2>対象の外で見つかった会社</h2>`+extra.slice(0,40).map(r=>`<button class="cd-row" data-card="${esc(r.code)}"><span class="cd-rank"><small>—</small></span><span class="cd-main"><b>${esc(r.code)}　${esc(r.name)}</b><small>${esc(r.ind||'')}</small></span><span class="cd-env ${cCard(r.code)?'':'none'}">${cCard(r.code)?'カードあり':'未調査'}</span></button>`).join(''):'')||'<div class="panel">該当する会社がありません。</div>';
 }else box.innerHTML=show.map(r=>cRowHtml(r,held)).join('')||'<div class="panel">この一覧は、まだ配信されていません。</div>';
 $$('#cardsResults [data-card]').forEach(b=>b.onclick=()=>openCard(b.dataset.card,'cards'))}
function openCard(code,from){CARD.code=code;CARD.from=from||'cards';navigate('card')}
function cName(code){const c=cData();const k=cCard(code);if(k&&k.name)return k.name;for(const key of Object.keys((c&&c.lists)||{})){const r=(c.lists[key].rows||[]).find(x=>x.c===code);if(r)return r.n}const r=computed.find(v=>v.code===code);return r?r.name:''}
function cInd(code){const c=cData();for(const key of Object.keys((c&&c.lists)||{})){const r=(c.lists[key].rows||[]).find(x=>x.c===code);if(r&&r.i)return r.i}return ''}
function cList(items,cls){const a=(items||[]).filter(x=>String(x||'').trim());return a.length?`<ul class="cd-ul ${cls||''}">${a.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p class="muted">記載なし</p>'}
function cSources(card){const a=(card&&card.sources)||[];if(!a.length)return '<p class="muted">出所の記載なし</p>';return a.map(s=>{const t=esc(s.t||s.u||''),d=s.d?`（${esc(s.d)}）`:'';return `<div class="ir-item">${/^https?:\/\//.test(String(s.u||''))?`<a href="${esc(s.u)}" target="_blank" rel="noopener noreferrer">${t}</a>`:t}<span>${d}</span></div>`}).join('')}
function cSector(key){const c=cData();const s=c&&c.sectors?c.sectors[key]:null;if(!s)return `<p class="muted">業種のカード「${esc(key)}」は、まだありません（未調査）。</p>`;
 return `<div class="panel"><h2>${esc(s.name||key)}</h2><p class="muted">調べた日 ${esc(s.checked||'—')}</p>${s.now?`<p><b>今</b>　${esc(s.now)}</p>`:''}${s.future?`<p><b>これから</b>　${esc(s.future)}</p>`:''}<h3>追い風</h3>${cList(s.tail,'tail')}<h3>向かい風</h3>${cList(s.head,'head')}<details><summary>業種のカードの出所</summary>${cSources(s)}</details></div>`}
function cScoreChip(s){if(s==null)return '<span class="cd-chip na">—</span>';const t=(s>0?'+':'')+s;return `<span class="cd-chip ${s>0?'pos':s<0?'neg':'zero'}">${t}</span>`}
function renderCard(){const c=cData(),box=$('#cardDetail');if(!box)return;const code=CARD.code;if(!c||!code){box.innerHTML='<div class="panel">会社を選んでください。</div>';return}
 const card=cCard(code),name=cName(code),ind=cInd(code),held=cHeld().has(code);const env=cEnv(card);
 let h=`<div class="panel"><div class="cd-kicker">${esc(code)}${ind?'　'+esc(ind):''}</div><h1 class="detail-title">${esc(name)}</h1>${held?'<span class="cd-tag held">持ち株</span> ':''}${card?`<span class="badge neutral">調査済み（${esc(card.status||'仮')}）</span>`:'<span class="badge unknown">未調査</span>'}${card?`<p class="muted">調べた日 ${esc(card.checked||'—')}　／　調べの元：${esc(card.basis||'—')}　／　次に調べ直す時：${esc(card.next||'次の決算')}</p>`:''}${aiCk(code)?`<div class="cd-ai"><b>AIの点検</b>　${aiTag(code)}<p class="cd-text">${esc(aiCk(code).why||'')}</p><p class="muted">次の決算：${esc(aiCk(code).next||'—')}　／　AIの案。決めるのはオーナー</p></div>`:'<p class="muted">AIの点検：まだ</p>'}</div>`;
 if(!card)h+='<div class="notice">この会社は、まだ調べていません。総合の順位は、数字の順位のまま並べています。</div>';
 else{
  h+=`<h2>何の会社か</h2><div class="panel cd-text">${esc(card.what||'記載なし')}</div><h2>何で稼いでいるか</h2><div class="panel cd-text">${esc(card.earn||'記載なし')}</div>`;
  h+=`<h2>今の追い風</h2><div class="panel">${cList(card.tail,'tail')}</div><h2>今の向かい風</h2><div class="panel">${cList(card.head,'head')}</div>`;
  h+=`<h2>金利・円高・半導体に強いか弱いか</h2><div class="panel">${(c.sens||[]).map(it=>{const v=(card.sens||{})[it.key]||{};return `<div class="cd-line"><div class="cd-line-head"><span>${esc(it.label)}</span><b>${esc(v.v||'—')}</b></div>${v.why?`<small>${esc(v.why)}</small>`:''}</div>`}).join('')}</div>`;
  h+=`<h2>環境の評価（5つ）</h2><div class="panel">${(c.items||[]).map(it=>{const e=(card.env||{})[it.key]||{};const s=cScore(e.s);return `<div class="cd-line"><div class="cd-line-head"><span>${esc(it.label)}</span>${cScoreChip(s)}</div>${e.why?`<small>${esc(e.why)}</small>`:(s==null?'<small>この会社には当てはまらない（平均に入れない）</small>':'')}</div>`}).join('')}<p class="cd-envline">環境の点　<b>${env==null?'—':env}</b>　<small>（50点が真ん中。+2 はっきり追い風 〜 −2 はっきり向かい風）</small></p></div>`}
 /* 順位（入っている一覧ごと） */
 const lines=[];for(const k of (c.kinds||[])){const L=(c.lists||{})[k.key];if(!L)continue;const base=(L.rows||[]).find(x=>x.c===code);if(!base)continue;const rows=cCombine(k.key,k.key==='hold'?0:CARD.top,CARD.weight,false);const hit=rows.find(x=>x.code===code);lines.push(`<div class="meta-row"><span>${esc(k.label)}</span><b>数字 ${base.r}位 → ${hit?`総合 ${hit.rank}位（${rows.length}社の中）`:`対象の外（数字の上位${CARD.top}社に入っていない）`}</b></div>`)}
 if(lines.length)h+=`<h2>数字の順位と総合の順位</h2><div class="panel">${lines.join('')}<p class="muted">環境の重さ ${CARD.weight}%。</p></div>`;
 const n=(c.nums||{})[code];if(n)h+=`<h2>主な数字（アプリ）</h2><div class="detail-grid">${Object.entries(n).map(([k,v])=>`<div class="detail-box"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join('')}</div><p class="muted">出所：${esc((c.numsInfo||{}).file||'')}</p>`;
 if(card&&card.sector)h+=`<h2>業種の今</h2>${cSector(card.sector)}`;
 if(card)h+=`<h2>出所</h2><div class="panel">${cSources(card)}</div>`;
 if(computed.find(v=>v.code===code))h+=`<button class="wide-btn primary" id="cardToDetail">チャート・割安度など、数字の詳細を見る ›</button>`;
 box.innerHTML=h;const b=$('#cardToDetail');if(b)b.onclick=()=>openDetail(code,'card')}
/* 150社の詳細の一番上に、カードの要点を出す */
function cardInDetail(r){const c=cData();const box=$('#stockDetail');if(!c||!box||!r)return;const old=$('#cardInDetail');if(old)old.remove();const card=cCard(r.code);const d=document.createElement('div');d.id='cardInDetail';d.className='panel cd-mini';
 if(card){const env=cEnv(card);d.innerHTML=`<h2>何の会社か</h2><p class="cd-text">${esc(card.what||'')}</p>${cReason(card,2)?`<p class="cd-why">${esc(cReason(card,2))}</p>`:''}<p class="muted">環境の点 ${env==null?'—':env}　／　調べた日 ${esc(card.checked||'—')}（${esc(card.status||'仮')}）</p>${aiLine(r.code)}<button class="stock-action" id="detailToCard">会社の中身を全部見る ›</button>`}
 else d.innerHTML='<h2>何の会社か</h2><p class="muted">この会社は、まだ調べていません（未調査）。</p>';
 const first=box.firstElementChild;if(first)first.insertAdjacentElement('afterend',d);else box.appendChild(d);
 const b=$('#detailToCard');if(b)b.onclick=()=>openCard(r.code,'detail')}
function cardsInit(){const c=cData();const st=$('#cardsStatus');
 if(st){if(c){st.textContent=`カード ${(c.meta||{}).nCompanies??0}社・AIの判定 ${(c.meta||{}).nChecks??0}社`;st.className='status ok'}else{st.textContent='未配信';st.className='status pending'}}
 if(c&&c.defaults){CARD.top=Number(c.defaults.top)||50;CARD.weight=Number(c.defaults.weight)||30}
 const t=$('#cardsTop'),w=$('#cardsWeight'),d=$('#cardsDropSemi'),q=$('#cardsSearch'),bk=$('#backCard');
 if(t){t.value=String(CARD.top);t.onchange=()=>{CARD.top=Number(t.value)||50;renderCards()}}
 if(w){w.value=String(CARD.weight);w.onchange=()=>{CARD.weight=Number(w.value)||0;renderCards()}}
 if(d){d.checked=false;CARD.dropSemi=false;d.onchange=()=>{CARD.dropSemi=d.checked;renderCards()}}
 if(q)q.oninput=()=>renderCards();
 if(bk)bk.onclick=()=>{if(CARD.from==='detail'){navigate('detail');renderDetail()}else navigate('cards')}}
