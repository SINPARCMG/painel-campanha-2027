/* Painel da Campanha: lê os eventos da planilha (via /api/dados) e monta os relatórios no navegador. */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const fmt = n => Number(n).toLocaleString('pt-BR');
const pct = (a, b) => b ? (100 * a / b).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '–';
const mmss = s => s == null || isNaN(s) ? '–' : (s >= 3600 ? Math.floor(s / 3600) + 'h ' : '') + Math.floor((s % 3600) / 60) + 'min ' + String(Math.round(s % 60)).padStart(2, '0') + 's';

const SITE_PADRAO = 'https://sinparcmg.github.io/52-campanha-popularizacao-teatro-danca-programa/';
const CATEGORIAS = { 'teatro-adulto': 'Teatro adulto', 'teatro-infantil': 'Teatro infantil', 'danca': 'Dança', 'stand-up': 'Stand-up' };
const ABAS = { espetaculos: 'Espetáculos (lista)', teatros: 'Teatros', ingressos: 'Ingressos' };
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

let TODOS = [], VISAO = [], ABA = 'resumo', RODOU = false;

/* ---------- entrada ---------- */
async function iniciar() {
  const r = await fetch('/api/dados', { credentials: 'same-origin' });
  if (r.status === 401) return mostrarLogin();
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { mostrarApp(); $('#conteudo').innerHTML = `<div class="aviso"><b>Não deu para carregar os dados.</b><br>${esc(j.erro || r.status)}</div>`; return; }
  carregarDados(j);
  mostrarApp();
  filtrar();
}
function mostrarLogin() { $('#app').hidden = true; $('#login').hidden = false; document.querySelector('[name=usuario]').focus(); }
function mostrarApp() { $('#login').hidden = true; $('#app').hidden = false; }

$('#f-login').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target); $('#erro-login').textContent = '';
  const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(f)) });
  if (r.ok) { e.target.reset(); iniciar(); } else $('#erro-login').textContent = (await r.json().catch(() => ({}))).erro || 'Não foi possível entrar.';
});
$('#b-sair').addEventListener('click', async () => { await fetch('/api/logout', { method: 'POST' }); location.reload(); });
$('#b-atualizar').addEventListener('click', async () => { $('#status').textContent = 'Atualizando…'; await iniciar(); });

function carregarDados(j) {
  const ix = Object.fromEntries(j.cols.map((c, i) => [c, i]));
  TODOS = j.rows.map(r => {
    const o = {}; for (const c of j.cols) o[c] = String(r[ix[c]] ?? '');
    o.t = new Date(o.data_hora); return o;
  }).filter(o => !isNaN(o.t) && o.evento);
  NOMES = null;
  const cont = {}; for (const o of TODOS) { const k = o.origem || ''; (cont[k] ||= new Set()).add(o.sessao); }
  const sel = $('#origem'), atual = sel.value;
  sel.innerHTML = '<option value="">Todas</option><option value="__direto">Sem origem (acesso direto)</option>' +
    Object.keys(cont).filter(Boolean).sort().map(k => `<option value="${esc(k)}">${esc(k)} (${cont[k].size})</option>`).join('');
  sel.value = [...sel.options].some(o => o.value === atual) ? atual : '';
}

/* ---------- filtros ---------- */
function filtrar() {
  const p = $('#periodo').value, o = $('#origem').value;
  $('#datas').hidden = p !== 'custom';
  const agora = new Date(), ini0 = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  let de = null, ate = null;
  if (p === 'hoje') de = ini0;
  else if (p === '7' || p === '30') de = new Date(ini0.getTime() - (Number(p) - 1) * 864e5);
  else if (p === 'custom') { if ($('#de').value) de = new Date($('#de').value + 'T00:00:00'); if ($('#ate').value) ate = new Date($('#ate').value + 'T23:59:59'); }
  VISAO = TODOS.filter(r => (!de || r.t >= de) && (!ate || r.t <= ate) && (!o || (o === '__direto' ? !r.origem : r.origem === o)));
  $('#status').textContent = `${fmt(VISAO.length)} registros · atualizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  desenhar();
}
['periodo', 'origem', 'de', 'ate'].forEach(id => $('#' + id).addEventListener('change', filtrar));
document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => {
  ABA = b.dataset.aba; document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b)); desenhar(); scrollTo(0, 0);
}));

/* ---------- cálculos ---------- */
const doTipo = (...t) => VISAO.filter(r => t.includes(r.evento));
function contar(lista, chave) {
  const m = new Map();
  for (const r of lista) { const k = typeof chave === 'function' ? chave(r) : r[chave]; if (k) m.set(k, (m.get(k) || 0) + 1); }
  return [...m].sort((a, b) => b[1] - a[1]);
}
const sessoes = lista => new Set(lista.map(r => r.sessao).filter(Boolean));
function tempos() {
  const m = new Map();
  for (const r of VISAO) if (r.evento === 'tempo') { const s = Number(r.extra); if (s > 0 && s < 4 * 3600) m.set(r.sessao, Math.max(m.get(r.sessao) || 0, s)); }
  return [...m.values()];
}
const media = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
function porSessao(fn) { // quantas sessões por valor (cada sessão conta uma vez, pelo primeiro registro)
  const vistos = new Map();
  for (const r of VISAO) if (r.sessao && !vistos.has(r.sessao)) vistos.set(r.sessao, r);
  const m = new Map(); for (const r of vistos.values()) { const k = fn(r); if (k) m.set(k, (m.get(k) || 0) + 1); }
  return [...m].sort((a, b) => b[1] - a[1]);
}
const rotuloOrigem = r => r.origem || '(acesso direto)';
function rotuloReferrer(h) {
  h = (h || '').toLowerCase();
  if (!h) return 'Direto / QR Code / link';
  if (/instagram/.test(h)) return 'Instagram';
  if (/whatsapp|wa\.me/.test(h)) return 'WhatsApp';
  if (/facebook|fb\.com/.test(h)) return 'Facebook';
  if (/google/.test(h)) return 'Google';
  if (/t\.co|twitter|x\.com/.test(h)) return 'X / Twitter';
  if (/github\.io/.test(h)) return 'Site da campanha (interno)';
  return h.replace(/^www\./, '');
}

/* ---------- peças de tela ---------- */
function barras(entradas, { max = 10, sufixo = '', rotulo = x => x } = {}) {
  const e = entradas.slice(0, max);
  if (!e.length) return '<div class="vazio">Sem dados ainda.</div>';
  const m = Math.max(...e.map(x => x[1]));
  return '<div class="barras">' + e.map(([k, n]) => `<div class="lin"><span class="nome" title="${esc(rotulo(k))}">${esc(rotulo(k))}</span><span class="trilho"><i style="width:${Math.max(2, 100 * n / m)}%"></i></span><span class="n">${fmt(n)}${sufixo}</span></div>`).join('') + '</div>';
}
const bloco = (titulo, html, nota = '') => `<div class="bloco"><h3>${esc(titulo)}</h3>${html}${nota ? `<p class="nota">${nota}</p>` : ''}</div>`;
const kpi = (n, rot, dest) => `<div class="kpi${dest ? ' dest' : ''}"><b>${n}</b><span>${esc(rot)}</span></div>`;
function colunas(itens) { // [[rótulo, valor]]
  const m = Math.max(1, ...itens.map(i => i[1]));
  return '<div class="colunas">' + itens.map(([k, n]) => `<div class="col" title="${esc(k)}: ${n}"><em>${n || ''}</em><i style="height:${100 * n / m * .72}%"></i><small>${esc(k)}</small></div>`).join('') + '</div>';
}
let NOMES = null; // id -> título, montado uma vez por carga
const titulosDe = id => (NOMES ||= new Map(TODOS.filter(x => x.espetaculo && x.titulo).map(x => [x.espetaculo, x.titulo]))).get(id) || id;
const rotEsp = id => titulosDe(id);

/* ---------- seções ---------- */
function secResumo() {
  const ses = sessoes(VISAO).size, ab = doTipo('ver_espetaculo'), co = doTipo('comprar'), wa = doTipo('whatsapp'), cp = doTipo('copiar_link');
  const t = tempos(), viaWpp = sessoes(VISAO.filter(r => r.origem === 'compartilhar')).size;
  const porDia = new Map(), visto = new Set();
  for (const r of VISAO) if (r.sessao && !visto.has(r.sessao)) { visto.add(r.sessao); const k = r.data_hora.slice(0, 10); porDia.set(k, (porDia.get(k) || 0) + 1); }
  const dd = [...porDia].sort((a, b) => a[0].localeCompare(b[0])).map(([k, n]) => [k.slice(8) + '/' + k.slice(5, 7), n]);
  return `<h2>Resumo</h2><div class="kpis">
    ${kpi(fmt(ses), 'Visitas (sessões)', 1)}${kpi(fmt(ab.length), 'Espetáculos abertos')}
    ${kpi(fmt(co.length), 'Cliques em “Comprar ingresso”', 1)}${kpi(pct(sessoes(co).size, ses), 'Visitas que clicaram em comprar')}
    ${kpi(fmt(wa.length), 'Cliques em compartilhar (WhatsApp)')}${kpi(fmt(cp.length), 'Links copiados')}
    ${kpi(fmt(viaWpp), 'Visitas vindas de link compartilhado')}${kpi(mmss(media(t)), 'Tempo médio no programa')}</div>
  <h2>Visitas por dia</h2><div class="bloco">${dd.length ? colunas(dd) : '<div class="vazio">Sem dados ainda.</div>'}</div>
  <div class="grade" style="margin-top:14px">
    ${bloco('Espetáculos mais acessados', barras(contar(ab, 'espetaculo'), { max: 5, rotulo: rotEsp }))}
    ${bloco('Mais compartilhados (WhatsApp + link)', barras(contar([...wa, ...cp], 'espetaculo'), { max: 5, rotulo: rotEsp }))}
    ${bloco('Mais cliques em comprar', barras(contar(co, 'espetaculo'), { max: 5, rotulo: rotEsp }))}</div>`;
}

function secEspetaculos() {
  const ids = [...new Set(VISAO.map(r => r.espetaculo).filter(Boolean))];
  const c = t => { const m = new Map(); for (const r of VISAO) if (r.evento === t && r.espetaculo) m.set(r.espetaculo, (m.get(r.espetaculo) || 0) + 1); return m; };
  const A = c('ver_espetaculo'), C = c('comprar'), W = c('whatsapp'), L = c('copiar_link'), V = c('video'), Z = c('waze'), M = c('maps');
  const linhas = ids.map(id => ({ id, a: A.get(id) || 0, c: C.get(id) || 0, w: W.get(id) || 0, l: L.get(id) || 0, v: V.get(id) || 0, z: (Z.get(id) || 0) + (M.get(id) || 0) })).sort((x, y) => y.a - x.a || y.c - x.c);
  const co = doTipo('comprar'), wa = doTipo('whatsapp');
  const porLocal = contar(co, 'local');
  return `<h2>Espetáculos</h2><div class="grade">
    ${bloco('Mais acessados', barras(contar(doTipo('ver_espetaculo'), 'espetaculo'), { max: 10, rotulo: rotEsp }))}
    ${bloco('Mais compartilhados no WhatsApp', barras(contar(wa, 'espetaculo'), { max: 10, rotulo: rotEsp }), 'Conta cada clique no botão Compartilhar. A planilha não vê se a pessoa enviou a mensagem.')}
    ${bloco('Mais cliques em comprar', barras(contar(co, 'espetaculo'), { max: 10, rotulo: rotEsp }), 'Clique no botão que leva ao site de vendas, não é venda confirmada.')}
    ${bloco('De onde vieram os cliques em comprar', barras(porLocal, { max: 6, rotulo: x => ({ card: 'Lista (card)', detalhe: 'Página do espetáculo', topo: 'Topo do espetáculo', fim: 'Fim do espetáculo' }[x] || x) }))}</div>
  <h2>Todos os espetáculos</h2><div class="bloco" style="overflow:auto"><table><thead><tr><th>Espetáculo</th><th class="n">Acessos</th><th class="n">WhatsApp</th><th class="n">Link copiado</th><th class="n">Cliques comprar</th><th class="n">Comprar / acessos</th><th class="n">Vídeos</th><th class="n">Waze/Maps</th></tr></thead><tbody>` +
    (linhas.map(l => `<tr><td>${esc(rotEsp(l.id))}</td><td class="n">${l.a}</td><td class="n">${l.w}</td><td class="n">${l.l}</td><td class="n">${l.c}</td><td class="n">${pct(l.c, l.a)}</td><td class="n">${l.v}</td><td class="n">${l.z}</td></tr>`).join('') || '<tr><td colspan="8" class="vazio">Sem dados ainda.</td></tr>') + '</tbody></table></div>';
}

function secNavegacao() {
  const filtros = (l) => contar(doTipo('filtro').filter(r => r.local === l), 'extra');
  const comprasCat = contar(doTipo('comprar'), r => CATEGORIAS[r.categoria] || r.categoria);
  const comprasGen = contar(doTipo('comprar'), 'genero');
  const cliquesCat = filtros('categoria').map(([k, n]) => [CATEGORIAS[k] || (k === 'todos' ? 'Todos' : k), n]);
  const buscas = contar(doTipo('busca'), r => norm(r.extra));
  const titulos = [...new Map(TODOS.filter(r => r.espetaculo && r.titulo).map(r => [r.espetaculo, r.titulo])).values()];
  const achados = new Map();
  for (const [termo, n] of buscas) {
    const palavras = termo.split(' ').filter(p => p.length > 1);
    for (const t of titulos) { const nt = norm(t); if (nt.includes(termo) || (palavras.length && palavras.every(p => nt.includes(p)))) achados.set(t, (achados.get(t) || 0) + n); }
  }
  const tem = tempos();
  const faixas = [['< 30s', 0, 30], ['30s–1min', 30, 60], ['1–3 min', 60, 180], ['3–10 min', 180, 600], ['> 10 min', 600, 1e9]].map(([k, a, b]) => [k, tem.filter(s => s >= a && s < b).length]);
  const abas = [['Início (visitas)', sessoes(doTipo('visita')).size], ...contar(doTipo('aba'), 'extra').map(([k, n]) => ['Aba ' + (ABAS[k] || k), n])];
  const paginas = contar(doTipo('ver_espetaculo'), 'espetaculo').map(([k, n]) => [rotEsp(k), n]);
  return `<h2>Páginas mais visitadas</h2><div class="grade">
    ${bloco('Abas do programa', barras(abas.sort((a, b) => b[1] - a[1]), { max: 8 }), 'As abas são os “menus” do topo do programa.')}
    ${bloco('Páginas de espetáculos', barras(paginas, { max: 10 }))}</div>
  <h2>Cliques nos menus e filtros</h2><div class="grade">
    ${bloco('Gêneros mais clicados', barras(filtros('genero'), { max: 10 }), 'Ex.: Comédia, Drama, Contemporâneo…')}
    ${bloco('Categorias mais clicadas', barras(cliquesCat, { max: 6 }))}
    ${bloco('Cliques em comprar por categoria', barras(comprasCat, { max: 6 }))}
    ${bloco('Cliques em comprar por gênero', barras(comprasGen, { max: 10 }), 'Só aparece a partir da atualização do site que registra o gênero.')}
    ${bloco('Tipos mais clicados', barras(filtros('tipo'), { max: 6 }))}
    ${bloco('Dias mais clicados', barras(filtros('dia'), { max: 8 }))}
    ${bloco('Teatros mais filtrados', barras(filtros('teatro'), { max: 8 }))}
    ${bloco('Abriram Waze / Maps', barras(contar(doTipo('waze', 'maps'), 'extra'), { max: 8 }), 'Por teatro.')}</div>
  <h2>Busca</h2><div class="grade">
    ${bloco('Termos mais pesquisados', barras(buscas, { max: 15 }))}
    ${bloco('Espetáculos mais procurados na busca', barras([...achados].sort((a, b) => b[1] - a[1]), { max: 10 }), 'Espetáculos cujo nome contém os termos buscados.')}</div>
  <h2>Tempo no programa</h2><div class="grade">
    ${bloco('Tempo médio por visita', `<div class="kpis">${kpi(mmss(media(tem)), 'Média')}${kpi(mmss(tem.length ? [...tem].sort((a, b) => a - b)[Math.floor(tem.length / 2)] : null), 'Mediana')}${kpi(fmt(tem.length), 'Visitas medidas')}</div>`, 'Conta só o tempo com a tela aberta, medido pelo site. Visitas anteriores à atualização do site não têm tempo.')}
    ${bloco('Distribuição', barras(faixas, { max: 5 }))}</div>`;
}

function secPublico() {
  const ses = sessoes(VISAO).size, viaWpp = sessoes(VISAO.filter(r => r.origem === 'compartilhar')).size, wa = doTipo('whatsapp').length;
  const hora = Array.from({ length: 24 }, (_, h) => [String(h).padStart(2, '0'), 0]), sem = DIAS.map(d => [d.slice(0, 3), 0]);
  const visto = new Set();
  for (const r of VISAO) if (r.sessao && !visto.has(r.sessao)) { visto.add(r.sessao); hora[Number(r.data_hora.slice(11, 13))][1]++; sem[r.t.getDay()][1]++; }
  return `<h2>WhatsApp e links compartilhados</h2><div class="kpis">
    ${kpi(fmt(wa), 'Cliques em compartilhar no WhatsApp', 1)}${kpi(fmt(doTipo('copiar_link').length), 'Links copiados')}
    ${kpi(fmt(viaWpp), 'Pessoas que abriram um link compartilhado', 1)}${kpi(pct(viaWpp, ses), 'Das visitas vieram de link compartilhado')}</div>
  <p class="nota">“Link compartilhado” = acessos com origem <b>compartilhar</b>, que é o que o link enviado pelo botão de compartilhar carrega (WhatsApp, Instagram, e-mail…).</p>
  <h2>Perfil do público</h2><div class="grade">
    ${bloco('Aparelho', barras(porSessao(r => r.dispositivo), { max: 4 }))}
    ${bloco('Sistema', barras(porSessao(r => r.sistema), { max: 6 }), 'A partir da atualização do site.')}
    ${bloco('Idioma do aparelho', barras(porSessao(r => r.idioma), { max: 6 }))}
    ${bloco('De onde vieram', barras(porSessao(r => rotuloReferrer(r.referrer)), { max: 8 }))}
    ${bloco('Origem (QR Codes e links)', barras(porSessao(rotuloOrigem), { max: 10 }))}
    ${bloco('Dia da semana', colunas(sem))}
    ${bloco('Hora do dia (início da visita)', colunas(hora))}</div>
  <p class="nota">O site não coleta nome, e-mail, idade, gênero nem localização: o perfil mostra só aparelho, sistema, idioma, origem e horários, o que protege o público e dispensa aviso de cookies. Dados demográficos exigiriam uma pesquisa à parte.</p>`;
}

/* ---------- QR Codes ---------- */
const slug = s => norm(s).replace(/ /g, '-').slice(0, 40);
const lerQRs = () => { try { return JSON.parse(localStorage.getItem('qrs') || '[]'); } catch { return []; } };
const gravarQRs = l => { try { localStorage.setItem('qrs', JSON.stringify(l)); } catch { /* sem armazenamento */ } };
const urlQR = (base, s) => { const u = new URL(base); u.searchParams.set('origem', 'qr-' + s); return u.href; };
function qrObj(url) { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q; }
function qrSvg(url) { return qrObj(url).createSvgTag({ cellSize: 8, margin: 4, scalable: true }); }

function secQR() {
  const salvos = lerQRs(), base = localStorage.getItem('qrBase') || SITE_PADRAO;
  const nomesSalvos = new Map(salvos.map(q => [q.slug, q]));
  const vistos = [...new Set(TODOS.map(r => r.origem).filter(o => o.startsWith('qr-')))].map(o => o.slice(3));
  const todos = [...salvos, ...vistos.filter(s => !nomesSalvos.has(s)).map(s => ({ nome: s, slug: s, url: urlQR(base, s), detectado: true }))];
  const cards = todos.map((q, i) => {
    const doQR = VISAO.filter(r => r.origem === 'qr-' + q.slug);
    const ses = sessoes(doQR).size, comp = doQR.filter(r => r.evento === 'comprar').length, t = (() => { const m = new Map(); for (const r of doQR) if (r.evento === 'tempo') m.set(r.sessao, Math.max(m.get(r.sessao) || 0, Number(r.extra))); return media([...m.values()]); })();
    return `<div class="qr"><div data-svg="${i}">${qrSvg(q.url)}</div><b>${esc(q.nome)}</b><small>${esc(q.url)}</small>
      <div class="m"><span><b>${fmt(ses)}</b> acessos</span><span><b>${fmt(comp)}</b> cliques comprar</span><span><b>${mmss(t)}</b></span></div>
      <div class="b no-print"><button data-png="${i}">PNG</button><button data-svg-dl="${i}">SVG</button><button data-copy="${i}">Copiar link</button>${q.detectado ? '' : `<button data-del="${i}">Remover</button>`}</div></div>`;
  }).join('');
  window.__qrs = todos;
  return `<h2>QR Codes</h2><div class="bloco no-print"><h3>Criar um QR Code</h3>
    <form id="f-qr" class="qr-form"><label>Nome (onde vai ser usado)<input id="qr-nome" placeholder="ex.: Cartaz Savassi" required maxlength="40"></label>
    <label>Endereço de destino<input id="qr-base" value="${esc(base)}" size="52"></label><button class="btn" type="submit">Gerar QR Code</button></form>
    <p class="nota">Cada QR leva o código <b>?origem=qr-nome</b> no endereço. É assim que o painel conta quantas pessoas entraram por cada um. Faça um QR diferente para cada cartaz, panfleto ou peça. Os QR Codes criados ficam salvos neste navegador; os que já tiveram acessos aparecem sempre.</p></div>
  <div class="qrs">${cards || '<div class="vazio">Nenhum QR Code ainda.</div>'}</div>
  <p class="nota">Os números dos cartões seguem o período e a origem escolhidos nos filtros acima.</p>`;
}

function baixar(nome, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
function qrPng(url, titulo) {
  const q = qrObj(url), n = q.getModuleCount(), c = 24, m = 4, T = (n + 2 * m) * c, rod = 0;
  const cv = document.createElement('canvas'); cv.width = T; cv.height = T + rod; const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + m) * c, (y + m) * c, c, c);
  cv.toBlob(b => baixar(`qr-${slug(titulo)}.png`, b));
}
document.addEventListener('submit', e => {
  if (e.target.id !== 'f-qr') return; e.preventDefault();
  const nome = $('#qr-nome').value.trim(), base = $('#qr-base').value.trim();
  let u; try { u = new URL(base); } catch { return alert('O endereço de destino precisa começar com https://'); }
  const s = slug(nome); if (!s) return;
  try { localStorage.setItem('qrBase', base); } catch { }
  const l = lerQRs().filter(q => q.slug !== s); l.unshift({ nome, slug: s, url: urlQR(u.href, s) }); gravarQRs(l); desenhar();
});
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const q = i => window.__qrs[Number(i)];
  if (b.dataset.png != null) qrPng(q(b.dataset.png).url, q(b.dataset.png).nome);
  else if (b.dataset.svgDl != null) baixar(`qr-${q(b.dataset.svgDl).slug}.svg`, new Blob([qrSvg(q(b.dataset.svgDl).url)], { type: 'image/svg+xml' }));
  else if (b.dataset.copy != null) navigator.clipboard?.writeText(q(b.dataset.copy).url).then(() => { b.textContent = 'Copiado!'; });
  else if (b.dataset.del != null) { const s = q(b.dataset.del).slug; gravarQRs(lerQRs().filter(x => x.slug !== s)); desenhar(); }
});

/* ---------- montagem ---------- */
function desenhar() {
  const m = { resumo: secResumo, espetaculos: secEspetaculos, navegacao: secNavegacao, publico: secPublico, qr: secQR };
  $('#conteudo').innerHTML = (VISAO.length || ABA === 'qr' ? '' : '<div class="aviso">Ainda não há dados neste período. Assim que o site receber visitas, os números aparecem aqui.</div>') + m[ABA]();
}

/* ---------- relatório e CSV ---------- */
$('#b-relatorio').addEventListener('click', () => {
  const ant = ABA, per = $('#periodo').selectedOptions[0].textContent, org = $('#origem').selectedOptions[0].textContent;
  const de = $('#de').value, ate = $('#ate').value;
  document.body.classList.add('relatorio');
  $('#conteudo').innerHTML = `<div class="rel-cab"><h1>Relatório da Campanha</h1><p>52ª Campanha de Popularização Teatro &amp; Dança · 6 a 31 de janeiro de 2027<br>Período: ${esc(per)}${$('#periodo').value === 'custom' ? ` (${esc(de || '…')} a ${esc(ate || '…')})` : ''} · Origem: ${esc(org)}<br>Gerado em ${new Date().toLocaleString('pt-BR')}</p></div>` +
    secResumo() + secEspetaculos() + secNavegacao() + secPublico() + secQR().replace(/<div class="bloco no-print">[\s\S]*?<\/div>\s*<div class="qrs">/, '<div class="qrs">');
  const voltar = () => { document.body.classList.remove('relatorio'); ABA = ant; desenhar(); window.removeEventListener('afterprint', voltar); };
  window.addEventListener('afterprint', voltar);
  setTimeout(() => window.print(), 300);
});
$('#b-csv').addEventListener('click', () => {
  const cols = ['data_hora', 'sessao', 'origem', 'evento', 'espetaculo', 'titulo', 'categoria', 'local', 'extra', 'referrer', 'dispositivo', 'genero', 'sistema', 'idioma'];
  const cel = v => { const s = String(v ?? ''); return '"' + (/^\s*[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; };
  const csv = '﻿' + [cols.join(';'), ...VISAO.map(r => cols.map(c => cel(r[c])).join(';'))].join('\r\n');
  baixar(`campanha-eventos-${new Date().toISOString().slice(0, 10)}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
});

iniciar();
