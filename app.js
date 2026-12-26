/* Painel Escolar CEMPFB - PWA de teste (v0.1). Dados ficam no Google Sheets; esta página só mostra e envia. */
(function () {
  'use strict';
  var Q = new URLSearchParams(location.search);
  var S = { tok: sessionStorage.getItem('tok') || '', perfil: sessionStorage.getItem('perfil') || '', papel: sessionStorage.getItem('papel') || '', nome: sessionStorage.getItem('nome') || '',
            modo: Q.get('modo') === 'prof' ? 'prof' : 'aluno', mat: (Q.get('m') || Q.get('c') || '').replace(/[^0-9A-Za-z._-]/g, '').slice(0, 40), trocado: sessionStorage.getItem('pt') === '1', uid: sessionStorage.getItem('uid') || '' };
  try { if (Q.get('pm')) { localStorage.setItem('pm_pend', Q.get('pm')); var uq = new URLSearchParams(location.search); uq.delete('pm'); history.replaceState(null, '', location.pathname + (uq.toString() ? '?' + uq : '')); } } catch (e) { }
  try { if (Q.get('cc')) { localStorage.setItem('cc_pend', Q.get('cc')); var uq2 = new URLSearchParams(location.search); uq2.delete('cc'); history.replaceState(null, '', location.pathname + (uq2.toString() ? '?' + uq2.toString() : '')); } } catch (e) { }
  function pmPend() { try { return localStorage.getItem('pm_pend') || ''; } catch (e) { return ''; } }
  function pmLimpa() { try { localStorage.removeItem('pm_pend'); } catch (e) { } }
  var $app = document.getElementById('app'), timers = [], stream = null, ultimo = {}, sessaoLida = {};
  function $(i) { return document.getElementById(i); }
  function el(t, p, k) { var e = document.createElement(t); if (p) for (var a in p) { if (a === 'cls') e.className = p[a]; else if (a === 'txt') e.textContent = p[a]; else e.setAttribute(a, p[a]); } if ((t === 'input' || t === 'textarea') && !(p && 'autocomplete' in p) && !(p && p.type === 'password')) e.setAttribute('autocomplete', 'off'); (k || []).forEach(function (c) { if (c) e.appendChild(c); }); return e; }
  function fmt(v) { return (v === '' || v === null || v === undefined || isNaN(Number(v))) ? '—' : Number(v).toFixed(1).replace('.', ','); }
  function sitCls(s) { return s === 'APROVADO' ? 'ok' : (String(s).indexOf('RECUPERA') === 0 ? 'rec' : 'amb'); }
  function uniq(a) { return a.filter(function (v, i) { return a.indexOf(v) === i; }); }
  function limpaTimers() { timers.forEach(clearInterval); timers = []; pararCam(); document.body.classList.remove('omr-lendo'); $app.classList.remove('wide'); }

  // ---------- API (Apps Script, POST texto simples = sem preflight) ----------
  // v72: leituras repetidas (ir e voltar entre telas) usam a resposta recente; qualquer gravação limpa o cache.
  var CC_OK = { avisos: 1, trabalunolista: 1, murallista: 1, horariomud: 1, cardapio: 1, prazos: 1, calendariolista: 1, novidades: 1, pendenciaslista: 1, aluno: 1, filtros: 1 };
  // leituras que não mudam nada: não limpam o cache (qualquer outra ação é tratada como gravação e limpa)
  var CC_NEUTRO = { ping: 1, quizestado: 1, pushstatus: 1, pushler: 1, qr: 1, abertura: 1, hoje: 1, filtros: 1, trilha: 1, enemlista: 1, enemprog: 1, enemdia: 1, enemcfg: 1, enemaulao: 1, enempainel: 1, enemprancheta: 1, enemarq: 1, enempranchetaaut: 1, boletim: 1, turmaalunos: 1, turmaequipe: 1, horariover: 1, diarioaluno: 1, faltasturma: 1 };
  function ehLeitura(a) { return !!CC_NEUTRO[a] || /(lista|get|ver|estado|status|resumo|painel|busca|baixar|resultado|resultados)$/.test(a); }
  var CC_TTL = 30000, CC_MEM = {};
  function ccKey(a, p) { return a + '|' + JSON.stringify(p || {}) + '|' + S.tok; }
  function ccClone(j) { try { return JSON.parse(JSON.stringify(j)); } catch (e) { return j; } }
  function apiRede(a, p) {
    var body = JSON.stringify(Object.assign({ a: a, t: S.tok }, p || {}));
    return fetch(window.CFG.API_URL, { method: 'POST', body: body, redirect: 'follow' }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.erro) { if (String(j.erro).indexOf('SESSAO_EXPIRADA') >= 0) { if (VIS) visVoltar(true); else sair(true); } throw new Error(j.erro); }
      return j;
    });
  }
  function api(a, p) {
    if (CC_OK[a]) {
      var k = ccKey(a, p), e = CC_MEM[k];
      if (e && Date.now() - e.t < CC_TTL) return e.p.then(ccClone);
      var e2 = { t: Date.now(), p: apiRede(a, p) }; CC_MEM[k] = e2;
      e2.p.catch(function () { if (CC_MEM[k] === e2) delete CC_MEM[k]; });
      return e2.p.then(ccClone);
    }
    if (ehLeitura(a)) return apiRede(a, p);
    CC_MEM = {};
    var fim = function () { CC_MEM = {}; };
    var pr = apiRede(a, p); pr.then(fim, fim); return pr;
  }
  // v72: as leituras da abertura do app vão numa chamada só; as telas pegam daqui sem chamar de novo (se falhar, cada uma refaz a sua)
  function ccAbertura(lista) {
    if (!S.tok) return;
    var P = apiRede('abertura', { lista: lista }), tok = S.tok;
    lista.forEach(function (a) {
      var ps = a === 'murallista' ? [undefined, { arquivo: false }] : [undefined], ent = { t: Date.now() };
      var refaz = function () { if (S.tok !== tok) throw new Error('SESSAO_EXPIRADA'); return apiRede(a, undefined); };
      ent.p = P.then(function (r) { var x = r && r.res && r.res[a]; return (x && !x.erro) ? x : refaz(); }, refaz);
      ps.forEach(function (p0) { var k = ccKey(a, p0); CC_MEM[k] = ent; ent.p.catch(function () { if (CC_MEM[k] === ent) delete CC_MEM[k]; }); });
    });
    P.catch(function () { });
  }
  // v72: última resposta guardada no aparelho (só dados sem nota); mostra na hora e atualiza quando o servidor responder
  function swKey(c) { return 'pc_' + (S.uid || S.nome || '') + '|' + String(window.CFG.API_URL || '').slice(-20) + '|' + c; }
  function swLimpa() { try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('pc_') === 0) localStorage.removeItem(k); }); } catch (e) { } }
  function swLer(c, busca, cb, onErr) {
    var antes = null, mostrou = false, k = swKey(c);
    if (!VIS) { try { var o = JSON.parse(localStorage.getItem(k) || 'null'); if (o && Date.now() - o.t < 864e5) antes = o.d; } catch (e) { } }
    if (antes) { try { cb(antes); mostrou = true; } catch (e) { } }
    busca().then(function (d) {
      if (!VIS) { try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), d: d })); } catch (e) { } }
      if (mostrou && JSON.stringify(d) === JSON.stringify(antes)) return; cb(d);
    }).catch(function (e) { if (!mostrou && onErr) onErr(e); });
  }
  // v72: acorda o servidor enquanto a pessoa digita o PIN (a primeira chamada depois de um tempo parado é a mais lenta)
  var aqAt = 0;
  function aquece() { var n = Date.now(); if (n - aqAt < 240000) return; aqAt = n; try { fetch(window.CFG.API_URL, { method: 'POST', body: JSON.stringify({ a: 'ping' }), redirect: 'follow' }).catch(function () { }); } catch (e) { } }
  var VIS = null;
  // valores em R$: ao digitar 10 mostra "= R$ 10,00"; ao sair do campo vira 10,00
  function mnyNum(s) { s = String(s || '').replace(/[^0-9,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, ''); var n = parseFloat(s); return isNaN(n) ? 0 : n; }
  document.addEventListener('input', function (e) {
    var t = e.target; if (!t || t.tagName !== 'INPUT' || t.getAttribute('inputmode') !== 'decimal' || t.hasAttribute('data-nomny') || (t.parentNode && t.parentNode.classList && t.parentNode.classList.contains('f2'))) return;
    var n = mnyNum(t.value), h = t._mh; if (!h) { h = document.createElement('small'); h.className = 'mnyh'; t.parentNode.insertBefore(h, t.nextSibling); t._mh = h; }
    h.textContent = n > 0 ? '= R$ ' + n.toFixed(2).replace('.', ',') : '';
  });
  document.addEventListener('focusout', function (e) {
    var t = e.target; if (!t || t.tagName !== 'INPUT' || t.getAttribute('inputmode') !== 'decimal' || t.hasAttribute('data-nomny')) return;
    var n = mnyNum(t.value); if (n > 0) t.value = n.toFixed(2).replace('.', ','); if (t._mh) t._mh.textContent = '';
  });
  function offline(e) { return e instanceof TypeError || !navigator.onLine; }

  // ---------- login ----------
  function telaLogin(aviso) {
    limpaCamadas(); limpaTimers(); document.querySelector('.tabs') && document.querySelector('.tabs').remove(); fechaMais();
    var prof = S.modo === 'prof'; aquece();
    var id = el('input', { id: 'id', autocomplete: 'username', maxlength: '40', value: S.mat }), pin = el('input', { id: 'pin', cls: 'pin', type: 'password', maxlength: '12', autocomplete: 'current-password' });
    var msg = el('div', { cls: 'msg', txt: aviso || '' }), btn = el('button', { txt: 'Entrar' });
    function go() {
      msg.textContent = ''; btn.disabled = true;
      api('login', { id: id.value, pin: pin.value, modo: S.modo }).then(function (r) { aposLogin(r); }).catch(function () { btn.disabled = false; msg.textContent = 'Sem conexão ou endereço do app não configurado.'; });
    }
    function aposLogin(r) {
        btn.disabled = false;
        if (!r.ok) { msg.textContent = r.msg; pin.value = ''; return; }
        S.tok = r.token; S.perfil = r.perfil; S.nome = r.nome; S.trocado = !!r.pinTrocado; sessionStorage.setItem('pt', S.trocado ? '1' : '0'); sessionStorage.removeItem('aviso');
        sessionStorage.setItem('tok', S.tok); sessionStorage.setItem('perfil', S.perfil); sessionStorage.setItem('nome', S.nome);
        S.papel = r.papel || ''; sessionStorage.setItem('papel', S.papel);
        S.uid = String((id && id.value) || S.nome); sessionStorage.setItem('uid', S.uid); CC_MEM = {};
        iniciar();
    }
    btn.onclick = go; pin.onkeydown = function (e) { if (e.key === 'Enter') go(); };
    var troca = el('button', { cls: 'sec', txt: prof ? 'Sou aluno' : 'Sou professor' });
    troca.onclick = function () { S.modo = prof ? 'aluno' : 'prof'; telaLogin(); };
    var demoBox = null;
    if (Q.get('demo')) {
      demoBox = el('div', { cls: 'card' }, [el('h2', { txt: 'Experimente a demonstração' }), el('div', { cls: 'muted', txt: 'Dados fictícios (cientistas, pintores e escritores). Nenhum aluno real.' })]);
      [['aluno', '🎓 Entrar como aluno (demonstração)'], ['prof', '👩‍🏫 Entrar como professor (demonstração)']].forEach(function (d) {
        var b = el('button', { txt: d[1] }); b.onclick = function () { api('demo', { modo: d[0] }).then(aposLogin).catch(function () { msg.textContent = 'Sem conexão.'; }); }; demoBox.appendChild(b);
      });
    }
    $app.textContent = '';
    if (demoBox) $app.appendChild(demoBox);
    $app.appendChild(el('div', { cls: 'card' }, [el('h1', { txt: prof ? 'Acesso do professor' : 'Acesso do aluno' }),
      el('div', { cls: 'muted', txt: prof ? 'Informe seu código e o PIN da coordenação.' : 'Informe sua matrícula SIAEP e o PIN da sua etiqueta.' }),
      el('label', { txt: prof ? 'Código do professor' : 'Matrícula SIAEP' }), id, el('label', { txt: 'PIN' }), pin, btn, msg, el('div', { style: 'margin-top:10px' }, [troca]),
      el('div', { cls: 'muted', style: 'margin-top:12px', txt: 'Primeiro acesso: use o PIN da etiqueta. Depois você pode trocar por um mais fácil. Esqueceu? Procure a coordenação.' }),
      el('div', { cls: 'muted', style: 'margin-top:6px', txt: 'Consulta informativa. O registro oficial é o SIAEP. Não compartilhe seu PIN.' })]));
    instalarBox();
  }
  // ---------- navegacao: o botao Voltar do celular fecha uma camada do app em vez de sair do link ----------
  var camadas = [], ignorarPop = 0, ultimaSaida = 0;
  function toast(t) { var x = el('div', { cls: 'toast', txt: t }); document.body.appendChild(x); setTimeout(function () { x.remove(); }, 2200); }
  function pushCamada(fechar) { camadas.push(fechar); try { history.pushState({ cam: camadas.length }, ''); } catch (e) { } atualizaHome(); }
  function voltaCamada() { if (!camadas.length) return; try { history.back(); } catch (e) { var f = camadas.pop(); f(); atualizaHome(); } }
  function limpaCamadas() { var n = camadas.length; camadas = []; if (n) { ignorarPop++; try { history.go(-n); } catch (e) { ignorarPop--; } } }
  window.addEventListener('popstate', function () {
    if (ignorarPop) { ignorarPop--; return; }
    if (camadas.length) { var f = camadas.pop(); try { f(); } catch (e) { } atualizaHome(); return; }
    var agora = Date.now();
    if (agora - ultimaSaida < 2200) { try { history.back(); } catch (e) { } return; }   // segundo toque: deixa sair
    ultimaSaida = agora; try { history.pushState({ raiz: 1 }, ''); } catch (e) { } toast('Toque em Voltar de novo para sair do app');
  });
  try { history.replaceState({ base: 1 }, ''); history.pushState({ raiz: 1 }, ''); } catch (e) { }


  // ---------- v35: botao Casinha (Inicio), canto inferior esquerdo ----------
  // Aparece so quando ha tela/janela aberta por cima do inicio. Fecha todas as camadas de uma vez e volta ao inicio,
  // sem mexer no controle de Voltar (a pilha 'camadas' continua sendo a unica dona do historico).
  var btnHome = null, campoFoco = false, tabLista = null, tabAtual = '';
  function atualizaHome() {
    if (!btnHome) return;
    var foraDoInicio = camadas.length > 0 || (!!tabLista && !!tabLista.length && tabAtual !== tabLista[0][0]);
    var mostrar = foraDoInicio && !!S.tok && !campoFoco && !document.body.classList.contains('omr-lendo');
    btnHome.classList.toggle('oculto', !mostrar);
  }
  function irInicio() {
    var fs = camadas.slice().reverse(), n = camadas.length, pop = document.querySelector('.maispop'); if (pop) pop.remove();
    if (n) {
      camadas = [];
      fs.forEach(function (f) { try { f(); } catch (e) { } });
      ignorarPop++; try { history.go(-n); } catch (e) { ignorarPop--; }
      document.body.classList.remove('trava');
    }
    if (tabLista && tabLista.length && tabAtual !== tabLista[0][0]) { limpaTimers(); subLimpa(); tabLista[0][2](); abas(tabLista, tabLista[0][0]); }
    try { window.scrollTo(0, 0); } catch (e) { }
    atualizaHome();
  }
  (function () {
    btnHome = document.createElement('button'); btnHome.id = 'btnHomeFlutuante'; btnHome.type = 'button'; btnHome.className = 'oculto';
    btnHome.setAttribute('aria-label', 'Voltar para o início'); btnHome.title = 'Início';
    btnHome.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"></path><path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5"></path></svg>';
    btnHome.onclick = irInicio; document.body.appendChild(btnHome);
    // com o teclado aberto o botao some (nao fica flutuando sobre o campo que a pessoa digita)
    document.addEventListener('focusin', function (e) { var t = e.target && e.target.tagName; campoFoco = (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') && e.target.type !== 'checkbox' && e.target.type !== 'radio' && e.target.type !== 'button'; atualizaHome(); });
    document.addEventListener('focusout', function () { campoFoco = false; setTimeout(atualizaHome, 50); });
    setInterval(atualizaHome, 1500);   // rede de seguranca: login/sair (leve: so troca uma classe)
  })();

  function sair(silencioso) {
    if (S.tok) {
      var tk = S.tok, enviar = function (acao) { return fetch(window.CFG.API_URL, { method: 'POST', body: JSON.stringify({ a: acao, t: tk }), redirect: 'follow' }); }, fim = function () { try { enviar('logout'); } catch (e) { } };
      if (sessionStorage.getItem('psh') === '1' && silencioso !== true) { try { enviar('pushcancelar').then(fim, fim); } catch (e) { fim(); } } else fim();   // celular compartilhado: o aparelho deixa de receber avisos de quem saiu
    }
    S.tok = ''; CC_MEM = {}; swLimpa(); sessionStorage.clear(); limpaTimers(); telaLogin(silencioso === true ? 'Sessão encerrada. Entre novamente.' : '');
  }

  // ---------- instalar ----------
  var evInstalar = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); evInstalar = e; });
  function instalarBox() {
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent), standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (standalone) return;
    var c = el('div', { cls: 'card' }, [el('h2', { txt: 'Instalar no celular' })]);
    if (ios) c.appendChild(el('div', { cls: 'muted', txt: 'iPhone: abra no Safari, toque em Compartilhar e depois em "Adicionar à Tela de Início".' }));
    else {
      c.appendChild(el('div', { cls: 'muted', txt: 'Android: menu do Chrome (3 pontos) > "Instalar app" ou "Adicionar à tela inicial".' }));
      var b = el('button', { cls: 'sec', style: 'margin-top:8px', txt: 'Instalar agora' });
      b.onclick = function () { if (evInstalar) { evInstalar.prompt(); } else { alert('Use o menu do Chrome: Instalar app / Adicionar à tela inicial.'); } };
      c.appendChild(b);
    }
    $app.appendChild(c);
  }

  // ---------- navegação ----------
  var APP_V = 'v73';
  try { if (localStorage.getItem('pc_v') !== APP_V) { swLimpa(); localStorage.setItem('pc_v', APP_V); } } catch (e) { }
  function verTxt() { return 'App CEMPFB · ' + APP_V; }
  var TAB_ICO = { 'Hoje': 'lc_layout_dashboard', 'Mural': 'lc_pin', 'Diário': 'lc_book_open', 'Estação': 'lc_tablet', 'Manual': 'lc_pen_line', 'Sáb/Dom': 'lc_calendar_days', 'Refeição': 'lc_utensils', 'Minha refeição': 'lc_utensils', 'Pedidos': 'lc_receipt', 'Gestão': 'lc_settings', 'Chamados': 'lc_wrench', 'Chamado': 'lc_wrench', 'Avisos': 'lc_megaphone', 'Cardápio': 'lc_chef_hat', 'Registrar': 'lc_smartphone', 'Meu QR': 'lc_qr_code', 'Lista': 'lc_clipboard_list', 'Pesquisas': 'lc_clipboard_list' };
  function tabRot(t) { return String(t).replace(/^[^\p{L}\p{N}]+/u, '').trim(); }
  /** contador vermelho no icone da aba (substitui o antigo "(n)" no texto) */
  function tabN(nome, n) {
    try { var bs = document.querySelectorAll('.tabs button'); for (var i = 0; i < bs.length; i++) { if ((bs[i].getAttribute('data-r') || '').indexOf(nome) < 0) continue; var tb = bs[i].querySelector('.tbi'); if (tb) { if (n) tb.setAttribute('data-n', n > 9 ? '9+' : String(n)); else tb.removeAttribute('data-n'); } } } catch (e) { }
  }
  function tabBtn(a, atual, fn, popup) {
    var rot = tabRot(a[1]), b = el('button', { cls: a[0] === atual ? 'on' : '', 'data-r': rot, 'aria-label': rot }), ik = TAB_ICO[rot];
    if (ik && ICO[ik]) b.appendChild(el('span', { cls: 'tbi' }, [icone(ik, popup ? 20 : 22)])); b.appendChild(el('span', { cls: 'tbl', txt: rot })); b.onclick = fn; return b;
  }
  function fechaMais() { var p = document.querySelector('.maispop'), o = document.querySelector('.maisov'); if (p) p.remove(); if (o) o.remove(); var mb = document.querySelector('.tabs button.mais'); if (mb) mb.setAttribute('aria-expanded', 'false'); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fechaMais(); });
  function abas(lista, atual) {
    var old = document.querySelector('.tabs'); if (old) old.remove();
    tabLista = lista; tabAtual = atual; var t = el('nav', { cls: 'tabs' }), ir = function (a) { fechaMais(); limpaTimers(); limpaCamadas(); subLimpa(); a[2](); abas(lista, a[0]); };
    var vis = lista.length > 5 ? lista.slice(0, 4) : lista, resto = lista.length > 5 ? lista.slice(4) : [];
    vis.forEach(function (a) { t.appendChild(tabBtn(a, atual, function () { ir(a); })); });
    if (resto.length) {
      var emResto = resto.some(function (a) { return a[0] === atual; }), mb = el('button', { cls: 'mais' + (emResto ? ' on' : ''), 'aria-label': 'Mais abas', 'aria-expanded': 'false' }, [el('span', { cls: 'tbi' }, [icone('lc_ellipsis', 22)]), el('span', { cls: 'tbl', txt: 'Mais' })]);
      mb.onclick = function () {
        if (document.querySelector('.maispop')) { fechaMais(); return; }
        var ov = el('div', { cls: 'maisov' }), pop = el('div', { cls: 'maispop', role: 'menu' });
        ov.onclick = fechaMais; resto.forEach(function (a) { pop.appendChild(tabBtn(a, atual, function () { ir(a); }, true)); }); pop.appendChild(el('div', { cls: 'maisver', txt: verTxt() }));
        document.body.appendChild(ov); document.body.appendChild(pop); mb.setAttribute('aria-expanded', 'true');
      };
      t.appendChild(mb);
    }
    fechaMais();
    document.body.appendChild(t);
  }
  // =====================================================================================
  // v13: CORREÇÃO AUTOMÁTICA POR QR (cartão-resposta) + PEDIDO DE REFEIÇÃO
  // =====================================================================================

  // ---------- icones de linha (SVG, estilo moderno) ----------
  var ICO = {
    trilha: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3.5 3.5 0 0 0 0-7h-4a3.5 3.5 0 0 1 0-7h6"/>',
    plantao: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4 4v-4H6a2 2 0 0 1-2-2z"/><path d="M12 7.5V11l2.2 1.3"/>',
    local: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    tertulia: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5z"/>',
    enem: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    chamado: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.1L3.5 17.2a1.8 1.8 0 0 0 0 2.5l.8.8a1.8 1.8 0 0 0 2.5 0l5.8-5.8a4 4 0 0 0 5.1-5.4l-2.6 2.6-2.2-.6-.6-2.2z"/>',
    prz_flag: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',
    prz_prova: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 14l2 2 4-4"/>',
    prz_trab: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6M16 5a3.5 3.5 0 0 1 0 7M18 14c2 .6 3.5 2.5 3.5 6"/>',
    prz_pag: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6v1.5M12 16.5V18"/>',
    prz_ev: '<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 6v12" stroke-dasharray="2 2"/>',
    prz_rel: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    boletim: '<path d="M4 19.5V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H19"/><path d="M9 14v-3M12.5 14V8M16 14v-2"/>',
    aviso: '<path d="M3 11v2a1 1 0 0 0 1 1h3l8 5V5L7 10H4a1 1 0 0 0-1 1z"/><path d="M18.5 8.5a5 5 0 0 1 0 7"/>',
    pesquisa: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    aluno: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
    faltas: '<rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18M9.5 14l5 5M14.5 14l-5 5"/>',
    rp: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/>',
    chamada: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    qr: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><rect x="7" y="7" width="3.5" height="3.5" rx=".5"/><rect x="13.5" y="7" width="3.5" height="3.5" rx=".5"/><rect x="7" y="13.5" width="3.5" height="3.5" rx=".5"/><path d="M13.5 13.5h3.5v3.5M13.5 17h.01"/>',
    refeicao: '<path d="M5 2v7a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2V2M8 2v20M19 22V2c-2.6 1.6-4 4.3-4 8 0 2 1.4 3 4 3"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
    doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="9" rx="2"/><path d="M7 14h10v7H7z"/>',
    open: '<path d="M14 3h7v7M21 3l-9 9"/><path d="M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    som: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    mudo: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6M16 9l6 6"/>',
    camisaM: '<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>',
    camisaF: '<path d="M8.5 3 4 5.5 3 9l3.2 1.4c.6 2.6-.1 4.1-.6 6.1L5 21h14l-.6-4.5c-.5-2-1.2-3.5-.6-6.1L21 9l-1-3.5L15.5 3c-.5 1.4-1.9 2.3-3.5 2.3S9 4.4 8.5 3z"/><path d="M6.4 14.2c3.7 1.2 7.5 1.2 11.2 0"/>',
    mais: '<path d="M12 5v14M5 12h14"/>',
    lc_users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><path d="M16 3.128a4 4 0 0 1 0 7.744" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="9" cy="7" r="4" />',
    lc_bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0" /><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />',
    lc_circle_alert: '<circle cx="12" cy="12" r="10" /><line x1="12" x2="12" y1="8" y2="12" /><line x1="12" x2="12.01" y1="16" y2="16" />',
    lc_graduation_cap: '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" /><path d="M22 10v6" /><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />',
    lc_file_check: '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="m9 15 2 2 4-4" />',
    lc_calendar_heart: '<path d="M12.127 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5.125" /><path d="M14.62 17.8A2.25 2.25 0 1 1 18 14.836a2.25 2.25 0 1 1 3.38 2.966l-2.626 2.856a.998.998 0 0 1-1.507 0z" /><path d="M16 2v3" /><path d="M3 9h18" /><path d="M8 2v3" />',
    lc_sparkles: '<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" />',
    lc_wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z" />',
    lc_folder_kanban: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2" /><path d="M8 10v4" /><path d="M12 10v2" /><path d="M16 10v6" />',
    lc_file_text: '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" />',
    lc_clock: '<circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />',
    lc_calendar_clock: '<path d="M16 2v3" /><path d="M17 15.5v1.7l1 .625" /><path d="M21 8.936V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.935" /><path d="M3 9h9.873" /><path d="M8 2v3" /><circle cx="17" cy="17" r="5" />',
    lc_compass: '<circle cx="12" cy="12" r="10" /><path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z" />',
    lc_key_round: '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" /><circle cx="16.5" cy="7.5" r=".5" fill="currentColor" />',
    lc_utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" /><path d="M7 2v20" /><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2zm0 0v7" />',
    lc_clipboard_list: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="M12 11h4" /><path d="M12 16h4" /><path d="M8 11h.01" /><path d="M8 16h.01" />',
    lc_eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /><circle cx="12" cy="12" r="3" />',
    lc_hard_drive: '<path d="M10 16h.01" /><path d="M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" /><path d="M21.946 12.013H2.054" /><path d="M6 16h.01" />',
    lc_wifi: '<path d="M12 20h.01" /><path d="M2 8.82a15 15 0 0 1 20 0" /><path d="M5 12.859a10 10 0 0 1 14 0" /><path d="M8.5 16.429a5 5 0 0 1 7 0" />',
    lc_tablet: '<rect width="16" height="20" x="4" y="2" rx="2" ry="2" /><line x1="12" x2="12.01" y1="18" y2="18" />',
    lc_book_open: '<path d="M12 5v16" /><path d="M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z" />',
    lc_target: '<circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" />',
    lc_bus: '<path d="M8 6v6" /><path d="M15 6v6" /><path d="M2 12h19.6" /><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2s-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3" /><circle cx="7" cy="18" r="2" /><path d="M9 18h5" /><circle cx="16" cy="18" r="2" />',
    lc_layout_dashboard: '<rect width="7" height="9" x="3" y="3" rx="1" /><rect width="7" height="5" x="14" y="3" rx="1" /><rect width="7" height="9" x="14" y="12" rx="1" /><rect width="7" height="5" x="3" y="16" rx="1" />',
    lc_pin: '<path d="M12 17v5" /><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />',
    lc_pen_line: '<path d="M13 21h8" /><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />',
    lc_calendar_days: '<path d="M8 2v3" /><path d="M16 2v3" /><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18" /><path d="M8 13h.01" /><path d="M12 13h.01" /><path d="M16 13h.01" /><path d="M8 17h.01" /><path d="M12 17h.01" /><path d="M16 17h.01" />',
    lc_receipt: '<path d="M12 17V7" /><path d="M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8" /><path d="M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z" />',
    lc_settings: '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /><circle cx="12" cy="12" r="3" />',
    lc_megaphone: '<path d="M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" /><path d="M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14" /><path d="M8 6v8" />',
    lc_smartphone: '<rect x="6" y="2" width="12" height="20" rx="2" ry="2" /><path d="M12 18h.01" />',
    lc_qr_code: '<rect width="5" height="5" x="3" y="3" rx="1" /><rect width="5" height="5" x="16" y="3" rx="1" /><rect width="5" height="5" x="3" y="16" rx="1" /><path d="M21 16h-3a2 2 0 0 0-2 2v3" /><path d="M21 21v.01" /><path d="M12 7v3a2 2 0 0 1-2 2H7" /><path d="M3 12h.01" /><path d="M12 3h.01" /><path d="M12 16v.01" /><path d="M16 12h1" /><path d="M21 12v.01" /><path d="M12 21v-1" />',
    lc_ellipsis: '<circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="5" cy="12" r="1" />',
    lc_chef_hat: '<path d="M10 11v5" /><path d="M14 11v5" /><path d="M6 12.65c0-.457-.316-.844-.727-1.041A4 4 0 0 1 7.52 4.034a1.53 1.53 0 0 0 1.367-.547 4 4 0 0 1 6.225 0 1.53 1.53 0 0 0 1.367.547 4 4 0 0 1 2.248 7.575c-.411.197-.727.584-.727 1.04V19a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" /><path d="M6 16h12" />',
    lc_scale: '<path d="M12 3v18" /><path d="m19 8 3 8a5 5 0 0 1-6 0zV7" /><path d="M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1" /><path d="m5 8 3 8a5 5 0 0 1-6 0zV7" /><path d="M7 21h10" />',
    lc_user_round: '<circle cx="12" cy="8" r="5" /><path d="M20 21a8 8 0 0 0-16 0" />',
    lc_bell_ring: '<path d="M10.268 21a2 2 0 0 0 3.464 0" /><path d="M22 8c0-2.3-.8-4.3-2-6" /><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" /><path d="M4 2C2.8 3.7 2 5.7 2 8" />'
  };
  function icone(nome, tam) {
    var NS = 'http://www.w3.org/2000/svg', v = document.createElementNS(NS, 'svg'); v.setAttribute('viewBox', '0 0 24 24'); v.setAttribute('class', 'svgi'); v.setAttribute('aria-hidden', 'true');
    v.setAttribute('width', tam || 24); v.setAttribute('height', tam || 24); v.innerHTML = ICO[nome] || ''; return v;
  }
  function btnIco(nome, txt, cls, extra) { var b = el('button', { cls: cls || '', style: extra || '' }); b.appendChild(icone(nome, 20)); b.appendChild(el('span', { txt: txt })); return b; }
  var TIPO_COR = { A: '#F57C00', B: '#C2185B', C: '#6A1B9A' }, TIPO_NOME = { A: 'LARANJA', B: 'MELANCIA', C: 'UVA' }, AV_ROT = { AV1: 'AV-1', RP1: 'RP-1', AV2: 'AV-2' };
  function som(n) { try { if (window.SOM) window.SOM[n](); } catch (e) { } }
  var AV_COR = { AV1: '#1565C0', RP1: '#E65100', AV2: '#2E7D32' };
  function chipsProva(c) {
    var w = el('div', { cls: 'chips' }, [el('span', { cls: 'chp t', txt: c.turma }), el('span', { cls: 'chp p', txt: c.bim + 'º período' }), el('span', { cls: 'chp a', style: 'background:' + (AV_COR[c.av] || '#1565C0'), txt: AV_ROT[c.av] || c.av })]);
    if (c.grupo === 'AEE') w.appendChild(el('span', { cls: 'chp e', txt: 'AEE' })); return w;
  }
  // alerta forte: caixa vermelha com icone, rola ate ela e destaca o campo com problema
  function alerta(box, texto, campo) {
    box.textContent = ''; if (!texto) { box.className = 'msg'; return; }
    box.className = 'msg'; box.appendChild(el('b', { txt: '⚠ ' })); box.appendChild(document.createTextNode(texto));
    box.classList.remove('treme'); void box.offsetWidth; box.classList.add('treme');
    try { box.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { }
    if (campo) { campo.classList.add('err'); try { campo.focus({ preventScroll: true }); } catch (e) { } var f = function () { campo.classList.remove('err'); campo.removeEventListener('input', f); }; campo.addEventListener('input', f); }
  }
  function chipTipo(t) { return el('span', { cls: 'tpc', style: 'background:' + (TIPO_COR[t] || '#555'), txt: TIPO_NOME[t] || t }); }
  function notaTxt(n) { return (n === null || n === undefined || n === '') ? '—' : String(Math.round(n * 100) / 100).replace('.', ','); }
  function notaCl(n, tot) { return (n === null || n === undefined || n === '') ? '' : (n >= tot * 0.7 ? 'n-ok' : (n >= tot * 0.6 ? 'n-am' : 'n-rc')); }
  function seg(itens, atual, fn) {   // botoes em segmento: itens [[valor, rotulo]]
    var w = el('div', { cls: 'seg' }); itens.forEach(function (i) { var b = el('button', { txt: i[1], cls: i[0] === atual ? 'on' : '' }); b.onclick = function () { Array.prototype.forEach.call(w.children, function (x) { x.className = ''; }); b.className = 'on'; fn(i[0]); }; w.appendChild(b); }); return w;
  }
  // salva PDF direto em Downloads + pre-visualizacao (usado pelos cartoes)
  function saidaBlob(titulo, nomeArq, pdf, jpg, rodape) {
    var base = nomeSeguro(nomeArq), sh = janela(titulo), msg = el('div', { cls: 'okmsg' });
    if (jpg) sh.appendChild(el('div', { cls: 'prev' }, [el('img', { src: URL.createObjectURL(jpg), alt: 'Pré-visualização' })]));
    if (rodape) sh.appendChild(el('div', { cls: 'muted', style: 'margin:6px 0', txt: rodape }));
    var bar = el('div', { cls: 'acoes' });
    bar.appendChild(botaoCor('⬇ Salvar PDF', '#C62828', function () { baixar(pdf, base + '.pdf'); msg.textContent = '✔ PDF salvo. Procure em Arquivos > Downloads (ou toque em Abrir PDF): ' + base + '.pdf'; }));
    bar.appendChild(botaoCor('Abrir PDF', '#0B1F4B', function () { window.open(URL.createObjectURL(pdf), '_blank'); }));
    if (jpg) bar.appendChild(botaoCor('🖼 Salvar JPG (1ª folha)', '#2E7D32', function () { baixar(jpg, base + '.jpg'); msg.textContent = '✔ Imagem salva em Downloads: ' + base + '.jpg'; }));
    try { var f = new File([pdf], base + '.pdf', { type: 'application/pdf' }); if (navigator.canShare && navigator.canShare({ files: [f] })) bar.appendChild(botaoCor('📤 Compartilhar', '#1E88E5', function () { navigator.share({ files: [f], title: titulo }).catch(function () { }); })); } catch (e) { }
    sh.appendChild(bar); sh.appendChild(msg);
  }

  // ---------- fila offline de leituras ----------
  function filaCQ() { try { return JSON.parse(localStorage.getItem('cq_fila') || '[]'); } catch (e) { return []; } }
  function salvaFilaCQ(f) { try { localStorage.setItem('cq_fila', JSON.stringify(f)); } catch (e) { } }
  function sincCQ(depois) {
    var f = filaCQ(); if (!f.length || !S.tok) { if (depois) depois(0); return; }
    var feito = 0, rest = [];
    f.reduce(function (p, x) { return p.then(function () { return api('provacorrigir', { qr: x.qr, resp: x.resp }).then(function (d) { if (d.ok) feito++; else if (!/assinatura|não é de um cartão/.test(d.msg || '')) rest.push(x); }).catch(function () { rest.push(x); }); }); }, Promise.resolve()).then(function () { salvaFilaCQ(rest); if (depois) depois(feito); });
  }
  window.addEventListener('online', function () { sincCQ(); });

  function telaCorrecao() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('Correção Automática Provas QR'));
    var pane = el('div', { cls: 'pane' }), box = el('div');
    pane.appendChild(seg([['l', 'Ler cartões'], ['p', 'Provas e cartões']], 'l', function (v) { limpaTimers(); if (v === 'l') viewLeitor(box); else viewProvas(box); }));
    pane.appendChild(box); $app.appendChild(pane); viewLeitor(box);
  }

  // ---------- leitor (camera) ----------
  function viewLeitor(box) {
    box.textContent = ''; document.body.classList.add('omr-lendo');
    var st = el('div', { cls: 'cq-st', txt: 'Abrindo a câmera…' }), vw = el('div', { cls: 'cq-vw' }), video = el('video', { playsinline: '', autoplay: '' }), res = el('div'), lista = el('div'), fila = el('div', { cls: 'muted' });
    video.muted = true; vw.appendChild(video); vw.appendChild(el('div', { cls: 'cq-fr' }, [el('i', { cls: 'a' }), el('i', { cls: 'b' }), el('i', { cls: 'c' }), el('i', { cls: 'd' })]));
    var ban = el('div', { cls: 'cq-ban' }), cnt = el('div', { cls: 'cq-cnt', txt: 'Lidos: 0' }), diag = el('div', { cls: 'cq-dg', txt: 'QR ✖ · Cantos 0/4' }); vw.appendChild(ban); vw.appendChild(cnt); vw.appendChild(diag);
    var bFim = el('button', { cls: 'sec', txt: 'Terminar leitura' }), pts = el('div', { cls: 'cq-pts' }, [el('i'), el('i'), el('i'), el('i')]); vw.appendChild(pts);
    var bZm = el('button', { cls: 'sec cq-zm', txt: '🔍 −', style: 'display:none' }), bZp = el('button', { cls: 'sec cq-zm', txt: '🔍 +', style: 'display:none' }), bLan = el('button', { cls: 'sec cq-zm', txt: '🔦 Lanterna', style: 'display:none' });
    var bCam = btnIco('camera', 'Abrir câmera', 'prim big', 'display:none'), bFoto = btnIco('camera', 'Foto do cartão', 'foto'), arq = el('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none' }), bSinc = el('button', { cls: 'sec', txt: 'Enviar pendentes', style: 'display:none' });
    var bSom = el('button', { cls: 'sec somb' }); function pintaSom() { var m = window.SOM && SOM.estaMudo(); bSom.textContent = ''; bSom.appendChild(icone(m ? 'mudo' : 'som', 18)); bSom.appendChild(el('span', { txt: m ? ' Som desligado' : ' Som ligado' })); }
    bSom.onclick = function () { if (!window.SOM) return; SOM.unlock(); SOM.mudo(!SOM.estaMudo()); pintaSom(); if (!SOM.estaMudo()) SOM.sucesso(); }; pintaSom(); som('unlock');
    box.appendChild(st); box.appendChild(vw); box.appendChild(el('div', { cls: 'acoes' }, [bCam, bFoto, bFim, bZm, bZp, bLan, bSinc, arq])); box.appendChild(el('div', { style: 'margin:6px 0 2px' }, [bSom])); box.appendChild(res); box.appendChild(fila); box.appendChild(lista);
    var pausa = true, ocupado = false, ultimo = null, recentes = {}, lidos = [], repetido = false;
    function atualizaFila() { var n = filaCQ().length; fila.textContent = n ? ('⚠ ' + n + ' cartão(ões) aguardando internet.') : ''; bSinc.style.display = n ? '' : 'none'; }
    function aviso(t, cl) { st.textContent = t; st.className = 'cq-st' + (cl ? ' ' + cl : ''); ban.textContent = t; ban.className = 'cq-ban' + (cl ? ' ' + cl : ''); vw.className = 'cq-vw' + (cl ? ' s-' + cl : ''); }
    function retoma(ms) { setTimeout(function () { pausa = false; ocupado = false; ultimo = null; }, ms || 0); }
    function falha(m) { aviso('✖ ' + m, 'erro'); som('erro'); retoma(2800); }
    function listar() {
      lista.textContent = ''; if (!lidos.length) return; lista.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:12px', txt: 'Lidos nesta sessão: ' + lidos.length }));
      lidos.slice(-8).reverse().forEach(function (l) { lista.appendChild(el('div', { cls: 'cq-li' }, [el('b', { txt: l.nome }), el('span', { txt: l.txt })])); });
    }
    function enviar(qr, resp, leitura) {
      aviso('Lendo e corrigindo… não mexa o celular', 'aviso'); pausa = true;
      return api('provacorrigir', { qr: qr, resp: resp }).then(function (d) {
        if (!d.ok) { falha(d.msg); return; }
        recentes[qr] = Date.now(); repetido = lidos.some(function (x) { return x.mat === d.mat; }); lidos = lidos.filter(function (x) { return x.mat !== d.mat; }); lidos.push({ mat: d.mat, nome: d.nome, txt: d.blocos.map(function (b) { return notaTxt(b.nota); }).join(' · ') }); listar(); mostra(d, leitura, qr, resp);
      }).catch(function (e) {
        if (offline(e)) { var f = filaCQ(); f.push({ qr: qr, resp: resp, q: Date.now() }); salvaFilaCQ(f); recentes[qr] = Date.now(); atualizaFila(); aviso('✔ Cartão guardado (sem internet). Será corrigido quando a conexão voltar.', 'ok'); som('sucesso'); retoma(1800); }
        else falha(erroTxt(e));
      });
    }
    function mostra(d, leitura, qr, resp) {
      res.textContent = ''; var fl = {}, limpo = true, auto = null, mudou = false; var partes = resp.split('|').map(function (s) { return s.split(''); });
      if (leitura && leitura.flags) leitura.flags.forEach(function (f) { fl[f.b + ',' + f.q] = f.f; if (f.f === 'duvida' || f.f === 'multi') limpo = false; });
      d.blocos.forEach(function (b) { if (b.aviso) limpo = false; });
      var card = el('div', { cls: 'cq-card' }, [el('div', { cls: 'cq-h' }, [el('div', {}, [el('b', { txt: d.nome }), el('small', { txt: d.turma + ' · ' + (AV_ROT[d.prova.av] || d.prova.av) + ' · ' + d.prova.bim + 'º período' + (d.prova.grupo === 'AEE' ? ' · AEE' : '') + (d.dup ? ' · ↻ reescrito' : '') })]), chipTipo(d.tipo)])]);
      var salvar = el('button', { cls: 'prim', txt: '💾 Salvar correção', style: 'display:none' }), prox = el('button', { cls: 'sec', txt: 'Próximo cartão ▶' });
      d.blocos.forEach(function (b, bi) {
        var nota = el('b', { cls: 'cq-n ' + notaCl(b.nota, b.total), txt: notaTxt(b.nota) }), grade = el('div', { cls: 'cq-g' });
        partes[bi].forEach(function (ch, qi) {
          var c = el('button', { cls: 'cq-c' + (b.det ? (b.det[qi] ? ' ok' : ' er') : '') + (fl[bi + ',' + qi] === 'duvida' || fl[bi + ',' + qi] === 'multi' ? ' dv' : ''), txt: (qi + 1) + ch });
          c.onclick = function () { clearTimeout(auto); var ord = ['A', 'B', 'C', 'D', 'E', '-'], x = ord[(ord.indexOf(partes[bi][qi]) + 1) % 6]; partes[bi][qi] = x; c.textContent = (qi + 1) + x; c.className = 'cq-c ed'; mudou = true; salvar.style.display = ''; };
          grade.appendChild(c);
        });
        card.appendChild(el('div', { cls: 'cq-b' }, [el('div', { cls: 'cq-bh' }, [el('span', { cls: 'nm' }, [el('b', { txt: b.comp }), el('small', { txt: 'Prof. ' + (b.prof || '—') + (b.acertos !== null ? ' · ' + b.acertos + '/' + b.nq : '') })]), nota]), grade, b.aviso ? el('div', { cls: 'muted', style: 'color:#B26A00', txt: b.aviso }) : null]));
      });
      if (!limpo) card.appendChild(el('div', { cls: 'muted', style: 'margin:6px 0', txt: 'Confira as questões com borda amarela (dúvida ou marca dupla). Toque em uma questão para trocar a letra.' }));
      card.appendChild(el('div', { cls: 'acoes' }, [prox, salvar])); res.appendChild(card);
      function fecha() { clearTimeout(auto); res.textContent = ''; aviso('Pronto. Câmera aberta: aponte para o próximo cartão. (' + lidos.length + ' lido(s))', ''); retoma(400); }
      prox.onclick = fecha;
      salvar.onclick = function () { clearTimeout(auto); enviar(qr, partes.map(function (p) { return p.join(''); }).join('|'), null); };
      cnt.textContent = 'Lidos: ' + lidos.length; aviso(repetido ? '↻ Já lido antes, atualizado: ' + d.nome : '✔ SALVO · ' + d.nome + ' · ' + lidos[lidos.length - 1].txt, 'ok'); som(repetido ? 'duplicado' : (limpo ? 'sucesso' : 'duvida')); if (limpo) auto = setTimeout(fecha, 2600);
    }
    function aceita(r) {
      if (!r.ok) { aviso(r.qr && /^(Enquadre|Segure|A leitura|Pouca luz|Não foi)/.test(r.motivo) ? '✔ QR lido. ' + r.motivo : r.motivo, r.qr ? 'aviso' : ''); return false; }
      return true;
    }
    var det = null, hintA = null, hintBusy = false, semQr = 0;
    try { if ('BarcodeDetector' in window) det = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { det = null; }
    function nativo() {   // leitor de QR nativo do celular (mais robusto com foco ruim); ajuda o leitor proprio
      if (!det || hintBusy || !video.videoWidth) return; hintBusy = true;
      det.detect(video).then(function (a) { hintBusy = false; var b = a && a[0]; hintA = b && b.rawValue && b.cornerPoints ? { qr: b.rawValue, pts: b.cornerPoints, sw: video.videoWidth, t: Date.now() } : null; }).catch(function () { hintBusy = false; det = null; });
    }
    function marcaCantos(r) {   // pontinhos nos cantos pretos achados, em tempo real
      var ps = pts.children, vwid = video.videoWidth, vhei = video.videoHeight, cw = vw.clientWidth, ch = vw.clientHeight, i;
      if (!vwid || !cw) return; var sc = Math.min(cw / vwid, ch / vhei), ox = (cw - vwid * sc) / 2, oy = (ch - vhei * sc) / 2;
      for (i = 0; i < 4; i++) { var c = r.cantos && r.cantos[i]; if (!c) { ps[i].style.display = 'none'; continue; } ps[i].style.display = 'block'; ps[i].style.left = (ox + c[0] * vwid * sc) + 'px'; ps[i].style.top = (oy + c[1] * vhei * sc) + 'px'; ps[i].className = r.anc >= 4 ? 'ok' : ''; }
    }
    function distancia(r) {   // dica de aproximar/afastar conforme o tamanho do cartao no quadro
      if (r.anc < 4 || r.ocupa === undefined) return '';
      var perto = (r.cantos || []).some(function (c) { return c[0] < 0.04 || c[0] > 0.96 || c[1] < 0.04 || c[1] > 0.96; });
      if (perto || r.ocupa > 0.93) return 'Afaste um pouco o celular.'; if (r.ocupa < 0.42) return 'Aproxime o celular do cartão.'; return '';
    }
    function passo() {
      if (ocupado || pausa || !video.videoWidth) return; ocupado = true; nativo();
      var r; try { r = OMR.lerQuadro(video, hintA && Date.now() - hintA.t < 700 ? hintA : null); } catch (e) { r = { ok: false, motivo: 'Erro na leitura.' }; }
      diag.textContent = 'Cantos ' + (r.anc || 0) + '/4 · ' + (r.qr ? 'QR ✔' : 'QR ✖'); diag.className = 'cq-dg' + (r.qr && r.anc >= 4 ? ' ok' : '');
      marcaCantos(r);
      if (!r.qr) { semQr++; } else semQr = 0;
      if (!r.ok && r.anc >= 4) { var dica = distancia(r); if (dica) r.motivo = dica + ' ' + r.motivo; }
      if (!aceita(r)) { if (!r.qr && semQr > 14) aviso('Não achei o QR. Chegue mais perto, evite reflexo e sombra, ou toque em “Foto do cartão” (foto nítida).', 'aviso'); ultimo = null; ocupado = false; return; }
      if (recentes[r.qr] && Date.now() - recentes[r.qr] < 6000) { ocupado = false; return; }
      var k = r.qr + '#' + r.resp; if (ultimo && ultimo.k === k) ultimo.n++; else ultimo = { k: k, n: 1 };
      if (ultimo.n < 2) { aviso('Mantenha firme…', ''); ocupado = false; return; }
      pausa = true; enviar(r.qr, r.resp, r).then(function () { ocupado = false; });
    }
    function prepCtl(s) {   // zoom e lanterna, quando o aparelho oferece
      try {
        var tr = s.getVideoTracks()[0], cp = tr.getCapabilities ? tr.getCapabilities() : null; if (!cp) return;
        if (cp.zoom && cp.zoom.max > cp.zoom.min) {
          var z = cp.zoom.min, passoZ = (cp.zoom.max - cp.zoom.min) / 8; try { var g0 = Number(localStorage.getItem('cq_zoom')); if (g0 >= cp.zoom.min && g0 <= cp.zoom.max) z = g0; } catch (e) { }
          var aplica = function (v) { z = Math.max(cp.zoom.min, Math.min(cp.zoom.max, v)); tr.applyConstraints({ advanced: [{ zoom: z }] }).catch(function () { }); try { localStorage.setItem('cq_zoom', String(z)); } catch (e) { } };
          aplica(z); bZm.style.display = bZp.style.display = ''; bZm.onclick = function () { aplica(z - passoZ); }; bZp.onclick = function () { aplica(z + passoZ); };
        }
        if (cp.torch) { var lig = false; bLan.style.display = ''; bLan.onclick = function () { lig = !lig; tr.applyConstraints({ advanced: [{ torch: lig }] }).catch(function () { lig = false; }); bLan.textContent = lig ? '🔦 Desligar' : '🔦 Lanterna'; }; }
      } catch (e) { }
    }
    function abrir() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { aviso('Este navegador não abre a câmera aqui. Use “Foto do cartão”.', 'aviso'); bCam.style.display = ''; return; }
      pararCam();
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: false }).then(function (s) { stream = s; video.srcObject = s; prepCtl(s); try { var tr = s.getVideoTracks()[0], cp = tr.getCapabilities ? tr.getCapabilities() : null; if (cp && cp.focusMode && cp.focusMode.indexOf('continuous') >= 0) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) { } return video.play(); })
        .then(function () { bCam.style.display = 'none'; aviso('Câmera aberta. Enquadre o cartão inteiro: os 4 quadrados pretos e o QR.', ''); retoma(500); })
        .catch(function () { aviso('Não consegui abrir a câmera. Permita o acesso na barra do navegador ou use “Foto do cartão”.', 'aviso'); bCam.style.display = ''; });
    }
    bFim.onclick = function () { pausa = true; pararCam(); bZm.style.display = bZp.style.display = bLan.style.display = 'none'; document.body.classList.remove('omr-lendo'); bCam.style.display = ''; aviso('Leitura encerrada. ' + lidos.length + ' cartão(ões) lido(s) nesta sessão.', ''); };
    bCam.onclick = function () { som('unlock'); abrir(); }; bFoto.onclick = function () { som('unlock'); arq.click(); };
    arq.onchange = function () {
      var f = arq.files && arq.files[0]; if (!f) return; arq.value = ''; pausa = true; aviso('Lendo a foto…', '');
      var im = new Image(); im.onload = function () { var r; try { r = OMR.lerQuadro(im); } catch (e) { r = { ok: false, motivo: 'Erro na leitura.' }; } URL.revokeObjectURL(im.src); if (!aceita(r)) { som('erro'); retoma(500); return; } enviar(r.qr, r.resp, r); }; im.onerror = function () { aviso('Não consegui abrir a foto.', 'erro'); retoma(500); }; im.src = URL.createObjectURL(f);
    };
    bSinc.onclick = function () { bSinc.textContent = 'Enviando…'; sincCQ(function (n) { bSinc.textContent = 'Enviar pendentes'; atualizaFila(); toast(n ? n + ' cartão(ões) corrigido(s)' : 'Nada enviado'); }); };
    timers.push(setInterval(passo, 250)); atualizaFila(); sincCQ(function () { atualizaFila(); });
    abrir();
  }

  // ---------- provas (cadernos) e gabaritos ----------
  function viewProvas(box) {
    box.textContent = '';
    var nova = el('button', { cls: 'fab', txt: '＋ Nova' }), lista = el('div', { cls: 'muted', txt: 'Carregando…' });
    box.appendChild(nova); box.appendChild(lista);
    nova.onclick = function () { formProva(null, null, rec); };
    function rec() {
      api('provalista').then(function (d) {
        lista.className = ''; lista.textContent = '';
        if (!d.itens.length) lista.appendChild(el('div', { cls: 'vazio', txt: 'Nenhuma prova ainda. Toque em “Nova prova” e cadastre o gabarito da sua disciplina. Os outros professores acrescentam as deles na mesma prova.' }));
        d.itens.forEach(function (c) { lista.appendChild(cardProva(c, d, rec)); });
      }).catch(function (e) { lista.className = ''; lista.textContent = ''; lista.appendChild(erroBox(e)); });
    }
    rec();
  }
  function cardProva(c, d, rec) {
    var tot = c.blocos.reduce(function (s, b) { return s + b.nq; }, 0), pct = c.alunos ? Math.min(100, Math.round(c.lidos * 100 / c.alunos)) : 0;
    var k = el('div', { cls: 'exh' }), kb = el('button', { cls: 'exh-k', type: 'button', 'aria-label': 'Mais opções', txt: '⋮' }), menu = el('div', { cls: 'exh-menu', style: 'display:none' });
    kb.onclick = function (e) { e.stopPropagation(); menu.style.display = menu.style.display === 'none' ? '' : 'none'; };
    if (c.blocos.length < 4) { var add = el('button', { type: 'button', txt: '＋ Minha disciplina' }); add.onclick = function () { menu.style.display = 'none'; formProva(c, null, rec); }; menu.appendChild(add); }
    if (d.eu && d.eu.direcao) { var ex = el('button', { type: 'button', cls: 'dg', txt: 'Excluir prova…' }); ex.onclick = function () { menu.style.display = 'none'; if (confirm('Excluir esta prova inteira? Os resultados já lidos continuam na planilha.')) api('provaexcluir', { id: c.id }).then(rec); }; menu.appendChild(ex); }
    if (!menu.children.length) kb.style.display = 'none';
    k.appendChild(el('div', { cls: 'exh-h' }, [el('div', {}, [el('b', { txt: c.turma + ' · ' + (AV_ROT[c.av] || c.av) + ' · ' + c.id }), el('div', { cls: 'exh-s', txt: c.bim + 'º período · ' + tot + ' questões no cartão' + (c.grupo === 'AEE' ? ' · AEE' : '') })]), kb])); k.appendChild(menu);
    c.blocos.forEach(function (b) {
      var ln = el('div', { cls: 'exh-b' }, [el('span', { cls: 'exh-bn', txt: b.n }), el('span', { cls: 'nm' }, [el('b', { txt: b.comp }), el('small', { txt: 'Prof. ' + (b.prof || '—') + ' · ' + b.nq + ' questões' })])]);
      b.tipos.forEach(function (t) { ln.appendChild(el('span', { cls: 'tpd', style: 'background:' + TIPO_COR[t], txt: t })); });
      if (b.meu) { var ed = el('button', { cls: 'exh-ed', type: 'button', txt: '✏' }); ed.onclick = function () { formProva(c, b.n, rec); }; ln.appendChild(ed); }
      k.appendChild(ln);
    });
    k.appendChild(el('div', { cls: 'exh-p' }, [el('div', { cls: 'exh-bar' }, [el('i', { style: 'width:' + pct + '%' })]), el('span', { txt: c.lidos + '/' + c.alunos })]));
    var ac = el('div', { cls: 'exh-a' }), bc = el('button', { type: 'button' }, [icone('doc', 18), el('span', { txt: ' Cartões' })]), br = el('button', { type: 'button' }, [icone('faltas', 18), el('span', { txt: ' Resultados' })]);
    bc.onclick = function () { janelaCartoes(c); }; br.onclick = function () { janelaResultados(c, rec); }; ac.appendChild(bc); ac.appendChild(br); k.appendChild(ac); return k;
  }
  function formProva(cad, blocoN, rec) {
    var sh = janela(cad ? (blocoN ? 'Editar gabarito' : 'Minha disciplina nesta prova') : 'Nova prova'), corpo = el('div', { cls: 'muted', txt: 'Carregando…' }); sh.appendChild(corpo);
    var ini = Promise.all([filtrosC().catch(function () { return { filtros: [] }; }), (cad && blocoN) ? api('provaget', { id: cad.id, bloco: blocoN }) : Promise.resolve(null)]);
    ini.then(function (r) {
      var F = r[0].filtros, got = r[1]; if (got && !got.ok) { corpo.textContent = got.msg; return; }
      corpo.textContent = ''; corpo.className = '';
      var turmas = uniq(F.map(function (f) { return f.turma; })), st = { nq: got ? got.bloco.nq : 0, grupo: cad ? cad.grupo : 'REGULAR', tipo: 'A', usa: { A: true, B: !!(got && got.bloco.gabB), C: !!(got && got.bloco.gabC) }, gab: { A: [], B: [], C: [] } };
      if (got) { ['A', 'B', 'C'].forEach(function (t) { st.gab[t] = (got.bloco['gab' + t] || '').split(''); }); }
      var sTurma = el('select'), sBim = el('select'), sAv = el('select'), comp = el('input', { type: 'text', placeholder: 'Ex.: Gestão de Projetos', list: 'dl-comp', value: got ? got.bloco.comp : '' }), dl = el('datalist', { id: 'dl-comp' }), total = el('input', { type: 'number', min: '1', max: '100', step: '0.5', value: got ? got.bloco.total : '10' }), nqIn = el('input', { type: 'number', min: '1', max: '10', value: '' }), qtxt = el('input', { type: 'text', placeholder: 'Ex.: ABCDEABC', autocapitalize: 'characters' }), msg = el('div', { cls: 'msg' }), gradeBox = el('div'), tabs = el('div');
      turmas.forEach(function (t) { sTurma.appendChild(el('option', { value: t, txt: t })); });
      [['1', '1º período'], ['2', '2º período'], ['3', '3º período'], ['4', '4º período']].forEach(function (p) { sBim.appendChild(el('option', { value: p[0], txt: p[1] })); }); sBim.value = '3';
      [['AV1', 'AV-1'], ['RP1', 'RP-1'], ['AV2', 'AV-2']].forEach(function (p) { sAv.appendChild(el('option', { value: p[0], txt: p[1] })); });
      function comps() { var t = cad ? cad.turma : sTurma.value; dl.textContent = ''; uniq(F.filter(function (f) { return f.turma === t; }).map(function (f) { return f.comp; })).forEach(function (c) { dl.appendChild(el('option', { value: c })); }); }
      sTurma.onchange = comps; comps();
      if (cad) corpo.appendChild(el('div', { cls: 'cqp-h', style: 'margin-bottom:8px' }, [chipsProva(cad), el('small', { txt: 'Você está cadastrando a sua disciplina (professor: ' + S.nome + ')' })]));
      else { corpo.appendChild(el('div', { cls: 'filtros' }, [el('div', {}, [el('label', { txt: 'Turma' }), sTurma]), el('div', {}, [el('label', { txt: 'Período' }), sBim]), el('div', {}, [el('label', { txt: 'Avaliação' }), sAv])]));
        corpo.appendChild(el('label', { txt: 'Tipo de prova' })); corpo.appendChild(seg([['REGULAR', 'Regular (8 questões)'], ['AEE', 'AEE (4 questões)']], st.grupo, function (v) { st.grupo = v; if (!got) setNq(v === 'AEE' ? 4 : 8); })); }
      corpo.appendChild(el('label', { txt: 'Disciplina' })); corpo.appendChild(comp); corpo.appendChild(dl);
      corpo.appendChild(el('label', { txt: 'Qtd. de questões (padrão da escola: 8 · AEE: 4)' }));
      var qrow = el('div', { cls: 'qpills' }), pills = {}, outro = el('button', { cls: 'qp', type: 'button', txt: '+ Outro' }), osel = el('select', { cls: 'qsel', style: 'display:none' });
      [4, 8, 10].forEach(function (n) { var b = el('button', { cls: 'qp', type: 'button', txt: String(n) }); b.onclick = function () { osel.style.display = 'none'; setNq(n); }; pills[n] = b; qrow.appendChild(b); });
      for (var oi = 1; oi <= 10; oi++) osel.appendChild(el('option', { value: oi, txt: oi + ' questões' }));
      outro.onclick = function () { osel.style.display = ''; osel.value = String(st.nq); osel.focus(); }; osel.onchange = function () { setNq(Number(osel.value)); osel.style.display = 'none'; };
      qrow.appendChild(outro); qrow.appendChild(osel); corpo.appendChild(qrow);
      corpo.appendChild(el('label', { txt: 'Valor da prova (nota máxima)' })); corpo.appendChild(total);
      corpo.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:12px', txt: 'Gabarito' })); corpo.appendChild(tabs); qtxt.placeholder = 'Ex.: ABCDEABC'; corpo.appendChild(el('div', { cls: 'gr' }, [el('b', { txt: 'Gabarito Rápido' }), qtxt])); corpo.appendChild(el('div', { cls: 'muted', style: 'margin:4px 0', txt: 'Toque na letra certa de cada questão (X = questão anulada) ou digite tudo de uma vez.' })); corpo.appendChild(gradeBox);
      var bs = el('button', { cls: 'prim', txt: cad && !blocoN ? 'Salvar' : 'Salvar prova' }), foot = el('div', { cls: 'sticky-exam-footer' }, [el('span', { cls: 'sf-p' }), bs]); corpo.appendChild(msg); corpo.appendChild(foot);
      function setNq(n) { n = Math.max(1, Math.min(10, Math.floor(n) || 0)); if (!n) return; st.nq = n; nqIn.value = n; [4, 8, 10].forEach(function (k) { pills[k].classList.toggle('on', k === n); }); var fora = [4, 8, 10].indexOf(n) < 0; outro.classList.toggle('on', fora); outro.textContent = fora ? 'Outro: ' + n : '+ Outro'; ['A', 'B', 'C'].forEach(function (t) { st.gab[t] = st.gab[t].slice(0, n); while (st.gab[t].length < n) st.gab[t].push(''); }); desenha(); }
      function completo(t) { var n = 0; for (var q = 0; q < st.nq; q++) if (st.gab[t][q]) n++; return n; }
      function desenhaTabs() {
        tabs.textContent = ''; var w = el('div', { cls: 'vtabs' });
        ['A', 'B', 'C'].forEach(function (t) {
          var ok = st.usa[t] && completo(t) === st.nq, b = el('button', { cls: 'vt' + (st.tipo === t ? ' on' : '') + (st.usa[t] ? '' : ' off'), type: 'button' }, [el('i', { style: 'background:' + TIPO_COR[t] }), el('span', { txt: (t === 'A' ? 'Laranja (A)' : (t === 'B' ? 'Melancia (B)' : 'Uva (C)')) }), ok ? el('em', { txt: '✓' }) : el('span', { cls: 'vt-x', txt: st.usa[t] ? '' : ' ·' })]);
          b.onclick = function () { if (t !== 'A') st.usa[t] = true; if (t === 'C') st.usa.B = true; st.tipo = t; desenha(); }; w.appendChild(b);
        });
        tabs.appendChild(w);
        if (st.tipo !== 'A') { var off = el('button', { cls: 'mini', txt: 'Não usar a prova ' + TIPO_NOME[st.tipo], style: 'margin:6px 0' }); off.onclick = function () { st.usa[st.tipo] = false; if (st.tipo === 'B') st.usa.C = false; st.tipo = 'A'; desenha(); }; tabs.appendChild(off); }
      }
      function prog() { var t = st.tipo, n = completo(t), tt = Number(String(total.value).replace(',', '.')) || 0; foot.firstChild.textContent = ''; foot.firstChild.appendChild(el('i', { style: 'background:' + TIPO_COR[t] })); foot.firstChild.appendChild(document.createTextNode(' ' + (t === 'A' ? 'Laranja' : (t === 'B' ? 'Melancia' : 'Uva')) + ': ' + n + '/' + st.nq + (tt ? ' · Nota ' + tt.toFixed(1).replace('.', ',') : ''))); }
      function desenha() {
        desenhaTabs(); gradeBox.textContent = ''; gradeBox.className = 'grade'; gradeBox.style.setProperty('--n', st.nq); var t = st.tipo;
        gradeBox.className = 'gabarito'; gradeBox.style.removeProperty('--n');
        for (var q = 0; q < st.nq; q++) (function (q) {
          var opts = el('div', { cls: 'gabarito-options' }), row = el('div', { cls: 'gabarito-row' }, [el('b', { txt: ('0' + (q + 1)).slice(-2) }), opts]);
          ['A', 'B', 'C', 'D', 'E', '*'].forEach(function (l) { var b = el('button', { type: 'button', cls: 'opt-btn' + (st.gab[t][q] === l ? ' selected t' + t : ''), txt: l === '*' ? 'X' : l, title: l === '*' ? 'Questão anulada (todos pontuam)' : '' }); b.onclick = function () { st.gab[t][q] = l; Array.prototype.forEach.call(opts.querySelectorAll('.opt-btn'), function (x) { x.className = 'opt-btn'; }); b.className = 'opt-btn selected t' + t; prog(); desenhaTabsSoft(); }; opts.appendChild(b); });
          gradeBox.appendChild(row);
        })(q);
        prog();
      }
      function desenhaTabsSoft() { var cur = tabs.firstChild; if (!cur) return; var bs2 = cur.children; ['A', 'B', 'C'].forEach(function (t, k) { var ok = st.usa[t] && completo(t) === st.nq, em = bs2[k].querySelector('em'); if (ok && !em) bs2[k].appendChild(el('em', { txt: '✓' })); if (!ok && em) em.remove(); }); }
      qtxt.oninput = function () { var v = qtxt.value.toUpperCase().replace(/[^A-E*]/g, ''); if (v.length === st.nq) { st.gab[st.tipo] = v.split(''); qtxt.value = ''; desenha(); toast('Gabarito preenchido'); } };
      total.addEventListener('input', prog);
      bs.onclick = function () {
        alerta(msg, ''); var n = st.nq, txt = function (t) { return st.gab[t].join(''); };
        if (!comp.value.trim()) { alerta(msg, 'Informe a DISCIPLINA (componente) antes de salvar.', comp); return; } if (!n) { alerta(msg, 'Informe o número de questões.', nqIn); return; }
        for (var t in st.usa) if (st.usa[t] && !new RegExp('^[A-E*]{' + n + '}$').test(txt(t))) { alerta(msg, 'Faltam questões no gabarito ' + TIPO_NOME[t] + ': marque uma alternativa em cada coluna.'); st.tipo = t; desenha(); return; }
        bs.disabled = true; bs.textContent = 'Salvando…';
        api('provasalvar', { id: cad ? cad.id : '', bloco: blocoN || '', turma: cad ? cad.turma : sTurma.value, bim: cad ? cad.bim : sBim.value, av: cad ? cad.av : sAv.value, grupo: st.grupo, comp: comp.value.trim(), nq: n, total: total.value, gabA: txt('A'), gabB: st.usa.B ? txt('B') : '', gabC: st.usa.C ? txt('C') : '' }).then(function (d) {
          bs.disabled = false; bs.textContent = cad && !blocoN ? 'Salvar' : 'Salvar prova'; if (!d.ok) { alerta(msg, d.msg); return; } toast('Gabarito salvo (' + d.id + ')'); voltaCamada(); rec();
        }).catch(function (e) { bs.disabled = false; bs.textContent = cad && !blocoN ? 'Salvar' : 'Salvar prova'; alerta(msg, erroTxt(e)); });
      };
      setNq(got ? got.bloco.nq : (st.grupo === 'AEE' ? 4 : 8));
    }).catch(function (e) { corpo.textContent = ''; corpo.appendChild(erroBox(e)); });
  }

  // ---------- gerar cartoes ----------
  function janelaCartoes(c) {
    var sh = janela('Cartões · ' + c.turma + ' · ' + (AV_ROT[c.av] || c.av)), corpo = el('div', { cls: 'muted', txt: 'Carregando os alunos…' }); sh.appendChild(corpo);
    var comuns = ['A', 'B', 'C'].filter(function (t) { return c.blocos.every(function (b) { return b.tipos.indexOf(t) >= 0; }); }), modo = 'A', sel = {};
    api('provacartoes', { id: c.id, modo: 'A' }).then(function (d) {
      if (!d.ok) { corpo.textContent = d.msg; return; }
      corpo.textContent = ''; corpo.className = '';
      var ntot = c.blocos.reduce(function (s, b) { return s + b.nq; }, 0), nmax = Math.max.apply(null, c.blocos.map(function (b) { return b.nq; })), porFolha = nmax <= 4 ? 8 : 6;
      corpo.appendChild(el('div', { cls: 'cqp-h' }, [el('b', { txt: c.blocos.length + ' disciplina(s) · ' + ntot + ' questões por cartão' }), el('small', { txt: 'Formato automático: ' + porFolha + ' cartões por folha A4, com linha de corte e tesoura' })]));
      var op = [['A', 'Uma prova só (Laranja)']]; if (comuns.indexOf('B') >= 0) op.push(['AB', 'Duas provas: Laranja e Melancia alternadas']); if (comuns.indexOf('C') >= 0) op.push(['ABC', 'Três provas: Laranja, Melancia e Uva']);
      corpo.appendChild(el('label', { txt: 'Versões da prova' })); corpo.appendChild(seg(op, 'A', function (v) { modo = v; }));
      if (comuns.length < 2) corpo.appendChild(el('div', { cls: 'muted', txt: 'Para usar mais de uma versão (A/B/C), cada professor precisa cadastrar o gabarito Melancia (B) e Uva (C) da sua disciplina.' }));
      var aee = c.grupo === 'AEE'; d.itens.forEach(function (i) { sel[i.mat] = !aee; });
      corpo.appendChild(el('label', { txt: aee ? 'Marque os alunos do AEE' : 'Alunos' }));
      var master = el('input', { type: 'checkbox' }), cnt = el('b'), busca = el('input', { cls: 'fi pk-busca', type: 'search', placeholder: 'Buscar aluno', autocomplete: 'off' }), lst = el('div', { cls: 'pk-list' }), linhas = [];
      var go = el('button', { cls: 'prim', style: 'width:100%' }), msg = el('div', { cls: 'msg' });
      function conta() {
        var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length; cnt.textContent = n + '/' + d.itens.length; master.checked = n > 0 && n === d.itens.length; master.indeterminate = n > 0 && n < d.itens.length;
        go.textContent = n ? '🖨 Gerar PDF (' + n + (n === 1 ? ' cartão)' : ' cartões)') : 'Marque os alunos';
      }
      corpo.appendChild(el('label', { cls: 'pk-all' }, [master, el('b', { txt: 'Marcar / Desmarcar todos' }), cnt]));
      corpo.appendChild(busca); corpo.appendChild(lst);
      d.itens.forEach(function (i) {
        var cb = el('input', { type: 'checkbox', cls: 'aluno-checkbox' }); cb.checked = !!sel[i.mat];
        var row = el('label', { cls: 'aluno-row' }, [cb, el('span', { cls: 'pk-n' }, [el('b', { txt: i.nome }), el('small', { txt: 'Matrícula ' + i.mat })])]); row.setAttribute('data-nome', String(i.nome || '').toLowerCase());
        cb.onchange = function () { sel[i.mat] = cb.checked; conta(); }; linhas.push({ row: row, cb: cb, mat: i.mat }); lst.appendChild(row);
      });
      master.onchange = function () { linhas.forEach(function (x) { if (x.row.style.display !== 'none') { x.cb.checked = master.checked; sel[x.mat] = master.checked; } }); conta(); };
      busca.oninput = function () { var q = busca.value.trim().toLowerCase(); linhas.forEach(function (x) { x.row.style.display = x.row.getAttribute('data-nome').indexOf(q) >= 0 ? '' : 'none'; }); };
      conta(); corpo.appendChild(msg); corpo.appendChild(el('div', { cls: 'pk-foot' }, [go]));
      go.onclick = function () {
        var mats = Object.keys(sel).filter(function (k) { return sel[k]; }); if (!mats.length) { alerta(msg, 'Marque pelo menos um aluno.'); return; }
        go.disabled = true; go.textContent = 'Gerando…'; msg.textContent = '';
        api('provacartoes', { id: c.id, modo: modo, mats: mats }).then(function (r) {
          if (!r.ok) throw new Error(r.msg); if (!window.OMR) throw new Error('Falta o arquivo omr.js no GitHub.');
          return OMR.cartoes(r.prova, r.itens).then(function (o) { go.disabled = false; conta(); saidaBlob('Cartões-resposta', 'Cartoes_' + c.turma + '_' + (AV_ROT[c.av] || c.av) + '_' + c.id, o.pdf, o.jpg, r.itens.length + ' cartão(ões) · ' + o.paginas + ' folha(s) · ' + o.porFolha + ' por folha. Imprima em A4, 100% (sem “ajustar à página”), e corte na linha tracejada.' + (r.semGab.length ? ' ATENÇÃO: falta gabarito em: ' + r.semGab.join('; ') : '')); });
        }).catch(function (e) { go.disabled = false; conta(); msg.textContent = (e && e.message) || 'Não foi possível gerar.'; });
      };
    }).catch(function (e) { corpo.textContent = ''; corpo.appendChild(erroBox(e)); });
  }

  // ---------- resultados ----------
  function janelaResultados(c, rec) {
    var sh = janela('Resultados · ' + c.turma + ' · ' + (AV_ROT[c.av] || c.av)), corpo = el('div', { cls: 'muted', txt: 'Carregando…' }); sh.appendChild(corpo);
    function carrega() {
      api('provaresultados', { id: c.id }).then(function (d) {
        if (!d.ok) { corpo.textContent = d.msg; return; } corpo.textContent = ''; corpo.className = '';
        corpo.appendChild(el('div', { cls: 'rb-k' }, [el('div', {}, [el('b', { txt: String(d.itens.length) }), el('span', {}, [el('i', { style: 'background:#15803d' }), document.createTextNode(' Lidos')])]), el('div', {}, [el('b', { txt: String(d.faltam.length) }), el('span', {}, [el('i', { style: 'background:#C9A24B' }), document.createTextNode(' Faltam')])])]));
        d.blocos.forEach(function (b) { corpo.appendChild(el('div', { cls: 'cqb' }, [el('span', { cls: 'cqb-n', txt: b.n }), el('span', { cls: 'nm' }, [el('b', { txt: b.comp }), el('small', { txt: 'Prof. ' + (b.prof || '—') + ' · média ' + notaTxt(b.media) + ' · ' + b.aprov + ' com ≥ 60%' + (b.semNota ? ' · ' + b.semNota + ' sem gabarito' : '') })])])); });
        var semN = d.blocos.some(function (b) { return b.semNota; });
        if (semN) { var rc = el('button', { cls: 'prim', txt: '🔄 Recalcular notas (gabarito novo)', style: 'width:100%;margin:8px 0' }); rc.onclick = function () { rc.disabled = true; api('provarecalcular', { id: c.id }).then(function (r) { toast(r.alterados + ' nota(s) atualizada(s)'); carrega(); }); }; corpo.appendChild(rc); }
        d.itens.forEach(function (a) {
          var bd = el('span', { cls: 'rb-bd' }, d.blocos.map(function (b) { var n = a.notas[b.n], cl = (n === null || n === undefined || n === '') ? 'none' : (Number(n) >= 0.6 * Number(b.total || 10) ? 'pass' : 'fail'); return el('i', { cls: 'grade-badge ' + cl, title: b.comp, txt: notaTxt(n) }); }));
          corpo.appendChild(el('div', { cls: 'result-item-row' }, [el('span', { cls: 'av g', txt: iniciais(a.nome) }), el('span', { cls: 'result-student-info' }, [el('b', { txt: a.nome }), el('div', { cls: 'result-student-meta' }, [document.createTextNode('Prova '), el('span', { style: 'color:' + (TIPO_COR[a.tipo] || '#555') + ';font-weight:700', txt: TIPO_NOME[a.tipo] || a.tipo })])]), bd]));
        });
        if (d.faltam.length) { corpo.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:12px', txt: 'Ainda não lidos' })); corpo.appendChild(el('div', { cls: 'muted', txt: d.faltam.map(function (a) { return a.nome; }).join(' · ') })); }
        var cab = ['Estudante', 'Prova'].concat(d.blocos.map(function (b) { return b.comp; })).concat(['Situação']);
        var linhas = d.itens.map(function (a) { return [a.nome, TIPO_NOME[a.tipo] || a.tipo].concat(d.blocos.map(function (b) { return notaTxt(a.notas[b.n]); })).concat(['Lido']); });
        var base = nomeSeguro('Resultado_' + c.turma + '_' + c.id), fb = el('div', { cls: 'okmsg' });
        var docR = { ano: anoAtual(), titulo: 'Resultado da prova · ' + c.turma + ' · ' + (AV_ROT[c.av] || c.av), sub: c.bim + 'º período · ' + d.blocos.map(function (b) { return b.comp + ' (Prof. ' + b.prof + ')'; }).join(' · '), kpis: [['Lidos', d.itens.length], ['Faltam', d.faltam.length]].concat(d.blocos.map(function (b) { return ['Média ' + b.comp.slice(0, 12), notaTxt(b.media)]; })).slice(0, 6), cols: cab, w: cab.map(function (x, i) { return i === 0 ? 3.2 : (i === cab.length - 1 ? 2.4 : 1); }), rows: linhas, nota: 'Notas calculadas pelo gabarito de cada disciplina.' };
        var bPdf = el('button', { cls: 'prim', txt: '⬇ Baixar PDF' }), bXl = el('button', { cls: 'sec xl', txt: '📊 Baixar Excel (.xlsx)' });
        bPdf.onclick = function () {
          if (!window.DocGen) { fb.textContent = 'Atualize o app (falta o arquivo docs.js).'; return; }
          bPdf.disabled = true; fb.textContent = 'Gerando o PDF…';
          DocGen.pdf(docR).then(function (blob) { baixar(blob, base + '.pdf'); fb.textContent = '✔ PDF salvo em Downloads: ' + base + '.pdf'; }).catch(function () { fb.textContent = 'Não consegui gerar o PDF.'; }).then(function () { bPdf.disabled = false; });
        };
        bXl.onclick = function () {
          if (!window.XL) { fb.textContent = 'Atualize o app (falta o arquivo xlsx.js).'; return; }
          try { baixar(XL.xlsx(xlResultado(c, d).sheets), base + '.xlsx'); fb.textContent = '✔ Excel salvo em Downloads: ' + base + '.xlsx'; } catch (e) { fb.textContent = 'Não consegui gerar o Excel.'; }
        };
        corpo.appendChild(el('div', { cls: 'sticky-exam-footer' }, [bXl, bPdf])); corpo.appendChild(fb);
      }).catch(function (e) { corpo.textContent = ''; corpo.appendChild(erroBox(e)); });
    }
    carrega();
  }

  // =====================================================================================
  // PEDIDO DE REFEIÇÃO (professor ate 10:45) e visao da Cantina / Gestao
  // =====================================================================================
  function minHM(t) { var m = String(t || '').match(/(\d+):(\d+)/); return m ? Number(m[1]) * 60 + Number(m[2]) : 0; }
  function faltaTxt(a, l) { var d = minHM(l) - minHM(a); if (d <= 0) return 'prazo encerrado'; return 'faltam ' + (d >= 60 ? Math.floor(d / 60) + 'h' : '') + (d % 60 ? ('0' + d % 60).slice(-2) + 'min' : ''); }
  function telaPedidoRef() {
    limpaTimers(); subLimpa(); $app.textContent = ''; $app.appendChild(topo('Minha refeição'));
    var pane = el('div', { cls: 'pane' }, [el('div', { cls: 'sec-t big', txt: 'Peça a sua refeição de hoje' })]), out = el('div', { cls: 'muted', txt: 'Carregando…' }); pane.appendChild(out); $app.appendChild(pane);
    function carrega() {
      api('pedidoshoje').then(function (d) {
        out.textContent = ''; out.className = '';
        out.appendChild(el('div', { cls: 'cq-st ' + (d.aberto ? 'ok' : 'erro'), txt: d.aberto ? ('Prazo até ' + d.limite + ' · ' + faltaTxt(d.agora, d.limite)) : ('Prazo encerrado às ' + d.limite + '. Fale com a coordenação.') }));
        var msg = el('div', { cls: 'msg' });
        d.refeicoes.forEach(function (ref) {
          var tenho = !!d.eu[ref], b = el('button', { cls: 'refb' + (tenho ? ' on' : '') });
          b.appendChild(icone(tenho ? 'check' : 'refeicao', 26));
          b.appendChild(el('span', { cls: 'tx' }, [el('b', { txt: ref }), el('small', { txt: tenho ? 'Pedido feito · toque para cancelar' : 'Toque para pedir' })]));
          if (!d.aberto && S.papel !== 'DIRECAO' && S.papel !== 'ADMIN') b.disabled = true;
          b.onclick = function () {
            b.disabled = true; msg.textContent = '';
            api('pedidosalvar', { refeicao: ref, quer: !tenho }).then(function (r) {
              if (!r.ok) { b.disabled = false; msg.textContent = r.msg; return; }
              toast(r.quer ? ref + ': pedido enviado à cantina' : ref + ': pedido cancelado'); carrega();
            }).catch(function (e) { b.disabled = false; msg.textContent = offline(e) ? 'Sem internet.' : erroTxt(e); });
          };
          out.appendChild(b);
        });
        out.appendChild(msg);
        out.appendChild(el('div', { cls: 'muted', style: 'margin-top:12px', txt: 'Este pedido é só para o professor. Os alunos são contados pela leitura do QR na portaria. Hoje a cantina recebeu ' + (d.totais['Almoço'] || 0) + ' almoço(s) e ' + (d.totais['Lanche da tarde'] || 0) + ' lanche(s) de professores.' }));
      }).catch(function (e) { out.textContent = ''; out.appendChild(erroBox(e)); });
    }
    carrega();
  }
  function telaPedidos() {
    limpaTimers(); subLimpa(); $app.textContent = ''; $app.appendChild(topo('Refeições dos professores'));
    var pane = el('div', { cls: 'pane' }, [el('div', { cls: 'sec-t big', txt: 'Pedidos de hoje' })]), out = el('div', { cls: 'muted', txt: 'Carregando…' }); pane.appendChild(out); $app.appendChild(pane);
    Promise.all([api('pedidoshoje'), api('pedidosmensal').catch(function () { return null; })]).then(function (r) {
      var d = r[0], m = r[1]; out.textContent = ''; out.className = '';
      out.appendChild(el('div', { cls: 'cq-st ' + (d.aberto ? 'ok' : ''), txt: d.aberto ? ('Pedidos abertos até ' + d.limite + ' · ' + faltaTxt(d.agora, d.limite)) : ('Pedidos encerrados às ' + d.limite) }));
      out.appendChild(el('div', { cls: 'kpis6' }, [['Almoço', d.totais['Almoço'] || 0], ['Lanche', d.totais['Lanche da tarde'] || 0]].map(function (k) { return el('div', { cls: 'kp' }, [el('b', { txt: k[1] }), el('span', { txt: k[0] })]); })));
      d.refeicoes.forEach(function (ref) {
        out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:12px', txt: ref }));
        var l = (d.nomes && d.nomes[ref]) || [];
        if (!l.length) { out.appendChild(el('div', { cls: 'vazio', txt: 'Nenhum pedido ainda.' })); return; }
        out.appendChild(el('div', { cls: 'nomes' }, l.map(function (n) { return el('span', { cls: 'nome' + (n.fora ? ' fora' : ''), txt: n.nome }); })));
      });
      if (m && m.meses.length) {
        out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:18px', txt: 'Almoço no mês · ' + m.ano + ' (professores + alunos por QR)' }));
        var mx = Math.max.apply(null, m.meses.map(function (x) { return x.totAlmoco; }).concat([1]));
        m.meses.forEach(function (x) {
          out.appendChild(el('div', { cls: 'pm' }, [el('b', { txt: x.rot + ' · ' + x.totAlmoco + ' almoços' }),
            el('div', { cls: 'pm-b' }, [el('i', { style: 'width:' + Math.round(x.totAlmoco * 100 / mx) + '%' })]),
            el('small', { cls: 'muted', txt: 'Professores ' + x.profAlmoco + (x.pctProfAlmoco !== null ? ' (' + x.pctProfAlmoco + '%)' : '') + ' · Alunos (QR) ' + x.alunoAlmoco + ' · Lanche: prof. ' + x.profLanche + ', alunos ' + x.alunoLanche })]));
        });
        var t = m.total; out.appendChild(el('div', { cls: 'muted', style: 'margin-top:6px', txt: 'Ano: ' + t.totAlmoco + ' almoços (' + t.profAlmoco + ' de professores) e ' + t.totLanche + ' lanches.' }));
      }
    }).catch(function (e) { out.textContent = ''; out.appendChild(erroBox(e)); });
  }

  // =====================================================================================
  // EVENTOS (v17): camisa, ingresso, lanche coletivo... aberto a qualquer professor e a gestao
  // =====================================================================================
  function reais(n) { return 'R$ ' + (Math.round((Number(n) || 0) * 100) / 100).toFixed(2).replace('.', ','); }
  function stDoa(s) { return s === 'SIM' ? ['Doação recebida · obrigado!', 'ok'] : (s === 'AGUARDANDO' ? ['Aviso enviado · aguardando confirmação', 'aviso'] : ['Falta enviar a doação', 'erro']); }
  function stEv(s) { return s === 'SIM' ? ['Pago', 'ok'] : (s === 'AGUARDANDO' ? ['Aguardando confirmação', 'aviso'] : ['Falta pagar', 'erro']); }
  function brDate(iso) { var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
  // prazo sempre dd/mm/aaaa (aceita texto de data longo, ISO ou dd/mm/aaaa)
  function fp(v) {
    var t = String(v === null || v === undefined ? '' : v).trim(); if (!t) return '';
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(t)) return t;
    var d = new Date(t); if (isNaN(d.getTime())) return t;
    try { return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Fortaleza' }).format(d); } catch (e) { return t; }
  }
  var BAN_CORES = ['#0B1F4B', '#1565C0', '#1E7B4F', '#8E1B3A', '#6A1B9A', '#E65100'];
  function corTxt(h) { var m = /^#([0-9a-f]{6})$/i.exec(h || ''); if (!m) return '#fff'; var n = parseInt(m[1], 16), l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l > 0.68 ? '#0B1F4B' : '#fff'; }
  function bannerCodigo(b) { b = b || {}; return 'T=' + (b.t || '') + ';S=' + (b.s || '') + ';C=' + (b.c || '') + ';A=' + (b.a || 'alterna'); }
  function bannerDeCodigo(txt) { var o = { t: '', s: '', c: '', a: 'alterna' }; String(txt || '').split(';').forEach(function (p) { var i = p.indexOf('='); if (i < 1) return; var k = p.slice(0, i).trim().toUpperCase(), v = p.slice(i + 1).trim(); if (k === 'T') o.t = v.replace(/[<>]/g, '').slice(0, 40); else if (k === 'S') o.s = v.replace(/[<>]/g, '').slice(0, 70); else if (k === 'C' && /^#[0-9a-f]{6}$/i.test(v)) o.c = v; else if (k === 'A' && /^(alterna|balanca|nenhuma)$/.test(v)) o.a = v; }); return o; }
  // faixa de abertura do evento: camisa masculina e feminina se alternam (calmo, sem poluir)
  function heroEv(ev, ban, camisa) {
    ban = ban || {}; var cor = ban.c || '#0B1F4B', a = ban.a || 'alterna', box = el('div', { cls: 'herov', style: 'background:linear-gradient(135deg,' + cor + ',' + cor + 'CC);color:' + corTxt(cor) });
    var sh = el('div', { cls: 'hsh ' + (camisa ? a : 'nenhuma') });
    if (camisa) {
      var m = el('span', { cls: 'ha' }, [icone('camisaM', 58), el('small', { txt: 'Masculina' })]), f = el('span', { cls: 'hb' }, [icone('camisaF', 58), el('small', { txt: 'Feminina' })]); sh.appendChild(m); sh.appendChild(f);
    } else sh.appendChild(el('span', { cls: 'ha' }, [icone('mais', 52)]));
    box.appendChild(sh);
    box.appendChild(el('div', { cls: 'htx' }, [el('b', { txt: ban.t || ev.nome }), el('small', { txt: ban.s || (camisa ? 'Escolha o modelo e o tamanho' : '') })]));
    return box;
  }
  function isoDate(br) { var m = String(br || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  function crc16(s) { var c = 0xFFFF; for (var i = 0; i < s.length; i++) { c ^= s.charCodeAt(i) << 8; for (var j = 0; j < 8; j++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; } return ('000' + c.toString(16).toUpperCase()).slice(-4); }
  function pixPayload(ev, valor) {
    function f(id, v) { v = String(v); return id + ('0' + v.length).slice(-2) + v; }
    function asc(t, n) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, '').toUpperCase().slice(0, n); }
    var chave = String(ev.pixChave || '').trim(); if (!chave) return '';
    var conta = f('00', 'br.gov.bcb.pix') + f('01', chave);
    var p = f('00', '01') + f('26', conta) + f('52', '0000') + f('53', '986') + (valor > 0 ? f('54', Number(valor).toFixed(2)) : '') + f('58', 'BR') + f('59', asc(ev.pixNome || 'EVENTO', 25) || 'EVENTO') + f('60', asc(ev.pixCidade || 'BALSAS', 15) || 'BALSAS') + f('62', f('05', '***')) + '6304';
    return p + crc16(p);
  }
  function copiar(t, ok) {
    function fim() { toast(ok || 'Copiado'); }
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(fim, function () { cp2(); }); return; } } catch (e) { }
    cp2();
    function cp2() { var a = el('textarea', { style: 'position:fixed;opacity:0' }); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); fim(); } catch (e) { toast('Não foi possível copiar'); } a.remove(); }
  }
  function icoModelo(k, i) { return k === 'M' || (k !== 'F' && k !== 'B' && i === 0) ? 'camisaM' : 'camisaF'; }
  var EV_ST = { PENDENTE: ['Aguardando aprovação', 'a'], ABERTO: ['Aberto', 'ok'], FECHADO: ['Pedidos fechados', 't'], PRODUCAO: ['Em produção', 't'], CHEGOU: ['Chegou', 'ok'], ENCERRADO: ['Encerrado', 'e'], RECUSADO: ['Recusado', 'e'] };
  var EV_TIPO = { COMPRA: 'Compra (camisa, ingresso, lanche…)', DOACAO: 'Doação / contribuição', AMIGO: 'Amigo secreto', CONFIRMA: 'Confirmação de presença', PASSEIO: 'Passeio / visita técnica', TRABALHO: 'TRABALHO ESCOLAR' };
  function chipSt(st) { var m = EV_ST[st] || [st, 't']; return el('span', { cls: 'chp ' + m[1], txt: m[0] }); }
  function driveImg(u) { var m = String(u || '').match(/\/d\/([\w-]{10,})/) || String(u || '').match(/[?&]id=([\w-]{10,})/); return m ? 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w900' : u; }
  function voltaEv() { return S.perfil === 'aluno' ? telaDiarioAluno : telaDiario; }
  function hojeIso() { var d = new Date(), z = function (n) { return ('0' + n).slice(-2); }; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  function telaEventos() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('Eventos'));
    var pane = el('div', { cls: 'pane' }, [el('div', { cls: 'sec-t big', txt: 'Eventos' })]), out = el('div', { cls: 'muted', txt: 'Carregando…' }); pane.appendChild(out); $app.appendChild(pane);
    api('eventolista').then(function (d) {
      out.textContent = ''; out.className = '';
      if (d.lider) out.appendChild(el('div', { cls: 'evbn ok', txt: 'Você é ' + (d.lider === 'LIDER' ? 'Líder' : 'Vice-líder') + ' da turma ' + d.minhaTurma + '. Propostas de colegas até R$ ' + reais(d.limites.lider).replace('R$ ', '') + ' passam por você.' }));
      var dv = d.eventos.filter(function (x) { return x.devo; }); if (dv.length) out.appendChild(el('div', { cls: 'evbn warn', txt: '⚠ Você tem pagamento pendente em ' + dv.length + ' evento(s).' }));
      var nb = btnIco('mais', d.ehAluno ? 'Propor evento da minha turma' : 'Novo evento', 'prim big'); nb.onclick = function () { formEvento(null, d, telaEventos); }; out.appendChild(nb);
      var fmE = d.eventos.filter(function (x) { return x.id === 'EVFORMATURA'; })[0];
      if (d.lider && fmE && fmE.status === 'ABERTO') { var nf = btnIco('mais', 'Propor ação da Formatura (arrecadação)', 'prim big', 'background:#C9A24B;color:#0B1F4B'); nf.onclick = function () { formEvento(null, Object.assign({}, d, { formatura: true }), telaEventos); }; out.appendChild(nf); }
      var ap = d.eventos.filter(function (e) { return e.possoAprovar; });
      if (ap.length) { out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:14px;color:#C98A12', txt: 'Aguardando a sua aprovação (' + ap.length + ')' })); ap.forEach(function (e) { out.appendChild(cartao(e)); }); }
      if (!d.eventos.length) out.appendChild(el('div', { cls: 'vazio', txt: d.ehAluno ? 'Nenhum evento liberado para a sua turma ainda.' : 'Nenhum evento ainda. Toque em “Novo evento” para criar (camisa, amigo secreto, passeio…).' }));
      else if (ap.length) out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:14px', txt: 'Todos os eventos' }));
      d.eventos.filter(function (e) { return !e.possoAprovar; }).forEach(function (e) { out.appendChild(cartao(e)); });
      if (S.papel === 'DIRECAO' || S.papel === 'ADMIN') { var bq = btnIco('doc', 'Encerrar o ano: arquivar eventos…', 'cb ful', 'background:#5B6478;margin-top:16px'); bq.onclick = arquivarJanela; out.appendChild(bq); }
    }).catch(function (e) { out.textContent = ''; out.appendChild(erroBox(e)); });
    function cartao(e) {
      if (e.esm) return el('div', { cls: 'evc enc esm' }, [el('span', { cls: 'tx' }, [el('b', { txt: e.nome }), el('small', { txt: 'Evento fechado · organizador: ' + e.criadorNome + ' (só os convidados participam)' })])]);
      var enc = e.status === 'ENCERRADO' || e.status === 'RECUSADO', b = el('button', { cls: 'evc' + (enc ? ' enc' : '') });
      var anim2 = e.camisa && e.publico === 'ESCOLA' && !enc, pulso = e.tipo === 'DOACAO' && e.publico === 'ESCOLA' && !enc;
      b.appendChild(el('span', { cls: 'ico' + (anim2 ? ' alt2' : '') + (pulso ? ' pulso' : ''), style: 'background:#0B1F4B1F;color:#0B1F4B' }, anim2 ? [el('span', { cls: 'ha' }, [icone('camisaM', 26)]), el('span', { cls: 'hb' }, [icone('camisaF', 26)])] : [icone(e.tipo === 'COMPRA' ? 'camisaM' : 'mais', 26)]));
      var linha;
      if (e.status === 'PENDENTE') linha = 'Falta aprovar: ' + e.falta.map(function (k) { return { lider: 'Líder/Vice', prof: 'Professor', trio: 'Trio Gestor' }[k]; }).join(' + ');
      else if (e.tipo === 'DOACAO') linha = e.meuQtd ? 'Minha doação: ' + reais(e.meuValor) + (e.meuAnon ? ' · anônima' : '') + (e.meuStatus === 'SIM' ? ' · recebida' : ' · falta enviar') : (e.aberto ? 'Você ainda não doou' : '');
      else if (e.tipo === 'COMPRA') linha = e.meuQtd ? 'Meu pedido: ' + e.meuQtd + (e.meuStatus === 'SIM' ? ' · pago' : ' · falta pagar') : (e.aberto ? 'Você ainda não pediu' : '');
      else linha = e.minhaResp === 'SIM' ? 'Você vai participar' : (e.minhaResp === 'NAO' ? 'Você respondeu que não vai' : (e.aberto ? 'Responda se vai participar' : ''));
      var tx = el('span', { cls: 'tx' }, [el('b', { txt: e.nome }), el('small', { txt: e.grupo + (e.prazo ? ' · até ' + fp(e.prazo) : '') + ' · ' + (e.tipo === 'DOACAO' ? e.pessoas + ' doação(ões)' : e.tipo === 'COMPRA' ? e.pessoas + ' pedido(s)' : e.confirmados + ' confirmado(s)') }), el('small', { cls: e.meuQtd || e.minhaResp === 'SIM' ? 'meu' : 'pend', txt: linha })]);
      tx.insertBefore(el('span', { cls: 'chp ' + (EV_ST[e.status] || ['', 't'])[1] + ' sm', txt: (EV_ST[e.status] || [e.status])[0] }), tx.firstChild);
      if (e.alerta) tx.appendChild(el('small', { cls: 'alr', txt: e.alerta === 'VENCIDO' ? '⚠ Prazo vencido: prorrogue ou feche os pedidos' : (e.alerta === 'HOJE' ? '⚠ O prazo vence hoje' : '⚠ O prazo vence amanhã') }));
      if (e.devo) tx.appendChild(el('small', { cls: 'alr', txt: e.cobrado ? '⚠ Cobrança em ' + e.cobrado + ': falta pagar' : '⚠ Falta pagar' }));
      b.appendChild(tx); b.appendChild(el('span', { cls: 'ch', txt: '›' })); b.onclick = function () { telaEvento(e.id); }; return b;
    }
  }
  // ---- v18.1: arquivos, imagens e senha
  function lerB64(file) { return new Promise(function (ok, no) { var fr = new FileReader(); fr.onload = function () { ok(String(fr.result).split(',')[1] || ''); }; fr.onerror = function () { no(new Error('Não foi possível ler o arquivo.')); }; fr.readAsDataURL(file); }); }
  function comprimeImg(file, lado, q) {
    return new Promise(function (ok, no) {
      var fr = new FileReader(); fr.onerror = function () { no(new Error('Não foi possível ler a imagem.')); };
      fr.onload = function () { var im = new Image(); im.onerror = function () { no(new Error('Imagem inválida.')); }; im.onload = function () {
        var k = Math.min(1, lado / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        var u = c.toDataURL('image/jpeg', q); ok({ dados: u.split(',')[1], mime: 'image/jpeg', url: u }); }; im.src = fr.result; };
      fr.readAsDataURL(file);
    });
  }
  function imgEv(id, slot, valor, im) { if (String(valor).indexOf('drive:') === 0) { api('eventoimg', { id: id, slot: slot }).then(function (x) { if (x && x.ok && x.dados) im.src = 'data:' + x.mime + ';base64,' + x.dados; else if (x && x.url) im.src = driveImg(x.url); else im.style.display = 'none'; }).catch(function () { im.style.display = 'none'; }); } else im.src = driveImg(valor); }
  function baixaB64(nome, mime, dados) { var b = atob(dados), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); var url = URL.createObjectURL(new Blob([u], { type: mime || 'application/octet-stream' })), a = el('a', { href: url, download: nome }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000); }
  function pedeSenha(titulo, texto, rotBtn, fn) {
    var sh = janela(titulo), pin = el('input', { cls: 'fi', type: 'password', inputmode: 'numeric', placeholder: 'Sua senha (PIN)', autocomplete: 'off', maxlength: 12 }), mt = el('div', { cls: 'msg' }), go = btnIco('check', rotBtn, 'prim big', 'background:#B42318');
    sh.appendChild(el('div', { cls: 'muted', txt: texto })); sh.appendChild(pin); sh.appendChild(mt); sh.appendChild(go);
    go.onclick = function () { if (!pin.value.trim()) { alerta(mt, 'Digite a sua senha.', pin); return; } go.disabled = true; fn(pin.value.trim()).then(function (x) { if (x && x.ok === false) { go.disabled = false; alerta(mt, x.msg || 'Erro'); return; } voltaCamada(); }).catch(function (e) { go.disabled = false; alerta(mt, offline(e) ? 'Sem internet.' : erroTxt(e)); }); };
  }
  function arquivarJanela() {
    var sh = janela('Encerrar o ano: arquivar eventos'), cx = el('div', { cls: 'muted', txt: 'Conferindo…' }); sh.appendChild(cx);
    api('eventoarquivar', {}).then(function (x) {
      cx.textContent = ''; if (!x.eventos.length) { cx.textContent = 'Nada para arquivar: não há evento encerrado, recusado ou vencido há mais de 30 dias.'; return; }
      cx.appendChild(el('div', { cls: 'evbn', txt: x.eventos.length + ' evento(s) vão para as abas “_Arq” da planilha (nada é apagado): encerrados, recusados e os vencidos há mais de 30 dias. Linhas movidas: pedidos ' + (x.linhas.EventoPedidos || 0) + ', respostas ' + (x.linhas.EventoResp || 0) + ', entregas ' + (x.linhas.Entregas || 0) + '.' }));
      x.eventos.slice(0, 12).forEach(function (e) { cx.appendChild(el('div', { cls: 'muted', txt: '• ' + e.nome + ' (' + (EV_ST[e.status] || [e.status])[0] + (e.prazo ? ', prazo ' + fp(e.prazo) : '') + ')' })); });
      var cf = el('input', { cls: 'fi', placeholder: 'Digite ARQUIVAR' }), mt = el('div', { cls: 'msg' }), go = btnIco('check', 'Arquivar agora', 'prim big', 'background:#B42318'); sh.appendChild(cf); sh.appendChild(mt); sh.appendChild(go);
      var pergunta = el('div', { cls: 'evbn warn', style: 'display:none' }), sim = el('button', { cls: 'prim', style: 'background:#B42318', txt: 'Sim' }), nao = el('button', { cls: 'sec', txt: 'Não' });
      pergunta.appendChild(el('b', { txt: 'Apagará todos os eventos da escola?' })); pergunta.appendChild(el('div', { txt: 'Eles saem da lista e vão para as abas “_Arq” da planilha (nada se perde). Depois digite ARQUIVAR para concluir.' })); pergunta.appendChild(el('div', { cls: 'acoes' }, [sim, nao])); sh.insertBefore(pergunta, mt);
      cf.style.display = 'none'; var go0 = go; go0.onclick = function () { pergunta.style.display = ''; go0.style.display = 'none'; };
      nao.onclick = function () { pergunta.style.display = 'none'; go0.style.display = ''; cf.style.display = 'none'; };
      sim.onclick = function () { pergunta.style.display = 'none'; cf.style.display = ''; go0.style.display = ''; go0.textContent = 'Concluir arquivamento'; go0.onclick = rodar; cf.focus(); };
      function rodar() { go.disabled = true; api('eventoarquivar', { confirma: cf.value }).then(function (r) { if (r.previa || r.ok === false) { go.disabled = false; alerta(mt, r.msg || 'Digite ARQUIVAR para confirmar.', cf); return; } voltaCamada(); toast(r.arquivados + ' evento(s) arquivado(s)'); telaEventos(); }).catch(function (e) { go.disabled = false; alerta(mt, erroTxt(e)); }); };
    }).catch(function (e) { cx.textContent = erroTxt(e); });
  }
  // bloco de entrega de arquivo (trabalho escolar): aluno envia, professor do componente recebe, valida e pontua
  function entregaBloco(out, id, ev, recarrega) {
    var box = el('div'), cx = el('div', { cls: 'muted', txt: 'Carregando…' }); box.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:16px', txt: 'Entrega do trabalho · AV-2' })); box.appendChild(cx);
    api('entregaget', { id: id }).then(function (x) {
      if (!x || !x.ok) return; out.appendChild(box); cx.textContent = ''; var en = x.entrega, ST = { ENVIADO: ['Enviado · aguardando o professor', 'a'], ACEITO: ['Aceito', 'ok'], DEVOLVIDO: ['Devolvido para refazer', 'e'] };
      if (en) {
        var st = ST[en.status] || [en.status, 't'];
        cx.appendChild(el('div', { cls: 'chips' }, [el('span', { cls: 'chp ' + st[1] + ' sm', txt: st[0] + (en.status === 'ACEITO' && en.nota !== '' ? ' · nota ' + String(en.nota).replace('.', ',') : '') })]));
        cx.appendChild(el('div', { cls: 'muted', txt: en.arquivo + ' (' + en.tipo + ', ' + Math.max(1, Math.round(en.bytes / 1024)) + ' KB) · enviado por ' + en.por + ' em ' + en.quando }));
        if (en.comentario) cx.appendChild(el('div', { cls: 'evbn' + (en.status === 'DEVOLVIDO' ? ' warn' : ''), txt: 'Professor: ' + en.comentario }));
        var bd = btnIco('doc', 'Baixar arquivo', 'cb ful', 'background:#0B1F4B'); bd.onclick = function () { bd.disabled = true; api('entregabaixar', { id: id }).then(function (r) { bd.disabled = false; if (!r.ok) { toast(r.msg); return; } baixaB64(r.nome, r.mime, r.dados); }).catch(function (e) { bd.disabled = false; toast(erroTxt(e)); }); }; cx.appendChild(bd);
      } else cx.appendChild(el('div', { cls: 'vazio', txt: 'Nenhum arquivo enviado ainda.' }));
      if (x.podeEnviar && (!en || en.status !== 'ACEITO')) {
        var fi = el('input', { type: 'file', accept: '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.png,.jpg,.jpeg', style: 'display:none' }), mt = el('div', { cls: 'msg' }), bs = btnIco('mais', en ? 'Enviar outra versão (até 5 MB)' : 'Enviar arquivo (até 5 MB)', 'cb ful', 'background:#2E7D32;margin-top:8px');
        bs.onclick = function () { fi.click(); };
        fi.onchange = function () {
          var f = fi.files && fi.files[0]; if (!f) return; if (f.size > x.max) { alerta(mt, 'O arquivo tem ' + (f.size / 1048576).toFixed(1).replace('.', ',') + ' MB. O limite é 5 MB.'); return; }
          bs.disabled = true; alerta(mt, 'Enviando…', null, true);
          lerB64(f).then(function (b) { return api('entregaenviar', { id: id, nome: f.name, dados: b }); }).then(function (r) { bs.disabled = false; if (!r.ok) { alerta(mt, r.msg); return; } toast('Arquivo enviado'); recarrega(); }).catch(function (e) { bs.disabled = false; alerta(mt, offline(e) ? 'Sem internet. Tente de novo com sinal melhor.' : erroTxt(e)); });
        };
        cx.appendChild(bs); cx.appendChild(fi); cx.appendChild(mt); cx.appendChild(el('div', { cls: 'muted', txt: 'PDF, Word, PowerPoint, Excel, PNG ou JPG. O arquivo vai direto para o professor do componente; ninguém vê onde fica guardado.' }));
      }
      if (x.podeAvaliar && en) {
        cx.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:12px', txt: 'Avaliar (nota da AV-2)' }));
        var nt = el('input', { cls: 'fi', inputmode: 'decimal', placeholder: 'Nota de 0 a 10', maxlength: 5, 'data-nomny': '1' }), cm = el('input', { cls: 'fi', placeholder: 'Comentário para o grupo (opcional)', maxlength: 200 }), mt2 = el('div', { cls: 'msg' }); if (en.nota !== '') nt.value = String(en.nota).replace('.', ',');
        var rowb = el('div', { cls: 'acoes tb' }), ba = btnIco('check', 'Aceitar e dar nota', 'cb', 'background:#2E7D32'), bv = btnIco('faltas', 'Devolver para refazer', 'cb', 'background:#EF6C00');
        function av(stt) { return function () { ba.disabled = bv.disabled = true; api('entregaavaliar', { id: id, status: stt, nota: nt.value, comentario: cm.value }).then(function (r) { if (!r.ok) { ba.disabled = bv.disabled = false; alerta(mt2, r.msg); return; } toast(stt === 'ACEITO' ? 'Aceito' : 'Devolvido'); recarrega(); }).catch(function (e) { ba.disabled = bv.disabled = false; alerta(mt2, erroTxt(e)); }); }; }
        ba.onclick = av('ACEITO'); bv.onclick = av('DEVOLVIDO'); rowb.appendChild(ba); rowb.appendChild(bv); cx.appendChild(nt); cx.appendChild(cm); cx.appendChild(mt2); cx.appendChild(rowb);
      }
    }).catch(function () { });
  }
  // seletor simples
  function selectOf(opts, val, cls) { var s = el('select', { cls: cls || 'fi' }); opts.forEach(function (o) { var op = el('option', { txt: o[1] }); op.value = o[0]; s.appendChild(op); }); s.value = val; return s; }
  // formulario de evento (novo ou editar). ev = evento do eventoget; d = resposta do eventolista
  function formEvento(ev, d, depois) {
    var aluno = !!d.ehAluno, turmas = d.turmas || [], sh = janela(ev ? 'Editar evento' : (d.formatura ? 'Propor ação da Formatura' : (aluno ? 'Propor evento' : 'Novo evento'))), msg = el('div', { cls: 'msg' });
    sh.classList.add('ev18');
    // seletor em botoes (pilulas) que controla um <select> escondido
    function pilulas(sel, rotulos, alvo) { sel.style.display = 'none'; var w = el('div', { cls: 'pills' }); Array.prototype.forEach.call(sel.options, function (o) { var b = el('button', { cls: 'pill', txt: rotulos && rotulos[o.value] || o.textContent }); b.type = 'button'; b.setAttribute('data-v', o.value); b.onclick = function (e) { e.preventDefault(); sel.value = o.value; pinta(); sel.dispatchEvent(new Event('change')); }; w.appendChild(b); }); function pinta() { Array.prototype.forEach.call(w.children, function (b) { b.classList.toggle('on', b.getAttribute('data-v') === sel.value); }); } pinta(); sel.addEventListener('change', pinta); sel.parentNode.insertBefore(w, sel.nextSibling); }
    function campo(rot, attrs, val, alvo) { var i = el('input', Object.assign({ cls: 'fi' }, attrs || {})); if (val !== undefined) i.value = val; (alvo || sh).appendChild(el('label', { cls: 'fl', txt: rot })); (alvo || sh).appendChild(i); return i; }
    function tit(t) { sh.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:14px', txt: t })); }
    var regrasEl = aluno ? regrasCard(d) : null; if (regrasEl) sh.appendChild(regrasEl.el);
    var nome = campo('Nome do evento', { placeholder: aluno ? 'Ex.: Formatura 2027, Camisa da turma' : 'Ex.: Camisa PROTAGONISTAS 2027' }, ev ? ev.nome : '');
    sh.appendChild(el('label', { cls: 'fl', txt: 'Tipo de evento' }));
    var tipos = [['COMPRA', EV_TIPO.COMPRA], ['DOACAO', EV_TIPO.DOACAO], ['AMIGO', EV_TIPO.AMIGO], ['CONFIRMA', EV_TIPO.CONFIRMA]]; if (!aluno) tipos.push(['PASSEIO', EV_TIPO.PASSEIO]); else tipos.splice(1, 0, ['TRABALHO', EV_TIPO.TRABALHO]); if (d.formatura) tipos = [['DOACAO', EV_TIPO.DOACAO]];
    var tipo = selectOf(tipos, ev ? ev.tipo : 'COMPRA'); sh.appendChild(tipo); pilulas(tipo, { COMPRA: 'Compra', DOACAO: 'Doação', AMIGO: 'Amigo secreto', CONFIRMA: 'Confirmação', PASSEIO: 'Passeio', TRABALHO: 'Trabalho escolar' });
    var exTr = el('div', { cls: 'fade-ex', txt: 'Ex.: Aquisição de itens: cartolina / EVA / isopor' }), compBox = el('div'), compSel = null; sh.appendChild(exTr); sh.appendChild(compBox);
    function desenhaTrab() {
      var t = tipo.value === 'TRABALHO'; exTr.style.display = t ? '' : 'none'; compBox.textContent = ''; compSel = null;
      if (t && aluno) { compBox.appendChild(el('label', { cls: 'fl', txt: 'Componente (matéria) · o professor dele aprova e acompanha' })); compSel = selectOf([['', '— escolha o componente —']].concat((d.componentes || []).map(function (c) { return [c, c]; })), ev && ev.componente || ''); compBox.appendChild(compSel); if (!(d.componentes || []).length) compBox.appendChild(el('div', { cls: 'muted', txt: 'Ainda não há componentes cadastrados para a sua turma: qualquer professor poderá aprovar.' })); }
    }
    // ---- publico
    tit('Para quem é');
    var pubSel = null, conv = {}, turSel = {}, pubBox = el('div');
    (ev && ev.turmas || []).forEach(function (t) { turSel[t] = 1; }); (ev && ev.convidados || []).forEach(function (c) { conv[c.pid] = c.nome; });
    var aviso = el('div', { cls: 'cq-st ok' }); if (aluno) { turSel[d.minhaTurma] = 1; sh.appendChild(aviso); }
    else { pubSel = selectOf([['DOCENTES', 'Sala do Docente · só professores e gestão'], ['ESCOLA', 'Toda a escola'], ['TURMAS', 'Turmas liberadas'], ['CONVIDADOS', 'Só convidados']], ev ? ev.publico : 'DOCENTES'); sh.appendChild(pubSel); pilulas(pubSel, { DOCENTES: 'Professores', ESCOLA: 'Toda a escola', TURMAS: 'Alunos (turmas)', CONVIDADOS: 'Só convidados' }); }
    sh.appendChild(pubBox);
    var acesso = ev && ev.acesso || 'ABERTO', incluiTrio = ev ? ev.incluiTrio !== false : true, acBox = el('div');
    function pubAtual() { return aluno ? (tipo.value === 'TRABALHO' ? 'CONVIDADOS' : 'TURMAS') : pubSel.value; }
    function desenhaPub() {
      pubBox.textContent = ''; var pv = pubAtual();
      if (aluno) aviso.textContent = pv === 'CONVIDADOS' ? 'Grupo do trabalho: você + de 1 a 5 colegas da turma ' + d.minhaTurma : 'Turma ' + d.minhaTurma + ' (sua turma)';
      if (aluno && pv === 'CONVIDADOS') {
        var cn = el('div', { cls: 'muted' }), ls = el('div', { cls: 'cq-sel' }); function ct() { cn.textContent = Object.keys(conv).length + ' de 5 colegas escolhidos'; } ct();
        (d.colegas || []).forEach(function (a) { var cb = el('label', { cls: 'cq-ck' + (conv[a.pid] ? ' on' : '') }, [el('span', { txt: conv[a.pid] ? '☑' : '☐' }), el('b', { txt: a.nome })]); cb.onclick = function (e) { e.preventDefault(); if (!conv[a.pid] && Object.keys(conv).length >= 5) return; if (conv[a.pid]) delete conv[a.pid]; else conv[a.pid] = a.nome; cb.className = 'cq-ck' + (conv[a.pid] ? ' on' : ''); cb.firstChild.textContent = conv[a.pid] ? '☑' : '☐'; ct(); }; ls.appendChild(cb); });
        pubBox.appendChild(ls); pubBox.appendChild(cn); return;
      }
      if (pv === 'TURMAS') {
        pubBox.appendChild(el('div', { cls: 'muted', txt: aluno ? 'Quer convidar outra turma? (precisa da aprovação do Trio Gestor)' : 'Marque as turmas que podem ver e participar:' }));
        var w = el('div', { cls: 'chips' }); turmas.forEach(function (t) { if (aluno && t === d.minhaTurma) return; var b = el('button', { cls: 'chp tm' + (turSel[t] ? ' on' : ''), txt: t }); b.onclick = function () { if (turSel[t]) delete turSel[t]; else turSel[t] = 1; b.classList.toggle('on'); }; w.appendChild(b); }); pubBox.appendChild(w);
      } else if (pv === 'CONVIDADOS') {
        var cnt = el('div', { cls: 'muted' }), sel = selectOf([['', '— escolha a turma —']].concat(turmas.map(function (t) { return [t, t]; })), ''), lst = el('div', { cls: 'cq-sel' });
        function conta() { cnt.textContent = Object.keys(conv).length + ' convidado(s) escolhido(s)'; } conta();
        sel.onchange = function () {
          lst.textContent = ''; if (!sel.value) return; lst.textContent = 'Carregando…';
          api('liderlista').then(function (l) {
            lst.textContent = ''; var t = l.turmas.filter(function (x) { return x.turma === sel.value; })[0]; if (!t) return;
            t.alunos.forEach(function (a) { var cb = el('label', { cls: 'cq-ck' + (conv[a.mat] ? ' on' : '') }, [el('span', { txt: conv[a.mat] ? '☑' : '☐' }), el('b', { txt: a.nome })]); cb.onclick = function (e) { e.preventDefault(); if (conv[a.mat]) delete conv[a.mat]; else conv[a.mat] = a.nome; cb.className = 'cq-ck' + (conv[a.mat] ? ' on' : ''); cb.firstChild.textContent = conv[a.mat] ? '☑' : '☐'; conta(); }; lst.appendChild(cb); });
          }).catch(function (e) { lst.textContent = erroTxt(e); });
        };
        pubBox.appendChild(sel); pubBox.appendChild(lst); pubBox.appendChild(cnt);
      } else if (pv === 'DOCENTES' && !aluno) {
        var asel = selectOf([['ABERTO', 'ABERTO · todos os professores'], ['FECHADO', 'FECHADO · só quem eu convidar']], acesso); pubBox.appendChild(asel); pubBox.appendChild(acBox);
        function desenhaAc() {
          acBox.textContent = ''; acBox.appendChild(el('div', { cls: 'muted', txt: acesso === 'ABERTO' ? 'Todos os professores e o Trio Gestor podem participar.' : 'Só convidados participam. Os outros professores veem que o evento existe, esmaecido, sem abrir. Alunos nunca veem.' }));
          var tr = el('label', { cls: 'cq-ck' + (incluiTrio ? ' on' : '') }, [el('span', { txt: incluiTrio ? '☑' : '☐' }), el('b', { txt: 'Incluir o Trio Gestor (padrão: sim)' })]); tr.onclick = function (e) { e.preventDefault(); incluiTrio = !incluiTrio; desenhaAc(); }; acBox.appendChild(tr);
          if (acesso === 'FECHADO') { var ls = el('div', { cls: 'cq-sel' }); (d.professores || []).filter(function (p) { return !p.trio; }).forEach(function (p) { var cb = el('label', { cls: 'cq-ck' + (conv[p.pid] ? ' on' : '') }, [el('span', { txt: conv[p.pid] ? '☑' : '☐' }), el('b', { txt: p.nome })]); cb.onclick = function (e) { e.preventDefault(); if (conv[p.pid]) delete conv[p.pid]; else conv[p.pid] = p.nome; cb.className = 'cq-ck' + (conv[p.pid] ? ' on' : ''); cb.firstChild.textContent = conv[p.pid] ? '☑' : '☐'; }; ls.appendChild(cb); }); acBox.appendChild(el('div', { cls: 'muted', txt: 'Convide os professores:' })); acBox.appendChild(ls); }
        }
        asel.onchange = function () { acesso = asel.value; desenhaAc(); }; desenhaAc();
      } else pubBox.appendChild(el('div', { cls: 'muted', txt: pv === 'ESCOLA' ? 'Todos os alunos e professores veem o evento.' + (S.papel === 'DIRECAO' || S.papel === 'ADMIN' ? '' : ' Para a escola toda, o Trio Gestor aprova antes de abrir.') : 'Alunos nem sabem que existe: só professores e gestão.' }));
    }
    if (pubSel) pubSel.onchange = desenhaPub; desenhaPub();
    // ---- datas
    tit('Cronograma');
    var abre = campo('Abre em', { type: 'date' }, ev && ev.abre ? isoDate(ev.abre) : hojeIso()), prazo = campo('Prazo para pedir / responder (opcional)', { type: 'date' }, ev ? isoDate(ev.prazo) : ''), entrega = campo('Previsão de entrega ou de realização (opcional)', { type: 'date' }, ev ? isoDate(ev.entrega) : '');
    // ---- itens
    var itBox = el('div'), linhasIt = [], tw = el('div', { cls: 'chips' }), tams = ['PP', 'P', 'M', 'G', 'GG', 'XG'], on = (ev && ev.tipo === 'COMPRA' && ev.tams) || ['PP', 'P', 'M', 'G', 'GG'];
    var img1, img2, vsug, vconf, up = {}, delSlot = {}, imgV = { img1: ev && ev.img1 || '', img2: ev && ev.img2 || '' };
    function desenhaItens() {
      itBox.textContent = ''; linhasIt = []; var t = tipo.value;
      if (t === 'AMIGO') { itBox.appendChild(el('label', { cls: 'fl', txt: 'Valor sugerido do presente (opcional)' })); vsug = el('input', { cls: 'fi', placeholder: 'Ex.: R$ 30', maxlength: 40 }); vsug.value = ev && ev.vsug || ''; itBox.appendChild(vsug); itBox.appendChild(el('div', { cls: 'muted', txt: 'Cada pessoa confirma “Sim” e, quando você sortear, o app mostra só para ela quem ela tirou.' })); return; }
      if (t === 'CONFIRMA') {
        itBox.appendChild(el('div', { cls: 'muted', style: 'margin-top:10px', txt: 'Cada pessoa responde Sim ou Não. Você acompanha quem vai e quem ainda não respondeu. Se houver contribuição (confraternização, festa), quem diz “Sim” já recebe o valor e o Pix para pagar.' }));
        itBox.appendChild(el('label', { cls: 'fl', txt: 'Contribuição por pessoa (R$) · deixe vazio se não houver' })); vconf = el('input', { cls: 'fi', inputmode: 'decimal', placeholder: 'Ex.: 40' }); vconf.value = ev && ev.valorConfirma ? String(ev.valorConfirma).replace('.', ',') : ''; itBox.appendChild(vconf); return;
      }
      if (t === 'DOACAO') {
        itBox.appendChild(el('div', { cls: 'evbn', style: 'margin-top:10px', txt: 'Cada pessoa informa o valor que quiser (a partir de R$ 1,00) e pode marcar “doação anônima”: nos relatórios aparece como DOAÇÃO ANÔNIMA. Doação não é cobrada: quem prometeu e não enviou não recebe cobrança.' }));
        itBox.appendChild(el('label', { cls: 'fl', txt: 'Valor sugerido (opcional)' })); vsug = el('input', { cls: 'fi', placeholder: 'Ex.: a partir de R$ 5', maxlength: 40 }); vsug.value = ev && ev.vsug || ''; itBox.appendChild(vsug); return;
      }
      var it = (ev && ev.itens && ev.tipo === t) ? ev.itens : null, padrao = t === 'COMPRA' ? [{ nome: 'Camisa masculina', k: 'M' }, { nome: 'Camisa feminina', k: 'F' }, { nome: 'Baby look', k: 'B' }, { nome: '', k: 'I4' }] : [{ nome: t === 'PASSEIO' ? 'Passeio' : (t === 'TRABALHO' ? 'Material' : 'Contribuição'), k: 'I1' }];
      itBox.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:14px', txt: t === 'COMPRA' ? 'Modelos e valores (R$)' : (t === 'TRABALHO' ? 'Material e valor por colega (R$) · ex.: isopor, cartolina' : 'Valor por pessoa (R$)') }));
      var n = t === 'COMPRA' ? 4 : (t === 'TRABALHO' ? Math.max(3, it ? it.length : 0) : 1), exTr = ['Ex.: Cartolina', 'Ex.: Isopor', 'Ex.: Cola', 'Ex.: Tinta', 'Ex.: Cartolina', 'Ex.: EVA', 'Ex.: Fita', 'Ex.: Outro'];
      if (t === 'TRABALHO') { padrao = []; }
      var totTr = el('div', { cls: 'evtot trt' });
      function somaTr() { if (t !== 'TRABALHO') return; var s = 0, c = 0; linhasIt.forEach(function (l) { var v = Number(String(l.v.value).replace(/\./g, '').replace(',', '.')) || 0; if (l.n.value.trim() && v > 0) { s += v; c++; } }); totTr.textContent = c ? c + ' item(ns) · R$ ' + s.toFixed(2).replace('.', ',') + ' por colega' : 'Digite os materiais e o valor de cada um.'; }
      function linhaIt(i) {
        (function (i) {
          var x = (it && it[i]) || (it ? { nome: '', valor: '' } : padrao[i]) || { nome: '', valor: '' }, ln = el('div', { cls: 'f2' }), nn = el('input', { cls: 'fi', placeholder: t === 'TRABALHO' ? exTr[i] || 'Material' : 'Modelo' }), vv = el('input', { cls: 'fi', inputmode: 'decimal', placeholder: 'R$' });
          nn.value = x.nome || ''; vv.value = x.valor ? String(x.valor).replace('.', ',') : '';
          nn.addEventListener('input', somaTr); vv.addEventListener('input', somaTr); vv.addEventListener('blur', somaTr);
          if (t === 'COMPRA') ln.appendChild(el('span', { cls: 'ico sm' }, [icone(icoModelo(x.k, i), 22)])); ln.appendChild(nn); ln.appendChild(vv); (itBox.querySelector('.trmais') ? itBox.insertBefore(ln, itBox.querySelector('.trmais')) : itBox.appendChild(ln)); linhasIt.push({ k: x.k || padrao[i] && padrao[i].k || ('I' + (i + 1)), n: nn, v: vv });
        })(i);
      }
      for (var i = 0; i < n; i++) linhaIt(i);
      if (t === 'TRABALHO') {
        var mais = el('button', { cls: 'sec trmais', type: 'button', txt: '+ Adicionar item' }); mais.onclick = function (e) { e.preventDefault(); if (linhasIt.length >= 8) { mais.style.display = 'none'; return; } linhaIt(linhasIt.length); if (linhasIt.length >= 8) mais.style.display = 'none'; };
        itBox.appendChild(mais); itBox.appendChild(totTr); somaTr();
      }
      if (t === 'COMPRA') {
        itBox.appendChild(el('div', { cls: 'muted', txt: 'Camisa feminina e Baby look são modelos diferentes: use só os que fizerem sentido. Deixe o nome vazio para não usar.' }));
        itBox.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:12px', txt: 'Tamanhos disponíveis' })); tw.textContent = '';
        tams.forEach(function (tm) { var b = el('button', { cls: 'chp tm' + (on.indexOf(tm) >= 0 ? ' on' : ''), txt: tm }); b.onclick = function () { b.classList.toggle('on'); }; tw.appendChild(b); }); itBox.appendChild(tw);
        itBox.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:12px', txt: 'Imagem da camisa · frente e verso (opcional)' }));
        var upr = el('div', { cls: 'uprow' }); itBox.appendChild(upr);
        [['img1', 'Frente'], ['img2', 'Verso']].forEach(function (x) {
          var slot = x[0], th = el('img', { cls: 'upth', alt: x[1], style: 'display:none' }), fi = el('input', { type: 'file', accept: 'image/*', style: 'display:none' }), box = el('div', { cls: 'upbox', role: 'button', tabindex: '0' }, [th, el('span', { cls: 'upl', txt: x[1] }), el('small', { txt: 'Toque para escolher a foto' })]), rm = el('button', { cls: 'uprm', txt: 'remover', style: 'display:none' }), ln = el('div', { cls: 'upc2' });
          function pintaUp() { var tem = th.style.display !== 'none'; rm.style.display = tem ? '' : 'none'; box.classList.toggle('tem', tem); }
          if (imgV[slot]) { th.style.display = ''; imgEv(ev ? ev.id : '', slot, imgV[slot], th); } pintaUp();
          box.onclick = function () { fi.click(); };
          fi.onchange = function () { var f = fi.files && fi.files[0]; if (!f) return; comprimeImg(f, 1400, 0.82).then(function (r) { up[slot] = r; delete delSlot[slot]; th.src = r.url; th.style.display = ''; pintaUp(); }).catch(function (e) { alerta(msg, erroTxt(e)); }); };
          rm.onclick = function (e) { e.preventDefault(); delete up[slot]; if (imgV[slot]) delSlot[slot] = true; th.style.display = 'none'; pintaUp(); };
          ln.appendChild(box); ln.appendChild(rm); ln.appendChild(fi); upr.appendChild(ln);
        });
        itBox.appendChild(el('div', { cls: 'muted', txt: 'A foto é reduzida e guardada pelo próprio app. Quem participa vê a imagem; ninguém vê onde ela fica guardada.' }));
      }
    }
    sh.appendChild(itBox); tipo.onchange = function () { desenhaPub(); desenhaItens(); desenhaTrab(); }; desenhaItens(); desenhaTrab();
    // ---- banner (so professor/gestao): area separada e opcional
    var banEl = null;
    if (!aluno) {
      var bx = el('details', { cls: 'banbox' }), bv = ev && ev.banner || {}, bs = { t: bv.t || '', s: bv.s || '', c: bv.c || '', a: bv.a || 'alterna' };
      bx.appendChild(el('summary', { txt: 'Banner do evento (opcional)' }));
      bx.appendChild(el('div', { cls: 'muted', txt: 'Uma faixa no topo do pedido. Se não preencher nada, o app usa a faixa padrão (camisa masculina e feminina se alternando).' }));
      var prev = el('div'), bt = el('input', { cls: 'fi', placeholder: 'Título (ex.: Camisa PROTAGONISTAS 2027)', maxlength: 40 }), bsu = el('input', { cls: 'fi', placeholder: 'Subtítulo (ex.: Garanta a sua até 20/12)', maxlength: 70 }), ba = selectOf([['alterna', 'Camisa masculina e feminina se alternando'], ['balanca', 'Camisas balançando de leve'], ['nenhuma', 'Sem animação']], bs.a), cw = el('div', { cls: 'chips', style: 'margin:8px 0' }), cod = el('input', { cls: 'fi', placeholder: 'T=Título;S=Subtítulo;C=#0B1F4B;A=alterna' });
      bt.value = bs.t; bsu.value = bs.s;
      function pintaBan() { prev.textContent = ''; prev.appendChild(heroEv({ nome: nome.value || 'Nome do evento' }, bs, tipo.value === 'COMPRA')); cod.value = bannerCodigo(bs); Array.prototype.forEach.call(cw.children, function (b) { b.classList.toggle('on', (b.getAttribute('data-c') || '') === bs.c); }); }
      [['', 'Padrão']].concat(BAN_CORES.map(function (c) { return [c, '']; })).forEach(function (c) { var b = el('button', { cls: 'chp tm sw', txt: c[1], style: c[0] ? 'background:' + c[0] + ';border-color:' + c[0] : '' }); b.setAttribute('data-c', c[0]); b.type = 'button'; b.onclick = function (e) { e.preventDefault(); bs.c = c[0]; pintaBan(); }; cw.appendChild(b); });
      bt.oninput = function () { bs.t = bt.value; pintaBan(); }; bsu.oninput = function () { bs.s = bsu.value; pintaBan(); }; ba.onchange = function () { bs.a = ba.value; pintaBan(); };
      [bt, bsu, el('label', { cls: 'fl', txt: 'Cor da faixa' }), cw, el('label', { cls: 'fl', txt: 'Animação' }), ba, el('div', { cls: 'sec-t', style: 'margin-top:10px', txt: 'Prévia' }), prev].forEach(function (x) { bx.appendChild(x); });
      pintaBan(); sh.appendChild(bx);
      banEl = { get: function () { return { t: bs.t, s: bs.s, c: bs.c, a: bs.a }; } };
      tipo.addEventListener('change', pintaBan);
    }
    // ---- dinheiro
    tit('Dinheiro (opcional)');
    var meta = campo('Meta: quanto o grupo pretende arrecadar no total (R$)', { inputmode: 'decimal', placeholder: 'Ex.: 650' }, ev && ev.meta ? String(ev.meta).replace('.', ',') : '');
    var metaLb = meta.previousSibling;
    function pintaMeta() { var tb = tipo.value === 'TRABALHO'; meta.style.display = tb ? 'none' : ''; if (metaLb) metaLb.style.display = tb ? 'none' : ''; if (meta.nextSibling && meta.nextSibling.classList && meta.nextSibling.classList.contains('mnyh')) meta.nextSibling.style.display = tb ? 'none' : ''; }
    meta.addEventListener('input', function () { if (regrasEl) regrasEl.destaca(meta.value); }); tipo.addEventListener('change', pintaMeta); pintaMeta();
    var chave = campo('Chave Pix', { placeholder: 'CPF, telefone, e-mail ou chave aleatória' }, ev ? ev.pixChave : ''), titular = null;
    if (aluno) {
      sh.appendChild(el('label', { cls: 'fl', txt: 'De quem é a chave Pix?' }));
      titular = selectOf([['ADULTO', 'De um adulto responsável (pai, mãe, responsável ou professor)'], ['EU', 'Minha: tenho 18 anos ou mais e a conta é minha']], ev ? ev.pixTitular : 'ADULTO'); sh.appendChild(titular);
      sh.appendChild(el('div', { cls: 'muted', txt: 'Menor de 18 anos não abre conta sem autorização dos pais: use a chave de um adulto.' }));
    }
    var pn = campo('Nome do recebedor' + (aluno ? ' (adulto ou titular da conta)' : ''), { maxlength: 25 }, ev ? ev.pixNome : ''), pc = campo('Cidade', { maxlength: 15 }, ev ? ev.pixCidade : 'Balsas');
    var la = el('label', { cls: 'cq-ck on', style: 'margin-top:10px' }, [el('span', { txt: '☑' }), el('b', { txt: 'Lista aberta: todos veem quem vai (nunca mostra pagamento)' })]), laOn = ev ? ev.listaAberta !== false : true;
    function pintaLa() { la.className = 'cq-ck' + (laOn ? ' on' : ''); la.firstChild.textContent = laOn ? '☑' : '☐'; } pintaLa(); la.onclick = function (e) { e.preventDefault(); laOn = !laOn; pintaLa(); }; sh.appendChild(la);
    var obs = campo('Observação (opcional)', { maxlength: 200 }, ev ? ev.obs : '');
    sh.appendChild(msg);
    var sv = btnIco('check', aluno && !ev ? 'Enviar proposta' : (ev ? 'Salvar evento' : 'Criar evento'), 'prim big'); sh.appendChild(sv);
    sv.onclick = function () {
      var t = tipo.value, pv = pubAtual(), itens = linhasIt.filter(function (l) { return l.n.value.trim(); }).map(function (l) { return { k: l.k, nome: l.n.value.trim(), valor: l.v.value.trim() }; });
      var ts = t === 'COMPRA' ? Array.prototype.filter.call(tw.children, function (b) { return b.classList.contains('on'); }).map(function (b) { return b.textContent; }) : ['U'];
      if (!nome.value.trim()) { alerta(msg, 'Dê um nome ao evento.', nome); return; }
      if (t === 'TRABALHO' && aluno && compSel && (d.componentes || []).length && !compSel.value) { alerta(msg, 'Escolha o componente (matéria) do trabalho.', compSel); return; }
      if (pv === 'DOCENTES' && !aluno && acesso === 'FECHADO' && !Object.keys(conv).length && !incluiTrio) { alerta(msg, 'Evento fechado: convide ao menos um professor ou inclua o Trio Gestor.'); return; }
      if (t === 'TRABALHO' && !prazo.value) { alerta(msg, 'Informe o prazo: trabalho e material têm no máximo ' + d.limites.dias + ' dias.', prazo); return; }
      if ((t === 'COMPRA' || t === 'PASSEIO' || t === 'TRABALHO') && !itens.length) { alerta(msg, 'Informe pelo menos um item com valor.'); return; }
      if (t === 'COMPRA' && !ts.length) { alerta(msg, 'Escolha ao menos um tamanho.'); return; }
      var tl = Object.keys(turSel); if (pv === 'TURMAS' && !tl.length) { alerta(msg, 'Escolha ao menos uma turma.'); return; }
      if (pv === 'CONVIDADOS' && !Object.keys(conv).length) { alerta(msg, 'Escolha ao menos um convidado.'); return; }
      sv.disabled = true;
      var cfg = { tipo: t, publico: pv, turmas: pv === 'TURMAS' ? tl : [], convidados: (pv === 'CONVIDADOS' || (pv === 'DOCENTES' && !aluno && acesso === 'FECHADO')) ? Object.keys(conv).map(function (k) { return { pid: k, nome: conv[k] }; }) : [], abre: brDate(abre.value), entrega: brDate(entrega.value), meta: meta.value, img1: t === 'COMPRA' ? imgV.img1 : '', img2: t === 'COMPRA' ? imgV.img2 : '', acesso: pv === 'DOCENTES' ? acesso : 'ABERTO', incluiTrio: incluiTrio, componente: compSel ? compSel.value : (ev && ev.componente || ''), valorConfirma: vconf && t === 'CONFIRMA' ? vconf.value : '', vsug: vsug && (t === 'AMIGO' || t === 'DOACAO') ? vsug.value : '', banner: banEl ? banEl.get() : null, pixTitular: titular ? titular.value : 'ADULTO', listaAberta: laOn, itens: itens, tams: ts };
      api('eventosalvar', { id: ev ? ev.id : '', formatura: !!d.formatura, nome: nome.value, prazo: brDate(prazo.value), cfg: cfg, pixChave: chave.value, pixNome: pn.value, pixCidade: pc.value, obs: obs.value }).then(function (r) {
        if (!r.ok || t !== 'COMPRA') return r; var fila = Promise.resolve();
        ['img1', 'img2'].forEach(function (sl) { if (up[sl]) fila = fila.then(function () { return api('eventoimgsalvar', { id: r.id, slot: sl, mime: up[sl].mime, dados: up[sl].dados }); }); else if (delSlot[sl]) fila = fila.then(function () { return api('eventoimgsalvar', { id: r.id, slot: sl, acao: 'del' }); }); });
        return fila.then(function () { return r; });
      }).then(function (r) {
        sv.disabled = false; if (!r.ok) { alerta(msg, r.msg); return; } voltaCamada();
        if (r.status === 'PENDENTE') { toast('Enviado para aprovação' + (r.falta && r.falta.length ? ': ' + r.falta.join(' + ') : '')); if (depois === telaEventos) telaEventos(); else depois(r.id); return; }
        toast('Evento salvo'); if (depois === telaEventos) telaEvento(r.id); else depois(r.id);
      }).catch(function (e) { sv.disabled = false; alerta(msg, offline(e) ? 'Sem internet.' : erroTxt(e)); });
    };
  }

  // cartao "como funciona a aprovacao" (substitui o paragrafo verde)
  function regrasCard(d) {
    var L = d.limites, w = el('div', { cls: 'rg' }), faixas = [
      ['ate ' + reais(L.livre), 'Abre na hora', 0, L.livre], ['ate ' + reais(L.lider), 'Líder/Vice aprova', L.livre, L.lider], ['ate ' + reais(L.prof), 'Líder/Vice + professor', L.lider, L.prof], ['acima', 'Só o professor', L.prof, 1e12]], rows = [];
    w.appendChild(el('div', { cls: 'rg-t' }, [el('b', { txt: 'Quem aprova o seu evento' }), el('small', { txt: 'depende do valor total (meta)' })]));
    faixas.forEach(function (f) { var r = el('div', { cls: 'rg-l' }, [el('span', { cls: 'rg-v', txt: f[0] }), el('span', { cls: 'rg-a', txt: f[1] })]); rows.push({ r: r, de: f[2], ate: f[3] }); w.appendChild(r); });
    var more = el('details', { cls: 'rg-m' }, [el('summary', { txt: 'Outras regras' }), el('ul', {}, [
      el('li', { txt: 'Trabalho escolar: 1 grupo por aluno, até 6 alunos no grupo (você + 5 colegas), até ' + L.dias + ' dias; o professor do componente aprova e pode ampliar em mais ' + L.prorroga + ' dias.' }),
      el('li', { txt: 'Outra turma ou a escola toda: Trio Gestor aprova.' }),
      el('li', { txt: 'Eventos ativos ao mesmo tempo: ' + (d.lider ? L.maxLider + ' (Líder/Vice)' : L.maxAluno) + '.' })])]);
    w.appendChild(more);
    return { el: w, destaca: function (v) { var n = Number(String(v || '').replace(/\./g, '').replace(',', '.')) || 0; rows.forEach(function (x) { x.r.classList.toggle('on', n > 0 && n > x.de - (x.de === 0 ? 1 : 0) && n <= x.ate || (n > 0 && x.de === 0 && n <= x.ate)); }); } };
  }
  // luz neon percorre todos os tamanhos do quadro e termina no escolhido
  function corre(g, alvo) {
    var cs = Array.prototype.slice.call(g.children), ai = cs.indexOf(alvo); if (ai < 0 || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    var ordem = []; for (var i = 0; i < cs.length; i++) ordem.push(i); for (var k = cs.length - 2; k >= ai; k--) ordem.push(k);
    cs.forEach(function (x) { x.classList.remove('run'); }); var t = 0;
    ordem.forEach(function (idx, n) { setTimeout(function () { cs.forEach(function (x) { x.classList.remove('run'); }); cs[idx].classList.add('run'); if (n === ordem.length - 1) { cs[idx].classList.add('fim'); setTimeout(function () { cs[idx].classList.remove('run', 'fim'); }, 700); } }, t); t += 85; });
  }
  function gradeTam(ev, inicial) {
    var q = {}, w = el('div'), tot = el('div', { cls: 'evtot' });
    (inicial || []).forEach(function (l) { q[l.k + '|' + l.tam] = l.qtd; });
    function soma() { var t = 0, n = 0; ev.itens.forEach(function (it) { ev.tams.forEach(function (tm) { var c = q[it.k + '|' + tm] || 0; n += c; t += c * it.valor; }); }); tot.textContent = n ? (n + (ev.tipo === 'COMPRA' || !ev.tipo ? ' peça(s)' : ' cota(s)') + ' · total ' + reais(t)) : (ev.tipo === 'COMPRA' || !ev.tipo ? 'Nenhuma peça escolhida' : 'Nada escolhido'); }
    ev.itens.forEach(function (it, i) {
      var cor = ['#0B1F4B', '#C2185B', '#7B1FA2', '#00796B'][i] || '#0B1F4B', cat = (it.k === 'M' || (it.k !== 'F' && it.k !== 'B' && i === 0)) ? 'cm' : ((it.k === 'F' || it.k === 'B') ? 'cf' : 'co'), card = el('div', { cls: 'evm ' + cat }), ic = el('span', { cls: 'ico', style: 'background:' + cor + '1F;color:' + cor }, [icone(icoModelo(it.k, i), 30)]);
      card.appendChild(el('div', { cls: 'evm-h' }, [ic, el('span', { cls: 'tx' }, [el('b', { txt: it.nome }), el('small', { txt: it.valor ? reais(it.valor) + ' cada' : 'valor a definir' })])]));
      var g = el('div', { cls: 'evg' });
      ev.tams.forEach(function (tm) {
        var key = it.k + '|' + tm, n = el('b', { txt: q[key] || 0 }), plus = el('button', { cls: 'evp', txt: '+', 'aria-label': 'mais ' + tm }), menos = el('button', { cls: 'evmn', txt: '−', 'aria-label': 'menos ' + tm }), c = el('div', { cls: 'evc1' + (q[key] ? ' on' : '') }, [el('span', { cls: 'tml', txt: tm === 'U' ? 'Qtd' : tm }), el('div', { cls: 'qc' }, [menos, n, plus])]);
        function atual() { n.textContent = q[key] || 0; c.classList.toggle('on', !!q[key]); soma(); }
        plus.onclick = function () { var era = q[key] || 0; q[key] = Math.min(20, era + 1); atual(); if (!era) corre(g, c); }; menos.onclick = function () { q[key] = Math.max(0, (q[key] || 0) - 1); if (!q[key]) delete q[key]; atual(); };
        g.appendChild(c);
      }); card.appendChild(g); w.appendChild(card);
    });
    w.appendChild(tot); soma();
    return { el: w, get: function () { var l = []; Object.keys(q).forEach(function (k) { var p = k.split('|'); if (q[k] > 0) l.push({ k: p[0], tam: p[1], qtd: q[k] }); }); return l; } };
  }
  // doacao: valor livre + opcao de anonima
  function doacaoForm(ev, ini) {
    ini = ini || {}; var w = el('div', { cls: 'doaf' }), vi = el('input', { cls: 'fi doav', inputmode: 'decimal', placeholder: 'R$ 0,00' }), anon = !!ini.anon;
    vi.value = ini.v ? Number(ini.v).toFixed(2).replace('.', ',') : '';
    w.appendChild(el('label', { cls: 'fl', txt: 'Quanto você quer doar? (a partir de R$ 1,00)' })); w.appendChild(vi);
    var ch = el('div', { cls: 'chips', style: 'margin:8px 0' }); [5, 10, 20, 50].forEach(function (n) { var b = el('button', { cls: 'chp tm', txt: 'R$ ' + n }); b.type = 'button'; b.onclick = function (e) { e.preventDefault(); vi.value = String(n + ',00'); }; ch.appendChild(b); }); w.appendChild(ch);
    if (ev.vsug) w.appendChild(el('div', { cls: 'muted', txt: 'Sugestão: ' + ev.vsug }));
    var ck = el('label', { cls: 'cq-ck' + (anon ? ' on' : '') }, [el('span', { txt: anon ? '☑' : '☐' }), el('b', { txt: 'Doação anônima (nos relatórios aparece como DOAÇÃO ANÔNIMA)' })]);
    ck.onclick = function (e) { e.preventDefault(); anon = !anon; ck.className = 'cq-ck' + (anon ? ' on' : ''); ck.firstChild.textContent = anon ? '☑' : '☐'; }; w.appendChild(ck);
    return { el: w, input: vi, get: function () { return { valor: vi.value.trim(), anonima: anon }; } };
  }
  function metaBarra(ev, ag) {
    var rec = ag.arrecadado || 0, b = el('div', { cls: 'metab' });
    if (ev.meta > 0) { var pc = Math.min(100, Math.round(rec / ev.meta * 100)); b.appendChild(el('div', { cls: 'mt' }, [el('b', { txt: reais(rec) }), el('span', { txt: ' de ' + reais(ev.meta) + ' · ' + pc + '% da meta' })])); b.appendChild(el('div', { cls: 'mbar' }, [el('i', { style: 'width:' + pc + '%' })])); }
    else b.appendChild(el('div', { cls: 'mt' }, [el('b', { txt: reais(rec) }), el('span', { txt: ' arrecadados até agora' })]));
    b.appendChild(el('small', { txt: ag.pessoas + ' doação(ões) · só conta o que o organizador já confirmou' }));
    return b;
  }
  function descPessoa(ev, p) { return ev.tipo === 'DOACAO' ? (p.anon ? 'Doação anônima · ' : 'Doação · ') + reais(p.total) : descLinhas(ev, p.linhas) + ' · ' + reais(p.total); }
  function descLinhas(ev, ls) { return ls.map(function (l) { var it = ev.itens.filter(function (x) { return x.k === l.k; })[0]; var nm = it ? it.nome.replace(/^Camisa\s+/i, '') : l.k; if (nm.length > 16) nm = nm.split(' ')[0]; return nm + (l.tam === 'U' ? '' : ' ' + l.tam) + (l.qtd > 1 ? ' ×' + l.qtd : ''); }).join(' · '); }
  var ABA_EV = {}, ABRE_ACC = {};
  function telaEvento(id) {
    limpaTimers(); subLimpa(); $app.textContent = ''; $app.appendChild(topo('Evento'));
    var pane = el('div', { cls: 'pane ev18' }), out = el('div', { cls: 'muted', txt: 'Carregando…' }); pane.appendChild(out); $app.appendChild(pane);
    var vb = el('div', { id: 'subbar', style: 'padding:8px 12px 0' }), bb = el('button', { cls: 'sec', txt: '← Eventos' }); bb.onclick = function () { subDe(telaEventos, voltaEv()); }; vb.appendChild(bb); $app.parentNode.insertBefore(vb, $app);
    function recarrega() { telaEvento(id); }
    function acaoBtn(b, fn, ok) { b.onclick = function () { b.disabled = true; fn().then(function (x) { if (x && x.ok === false) { toast(x.msg || 'Erro'); b.disabled = false; return; } if (ok) toast(ok); recarrega(); }).catch(function (e) { b.disabled = false; toast(erroTxt(e)); }); }; return b; }
    api('eventoget', { id: id }).then(function (d) {
      out.textContent = ''; out.className = ''; var ev = d.evento, ag = d.agregado, meu = d.meu, comItens = ev.itens.length > 0;
      out.appendChild(el('div', { cls: 'sec-t big', txt: ev.nome }));
      var ch = el('div', { cls: 'chips' }, [chipSt(ev.status), el('span', { cls: 'chp t', txt: ev.grupo }), el('span', { cls: 'chp p', txt: ev.prazo ? 'Prazo ' + fp(ev.prazo) : 'Sem prazo' })]);
      if (ev.entrega) ch.appendChild(el('span', { cls: 'chp t', txt: (ev.tipo === 'COMPRA' ? 'Previsão de entrega ' : 'Data ') + ev.entrega })); out.appendChild(ch);
      out.appendChild(el('div', { cls: 'muted', style: 'margin:6px 0', txt: EV_TIPO[ev.tipo] + ' · Organizador: ' + ev.criadorNome + (ev.abre ? ' · abre em ' + ev.abre : '') + (ev.obs ? ' · ' + ev.obs : '') }));
      if (d.alerta) out.appendChild(el('div', { cls: 'evbn warn', txt: d.alerta === 'VENCIDO' ? '⚠ O prazo venceu. Prorrogue o prazo ou feche os pedidos (em “Gerenciar evento”).' : (d.alerta === 'HOJE' ? '⚠ O prazo vence hoje.' : '⚠ O prazo vence amanhã.') }));
      if (d.trabalho) out.appendChild(el('div', { cls: 'evbn' }, [el('b', { txt: 'Trabalho escolar' + (d.trabalho.componente ? ' · ' + d.trabalho.componente : '') }), el('div', { txt: 'Prazo original ' + fp(d.trabalho.prazoOrig || ev.prazo) + '. O professor do componente pode ampliar em até ' + d.trabalho.dias + ' dias.' + (d.trabalho.prorrogado ? ' Ampliado por ' + d.trabalho.prorrogado.quem + ' em ' + d.trabalho.prorrogado.quando + '.' : '') })]));
      if (meu && meu.qtd && meu.status !== 'SIM' && ev.cobrancaEm && ev.status !== 'ENCERRADO') out.appendChild(el('div', { cls: 'evbn warn', txt: '⚠ Cobrança do organizador em ' + ev.cobrancaEm + ': falta pagar ' + reais(meu.total) + '.' }));
      if (ev.camisa || ev.banner) out.appendChild(heroEv(ev, ev.banner, ev.camisa));
      var gesBox = null;
      if (d.organizador) {
        var meuBox = el('div'), nPend = (d.resumo && d.resumo.aguard) || 0, ab = ABA_EV[id] || 'meu', tb = el('div', { cls: 'segtabs' }), t1 = el('button', { cls: 'tabb', txt: ev.tipo === 'DOACAO' ? 'Minha doação' : (ev.tipo === 'COMPRA' ? 'Meu Pedido' : 'Minha participação') }), t2 = el('button', { cls: 'tabb', txt: 'Gestão' + (nPend ? ' (' + nPend + ')' : '') });
        gesBox = el('div'); tb.appendChild(t1); tb.appendChild(t2);
        var mostra = function (a) { ABA_EV[id] = a; meuBox.style.display = a === 'meu' ? '' : 'none'; gesBox.style.display = a === 'ges' ? '' : 'none'; t1.classList.toggle('on', a === 'meu'); t2.classList.toggle('on', a === 'ges'); };
        t1.onclick = function () { mostra('meu'); }; t2.onclick = function () { mostra('ges'); };
        out.appendChild(tb); out.appendChild(meuBox); out.appendChild(gesBox); out = meuBox; mostra(ab);
      }
      // ---- aprovacao
      if (ev.status === 'PENDENTE') {
        var ap = el('div', { cls: 'evbn warn' }, [el('b', { txt: 'Aguardando aprovação' }), el('div', { txt: 'Falta: ' + d.aprovacao.falta.join(' + ') + (d.aprovacao.feitas.length ? ' · já aprovou: ' + d.aprovacao.feitas.map(function (f) { return f.quem + ' (' + f.nome + ')'; }).join(', ') : '') })]);
        if (d.aprovacao.pode) {
          var ba = btnIco('check', 'Aprovar', 'cb', 'background:#2E7D32'), br = btnIco('faltas', 'Recusar', 'cb', 'background:#B42318'), bar = el('div', { cls: 'acoes' });
          acaoBtn(ba, function () { return api('eventoaprovar', { id: id, ok: true }); }, 'Aprovado');
          br.onclick = function () { var sh = janela('Recusar proposta'), mt = el('input', { cls: 'fi', placeholder: 'Motivo (o autor vai ler)', maxlength: 120 }), go = btnIco('faltas', 'Confirmar recusa', 'prim big', 'background:#B42318'); sh.appendChild(mt); sh.appendChild(go); go.onclick = function () { go.disabled = true; api('eventoaprovar', { id: id, ok: false, motivo: mt.value }).then(function () { voltaCamada(); toast('Proposta recusada'); recarrega(); }).catch(function (e) { go.disabled = false; toast(erroTxt(e)); }); }; };
          bar.appendChild(ba); bar.appendChild(br); ap.appendChild(bar);
        }
        out.appendChild(ap);
      }
      if (ev.status === 'RECUSADO') out.appendChild(el('div', { cls: 'evbn warn', txt: 'Proposta recusada.' + (ev.obs ? ' ' + ev.obs : '') }));
      // ---- imagem do modelo
      if (ev.img1 || ev.img2) { var gi = el('div', { cls: 'evimgs' }); [['img1', ev.img1, 'Frente'], ['img2', ev.img2, 'Verso']].forEach(function (x) { if (!x[1]) return; var im = el('img', { alt: x[2] }); imgEv(id, x[0], x[1], im); im.onclick = function () { if (im.src && im.src.indexOf('data:') !== 0) window.open(im.src, '_blank'); }; gi.appendChild(el('figure', {}, [im, el('figcaption', { txt: x[2] })])); }); out.appendChild(gi); }
      var podeAgir = ev.status === 'ABERTO' && ev.aberto, msg = el('div', { cls: 'msg' }), doa = ev.tipo === 'DOACAO';
      // ---- confirmacao Sim / Nao (todos os tipos menos compra)
      if (!comItens || ev.tipo === 'PASSEIO' || ev.tipo === 'CONFIRMA') {
        out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:14px', txt: ev.tipo === 'AMIGO' ? 'Você quer participar?' : 'Você vai?' }));
        if (podeAgir && !ev.sorteado) {
          var rb = el('div', { cls: 'acoes' });
          [['SIM', 'Sim, eu vou', '#2E7D32'], ['NAO', 'Não vou', '#8A94AD']].forEach(function (o) {
            var b = el('button', { cls: 'cb' + (d.resp === o[0] ? ' sel' : ''), style: 'background:' + o[2] + (d.resp && d.resp !== o[0] ? ';opacity:.45' : ''), txt: (d.resp === o[0] ? '✔ ' : '') + o[1] });
            acaoBtn(b, function () { return api('eventoresp', { id: id, resp: d.resp === o[0] ? '' : o[0] }); }, d.resp === o[0] ? 'Resposta apagada' : 'Resposta salva'); rb.appendChild(b);
          }); out.appendChild(rb);
        } else out.appendChild(el('div', { cls: 'cq-st ' + (d.resp === 'SIM' ? 'ok' : ''), txt: d.resp === 'SIM' ? 'Você respondeu: vou.' : (d.resp === 'NAO' ? 'Você respondeu: não vou.' : (ev.sorteado ? 'O sorteio já foi feito.' : 'Respostas encerradas.')) }));
        if (ev.tipo === 'AMIGO') {
          if (ev.vsug) out.appendChild(el('div', { cls: 'muted', txt: 'Valor sugerido do presente: ' + ev.vsug }));
          if (d.meuAmigo) out.appendChild(el('div', { cls: 'amigo' }, [el('small', { txt: 'Você tirou' }), el('b', { txt: d.meuAmigo }), el('small', { txt: 'Segredo! Só você vê isso.' })]));
          else if (ev.sorteado && d.resp === 'SIM') out.appendChild(el('div', { cls: 'cq-st', txt: 'Sorteio feito. Seu nome não estava entre os confirmados.' }));
        }
      }
      if (d.confirmados && d.confirmados.length) { out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:12px', txt: 'Quem vai (' + d.confirmados.length + ')' })); out.appendChild(el('div', { cls: 'muted', txt: d.confirmados.join(' · ') })); }
      // ---- meu pedido (so eventos com itens)
      if (comItens && !(ev.tipo === 'TRABALHO' && ev.criadorAluno && S.perfil !== 'aluno')) {
        out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:14px', txt: ev.tipo === 'COMPRA' ? 'Meu pedido' : (ev.tipo === 'CONFIRMA' ? 'Minha contribuição' : (doa ? 'Minha doação' : 'Minha participação')) }));
        var pago = meu && meu.status === 'SIM';
        if (!podeAgir && ev.status !== 'PENDENTE' && ev.status !== 'RECUSADO') out.appendChild(el('div', { cls: 'cq-st erro', txt: ev.status !== 'ABERTO' ? 'Os pedidos deste evento estão fechados (' + (EV_ST[ev.status] || [ev.status])[0].toLowerCase() + ').' : 'O prazo acabou. Fale com o organizador para incluir ou mudar.' }));
        var gr = doa ? doacaoForm(ev, meu ? { v: meu.total, anon: meu.anon } : null) : gradeTam(ev, meu ? meu.linhas : []); if (podeAgir && !pago && ev.tipo !== 'CONFIRMA') out.appendChild(gr.el);
        else if (meu) out.appendChild(el('div', { cls: 'cq-st ' + (pago ? 'ok' : ''), txt: doa ? 'Minha doação: ' + reais(meu.total) + (meu.anon ? ' · anônima' : '') : descLinhas(ev, meu.linhas) + ' · ' + reais(meu.total) })); else if (ev.status !== 'PENDENTE') out.appendChild(el('div', { cls: 'vazio', txt: ev.tipo === 'CONFIRMA' ? 'Responda “Sim, eu vou” para gerar o valor e o Pix.' : (doa ? 'Você ainda não fez uma doação.' : 'Você não fez pedido.') }));
        if (pago) out.appendChild(el('div', { cls: 'cq-st ok', txt: doa ? '✔ Doação recebida. Muito obrigado!' : '✔ Pagamento confirmado. Para mudar, fale com o organizador.' }));
        if (podeAgir && !pago && ev.tipo !== 'CONFIRMA') {
          var sv = btnIco('check', meu ? (doa ? 'Atualizar minha doação' : 'Atualizar') : (doa ? 'Quero doar' : (ev.tipo === 'COMPRA' ? 'Salvar meu pedido' : 'Quero participar')), 'prim big'); out.appendChild(msg); out.appendChild(sv);
          if (doa) {
            sv.onclick = function () { var g = gr.get(); if (!g.valor) { alerta(msg, 'Informe o valor da doação (a partir de R$ 1,00).', gr.input); return; } sv.disabled = true; api('eventopedir', { id: id, valor: g.valor, anonima: g.anonima }).then(function (r) { if (!r.ok) { sv.disabled = false; alerta(msg, r.msg, gr.input); return; } toast('Doação registrada. Obrigado!'); recarrega(); }).catch(function (e) { sv.disabled = false; alerta(msg, offline(e) ? 'Sem internet.' : erroTxt(e)); }); };
            if (meu) { var cd = el('button', { cls: 'sec', style: 'margin-top:8px', txt: 'Cancelar minha doação' }); cd.onclick = function () { cd.disabled = true; api('eventopedir', { id: id, valor: '' }).then(function () { toast('Doação cancelada'); recarrega(); }).catch(function (e) { cd.disabled = false; toast(erroTxt(e)); }); }; out.appendChild(cd); }
          } else
          sv.onclick = function () { var l = gr.get(); if (!l.length && !meu) { alerta(msg, ev.tipo === 'COMPRA' ? 'Escolha ao menos um tamanho tocando na letra (PP, P, M, G, GG).' : 'Escolha a quantidade (toque no +).'); return; } sv.disabled = true; api('eventopedir', { id: id, linhas: l }).then(function (r) { if (!r.ok) { sv.disabled = false; alerta(msg, r.msg); return; } toast(l.length ? 'Salvo' : 'Removido'); recarrega(); }).catch(function (e) { sv.disabled = false; alerta(msg, offline(e) ? 'Sem internet.' : erroTxt(e)); }); };
        }
        if (meu && meu.qtd) {
          var pb = el('div', { cls: 'pixb' }); out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:14px', txt: 'Pagamento' }));
          var s = doa ? stDoa(meu.status) : stEv(meu.status); pb.appendChild(el('div', { cls: 'cq-st ' + s[1], txt: s[0] + ' · ' + reais(meu.total) }));
          if (ev.pixChave && !pago) {
            pb.appendChild(el('div', { cls: 'muted', txt: 'Pix para ' + (ev.pixNome || ev.criadorNome) + ':' })); pb.appendChild(el('div', { cls: 'pixk', txt: ev.pixChave }));
            var br2 = el('div', { cls: 'acoes' }); var b1 = btnIco('share', 'Copiar chave', 'cb', 'background:#0B1F4B'); b1.onclick = function () { copiar(ev.pixChave, 'Chave Pix copiada'); }; br2.appendChild(b1);
            var pay = pixPayload(ev, meu.total); if (pay) { var b2 = btnIco('qr', 'Pix copia e cola', 'cb', 'background:#1E88E5'); b2.onclick = function () { copiar(pay, 'Pix copia e cola copiado'); }; br2.appendChild(b2); try { var q = qrcode(0, 'M'); q.addData(pay); q.make(); pb.appendChild(el('img', { cls: 'pixqr', src: q.createDataURL(5, 2), alt: 'QR Pix' })); } catch (e) { } }
            pb.appendChild(br2);
          } else if (!pago) pb.appendChild(el('div', { cls: 'muted', txt: 'Combine o pagamento diretamente com o organizador.' }));
          if (!pago) { var jp = btnIco('check', meu.status === 'AGUARDANDO' ? (doa ? 'Desfazer “já enviei”' : 'Desfazer “já paguei”') : (doa ? 'Já enviei a doação' : 'Já paguei'), 'prim big', meu.status === 'AGUARDANDO' ? 'background:#888' : 'background:#2E7D32'); jp.onclick = function () { jp.disabled = true; api('eventopagar', { id: id, estado: meu.status === 'AGUARDANDO' ? '' : 'AGUARDANDO' }).then(function (r) { if (!r.ok) { alerta(msg, r.msg); jp.disabled = false; return; } toast(r.estado ? 'Aviso enviado ao organizador' : 'Aviso desfeito'); recarrega(); }).catch(function (e) { jp.disabled = false; alerta(msg, erroTxt(e)); }); }; pb.appendChild(jp); pb.appendChild(el('div', { cls: 'muted', txt: 'O organizador confirma depois de ver o Pix.' })); }
          out.appendChild(pb);
        }
        if (doa) { out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:16px', txt: 'Meta da doação' })); out.appendChild(metaBarra(ev, ag)); } else {
        out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:16px', txt: 'Quantidade geral' }));
        out.appendChild(el('div', { cls: 'kpis6' }, [['Total', ag.qtd], ['Pessoas', ag.pessoas], ['Pagaram', ag.pagos], ['Aguardando', ag.aguard], ['Faltam pagar', ag.pendentes]].map(function (k) { return el('div', { cls: 'kp' }, [el('b', { txt: k[1] }), el('span', { txt: k[0] })]); })));
        if (ev.tipo === 'COMPRA') out.appendChild(matriz(ag.itens, ag.tams, ag.totTam, ag.qtd)); }
      }
      // ---- lider / vice: remover ou liberar colegas neste evento
      if (d.paraLider && d.paraLider.length) {
        out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:18px', txt: 'Líder/Vice · minha turma neste evento' })); out.appendChild(el('div', { cls: 'muted', txt: 'Você pode tirar um colega deste evento (e liberar de novo). O bloqueio geral é só do Trio Gestor.' }));
        d.paraLider.forEach(function (a) { var ln = el('div', { cls: 'evp1' }, [el('span', { cls: 'tx' }, [el('b', { txt: a.nome }), el('small', { txt: a.bloq ? 'Fora deste evento' : '' })])]); var b = el('button', { cls: 'mini', style: 'background:' + (a.bloq ? '#2E7D32' : '#B42318'), txt: a.bloq ? 'Liberar' : 'Remover' }); acaoBtn(b, function () { return api('eventobloq', { id: id, pid: a.pid, acao: a.bloq ? 'del' : 'add' }); }); ln.appendChild(b); out.appendChild(ln); });
      }
      if (ev.tipo === 'TRABALHO' && ev.status !== 'PENDENTE' && ev.status !== 'RECUSADO') entregaBloco(out, id, ev, recarrega);
      if (gesBox) organizador(gesBox, d, id, recarrega);
    }).catch(function (e) { pane.textContent = ''; pane.appendChild(erroBox(e)); });
  }
  function matriz(itens, tams, totTam, qtd) {
    var t = el('table', { cls: 'evt' }), h = el('tr', {}, [el('th', { txt: 'Modelo' })].concat(tams.map(function (x) { return el('th', { txt: x }); })).concat([el('th', { txt: 'Total' })])); t.appendChild(h);
    itens.forEach(function (i, n) { t.appendChild(el('tr', {}, [el('td', { cls: 'm' }, [icone(icoModelo(i.k, n), 16), document.createTextNode(' ' + i.nome)])].concat(tams.map(function (x) { return el('td', { txt: i.porTam[x] || '·' }); })).concat([el('td', { cls: 'tt', txt: i.total })]))); });
    t.appendChild(el('tr', { cls: 'sum' }, [el('td', { txt: 'Total' })].concat(tams.map(function (x) { return el('td', { txt: totTam[x] || 0 }); })).concat([el('td', { cls: 'tt', txt: qtd })])));
    return el('div', { cls: 'evtw' }, [t]);
  }
  function organizador(out, d, id, recarrega) {
    var ev = d.evento, r = d.resumo, pess = d.pessoas, comItens = ev.itens.length > 0, hoje = new Date().toLocaleDateString('pt-BR'), alunoCria = !!ev.criadorAluno;
    function tudo() { var m = {}; (d.faltamPedir || []).concat(d.semResposta || [], d.respLista ? d.respLista.sim.concat(d.respLista.nao) : [], pess).forEach(function (p) { if (p.pid && !m[p.pid]) m[p.pid] = { pid: p.pid, nome: String(p.nome).replace(' (já pediu)', '') }; }); return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.nome.localeCompare(b.nome); }); }
    function btnP(ln, txt, cor, fn) { var b = el('button', { cls: 'mini', style: 'background:' + cor, txt: txt }); b.onclick = function () { b.disabled = true; fn().then(function (x) { if (x && x.ok === false) { toast(x.msg || 'Erro'); b.disabled = false; return; } recarrega(); }).catch(function (e) { b.disabled = false; toast(erroTxt(e)); }); }; ln.appendChild(b); }
    var doaO = ev.tipo === 'DOACAO';
    function lista(titulo, arr, cor, acao, mostra) {
      var chave = id + '|' + titulo, det = el('details', { cls: 'acc' }), sm = el('summary'), body = el('div', { cls: 'accb' }), fade = cor !== '#1E7B4F';
      sm.appendChild(el('span', { cls: 'dot', style: 'background:' + cor })); sm.appendChild(el('b', { txt: titulo })); sm.appendChild(el('span', { cls: 'cnt', txt: String(arr.length) })); det.appendChild(sm); det.appendChild(body);
      if (!arr.length) body.appendChild(el('div', { cls: 'muted', txt: 'Ninguém.' }));
      arr.forEach(function (p, ix) { var ln = el('div', { cls: 'evp1' + (fade ? ' fade' : ' okp') }, [el('span', { cls: 'n', txt: String(ix + 1) }), el('span', { cls: 'tx' }, [el('b', { txt: p.nome }), el('small', { txt: p.linhas && mostra !== false ? descPessoa(ev, p) : '' })])]); if (acao) acao(ln, p); body.appendChild(ln); });
      det.open = !!ABRE_ACC[chave]; det.addEventListener('toggle', function () { ABRE_ACC[chave] = det.open; }); out.appendChild(det);
    }
    function pag(pid, est) { return function () { return api('eventopagar', { id: id, pid: pid, estado: est }); }; }
    function bloq(pid, acao) { return function () { return api('eventobloq', { id: id, pid: pid, acao: acao }); }; }
    if (comItens) {
      out.appendChild(el('div', { cls: 'kpis6' }, (doaO ? [['Prometido', reais(r.custo)], ['Recebido', reais(r.recebido)], ['A confirmar', reais(r.falta)]] : [['Custo geral', reais(r.custo)], ['Recebido', reais(r.recebido)], ['Falta receber', reais(r.falta)]]).map(function (k) { return el('div', { cls: 'kp big', }, [el('b', { txt: k[1] }), el('span', { txt: k[0] })]); })));
      if (ev.meta) out.appendChild(el('div', { cls: 'muted', txt: 'Meta de arrecadação: ' + reais(ev.meta) + ' · recebido ' + Math.round(r.recebido / ev.meta * 100) + '%' }));
      if (!doaO) out.appendChild(el('div', { cls: 'muted', txt: 'Valores: ' + r.itens.map(function (i) { return i.nome + ' ' + reais(i.valor) + ' × ' + i.total + ' = ' + reais(i.custo); }).join(' · ') }));
      lista(doaO ? 'Recebidas' : 'Pagos', pess.filter(function (p) { return p.status === 'SIM'; }), '#1E7B4F', function (ln, p) { btnP(ln, 'Desfazer', '#888', pag(p.pid, '')); });
      lista(doaO ? 'Dizem que enviaram (confirmar)' : 'Dizem que pagaram (confirmar)', pess.filter(function (p) { return p.status === 'AGUARDANDO'; }), '#C98A12', function (ln, p) { btnP(ln, doaO ? 'Confirmar recebida' : 'Confirmar', '#2E7D32', pag(p.pid, 'SIM')); });
      lista(doaO ? 'Prometeram e faltam enviar' : 'Pediram e faltam pagar', pess.filter(function (p) { return !p.status; }), '#B42318', function (ln, p) { btnP(ln, doaO ? 'Marcar recebida' : 'Marcar pago', '#2E7D32', pag(p.pid, 'SIM')); });
      lista(doaO ? 'Ainda não doaram' : 'Ainda não pediram', d.faltamPedir || [], '#6B7794', null);
      var ad = btnIco('mais', 'Adicionar ou ajustar pessoa', 'cb ful', 'background:#0B1F4B;margin-top:14px;width:100%'); out.appendChild(ad);
      ad.onclick = function () {
        var sh = janela('Adicionar ou ajustar pessoa'), msg = el('div', { cls: 'msg' }), sel = el('select', { cls: 'fi' }), nm = el('input', { cls: 'fi', placeholder: 'Nome (se não estiver na lista)' }), gr = null, area = el('div');
        var op0 = el('option', { txt: '— escolher da lista ou digitar abaixo —' }); op0.value = ''; sel.appendChild(op0);
        (d.faltamPedir || []).concat(pess.map(function (p) { return { pid: p.pid, nome: p.nome + ' (já pediu)', linhas: p.linhas, total: p.total, anon: p.anon }; })).forEach(function (p) { var o = el('option', { txt: p.nome }); o.value = p.pid; if (p.linhas) { o.setAttribute('data-l', JSON.stringify(p.linhas)); o.setAttribute('data-d', JSON.stringify({ v: p.total, anon: !!p.anon })); } sel.appendChild(o); });
        function monta() { var o = sel.options[sel.selectedIndex], l = []; try { l = JSON.parse(o.getAttribute('data-l') || '[]'); } catch (e) { } var dd = {}; try { dd = JSON.parse(o.getAttribute('data-d') || '{}'); } catch (e) { } area.textContent = ''; gr = doaO ? doacaoForm(ev, dd) : gradeTam(ev, l); area.appendChild(gr.el); }
        sel.onchange = monta; sh.appendChild(el('label', { cls: 'fl', txt: 'Pessoa' })); sh.appendChild(sel); sh.appendChild(nm); sh.appendChild(area); monta(); sh.appendChild(msg);
        var sv = btnIco('check', 'Salvar', 'prim big'); sh.appendChild(sv); sh.appendChild(el('div', { cls: 'muted', txt: doaO ? 'Valor vazio remove a doação da pessoa.' : 'Sem nenhuma escolha, o pedido da pessoa é removido.' }));
        sv.onclick = function () { var pid = sel.value, nome = nm.value.trim(); if (!pid && !nome) { alerta(msg, 'Escolha alguém na lista ou digite um nome.', nm); return; } if (pid) nome = sel.options[sel.selectedIndex].textContent.replace(' (já pediu)', ''); sv.disabled = true; api('eventoorgadd', Object.assign({ id: id, pid: pid, nome: nome }, doaO ? gr.get() : { linhas: gr.get() })).then(function (x) { if (!x.ok) { sv.disabled = false; alerta(msg, x.msg); return; } voltaCamada(); toast('Salvo'); recarrega(); }).catch(function (e) { sv.disabled = false; alerta(msg, erroTxt(e)); }); };
      };
    }
    // ---- respostas Sim / Nao
    if (!comItens || ev.tipo === 'PASSEIO' || ev.tipo === 'CONFIRMA') {
      lista('Vão participar', d.respLista.sim, '#1E7B4F', ev.sorteado ? null : function (ln, p) { btnP(ln, 'Remover', '#B42318', bloq(p.pid, 'add')); }, false);
      lista('Disseram que não', d.respLista.nao, '#6B7794', null, false);
      lista('Ainda sem resposta', d.semResposta || [], '#C98A12', null, false);
    }
    // ---- sorteio (amigo secreto)
    if (ev.tipo === 'AMIGO') {
      out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:18px', txt: 'Sorteio' }));
      out.appendChild(el('div', { cls: 'muted', txt: ev.sorteado ? 'Sorteio feito em ' + ev.sorteado + '. Cada pessoa vê só quem tirou; você não vê os pares.' : 'Quando fechar as confirmações, faça o sorteio. Mínimo de 3 pessoas. Ninguém tira a si mesmo.' }));
      var bsr = btnIco('mais', ev.sorteado ? 'Refazer sorteio…' : 'Sortear agora', 'cb ful', 'background:#6A1B9A;width:100%;margin-top:6px'); out.appendChild(bsr);
      bsr.onclick = function () {
        var sh = janela('Sorteio do amigo secreto'), go = btnIco('check', 'Sortear', 'prim big'), cf = el('input', { cls: 'fi', placeholder: 'Digite SORTEAR' });
        sh.appendChild(el('div', { cls: 'muted', txt: (d.respLista.sim.length) + ' confirmado(s). Depois do sorteio, ninguém mais pode mudar a resposta.' }));
        if (ev.sorteado) { sh.appendChild(el('div', { cls: 'cq-st erro', txt: 'Isso refaz tudo: os pares antigos serão apagados.' })); sh.appendChild(cf); }
        sh.appendChild(go); go.onclick = function () { go.disabled = true; api('eventosorteio', { id: id, confirma: cf.value }).then(function (x) { if (!x.ok) { go.disabled = false; toast(x.msg); return; } voltaCamada(); toast('Sorteio feito para ' + x.total + ' pessoas'); recarrega(); }).catch(function (e) { go.disabled = false; toast(erroTxt(e)); }); };
      };
    }
    // ---- equipe de apoio
    var lim = alunoCria ? 4 : 6, ap = d.apoio || [];
    out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:18px', txt: 'Equipe de apoio (' + ap.length + ' de ' + lim + ')' }));
    if (!ap.length) out.appendChild(el('div', { cls: 'muted', txt: 'Quem ajuda a organizar. Apoio vê o painel e pode lançar pedidos.' }));
    ap.forEach(function (a) { var ln = el('div', { cls: 'evp1' }, [el('span', { cls: 'tx' }, [el('b', { txt: a.nome })])]); btnP(ln, 'Tirar', '#888', function () { return api('eventoapoio', { id: id, pid: a.pid, acao: 'del' }); }); out.appendChild(ln); });
    if (ap.length < lim && d.evento.criadorNome !== undefined) {
      var ba = btnIco('mais', 'Adicionar apoio', 'cb ful', 'background:#0B1F4B;width:100%;margin-top:6px'); out.appendChild(ba);
      ba.onclick = function () {
        var sh = janela('Equipe de apoio'), sel = el('select', { cls: 'fi' }), go = btnIco('check', 'Adicionar', 'prim big'), o0 = el('option', { txt: '— escolha —' }); o0.value = ''; sel.appendChild(o0);
        tudo().forEach(function (p) { var o = el('option', { txt: p.nome }); o.value = p.pid; sel.appendChild(o); }); sh.appendChild(sel); sh.appendChild(go);
        go.onclick = function () { if (!sel.value) return; go.disabled = true; api('eventoapoio', { id: id, pid: sel.value, nome: sel.options[sel.selectedIndex].textContent, acao: 'add' }).then(function (x) { if (!x.ok) { go.disabled = false; toast(x.msg); return; } voltaCamada(); toast('Apoio adicionado'); recarrega(); }).catch(function (e) { go.disabled = false; toast(erroTxt(e)); }); };
      };
    }
    // ---- relatorios
    out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:18px', txt: 'Relatórios e ações' }));
    var rb = el('div', { cls: 'actgrid' });
    function sit(s) { return s === 'SIM' ? 'Pago' : (s === 'AGUARDANDO' ? 'Aguardando' : 'Pendente'); }
    if (doaO) {
      var bd = btnIco('doc', 'Lista de doações (PDF / Excel)', 'cb', 'background:#C62828');
      bd.onclick = function () {
        var nomeP = function (p) { return p.anon ? 'DOAÇÃO ANÔNIMA' : p.nome; }, ord = pess.slice().sort(function (a, b) { return (a.anon ? 1 : 0) - (b.anon ? 1 : 0) || a.nome.localeCompare(b.nome); }), sitD = function (st) { return st === 'SIM' ? 'Recebida' : (st === 'AGUARDANDO' ? 'Aguardando confirmação' : 'Falta enviar'); };
        var kp = [['Doações', r.pessoas], ['Prometido', reais(r.custo)], ['Recebido', reais(r.recebido)], ['A confirmar', reais(r.falta)]]; if (ev.meta) kp.push(['Meta', reais(ev.meta) + ' (' + Math.round(r.recebido / ev.meta * 100) + '%)']);
        saidaDoc({ titulo: ev.nome, sub: 'Público: ' + ev.grupo + ' · Organizador: ' + ev.criadorNome + ' · gerado em ' + hoje, kpis: kp, cols: ['Doador', 'Valor', 'Situação'], w: [4.5, 1.8, 2.7], rows: ord.map(function (p) { return [nomeP(p), reais(p.total), sitD(p.status)]; }),
          xl: { sheets: [{ nome: 'Doações', cols: ['Doador', 'Valor (R$)', 'Situação'], rows: ord.map(function (p) { return [nomeP(p), p.total, sitD(p.status)]; }), fmt: { 1: 2 } }] } }, 'Evento_' + ev.nome + '_doacoes');
      }; rb.appendChild(bd);
    } else if (comItens) {
      var b1 = btnIco('doc', 'Lista A–Z (PDF / Excel)', 'cb', 'background:#C62828');
      b1.onclick = function () {
        var rows = pess.map(function (p) { return [p.nome, descLinhas(ev, p.linhas), String(p.qtd), reais(p.total), sit(p.status)]; });
        saidaDoc({ titulo: ev.nome, sub: 'Público: ' + ev.grupo + ' · Organizador: ' + ev.criadorNome + ' · gerado em ' + hoje, kpis: [['Itens', r.qtd], ['Pessoas', r.pessoas], ['Custo geral', reais(r.custo)], ['Recebido', reais(r.recebido)], ['Falta', reais(r.falta)]],
          cols: ['Nome', 'Modelo / tamanho', 'Qtd', 'Valor', 'Situação'], w: [3.6, 4, 0.7, 1.5, 1.6], rows: rows,
          xl: { sheets: [{ nome: 'Lista', cols: ['Código', 'Nome', 'Modelo / tamanho', 'Qtd', 'Valor (R$)', 'Situação'], rows: pess.map(function (p) { return [p.pid, p.nome, descLinhas(ev, p.linhas), p.qtd, p.total, sit(p.status)]; }), fmt: { 4: 2 } }] } }, 'Evento_' + ev.nome + '_lista');
      }; rb.appendChild(b1);
      if (ev.tipo === 'COMPRA') {
        var b2 = btnIco('doc', 'Resumo por tamanho (PDF)', 'cb', 'background:#0B1F4B');
        b2.onclick = function () {
          var rows = r.itens.map(function (i) { return [i.nome].concat(r.tams.map(function (t) { return String(i.porTam[t] || 0); })).concat([String(i.total), reais(i.custo)]); });
          rows.push(['TOTAL'].concat(r.tams.map(function (t) { return String(r.totTam[t] || 0); })).concat([String(r.qtd), reais(r.custo)]));
          saidaDoc({ titulo: ev.nome + ' - resumo', sub: 'Público: ' + ev.grupo + ' · gerado em ' + hoje, kpis: [['Peças', r.qtd], ['Custo geral', reais(r.custo)], ['Recebido', reais(r.recebido)], ['Falta', reais(r.falta)], ['Pagaram', r.pagos], ['Faltam pagar', r.pendentes + r.aguard]],
            cols: ['Modelo'].concat(r.tams).concat(['Total', 'Custo']), w: [3.4].concat(r.tams.map(function () { return 0.8; })).concat([1, 1.6]), rows: rows }, 'Evento_' + ev.nome + '_resumo');
        }; rb.appendChild(b2);
      }
    } else {
      var b5 = btnIco('doc', 'Lista de presença (PDF / Excel)', 'cb', 'background:#C62828');
      b5.onclick = function () {
        var linhas = d.respLista.sim.map(function (p) { return [p.nome, 'Vai']; }).concat(d.respLista.nao.map(function (p) { return [p.nome, 'Não vai']; }), (d.semResposta || []).map(function (p) { return [p.nome, 'Sem resposta']; }));
        saidaDoc({ titulo: ev.nome, sub: 'Público: ' + ev.grupo + ' · Organizador: ' + ev.criadorNome + ' · gerado em ' + hoje, kpis: [['Vão', d.respLista.sim.length], ['Não vão', d.respLista.nao.length], ['Sem resposta', (d.semResposta || []).length]], cols: ['Nome', 'Resposta'], w: [5, 2], rows: linhas, xl: { sheets: [{ nome: 'Presença', cols: ['Nome', 'Resposta'], rows: linhas }] } }, 'Evento_' + ev.nome + '_presenca');
      }; rb.appendChild(b5);
    }
    out.appendChild(rb);
    var rb2 = rb;
    var b3 = btnIco('share', 'Resumo p/ WhatsApp', 'cb wa', 'background:#25A244');
    b3.onclick = function () {
      var t = '*' + ev.nome + '* (' + ev.grupo + ')\n' + (doaO ? 'Doações: ' + r.pessoas + ' · Recebido: ' + reais(r.recebido) + (ev.meta ? ' de ' + reais(ev.meta) + ' (' + Math.round(r.recebido / ev.meta * 100) + '% da meta)' : '') : comItens ? r.itens.map(function (i) { return i.nome + ': ' + i.total + (ev.tipo === 'COMPRA' ? ' (' + r.tams.map(function (x) { return x + ' ' + (i.porTam[x] || 0); }).join(', ') + ')' : ''); }).join('\n') + '\nTotal: ' + r.qtd + ' · ' + reais(r.custo) + '\nPagaram: ' + r.pagos + ' · Faltam: ' + (r.pendentes + r.aguard) + ' · Recebido: ' + reais(r.recebido) : 'Vão: ' + d.respLista.sim.length + ' · Não vão: ' + d.respLista.nao.length + ' · Sem resposta: ' + (d.semResposta || []).length);
      if (navigator.share) navigator.share({ text: t }).catch(function () { copiar(t, 'Resumo copiado'); }); else copiar(t, 'Resumo copiado');
    }; rb2.appendChild(b3);
    if (comItens && !doaO) { var b4 = btnIco('share', 'Cobrar pendentes', 'cb cob', 'background:#1E88E5'); b4.onclick = function () { b4.disabled = true; api('eventocobrar', { id: id }).then(function (x) { b4.disabled = false; if (!x.ok) { toast(x.msg); return; } if (!x.devedores.length) { toast('Ninguém está devendo'); return; } var t = '*' + ev.nome + '* - cobrança (' + x.devedores.length + ' pendente(s)):\n' + x.devedores.map(function (p, i) { return (i + 1) + '. ' + p.nome + ' - ' + reais(p.total) + (p.status === 'AGUARDANDO' ? ' (diz que pagou)' : ''); }).join('\n') + (ev.pixChave ? '\nPix: ' + ev.pixChave : ''); if (navigator.share) navigator.share({ text: t }).catch(function () { copiar(t, 'Cobrança copiada'); }); else copiar(t, 'Cobrança copiada'); toast('Cobrança registrada: cada devedor vê o aviso no app'); }).catch(function (e) { b4.disabled = false; toast(erroTxt(e)); }); }; rb2.appendChild(b4); }
    out.appendChild(rb2);
    // ---- gerenciar: ciclo, prazo, editar
    out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:18px', txt: 'Gerenciar evento' }));
    if (ev.status !== 'PENDENTE' && ev.status !== 'RECUSADO') {
      out.appendChild(el('div', { cls: 'muted', txt: 'Etapa do evento (toque para mudar):' }));
      var cw = el('div', { cls: 'chips' }); ['ABERTO', 'FECHADO', 'PRODUCAO', 'CHEGOU', 'ENCERRADO'].forEach(function (st) { var b = el('button', { cls: 'chp tm' + (ev.status === st ? ' on' : ''), txt: EV_ST[st][0] }); if (ev.status !== st) b.onclick = function () { if (st === 'ENCERRADO') { pedeSenha('Encerrar evento', 'Encerrar fecha o evento de vez. Digite a sua senha para confirmar (evita encerrar sem querer).', 'Encerrar evento', function (pin) { return api('eventostatus', { id: id, status: 'ENCERRADO', senha: pin }).then(function (x) { if (x.ok !== false) { toast('Evento encerrado'); recarrega(); } return x; }); }); return; } api('eventostatus', { id: id, status: st }).then(function (x) { if (x.ok === false) { toast(x.msg); return; } toast('Etapa: ' + EV_ST[st][0]); recarrega(); }); }; cw.appendChild(b); }); out.appendChild(cw);
    }
    var gb = el('div', { cls: 'actgrid' });
    var bp = btnIco('mudo', 'Prorrogar prazo', 'cb', 'background:#EF6C00'); bp.onclick = function () {
      var sh = janela('Prorrogar prazo'), dt = el('input', { cls: 'fi', type: 'date' }), go = btnIco('check', 'Salvar novo prazo', 'prim big'), mt = el('div', { cls: 'msg' }); dt.value = isoDate(ev.prazo) || hojeIso();
      sh.appendChild(el('div', { cls: 'muted', txt: 'Prazo atual: ' + (fp(ev.prazo) || 'sem prazo') + '. Se os pedidos estavam fechados, voltam a abrir.' })); sh.appendChild(dt); sh.appendChild(mt); sh.appendChild(go);
      go.onclick = function () { go.disabled = true; api('eventoprazo', { id: id, prazo: brDate(dt.value) }).then(function (x) { if (!x.ok) { go.disabled = false; alerta(mt, x.msg); return; } voltaCamada(); toast('Prazo: ' + x.prazo); recarrega(); }).catch(function (e) { go.disabled = false; alerta(mt, erroTxt(e)); }); };
    }; if (d.trabalho && !d.trabalho.podeProrrogar) out.appendChild(el('div', { cls: 'muted', txt: 'O prazo do trabalho só é ampliado pelo professor do componente (até +' + d.trabalho.dias + ' dias).' })); else gb.appendChild(bp);
    var be = btnIco('doc', 'Editar dados e valores', 'cb', 'background:#0B1F4B'); be.onclick = function () { api('eventolista').then(function (l) { formEvento(ev, l, recarrega); }); }; gb.appendChild(be); out.appendChild(gb);
    if ((d.bloqueados || []).length) { out.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:14px', txt: 'Fora deste evento (' + d.bloqueados.length + ')' })); var nomes = {}; tudo().forEach(function (p) { nomes[p.pid] = p.nome; }); d.bloqueados.forEach(function (pid) { var ln = el('div', { cls: 'evp1' }, [el('span', { cls: 'tx' }, [el('b', { txt: nomes[pid] || pid })])]); btnP(ln, 'Liberar', '#2E7D32', bloq(pid, 'del')); out.appendChild(ln); }); }
    var zr = el('div', { cls: 'danger-row' }); var bl = el('button', { cls: 'dlink', txt: 'Limpar pedidos' }); zr.appendChild(bl);
    bl.onclick = function () { confirmaApagar(ev, id, false, recarrega); };
    var bx = el('button', { cls: 'dlink', txt: 'Excluir evento' }); zr.appendChild(bx); out.appendChild(zr);
    bx.onclick = function () { confirmaApagar(ev, id, true, function () { telaEventos(); }); };
  }
  // ---- LIDER E VICE-LIDER DE TURMA (v18) ----
  function telaLideres() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('Líderes de turma'));
    var pane = el('div', { cls: 'pane' }, [el('div', { cls: 'sec-t big', txt: 'Líder e Vice-líder de turma' })]), out = el('div', { cls: 'muted', txt: 'Carregando…' }); pane.appendChild(out); $app.appendChild(pane);
    function carrega() { telaLideres(); }
    api('liderlista').then(function (d) {
      out.textContent = ''; out.className = '';
      var com = d.turmas.filter(function (t) { return t.lider; }).length, vc = d.turmas.filter(function (t) { return t.vice; }).length;
      out.appendChild(el('div', { cls: 'muted', txt: 'Líder e Vice têm o mesmo poder. Cada turma pode ter 1 Líder e 1 Vice. Se o aluno sair da turma ou da escola, o cargo deixa de valer e aparece aqui como pendência.' }));
      out.appendChild(el('div', { cls: 'kpis6' }, [['Turmas', d.turmas.length], ['Com líder', com], ['Com vice', vc], ['Sem líder', d.turmas.length - com]].map(function (k) { return el('div', { cls: 'kp' }, [el('b', { txt: k[1] }), el('span', { txt: k[0] })]); })));
      if (d.pendencias.length) { var pb = el('div', { cls: 'evbn warn' }, [el('b', { txt: 'Atenção: aluno que saiu da turma' })]); d.pendencias.forEach(function (p) { pb.appendChild(el('div', { txt: p.nome + ' · ' + p.turma + ' · ' + (p.funcao === 'LIDER' ? 'Líder' : 'Vice-líder') + ' → exclua o cargo' })); }); out.appendChild(pb); }
      var rel = btnIco('doc', 'Relação geral (PDF / Excel)', 'prim big'); rel.onclick = function () { relacaoLideres(d); }; out.appendChild(rel);
      d.turmas.forEach(function (t) {
        var card = el('div', { cls: 'card ldr' }, [el('h3', { txt: 'Turma ' + t.turma })]);
        [['LIDER', 'Líder', t.lider], ['VICE', 'Vice-líder', t.vice]].forEach(function (f) {
          var x = f[2], ln = el('div', { cls: 'ldr-l' }), tx = el('span', { cls: 'tx' }, [el('small', { txt: f[1] }), el('b', { txt: x ? x.nome : '— vago —', style: x ? '' : 'color:#8A94AD' }), x ? el('small', { txt: 'desde ' + (x.desde || '').slice(0, 10) + (x.por ? ' · por ' + x.por : '') + (x.ok ? '' : ' · SAIU DA TURMA') }) : null]);
          var bi = el('button', { cls: 'mini', style: 'background:' + (x ? '#B8C0D4' : '#2E7D32'), txt: 'Incluir' }), be = el('button', { cls: 'mini', style: 'background:' + (x ? '#B42318' : '#B8C0D4'), txt: 'Excluir' });
          bi.onclick = function () { if (x) { toast('Já existe ' + f[1] + '. Exclua primeiro.'); return; } escolher(t, f); }; be.onclick = function () { if (!x) { toast('Não há ' + f[1] + ' nesta turma.'); return; } confirma(t, f, x); };
          ln.appendChild(tx); ln.appendChild(bi); ln.appendChild(be); card.appendChild(ln);
        }); out.appendChild(card);
      });
    }).catch(function (e) { out.textContent = ''; out.appendChild(erroBox(e)); });
    function escolher(t, f) {
      var sh = janela('Incluir ' + f[1] + ' · ' + t.turma), q = el('input', { cls: 'fi', placeholder: 'Buscar o aluno pelo nome' }), lst = el('div', { cls: 'cq-sel' }), msg = el('div', { cls: 'msg' });
      var usados = {}; if (t.lider) usados[t.lider.mat] = 1; if (t.vice) usados[t.vice.mat] = 1;
      function pinta() { lst.textContent = ''; var n = q.value.trim().toLowerCase(); t.alunos.filter(function (a) { return !n || a.nome.toLowerCase().indexOf(n) >= 0; }).forEach(function (a) { var b = el('button', { cls: 'lin sel1', style: 'width:100%;text-align:left' }, [el('span', { cls: 'nm' }, [el('b', { txt: a.nome }), el('small', { txt: 'Matrícula ' + a.mat + (usados[a.mat] ? ' · já é Líder/Vice' : '') })])]); b.onclick = function () { if (usados[a.mat]) { alerta(msg, 'Esse aluno já tem cargo nesta turma.'); return; } b.disabled = true; api('lidersalvar', { turma: t.turma, funcao: f[0], acao: 'incluir', mat: a.mat }).then(function (r) { if (!r.ok) { b.disabled = false; alerta(msg, r.msg); return; } voltaCamada(); toast(f[1] + ' incluído: ' + a.nome); carrega(); }).catch(function (e) { b.disabled = false; alerta(msg, erroTxt(e)); }); }; lst.appendChild(b); }); }
      q.oninput = pinta; sh.appendChild(q); sh.appendChild(msg); sh.appendChild(lst); pinta();
    }
    function confirma(t, f, x) {
      var sh = janela('Excluir ' + f[1]), go = btnIco('faltas', 'Excluir ' + f[1], 'prim big', 'background:#B42318');
      sh.appendChild(el('div', { cls: 'muted', txt: x.nome + ' deixará de ser ' + f[1] + ' da turma ' + t.turma + '. O histórico fica registrado.' })); sh.appendChild(go);
      go.onclick = function () { go.disabled = true; api('lidersalvar', { turma: t.turma, funcao: f[0], acao: 'excluir' }).then(function (r) { if (!r.ok) { go.disabled = false; toast(r.msg); return; } voltaCamada(); toast('Cargo excluído'); carrega(); }).catch(function (e) { go.disabled = false; toast(erroTxt(e)); }); };
    }
  }
  function relacaoLideres(d) {
    var hoje = new Date().toLocaleDateString('pt-BR'), rows = d.turmas.map(function (t) { return [t.turma, t.lider ? t.lider.nome : '—', t.lider ? t.lider.mat : '', t.vice ? t.vice.nome : '—', t.vice ? t.vice.mat : '']; });
    var det = []; d.turmas.forEach(function (t) { [['Líder', t.lider], ['Vice-líder', t.vice]].forEach(function (f) { if (f[1]) det.push([t.turma, f[0], f[1].mat, f[1].nome, (f[1].desde || '').slice(0, 10), f[1].por || '', f[1].ok ? 'Ativo' : 'Saiu da turma']); }); });
    saidaDoc({ ano: anoAtual(), titulo: 'Líderes e vice-líderes de turma ' + anoAtual(), sub: 'Relação geral · gerada em ' + hoje, kpis: [['Turmas', d.turmas.length], ['Com líder', d.turmas.filter(function (t) { return t.lider; }).length], ['Com vice', d.turmas.filter(function (t) { return t.vice; }).length], ['Sem líder', d.turmas.filter(function (t) { return !t.lider; }).length]],
      cols: ['Turma', 'Líder', 'Matrícula', 'Vice-líder', 'Matrícula'], w: [1.5, 4, 1.3, 4, 1.3], rows: rows, nota: 'Líder e vice-líder têm a mesma hierarquia de poder. Cargos são designados pela gestão ou pelo professor.',
      xl: { sheets: [{ nome: 'Relação geral', cols: ['Turma', 'Líder', 'Matrícula do líder', 'Vice-líder', 'Matrícula do vice'], rows: rows }, { nome: 'Detalhe', cols: ['Turma', 'Função', 'Matrícula', 'Nome do aluno', 'Desde', 'Designado por', 'Situação'], rows: det }] } }, 'Lideres_de_turma_' + anoAtual());
  }
  function confirmaApagar(ev, id, tudo, depois) {
    var pal = tudo ? 'EXCLUIR' : 'APAGAR', sh = janela(tudo ? 'Excluir evento' : 'Limpar pedidos'), msg = el('div', { cls: 'msg' });
    sh.appendChild(el('div', { cls: 'cq-st erro', txt: tudo ? 'Isso exclui o evento “' + ev.nome + '” e todos os pedidos. Não dá para desfazer.' : 'Isso apaga TODOS os pedidos e pagamentos de “' + ev.nome + '”. O evento continua, vazio. Não dá para desfazer.' }));
    sh.appendChild(el('div', { cls: 'muted', txt: 'Para confirmar, digite ' + pal + ':' })); var i = el('input', { cls: 'fi', autocapitalize: 'characters' }); sh.appendChild(i); sh.appendChild(msg);
    var b = btnIco('faltas', tudo ? 'Excluir definitivamente' : 'Limpar agora', 'prim big', 'background:#B42318'); sh.appendChild(b);
    b.onclick = function () { if (i.value.trim().toUpperCase() !== pal) { alerta(msg, 'Digite ' + pal + ' para confirmar.', i); return; } b.disabled = true; api('eventolimpar', { id: id, tudo: tudo, confirma: i.value }).then(function (r) { if (!r.ok) { b.disabled = false; alerta(msg, r.msg); return; } voltaCamada(); toast(tudo ? 'Evento excluído' : r.apagados + ' linha(s) apagada(s)'); depois(); }).catch(function (e) { b.disabled = false; alerta(msg, erroTxt(e)); }); };
  }

  function iniciar() {
    var pp = (S.papel || 'PROF').toUpperCase();
    try { ccAbertura(S.perfil === 'prof' ? ['avisos', 'horariomud', 'murallista'] : ['avisos', 'trabalunolista', 'murallista', 'horariomud', 'prazos']); } catch (e) { }
    if (S.perfil === 'prof' && pp === 'PORTARIA') { var P = [['es', '📟 Estação', function () { telaEstacao('P'); }], ['mu', '📌 Mural', telaMural], ['mn', '✍ Manual', telaPortaria], ['fd', '📅 Sáb/Dom', telaFds], ['hj', '📊 Hoje', telaHoje], ['ch', '🛠 Chamado', telaChamados], ['av', '📢 Avisos', telaAvisos]]; P[0][2](); abas(P, 'es'); }
    else if (S.perfil === 'prof' && pp === 'CANTINA') { var C = [['es', '📟 Estação', function () { telaEstacao('C'); }], ['mu', '📌 Mural', telaMural], ['ls', '📋 Lista', telaListaCantina], ['pd', '🍴 Pedidos', telaPedidos], ['hj', '📊 Hoje', telaHoje], ['ca', 'Cardápio', telaCardapio], ['pq', '📋 Pesquisas', function () { telaPesquisas(null); }], ['ch', '🛠 Chamado', telaChamados], ['av', '📢 Avisos', telaAvisos]]; C[0][2](); abas(C, 'es'); }
    else if (S.perfil === 'prof' && pp === 'ADMIN') { var M = [['gs', '⚙ Gestão', telaGestao], ['mu', '📌 Mural', telaMural], ['pd', '🍴 Pedidos', telaPedidos], ['hj', '📊 Hoje', telaHoje], ['ca', '🍽 Cardápio', telaCardapio], ['ch', '🛠 Chamados', telaChamados], ['av', '📢 Avisos', telaAvisos]]; M[0][2](); abas(M, 'gs'); }
    else if (S.perfil === 'prof' && pp === 'DIRECAO') { var D = [['hj', '📊 Hoje', telaHoje], ['mu', '📌 Mural', telaMural], ['dr', '📘 Diário', telaDiario], ['es', '📟 Estação', function () { telaEstacao('D'); }], ['en', '✍ Manual', telaPortaria], ['fd', '📅 Sáb/Dom', telaFds], ['rf', '🍽 Refeição', telaRefeicao], ['pd', '🍴 Pedidos', telaPedidos], ['gs', '⚙ Gestão', telaGestao], ['ch', '🛠 Chamados', telaChamados], ['av', '📢 Avisos', telaAvisos]]; D[0][2](); abas(D, 'hj'); }
    else if (S.perfil === 'prof') { var L = [['dr', '📘 Diário', telaDiario], ['mu', '📌 Mural', telaMural], ['pd', '🍴 Minha refeição', telaPedidoRef], ['ca', '🍽 Cardápio', telaCardapio], ['av', '📢 Avisos', telaAvisos]]; L[0][2](); abas(L, 'dr'); }
    else { var A = [['dr', '📘 Diário', telaDiarioAluno], ['rg', '📲 Registrar', telaRegistrar], ['qr', '▣ Meu QR', telaQR], ['ca', '🍽 Cardápio', telaCardapio]]; A[0][2](); abas(A, 'dr'); }
    sincronizarFila(); badgeAvisos(); avisoHorario(); if (S.perfil === 'prof') { try { api('murallista').then(function (d) { badgeMural(d.naoLidos); }).catch(function () { }); } catch (e) { } }
  }

  // ---------- v18.4: visita as telas do aluno (somente leitura, 60 min) ----------
  function visBanner(quem, escrita) {
    var o = document.querySelector('.visban'); if (o) o.remove();
    var b = el('div', { cls: 'visban' }), v = el('button', { txt: 'Voltar à minha tela' }); v.onclick = function () { visVoltar(); };
    b.appendChild(el('span', { txt: '👁 VISITA como ' + (quem || 'Aluno') + (escrita ? ' · base de teste: pode usar tudo' : ' · somente leitura') })); b.appendChild(v); document.body.appendChild(b); document.body.classList.add('emvisita');
  }
  function visitar(persona) {
    api('visitainiciar', { persona: persona || 'aluno' }).then(function (r) {
      if (!r.ok) { toast(r.msg || 'Não foi possível iniciar a visita.'); return; }
      VIS = { tok: S.tok, perfil: S.perfil, papel: S.papel, nome: S.nome, trocado: S.trocado, escrita: r.escrita, lider: r.lider };
      S.tok = r.token; S.perfil = 'aluno'; S.papel = ''; S.nome = r.nome; S.trocado = true; limpaCamadas(); limpaTimers();
      var A = [['dr', '📘 Diário', telaDiarioAluno], ['rg', '📲 Registrar', telaRegistrar], ['qr', '▣ Meu QR', telaQR], ['ca', '🍽 Cardápio', telaCardapio]]; A[0][2](); abas(A, 'dr'); visBanner(r.lider ? 'Líder' : 'Aluno', r.escrita);
    }).catch(function (e) { toast(erroTxt(e)); });
  }
  function visVoltar(expirou) {
    if (!VIS) return;
    var v = VIS, tv = S.tok; VIS = null;
    try { fetch(window.CFG.API_URL, { method: 'POST', body: JSON.stringify({ a: 'logout', t: tv }), redirect: 'follow' }); } catch (e) { }
    S.tok = v.tok; S.perfil = v.perfil; S.papel = v.papel; S.nome = v.nome; S.trocado = v.trocado;
    var b = document.querySelector('.visban'); if (b) b.remove(); document.body.classList.remove('emvisita'); limpaCamadas(); limpaTimers(); subLimpa(); iniciar();
    if (expirou === true) toast('A visita terminou. Você voltou à sua tela.');
  }
  // grupos recolhidos das Ferramentas (lembra o ultimo aberto)
  var GF_META = {
    p00: ['lc_users', '#8B1E3F'], ppsh: ['lc_bell', '#0A3BD2'], p0: ['lc_circle_alert', '#D93025'], p1: ['lc_graduation_cap', '#7C3AED'],
    p2: ['lc_file_check', '#0B2564'], p3: ['lc_calendar_heart', '#0F766E'], ptz: ['lc_sparkles', '#C026D3'], pcz: ['lc_wrench', '#C2410C'],
    p6: ['lc_folder_kanban', '#A16207'], p4: ['lc_file_text', '#0284C7'], prt: ['lc_clock', '#15803D'], p7: ['lc_calendar_clock', '#3B5BA9'], p5: ['lc_compass', '#475569'],
    g1: ['lc_key_round', '#0B2564'], g2: ['lc_bell', '#0A3BD2'], g3: ['lc_utensils', '#C2410C'], g4: ['lc_graduation_cap', '#7C3AED'], g5: ['lc_settings', '#475569']
  };
  function grupoFerr(ch, tit, cor, itens, abrirPadrao) {
    var meta = GF_META[ch], ico = null; if (meta) { ico = meta[0]; cor = meta[1]; }
    var chK = ch.charAt(0) === 'g' ? 'gg_ult' : 'fg_ult';
    var d = el('details', { cls: 'fg' }), ult = null; try { ult = localStorage.getItem(chK); } catch (e) { }
    if (ult ? ult === ch : abrirPadrao) d.open = true;
    var marca = ico && ICO[ico] ? el('span', { cls: 'ferramenta-icon-box', style: 'background:' + cor }, [icone(ico, 18)]) : el('i', { style: 'background:' + cor });
    d.appendChild(el('summary', {}, [marca, el('b', { txt: tit }), el('small', { txt: String(itens.length), 'aria-label': itens.length + (itens.length === 1 ? ' item' : ' itens') })]));
    var box = el('div', { cls: 'fgb' });
    itens.forEach(function (i) {
      if (i.classList && i.classList.contains('mi') && meta) { var ic = i.querySelector('.ico'), cv = i.querySelector('.ch'); if (ic) { ic.style.background = cor + '1F'; ic.style.color = cor; } if (cv) cv.style.color = cor; }
      box.appendChild(i);
    });
    d.appendChild(box);
    d.addEventListener('toggle', function () {
      if (!d.open) return; try { localStorage.setItem(chK, ch); } catch (e) { }
      Array.prototype.forEach.call(document.querySelectorAll('details.fg[open]'), function (o) { if (o !== d) o.open = false; });
    });
    return d;
  }
  // teste de rede: mede o tempo de resposta do servidor
  function telaRede() {
    var sh = janela('Teste de rede'), res = el('div', { cls: 'muted', txt: 'Medindo…' }), tent = [];
    sh.appendChild(el('div', { cls: 'muted', txt: 'Mede quanto o servidor demora para responder neste aparelho e nesta conexão.' })); sh.appendChild(res);
    function um(i) {
      var t0 = performance.now();
      return fetch(window.CFG.API_URL, { method: 'POST', body: JSON.stringify({ a: 'ping' }), redirect: 'follow' }).then(function (r) { return r.json(); }).then(function () { tent.push(Math.round(performance.now() - t0)); }).catch(function () { tent.push(-1); });
    }
    um().then(um).then(um).then(function () {
      var ok = tent.filter(function (x) { return x >= 0; }); res.textContent = '';
      if (!ok.length) { res.appendChild(el('div', { cls: 'evbn warn', txt: 'Sem resposta do servidor. Verifique o Wi-Fi ou os dados móveis.' })); return; }
      var med = Math.round(ok.reduce(function (x, y) { return x + y; }, 0) / ok.length), cl = med < 1200 ? 'Boa' : (med < 3000 ? 'Regular' : 'Lenta');
      res.appendChild(el('div', { cls: 'kpis6' }, [el('div', { cls: 'kp' }, [el('b', { txt: med + ' ms' }), el('span', { txt: 'média' })]), el('div', { cls: 'kp' }, [el('b', { txt: Math.min.apply(null, ok) + ' ms' }), el('span', { txt: 'melhor' })]), el('div', { cls: 'kp' }, [el('b', { txt: cl }), el('span', { txt: 'conexão' })])]));
      res.appendChild(el('div', { cls: 'muted', style: 'margin-top:8px', txt: 'Medidas: ' + tent.map(function (x) { return x < 0 ? 'falhou' : x + ' ms'; }).join(' · ') + '. A primeira costuma ser mais lenta (o servidor "acorda").' }));
    });
  }
  function fmtBytes(n) { n = Number(n) || 0; if (n >= 1099511627776) return (n / 1099511627776).toFixed(2).replace('.', ',') + ' TB'; if (n >= 1073741824) return (n / 1073741824).toFixed(2).replace('.', ',') + ' GB'; if (n >= 1048576) return (n / 1048576).toFixed(1).replace('.', ',') + ' MB'; return Math.max(0, Math.round(n / 1024)) + ' KB'; }
  function telaDrive() {
    var sh = janela('Espaço usado no Drive'), cx = el('div', { cls: 'muted', txt: 'Consultando…' }); sh.appendChild(cx);
    api('driveespaco').then(function (r) {
      cx.textContent = ''; var amplo = !r.limite || r.limite > 2199023255552, pc = r.limite ? Math.min(100, r.usado * 100 / r.limite) : 0;
      cx.appendChild(el('div', { cls: 'dv-h' }, [el('div', { cls: 'dv-g', txt: fmtBytes(r.usado) }), el('div', { cls: 'dv-s', txt: 'usados na conta da escola' })]));
      cx.appendChild(el('div', { cls: 'mbar', style: 'margin:12px 0' }, [el('i', { style: 'width:' + Math.max(amplo ? 2 : 0, Math.min(100, pc)) + '%' })]));
      cx.appendChild(el('div', { cls: 'dv-ok', txt: amplo ? '✔ Sobra muito espaço: a conta institucional tem armazenamento amplo (' + (r.limite ? fmtBytes(r.limite) : 'sem limite informado') + ').' : '✔ ' + pc.toFixed(1).replace('.', ',') + '% do espaço em uso.' }));
      cx.appendChild(el('div', { cls: 'kpis6' }, [el('div', { cls: 'kp' }, [el('b', { txt: fmtBytes(r.pasta) }), el('span', { txt: 'imagens e entregas do app' })]), el('div', { cls: 'kp' }, [el('b', { txt: String(r.arquivos) }), el('span', { txt: r.arquivos === 1 ? 'arquivo guardado' : 'arquivos guardados' })])]));
      cx.appendChild(el('div', { cls: 'muted', style: 'margin-top:8px', txt: 'Fotos de camisa e trabalhos enviados pelos alunos ficam numa pasta privada do app. Cada foto é reduzida antes de guardar; 1.000 fotos ocupam em torno de 300 MB.' }));
    }).catch(function (e) { cx.textContent = erroTxt(e); });
  }
  // Declaracao Escolar / autorizacoes: gera PDF (uma pagina por aluno)
  // =====================================================================================
  // v18.6: Trabalhos escolares (aluno envia, professor recebe) e Acompanhamento (senha do professor)
  // =====================================================================================
  function fmtKB(b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  var TB_ST = { ENVIADO: ['Aguardando o professor', 'a'], VISTO: ['Visto pelo professor', 'ok'], DEVOLVIDO: ['Devolvido: refazer', 'rec'] };
  function stChip(st) { var x = TB_ST[st] || [st, 't']; return el('span', { cls: 'chp sm ' + x[1], txt: x[0] }); }
  function baixaTrab(id, bt) { bt.disabled = true; api('trabbaixar', { id: id }).then(function (r) { bt.disabled = false; if (!r.ok) { toast(r.msg); return; } baixaB64(r.nome, r.mime, r.dados); }).catch(function (e) { bt.disabled = false; toast(offline(e) ? 'Sem internet.' : erroTxt(e)); }); }

  function telaTrabAluno() {
    var sh = janelaCheia('Trabalhos escolares'), cx = el('div'); sh.appendChild(cx); cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
    function carrega() {
      api('trabalunolista').then(function (d) {
        cx.textContent = '';
        var comp = d.componentes.length ? selectOf([['', 'Escolha a disciplina']].concat(d.componentes.map(function (c) { return [c, c]; })), '') : el('input', { cls: 'fi', placeholder: 'Disciplina', maxlength: '60' }),
          tit = el('input', { cls: 'fi', placeholder: 'Título (ex.: Mapa mental, Resumo do cap. 3)', maxlength: '80' }), obs = el('input', { cls: 'fi', placeholder: 'Recado para o professor (opcional)', maxlength: '300' }),
          fArq = el('input', { type: 'file', accept: 'image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx', style: 'display:none' }), fFoto = el('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none' }),
          escolhido = el('div', { cls: 'tb-arq muted', txt: 'Nenhum arquivo escolhido.' }), mt = el('div', { cls: 'msg' }), bArq = btnIco('doc', 'Escolher arquivo', 'sec tbb'), bFoto = btnIco('camera', 'Tirar foto', 'sec tbb'), env = btnIco('check', 'Enviar ao professor', 'prim big'), pronto = null;
        function pega(f) {
          if (!f) return; pronto = null; escolhido.textContent = 'Preparando…';
          var p = /^image\//.test(f.type) ? comprimeImg(f, 1800, 0.82).then(function (x) { return { nome: f.name.replace(/\.[^.]+$/, '') + '.jpg', dados: x.dados, bytes: Math.round(x.dados.length * 0.75) }; }) : (f.size > 5 * 1024 * 1024 ? Promise.reject(new Error('O arquivo passa de 5 MB.')) : lerB64(f).then(function (b) { return { nome: f.name, dados: b, bytes: f.size }; }));
          p.then(function (x) { pronto = x; escolhido.textContent = '✔ ' + x.nome + ' · ' + fmtKB(x.bytes); }).catch(function (e) { escolhido.textContent = 'Nenhum arquivo escolhido.'; alerta(mt, erroTxt(e)); });
        }
        bArq.onclick = function () { fArq.click(); }; bFoto.onclick = function () { fFoto.click(); }; fArq.onchange = function () { pega(fArq.files[0]); }; fFoto.onchange = function () { pega(fFoto.files[0]); };
        env.onclick = function () {
          alerta(mt, ''); if (!comp.value) { alerta(mt, 'Escolha a disciplina.', comp); return; } if (!tit.value.trim()) { alerta(mt, 'Dê um título ao trabalho.', tit); return; } if (!pronto) { alerta(mt, 'Escolha o arquivo ou tire a foto.'); return; }
          env.disabled = true; api('trabenviar', { comp: comp.value, titulo: tit.value.trim(), obs: obs.value.trim(), nome: pronto.nome, dados: pronto.dados }).then(function (r) { env.disabled = false; if (!r.ok) { alerta(mt, r.msg); return; } toast('Trabalho enviado ao professor'); carrega(); }).catch(function (e) { env.disabled = false; alerta(mt, offline(e) ? 'Sem internet. Tente de novo quando a conexão voltar.' : erroTxt(e)); });
        };
        cx.appendChild(el('div', { cls: 'evbn', txt: 'Envie o seu trabalho direto ao professor da disciplina: foto do caderno, PDF, Word, PowerPoint ou Excel (até 5 MB). O professor marca como visto ou devolve com recado.' }));
        var pinfo = el('div', { cls: 'tb-prof' }); function mostraProf() { var n = (d.info || {})[comp.value] || []; pinfo.textContent = comp.value ? (n.length ? 'Professor(a): ' + n.join(', ') : 'O professor da disciplina recebe o seu trabalho.') : ''; } comp.onchange = mostraProf; comp.oninput = mostraProf;
        cx.appendChild(el('label', { txt: 'Disciplina' })); cx.appendChild(comp); cx.appendChild(pinfo); cx.appendChild(el('label', { txt: 'Título' })); cx.appendChild(tit); cx.appendChild(el('label', { txt: 'Recado' })); cx.appendChild(obs);
        cx.appendChild(el('div', { cls: 'acoes' }, [bArq, bFoto])); cx.appendChild(fArq); cx.appendChild(fFoto); cx.appendChild(escolhido); cx.appendChild(mt); cx.appendChild(env);
        cx.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:16px', txt: 'Meus envios' }));
        if (!d.itens.length) cx.appendChild(el('div', { cls: 'muted', txt: 'Você ainda não enviou nenhum trabalho.' }));
        d.itens.forEach(function (t) {
          var k = el('div', { cls: 'tb-it' }, [el('div', { cls: 'tb-h' }, [el('b', { txt: t.titulo }), stChip(t.status)]), el('div', { cls: 'muted', txt: t.comp + ' · ' + t.quando + ' · ' + t.arquivo + ' (' + fmtKB(t.bytes) + ')' })]);
          if (t.comentario) k.appendChild(el('div', { cls: 'tb-rec', txt: 'Recado do professor: ' + t.comentario }));
          var ac = el('div', { cls: 'acoes' });
          if (t.status === 'ENVIADO') { var ap = el('button', { cls: 'sec', txt: 'Apagar' }); ap.onclick = function () { if (confirm('Apagar este envio?')) api('trabexcluir', { id: t.id }).then(function (r) { if (!r.ok) toast(r.msg); carrega(); }); }; ac.appendChild(ap); }
          if (ac.children.length) k.appendChild(ac); cx.appendChild(k);
        });
      }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
    }
    carrega();
  }

  function telaTrabResumo() {
    var sh = janelaCheia('Resumo mensal dos trabalhos'), cx = el('div', { cls: 'muted', txt: 'Carregando…' }); sh.appendChild(cx);
    api('trabresumo').then(function (d) {
      cx.textContent = ''; cx.className = '';
      cx.appendChild(el('div', { cls: 'rb-k' }, [el('div', {}, [el('b', { txt: String(d.geral.total) }), el('span', { txt: 'Recebidos' })]), el('div', {}, [el('b', { txt: d.geral.pct + '%' }), el('span', { txt: 'Já tratados' })])]));
      if (!d.meses.length) cx.appendChild(el('div', { cls: 'muted', txt: 'Ainda não há trabalhos recebidos.' }));
      var max = Math.max.apply(null, d.meses.map(function (m) { return m.total; }).concat([1]));
      d.meses.forEach(function (m) {
        var bar = el('div', { cls: 'mz-bar' }, [el('i', { cls: 'v', style: 'width:' + Math.round(m.vistos * 100 / max) + '%' }), el('i', { cls: 'd', style: 'width:' + Math.round(m.devolvidos * 100 / max) + '%' }), el('i', { cls: 'a', style: 'width:' + Math.round(m.aguardando * 100 / max) + '%' })]);
        var k = el('div', { cls: 'tb-it' }, [el('div', { cls: 'tb-h' }, [el('b', { txt: m.rot }), el('span', { cls: 'chp sm ' + (m.pct >= 80 ? 'ok' : (m.pct >= 50 ? 'a' : 'rec')), txt: m.pct + '% tratados' })]), bar,
          el('div', { cls: 'muted', txt: m.total + ' recebido(s) · ' + m.vistos + ' visto(s) · ' + m.devolvidos + ' devolvido(s) · ' + m.aguardando + ' aguardando' })]);
        m.comps.slice(0, 6).forEach(function (c) { k.appendChild(el('div', { cls: 'mz-c' }, [el('span', { txt: c.comp }), el('em', { txt: c.total + ' · ' + c.pct + '%' })])); });
        cx.appendChild(k);
      });
      cx.appendChild(el('div', { cls: 'muted', style: 'margin-top:8px', txt: 'Verde: visto · vermelho: devolvido · amarelo: aguardando o professor.' }));
    }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
  }
  function telaTrabProf() {
    var sh = janelaCheia('Trabalhos recebidos'), cx = el('div'); sh.appendChild(cx); cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
    var f = { turma: '', comp: '', status: '' };
    function carrega() {
      api('trabproflista', f).then(function (d) {
        cx.textContent = '';
        var sT = selectOf([['', 'Todas as turmas']].concat(d.turmas.map(function (t) { return [t, t]; })), f.turma), sC = selectOf([['', 'Todas as disciplinas']].concat(d.comps.map(function (t) { return [t, t]; })), f.comp);
        sT.onchange = function () { f.turma = sT.value; carrega(); }; sC.onchange = function () { f.comp = sC.value; carrega(); };
        cx.appendChild(el('div', { cls: 'rb-k' }, [el('div', {}, [el('b', { txt: String(d.pendentes) }), el('span', { txt: 'Aguardando você' })]), el('div', {}, [el('b', { txt: String(d.total) }), el('span', { txt: 'Recebidos' })])]));
        var bRs = btnIco('doc', 'Resumo mensal (gráfico)', 'sec', 'width:100%;margin:0 0 8px'); bRs.onclick = telaTrabResumo; cx.appendChild(bRs);
        cx.appendChild(seg([['', 'Todos'], ['ENVIADO', 'Aguardando'], ['VISTO', 'Vistos'], ['DEVOLVIDO', 'Devolvidos']], f.status, function (v) { f.status = v; carrega(); }));
        cx.appendChild(el('div', { cls: 'filtros' }, [el('div', {}, [sT]), el('div', {}, [sC])]));
        if (!d.itens.length) cx.appendChild(el('div', { cls: 'muted', style: 'margin-top:10px', txt: 'Nenhum trabalho por aqui.' }));
        d.itens.forEach(function (t) {
          var k = el('div', { cls: 'tb-it' }, [el('div', { cls: 'tb-h' }, [el('b', { txt: t.nome }), stChip(t.status)]), el('div', { cls: 'tb-t', txt: t.titulo }), el('div', { cls: 'muted', txt: t.turma + ' · ' + t.comp + ' · ' + t.quando + ' · ' + t.arquivo + ' (' + fmtKB(t.bytes) + ')' })]);
          if (t.obs) k.appendChild(el('div', { cls: 'tb-rec', txt: 'Aluno: ' + t.obs })); if (t.comentario) k.appendChild(el('div', { cls: 'tb-rec', txt: 'Seu recado: ' + t.comentario }));
          var bAb = btnIco('doc', 'Abrir', 'cb', 'background:#0B1F4B'), bV = el('button', { cls: 'sec', txt: '✔ Visto' }), bD = el('button', { cls: 'sec', txt: 'Devolver…' }), ac = el('div', { cls: 'acoes' }, [bAb, bV, bD]), cm = el('div', { style: 'display:none' }), ta = el('input', { cls: 'fi', placeholder: 'O que o aluno precisa refazer?', maxlength: '250' }), ok = el('button', { cls: 'prim', txt: 'Devolver ao aluno' }), mt = el('div', { cls: 'msg' });
          cm.appendChild(ta); cm.appendChild(mt); cm.appendChild(ok);
          bAb.onclick = function () { baixaTrab(t.id, bAb); };
          bV.onclick = function () { bV.disabled = true; api('trabavaliar', { id: t.id, status: 'VISTO' }).then(function (r) { if (!r.ok) { bV.disabled = false; toast(r.msg); return; } toast('Marcado como visto'); carrega(); }).catch(function (e) { bV.disabled = false; toast(erroTxt(e)); }); };
          bD.onclick = function () { cm.style.display = cm.style.display === 'none' ? '' : 'none'; ta.focus(); };
          ok.onclick = function () { if (!ta.value.trim()) { alerta(mt, 'Escreva o que precisa refazer.', ta); return; } ok.disabled = true; api('trabavaliar', { id: t.id, status: 'DEVOLVIDO', comentario: ta.value.trim() }).then(function (r) { ok.disabled = false; if (!r.ok) { alerta(mt, r.msg); return; } toast('Devolvido ao aluno'); carrega(); }).catch(function (e) { ok.disabled = false; alerta(mt, erroTxt(e)); }); };
          k.appendChild(ac); k.appendChild(cm); cx.appendChild(k);
        });
      }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
    }
    carrega();
  }

  // ---- Acompanhamento: tela trancada; abre com a senha (PIN) do professor e fecha sozinha em 15 min
  function telaAcomp() {
    var sh = janelaCheia('Acompanhamento de alunos'), cx = el('div'); sh.appendChild(cx);
    function trava(msg) {
      cx.textContent = '';
      var pin = el('input', { cls: 'fi', type: 'password', inputmode: 'numeric', placeholder: 'Sua senha (PIN) de professor', autocomplete: 'off', maxlength: 12 }), mt = el('div', { cls: 'msg' }), go = btnIco('check', 'Abrir', 'prim big');
      cx.appendChild(el('div', { cls: 'evbn warn' }, [el('b', { txt: 'Área reservada aos professores' }), el('div', { txt: 'Aqui ficam os alunos que precisam de um olhar a mais. Para proteger os estudantes, digite a sua senha de professor. A tela fecha sozinha após 15 minutos.' })]));
      cx.appendChild(pin); cx.appendChild(mt); cx.appendChild(go); if (msg) alerta(mt, msg);
      function entra() { if (!pin.value.trim()) { alerta(mt, 'Digite a sua senha.', pin); return; } go.disabled = true; api('acompabrir', { senha: pin.value.trim() }).then(function (r) { go.disabled = false; if (!r.ok) { alerta(mt, r.msg, pin); pin.value = ''; return; } lista('ATIVO', ''); }).catch(function (e) { go.disabled = false; alerta(mt, offline(e) ? 'Sem internet.' : erroTxt(e)); }); }
      go.onclick = entra; pin.onkeydown = function (e) { if (e.key === 'Enter') entra(); };
    }
    function chamada(a, p, fn) { return api(a, p).then(function (r) { if (r && r.travado) { trava('Passou o tempo. Digite a senha de novo.'); return null; } return r; }); }
    function lista(st, turma) {
      cx.textContent = ''; cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
      chamada('acomplista', { status: st, turma: turma }).then(function (d) {
        if (!d) return; cx.textContent = '';
        var sT = selectOf([['', 'Todas as turmas']].concat(d.turmas.map(function (t) { return [t, t]; })), turma), novo = btnIco('mais', 'Incluir aluno', 'prim big'), lock = el('button', { cls: 'sec', txt: '🔒 Fechar agora' });
        sT.onchange = function () { lista(st, sT.value); }; novo.onclick = function () { form(); }; lock.onclick = function () { api('acomptrancar').then(function () { voltaCamada(); }); };
        cx.appendChild(el('div', { cls: 'rb-k' }, [el('div', {}, [el('b', { txt: String(d.ativos) }), el('span', { txt: 'Em acompanhamento' })])]));
        cx.appendChild(seg([['ATIVO', 'Ativos'], ['ENCERRADO', 'Encerrados']], st, function (v) { lista(v, turma); })); cx.appendChild(el('div', { style: 'margin:8px 0' }, [sT])); cx.appendChild(novo);
        if (!d.itens.length) cx.appendChild(el('div', { cls: 'muted', style: 'margin-top:10px', txt: st === 'ATIVO' ? 'Nenhum aluno em acompanhamento no momento.' : 'Nenhum acompanhamento encerrado.' }));
        d.itens.forEach(function (a) {
          var b = el('button', { cls: 'mi ac-it' }, [el('span', { cls: 'av g', txt: iniciais(a.nome) }), el('span', { cls: 'tx' }, [el('b', { txt: a.nome }), el('small', { txt: a.turma + ' · ' + a.motivo + (a.ultima ? ' · último registro ' + a.ultima.slice(0, 10) : '') })]), el('span', { cls: 'chp sm ' + (a.nivel === 'Acompanhar de perto' ? 'rec' : 'a'), txt: a.nivel })]);
          b.onclick = function () { ficha(a.id, st, turma); }; cx.appendChild(b);
        });
        cx.appendChild(el('div', { style: 'margin-top:12px' }, [lock]));
      }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
    }
    function form() {
      cx.textContent = ''; cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
      Promise.all([api('turmaalunos', { turma: '' }), chamada('acomplista', { status: 'ATIVO' })]).then(function (rs) {
        var d = rs[0], l = rs[1]; if (!l) return; cx.textContent = '';
        var sT = selectOf([['', 'Escolha a turma']].concat(d.turmas.map(function (t) { return [t, t]; })), ''), sA = selectOf([['', 'Escolha o aluno']], ''), sM = selectOf([['', 'Motivo']].concat(l.motivos.map(function (m) { return [m, m]; })), ''), nv = l.niveis[0],
          rs2 = el('textarea', { cls: 'fi', rows: '3', maxlength: '400', placeholder: 'Em poucas palavras: o que você percebeu e o que já foi tentado' }), mt = el('div', { cls: 'msg' }), sv = btnIco('check', 'Salvar', 'prim big'), vo = el('button', { cls: 'sec', txt: '← Voltar' });
        sT.onchange = function () { sA.textContent = ''; sA.appendChild(el('option', { value: '', txt: 'Carregando…' })); api('turmaalunos', { turma: sT.value }).then(function (x) { sA.textContent = ''; sA.appendChild(el('option', { value: '', txt: 'Escolha o aluno' })); x.alunos.forEach(function (a) { var o = el('option', { txt: a.nome }); o.value = a.mat; sA.appendChild(o); }); }); };
        cx.appendChild(el('div', { cls: 'sec-t', txt: 'Incluir aluno' })); cx.appendChild(sT); cx.appendChild(el('div', { style: 'height:8px' })); cx.appendChild(sA); cx.appendChild(el('label', { txt: 'Motivo' })); cx.appendChild(sM);
        cx.appendChild(el('label', { txt: 'Nível' })); cx.appendChild(seg(l.niveis.map(function (n) { return [n, n]; }), nv, function (v) { nv = v; })); cx.appendChild(el('label', { txt: 'Resumo' })); cx.appendChild(rs2); cx.appendChild(mt); cx.appendChild(sv); cx.appendChild(el('div', { style: 'margin-top:10px' }, [vo]));
        vo.onclick = function () { lista('ATIVO', ''); };
        sv.onclick = function () { if (!sA.value) { alerta(mt, 'Escolha o aluno.', sA); return; } sv.disabled = true; chamada('acompsalvar', { mat: sA.value, motivo: sM.value, nivel: nv, resumo: rs2.value.trim() }).then(function (r) { sv.disabled = false; if (!r) return; if (!r.ok) { alerta(mt, r.msg); return; } toast('Aluno incluído'); ficha(r.id, 'ATIVO', ''); }).catch(function (e) { sv.disabled = false; alerta(mt, erroTxt(e)); }); };
      }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
    }
    function ficha(id, st, turma) {
      cx.textContent = ''; cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
      chamada('acompget', { id: id }).then(function (d) {
        if (!d) return; cx.textContent = ''; var f = d.ficha, vo = el('button', { cls: 'sec', txt: '← Lista' }); vo.onclick = function () { lista(st, turma); }; cx.appendChild(vo);
        cx.appendChild(el('div', { cls: 'tb-it', style: 'margin-top:10px' }, [el('div', { cls: 'tb-h' }, [el('b', { txt: f.nome }), el('span', { cls: 'chp sm ' + (f.nivel === 'Acompanhar de perto' ? 'rec' : 'a'), txt: f.nivel })]), el('div', { cls: 'muted', txt: f.turma + ' · ' + f.motivo + ' · desde ' + f.criado.slice(0, 10) + ' · por ' + f.por }), el('div', { cls: 'tb-rec', txt: f.resumo })]));
        cx.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:12px', txt: 'Registros' }));
        if (!d.registros.length) cx.appendChild(el('div', { cls: 'muted', txt: 'Ainda não há registros.' }));
        d.registros.slice().reverse().forEach(function (r) { cx.appendChild(el('div', { cls: 'ac-reg' }, [el('small', { txt: r.quando + ' · ' + r.autor }), el('div', { txt: r.texto })])); });
        var ta = el('textarea', { cls: 'fi', rows: '3', maxlength: '600', placeholder: 'Novo registro: conversa, combinado, avanço…' }), mt = el('div', { cls: 'msg' }), ad = btnIco('check', 'Adicionar registro', 'prim big'), en = el('button', { cls: 'sec', txt: f.status === 'ATIVO' ? 'Encerrar acompanhamento' : 'Reabrir acompanhamento', style: 'margin-top:10px' });
        cx.appendChild(ta); cx.appendChild(mt); cx.appendChild(ad); cx.appendChild(en);
        ad.onclick = function () { if (!ta.value.trim()) { alerta(mt, 'Escreva o registro.', ta); return; } ad.disabled = true; chamada('acompregistrar', { id: id, texto: ta.value.trim() }).then(function (r) { ad.disabled = false; if (!r) return; if (!r.ok) { alerta(mt, r.msg); return; } toast('Registro salvo'); ficha(id, st, turma); }).catch(function (e) { ad.disabled = false; alerta(mt, erroTxt(e)); }); };
        en.onclick = function () { chamada('acompstatus', { id: id, status: f.status === 'ATIVO' ? 'ENCERRADO' : 'ATIVO' }).then(function (r) { if (!r) return; if (!r.ok) { alerta(mt, r.msg); return; } toast(r.status === 'ATIVO' ? 'Reaberto' : 'Encerrado'); lista(st, turma); }); };
      }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
    }
    trava('');
  }

  // ---- v19: autorizações de passeio: o professor guarda o documento assinado, marca "Recebi" e depois "Embarcou"
  // ---------- v20: leitura de QR pela camera (autorizacao recebida / embarque) ----------
  function telaAutScan(modo, volta) {
    var emb = modo === 'embarque', sh = janelaCheia(emb ? 'Embarque por QR' : 'Receber autorização por QR'), stream = null, timer = null, ocupado = false, vistos = {}, n = 0;
    var video = el('video', { playsinline: '', muted: '', autoplay: '', style: 'width:100%;border-radius:12px;background:#000;max-height:46vh;object-fit:cover' }), cv = document.createElement('canvas');
    var ban = el('div', { cls: 'evbn', txt: emb ? 'Aponte a câmera para o QR da autorização do aluno. Só embarca quem tem a autorização recebida (maiores de idade embarcam direto).' : 'Aponte a câmera para o QR da autorização assinada que o aluno entregou. O sistema confere e marca “Recebida” sozinho.' });
    var res = el('div', { cls: 'au-scan-r', txt: 'Abrindo a câmera…' }), cnt = el('div', { cls: 'muted', txt: 'Lidos nesta sessão: 0' }), lista = el('div', { cls: 'au-list' });
    var bFim = el('button', { cls: 'prim', txt: 'Concluir' }), bMan = el('button', { cls: 'sec', txt: 'Digitar o número' });
    function para() { try { if (timer) clearInterval(timer); } catch (e) { } timer = null; if (stream) { try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { } stream = null; } }
    function mostra(r, cod) {
      res.className = 'au-scan-r ' + (r.ok ? (r.ja ? 'a' : 'ok') : 'er'); res.textContent = '';
      res.appendChild(el('b', { txt: (r.nome || 'QR') + (r.turma ? ' · ' + r.turma : '') })); res.appendChild(el('small', { txt: r.msg || '' }));
      som(r.ok && !r.ja ? 'sucesso' : (r.ok ? 'unlock' : 'erro')); if (navigator.vibrate) try { navigator.vibrate(r.ok ? 60 : [80, 60, 80]); } catch (e) { }
      if (r.ok && !r.ja) { n++; cnt.textContent = 'Lidos nesta sessão: ' + n; }
      lista.insertBefore(el('div', { cls: 'au-row' }, [el('div', { cls: 'au-n' }, [el('b', { txt: r.nome || cod }), el('small', { txt: r.msg || '' })]), el('span', { cls: 'chp sm ' + (r.ok ? (r.ja ? 'a' : 'ok') : 'er'), txt: r.ok ? (r.ja ? 'já' : '✔') : '✖' })]), lista.firstChild);
    }
    function envia(cod) {
      if (vistos[cod] && Date.now() - vistos[cod] < 5000) return; vistos[cod] = Date.now(); ocupado = true;
      api('autescanear', { codigo: cod, modo: emb ? 'embarque' : 'receber' }).then(function (r) { mostra(r, cod); }).catch(function (e) { mostra({ ok: false, msg: erroTxt(e) }, cod); }).then(function () { setTimeout(function () { ocupado = false; }, 700); });
    }
    var det = null; try { if ('BarcodeDetector' in window) det = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { det = null; }
    function passo() {
      if (ocupado || !video.videoWidth) return;
      function viaJs() { var w = Math.min(640, video.videoWidth), h = Math.round(w * video.videoHeight / video.videoWidth); cv.width = w; cv.height = h; var c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(video, 0, 0, w, h); try { var q = window.jsQR && window.jsQR(c.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' }); if (q && q.data) envia(q.data); } catch (e) { } }
      if (det) { ocupado = true; det.detect(video).then(function (a) { ocupado = false; if (a && a[0] && a[0].rawValue) envia(a[0].rawValue); else viaJs(); }).catch(function () { ocupado = false; det = null; }); } else viaJs();
    }
    bMan.onclick = function () { var v = prompt('Número da autorização (ex.: AUT-2026-0001):'); if (v && /^[A-Za-z]{3}-[\w-]+$/.test(v.trim())) envia('CEMPFB-AUT:' + v.trim().toUpperCase()); };
    bFim.onclick = function () { para(); var f = sh.querySelector('.fechar'); if (f) f.click(); if (volta) volta(); };
    [ban, video, res, cnt, el('div', { cls: 'au-scan-b' }, [bMan, bFim]), lista].forEach(function (x) { sh.appendChild(x); });
    som('unlock');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { res.textContent = 'Este navegador não abre a câmera. Use “Digitar o número”.'; return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }).then(function (s) { stream = s; video.srcObject = s; return video.play(); }).then(function () { res.textContent = 'Câmera aberta. Aguardando QR…'; timer = setInterval(passo, 250); }).catch(function () { res.textContent = 'Não consegui abrir a câmera. Permita o acesso na barra do navegador ou use “Digitar o número”.'; });
    var obs = new MutationObserver(function () { if (!document.body.contains(sh)) { para(); obs.disconnect(); } }); obs.observe(document.body, { childList: true, subtree: true });
  }
  // ---------- v20: datas de nascimento (maioridade) ----------
  function telaNascimentos() {
    var sh = janela('Datas de nascimento'), mt = el('div', { cls: 'msg' }), ta = el('textarea', { rows: '8', placeholder: 'Uma linha por aluno: matrícula;data\nEx.:\n2025001;15/03/2008\n2025002;02/11/2009' }), go = el('button', { cls: 'prim', txt: 'Salvar datas' }), info = el('div', { cls: 'muted', txt: 'Carregando…' });
    sh.appendChild(el('div', { cls: 'evbn', txt: 'Só estudantes menores de 18 anos precisam da autorização do responsável. Sem a data cadastrada, o aluno é tratado como menor (mais seguro). Cole aqui as datas quando tiver a lista; a regra passa a valer sozinha.' })); sh.appendChild(info); sh.appendChild(ta); sh.appendChild(go); sh.appendChild(mt);
    api('nascresumo').then(function (d) { info.textContent = d.com + ' de ' + d.total + ' alunos com data cadastrada · maioridade: ' + d.maioridade + ' anos'; }).catch(function (e) { info.textContent = erroTxt(e); });
    go.onclick = function () { go.disabled = true; api('nascsalvar', { linhas: ta.value }).then(function (r) { go.disabled = false; if (!r.ok) { alerta(mt, r.msg); return; } mt.className = 'okmsg'; mt.textContent = '✔ ' + r.salvos + ' data(s) salva(s)' + (r.ignoradas ? ' · ' + r.ignoradas + ' linha(s) ignorada(s)' : '') + '.'; ta.value = ''; }).catch(function (e) { go.disabled = false; alerta(mt, erroTxt(e)); }); };
  }

  // ---------- v21: visao da turma + calendario ----------
  function dataBr(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : iso; }
  function diaSem(iso) { var p = String(iso).split('-'), d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); return ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d.getDay()]; }
  var CAL_COR = { Prova: '#C62828', Trabalho: '#1E88E5', Entrega: '#0F766E', Outro: '#475569' };
  function calItem(x, aoExcluir) {
    var ac = el('div', { cls: 'cal-ac' }, [el('span', { cls: 'tpc', style: 'background:' + (CAL_COR[x.tipo] || '#555'), txt: x.tipo })]);
    if (x.avisoDia) ac.appendChild(el('span', { cls: 'cal-av', txt: '⚠ dia cheio' })); else if (x.cargaSem) ac.appendChild(el('span', { cls: 'cal-av', txt: '⚠ semana cheia' }));
    if (x.meu && aoExcluir) { var b = el('button', { cls: 'sec', txt: 'Excluir' }); b.onclick = function () { aoExcluir(x); }; ac.appendChild(b); }
    return el('div', { cls: 'au-row cal-row' }, [el('span', { cls: 'cal-d' }, [el('b', { txt: dataBr(x.data) }), el('small', { txt: diaSem(x.data) })]),
      el('div', { cls: 'au-n' }, [el('b', { txt: x.titulo }), el('small', { txt: x.comp + (x.prof ? ' · ' + x.prof : '') }), ac])]);
  }
  function telaTurma() {
    var sh = janelaCheia('Visão da turma'), cx = el('div'); sh.appendChild(cx); cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
    var aba = 'equipe', turma = '';
    function carrega() {
      Promise.all([api('turmaequipe', { turma: turma }), api('calendariolista', { turma: turma })]).then(function (rs) { desenha(rs[0], rs[1]); }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
    }
    function desenha(d, c) {
      turma = d.turma; cx.textContent = '';
      if (!d.turmas.length) { cx.appendChild(el('div', { cls: 'muted', style: 'padding:12px', txt: 'Seu nome ainda não está ligado a nenhuma turma no horário. Peça à gestão para ligar a sua abreviação.' })); return; }
      var ts = selectOf(d.turmas.map(function (t) { return [t, 'Turma ' + t]; }), d.turma); ts.onchange = function () { turma = ts.value; carrega(); };
      cx.appendChild(ts); cx.appendChild(seg([['equipe', 'Equipe'], ['cal', 'Calendário']], aba, function (v) { aba = v; desenha(d, c); }));
      var box = el('div', { style: 'margin-top:10px' }); cx.appendChild(box);
      if (aba === 'cal') { calProf(box, c); return; }
      box.appendChild(el('div', { cls: 'tm-centro' }, [el('small', { txt: 'TURMA' }), el('b', { txt: d.turma }), el('em', { txt: d.total.profs + ' professores · ' + d.total.aulas + ' aulas por semana' })]));
      var tr = el('div', { cls: 'tm-ramos' });
      d.ramos.forEach(function (r) {
        var chips = [el('span', { cls: 'tm-c', txt: r.aulas + (r.aulas === 1 ? ' aula' : ' aulas') + '/sem' })];
        chips.push(el('span', { cls: 'tm-c', txt: r.trab + ' trabalho(s)' + (r.aAvaliar ? ' · ' + r.aAvaliar + ' a avaliar' : '') }));
        if (r.prox) chips.push(el('span', { cls: 'tm-c a', txt: r.prox + ' no calendário (14 dias)' }));
        if (!d.acomp.travado && r.acomp) chips.push(el('span', { cls: 'tm-c r', txt: r.acomp + ' em acompanhamento' }));
        var card = el('div', { cls: 'tm-ramo' }, [el('b', { txt: r.comp }), el('small', { txt: r.prof || 'Professor não ligado ao horário' }), el('div', { cls: 'tm-cs' }, chips)]);
        var prox = c.itens.filter(function (x) { return x.comp === r.comp; }).slice(0, 3);
        if (prox.length) card.appendChild(el('div', { cls: 'tm-px' }, prox.map(function (x) { return el('div', { txt: dataBr(x.data) + ' · ' + x.tipo + ': ' + x.titulo }); })));
        tr.appendChild(card);
      });
      box.appendChild(tr);
      if (d.acomp.travado) box.appendChild(el('div', { cls: 'evbn', style: 'margin-top:10px', txt: 'Acompanhamento e sinal convergente aparecem aqui depois que você digitar a sua senha em “Alunos em acompanhamento”.' }));
      else {
        var cv = d.acomp.convergente;
        box.appendChild(el('div', { cls: 'tm-conv' }, [el('b', { txt: 'Sinal convergente' }), el('small', { txt: cv.length ? 'Alunos citados por 2 ou mais professores da turma' : 'Nenhum aluno citado por mais de um professor.' })].concat(cv.map(function (x) { return el('div', { cls: 'tm-cv' }, [el('b', { txt: x.nome }), el('small', { txt: x.motivo + ' · ' + x.autores + ' professores' })]); }))));
      }
    }
    function calProf(box, c) {
      var form = el('div', { cls: 'au-list', style: 'padding:10px' }), msg = el('div', { cls: 'msg' });
      var tp = selectOf(c.tipos.map(function (t) { return [t, t]; }), c.tipos[0]), cp = selectOf(c.comps.map(function (x) { return [x, x]; }), c.comps[0] || ''), dt = el('input', { type: 'date', cls: 'fi' }), tt = el('input', { cls: 'fi', placeholder: 'Título curto (ex.: Prova do capítulo 3)', maxlength: '80' }), go = el('button', { cls: 'prim', txt: 'Marcar no calendário' });
      form.appendChild(el('b', { txt: 'Nova marcação' })); [tp, cp, dt, tt, go, msg].forEach(function (x) { form.appendChild(x); }); box.appendChild(form);
      go.onclick = function () { go.disabled = true; api('calendariosalvar', { turma: c.turma, comp: cp.value, tipo: tp.value, data: dt.value, titulo: tt.value }).then(function (r) { go.disabled = false; if (!r.ok) { alerta(msg, r.msg); return; } toast(r.avisoDia ? 'Salvo. Atenção: ' + r.avisoDia + ' atividades neste dia.' : (r.cargaSem ? 'Salvo. A semana já tem ' + r.cargaSem + ' atividades.' : 'Salvo')); carrega(); }).catch(function (e) { go.disabled = false; alerta(msg, erroTxt(e)); }); };
      var lista = el('div', { cls: 'au-list', style: 'margin-top:10px' });
      if (!c.itens.length) lista.appendChild(el('div', { cls: 'muted', style: 'padding:12px', txt: 'Nada marcado para esta turma.' }));
      c.itens.forEach(function (x) { lista.appendChild(calItem(x, function (it) { alerta(msg, ''); api('calendarioexcluir', { id: it.id }).then(function () { carrega(); }).catch(function (e) { alerta(msg, erroTxt(e)); }); })); });
      box.appendChild(lista);
    }
    carrega();
  }

  // ---------- v22: material do trabalho (aluno) ----------
  function brl(n) { return 'R$ ' + (Math.round(n * 100) / 100).toFixed(2).replace('.', ','); }
  function telaMaterial() {
    var sh = janelaCheia('Material do trabalho'), cx = el('div'); sh.appendChild(cx); cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
    function lista() {
      api('materiallista').then(function (d) {
        cx.textContent = '';
        cx.appendChild(el('div', { cls: 'muted', style: 'margin-bottom:8px', txt: 'Anote o que precisa para cada trabalho, quanto custa e divida o valor com o grupo.' }));
        var novo = el('button', { cls: 'prim', txt: '+ Nova lista de material' }); novo.onclick = function () { editor(d, null); }; cx.appendChild(novo);
        var cp = el('button', { cls: 'sec', style: 'margin-top:8px;width:100%', txt: '▣ Copiar a lista de um colega (ler QR)' }); cp.onclick = function () { copiarQR(d); }; cx.appendChild(cp);
        if (!d.listas.length) cx.appendChild(el('div', { cls: 'muted', style: 'padding:16px', txt: 'Você ainda não tem nenhuma lista.' }));
        if (d.convites.length) cx.appendChild(el('div', { cls: 'mt-sec', txt: 'CONVITES DE COLEGAS' }));
        d.convites.forEach(function (g) {
          var ac = el('button', { cls: 'prim', txt: 'Entrar no grupo' }), re = el('button', { cls: 'sec', txt: 'Agora não' });
          ac.onclick = function () { api('materialresponder', { id: g.id, aceitar: 'SIM' }).then(lista).catch(function (e) { toast(erroTxt(e)); }); };
          re.onclick = function () { api('materialresponder', { id: g.id, aceitar: 'NAO' }).then(lista).catch(function (e) { toast(erroTxt(e)); }); };
          cx.appendChild(el('div', { cls: 'mt-card mt-conv' }, [el('b', { txt: g.titulo }), el('small', { txt: g.dono + ' convidou você · ' + g.comp }), el('small', { txt: 'Total ' + brl(g.total) + ' · ' + g.pessoas + ' pessoas' }), el('div', { cls: 'mt-ac' }, [ac, re])]));
        });
        if (d.grupos.length) cx.appendChild(el('div', { cls: 'mt-sec', txt: 'GRUPOS DE QUE PARTICIPO' }));
        d.grupos.forEach(function (g) {
          var c = el('button', { cls: 'mt-card' }, [el('b', { txt: g.titulo }), el('small', { txt: g.comp + ' · de ' + g.dono }), el('span', { cls: 'mt-v', txt: brl(g.cada) }), el('small', { txt: g.euPaguei ? 'Você já pagou' : 'Sua parte' })]);
          c.onclick = function () { grupoVer(d, g, lista); }; cx.appendChild(c);
        });
        var pp = pmPend(); if (pp) { pmLimpa(); var pre0 = matParse('?pm=' + pp); if (pre0 && pre0.itens.length) setTimeout(function () { toast('Lista de um colega recebida. Ajuste e salve.'); editor(d, null, pre0); }, 300); }
        if (d.listas.length) cx.appendChild(el('div', { cls: 'mt-sec', txt: 'MINHAS LISTAS' }));
        d.listas.forEach(function (l) {
          var c = el('button', { cls: 'mt-card' }, [el('b', { txt: l.titulo }), el('small', { txt: (l.grupoNome ? l.grupoNome + ' · ' : '') + l.comp + ' · ' + l.itens.length + ' material(is)' + (l.membros.length ? ' · grupo de ' + l.pessoas : '') }), el('span', { cls: 'mt-v', txt: brl(l.total) }), el('small', { txt: l.pagantes + ' pagam: ' + brl(l.cada) + ' cada' })]);
          c.onclick = function () { editor(d, l); }; cx.appendChild(c);
        });
      }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
    }

    // ---- v24.1: relacao do material, QR (abre o app), PDF com 2 QR, copia, edicao do grupo, "paguei" ----
    function b64e(t) { return btoa(unescape(encodeURIComponent(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
    function b64d(t) { t = String(t).replace(/-/g, '+').replace(/_/g, '/'); while (t.length % 4) t += '='; return decodeURIComponent(escape(atob(t))); }
    function matQrUrl(l) { return location.origin + location.pathname.replace(/[^\/]*$/, '') + '?pm=' + b64e(JSON.stringify({ t: l.titulo, c: l.comp, g: l.grupoNome || '', p: l.profNome || '', i: l.itens.map(function (i) { return [i.nome, i.tenho ? 1 : 0, i.tenho ? 0 : Number(i.valor) || 0, i.qtd || 1]; }) })); }
    function qrImg(txt, cel) { var q = qrcode(0, 'M'); q.addData(txt); q.make(); return q.createDataURL(cel || 6, 2); }
    function matParse(v) {
      v = String(v || ''); var j = null;
      try { if (v.indexOf('PMAT1') === 0) j = JSON.parse(v.slice(5)); else { var m = /[?&]pm=([A-Za-z0-9_-]+)/.exec(v); if (m) j = JSON.parse(b64d(m[1])); } } catch (e) { return null; }
      if (!j || !j.i) return null;
      return { titulo: String(j.t || '').slice(0, 80), comp: String(j.c || ''), prof: String(j.p || ''), itens: j.i.slice(0, 20).map(function (x) { return { nome: String(x[0] || '').slice(0, 40), tenho: false, valor: x[2] ? Number(x[2]).toFixed(2).replace('.', ',') : '', qtd: Math.max(1, Math.min(99, Number(x[3]) || 1)) }; }).filter(function (x) { return x.nome; }) };
    }
    function pixMat(l) { return l.pixChave ? pixPayload({ pixChave: l.pixChave, pixNome: l.dono || 'GRUPO', pixCidade: 'BALSAS' }, l.cada) : ''; }
    function totQtd(l) { return l.itens.reduce(function (m, i) { return m + (Number(i.qtd) || 1); }, 0); }
    function relacao(l) {
      var sh = janelaCheia('Relação do material'), box = el('div', { cls: 'mt-rel' }); sh.appendChild(box);
      var comprar = l.itens.filter(function (i) { return !i.tenho; }).length;
      function bloco(rot, val) { box.appendChild(el('div', { cls: 'mt-bl' }, [el('small', { txt: rot }), el('div', { cls: 'v', txt: val })])); }
      if (l.grupoNome) bloco('EQUIPE / GRUPO', l.grupoNome);
      bloco('TRABALHO', l.titulo); bloco('DISCIPLINA', l.comp); if (l.profNome) bloco('PROFESSOR', l.profNome);
      var t = el('table', { cls: 'mt-tb' }); t.appendChild(el('tr', {}, [el('th', { txt: '#' }), el('th', { txt: 'Material' }), el('th', { cls: 'c', txt: 'Qtd' }), el('th', { cls: 'r', txt: 'Valor' })]));
      l.itens.forEach(function (i, k) { t.appendChild(el('tr', { cls: i.tenho ? 'tem' : '' }, [el('td', { txt: String(k + 1) }), el('td', { txt: i.nome + (i.tenho ? ' (já tenho)' : '') }), el('td', { cls: 'c', txt: String(i.qtd || 1) }), el('td', { cls: 'r', txt: i.tenho ? '-' : brl(i.valor) })])); });
      t.appendChild(el('tr', { cls: 'sum' }, [el('td', { txt: '' }), el('td', { txt: l.itens.length + ' item(ns) · ' + comprar + ' a comprar' }), el('td', { cls: 'c', txt: String(totQtd(l)) }), el('td', { cls: 'r', txt: brl(l.total) })]));
      box.appendChild(t);
      box.appendChild(el('div', { cls: 'mt-each' }, [el('span', { txt: 'Total a comprar: ' }), el('b', { txt: brl(l.total) }), el('small', { txt: l.pessoas + ' pessoa(s) no grupo · ' + l.pagantes + ' paga(m) · cada um que paga: ' + brl(l.cada) })]));
      var qs = el('div', { cls: 'mt-qs' });
      qs.appendChild(el('div', { cls: 'mt-qb' }, [el('img', { cls: 'mt-qr', alt: 'QR da lista', src: qrImg(matQrUrl(l), 5) }), el('b', { txt: 'COPIAR A LISTA' }), el('small', { txt: 'O colega aponta a câmera do celular e o app abre a cópia.' })]));
      var px = pixMat(l);
      if (px) qs.appendChild(el('div', { cls: 'mt-qb' }, [el('img', { cls: 'mt-qr', alt: 'QR Pix', src: qrImg(px, 4) }), el('b', { txt: 'PIX · ' + brl(l.cada) }), el('small', { txt: 'Sua parte, para ' + (l.dono || 'quem compra') + '.' })]));
      box.appendChild(qs);
      var msg = el('div', { cls: 'okmsg' }), bar = el('div', { cls: 'acoes' }); box.appendChild(bar); box.appendChild(msg);
      bar.appendChild(botaoCor('⬇ Salvar PDF', '#C62828', function () { pdfRelacao(l, msg, 'salvar'); }));
      bar.appendChild(botaoCor('Abrir PDF', '#0B1F4B', function () { pdfRelacao(l, msg, 'abrir'); }));
      if (navigator.canShare) bar.appendChild(botaoCor('📤 Compartilhar PDF', '#1E88E5', function () { pdfRelacao(l, msg, 'enviar'); }));
    }
    function pdfRelacao(l, msg, modo) {
      DocGen.lib().then(function () {
        var J = window.jspdf.jsPDF, doc = new J({ orientation: 'portrait', unit: 'mm', format: 'a4' }), W = 210, M = 14, y = 0;
        function topo() { doc.setFillColor(11, 31, 75); doc.rect(0, 0, W, 20, 'F'); doc.setFillColor(255, 212, 31); doc.rect(0, 20, W, 1.4, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('CENTRO EDUCA MAIS PADRE FÁBIO BERTAGNOLLI', M, 9); doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.text('Relação de material do trabalho', M, 15); doc.setTextColor(0, 0, 0); }
        topo(); y = 28;
        if (l.grupoNome) { doc.setFillColor(255, 248, 214); doc.setDrawColor(255, 212, 31); doc.setLineWidth(0.8); doc.roundedRect(M, y, W - 2 * M, 17, 2, 2, 'FD'); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(90, 100, 120); doc.text('EQUIPE / GRUPO', M + 4, y + 5); doc.setFontSize(20); doc.setTextColor(11, 31, 75); doc.text(String(l.grupoNome).slice(0, 34), M + 4, y + 13.5); doc.setTextColor(0, 0, 0); y += 23; }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(String(l.titulo).slice(0, 60), M, y); y += 6.5; doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(60, 70, 90);
        doc.text('Disciplina: ' + l.comp + (l.profNome ? '   |   Professor(a): ' + l.profNome : ''), M, y); y += 8; doc.setTextColor(0, 0, 0);
        function cab() { doc.setFillColor(11, 31, 75); doc.rect(M, y, W - 2 * M, 7, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('#', M + 3, y + 4.8); doc.text('MATERIAL', M + 12, y + 4.8); doc.text('QTD', M + 118, y + 4.8, { align: 'center' }); doc.text('VALOR', W - M - 3, y + 4.8, { align: 'right' }); doc.setTextColor(0, 0, 0); y += 7; }
        cab(); doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
        l.itens.forEach(function (i, k) {
          if (y > 262) { doc.addPage(); topo(); y = 28; cab(); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); }
          if (k % 2) { doc.setFillColor(243, 246, 252); doc.rect(M, y, W - 2 * M, 7, 'F'); }
          doc.text(String(k + 1), M + 3, y + 4.8); doc.text(String(i.nome).slice(0, 52) + (i.tenho ? ' (já tenho)' : ''), M + 12, y + 4.8); doc.text(String(i.qtd || 1), M + 118, y + 4.8, { align: 'center' }); doc.text(i.tenho ? '-' : brl(i.valor), W - M - 3, y + 4.8, { align: 'right' }); y += 7;
        });
        var comprar = l.itens.filter(function (i) { return !i.tenho; }).length;
        doc.setDrawColor(11, 31, 75); doc.setLineWidth(0.4); doc.line(M, y, W - M, y); y += 6; doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
        doc.text('Itens: ' + l.itens.length + '  |  Quantidade total: ' + totQtd(l) + '  |  A comprar: ' + comprar, M, y); doc.setFontSize(13); doc.text('TOTAL ' + brl(l.total), W - M, y, { align: 'right' }); y += 8;
        doc.setFillColor(255, 248, 214); doc.setDrawColor(244, 220, 122); doc.setLineWidth(0.3); doc.rect(M, y, W - 2 * M, 14, 'FD'); doc.setFontSize(10); doc.setFont('helvetica', 'normal'); doc.text(l.pessoas + ' pessoa(s) no grupo  |  ' + l.pagantes + ' paga(m)', M + 4, y + 6); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text('Cada um que paga: ' + brl(l.cada), M + 4, y + 11.5); y += 20;
        var q = 58; if (y + q + 16 > 285) { doc.addPage(); topo(); y = 30; }
        function bloco(x, url, tit, sub) { doc.addImage(qrImg(url, 8), 'PNG', x, y, q, q); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(11, 31, 75); doc.text(tit, x + q / 2, y + q + 5, { align: 'center' }); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(90, 100, 120); doc.text(sub, x + q / 2, y + q + 9.5, { align: 'center', maxWidth: q + 8 }); doc.setTextColor(0, 0, 0); }
        var px = pixMat(l);
        bloco(px ? M + 6 : (W - q) / 2, matQrUrl(l), 'COPIAR A LISTA', 'Aponte a câmera do celular');
        if (px) bloco(W - M - q - 6, px, 'PIX · ' + brl(l.cada), 'Sua parte, para ' + (l.dono || 'quem compra'));
        var nome = nomeSeguro('Material_' + (l.grupoNome || l.titulo)) + '.pdf', blob = doc.output('blob');
        if (modo === 'abrir') window.open(URL.createObjectURL(blob), '_blank');
        else if (modo === 'enviar') { var f = new File([blob], nome, { type: 'application/pdf' }); navigator.share({ files: [f], title: 'Material: ' + l.titulo }).catch(function () { }); }
        else { baixar(blob, nome); msg.textContent = '✔ PDF salvo em Downloads: ' + nome; }
      }).catch(function (e) { msg.textContent = 'Não consegui gerar o PDF. ' + (e && e.message ? e.message : ''); });
    }
    function copiarQR(d) {
      var sh = janelaCheia('Copiar lista de um colega'), res = el('div', { cls: 'msg' }), feito = false;
      sh.appendChild(el('div', { cls: 'muted', txt: 'Aponte a câmera para o QR da relação de material do colega. Você recebe uma cópia para ajustar à sua realidade.' }));
      var ctl = leitor(function (v) {
        if (feito) return; var pre = matParse(v);
        if (!pre || !pre.itens.length) { res.textContent = 'Esse QR não é de uma lista de material.'; return; }
        feito = true; pararCam(); var fx = sh.querySelector('.fechar'); if (fx) fx.click(); toast('Lista copiada. Ajuste e salve.');
        setTimeout(function () { editor(d, null, pre); }, 350);
      }, function (t, s2) { res.textContent = t + '. ' + s2; });
      ctl.forEach(function (x) { sh.appendChild(x); }); sh.appendChild(res); var fx0 = sh.querySelector('.fechar'); if (fx0) fx0.addEventListener('click', function () { pararCam(); });
    }
    function grupoVer(d, g, volta) {
      var sh = janelaCheia(g.titulo), box = el('div'); sh.appendChild(box);
      function fecha() { var fx = sh.querySelector('.fechar'); if (fx) fx.click(); }
      box.appendChild(el('div', { cls: 'mt-bl' }, [el('small', { txt: g.grupoNome ? 'EQUIPE / GRUPO' : 'LISTA DE ' + String(g.dono).toUpperCase() }), el('div', { cls: 'v', txt: g.grupoNome || g.titulo })]));
      box.appendChild(el('div', { cls: 'muted', txt: g.comp + (g.profNome ? ' · ' + g.profNome : '') + ' · lista de ' + g.dono }));
      g.itens.forEach(function (i) { box.appendChild(el('div', { cls: 'mt-it' }, [el('b', { txt: i.nome + (i.qtd > 1 ? ' ×' + i.qtd : '') }), el('small', { style: 'display:block;color:#64748b', txt: (i.tenho ? 'já resolvido' : brl(i.valor)) + (i.resp ? ' · quem leva: ' + i.resp : '') })])); });
      box.appendChild(el('div', { cls: 'mt-tot' }, [el('small', { txt: 'TOTAL · ' + g.pessoas + ' PESSOAS' }), el('div', { cls: 'v', txt: brl(g.total) })]));
      box.appendChild(el('div', { cls: 'mt-each' }, [el('span', { txt: 'Sua parte: ' }), el('b', { txt: brl(g.cada) }), el('small', { txt: g.euPaguei ? 'O dono da lista confirmou o seu pagamento.' : g.euInformei ? 'Você avisou que pagou. Falta o dono confirmar.' : 'Pague a sua parte a quem está comprando.' })]));
      var ac = el('div', { cls: 'mt-ac' });
      if (!g.euPaguei) { var pg = el('button', { cls: 'prim', txt: g.euInformei ? 'Desfazer aviso de pagamento' : '✔ Já paguei minha parte' }); pg.onclick = function () { api('materialpaguei', { id: g.id, desfazer: g.euInformei ? 'SIM' : 'NAO' }).then(function () { fecha(); volta(); }).catch(function (e) { toast(erroTxt(e)); }); }; ac.appendChild(pg); }
      var px = pixMat(g); if (px) { var bx = el('button', { cls: 'sec', txt: 'Pix copia e cola' }); bx.onclick = function () { copiar(px, 'Pix copia e cola copiado'); }; ac.appendChild(bx); }
      var br = el('button', { cls: 'sec', txt: 'Relação (tela, PDF e QR)' }); br.onclick = function () { relacao(g); }; ac.appendChild(br);
      if (g.euEdito) { var be = el('button', { cls: 'sec', txt: '✎ Editar a lista (permitido pelo dono)' }); be.onclick = function () { fecha(); setTimeout(function () { editor(d, g); }, 350); }; ac.appendChild(be); }
      box.appendChild(ac);
      box.appendChild(el('div', { cls: 'mt-sec', txt: 'GRUPO' }));
      box.appendChild(el('div', { cls: 'mt-pp' }, [el('b', { txt: g.dono }), el('small', { txt: 'dono da lista' })]));
      g.membros.forEach(function (m) { box.appendChild(el('div', { cls: 'mt-pp' + (m.status === 'FORA' ? ' off' : '') }, [el('b', { txt: m.nome }), el('small', { txt: m.status === 'FORA' ? 'fora do rateio' : m.status === 'CONVIDADO' ? 'convite enviado' : (m.pago ? 'pagou' : m.informou ? 'avisou que pagou' : 'falta pagar') })])); });
      var sai = el('button', { cls: 'sec', style: 'margin-top:10px', txt: 'Sair deste grupo' }); sai.onclick = function () { api('materialsair', { id: g.id }).then(function () { fecha(); volta(); }).catch(function (e) { toast(erroTxt(e)); }); }; box.appendChild(sai);
    }
    function editor(d, l, pre) {
      var membro = !!(l && l.souDono === false), ed = janelaCheia(l ? (membro ? 'Editar lista do grupo' : 'Editar lista') : (pre ? 'Lista copiada' : 'Nova lista')), box = el('div', { cls: 'mt-ed' }); ed.appendChild(box);
      var base = l ? l.itens : (pre ? pre.itens : []);
      var itens = base.length ? base.map(function (i) { return { nome: i.nome, tenho: !!i.tenho, valor: (typeof i.valor === 'number' ? (i.valor > 0 ? i.valor.toFixed(2).replace('.', ',') : '') : i.valor), qtd: i.qtd || 1, resp: i.resp }; }) : [{ nome: '', tenho: false, valor: '', qtd: 1 }];
      var pessoas = l ? l.pessoas : 1, pagantes = l ? l.pagantes : 1, grp = !!(l && l.membros && l.membros.length);
      box.appendChild(el('div', { cls: 'mt-hd' }, [el('small', { txt: 'TRABALHO ESCOLAR' }), el('b', { txt: membro ? 'Lista do grupo' : 'O que eu preciso' })]));
      var comp = selectOf(d.comps.map(function (x) { return [x, x]; }), l ? l.comp : ((pre && d.comps.indexOf(pre.comp) >= 0) ? pre.comp : (d.comps[0] || '')));
      var tit = el('input', { cls: 'fi', placeholder: 'Nome do trabalho (ex.: Cartaz da campanha)', maxlength: '80', value: l ? l.titulo : (pre ? pre.titulo : '') }), gnome = el('input', { cls: 'fi', placeholder: 'Nome do grupo (crie o seu: ex.: Os Criativos)', maxlength: '40', value: l ? (l.grupoNome || '') : '' });
      // professor da disciplina: vem do horario; "Outro" para demanda diferente
      var profSel = el('select', { cls: 'fi' }), profOut = el('input', { cls: 'fi', placeholder: 'Nome do professor ou da demanda', maxlength: '40' }), profBox = el('div');
      var profIni = l ? (l.profNome || '') : (pre ? (pre.prof || '') : '');
      function profMonta(manter) {
        var nomes = (d.compInfo && d.compInfo[comp.value]) || []; profSel.textContent = '';
        nomes.forEach(function (n) { profSel.appendChild(el('option', { value: n, txt: n })); }); profSel.appendChild(el('option', { value: '__OUTRO__', txt: 'Outro (outra demanda)…' }));
        var alvo = manter || '';
        if (alvo && nomes.indexOf(alvo) >= 0) profSel.value = alvo; else if (alvo) { profSel.value = '__OUTRO__'; profOut.value = alvo; } else profSel.value = nomes.length ? nomes[0] : '__OUTRO__';
        profOut.style.display = profSel.value === '__OUTRO__' ? '' : 'none';
      }
      function profVal() { return profSel.value === '__OUTRO__' ? profOut.value.trim() : profSel.value; }
      profSel.onchange = function () { profOut.style.display = profSel.value === '__OUTRO__' ? '' : 'none'; };
      comp.onchange = function () { profMonta(''); }; profMonta(profIni);
      profBox.appendChild(el('label', { cls: 'mt-lb', txt: 'Professor(a) da disciplina' })); profBox.appendChild(profSel); profBox.appendChild(profOut);
      var lst = el('div'), tot = el('div'), msg = el('div', { cls: 'msg' });
      function soma() { return itens.reduce(function (m, i) { var v = parseFloat(String(i.valor).replace(/\./g, '').replace(',', '.')); return m + (i.tenho || !isFinite(v) ? 0 : v); }, 0); }
      function passo(rot, get, set, min, max, rd) { var a = el('b', { txt: '−' }), b = el('b', { txt: '+' }), n = el('span', { txt: String(get()) }); a.onclick = function () { if (get() > min()) { set(get() - 1); rd(); } }; b.onclick = function () { if (get() < max()) { set(get() + 1); rd(); } }; return el('div', { cls: 'mt-rt' }, [el('span', { txt: rot }), el('div', { cls: 'mt-st' }, [a, n, b])]); }
      function pinta() {
        var t = soma(); tot.textContent = '';
        tot.appendChild(el('div', { cls: 'mt-tot' }, [el('small', { txt: 'TOTAL A COMPRAR' }), el('div', { cls: 'v', txt: brl(t) }),
          (grp || membro) ? el('div', { cls: 'mt-rt' }, [el('span', { txt: 'Grupo: ' + pessoas + ' pessoas · ' + pagantes + ' pagam' })]) : passo('Pessoas no grupo', function () { return pessoas; }, function (v) { pessoas = v; if (pagantes > pessoas) pagantes = pessoas; }, function () { return 1; }, function () { return 10; }, pinta),
          (grp || membro) ? el('span', { txt: '' }) : passo('Quem pode pagar', function () { return pagantes; }, function (v) { pagantes = v; }, function () { return 1; }, function () { return pessoas; }, pinta)]));
        var ng = Math.max(1, pagantes); tot.appendChild(el('div', { cls: 'mt-each' }, [el('span', { txt: 'Cada um que paga: ' }), el('b', { txt: brl(t / ng) }), pessoas !== pagantes ? el('small', { txt: 'Se todos pagassem: ' + brl(t / Math.max(1, pessoas)) + ' cada' }) : el('small', { txt: '' })]));
      }
      function itensUi() {
        lst.textContent = '';
        itens.forEach(function (i, k) {
          var nm = el('input', { cls: 'mt-nmi', placeholder: 'Material (ex.: EVA)', maxlength: '40', value: i.nome }), vl = el('input', { cls: 'mt-val', 'data-nomny': '1', placeholder: '0,00', inputmode: 'decimal', value: i.tenho ? '' : (typeof i.valor === 'number' ? (i.valor > 0 ? i.valor.toFixed(2).replace('.', ',') : '') : String(i.valor || '')) }),
            sub = el('small', { txt: i.tenho ? 'já tenho em casa' : 'comprar' }), tn = el('button', { cls: 'mt-sw' + (i.tenho ? ' on' : ''), txt: i.tenho ? '✓ Tenho' : 'Tenho?' }), rm = el('button', { cls: 'mt-rm', txt: '×', title: 'Tirar' });
          var qa = el('b', { txt: '−' }), qb = el('b', { txt: '+' }), qn = el('span', { txt: String(i.qtd || 1) });
          qa.onclick = function () { if ((i.qtd || 1) > 1) { i.qtd = (i.qtd || 1) - 1; qn.textContent = i.qtd; } }; qb.onclick = function () { if ((i.qtd || 1) < 99) { i.qtd = (i.qtd || 1) + 1; qn.textContent = i.qtd; } };
          nm.oninput = function () { i.nome = nm.value; };
          vl.oninput = function () { i.valor = vl.value; pinta(); };
          vl.onblur = function () { var n = parseFloat(String(vl.value).replace(/\./g, '').replace(',', '.')); if (vl.value !== '' && isFinite(n)) { vl.value = n.toFixed(2).replace('.', ','); i.valor = vl.value; pinta(); } };
          vl.onfocus = function () { try { vl.select(); } catch (e) { } };
          tn.onclick = function () { i.tenho = !i.tenho; if (i.tenho) i.valor = ''; itensUi(); pinta(); };
          rm.onclick = function () { itens.splice(k, 1); if (!itens.length) itens.push({ nome: '', tenho: false, valor: '', qtd: 1 }); itensUi(); pinta(); };
          vl.disabled = !!i.tenho;
          var linha2 = [sub, el('div', { cls: 'mt-qt' }, [el('small', { txt: 'Qtd' }), qa, qn, qb]), rm];
          lst.appendChild(el('div', { cls: 'mt-it2' }, [el('div', { cls: 'mt-r1' }, [el('div', { cls: 'mt-c1' }, [nm]), tn, el('div', { cls: 'mt-pr' }, [el('span', { txt: 'R$' }), vl])]), el('div', { cls: 'mt-r2' }, linha2)]));
        });
      }
      var add = el('button', { cls: 'mt-add', txt: '+ Adicionar material' }); add.onclick = function () { if (itens.length < d.maxItens) { itens.push({ nome: '', tenho: false, valor: '', qtd: 1 }); itensUi(); } };
      var pixIn = el('input', { cls: 'fi', placeholder: 'Chave Pix de quem vai comprar (opcional)', maxlength: '77', value: (l && l.pixChave) || '' }), pixBox = el('div', {}, [el('label', { cls: 'mt-lb', txt: 'Pix para o grupo pagar' }), pixIn, el('small', { cls: 'muted', txt: 'Aparece como QR na relação. Menor de 18 anos: use a chave de um adulto responsável.' })]);
      var go = el('button', { cls: 'mt-save', txt: membro ? 'Salvar alterações da lista' : 'Salvar minha lista' });
      go.onclick = function () { go.disabled = true; api('materialsalvar', { id: l ? l.id : '', comp: comp.value, titulo: tit.value, grupoNome: gnome.value, profNome: profVal(), pixChave: membro ? '' : pixIn.value, itens: itens, pessoas: pessoas, pagantes: pagantes }).then(function (r) { go.disabled = false; if (!r.ok) { alerta(msg, r.msg); return; } toast('Lista salva'); var fx = ed.querySelector('.fechar'); if (fx) fx.click(); lista(); }).catch(function (e) { go.disabled = false; alerta(msg, erroTxt(e)); }); };
      [comp, tit, gnome, profBox, lst, add, tot].forEach(function (x) { box.appendChild(x); });
      if (!membro) box.appendChild(pixBox);
      box.appendChild(msg); box.appendChild(el('div', { cls: 'mt-bar' }, [go]));
      if (l) { var rl = el('button', { cls: 'sec', style: 'margin-top:8px;width:100%', txt: 'Relação do material (tela, PDF e QR)' }); rl.onclick = function () { relacao(l); }; box.appendChild(rl); }
      if (l && !membro) { var ex = el('button', { cls: 'sec', style: 'margin-top:8px;width:100%', txt: 'Excluir esta lista' }); ex.onclick = function () { api('materialexcluir', { id: l.id }).then(function () { var fx = ed.querySelector('.fechar'); if (fx) fx.click(); lista(); }).catch(function (e) { alerta(msg, erroTxt(e)); }); }; box.appendChild(ex); }
      if (l && !membro) {
        var gb = el('div', { cls: 'mt-grp' }); box.appendChild(gb);
        var recarrega = function () { api('materiallista').then(function (nd) { var nl = nd.listas.filter(function (z) { return z.id === l.id; })[0]; var fx = ed.querySelector('.fechar'); if (fx) fx.click(); lista(); if (nl) setTimeout(function () { editor(nd, nl); }, 400); }).catch(function (e) { alerta(msg, erroTxt(e)); }); };
        gb.appendChild(el('div', { cls: 'mt-sec', txt: 'GRUPO' }));
        if (!l.membros.length) gb.appendChild(el('div', { cls: 'muted', txt: 'Divida com colegas da turma: eles veem a lista, a parte de cada um e quem já pagou. Você decide quem pode editar a lista.' }));
        var ativos = l.membros.filter(function (m) { return m.status === 'ACEITO' || m.status === 'FORA'; });
        if (ativos.length) { var todos = ativos.every(function (m) { return m.edita; }), bt0 = el('button', { cls: 'sec', style: 'width:100%;margin-bottom:6px', txt: todos ? 'Tirar a edição de todos' : '✎ Deixar todos editarem a lista' }); bt0.onclick = function () { api('materialmarcar', { id: l.id, acao: todos ? 'SEMEDITATODOS' : 'EDITATODOS' }).then(recarrega).catch(function (e) { alerta(msg, erroTxt(e)); }); }; gb.appendChild(bt0); }
        l.membros.forEach(function (m) {
          var linha = el('div', { cls: 'mt-pp' + (m.status === 'FORA' ? ' off' : '') }, [el('b', { txt: m.nome }), el('small', { txt: m.status === 'CONVIDADO' ? 'convite enviado' : m.status === 'FORA' ? 'fora do rateio' : (m.pago ? 'pagou' : m.informou ? 'avisou que pagou: confirme' : 'falta pagar') + (m.edita ? ' · pode editar' : '') })]);
          var ac = el('div', { cls: 'mt-ac' });
          function bt(t, acao) { var b = el('button', { cls: 'sec', txt: t }); b.onclick = function () { api('materialmarcar', { id: l.id, mat: m.mat, acao: acao }).then(recarrega).catch(function (e) { alerta(msg, erroTxt(e)); }); }; ac.appendChild(b); }
          if (m.status === 'ACEITO') { bt(m.pago ? 'Desmarcar pago' : (m.informou ? 'Confirmar pagamento' : 'Marcar pago'), m.pago ? 'NAOPAGOU' : 'PAGOU'); bt('Fora do rateio', 'FORA'); }
          if (m.status === 'FORA') bt('Voltar ao rateio', 'VOLTAR');
          if (m.status === 'ACEITO' || m.status === 'FORA') bt(m.edita ? 'Tirar edição' : 'Pode editar', m.edita ? 'SEMEDITA' : 'EDITA');
          bt('Remover', 'REMOVER'); linha.appendChild(ac); gb.appendChild(linha);
        });
        var conv = el('button', { cls: 'mt-add', txt: '+ Convidar colegas da turma' });
        conv.onclick = function () {
          api('materialcolegas').then(function (r) {
            var ja = {}; l.membros.forEach(function (m) { ja[m.mat] = 1; }); var sel = {}, wrap = el('div');
            r.colegas.filter(function (c) { return !ja[c.mat]; }).forEach(function (c) { var b = el('button', { cls: 'mt-sw', style: 'margin:3px', txt: c.nome }); b.onclick = function () { sel[c.mat] = !sel[c.mat]; b.className = 'mt-sw' + (sel[c.mat] ? ' on' : ''); }; wrap.appendChild(b); });
            var env = el('button', { cls: 'prim', style: 'margin-top:8px', txt: 'Enviar convites' });
            env.onclick = function () { api('materialconvidar', { id: l.id, mats: Object.keys(sel).filter(function (k) { return sel[k]; }) }).then(function (x) { if (!x.ok) { alerta(msg, x.msg); return; } toast(x.convidados + ' convite(s) enviado(s)'); recarrega(); }).catch(function (e) { alerta(msg, erroTxt(e)); }); };
            conv.replaceWith(el('div', {}, [el('div', { cls: 'muted', txt: 'Toque nos colegas e envie:' }), wrap, env]));
          }).catch(function (e) { alerta(msg, erroTxt(e)); });
        };
        gb.appendChild(conv);
      }
      itensUi(); pinta();
    }
    lista();
  }
  // ---------- v20: horario escolar ----------
  /** v47: mudancas de horario (aluno da turma e professores envolvidos) */
  function hrVisto() { try { return Number(localStorage.getItem('hr_visto_' + (S.nome || ''))) || 0; } catch (e) { return 0; } }
  function hrMarca(itens) { var m = 0; itens.forEach(function (x) { if (x.ts > m) m = x.ts; }); try { if (m) localStorage.setItem('hr_visto_' + (S.nome || ''), String(m)); } catch (e) { } }
  function hrNovos(itens) { var v = hrVisto(); return (itens || []).filter(function (x) { return x.ts > v; }); }
  function avisoHorario() {
    api('horariomud').then(function (d) { var n = hrNovos(d.itens); if (!n.length) return; var k = 'hr_av_' + n[0].ts; try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch (e) { } toast(S.perfil === 'aluno' ? 'O horário da sua turma mudou. Veja em Horário da semana.' : 'Houve mudança no seu horário. Veja em Horário.'); }).catch(function () { });
  }
  function horHoje(d) { var i = new Date().getDay(); return (i >= 1 && i <= 5 && d.dias[i - 1]) || d.dias[0]; }
  /** v47: uma cor por sigla (grade colorida) */
  var HOR_COR = { MAT: '#7C3AED', LP: '#2563EB', LI: '#0EA5E9', LE: '#0891B2', LEM: '#0891B2', FIS: '#DC2626', QUI: '#EA580C', BIO: '#16A34A', GEO: '#CA8A04', HIST: '#92400E', SOC: '#B45309', FIL: '#4F46E5', EDF: '#0D9488', ART: '#DB2777', EDG: '#65A30D', PV: '#9333EA', TUT: '#0284C7', EOA: '#0B1F4B', ELETIVA: '#64748B', CIE: '#059669', PROG: '#0F766E', API: '#6D28D9', EMP: '#C2410C', LOGIS: '#1D4ED8' };
  var HOR_EXTRA = ['#BE185D', '#047857', '#B91C1C', '#1E40AF', '#A21CAF', '#0E7490', '#9A3412', '#3F6212'];
  function horCor(c) { c = String(c || '').toUpperCase(); if (HOR_COR[c]) return HOR_COR[c]; var h = 0; for (var i = 0; i < c.length; i++) h = (h * 31 + c.charCodeAt(i)) % 997; return c ? HOR_EXTRA[h % HOR_EXTRA.length] : '#94A3B8'; }
  /** v47: nome do professor sempre assim: Prof. NOME (caixa alta) */
  function horProf(g) { var n = g.p || (g.pn ? g.pn.split(' ')[0] : ''); return n ? 'Prof. ' + String(n).toUpperCase() : ''; }
  function horCelula(g) { return g ? (g.c === 'ELETIVA' ? 'ELETIVA' : g.c + (g.p ? '-' + g.p : '')) : '—'; }
  var HOR_FIXOS = { '09:00': 'LANCHE', '11:50': 'ALMOÇO', '15:00': 'LANCHE' };
  function telaHorario() {
    var sh = janelaCheia('Horário escolar'), cx = el('div'); sh.appendChild(cx);
    var __tp = sh.querySelector('.sh-top'), __fc = __tp && __tp.querySelector('button'); if (__tp) __tp.insertBefore(el('img', { cls: 'hr-logo', src: 'icons/logo-cempfb.png', alt: 'CEMPFB' }), __fc || null); cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
    api('horariover').then(function (d) {
      var prof = !!d.turmas, modo = prof ? 'meus' : 'turma', dia = horHoje(d), turma = prof ? d.turmas[0] : d.turmaHor, box = el('div'), bar = el('div'), vista = 'dia';
      function nomeComp(c) { return d.comps[c] || c; }
      function aulasDia(dd, filtro) { return d.slots.map(function (s) { var g = d.grade.filter(function (x) { return x.d === dd && x.s === s && filtro(x); }); return { s: s, g: g }; }); }
      function linhaAula(s, g, mostraTurma) {
        return el('div', { cls: 'au-row hr-row hr-cor', style: g ? ('--c:' + horCor(g.c)) : '' }, [el('span', { cls: 'hr-h', txt: s }), el('span', { cls: 'hr-sg', txt: g ? g.c : '—' }), el('div', { cls: 'au-n' }, [el('b', { txt: g ? (nomeComp(g.c) + (mostraTurma ? ' · ' + g.t : '')) : 'Sem aula' }), el('small', { cls: 'hr-pf', txt: g && g.c !== 'ELETIVA' ? horProf(g) : '' })])]);
      }
      function semana(filtro, mostraTurma) {
        if (!d.grade.some(function (g) { return filtro(g); })) { box.appendChild(el('div', { cls: 'ter-wrap' }, [el('div', { cls: 'ter-nota', style: 'margin-top:14px', txt: mostraTurma ? 'Não encontrei aulas ligadas ao seu nome. Peça à Direção ou ao Administrativo para ligar a sua sigla em Ajustes. Enquanto isso, use “Por turma” ou “Grade geral”.' : 'Sem aulas para mostrar.' })])); return; }
        var wrap = el('div', { cls: 'hr-sem' }), hoje = horHoje(d), hd = el('div', { cls: 'hr-sh' }, [el('span', { txt: 'HORÁRIO' })]);
        d.dias.forEach(function (x) { hd.appendChild(el('span', { cls: x === hoje ? 'hj' : '', txt: d.diasNome[x].slice(0, 3).toUpperCase() })); }); wrap.appendChild(hd);
        d.slots.forEach(function (sl, i) {
          [[2, 'Lanche 09:00 - 09:20'], [5, 'Almoço 11:50 - 13:20'], [7, 'Lanche 15:00 - 15:20']].forEach(function (f) { if (i === f[0]) wrap.appendChild(el('div', { cls: 'hr-sb' }, [el('i', { cls: 'hr-clk' }), el('span', { txt: f[1] })])); });
          var linha = el('div', { cls: 'hr-sl' }, [el('span', { cls: 'hr-sh2', txt: sl })]);
          d.dias.forEach(function (x) {
            var gs = d.grade.filter(function (g) { return g.d === x && g.s === sl && filtro(g); }), g = gs[0];
            if (!g) { linha.appendChild(el('span', { cls: 'hr-c0', txt: '' })); return; }
            var sub = g.c === 'ELETIVA' ? '' : (mostraTurma ? gs.map(function (z) { return z.t; }).join(' · ') : String(g.p || (g.pn ? g.pn.split(' ')[0] : '')).toUpperCase());
            var c = el('span', { cls: 'hr-c1' + (x === hoje ? ' hj' : ''), style: '--c:' + horCor(g.c), title: nomeComp(g.c) + (g.pn ? ' · ' + g.pn : '') }, [el('b', { txt: g.c, style: g.c.length > 5 ? 'font-size:9.5px' : '' }), el('small', { txt: sub })]); linha.appendChild(c);
          });
          wrap.appendChild(linha);
        });
        box.appendChild(wrap);
      }
      function desenha() {
        box.textContent = '';
        var info = el('div', { cls: 'muted', style: 'margin:6px 0', txt: 'Vigência: ' + (d.vigencia.de ? d.vigencia.de.split('-').reverse().join('/') : '—') + (d.vigencia.ate ? ' a ' + d.vigencia.ate.split('-').reverse().join('/') : ' (até nova atualização)') }); box.appendChild(info);
        if (modo === 'geral') { grade(); return; }
        var lista = el('div', { cls: 'au-list' });
        var filtro = modo === 'meus' ? function (x) { return !!d.meus.filter(function (m) { return m.d === x.d && m.s === x.s && m.t === x.t; }).length; } : function (x) { return x.t === turma; };
        if (vista === 'sem') { semana(filtro, modo === 'meus'); return; }
        var qtd = 0;
        aulasDia(dia, filtro).forEach(function (o) {
          if (HOR_FIXOS[o.s]) return;
          if (modo === 'meus') { if (!o.g.length) return; o.g.forEach(function (g) { qtd++; lista.appendChild(linhaAula(o.s, g, true)); }); }
          else { qtd++; lista.appendChild(linhaAula(o.s, o.g[0], false)); }
        });
        if (!qtd) lista.appendChild(el('div', { cls: 'muted', style: 'padding:10px', txt: modo === 'meus' ? 'Sem aulas suas neste dia (ou seu nome ainda não foi ligado à grade).' : 'Sem aulas cadastradas para esta turma.' }));
        box.appendChild(lista);
      }
      function grade() {
        var wrap = el('div', { cls: 'hr-wrap' }), tb = el('table', { cls: 'hr-t' }), th = el('tr', {}, [el('th', { txt: '' })]);
        d.turmas.forEach(function (t) { th.appendChild(el('th', { txt: t.replace(' ', '\n') })); }); tb.appendChild(th);
        d.slots.forEach(function (s, i) {
          if (i === 2) tb.appendChild(el('tr', {}, [el('td', { cls: 'hr-f', colspan: String(d.turmas.length + 1), txt: '09:00 · LANCHE' })]));
          if (i === 5) tb.appendChild(el('tr', {}, [el('td', { cls: 'hr-f', colspan: String(d.turmas.length + 1), txt: '11:50 · ALMOÇO' })]));
          if (i === 7) tb.appendChild(el('tr', {}, [el('td', { cls: 'hr-f', colspan: String(d.turmas.length + 1), txt: '15:00 · LANCHE' })]));
          var tr = el('tr', {}, [el('th', { txt: s })]);
          d.turmas.forEach(function (t) {
            var g = d.grade.filter(function (x) { return x.d === dia && x.s === s && x.t === t; })[0], td = g ? el('td', { cls: 'hr-c', style: '--c:' + horCor(g.c), title: g.pn ? nomeComp(g.c) + ' · ' + g.pn : '' }, [el('b', { txt: g.c }), el('small', { txt: g.c === 'ELETIVA' ? '' : (g.p || '') })]) : el('td', { txt: '—' });
            if (g && d.meus.filter(function (m) { return m.d === g.d && m.s === g.s && m.t === g.t; }).length) td.className += ' meu';
            if (d.confCels && d.confCels.indexOf(dia + '|' + s + '|' + t) >= 0) td.className += ' conf';
            if (d.podeEditar) td.onclick = function () { if (!horEdita()) { toast(d.confCels && td.className.indexOf('conf') >= 0 ? 'Há conflito aqui. Abra “Conferir a grade” para resolver.' : 'Ligue o “Modo edição” para alterar.'); return; } editar(g, t, s); };
            tr.appendChild(td);
          }); tb.appendChild(tr);
        }); wrap.appendChild(tb); box.appendChild(wrap);
        if (d.podeEditar) box.appendChild(el('div', { cls: 'muted', style: 'margin-top:6px', txt: horEdita() ? 'Modo edição ligado: toque numa célula para alterar a aula.' : 'Modo edição desligado: a grade está protegida contra toques sem querer.' }));
      }
      function editar(g, t, s) {
        var w = janela('Alterar aula'), mt = el('div', { cls: 'msg' }), ic = el('input', { cls: 'fi', value: g ? g.c : '', placeholder: 'Sigla da disciplina (ex.: MAT)', maxlength: '12', list: 'hr-comps' }), ip = el('input', { cls: 'fi', value: g ? g.p : '', placeholder: 'Sigla do professor (ex.: ALVES)', maxlength: '20', list: 'hr-profs' }), go = el('button', { cls: 'prim', txt: 'Salvar' }), dl = el('datalist', { id: 'hr-comps' }), dp = el('datalist', { id: 'hr-profs' }), vp = {};
        Object.keys(d.comps).forEach(function (c) { dl.appendChild(el('option', { value: c })); }); d.grade.forEach(function (x) { if (x.p) vp[x.p] = 1; }); Object.keys(vp).sort().forEach(function (p) { dp.appendChild(el('option', { value: p })); });
        w.appendChild(el('div', { cls: 'evbn', txt: d.diasNome[dia] + ' · ' + s + ' · turma ' + t })); [el('label', { txt: 'Disciplina' }), ic, el('label', { txt: 'Professor(a)' }), ip, dl, dp, go, mt].forEach(function (x) { w.appendChild(x); });
        function salvar(forcar) { go.disabled = true; api('horariosalvar', { dia: dia, slot: s, turma: t, comp: ic.value, prof: ip.value, forcar: !!forcar }).then(function (r) { go.disabled = false; if (r.conflito) { if (confirm(r.msg)) salvar(true); return; } if (!r.ok) { alerta(mt, r.msg); return; } toast('Horário atualizado'); w.querySelector('.fechar').click(); sh.querySelector('.fechar').click(); telaHorario(); }).catch(function (e) { go.disabled = false; alerta(mt, erroTxt(e)); }); }
        go.onclick = function () { if (!ic.value.trim()) { alerta(mt, 'Informe a disciplina.', ic); return; } salvar(false); };
      }

      /* ================= v48: ALOCAR / SUBSTITUIR / COPIAR ================= */
      function hrN(x) { return String(x || '').toUpperCase().replace(/[ÀÁÂÃÄ]/g, 'A').replace(/[ÉÈÊË]/g, 'E').replace(/[ÍÌÎÏ]/g, 'I').replace(/[ÓÒÔÕÖ]/g, 'O').replace(/[ÚÙÛÜ]/g, 'U').replace(/Ç/g, 'C').replace(/[^A-Z0-9]/g, ''); }
      function refresca(vol) { if (vol) voltaCamada(); setTimeout(function () { sh.querySelector('.fechar').click(); telaHorario(); }, vol ? 250 : 0); }
      function siglasDe(cod) { var m = {}; d.grade.forEach(function (g) { if (g.pc && g.pc.toLowerCase() === String(cod).toLowerCase() && g.p) m[g.p] = 1; }); return Object.keys(m); }
      function passoTopo(cx, n, tot, tit) { var b = el('div', { cls: 'al-passo' }); for (var i = 1; i <= tot; i++) b.appendChild(el('i', { cls: i <= n ? 'on' : '' })); cx.appendChild(b); cx.appendChild(el('div', { cls: 'al-tit' }, [el('b', { txt: tit }), el('small', { txt: 'Passo ' + n + ' de ' + tot })])); }
      /** escolhe professor: cadastro, "aguardando cadastro" ou novo; devolve {cod,nome,abrev} */
      function escolheProf(cx, ini, cb, rot) {
        var q = el('input', { cls: 'field-full', placeholder: 'Buscar professor pelo nome', type: 'search' }), lista = el('div'), painel = el('div'), sel = ini || null, novo = false;
        cx.appendChild(teGrupo([el('div', { cls: 'row' }, [q])])); cx.appendChild(lista); cx.appendChild(painel);
        function sugSigla(nome) { var w = String(nome || '').trim().split(/\s+/)[0] || ''; return hrN(w).slice(0, 14); }
        function confirma() {
          painel.textContent = ''; if (!sel && !novo) return;
          var nome = el('input', { cls: 'field-full', placeholder: 'Nome completo', value: sel ? sel.nome : '' }), sg = el('input', { cls: 'field-full', placeholder: 'Sigla na grade (ex.: ALVES)', maxlength: '20', value: sel ? sel.abrev : '' }), ls = [];
          if (novo) ls.push(el('div', { cls: 'row' }, [nome]));
          ls.push(el('div', { cls: 'row' }, [el('span', { txt: 'Sigla na grade' }), sg]));
          painel.appendChild(teSec(novo ? 'Professor novo' : 'Escolhido: ' + sel.nome)); painel.appendChild(teGrupo(ls));
          painel.appendChild(el('div', { cls: 'ter-nota', txt: novo ? 'Ele aparece na grade já. Quando o cadastro dele for criado, a sigla se liga ao nome sozinha.' : 'A sigla fica ligada ao cadastro de ' + sel.nome + '. Isso alimenta “Minhas aulas” e os avisos.' }));
          var ok = el('button', { cls: 'btn-submit', txt: rot || 'Continuar' }); ok.onclick = function () {
            var ab = hrN(sg.value).slice(0, 20); if (!ab) { toast('Informe a sigla.'); return; } if (novo && !String(nome.value).trim()) { toast('Informe o nome.'); return; }
            cb({ cod: novo ? '' : sel.cod, nome: novo ? String(nome.value).trim() : sel.nome, abrev: ab });
          }; painel.appendChild(ok); try { painel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { }
        }
        function des() {
          lista.textContent = ''; var t = hrN(q.value), cad = (d.profs || []).filter(function (p) { return !t || hrN(p.nome).indexOf(t) >= 0; }), linhas = [];
          linhas.push(rotLinha('Novo professor', 'Ainda sem cadastro: só nome e sigla', [el('i', { cls: 'chev', txt: '＋' })], function () { novo = true; sel = null; confirma(); }));
          (d.profsNovos || []).filter(function (p) { return !t || hrN(p.nome).indexOf(t) >= 0 || hrN(p.ab).indexOf(t) >= 0; }).forEach(function (p) { linhas.push(rotLinha(p.nome, 'Sigla ' + p.ab, [rotChip('aguardando cadastro', 'st-leu')], function () { novo = true; sel = null; confirma(); setTimeout(function () { var i = painel.querySelectorAll('input'); if (i[0]) i[0].value = p.nome; if (i[1]) i[1].value = p.ab; }, 0); })); });
          cad.slice(0, 40).forEach(function (p) { var sg = siglasDe(p.cod); linhas.push(rotLinha(p.nome, sg.length ? 'Na grade como ' + sg.join(', ') : 'Ainda sem aulas na grade', [sel && sel.cod === p.cod ? rotChip('✓', 'st-devolveu') : el('i', { cls: 'chev', txt: '›' })], function () { novo = false; sel = { cod: p.cod, nome: p.nome, abrev: sg[0] || sugSigla(p.nome) }; des(); confirma(); })); });
          if (cad.length > 40) linhas.push(el('div', { cls: 'ter-nota', txt: 'Mostrando 40. Digite mais letras para filtrar.' }));
          lista.appendChild(teGrupo(linhas));
        }
        q.oninput = des; des(); if (sel) confirma();
      }
      /** previa do servidor em linguagem simples */
      function blocoPrevia(cx, r) {
        var ls = [], nc = (r.conflitos || []).length;
        ls.push(el('div', { cls: 'hr-status ' + (nc ? 'ruim' : 'ok') }, [el('b', { txt: (nc ? '⚠ ' : '✓ ') + r.n + (r.n === 1 ? ' aula' : ' aulas') + ' · ' + nc + (nc === 1 ? ' conflito' : ' conflitos') }), el('small', { txt: nc ? 'Confira abaixo antes de aplicar.' : 'Nenhum professor fica em duas turmas ao mesmo tempo.' })]));
        if (r.pulados) ls.push(el('div', { cls: 'ter-nota', txt: r.pulados + (r.pulados === 1 ? ' horário foi pulado' : ' horários foram pulados') + ' por conflito.' }));
        cx.appendChild(ls[0]); if (ls[1]) cx.appendChild(ls[1]);
        if (nc) cx.appendChild(teGrupo(r.conflitos.map(function (c) { return rotLinha(c.prof + ' · ' + d.diasNome[c.dia].slice(0, 3) + ' ' + c.slot, 'Já está em ' + c.turmas.join(' e '), [rotChip('conflito', 'st-pendente')]); })));
      }
      function aplicaFinal(rota, pay, cx, msg, fim) {
        function vai(forcar) {
          var p = {}; Object.keys(pay).forEach(function (k) { p[k] = pay[k]; }); p.forcar = !!forcar;
          api(rota, p).then(function (r) {
            if (r.conflito) { qzSheet('Aplicar com conflito?', 'Há professor em duas turmas ao mesmo tempo. Você pode resolver depois em “Conferir a grade”.', 'Aplicar mesmo assim', function () { vai(true); }, true); return; }
            if (!r.ok) { toast(r.msg || 'Não foi possível aplicar.'); return; }
            refresca(true); setTimeout(function () { qzDesfazer(msg + ' ' + r.n + (r.n === 1 ? ' aula' : ' aulas') + '. Aluno e professor foram avisados.', function () { api('horariorestaurar', { cels: r.desfazer }).then(function () { toast('Desfeito'); refresca(false); }).catch(function () { toast('Sem conexão.'); }); }); }, 400);
          }).catch(function (e) { toast(erroTxt(e)); });
        }
        vai(false);
      }
      function alocar() {
        var cx = rotJanela('Alocar professor'), S = { prof: null, comp: '', turmas: [], cels: {}, foco: '' }, passo = 1, multi = d.multi || ['TUT', 'PV', 'EOA', 'ELETIVA'];
        function chave(dia, s, t) { return dia + '|' + s + '|' + t; }
        function p1() {
          cx.textContent = ''; passoTopo(cx, 1, 4, 'Quem vai dar a aula?');
          escolheProf(cx, S.prof, function (p) { S.prof = p; passo = 2; p2(); });
        }
        function p2() {
          cx.textContent = ''; passoTopo(cx, 2, 4, 'Qual disciplina?');
          var q = el('input', { cls: 'field-full', placeholder: 'Buscar disciplina', type: 'search' }), lista = el('div');
          cx.appendChild(teGrupo([el('div', { cls: 'row' }, [q])])); cx.appendChild(lista);
          function des() {
            lista.textContent = ''; var t = hrN(q.value), cs = Object.keys(d.comps).filter(function (c) { return c !== 'EOA' && c !== 'ELETIVA' && (!t || hrN(c).indexOf(t) >= 0 || hrN(d.comps[c]).indexOf(t) >= 0); }).sort(function (a, b) { return d.comps[a] < d.comps[b] ? -1 : 1; });
            lista.appendChild(teGrupo(cs.map(function (c) { var r = rotLinha(d.comps[c], c, [el('i', { cls: 'chev', txt: '›' })], function () { S.comp = c; passo = 3; p3(); }); r.style.borderLeft = '4px solid ' + horCor(c); return r; })));
            var ns = el('input', { cls: 'field-full', placeholder: 'Sigla (ex.: CONT)', maxlength: '12' }), nn = el('input', { cls: 'field-full', placeholder: 'Nome da disciplina' }), nb = el('button', { cls: 'btn-submit sec', txt: 'Criar disciplina' });
            nb.onclick = function () { var ab = hrN(ns.value).slice(0, 12), nm = String(nn.value).trim(); if (!ab || !nm) { toast('Informe sigla e nome.'); return; } api('horarioconfig', { compNome: { abrev: ab, nome: nm } }).then(function (r) { if (r.ok === false) { toast(r.msg); return; } d.comps[ab] = nm; S.comp = ab; passo = 3; p3(); }).catch(function (e) { toast(erroTxt(e)); }); };
            lista.appendChild(teSec('Disciplina nova')); lista.appendChild(teGrupo([el('div', { cls: 'row' }, [ns]), el('div', { cls: 'row' }, [nn])])); lista.appendChild(nb);
          }
          q.oninput = des; des(); voltar(1);
        }
        function voltar(n) { var b = el('button', { cls: 'btn-submit sec', txt: '‹ Voltar' }); b.onclick = function () { passo = n; ({ 1: p1, 2: p2, 3: p3 })[n](); }; cx.appendChild(b); }
        function estado(dia, s, t) {
          var g = d.grade.filter(function (x) { return x.d === dia && x.s === s && x.t === t; })[0], k = chave(dia, s, t);
          if (g && (g.c === 'EOA' || g.c === 'ELETIVA')) return { e: 'lock', g: g };
          if (multi.indexOf(S.comp) < 0) {
            var ab = hrN(S.prof.abrev), outro = d.grade.filter(function (x) { return x.d === dia && x.s === s && x.t !== t && hrN(x.p) === ab && multi.indexOf(x.c) < 0; })[0];
            if (outro) return { e: 'conf', g: g, why: S.prof.abrev + ' já está na turma ' + outro.t + ' neste horário.' };
            var dup = Object.keys(S.cels).filter(function (z) { var p = z.split('|'); return p[0] === dia && p[1] === s && p[2] !== t; })[0];
            if (dup) return { e: 'conf', g: g, why: S.prof.abrev + ' já foi marcado na turma ' + dup.split('|')[2] + ' neste horário.' };
          }
          if (S.cels[k]) return { e: 'sel', g: g };
          return { e: g && (g.c || g.p) ? 'ocup' : 'livre', g: g };
        }
        function p3() {
          cx.textContent = ''; passoTopo(cx, 3, 4, 'Turmas e horários');
          cx.appendChild(el('div', { cls: 'al-res' }, [el('span', { cls: 'al-sg', style: '--c:' + horCor(S.comp), txt: S.comp }), el('span', { txt: d.comps[S.comp] + ' · ' + S.prof.abrev })]));
          cx.appendChild(teSec('Turmas')); var fl = el('div', { cls: 'filters' });
          d.turmas.forEach(function (t) { var b = el('button', { cls: 'filter-pill' + (S.turmas.indexOf(t) >= 0 ? ' on' : ''), txt: t }); b.onclick = function () { var i = S.turmas.indexOf(t); if (i >= 0) { S.turmas.splice(i, 1); Object.keys(S.cels).forEach(function (k) { if (k.split('|')[2] === t) delete S.cels[k]; }); if (S.foco === t) S.foco = S.turmas[0] || ''; } else { S.turmas.push(t); S.foco = t; } p3(); }; fl.appendChild(b); });
          cx.appendChild(fl);
          var nsel = Object.keys(S.cels).length;
          if (!S.turmas.length) cx.appendChild(el('div', { cls: 'ter-nota', txt: 'Escolha uma ou mais turmas para ver os horários.' }));
          else {
            if (S.turmas.length > 1) cx.appendChild(seg(S.turmas.map(function (t) { return [t, t]; }), S.foco || S.turmas[0], function (v) { S.foco = v; grade3(); }));
            cx.appendChild(el('div', { cls: 'al-box' })); grade3();
            cx.appendChild(el('div', { cls: 'al-leg' }, [['livre', 'livre'], ['ocup', 'tem aula (toque para trocar)'], ['sel', 'marcada'], ['conf', 'conflito']].map(function (z) { return el('span', {}, [el('i', { cls: 'al-c ' + z[0] }), document.createTextNode(z[1])]); })));
          }
          var go = el('button', { cls: 'btn-submit', txt: 'Revisar' + (nsel ? ' (' + nsel + ')' : '') }); go.disabled = !nsel; go.onclick = function () { passo = 4; p4(); }; cx.appendChild(go); S.btn = go; voltar(2);
        }
        function grade3() {
          var t = S.foco || S.turmas[0], box = cx.querySelector('.al-box'); if (!box) return; box.textContent = '';
          var wrap = el('div', { cls: 'hr-sem al-sem' }), hd = el('div', { cls: 'hr-sh' }, [el('span', { txt: t })]); d.dias.forEach(function (x) { hd.appendChild(el('span', { txt: d.diasNome[x].slice(0, 3).toUpperCase() })); }); wrap.appendChild(hd);
          d.slots.forEach(function (sl) {
            var li = el('div', { cls: 'hr-sl' }, [el('span', { cls: 'hr-sh2', txt: sl })]);
            d.dias.forEach(function (dia) {
              var st = estado(dia, sl, t), g = st.g, tx = st.e === 'sel' ? S.comp : (g && g.c ? g.c : ''), sb = st.e === 'sel' ? S.prof.abrev : (g && g.p ? g.p : '');
              var c = el('button', { cls: 'al-c ' + st.e }, [el('b', { txt: st.e === 'lock' ? '🔒' : (st.e === 'conf' && !tx ? '!' : tx) }), el('small', { txt: st.e === 'lock' ? '' : (st.e === 'conf' && !sb ? 'ocupado' : sb) })]);
              c.onclick = function () {
                if (st.e === 'lock') { toast('EOA e Eletiva não mudam por aqui.'); return; } if (st.e === 'conf') { toast(st.why); return; }
                var k = chave(dia, sl, t); if (S.cels[k]) delete S.cels[k]; else S.cels[k] = { dia: dia, slot: sl, turma: t, subst: st.e === 'ocup' };
                grade3(); var n = Object.keys(S.cels).length; if (S.btn) { S.btn.disabled = !n; S.btn.textContent = 'Revisar' + (n ? ' (' + n + ')' : ''); }
              }; li.appendChild(c);
            }); wrap.appendChild(li);
          }); box.appendChild(wrap);
        }
        function p4() {
          cx.textContent = ''; passoTopo(cx, 4, 4, 'Revisar e aplicar');
          var cels = Object.keys(S.cels).map(function (k) { return S.cels[k]; }), nsub = cels.filter(function (c) { return c.subst; }).length;
          var pay = { prof: S.prof, comp: S.comp, subst: nsub > 0, cels: cels.map(function (c) { return { dia: c.dia, slot: c.slot, turma: c.turma }; }) };
          cx.appendChild(teGrupo([rotLinha('Professor', S.prof.nome, [el('span', { cls: 'al-v', txt: S.prof.abrev })]), rotLinha('Disciplina', d.comps[S.comp], [el('span', { cls: 'al-v', txt: S.comp })]), rotLinha('Turmas', S.turmas.join(' · '), [el('span', { cls: 'al-v', txt: String(cels.length) + ' aulas' })])]));
          var pv = el('div'); cx.appendChild(pv); pv.appendChild(el('div', { cls: 'hr-status', style: 'background:#eef1f8;color:#475569' }, [el('i', { cls: 'hr-spin' }), el('b', { txt: 'Conferindo a grade…' })]));
          var go = el('button', { cls: 'btn-submit', txt: 'Aplicar' }); go.disabled = true; cx.appendChild(go); voltar(3);
          if (nsub) cx.insertBefore(el('div', { cls: 'ter-nota', txt: nsub + (nsub === 1 ? ' aula existente será substituída.' : ' aulas existentes serão substituídas.') }), go);
          var pp = {}; Object.keys(pay).forEach(function (k) { pp[k] = pay[k]; }); pp.prever = true;
          api('horarioaloca', pp).then(function (r) { pv.textContent = ''; if (r.ok === false && !r.conflito) { pv.appendChild(el('div', { cls: 'hr-status ruim' }, [el('b', { txt: '⚠ ' + (r.msg || 'Não foi possível conferir.') })])); return; } blocoPrevia(pv, r); go.disabled = false; if (r.conflito) { go.textContent = 'Aplicar mesmo assim'; go.className = 'btn-submit sec'; } })
            .catch(function (e) { pv.textContent = ''; pv.appendChild(erroBox(e)); });
          go.onclick = function () { go.disabled = true; aplicaFinal('horarioaloca', pay, cx, 'Alocado:'); };
        }
        p1();
      }
      function substituir() {
        var cx = rotJanela('Substituir professor'), S = {};
        function p1() {
          cx.textContent = ''; passoTopo(cx, 1, 3, 'Quem sai?');
          var mp = {}; d.grade.forEach(function (g) { if (g.p && g.c !== 'EOA' && g.c !== 'ELETIVA') { var o = mp[g.p] = mp[g.p] || { ab: g.p, n: 0, nome: g.pn || '' }; o.n++; } });
          var ls = Object.keys(mp).sort().map(function (k) { var o = mp[k]; return rotLinha(o.nome || o.ab, 'Sigla ' + o.ab + ' · ' + o.n + (o.n === 1 ? ' aula' : ' aulas'), [el('i', { cls: 'chev', txt: '›' })], function () { S.de = o; p2(); }); });
          cx.appendChild(teGrupo(ls));
        }
        function p2() { cx.textContent = ''; passoTopo(cx, 2, 3, 'Quem entra no lugar de ' + (S.de.nome || S.de.ab) + '?'); escolheProf(cx, null, function (p) { S.para = p; p3(); }, 'Conferir'); var b = el('button', { cls: 'btn-submit sec', txt: '‹ Voltar' }); b.onclick = p1; cx.appendChild(b); }
        function p3() {
          cx.textContent = ''; passoTopo(cx, 3, 3, 'Conferir e aplicar');
          cx.appendChild(teGrupo([rotLinha('Sai', S.de.nome || S.de.ab, [el('span', { cls: 'al-v', txt: S.de.ab })]), rotLinha('Entra', S.para.nome, [el('span', { cls: 'al-v', txt: S.para.abrev })])]));
          var pv = el('div'); cx.appendChild(pv); pv.appendChild(el('div', { cls: 'hr-status', style: 'background:#eef1f8;color:#475569' }, [el('i', { cls: 'hr-spin' }), el('b', { txt: 'Conferindo a grade…' })]));
          var go = el('button', { cls: 'btn-submit', txt: 'Aplicar' }); go.disabled = true; cx.appendChild(go); var vb = el('button', { cls: 'btn-submit sec', txt: '‹ Voltar' }); vb.onclick = p2; cx.appendChild(vb);
          var pay = { de: S.de.ab, para: S.para };
          api('horariosubst', { de: pay.de, para: pay.para, prever: true }).then(function (r) { pv.textContent = ''; if (r.ok === false && !r.conflito) { pv.appendChild(el('div', { cls: 'hr-status ruim' }, [el('b', { txt: '⚠ ' + (r.msg || 'Não foi possível conferir.') })])); return; } blocoPrevia(pv, r); go.disabled = false; if (r.conflito) { go.textContent = 'Aplicar mesmo assim'; go.className = 'btn-submit sec'; } }).catch(function (e) { pv.textContent = ''; pv.appendChild(erroBox(e)); });
          go.onclick = function () { go.disabled = true; aplicaFinal('horariosubst', pay, cx, 'Substituído:'); };
        }
        p1();
      }
      function copiar() {
        var cx = rotJanela('Copiar de outra turma'), S = { o: d.turmas[0], d: d.turmas[1] || d.turmas[0], prof: '', outro: null, subst: false, pular: true };
        function des() {
          cx.textContent = ''; cx.appendChild(el('div', { cls: 'ter-nota', style: 'text-align:left', txt: 'Repete a distribuição de aulas da turma de origem na turma de destino, nos mesmos dias e horários.' }));
          var so = selectOf(d.turmas.map(function (t) { return [t, t]; }), S.o), sd = selectOf(d.turmas.map(function (t) { return [t, t]; }), S.d);
          var profs = {}; d.grade.forEach(function (g) { if (g.t === S.o && g.p && g.c !== 'EOA' && g.c !== 'ELETIVA') profs[g.p] = 1; });
          var sp = selectOf([['', 'Todas as aulas']].concat(Object.keys(profs).sort().map(function (p) { return [p, 'Só de ' + p]; })), S.prof);
          so.onchange = function () { S.o = so.value; S.prof = ''; des(); }; sd.onchange = function () { S.d = sd.value; S.prev = null; des(); }; sp.onchange = function () { S.prof = sp.value; S.prev = null; };
          cx.appendChild(teGrupo([el('div', { cls: 'row' }, [el('span', { txt: 'Origem' }), so]), el('div', { cls: 'row' }, [el('span', { txt: 'Destino' }), sd]), el('div', { cls: 'row' }, [el('span', { txt: 'Quais aulas' }), sp])]));
          cx.appendChild(teSec('Professor no destino'));
          var sg = seg([['igual', 'O mesmo'], ['outro', 'Outro professor']], S.outro ? 'outro' : 'igual', function (v) { if (v === 'igual') { S.outro = null; des(); } else { p2(); } }); cx.appendChild(sg);
          if (S.outro) cx.appendChild(el('div', { cls: 'ter-nota', txt: 'Entra: ' + S.outro.nome + ' (' + S.outro.abrev + ')' }));
          var sw1 = iosSw(S.subst, function (v) { S.subst = v; }), sw2 = iosSw(S.pular, function (v) { S.pular = v; });
          cx.appendChild(teGrupo([el('div', { cls: 'row' }, [el('span', { cls: 'tx' }, [el('b', { txt: 'Trocar aulas que já existem' }), el('small', { txt: 'Desligado: só preenche horários livres' })]), sw1.box]), el('div', { cls: 'row' }, [el('span', { cls: 'tx' }, [el('b', { txt: 'Pular horários em conflito' }), el('small', { txt: 'Com o mesmo professor, turmas paralelas costumam conflitar' })]), sw2.box])]));
          var pv = el('div'); cx.appendChild(pv); var cf = el('button', { cls: 'btn-submit sec', txt: 'Conferir' }), go = el('button', { cls: 'btn-submit', txt: 'Aplicar' }); go.disabled = true; cx.appendChild(cf); cx.appendChild(go);
          function pay() { return { origem: S.o, destino: S.d, prof: S.prof, outro: S.outro, subst: S.subst, pular: S.pular }; }
          cf.onclick = function () {
            if (S.o === S.d) { toast('Escolha turmas diferentes.'); return; } pv.textContent = ''; go.disabled = true;
            var p = pay(); p.prever = true; api('horariocopiar', p).then(function (r) {
              if (r.ocupado) { pv.appendChild(el('div', { cls: 'hr-status ruim' }, [el('b', { txt: '⚠ ' + r.ocupadas.length + ' horários do destino já têm aula' }), el('small', { txt: 'Ligue “Trocar aulas que já existem” para substituir.' })])); return; }
              if (r.ok === false && !r.conflito) { pv.appendChild(el('div', { cls: 'hr-status ruim' }, [el('b', { txt: '⚠ ' + (r.msg || 'Não foi possível conferir.') })])); return; }
              blocoPrevia(pv, r); go.disabled = !r.n && !r.conflito; if (r.conflito) { go.textContent = 'Aplicar mesmo assim'; go.className = 'btn-submit sec'; }
            }).catch(function (e) { pv.appendChild(erroBox(e)); });
          };
          go.onclick = function () { go.disabled = true; aplicaFinal('horariocopiar', pay(), cx, 'Copiado:'); };
        }
        function p2() { cx.textContent = ''; passoTopo(cx, 1, 1, 'Quem dá as aulas no destino?'); escolheProf(cx, null, function (p) { S.outro = p; des(); }, 'Usar este professor'); var b = el('button', { cls: 'btn-submit sec', txt: '‹ Voltar' }); b.onclick = function () { S.outro = null; des(); }; cx.appendChild(b); }
        des();
      }
      function pdfGrade() {
        DocGen.lib().then(function () {
          var J = window.jspdf.jsPDF, doc = new J({ orientation: 'landscape', unit: 'mm', format: 'a4' }), W = 297, M = 8, nt = d.turmas.length, cw = (W - 2 * M - 14) / nt, rh = 9.4;
          d.dias.forEach(function (dd, k) {
            if (k) doc.addPage();
            doc.setFillColor(11, 31, 75); doc.rect(M, 6, W - 2 * M, 10, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('CENTRO EDUCA MAIS PADRE FÁBIO BERTAGNOLLI · HORÁRIO · ' + d.diasNome[dd].toUpperCase(), M + 3, 12.4);
            doc.setFillColor(255, 212, 31); doc.rect(M, 16, W - 2 * M, 1, 'F');
            var y = 20; doc.setFontSize(7.5); doc.setFillColor(11, 31, 75); doc.rect(M, y, W - 2 * M, 6, 'F'); doc.setTextColor(255, 255, 255); d.turmas.forEach(function (t, i) { doc.text(t, M + 14 + i * cw + cw / 2, y + 4, { align: 'center' }); }); y += 6;
            doc.setTextColor(0, 0, 0); doc.setFont('helvetica', 'normal');
            d.slots.forEach(function (s, i) {
              [[2, '09:00  LANCHE'], [5, '11:50  ALMOÇO'], [7, '15:00  LANCHE']].forEach(function (f) { if (i === f[0]) { doc.setFillColor(255, 244, 179); doc.rect(M, y, W - 2 * M, 6, 'F'); doc.setFont('helvetica', 'bold'); doc.text(f[1], W / 2, y + 4, { align: 'center' }); doc.setFont('helvetica', 'normal'); y += 6; } });
              doc.setFont('helvetica', 'bold'); doc.text(s, M + 7, y + 5.6, { align: 'center' }); doc.setFont('helvetica', 'normal');
              d.turmas.forEach(function (t, c) {
                var g = d.grade.filter(function (x) { return x.d === dd && x.s === s && x.t === t; })[0], x0 = M + 14 + c * cw; doc.setDrawColor(190, 198, 220); doc.rect(x0, y, cw, rh);
                if (g) { var tx = horCelula(g); doc.setFontSize(g.c === 'ELETIVA' ? 6 : 6.2); var l = g.c === 'ELETIVA' ? [g.c] : [g.c, g.p]; l.forEach(function (z, q) { doc.text(String(z || ''), x0 + cw / 2, y + 4 + q * 3.2, { align: 'center' }); }); doc.setFontSize(7.5); }
              }); y += rh;
            });
            doc.setFontSize(7); doc.setTextColor(90, 100, 130); doc.text('Vigência a partir de ' + (d.vigencia.de || '').split('-').reverse().join('/') + ' · gerado pelo App CEMPFB · O que construímos hoje definirá nosso amanhã!', M, 203);
          });
          baixar(doc.output('blob'), 'Horario_CEMPFB.pdf'); toast('PDF salvo em Downloads');
        }).catch(function (e) { toast(erroTxt(e)); });
      }
      function pdfSemana(tipo, fmt) {
        DocGen.lib().then(function () {
          var J = window.jspdf.jsPDF, A3 = fmt === 'a3', doc = new J({ orientation: 'landscape', unit: 'mm', format: A3 ? 'a3' : 'a4' }), W = A3 ? 420 : 297, H = A3 ? 297 : 210, M = 8, f = W / 297, ttl, nome;
          var QUEB = { 2: '09:00  LANCHE', 5: '11:50  ALMOÇO', 7: '15:00  LANCHE' };
          function cab(sub) {
            doc.setFillColor(11, 31, 75); doc.rect(M, 6, W - 2 * M, 10 * f, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11 * f);
            doc.text('CENTRO EDUCA MAIS PADRE FÁBIO BERTAGNOLLI · HORÁRIO DA SEMANA', M + 3, 6 + 6.6 * f); doc.setFontSize(9 * f); doc.text(sub, W - M - 3, 6 + 6.6 * f, { align: 'right' });
            doc.setFillColor(255, 212, 31); doc.rect(M, 6 + 10 * f, W - 2 * M, 1, 'F'); doc.setTextColor(0, 0, 0);
          }
          function rodape() { doc.setFont('helvetica', 'normal'); doc.setFontSize(7 * f); doc.setTextColor(90, 100, 130); doc.text('Vigência a partir de ' + (d.vigencia.de || '').split('-').reverse().join('/') + ' · gerado pelo App CEMPFB · O que construímos hoje definirá nosso amanhã!', M, H - 5); }
          if (tipo === 'geral') {
            cab(A3 ? 'Todas as turmas · A3' : 'Todas as turmas · A4 reduzida');
            var nt = d.turmas.length, c0 = 14 * f, cw = (W - 2 * M - c0) / nt, top = 6 + 10 * f + 3, linhas = d.dias.length * (d.slots.length + 3 + 1) + 1, rh = (H - top - 9) / linhas, y = top;
            doc.setFillColor(11, 31, 75); doc.rect(M, y, W - 2 * M, rh, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(Math.min(7 * f, rh * 2.2));
            d.turmas.forEach(function (t, i) { doc.text(t, M + c0 + i * cw + cw / 2, y + rh * 0.72, { align: 'center' }); }); y += rh;
            var fs = Math.min(6 * f, rh * 2.3);
            d.dias.forEach(function (dd, di) {
              doc.setFillColor(255, 212, 31); doc.rect(M, y, W - 2 * M, rh, 'F'); doc.setTextColor(11, 31, 75); doc.setFont('helvetica', 'bold'); doc.setFontSize(fs * 1.15); doc.text(d.diasNome[dd].toUpperCase(), M + 2, y + rh * 0.72); y += rh;
              d.slots.forEach(function (sl, i) {
                if (QUEB[i]) { doc.setFillColor(255, 244, 179); doc.rect(M, y, W - 2 * M, rh, 'F'); doc.setTextColor(120, 90, 0); doc.setFont('helvetica', 'bold'); doc.setFontSize(fs); doc.text(QUEB[i], W / 2, y + rh * 0.72, { align: 'center' }); y += rh; }
                doc.setTextColor(11, 31, 75); doc.setFont('helvetica', 'bold'); doc.setFontSize(fs); doc.text(sl, M + c0 / 2, y + rh * 0.72, { align: 'center' });
                doc.setFont('helvetica', 'normal'); doc.setTextColor(0, 0, 0); doc.setDrawColor(200, 206, 224); doc.setLineWidth(0.1);
                d.turmas.forEach(function (t, c) { var g = d.grade.filter(function (x) { return x.d === dd && x.s === sl && x.t === t; })[0], x0 = M + c0 + c * cw; doc.rect(x0, y, cw, rh); if (g) doc.text(horCelula(g), x0 + cw / 2, y + rh * 0.72, { align: 'center', maxWidth: cw - 0.6 }); });
                doc.rect(M, y, c0, rh); y += rh;
              });
            });
            rodape(); nome = 'Horario_semana_geral_CEMPFB.pdf';
          } else {
            var meus = tipo === 'meus', tt = meus ? 'Minhas aulas' : 'Turma ' + (prof ? turma : d.turmaHor);
            cab((meus ? 'Prof. ' + (S.nome || '') : tt)); var top2 = 6 + 10 * f + 6, c1 = 18, cwd = (W - 2 * M - c1) / d.dias.length, y2 = top2;
            var nb = 3, rows = d.slots.length, rh2 = (H - top2 - 14 - 7 - nb * 6.5) / rows;
            doc.setFillColor(11, 31, 75); doc.rect(M, y2, W - 2 * M, 7, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
            d.dias.forEach(function (dd, i) { doc.text(d.diasNome[dd].toUpperCase(), M + c1 + i * cwd + cwd / 2, y2 + 4.9, { align: 'center' }); }); y2 += 7;
            d.slots.forEach(function (sl, i) {
              if (QUEB[i]) { doc.setFillColor(255, 244, 179); doc.rect(M, y2, W - 2 * M, 6.5, 'F'); doc.setTextColor(120, 90, 0); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.text(QUEB[i], W / 2, y2 + 4.5, { align: 'center' }); y2 += 6.5; }
              doc.setTextColor(11, 31, 75); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(sl, M + c1 / 2, y2 + rh2 / 2 + 1.5, { align: 'center' }); doc.setDrawColor(190, 198, 220); doc.rect(M, y2, c1, rh2);
              d.dias.forEach(function (dd, c) {
                var x0 = M + c1 + c * cwd, gs = d.grade.filter(function (x) { return x.d === dd && x.s === sl && (meus ? d.meus.filter(function (m) { return m.d === x.d && m.s === x.s && m.t === x.t; }).length : x.t === (prof ? turma : d.turmaHor)); });
                doc.rect(x0, y2, cwd, rh2); if (!gs.length) return;
                var g = gs[0], l1, l2; if (meus) { l1 = nomeComp(g.c); l2 = gs.map(function (z) { return 'Turma ' + z.t; }).join(' · '); } else if (g.c === 'ELETIVA') { l1 = 'ELETIVA'; l2 = ''; } else if (g.c === 'EOA') { l1 = nomeComp(g.c); l2 = g.pn || g.p || ''; } else { l1 = nomeComp(g.c); l2 = g.pn || (g.p ? 'Prof. ' + g.p : ''); }
                doc.setTextColor(0, 0, 0); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); var a1 = doc.splitTextToSize(l1, cwd - 3).slice(0, 2); a1.forEach(function (z, q) { doc.text(z, x0 + cwd / 2, y2 + 5 + q * 4, { align: 'center' }); });
                if (l2) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(70, 80, 110); doc.splitTextToSize(l2, cwd - 3).slice(0, 2).forEach(function (z, q) { doc.text(z, x0 + cwd / 2, y2 + 5 + a1.length * 4 + 1 + q * 3.4, { align: 'center' }); }); }
              }); y2 += rh2;
            });
            rodape(); nome = (meus ? 'Minhas_aulas_semana' : 'Horario_semana_turma_' + String(prof ? turma : d.turmaHor).replace(/\s+/g, '_')) + '.pdf';
          }
          baixar(doc.output('blob'), nome); toast('PDF salvo em Downloads');
        }).catch(function (e) { toast(erroTxt(e)); });
      }
      function escolhePdf() {
        var w = janela('Semana em uma folha'), mt = el('div', { cls: 'msg' });
        w.appendChild(el('div', { cls: 'evbn', txt: 'Segunda a sexta na mesma página. Os PDFs por dia continuam disponíveis em “PDF da grade inteira”.' }));
        function op(rot, fn) { var b = el('button', { cls: 'prim', style: 'margin-top:8px', txt: rot }); b.onclick = function () { w.querySelector('.fechar').click(); fn(); }; w.appendChild(b); }
        if (prof) { op('Turma ' + turma + ' (A4)', function () { pdfSemana('turma', 'a4'); }); if (d.meus && d.meus.length) op('Minhas aulas (A4)', function () { pdfSemana('meus', 'a4'); }); op('Escola toda, todas as turmas (A3)', function () { pdfSemana('geral', 'a3'); }); op('Escola toda reduzida (A4, use lupa)', function () { pdfSemana('geral', 'a4'); }); }
        else op('Minha semana (A4)', function () { pdfSemana('turma', 'a4'); });
      }
      function ajustes() {
        var w = janelaCheia('Ajustes do horário'), mt = el('div', { cls: 'msg' }), de = el('input', { cls: 'fi', type: 'date', value: d.vigencia.de }), ate = el('input', { cls: 'fi', type: 'date', value: d.vigencia.ate }), gv = el('button', { cls: 'prim', txt: 'Salvar vigência' });
        w.appendChild(el('div', { cls: 'evbn', txt: 'Vigência: a grade vale a partir de “De” (e até “Até”, se preencher). Quem edita: Administrativo e Trio Gestor, mais até 4 professores indicados pelo Trio.' })); [el('label', { txt: 'De' }), de, el('label', { txt: 'Até (opcional)' }), ate, gv, mt].forEach(function (x) { w.appendChild(x); });
        gv.onclick = function () { api('horarioconfig', { vig: { de: de.value, ate: ate.value } }).then(function (r) { if (!r.ok) { alerta(mt, r.msg); return; } d.vigencia = { de: de.value, ate: ate.value }; mt.className = 'okmsg'; mt.textContent = '✔ Vigência salva.'; }).catch(function (e) { alerta(mt, erroTxt(e)); }); };
        if (d.trio) {
          w.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:14px', txt: 'Professores que podem editar (até 4)' }));
          var sels = []; for (var i = 0; i < 4; i++) { var so = el('select', { cls: 'fi' }); so.appendChild(el('option', { value: '', txt: '— ninguém —' })); d.profs.forEach(function (p) { so.appendChild(el('option', { value: p.cod, txt: p.nome })); }); so.value = (d.editores[i] || '').toUpperCase(); if (!so.value && d.editores[i]) { var cod = d.profs.filter(function (p) { return p.cod.toLowerCase() === d.editores[i]; })[0]; so.value = cod ? cod.cod : ''; } sels.push(so); w.appendChild(so); }
          var ge = el('button', { cls: 'prim', txt: 'Salvar indicados' }); ge.onclick = function () { api('horarioconfig', { editores: sels.map(function (x) { return x.value; }).filter(String) }).then(function (r) { if (!r.ok) { alerta(mt, r.msg); return; } mt.className = 'okmsg'; mt.textContent = '✔ Indicados salvos.'; }).catch(function (e) { alerta(mt, erroTxt(e)); }); }; w.appendChild(ge);
        }
        if (d.semLigar.length) {
          w.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:14px', txt: 'Siglas ainda não ligadas a um professor' }));
          w.appendChild(el('div', { cls: 'muted', txt: 'Ligue as siglas ao professor da tabela para o nome aparecer na grade e para “Minhas aulas” funcionar. Confira as sugestões e toque em “Ligar marcadas”.' }));
          if (!d.profs) w.appendChild(el('div', { cls: 'muted', txt: 'Apenas o Trio Gestor/Administrativo vê a lista de professores.' }));
          else {
            var linhas = [], lote = el('div', { cls: 'hl-lote' }), btn = el('button', { cls: 'prim', txt: 'Ligar marcadas' }), msgL = el('div', { cls: 'msg' });
            function cont() { var n = linhas.filter(function (x) { return x.ck.checked && x.so.value; }).length; btn.textContent = n ? 'Ligar marcadas (' + n + ')' : 'Ligar marcadas'; btn.disabled = !n; }
            d.semLigar.slice().sort(function (a, b) { var x = d.sugestoes && d.sugestoes[a] ? 0 : 1, y = d.sugestoes && d.sugestoes[b] ? 0 : 1; return x - y || (a < b ? -1 : 1); }).forEach(function (ab) {
              var sg = d.sugestoes && d.sugestoes[ab], so = el('select', { cls: 'fi' }), ck = el('input', { type: 'checkbox', cls: 'hl-ck' }), na = (d.aulasSigla && d.aulasSigla[ab]) || 0;
              so.appendChild(el('option', { value: '', txt: 'escolher o professor…' })); d.profs.forEach(function (p) { so.appendChild(el('option', { value: p.cod, txt: p.nome })); });
              if (sg) { so.value = sg.cod; ck.checked = true; }
              so.onchange = function () { ck.checked = !!so.value; cont(); }; ck.onchange = cont;
              var rot = el('label', { cls: 'hl-r' }, [ck, el('b', { txt: ab }), el('small', { txt: na + (na === 1 ? ' aula' : ' aulas') + (sg ? ' · sugestão: ' + sg.motivo : '') })]);
              var row = el('div', { cls: 'hl-row' + (sg ? ' sug' : '') }, [rot, so]); lote.appendChild(row); linhas.push({ ab: ab, ck: ck, so: so, row: row });
            });
            w.appendChild(lote);
            var bt = el('button', { cls: 'sec', txt: 'Marcar todas as sugestões' }); bt.onclick = function () { linhas.forEach(function (x) { if (x.so.value) x.ck.checked = true; }); cont(); };
            btn.onclick = function () {
              var its = linhas.filter(function (x) { return x.ck.checked && x.so.value; }).map(function (x) { return { abrev: x.ab, cod: x.so.value }; }); if (!its.length) return;
              btn.disabled = true; api('horarioconfig', { mapaLote: its }).then(function (r) {
                if (!r.ok) { btn.disabled = false; alerta(msgL, r.msg); return; }
                msgL.className = 'okmsg'; msgL.textContent = '✔ ' + r.ligadas + ' siglas ligadas. Abrindo o horário de novo…';
                linhas.forEach(function (x) { if (x.ck.checked && x.so.value) { x.row.classList.add('ok'); x.ck.disabled = true; x.so.disabled = true; } });
                setTimeout(function () { w.querySelector('.fechar').click(); sh.querySelector('.fechar').click(); telaHorario(); }, 900);
              }).catch(function (e) { btn.disabled = false; alerta(msgL, erroTxt(e)); });
            };
            w.appendChild(bt); w.appendChild(btn); w.appendChild(msgL); cont();
          }
        }
      }
      function barra() {
        bar.textContent = '';
        var opts = prof ? [['meus', 'Minhas aulas'], ['turma', 'Por turma'], ['geral', 'Grade geral']] : [['turma', 'Minha turma']];
        if (prof || opts.length > 1) bar.appendChild(seg(opts, modo, function (v) { modo = v; barra(); desenha(); }));
        if (!prof && !d.turmaHor) { box.textContent = ''; box.appendChild(el('div', { cls: 'muted', txt: 'Ainda não há horário cadastrado para a sua turma.' })); }
        if (prof && modo === 'turma') bar.appendChild(selectTurma());
        if (modo !== 'geral') bar.appendChild(seg([['dia', 'Dia'], ['sem', 'Semana']], vista, function (v) { vista = v; barra(); desenha(); }));
        if (modo === 'geral' || vista === 'dia') bar.appendChild(seg(d.dias.map(function (x) { return [x, d.diasNome[x].slice(0, 3)]; }), dia, function (v) { dia = v; desenha(); }));
        if (prof && d.gestao) {
          var nc = (d.confCels || []).length, linhasG = [rotLinha('Conferir a grade', nc ? 'Professor em duas turmas ao mesmo tempo' : 'Nenhum professor em duas turmas ao mesmo tempo', [rotChip(nc ? 'Conflitos' : 'Sem conflitos', nc ? 'st-pendente' : 'st-devolveu'), el('i', { cls: 'chev', txt: '›' })], function () { telaConferir(d); })];
          if (d.podeEditar) { linhasG.push(rotLinha('Alocar professor', 'Professor, disciplina, turmas e horários em uma tela', [rotChip('novo', 'st-enviado'), el('i', { cls: 'chev', txt: '›' })], alocar)); linhasG.push(rotLinha('Substituir professor', 'Troca um professor por outro em todas as aulas', [el('i', { cls: 'chev', txt: '›' })], substituir)); linhasG.push(rotLinha('Copiar de outra turma', 'Repete a distribuição numa turma paralela', [el('i', { cls: 'chev', txt: '›' })], copiar)); }
          if (d.podeEditar) { var sw = iosSw(horEdita(), function (v) { try { localStorage.setItem('hr_edit', v ? '1' : '0'); } catch (e) { } desenha(); }); linhasG.push(el('div', { cls: 'row' }, [el('span', { cls: 'tx' }, [el('b', { txt: 'Modo edição' }), el('small', { txt: 'Liga para tocar numa célula e alterar a aula' })]), sw.box])); }
          bar.appendChild(el('div', { cls: 'ter-wrap', style: 'margin-top:8px' }, [teGrupo(linhasG)]));
        }
        var acoes = el('div', { cls: 'au-scan-b', style: 'margin-top:8px' });
        var b1 = el('button', { cls: 'sec', txt: '⬇ Semana em 1 folha' }); b1.onclick = escolhePdf; if (prof || d.turmaHor) acoes.appendChild(b1);
        if (prof) { var bp = el('button', { cls: 'sec', txt: '⬇ PDF da grade inteira' }); bp.onclick = pdfGrade; acoes.appendChild(bp); if (d.podeEditar) { var ba = el('button', { cls: 'sec', txt: 'Ajustes' }); ba.onclick = ajustes; acoes.appendChild(ba); } }
        bar.appendChild(acoes);
      }
      function selectTurma() { var s = selectOf(d.turmas.map(function (t) { return [t, 'Turma ' + t]; }), turma); s.onchange = function () { turma = s.value; desenha(); }; return s; }
      var mud = el('div', { cls: 'ter-wrap' }); cx.textContent = ''; cx.appendChild(mud); cx.appendChild(bar); cx.appendChild(box); barra(); if (prof || d.turmaHor) desenha();
      api('horariomud').then(function (m) { if (!m.itens.length) return; var nv = hrNovos(m.itens).length; mud.appendChild(teSec('Mudou no horário · últimos 7 dias')); mud.appendChild(teGrupo(m.itens.slice(0, 6).map(function (x) { var r = rotLinha(x.texto, x.quando + (prof && x.turma ? ' · turma ' + x.turma : ''), x.ts > hrVisto() ? [rotChip('novo', 'st-enviado')] : []); r.style.cursor = 'default'; return r; }))); hrMarca(m.itens); if (nv) setTimeout(function () { badgeAvisos(); }, 0); }).catch(function () { });
    }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
  }
  // ---------- v28: Delegacoes e Conselho de Classe ----------
  var CC_ST = { SUGERIDA: ['Sugerida', 't'], ABERTA: ['Aberta', 'b'], VOTACAO: ['Em votação', 'a'], DECIDIDA: ['Decidida', 'ok'], ARQUIVADA: ['Arquivada', 't'] };
  function ccChip(txt, c) { return el('span', { cls: 'chp sm ' + (c || 't'), txt: txt }); }
  function ccPedeSenha(tit, texto, fn) {
    var w = janela(tit), pin = el('input', { type: 'password', cls: 'fi', placeholder: 'Sua senha (PIN)', inputmode: 'numeric', autocomplete: 'off' }), ok = el('button', { cls: 'prim', txt: 'Confirmar' }), mt = el('div', { cls: 'msg' });
    [el('div', { cls: 'evbn', txt: texto }), pin, ok, mt].forEach(function (x) { w.appendChild(x); });
    ok.onclick = function () { if (!pin.value) { alerta(mt, 'Digite a sua senha.', pin); return; } ok.disabled = true; fn(pin.value, function (msg) { if (msg) { ok.disabled = false; alerta(mt, msg); } else voltaCamada(); }); };
  }
  function ccCodigoUrl(cod) { return location.origin + location.pathname.replace(/[^\/]*$/, '') + '?cc=' + encodeURIComponent(cod); }
  /** logo do CEMPFB (letreiro) sobre placa branca, para as faixas azul-marinho dos PDFs (proporcao 680x220) */
  var ccLogo = function(){return new Promise(function(ok){try{var im=new Image();im.onload=function(){try{var c=document.createElement('canvas');c.width=680;c.height=220;var x=c.getContext('2d');x.fillStyle='#0B1F4B';x.fillRect(0,0,680,220);var r=36;x.fillStyle='#FFFFFF';x.beginPath();x.moveTo(r,0);x.arcTo(680,0,680,220,r);x.arcTo(680,220,0,220,r);x.arcTo(0,220,0,0,r);x.arcTo(0,0,680,0,r);x.closePath();x.fill();var w=600,h=Math.round(w*im.naturalHeight/im.naturalWidth);x.drawImage(im,40,Math.round((220-h)/2),w,h);ok(c.toDataURL('image/png'));}catch(e){ok('');}};im.onerror=function(){ok('');};im.src='icons/logo-cempfb.png';}catch(e){ok('');}});}
  function ccPdf(d, cb) {
    Promise.all([DocGen.lib(), ccLogo()]).then(function (rs) {
      var logo = rs[1];
      var J = window.jspdf.jsPDF, doc = new J({ unit: 'mm', format: 'a4' }), W = 210, M = 16, y = 0;
      function quebra(n) { if (y + n > 280) { doc.addPage(); y = 20; } }
      function bloco(rot, txt) {
        quebra(18); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(11, 31, 75); doc.text(rot, M, y); y += 5;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(20, 20, 30);
        doc.splitTextToSize(String(txt || '-'), W - 2 * M).forEach(function (l) { quebra(6); doc.text(l, M, y); y += 5.6; }); y += 4;
      }
      doc.setFillColor(11, 31, 75); doc.rect(0, 0, W, 34, 'F'); doc.setFillColor(255, 212, 31); doc.rect(0, 34, W, 1.6, 'F');
      var tx = M; if (logo) { try { doc.addImage(logo, 'PNG', M, 10.5, 38, 12.3); tx = M + 43; } catch (e) { } }
      doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.text('CENTRO EDUCA MAIS PADRE FÁBIO', tx, 14); doc.text('BERTAGNOLLI', tx, 20.5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text('Conselho de Classe · Balsas, Maranhão', tx, 27.5);
      doc.setFillColor(255, 212, 31); doc.roundedRect(W - M - 38, 8, 38, 20, 2, 2, 'F'); doc.setTextColor(11, 31, 75); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.text('DOC · DELIBERAÇÃO', W - M - 19, 13.5, { align: 'center' }); doc.setFontSize(15); doc.text(d.num, W - M - 19, 22.5, { align: 'center' });
      y = 48; doc.setTextColor(11, 31, 75); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('DELIBERAÇÃO DO CONSELHO DE CLASSE', M, y); y += 9;
      if (d.st === 'REVOGADA') { doc.setTextColor(198, 40, 40); doc.setFontSize(11); doc.text('REVOGADA pela deliberação nº ' + d.revogadaPor, M, y); y += 8; }
      bloco('ASSUNTO', d.titulo); if (d.cons) bloco('CONSIDERANDO', d.cons); bloco('DELIBERA', d.del); bloco('VIGÊNCIA', d.vig || 'até nova deliberação');
      if (d.revoga) bloco('REVOGA', 'A deliberação nº ' + d.revoga + '.');
      quebra(40); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(11, 31, 75); doc.text('VOTAÇÃO', M, y); y += 3;
      var cols = [['A favor', d.votos.a || 0], ['Contra', d.votos.c || 0], ['Abstenções', d.votos.ab || 0], ['Resultado', 'APROVADA']], cw = (W - 2 * M) / 4;
      cols.forEach(function (c, i) { doc.setDrawColor(190, 198, 220); doc.rect(M + i * cw, y, cw, 16); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(90, 100, 130); doc.text(c[0], M + i * cw + cw / 2, y + 5, { align: 'center' }); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(11, 31, 75); doc.text(String(c[1]), M + i * cw + cw / 2, y + 12.5, { align: 'center' }); });
      y += 22; doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(60, 70, 100);
      doc.text('Quórum: ' + d.presentes + ' de ' + d.titulares + ' titulares votaram (mínimo ' + d.quorum + '). O Trio Gestor teve voz e não votou.', M, y); y += 14; quebra(46);
      var q = qrcode(0, 'M'); q.addData(ccCodigoUrl(d.cod)); q.make(); doc.addImage(q.createDataURL(6, 2), 'PNG', M, y, 34, 34);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(11, 31, 75); doc.text('Registro no App CEMPFB', M + 40, y + 8);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(60, 70, 100); doc.text('Registrada em ' + String(d.criado).slice(0, 16).replace(/(\d{4})-(\d\d)-(\d\d)/, '$3/$2/$1') + '.', M + 40, y + 14); doc.text('Código de verificação: ' + d.cod, M + 40, y + 20); doc.text('Confira pelo QR ou na aba Documentos do Conselho.', M + 40, y + 26);
      doc.setFontSize(8); doc.setTextColor(120, 130, 160); doc.text('O que construímos hoje definirá nosso amanhã!', W / 2, 290, { align: 'center' });
      var nomePdf = 'DOC_' + d.num.replace('/', '-') + '_Conselho_de_Classe.pdf'; if (cb) { cb(doc.output('blob'), nomePdf); return; } baixar(doc.output('blob'), nomePdf); toast('PDF salvo em Downloads');
    }).catch(function (e) { if (cb) cb(null, ''); else toast(erroTxt(e)); });
  }
  function ccPublicar(x, ir) {
    var w = janela('Publicar como Conselho'), pin = el('input', { type: 'password', cls: 'fi', placeholder: 'Sua senha (PIN)', inputmode: 'numeric', autocomplete: 'off' }), ok = el('button', { cls: 'prim', txt: 'Publicar' }), mt = el('div', { cls: 'msg' });
    var ckPdf = el('input', { type: 'checkbox' }); ckPdf.checked = true;
    var arq = el('input', { type: 'file', accept: '.pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.ppt,.pptx', multiple: 'multiple', cls: 'fi' });
    [el('div', { cls: 'evbn', txt: 'Você vai publicar em nome do Conselho de Classe. Fica registrado quem operou, mas o aviso aparece só com o nome do Conselho.' }),
      el('label', { cls: 'hl-r' }, [ckPdf, el('span', { txt: 'Anexar o documento em PDF (' + x.num + ')' })]),
      el('div', { cls: 'cc-lab', txt: 'Outros arquivos (ex.: ata assinada). Até 10 MB cada; no total, 3 anexos por card.' }), arq, pin, ok, mt].forEach(function (c) { w.appendChild(c); });
    ok.onclick = function () {
      var extra = Array.prototype.slice.call(arq.files || []), tot = extra.length + (ckPdf.checked ? 1 : 0);
      if (tot > 3) { alerta(mt, 'Cada card aceita até 3 anexos. Você escolheu ' + tot + '.', arq); return; }
      for (var k = 0; k < extra.length; k++) if (extra[k].size > 10 * 1024 * 1024) { alerta(mt, 'O arquivo ' + extra[k].name + ' passa de 10 MB.', arq); return; }
      if (!pin.value) { alerta(mt, 'Digite a sua senha.', pin); return; }
      ok.disabled = true; mt.className = 'msg'; mt.textContent = 'Publicando…';
      api('conselhopublicar', { num: x.num, senha: pin.value }).then(function (r) {
        if (!r.ok) { ok.disabled = false; alerta(mt, r.msg); return; }
        var fila = []; extra.forEach(function (f) { fila.push(function () { return murLerB64(f).then(function (b) { return { nome: f.name, b64: b }; }); }); });
        var pdfP = ckPdf.checked ? new Promise(function (res) { ccPdf(x, function (bl, nome) { if (!bl) { res(null); return; } murLerB64(bl).then(function (b) { res({ nome: nome, b64: b }); }); }); }) : Promise.resolve(null);
        return pdfP.then(function (pdf) {
          var lista = []; if (pdf) lista.push(function () { return Promise.resolve(pdf); }); lista = lista.concat(fila); var falhas = 0;
          return lista.reduce(function (p, g, k) { return p.then(function () { mt.textContent = 'Enviando anexo ' + (k + 1) + ' de ' + lista.length + '…'; return g().then(function (a) { if (!a) { falhas++; return; } return api('muralanexo', { id: r.id, nome: a.nome, dados: a.b64 }).then(function (z) { if (!z.ok) falhas++; }); }); }); }, Promise.resolve()).then(function () {
            voltaCamada(); toast(falhas ? 'Publicado, mas ' + falhas + ' anexo(s) não subiram. Anexe de novo pelo Mural.' : 'Publicado no Mural'); ir();
          });
        });
      }).catch(function (e) { ok.disabled = false; alerta(mt, erroTxt(e)); });
    };
  }
  function ccConferirBox(cx, pre) {
    var inp = el('input', { cls: 'fi', placeholder: 'Código do documento (ex.: CC-001-2026-7F3A)', value: pre || '' }), b = el('button', { cls: 'sec', txt: 'Conferir' }), out = el('div', { cls: 'msg' });
    function run() { if (!inp.value.trim()) { alerta(out, 'Digite o código.'); return; } api('conselhoconferir', { codigo: inp.value }).then(function (r) { out.textContent = ''; if (!r.ok) { out.className = 'msg'; alerta(out, r.msg); return; } out.className = 'okmsg'; out.textContent = '✔ Documento autêntico: nº ' + r.num + ' · ' + (r.estado === 'REVOGADA' ? 'REVOGADO pela ' + r.revogadaPor : r.estado === 'PUBLICADA' ? 'vigente' : 'aprovado') + (r.titulo ? ' · ' + r.titulo : ' · (assunto reservado)'); }).catch(function (e) { alerta(out, erroTxt(e)); }); }
    b.onclick = run; cx.appendChild(el('div', { cls: 'sec-t', txt: 'Conferir um documento' })); [inp, b, out].forEach(function (x) { cx.appendChild(x); }); if (pre) run();
  }
  function telaConselho(aba) {
    var sh = janelaCheia('Conselho de Classe'), tabs = el('div', { cls: 'cc-tabs' }), cx = el('div'), atual = aba || 'pautas', ABAS = [['pautas', 'Pautas'], ['reun', 'Reuniões'], ['docs', 'Documentos'], ['cad', 'Cadeiras'], ['ele', 'Eleição']];
    sh.appendChild(tabs); sh.appendChild(cx);
    function fecha() { var f = sh.querySelector('.fechar'); if (f) f.click(); }
    function desenhaTabs() { tabs.textContent = ''; ABAS.forEach(function (a) { var b = el('button', { cls: 'cc-tab' + (a[0] === atual ? ' on' : ''), txt: a[1] }); b.onclick = function () { atual = a[0]; ir(); }; tabs.appendChild(b); }); }
    function ir() { desenhaTabs(); cx.textContent = ''; cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' })); ({ pautas: abaPautas, reun: abaReun, docs: abaDocs, cad: abaCad, ele: abaEle })[atual](); }
    function erro(e) { cx.textContent = ''; cx.appendChild(erroBox(e)); }
    // ---- pautas ----
    function abaPautas() {
      api('conselhopautas').then(function (d) {
        cx.textContent = '';
        cx.appendChild(el('div', { cls: 'evbn', txt: d.eu.trio ? 'Você é do Trio: tem voz e não vota. Registre a sua orientação antes de cada votação.' : d.eu.tit ? 'Você é titular: tem voz e voto.' : d.eu.ac ? 'Você acompanha uma cadeira: tem voz, sem voto.' : 'Você pode sugerir pautas e opinar nas pautas da gestão. O voto é dos titulares.' }));
        var nv = el('button', { cls: 'prim', txt: '+ Nova pauta' }); nv.onclick = novaPauta; cx.appendChild(nv);
        if (!d.pautas.length) cx.appendChild(el('div', { cls: 'muted', style: 'margin-top:10px', txt: 'Nenhuma pauta ainda.' }));
        d.pautas.forEach(function (p) {
          var m = CC_ST[p.st] || [p.st, 't'], ch = el('div', { cls: 'chips' }, [ccChip(p.tipo === 'ALUNO' ? 'Aluno · sigilo' : 'Gestão', p.tipo === 'ALUNO' ? 'e' : 'p'), ccChip(m[0], m[1])]);
          if (p.res) ch.appendChild(ccChip(p.res === 'APROVADA' ? 'Aprovada · ' + p.doc : 'Rejeitada', p.res === 'APROVADA' ? 'ok' : 'e')); if (p.aguardaMeuVoto) ch.appendChild(ccChip('Aguarda seu voto', 'a'));
          var b = el('button', { cls: 'tb-it pen-it' }, [el('b', { txt: p.titulo }), ch, el('div', { cls: 'muted', txt: (p.porNome ? p.porNome + ' · ' : '') + String(p.criado).slice(0, 10).split('-').reverse().join('/') })]); b.onclick = function () { pautaTela(p.id); }; cx.appendChild(b);
        });
      }).catch(erro);
    }
    function novaPauta() {
      var w = janela('Nova pauta'), tp = el('select', { cls: 'fi' }, [el('option', { value: 'GESTAO', txt: 'Gestão: apoio a decisões da escola' }), el('option', { value: 'ALUNO', txt: 'Situação de aluno (sigilosa)' })]), ti = el('input', { cls: 'fi', placeholder: 'Título', maxlength: '90' }), de = el('textarea', { cls: 'fi', rows: '4', placeholder: 'Descreva o assunto', maxlength: '1200' }), rf = el('input', { cls: 'fi', placeholder: 'Aluno e turma (só em situação de aluno)', maxlength: '120' }), sv = el('button', { cls: 'prim', txt: 'Criar pauta' }), mt = el('div', { cls: 'msg' });
      rf.style.display = 'none'; tp.onchange = function () { rf.style.display = tp.value === 'ALUNO' ? '' : 'none'; };
      [el('div', { cls: 'evbn', txt: 'Pauta de aluno só é vista pelos titulares, pelo Trio e por quem a criou. Quem não é titular cria como sugestão.' }), tp, ti, de, rf, sv, mt].forEach(function (x) { w.appendChild(x); });
      sv.onclick = function () { sv.disabled = true; api('pautasalvar', { tipo: tp.value, titulo: ti.value, desc: de.value, ref: rf.value }).then(function (r) { if (!r.ok) { sv.disabled = false; alerta(mt, r.msg, ti); return; } voltaCamada(); ir(); }).catch(function (e) { sv.disabled = false; alerta(mt, erroTxt(e)); }); };
    }
    function pautaTela(id) {
      var w = janelaCheia('Pauta'), c = el('div'); w.appendChild(c);
      function carrega() {
        c.textContent = ''; c.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
        api('pautaver', { id: id }).then(function (d) {
          c.textContent = ''; var p = d.p, eu = d.eu, mem = eu.trio || eu.tit, m = CC_ST[p.st] || [p.st, 't'];
          c.appendChild(el('h3', { txt: p.titulo })); c.appendChild(el('div', { cls: 'chips' }, [ccChip(p.tipo === 'ALUNO' ? 'Aluno · sigilo' : 'Gestão', p.tipo === 'ALUNO' ? 'e' : 'p'), ccChip(m[0], m[1])]));
          if (p.desc) c.appendChild(el('p', { txt: p.desc })); if (p.ref) c.appendChild(el('div', { cls: 'muted', txt: 'Referência: ' + p.ref }));
          // orientacao do Trio
          var ob = el('div', { cls: 'cc-box' }, [el('b', { txt: 'Orientação do Trio (voz, sem voto)' })]);
          ob.appendChild(el('div', { txt: p.orient || 'Ainda não registrada. É obrigatória antes da votação.' })); c.appendChild(ob);
          if (eu.trio && p.st !== 'DECIDIDA' && p.st !== 'ARQUIVADA') { var ot = el('textarea', { cls: 'fi', rows: '3', placeholder: 'Orientação do Trio para o Conselho', maxlength: '800' }), obt = el('button', { cls: 'sec', txt: 'Registrar orientação' }), om = el('div', { cls: 'msg' }); ot.value = p.orient; obt.onclick = function () { api('pautaorientar', { id: id, texto: ot.value }).then(function (r) { if (!r.ok) alerta(om, r.msg); else carrega(); }).catch(function (e) { alerta(om, erroTxt(e)); }); }; [ot, obt, om].forEach(function (x) { ob.appendChild(x); }); }
          // texto da deliberacao
          if (mem && (p.st === 'ABERTA' || p.st === 'SUGERIDA')) {
            c.appendChild(el('div', { cls: 'sec-t', txt: 'Texto da deliberação' }));
            var co = el('textarea', { cls: 'fi', rows: '3', placeholder: 'Considerando (contexto)', maxlength: '1000' }), de = el('textarea', { cls: 'fi', rows: '4', placeholder: 'Delibera (o que fica decidido)', maxlength: '1500' }), vg = el('input', { cls: 'fi', placeholder: 'Vigência (ex.: a partir de 17/03/2027, até nova deliberação)', maxlength: '120' }), pb = el('input', { type: 'checkbox' }), rv = el('select', { cls: 'fi' }), sv = el('button', { cls: 'sec', txt: 'Salvar texto' }), mt = el('div', { cls: 'msg' });
            co.value = p.cons; de.value = p.del; vg.value = p.vig; pb.checked = p.pub; rv.appendChild(el('option', { value: '', txt: 'Não revoga nenhuma deliberação' }));
            api('conselhodocs').then(function (dd) { dd.docs.filter(function (x) { return x.st === 'APROVADA' || x.st === 'PUBLICADA'; }).forEach(function (x) { rv.appendChild(el('option', { value: x.num, txt: 'Revogar a nº ' + x.num + ' · ' + x.titulo })); }); rv.value = p.revoga; }).catch(function () { });
            [co, de, vg].forEach(function (x) { c.appendChild(x); }); if (p.tipo === 'GESTAO') c.appendChild(el('label', { cls: 'hl-r' }, [pb, el('span', { txt: 'Pode ir ao Mural da escola (sem nome de aluno)' })])); [rv, sv, mt].forEach(function (x) { c.appendChild(x); });
            sv.onclick = function () { sv.disabled = true; api('pautasalvar', { id: id, titulo: p.titulo, cons: co.value, del: de.value, vig: vg.value, pub: pb.checked, revoga: rv.value }).then(function (r) { sv.disabled = false; if (!r.ok) alerta(mt, r.msg); else { mt.className = 'okmsg'; mt.textContent = '✔ Texto salvo.'; } }).catch(function (e) { sv.disabled = false; alerta(mt, erroTxt(e)); });
            };
          } else if (p.del) { c.appendChild(el('div', { cls: 'sec-t', txt: 'Deliberação proposta' })); if (p.cons) c.appendChild(el('p', { txt: 'Considerando: ' + p.cons })); c.appendChild(el('p', { txt: p.del })); if (p.vig) c.appendChild(el('div', { cls: 'muted', txt: 'Vigência: ' + p.vig })); }
          // acoes
          var ac = el('div', { cls: 'au-scan-b' });
          if (mem && p.st === 'ABERTA') { var bv = el('button', { cls: 'prim', txt: 'Abrir votação' }); bv.onclick = function () { api('pautaestado', { id: id, para: 'VOTACAO' }).then(function (r) { if (!r.ok) toast(r.msg); carrega(); }).catch(function (e) { toast(erroTxt(e)); }); }; ac.appendChild(bv); }
          if (mem && p.st !== 'DECIDIDA' && p.st !== 'ARQUIVADA') { var ba = el('button', { cls: 'sec', txt: 'Arquivar' }); ba.onclick = function () { if (confirm('Arquivar esta pauta?')) api('pautaestado', { id: id, para: 'ARQUIVAR' }).then(function (r) { if (!r.ok) toast(r.msg); carrega(); }); }; ac.appendChild(ba); }
          if (ac.childNodes.length) c.appendChild(ac);
          // votacao
          if (p.st === 'VOTACAO' || p.st === 'DECIDIDA') {
            c.appendChild(el('div', { cls: 'sec-t', txt: 'Votação' }));
            if (p.st === 'VOTACAO') c.appendChild(el('div', { cls: 'muted', txt: 'Votos até agora: ' + d.validos + ' · quórum mínimo: ' + d.quorum + ' de ' + d.ocupadas + ' titulares.' }));
            if (eu.tit && p.st === 'VOTACAO') {
              var vb = el('div', { cls: 'cc-voto' }); [['SIM', 'A favor'], ['NAO', 'Contra'], ['ABS', 'Abstenção'], ['IMP', 'Impedido']].forEach(function (o) { var b = el('button', { cls: 'sec' + (d.meuVoto === o[0] ? ' on' : ''), txt: o[1] }); b.onclick = function () { api('pautavotar', { id: id, voto: o[0] }).then(function (r) { if (!r.ok) toast(r.msg); else carrega(); }).catch(function (e) { toast(erroTxt(e)); }); }; vb.appendChild(b); }); c.appendChild(vb);
              c.appendChild(el('div', { cls: 'muted', txt: 'Declare-se impedido se tiver ligação pessoal com o caso. Você pode mudar o voto até o encerramento.' }));
            }
            if (d.cont) c.appendChild(el('div', { cls: 'cc-box' }, [el('b', { txt: (p.res === 'APROVADA' ? 'Aprovada' : 'Rejeitada') + (p.doc ? ' · DOC ' + p.doc : '') }), el('div', { txt: 'A favor ' + d.cont.SIM + ' · Contra ' + d.cont.NAO + ' · Abstenções ' + d.cont.ABS + (d.cont.IMP ? ' · Impedidos ' + d.cont.IMP : '') })]));
            if (d.votos && d.votos.length) { var vl = el('div', { cls: 'muted' }); vl.textContent = 'Votos nominais (visíveis aos titulares e ao Trio): ' + d.votos.map(function (v) { return v.nome + ' ' + ({ SIM: '✔', NAO: '✖', ABS: '○', IMP: '⊘' }[v.voto] || ''); }).join(' · '); c.appendChild(vl); }
            if (eu.trio && p.st === 'VOTACAO') { var be = el('button', { cls: 'prim', txt: 'Encerrar votação e apurar' }), em = el('div', { cls: 'msg' }); be.onclick = function () { be.disabled = true; api('pautaencerrar', { id: id }).then(function (r) { if (!r.ok) { be.disabled = false; alerta(em, r.msg); } else carrega(); }).catch(function (e) { be.disabled = false; alerta(em, erroTxt(e)); }); }; c.appendChild(be); c.appendChild(em); }
          }
          // comentarios
          c.appendChild(el('div', { cls: 'sec-t', txt: 'Opiniões e comentários' }));
          if (!d.com.length) c.appendChild(el('div', { cls: 'muted', txt: 'Ninguém comentou ainda.' }));
          d.com.forEach(function (k) { c.appendChild(el('div', { cls: 'cc-com' }, [el('b', { txt: k.nome }), ccChip({ TRIO: 'Trio', TITULAR: 'Titular', ACOMPANHANTE: 'Acompanha', PROFESSOR: 'Professor' }[k.papel] || k.papel, k.papel === 'TRIO' ? 'p' : 't'), el('div', { txt: k.texto })])); });
          if (p.st !== 'ARQUIVADA') { var ct = el('textarea', { cls: 'fi', rows: '2', placeholder: 'Sua opinião (voz, sem voto)', maxlength: '600' }), cb = el('button', { cls: 'sec', txt: 'Comentar' }), cm = el('div', { cls: 'msg' }); cb.onclick = function () { api('pautacomentar', { id: id, texto: ct.value }).then(function (r) { if (!r.ok) alerta(cm, r.msg); else carrega(); }).catch(function (e) { alerta(cm, erroTxt(e)); }); }; [ct, cb, cm].forEach(function (x) { c.appendChild(x); }); }
        }).catch(function (e) { c.textContent = ''; c.appendChild(erroBox(e)); });
      }
      carrega();
    }
    // ---- reunioes ----
    function abaReun() {
      api('conselhoconvlista').then(function (d) {
        cx.textContent = '';
        if (d.eu.trio || d.eu.tit) { var nb = el('button', { cls: 'prim', txt: '+ Convocar reunião' }); nb.onclick = function () { convocar(d.eu); }; cx.appendChild(nb); }
        if (!d.convocacoes.length) cx.appendChild(el('div', { cls: 'muted', style: 'margin-top:10px', txt: 'Nenhuma reunião marcada.' }));
        d.convocacoes.forEach(function (c) {
          var bx = el('div', { cls: 'cc-box' }, [el('b', { txt: c.assunto }), el('div', { cls: 'chips' }, [ccChip(c.tipo === 'TODOS' ? 'Todos os professores' : 'Os 12 titulares', c.tipo === 'TODOS' ? 'a' : 'b'), ccChip(brDate(c.data) + (c.hora ? ' · ' + c.hora : ''), 't')]), el('div', { cls: 'muted', txt: (c.local ? c.local + ' · ' : '') + 'convocada por ' + c.porNome + (c.urg ? ' · urgência: ' + c.urg : '') }), el('div', { txt: 'Vão: ' + c.sim + ' · Não vão: ' + c.nao + ' · Convocados: ' + c.total })]);
          if (c.convocado) { var row = el('div', { cls: 'au-scan-b' }); [['SIM', 'Vou'], ['NAO', 'Não vou']].forEach(function (o) { var b = el('button', { cls: 'sec' + (c.resp === o[0] ? ' on' : ''), txt: o[1] }); b.onclick = function () { api('conselhopresenca', { id: c.id, resp: o[0] }).then(function (r) { if (!r.ok) toast(r.msg); else ir(); }).catch(function (e) { toast(erroTxt(e)); }); }; row.appendChild(b); }); bx.appendChild(row); }
          if (c.faltam && c.faltam.length) bx.appendChild(el('div', { cls: 'muted', txt: 'Ainda não responderam: ' + c.faltam.join(', ') }));
          cx.appendChild(bx);
        });
      }).catch(erro);
    }
    function convocar(eu) {
      var w = janela('Convocar reunião'), tp = el('select', { cls: 'fi' }, [el('option', { value: '12', txt: 'Acionar os 12 (titulares e acompanhantes) · aviso de 48 h' })]); if (eu.trio) tp.appendChild(el('option', { value: 'TODOS', txt: 'Convocar todos os professores · aviso de 5 dias' }));
      var as = el('input', { cls: 'fi', placeholder: 'Assunto', maxlength: '160' }), dt = el('input', { type: 'date', cls: 'fi' }), hr = el('input', { type: 'time', cls: 'fi', value: '15:00' }), lc = el('input', { cls: 'fi', placeholder: 'Local (ex.: sala dos professores)', maxlength: '80' }), ur = el('input', { cls: 'fi', placeholder: 'Urgência (só se o aviso for menor que o mínimo)', maxlength: '200' }), sv = el('button', { cls: 'prim', txt: 'Convocar' }), mt = el('div', { cls: 'msg' });
      [tp, as, dt, hr, lc, ur, sv, mt].forEach(function (x) { w.appendChild(x); });
      sv.onclick = function () { sv.disabled = true; api('conselhoconvocar', { tipo: tp.value, assunto: as.value, data: dt.value, hora: hr.value, local: lc.value, urgencia: ur.value }).then(function (r) { if (!r.ok) { sv.disabled = false; alerta(mt, r.msg); return; } voltaCamada(); ir(); }).catch(function (e) { sv.disabled = false; alerta(mt, erroTxt(e)); }); };
    }
    // ---- documentos ----
    function abaDocs() {
      api('conselhodocs').then(function (d) {
        cx.textContent = ''; ccConferirBox(cx, ''); cx.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:14px', txt: 'Deliberações' }));
        if (!d.docs.length) cx.appendChild(el('div', { cls: 'muted', txt: 'Ainda não há deliberações. O número é dado pelo sistema quando a votação aprova uma pauta.' }));
        d.docs.forEach(function (x) {
          var ch = el('div', { cls: 'chips' }, [ccChip('DOC ' + x.num, 'a'), ccChip({ APROVADA: 'Aprovada', PUBLICADA: 'Publicada no Mural', REVOGADA: 'Revogada pela ' + x.revogadaPor }[x.st] || x.st, x.st === 'REVOGADA' ? 'e' : 'ok'), ccChip(x.nat === 'ALUNO' ? 'Aluno · sigilo' : 'Gestão', 't')]), bx = el('div', { cls: 'cc-box' }, [el('b', { txt: x.titulo }), ch, el('div', { txt: x.del }), el('div', { cls: 'muted', txt: 'Código ' + x.cod })]), ro = el('div', { cls: 'au-scan-b' }), bp = el('button', { cls: 'sec', txt: '⬇ PDF' });
          bp.onclick = function () { ccPdf(x); }; ro.appendChild(bp);
          if (d.eu.tit && x.st === 'APROVADA' && x.pub) { var bm = el('button', { cls: 'prim', txt: 'Publicar no Mural como Conselho' }); bm.onclick = function () { ccPublicar(x, ir); }; ro.appendChild(bm); }
          bx.appendChild(ro); cx.appendChild(bx);
        });
      }).catch(erro);
    }
    // ---- cadeiras ----
    function abaCad() {
      api('conselhover').then(function (d) {
        cx.textContent = '';
        cx.appendChild(el('div', { cls: 'evbn', txt: d.ocupadas + ' de 12 cadeiras ocupadas · quórum para decidir: ' + d.quorum + '. Titular tem voz e voto. Acompanhante aprende a função, com voz e sem voto.' }));
        d.cadeiras.forEach(function (c) {
          var bx = el('div', { cls: 'cc-box' + (c.minha ? ' mine' : '') }, [el('b', { txt: 'Cadeira ' + c.num }), el('div', { txt: c.st === 'OCUPADA' ? c.tit : 'Vaga' }), c.ac ? el('div', { cls: 'muted', txt: 'Acompanhante: ' + c.ac }) : el('span')]);
          if (c.st === 'OCUPADA' && c.desde) bx.appendChild(el('div', { cls: 'muted', txt: 'Desde ' + brDate(c.desde) }));
          if ((c.minha || d.eu.trio) && c.st === 'OCUPADA' && d.profs.length) { var ro = el('div', { cls: 'au-scan-b' }), bi = el('button', { cls: 'sec', txt: c.ac ? 'Trocar acompanhante' : 'Indicar acompanhante' }); bi.onclick = function () { indicar(c, d.profs); }; ro.appendChild(bi); bx.appendChild(ro); }
          if (d.eu.trio && c.st === 'OCUPADA') { var bv = el('button', { cls: 'sec', txt: 'Vagar cadeira' }); bv.onclick = function () { ccPedeSenha('Vagar a cadeira ' + c.num, 'A cadeira fica vaga (licença longa ou saída). Entra o primeiro do banco da última eleição, se houver. Digite a sua senha.', function (pin, fim) { api('cadeiravagar', { num: c.num, senha: pin }).then(function (r) { if (!r.ok) fim(r.msg); else { fim(''); toast(r.entrou ? r.entrou + ' assumiu a cadeira' : 'Cadeira vaga'); ir(); } }).catch(function (e) { fim(erroTxt(e)); }); }); }; bx.appendChild(bv); }
          cx.appendChild(bx);
        });
      }).catch(erro);
    }
    function indicar(c, profs) {
      var w = janela('Acompanhante da cadeira ' + c.num), se = el('select', { cls: 'fi' }), sv = el('button', { cls: 'prim', txt: 'Salvar' }), mt = el('div', { cls: 'msg' });
      se.appendChild(el('option', { value: '', txt: 'Sem acompanhante' })); profs.forEach(function (p) { se.appendChild(el('option', { value: p.cod, txt: p.nome })); }); se.value = c.acId || '';
      [el('div', { cls: 'evbn', txt: 'O acompanhante é um professor que quer aprender a função: participa das reuniões com voz, sem voto.' }), se, sv, mt].forEach(function (x) { w.appendChild(x); });
      sv.onclick = function () { sv.disabled = true; api('cadeiraacomp', { num: c.num, cod: se.value }).then(function (r) { if (!r.ok) { sv.disabled = false; alerta(mt, r.msg); return; } voltaCamada(); ir(); }).catch(function (e) { sv.disabled = false; alerta(mt, erroTxt(e)); }); };
    }
    // ---- eleicao ----
    function abaEle() {
      api('conselhover').then(function (d) {
        cx.textContent = ''; var e = d.eleicao, trio = d.eu.trio;
        if (!e || e.status === 'ENCERRADA' && false) { }
        if (!e || e.status === 'ENCERRADA') {
          cx.appendChild(el('div', { cls: 'evbn', txt: e ? 'A última eleição foi encerrada: “' + e.titulo + '”.' : 'Nenhuma eleição aberta. Na criação do Conselho, todos os professores votam; as 12 cadeiras vão aos mais votados e os demais ficam no banco.' }));
          if (e && e.resultado && e.resultado.length) rankear(e.resultado, 12);
          if (trio) { var ab = el('button', { cls: 'prim', txt: 'Abrir eleição de cadeiras' }); ab.onclick = function () { api('eleicaoabrir', { titulo: '' }).then(function (r) { if (!r.ok) toast(r.msg); ir(); }).catch(function (x) { toast(erroTxt(x)); }); }; cx.appendChild(ab); }
          return;
        }
        cx.appendChild(el('h3', { txt: e.titulo })); cx.appendChild(el('div', { cls: 'chips' }, [ccChip({ CANDIDATURA: 'Candidaturas abertas', VOTACAO: 'Votação aberta', APURADA: 'Apurada, aguardando posse' }[e.status] || e.status, 'a')]));
        if (e.status === 'CANDIDATURA') {
          cx.appendChild(el('div', { cls: 'muted', txt: 'Qualquer professor ativo pode se candidatar. O Trio tem voz e não concorre.' }));
          if (!trio) { var bc = el('button', { cls: e.euCandidato ? 'sec' : 'prim', txt: e.euCandidato ? 'Retirar minha candidatura' : 'Candidatar-me a uma cadeira' }); bc.onclick = function () { api('eleicaocandidatar', { sair: e.euCandidato }).then(function (r) { if (!r.ok) toast(r.msg); ir(); }).catch(function (x) { toast(erroTxt(x)); }); }; cx.appendChild(bc); }
          cx.appendChild(el('div', { cls: 'sec-t', txt: 'Candidatos (' + e.candidatos.length + ')' })); e.candidatos.forEach(function (c) { cx.appendChild(el('div', { cls: 'cc-com', txt: c.nome })); });
          if (trio) { var bv = el('button', { cls: 'prim', txt: 'Encerrar candidaturas e abrir a votação' }); bv.onclick = function () { api('eleicaofase', { para: 'VOTACAO' }).then(function (r) { if (!r.ok) toast(r.msg); ir(); }).catch(function (x) { toast(erroTxt(x)); }); }; cx.appendChild(bv); }
        } else if (e.status === 'VOTACAO') {
          cx.appendChild(el('div', { cls: 'muted', txt: 'Voto secreto. O app guarda só que você votou, não em quem. Nem o Trio vê. Já votaram: ' + e.votaram + '.' }));
          if (!trio && !e.euVotei) {
            var marcados = {}, bt = el('button', { cls: 'prim', txt: 'Votar' }), mt = el('div', { cls: 'msg' }), lt = el('div', { cls: 'hl-lote' });
            cx.appendChild(el('div', { cls: 'sec-t', txt: 'Escolha até ' + e.vagas + ' nomes' }));
            e.candidatos.forEach(function (c) { var ck = el('input', { type: 'checkbox', cls: 'hl-ck' }); ck.onchange = function () { marcados[c.cod] = ck.checked; var n = Object.keys(marcados).filter(function (k) { return marcados[k]; }).length; if (n > e.vagas) { ck.checked = false; marcados[c.cod] = false; toast('No máximo ' + e.vagas + ' nomes'); } }; lt.appendChild(el('label', { cls: 'hl-row' }, [el('div', { cls: 'hl-r' }, [ck, el('b', { txt: c.nome })])])); });
            cx.appendChild(lt); cx.appendChild(bt); cx.appendChild(mt);
            bt.onclick = function () { var es = Object.keys(marcados).filter(function (k) { return marcados[k]; }); if (!es.length) { alerta(mt, 'Marque ao menos um nome.'); return; } if (!confirm('Confirmar o voto? Não dá para mudar depois.')) return; bt.disabled = true; api('eleicaovotar', { escolhas: es }).then(function (r) { if (!r.ok) { bt.disabled = false; alerta(mt, r.msg); return; } toast('Voto registrado'); ir(); }).catch(function (x) { bt.disabled = false; alerta(mt, erroTxt(x)); }); };
          } else if (!trio) cx.appendChild(el('div', { cls: 'hj-ok', style: 'padding:10px', txt: '✔ Você já votou.' }));
          if (trio) { var ba = el('button', { cls: 'prim', txt: 'Encerrar votação e apurar' }); ba.onclick = function () { if (confirm('Apurar agora? Quem ainda não votou perde a vez.')) api('eleicaofase', { para: 'APURAR' }).then(function (r) { if (!r.ok) toast(r.msg); ir(); }).catch(function (x) { toast(erroTxt(x)); }); }; cx.appendChild(ba); }
        } else if (e.status === 'APURADA') {
          cx.appendChild(el('div', { cls: 'muted', txt: 'Os 12 mais votados ocupam as cadeiras; os seguintes formam o banco. Empates são resolvidos por sorteio do sistema (marcados abaixo).' })); rankear(e.resultado, e.vagas);
          if (trio) { var bp = el('button', { cls: 'prim', txt: 'Dar posse' }); bp.onclick = function () { ccPedeSenha('Dar posse', 'Os eleitos assumem as cadeiras hoje, para o mandato de um ano letivo. Digite a sua senha.', function (pin, fim) { api('eleicaoempossar', { senha: pin }).then(function (r) { if (!r.ok) fim(r.msg); else { fim(''); toast('Posse registrada'); atual = 'cad'; ir(); } }).catch(function (x) { fim(erroTxt(x)); }); }); }; cx.appendChild(bp); }
        }
        if (trio && e.status !== 'APURADA') { var bx = el('button', { cls: 'sec', txt: 'Cancelar eleição' }); bx.onclick = function () { if (confirm('Cancelar esta eleição?')) api('eleicaofase', { para: 'CANCELAR' }).then(function () { ir(); }); }; cx.appendChild(bx); }
      }).catch(erro);
    }
    function rankear(res, vagas) { res.forEach(function (r, i) { cx.appendChild(el('div', { cls: 'cc-com' + (i < vagas ? ' eleito' : '') }, [el('b', { txt: r.pos + 'º ' + r.nome }), ccChip(r.votos + (r.votos === 1 ? ' voto' : ' votos'), 't'), ccChip(i < vagas ? 'Titular' : 'Banco', i < vagas ? 'ok' : 'b'), r.sorteio ? ccChip('empate: sorteio', 'a') : el('span')])); }); }
    var pre = ''; try { pre = localStorage.getItem('cc_pend') || ''; if (pre) { localStorage.removeItem('cc_pend'); atual = 'docs'; } } catch (x) { }
    ir(); if (pre) setTimeout(function () { ccConferirBox(cx, pre); }, 600);
  }
  // card do aluno: o que e o Conselho de Classe e as decisoes em vigor. Nunca mostra quem sao os membros.
  function telaConselhoAluno() {
    var sh = janelaCheia('Conselho de Classe'), cx = el('div'); sh.appendChild(cx);
    cx.appendChild(el('div', { cls: 'evbn', txt: 'O Conselho de Classe é um grupo de professores eleitos pelos colegas. Ele ajuda a direção a decidir assuntos da escola e acompanha situações dos alunos com cuidado e sigilo. Aqui você vê as decisões que valem para todos.' }));
    api('conselhoaluno').then(function (d) {
      cx.appendChild(el('div', { cls: 'sec-t', txt: 'Decisões em vigor' }));
      if (!d.decisoes.length) cx.appendChild(el('div', { cls: 'muted', txt: 'Nenhuma decisão publicada por enquanto.' }));
      d.decisoes.forEach(function (x) { cx.appendChild(el('div', { cls: 'cc-box' }, [el('b', { txt: x.titulo }), el('div', { cls: 'chips' }, [ccChip('Deliberação ' + x.num, 'a'), ccChip(brDate(x.criado), 't')]), el('div', { txt: x.del }), el('div', { cls: 'muted', txt: 'Vigência: ' + (x.vig || 'até nova deliberação') })])); });
      var pre = ''; try { pre = localStorage.getItem('cc_pend') || ''; if (pre) localStorage.removeItem('cc_pend'); } catch (x) { } ccConferirBox(cx, pre);
    }).catch(function (e) { cx.appendChild(erroBox(e)); });
  }
  // ---------- v25: caixa de pendencias ----------
  function telaPendencias() {
    var sh = janelaCheia('Caixa de pendências'), cx = el('div'); sh.appendChild(cx);
    function fecha() { var f = sh.querySelector('.fechar'); if (f) f.click(); }
    function acao(a) {
      fecha();
      if (a === 'trab') telaTrabProf(); else if (a === 'horario') telaHorario(); else if (a === 'lideres') subDe(telaLideres, telaDiario); else if (a === 'conselho') telaConselho(); else if (a === 'cham') telaChamados();
    }
    function carrega() {
      cx.textContent = ''; cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
      api('pendenciaslista').then(function (d) {
        cx.textContent = '';
        cx.appendChild(el('div', { cls: 'sec-t', txt: 'Para agir agora' }));
        if (!d.agir.length) cx.appendChild(el('div', { cls: 'hj-ok', style: 'padding:10px', txt: '✔ Nada pendente por aqui. Tudo em dia.' }));
        d.agir.forEach(function (x) {
          var b = el('button', { cls: 'tb-it pen-it' }, [el('div', { cls: 'tb-h' }, [el('b', { txt: x.tit }), el('span', { cls: 'chp sm a', txt: String(x.n) })]), el('div', { cls: 'muted', txt: x.det })]);
          b.onclick = function () { acao(x.acao); }; cx.appendChild(b);
        });
        if (!d.gestao) return;
        cx.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:18px', txt: 'Construções pendentes (só a gestão vê)' }));
        cx.appendChild(el('div', { cls: 'muted', txt: 'Lembretes do que ainda falta construir no Painel. Marque como feito ou acrescente novos.' }));
        d.projeto.forEach(function (x) {
          var feita = x.st === 'FEITA', bt = el('button', { cls: 'sec', txt: feita ? 'Reabrir' : 'Feito' }), bx = el('button', { cls: 'sec', txt: 'Remover' });
          bt.onclick = function () { api('pendenciasalvar', { op: 'status', id: x.id, status: feita ? 'ABERTA' : 'FEITA' }).then(carrega).catch(function (e) { toast(erroTxt(e)); }); };
          bx.onclick = function () { if (confirm('Remover este lembrete?')) api('pendenciasalvar', { op: 'remover', id: x.id }).then(carrega).catch(function (e) { toast(erroTxt(e)); }); };
          cx.appendChild(el('div', { cls: 'pen-p' + (feita ? ' feita' : '') }, [el('div', { cls: 'tb-h' }, [el('b', { txt: x.tit }), el('span', { cls: 'chp sm ' + (feita ? 'ok' : 'b'), txt: feita ? 'feito' : (x.area || 'aberto') })]), el('div', { cls: 'muted', txt: x.det }), el('div', { cls: 'au-scan-b' }, [bt, bx])]));
        });
        var ti = el('input', { cls: 'fi', placeholder: 'Novo lembrete (título curto)', maxlength: '90' }), de = el('input', { cls: 'fi', placeholder: 'Detalhe (opcional)', maxlength: '300' }), ad = el('button', { cls: 'prim', txt: 'Acrescentar lembrete' }), mt = el('div', { cls: 'msg' });
        ad.onclick = function () { if (!ti.value.trim()) { alerta(mt, 'Escreva o título.', ti); return; } ad.disabled = true; api('pendenciasalvar', { op: 'novo', titulo: ti.value, detalhe: de.value }).then(carrega).catch(function (e) { ad.disabled = false; alerta(mt, erroTxt(e)); }); };
        [ti, de, ad, mt].forEach(function (x) { cx.appendChild(x); });
      }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
    }
    carrega();
  }
  function telaAutPasseio() {
    var sh = janelaCheia('Autorizações de passeio'), cx = el('div'); sh.appendChild(cx);
    function lista() {
      cx.textContent = ''; cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
      api('autlista').then(function (d) {
        cx.textContent = '';
        cx.appendChild(el('div', { cls: 'evbn', txt: 'Você é o guardião do documento: o aluno entrega a autorização assinada pelo responsável, você marca “Recebi” e guarda o papel. Autorização é só para menores de idade; a lista de embarque vale para todos. Para gerar, use Declaração Escolar (modelos de autorização ou “somente lista de embarque”).' }));
        var rb = el('div', { cls: 'au-scan-b' }), bq1 = el('button', { cls: 'prim', txt: 'Receber por QR (câmera)' }), bq2 = el('button', { cls: 'prim', style: 'background:#0F766E', txt: 'Embarque por QR (câmera)' }); bq1.onclick = function () { telaAutScan('receber', lista); }; bq2.onclick = function () { telaAutScan('embarque', lista); }; rb.appendChild(bq1); rb.appendChild(bq2); cx.appendChild(rb);
        if (!d.passeios.length) cx.appendChild(el('div', { cls: 'muted', style: 'margin-top:10px', txt: 'Ainda não há autorizações geradas. Em Declaração Escolar, escolha o modelo “Autorização…” para gerar.' }));
        d.passeios.forEach(function (x) {
          var ex = x.exigem === undefined ? x.total : x.exigem, pc = ex ? Math.round(x.recebidas * 100 / ex) : 100;
          var b = el('button', { cls: 'tb-it au-it' }, [el('div', { cls: 'tb-h' }, [el('b', { txt: x.evento }), el('span', { cls: 'chp sm ' + (pc === 100 ? 'ok' : 'a'), txt: x.recebidas + '/' + ex })]), el('div', { cls: 'muted', txt: x.turma + ' · ' + x.data + (x.por ? ' · ' + x.por : '') }), el('div', { cls: 'exh-bar' }, [el('i', { style: 'width:' + pc + '%' })]), el('div', { cls: 'muted', txt: 'Autorizações ' + x.recebidas + '/' + ex + (x.total > ex ? ' · Maiores ' + (x.total - ex) : '') + (x.semNasc ? ' · Sem data de nasc. ' + x.semNasc : '') + ' · Embarcaram ' + x.embarcaram + ' · Total ' + x.total })]);
          b.onclick = function () { detalhe(x); }; cx.appendChild(b);
        });
      }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
    }
    function detalhe(x) {
      cx.textContent = ''; cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
      api('autlista', { evento: x.evento, turma: x.turma }).then(function (d) {
        var it = d.itens, filtro = '', box = el('div'), kp = el('div', { cls: 'rb-k' }), vo = el('button', { cls: 'sec', txt: '← Passeios' }), fb = el('div', { cls: 'okmsg' });
        vo.onclick = lista;
        function conta() { var r = it.filter(function (a) { return a.status === 'RECEBIDA'; }).length, ex = it.filter(function (a) { return a.exige; }).length, e = it.filter(function (a) { return a.embarque === 'SIM'; }).length; kp.textContent = ''; [[r + '/' + ex, 'Autorização recebida'], [String(ex - r), 'Faltam entregar'], [String(it.length - ex), 'Maiores (dispensa)'], [e + '/' + it.length, 'Embarcaram']].forEach(function (k) { kp.appendChild(el('div', {}, [el('b', { txt: k[0] }), el('span', { txt: k[1] })])); }); }
        function pinta() {
          box.textContent = ''; conta();
          it.filter(function (a) { return !filtro || (filtro === 'falta' ? a.status === 'PENDENTE' : a.embarque === 'SIM'); }).forEach(function (a) {
            var bR = a.status === 'DISPENSADA' ? el('span', { cls: 'chp sm', txt: 'Maior' }) : el('button', { cls: 'au-b' + (a.status === 'RECEBIDA' ? ' on' : ''), txt: a.status === 'RECEBIDA' ? '✔ Recebi' : 'Recebi' }), bE = el('button', { cls: 'au-b e' + (a.embarque === 'SIM' ? ' on' : ''), txt: a.embarque === 'SIM' ? '✔ Embarcou' : 'Embarcou' });
            bR.onclick = function () { var v = a.status !== 'RECEBIDA'; bR.disabled = true; api('autreceber', { numero: a.numero, recebida: v }).then(function (r) { if (!r.ok) { toast(r.msg); bR.disabled = false; return; } a.status = v ? 'RECEBIDA' : 'PENDENTE'; if (!v) a.embarque = ''; pinta(); }).catch(function (e) { bR.disabled = false; toast(offline(e) ? 'Sem internet.' : erroTxt(e)); }); };
            bE.onclick = function () { var v = a.embarque !== 'SIM'; bE.disabled = true; api('autembarque', { numero: a.numero, embarcou: v }).then(function (r) { if (!r.ok) { toast(r.msg); bE.disabled = false; return; } a.embarque = v ? 'SIM' : ''; pinta(); }).catch(function (e) { bE.disabled = false; toast(offline(e) ? 'Sem internet.' : erroTxt(e)); }); };
            box.appendChild(el('div', { cls: 'au-row' }, [el('div', { cls: 'au-n' }, [el('b', { txt: a.nome }), el('small', { txt: a.status === 'DISPENSADA' ? 'Dispensa autorização (maior de idade)' : a.status === 'RECEBIDA' ? 'Recebida' + (a.em ? ' em ' + a.em.slice(0, 10) : '') : 'Aguardando o documento assinado' + (a.semNasc ? ' · sem data de nascimento' : '') })]), el('div', { cls: 'au-bs' }, [bR, bE])]));
          });
          if (!box.children.length) box.appendChild(el('div', { cls: 'muted', style: 'padding:10px', txt: 'Ninguém neste filtro.' }));
        }
        var pdf = el('button', { cls: 'prim', txt: '⬇ Lista de embarque (PDF)' });
        pdf.onclick = function () {
          var cab = ['Estudante', 'Autorização', 'Embarque'], linhas = it.map(function (a) { return [a.nome, a.status === 'RECEBIDA' ? 'Recebida' : a.status === 'DISPENSADA' ? 'Dispensada (maior)' : 'Pendente', a.embarque === 'SIM' ? 'Embarcou' : '']; }), r = it.filter(function (a) { return a.status === 'RECEBIDA'; }).length, e = it.filter(function (a) { return a.embarque === 'SIM'; }).length;
          pdfBoletim('Lista de embarque · ' + x.evento, x.turma + ' · ' + x.data, cab, linhas, [['Alunos', it.length], ['Autorização recebida', r + '/' + it.filter(function (a) { return a.exige; }).length], ['Embarcaram', e]], 'Autorização assinada guardada pelo professor responsável. ', 'Embarque_' + nomeSeguro(x.turma + '_' + x.evento), true);
        };
        cx.textContent = ''; cx.appendChild(vo); cx.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:10px', txt: x.evento + ' · ' + x.turma })); cx.appendChild(kp);
        cx.appendChild(seg([['', 'Todos'], ['falta', 'Faltam entregar'], ['emb', 'Embarcaram']], '', function (v) { filtro = v; pinta(); })); cx.appendChild(el('div', { cls: 'au-list' }, [box]));
        cx.appendChild(el('div', { cls: 'sticky-exam-footer' }, [pdf])); pinta();
      }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
    }
    lista();
  }
  function telaDeclaracao() {
    var sh = janela('Declaração Escolar'), cx = el('div'); sh.appendChild(cx); cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
    api('turmaalunos', { turma: '' }).then(function (d) {
      cx.textContent = '';
      var sM = el('select'), sT = el('select'), lst = el('div', { cls: 'dclist' }), ev = el('input', { cls: 'fi', placeholder: 'Nome do evento ou atividade', maxlength: '120' }), fin = el('input', { cls: 'fi', placeholder: 'Finalidade (ex.: visita técnica ao comércio local)', maxlength: '200' }),
        loc = el('input', { cls: 'fi', placeholder: 'Local', maxlength: '120' }), di = el('input', { cls: 'fi', type: 'date' }), df = el('input', { cls: 'fi', type: 'date' }), du = el('input', { cls: 'fi', placeholder: 'Duração (opcional, ex.: 4 horas)', maxlength: '40' }), mt = el('div', { cls: 'msg' }), go = btnIco('doc', 'Gerar PDF', 'prim big', 'background:#0B1F4B');
      d.modelos.forEach(function (m) { sM.appendChild(el('option', { value: m.n, txt: m.nome })); }); sM.value = '3';
      sT.appendChild(el('option', { value: '', txt: 'Escolha a turma' })); d.turmas.forEach(function (t) { sT.appendChild(el('option', { value: t, txt: t })); });
      var alunos = [];
      sT.onchange = function () {
        lst.textContent = ''; alunos = []; if (!sT.value) return; lst.appendChild(el('div', { cls: 'muted', txt: 'Carregando alunos…' }));
        api('turmaalunos', { turma: sT.value }).then(function (r) {
          lst.textContent = ''; alunos = r.alunos.map(function (a) { return { mat: a.mat, nome: a.nome, ck: el('input', { type: 'checkbox', checked: 'checked' }) }; });
          var todos = el('label', { cls: 'dcl' }, [el('input', { type: 'checkbox', checked: 'checked' }), el('b', { txt: 'Toda a turma (' + alunos.length + ')' })]);
          todos.firstChild.onchange = function () { alunos.forEach(function (a) { a.ck.checked = todos.firstChild.checked; }); }; lst.appendChild(todos);
          alunos.forEach(function (a) { lst.appendChild(el('label', { cls: 'dcl' }, [a.ck, el('span', { txt: a.nome })])); });
        }).catch(function (e) { lst.textContent = erroTxt(e); });
      };
      [['Modelo', sM], ['Turma', sT]].forEach(function (x) { cx.appendChild(el('label', { txt: x[0] })); cx.appendChild(x[1]); });
      cx.appendChild(el('label', { txt: 'Alunos' })); cx.appendChild(lst);
      var as2 = [['Direção', ''], ['Coordenação Pedagógica', '']].map(function (x) { return { f: el('input', { cls: 'fi', value: x[0], maxlength: '40', placeholder: 'Função' }), n: el('input', { cls: 'fi', placeholder: 'Nome (deixe em branco para assinar sem nome impresso)', maxlength: '60' }) }; });
      cx.appendChild(el('label', { txt: 'Assinaturas (a sua já vem preenchida; inclua quem mais assina)' })); as2.forEach(function (a) { cx.appendChild(el('div', { cls: 'as2' }, [a.f, a.n])); });
      [['Evento ou atividade', ev], ['Finalidade', fin], ['Local', loc], ['Data (início)', di], ['Data (fim, se houver mais de um dia)', df], ['Duração', du]].forEach(function (x) { cx.appendChild(el('label', { txt: x[0] })); cx.appendChild(x[1]); });
      cx.appendChild(el('div', { cls: 'muted', style: 'margin-top:8px', txt: 'Nome do professor, turma, código SIAEP e escola entram sozinhos. Cada aluno recebe uma página numerada.' }));
      cx.appendChild(mt); cx.appendChild(go);
      go.onclick = function () {
        var sel = alunos.filter(function (a) { return a.ck.checked; }).map(function (a) { return a.mat; });
        if (!sT.value) { alerta(mt, 'Escolha a turma.', sT); return; } if (!sel.length) { alerta(mt, 'Marque ao menos um aluno.'); return; }
        if (!ev.value.trim()) { alerta(mt, 'Informe o evento ou atividade.', ev); return; } if (!di.value) { alerta(mt, 'Informe a data.', di); return; }
        go.disabled = true; alerta(mt, '');
        api('declaracaogerar', { modelo: Number(sM.value), turma: sT.value, mats: sel.length === alunos.length ? [] : sel, evento: ev.value, finalidade: fin.value, local: loc.value, ini: di.value, fim: df.value, duracao: du.value }).then(function (r) {
          var aviso = (r.dispensados && r.dispensados.length ? r.dispensados.length + ' maior(es) de idade dispensado(s) da autorização. ' : '') + (r.semNasc && r.tipo !== 'DEC' ? r.semNasc + ' aluno(s) sem data de nascimento (tratados como menores). ' : '');
          if (!r.docs.length) { go.disabled = false; mt.className = 'okmsg'; mt.textContent = '✔ Lista de embarque criada para ' + r.total + ' aluno(s). Nada a imprimir. ' + aviso + 'Abra “Autorizações de passeio” para acompanhar.'; return; }
          if (!window.DocGen) throw new Error('Falta o arquivo docs.js no GitHub.');
          r.tipo = 'declaracao'; r.assina = S.nome; r.assinaturas = as2.filter(function (a) { return a.f.value.trim() && a.n.value.trim(); }).map(function (a) { return { f: a.f.value.trim(), n: a.n.value.trim() }; }); r.ano = anoAtual();
          return DocGen.pdf(r).then(function (pdf) { go.disabled = false; baixar(pdf, nomeSeguro('Declaracao_' + sT.value + '_' + ev.value) + '.pdf'); mt.className = 'okmsg'; mt.textContent = '✔ PDF salvo em Downloads (' + r.docs.length + (r.docs.length === 1 ? ' página' : ' páginas') + '). ' + aviso; });
        }).catch(function (e) { go.disabled = false; alerta(mt, erroTxt(e)); });
      };
    }).catch(function (e) { cx.textContent = erroTxt(e); });
  }
  function topo(sub) {
    var bs = el('button', { cls: 'sec', txt: 'Sair' }); bs.onclick = function () { sair(); };
    var bp = el('button', { cls: 'sec', style: 'margin-right:6px', txt: '🔑 Trocar PIN' }); bp.onclick = function () { telaTrocarPin(); };
    var kids = [el('div', { cls: 'top' }, [el('div', {}, [el('h1', { txt: S.nome }), el('div', { cls: 'muted', txt: sub || '' })]), el('div', {}, VIS ? [] : [bp, bs])])];
    if (!S.trocado && !sessionStorage.getItem('aviso')) {
      var av = el('div', { cls: 'msg', style: 'margin-top:10px;background:#FFF8DC;border:1px solid #F5C518;border-radius:8px;padding:8px;color:#0B1F4B', txt: 'Dica: troque o PIN da etiqueta por um mais fácil de lembrar. Toque em "Trocar PIN".' });
      kids.push(av); sessionStorage.setItem('aviso', '1');
    }
    return el('div', { cls: 'card' }, kids);
  }

  // ---------- avisos e comunicados (v8) ----------
  function avKey() { return 'av_vistos_' + (S.perfil || '') + '_' + (S.nome || ''); }
  function avVisto() { try { return Number(localStorage.getItem(avKey())) || 0; } catch (e) { return 0; } }
  function avMarca(ts) { try { localStorage.setItem(avKey(), String(ts)); } catch (e) { } }
  function badgeAvisos() {
    api('avisos').then(function (d) {
      var v = avVisto(), n = d.itens.filter(function (a) { return a.ts > v; }).length;
      var bs = document.querySelectorAll('.tabs button');
      tabN(S.perfil === 'aluno' ? 'Diário' : 'Avisos', n);
    }).catch(function () { });
  }
  function telaAvisos() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('Avisos e comunicados'));
    var box = el('div', { txt: 'Carregando…' }); $app.appendChild(box);
    function form(publicos) {
      var ti = el('input', { maxlength: '80', placeholder: 'Ex.: Reunião de pais na sexta' }), tx = el('textarea', { rows: '4', maxlength: '600', placeholder: 'Escreva o aviso (até 600 letras)' }), pb = el('select'), ex = el('input', { type: 'date' }), fx = el('input', { type: 'checkbox', id: 'avfx' }), ms = el('div', { cls: 'msg' }), go = el('button', { style: 'margin-top:10px;width:100%', txt: 'Publicar aviso' });
      Object.keys(publicos).forEach(function (k) { pb.appendChild(el('option', { value: k, txt: publicos[k] })); });
      go.onclick = function () {
        ms.style.color = ''; ms.textContent = ''; var f = ''; if (ex.value) { var p = ex.value.split('-'); f = p[2] + '/' + p[1] + '/' + p[0]; } go.disabled = true;
        api('avisocriar', { titulo: ti.value, texto: tx.value, publico: pb.value, expira: f, fixado: fx.checked }).then(function (r) { go.disabled = false; if (!r.ok) { ms.textContent = r.msg; return; } telaAvisos(); })
          .catch(function (e) { go.disabled = false; ms.textContent = offline(e) ? 'Sem internet.' : 'Não foi possível publicar.'; });
      };
      return el('div', { cls: 'card' }, [el('h2', { txt: 'Novo aviso' }), el('label', { txt: 'Título' }), ti, el('label', { txt: 'Texto' }), tx, el('label', { txt: 'Para quem' }), pb, el('label', { txt: 'Válido até (opcional)' }), ex, el('div', { style: 'display:flex;align-items:center;gap:8px;margin-top:12px' }, [(fx.style.width = 'auto', fx), el('span', { txt: 'Fixar no topo' })]), go, ms]);
    }
    api('avisos').then(function (d) {
      box.textContent = ''; var visto = avVisto(), maior = visto;
      if (d.pode) box.appendChild(form(d.publicos));
      if (!d.itens.length) box.appendChild(el('div', { cls: 'card muted', txt: 'Nenhum aviso no momento.' }));
      d.itens.forEach(function (a) {
        if (a.ts > maior) maior = a.ts;
        var k = [el('b', { txt: (a.fixado ? '📌 ' : '') + a.titulo + (a.ts > visto ? '  • novo' : '') }), el('div', { style: 'white-space:pre-wrap;margin:6px 0', txt: a.texto }),
          el('div', { cls: 'muted', txt: a.data + ' · ' + a.autor + (d.pode ? ' · para: ' + d.publicos[a.publico] : '') + (a.expira ? ' · até ' + a.expira : '') + (a.expirado ? ' (expirado)' : '') })];
        if (d.pode) { var ex = el('button', { cls: 'sec', style: 'margin-top:8px', txt: 'Excluir' }); ex.onclick = function () { if (confirm('Excluir este aviso?')) api('avisoexcluir', { id: a.id }).then(function () { telaAvisos(); }); }; k.push(ex); }
        box.appendChild(el('div', { cls: 'card' }, k));
      });
      avMarca(maior);
      var bs = document.querySelectorAll('.tabs button'); tabN(S.perfil === 'aluno' ? 'Diário' : 'Avisos', 0);
    }).catch(function (e) { box.textContent = ''; box.appendChild(erroBox(e)); });
  }
  // ---------- MURAL ESCOLAR (v26) ----------
  var MUR_MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var MUR_DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  var MUR_SELO = { TRIO: ['TRIO GESTOR', '#0B1F4B', '#FFD41F'], ADM: ['ADMINISTRATIVO', '#475569', '#fff'], PROF: ['PROFESSOR', '#1E88E5', '#fff'], CONSELHO: ['CONSELHO DE CLASSE', '#7A1F2B', '#FFD41F'] };
  var MUR_CAT_COR = { AVISO: '#EF6C00', COMUNICADO: '#0288D1', EVENTO: '#7C3AED', PROVA: '#C62828', DOCUMENTO: '#1E7B4F', DESTAQUE: '#BE185D' };
  function murDataBR(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : ''; }
  function murTam(b) { b = Number(b) || 0; return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function murIsoDe(d) { var m = d.getMonth() + 1, dd = d.getDate(); return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd; }
  function murLerB64(file) { return new Promise(function (ok, no) { var fr = new FileReader(); fr.onload = function () { ok(String(fr.result).split(',')[1] || ''); }; fr.onerror = no; fr.readAsDataURL(file); }); }
  // reduz imagem (foto de celular pesa muito): retorna {nome, b64, tam}
  function murImagem(file, maxW, maxH, cobre, q) {
    return new Promise(function (ok, no) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var w = im.width, h = im.height, c = document.createElement('canvas'), x = c.getContext('2d');
        if (cobre) { c.width = maxW; c.height = maxH; var k = Math.max(maxW / w, maxH / h), sw = maxW / k, sh2 = maxH / k; x.fillStyle = '#fff'; x.fillRect(0, 0, maxW, maxH); x.drawImage(im, (w - sw) / 2, (h - sh2) / 2, sw, sh2, 0, 0, maxW, maxH); }
        else { var f = Math.min(1, maxW / w, maxH / h); c.width = Math.round(w * f); c.height = Math.round(h * f); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); }
        URL.revokeObjectURL(u); var du = c.toDataURL('image/jpeg', q || 0.82), b = du.split(',')[1]; ok({ nome: String(file.name || 'imagem').replace(/\.[^.]+$/, '') + '.jpg', b64: b, tam: Math.round(b.length * 3 / 4) });
      };
      im.onerror = function () { URL.revokeObjectURL(u); no(new Error('Imagem inválida')); }; im.src = u;
    });
  }
  function murFaixaImg(img, id) {
    var key = 'mur_faixa_' + id, v = ''; try { v = localStorage.getItem(key) || ''; } catch (e) { }
    if (v) { img.src = v; return; }
    api('muralfaixa').then(function (r) { if (!r.ok) return; var u = 'data:image/jpeg;base64,' + r.dados; img.src = u; try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('mur_faixa_') === 0 && k !== key) localStorage.removeItem(k); }); localStorage.setItem(key, u); } catch (e) { } }).catch(function () { });
  }
  function murAbreAnexo(cardId, a, msg) {
    msg.textContent = 'Abrindo ' + a.nome + '…';
    api('muralbaixar', { id: cardId, anexo: a.id }).then(function (r) {
      if (!r.ok) { msg.textContent = r.msg || 'Não foi possível abrir.'; return; }
      msg.textContent = '';
      var bin = atob(r.dados), arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var blob = new Blob([arr], { type: r.mime || 'application/octet-stream' });
      if (/^image\//.test(r.mime)) { var sh = janelaCheia(a.nome); sh.appendChild(el('img', { src: URL.createObjectURL(blob), style: 'width:100%;border-radius:10px', alt: a.nome })); sh.appendChild(botaoCor('⬇ Salvar imagem', '#1E88E5', function () { baixar(blob, a.nome); })); }
      else baixar(blob, a.nome);
    }).catch(function (e) { msg.textContent = offline(e) ? 'Sem internet.' : 'Não foi possível abrir o arquivo.'; });
  }
  function murArqChip(cardId, a, msg) {
    var b = el('button', { cls: 'mur-arq' }, [el('span', { cls: 'ext', txt: String(a.ext || 'arq').toUpperCase().slice(0, 4) }), el('span', { cls: 'nm', txt: a.nome }), el('small', { txt: murTam(a.tam) })]);
    b.onclick = function (ev) { ev.stopPropagation(); murAbreAnexo(cardId, a, msg); }; return b;
  }
  var murEstado = { filtro: 'todos', dia: '', pasta: '' };
  function telaMural() {
    limpaTimers(); $app.textContent = '';
    $app.appendChild(topo('Mural escolar'));
    var box = el('div', { cls: 'mur' }); $app.appendChild(box); box.appendChild(el('div', { cls: 'card muted', txt: 'Carregando o mural…' }));
    var D = null;
    function carrega() { api('murallista', { arquivo: murEstado.filtro === 'historico' }).then(function (d) { D = d; monta(); badgeMural(d.naoLidos); }).catch(function (e) { box.textContent = ''; box.appendChild(erroBox(e)); }); }
    function monta() {
      box.textContent = '';
      // cabecalho: logo + nome do mural (+ faixa)
      var hd = el('div', { cls: 'mur-hd' }, [el('img', { src: 'icons/logo-cempfb.png', alt: 'CEMPFB' }), el('div', {}, [el('small', { txt: 'CENTRO EDUCA MAIS PADRE FÁBIO BERTAGNOLLI' }), el('b', { txt: D.nome })])]);
      if (D.ehGestao) { var cg = el('button', { cls: 'mur-cfg', txt: '⚙', title: 'Nome e faixa do mural' }); cg.onclick = function () { murConfig(D, carrega); }; hd.appendChild(cg); }
      box.appendChild(hd);
      if (D.faixaId) { var fi = el('img', { cls: 'mur-faixa', alt: '' }); box.appendChild(fi); murFaixaImg(fi, D.faixaId); }
      // semana esmaecida: orienta mes, semana e dia
      var h = D.hoje.split('-'), hj = new Date(Number(h[0]), Number(h[1]) - 1, Number(h[2]), 12), dow = (hj.getDay() + 6) % 7, seg = new Date(hj.getTime()); seg.setDate(seg.getDate() - dow);
      var marca = {}; D.itens.forEach(function (x) { if (x.dataRef) marca[x.dataRef] = (marca[x.dataRef] || 0) + 1; });
      var sem = el('div', { cls: 'mur-sem' }), dias = el('div', { cls: 'dias' }), fim = new Date(seg.getTime()); fim.setDate(fim.getDate() + 6);
      sem.appendChild(el('div', { cls: 'mes', txt: MUR_MESES[hj.getMonth()].toUpperCase() })); sem.appendChild(el('div', { cls: 'ano', txt: String(hj.getFullYear()) }));
      for (var i = 0; i < 7; i++) {
        (function (i) {
          var d = new Date(seg.getTime()); d.setDate(d.getDate() + i); var iso = murIsoDe(d), b = el('button', { cls: 'dia' + (iso === D.hoje ? ' hoje' : '') + (murEstado.dia === iso ? ' sel' : '') + (i > 4 ? ' fds' : '') }, [el('small', { txt: MUR_DIAS[i] }), el('b', { txt: String(d.getDate()) }), el('i', { cls: marca[iso] ? 'pt' : '' })]);
          b.onclick = function () { murEstado.dia = murEstado.dia === iso ? '' : iso; monta(); }; dias.appendChild(b);
        })(i);
      }
      sem.appendChild(dias); sem.appendChild(el('div', { cls: 'leg', txt: 'Semana de ' + seg.getDate() + ' a ' + fim.getDate() + ' de ' + MUR_MESES[fim.getMonth()] + (murEstado.dia ? ' · filtrando ' + murDataBR(murEstado.dia) + ' (toque de novo para limpar)' : '') })); box.appendChild(sem);
      // pastas: mural da escola e mural da turma, ja visiveis com contador e previa
      if (!murEstado.pasta) { var ne0 = 0, nt0 = 0; D.itens.forEach(function (x) { if (!x.lido && !x.agendado) { if (x.grupo === 'TURMA') nt0++; else ne0++; } }); murEstado.pasta = (!ne0 && nt0) ? 'turma' : 'escola'; }
      var pastas = el('div', { cls: 'mur-pastas' });
      [['escola', '🏫', 'Da escola', 'ESCOLA'], ['turma', '👥', D.turmaNome ? 'Minha turma · ' + D.turmaNome : 'Das turmas', 'TURMA']].forEach(function (p) {
        var its = D.itens.filter(function (x) { return x.grupo === p[3] && !x.agendado; }), nn = its.filter(function (x) { return !x.lido; }).length, ult = its.filter(function (x) { return !x.lido; })[0] || its[0];
        var b = el('button', { cls: 'pasta' + (murEstado.pasta === p[0] ? ' on' : '') }, [el('span', { cls: 'pi', txt: p[1] }), el('span', { cls: 'pt' }, [el('b', { txt: p[2] }), el('small', { txt: ult ? ult.titulo : 'Nada por aqui' })])]);
        if (nn) b.appendChild(el('span', { cls: 'pn', txt: String(nn) }));
        b.onclick = function () { murEstado.pasta = p[0]; murEstado.dia = ''; monta(); }; pastas.appendChild(b);
      });
      box.appendChild(pastas);
      // filtros
      var nArq = 0; D.itens.forEach(function (x) { if (x.grupo === (murEstado.pasta === 'turma' ? 'TURMA' : 'ESCOLA')) nArq += x.anexos.length; });
      var fs = [['todos', 'Todos'], ['naolidos', 'Não lidos' + (D.naoLidos ? ' (' + D.naoLidos + ')' : '')], ['fixados', 'Fixados'], ['arquivos', 'Bolsa de arquivos' + (nArq ? ' (' + nArq + ')' : '')]]; if (D.pode || D.ehGestao) fs.push(['historico', 'Arquivo']);
      var fb = el('div', { cls: 'mur-fil' }); fs.forEach(function (f) { var b = el('button', { cls: 'ch' + (murEstado.filtro === f[0] ? ' on' : ''), txt: f[1] }); b.onclick = function () { var antes = murEstado.filtro; murEstado.filtro = f[0]; if (antes === 'historico' || f[0] === 'historico') carrega(); else monta(); }; fb.appendChild(b); }); box.appendChild(fb);
      if (D.pode && murEstado.filtro !== 'historico') { var nv = el('button', { cls: 'mur-novo', txt: '+ Novo card no mural' }); nv.onclick = function () { murEditor(D, null, carrega); }; box.appendChild(nv); }
      var msg = el('div', { cls: 'msg' }); box.appendChild(msg);
      var itens = D.itens.filter(function (x) { if (x.grupo !== (murEstado.pasta === 'turma' ? 'TURMA' : 'ESCOLA')) return false; if (murEstado.dia && x.dataRef !== murEstado.dia) return false; if (murEstado.filtro === 'naolidos') return !x.lido && !x.agendado; if (murEstado.filtro === 'fixados') return x.fixado; return true; });
      if (murEstado.filtro === 'arquivos') { murBolsa(box, itens, msg); return; }
      if (!itens.length) box.appendChild(el('div', { cls: 'card muted', txt: murEstado.filtro === 'historico' ? 'Nada no arquivo ainda.' : murEstado.dia ? 'Nenhum card para este dia.' : murEstado.filtro === 'todos' ? (murEstado.pasta === 'turma' ? 'Nenhum card da turma por enquanto.' : 'Nenhum card da escola por enquanto.') : murEstado.filtro === 'naolidos' ? '✔ Você leu tudo.' : 'O mural está vazio por enquanto.' }));
      itens.forEach(function (x) { box.appendChild(murCard(x, D, msg, monta, carrega)); });
    }
    carrega();
  }
  function murBolsa(box, itens, msg) {
    var linhas = []; itens.forEach(function (x) { x.anexos.forEach(function (a) { linhas.push([x, a]); }); });
    box.appendChild(el('div', { cls: 'mur-bolsa-t', txt: 'Bolsa de arquivos: tudo o que a escola e os professores anexaram nos cards' }));
    if (!linhas.length) { box.appendChild(el('div', { cls: 'card muted', txt: 'Nenhum arquivo no mural agora.' })); return; }
    linhas.forEach(function (p) { var x = p[0], a = p[1]; box.appendChild(el('div', { cls: 'mur-brow' }, [murArqChip(x.id, a, msg), el('small', { txt: x.titulo + ' · ' + x.autor + ' · ' + x.criado.slice(0, 5) })])); });
  }
  function murCard(x, D, msg, repinta, recarrega) {
    var sl = MUR_SELO[x.pub] || MUR_SELO.PROF, aberto = false, cor = MUR_CAT_COR[x.cat] || '#0B1F4B';
    var card = el('div', { cls: 'mur-card' + (x.lido ? ' lido' : ' novo') + (x.fixado ? ' fix' : '') + (x.vencido ? ' venc' : ''), style: 'border-top-color:' + cor });
    var selo = el('span', { cls: 'selo', style: 'background:' + sl[1] + ';color:' + sl[2], txt: sl[0] }), cat = el('span', { cls: 'cat', style: 'background:' + cor + '1F;color:' + cor, txt: x.catTxt });
    var top = el('div', { cls: 'mur-top' }, [selo, cat]); if (x.fixado) top.appendChild(el('span', { cls: 'pin', txt: '📌' })); if (!x.lido && !x.agendado) top.appendChild(el('span', { cls: 'nv', txt: 'NOVO' })); if (x.agendado) top.appendChild(el('span', { cls: 'ag', txt: 'AGENDADO ' + murDataBR(x.inicio) })); if (x.vencido) top.appendChild(el('span', { cls: 'ag', txt: 'ENCERRADO' }));
    card.appendChild(top); card.appendChild(el('h3', { txt: x.titulo }));
    var tx = el('div', { cls: 'mur-tx', txt: x.texto }); card.appendChild(tx);
    if (x.dataRef) card.appendChild(el('div', { cls: 'mur-ref', txt: '📅 ' + murDataBR(x.dataRef) }));
    var ax = el('div', { cls: 'mur-ax' }); x.anexos.forEach(function (a) { ax.appendChild(murArqChip(x.id, a, msg)); }); if (x.anexos.length) card.appendChild(ax);
    card.appendChild(el('div', { cls: 'mur-meta', txt: (x.pub === 'PROF' || x.pub === 'ADM' ? x.autor + ' · ' : '') + x.criado.slice(0, 10) + (x.expira ? ' · até ' + murDataBR(x.expira) : '') + ((D.ehGestao || x.meu) ? ' · para: ' + x.alvoTxt : '') }));
    var ac = el('div', { cls: 'mur-ac' }); card.appendChild(ac);
    function acoes() {
      ac.textContent = '';
      if (x.ciencia && !x.vencido) { if (x.ciente) ac.appendChild(el('span', { cls: 'ok', txt: '✔ Ciência registrada' })); else { var ci = el('button', { cls: 'prim', txt: 'Estou ciente' }); ci.onclick = function (ev) { ev.stopPropagation(); ci.disabled = true; api('muralvisto', { id: x.id, ciente: true }).then(function () { x.ciente = true; x.lido = true; acoes(); }).catch(function (e) { ci.disabled = false; msg.textContent = erroTxt(e); }); }; ac.appendChild(ci); } }
      if (x.stat) { var st = el('button', { cls: 'sec', txt: '👁 Lido por ' + x.stat.vistos + ' de ' + x.stat.total + (x.ciencia ? ' · ciência ' + x.stat.cientes : '') }); st.onclick = function (ev) { ev.stopPropagation(); murLeitores(x); }; ac.appendChild(st); }
      if (x.meu || D.ehGestao) {
        var ed = el('button', { cls: 'sec', txt: 'Editar' }); ed.onclick = function (ev) { ev.stopPropagation(); murEditor(D, x, recarrega); }; ac.appendChild(ed);
        var rm = el('button', { cls: 'sec', txt: 'Remover' }); rm.onclick = function (ev) { ev.stopPropagation(); if (confirm('Remover este card do mural?')) api('muralremover', { id: x.id }).then(recarrega).catch(function (e) { msg.textContent = erroTxt(e); }); }; ac.appendChild(rm);
      }
      if (D.ehGestao) { var fx = el('button', { cls: 'sec', txt: x.fixado ? 'Desafixar' : '📌 Fixar' }); fx.onclick = function (ev) { ev.stopPropagation(); api('muralfixar', { id: x.id, fixar: !x.fixado }).then(recarrega).catch(function (e) { msg.textContent = erroTxt(e); }); }; ac.appendChild(fx); }
    }
    function abre() {
      if (aberto) return; aberto = true; card.classList.add('aberto'); acoes();
      if (!x.lido && !x.agendado) api('muralvisto', { id: x.id }).then(function () { x.lido = true; card.classList.remove('novo'); card.classList.add('lido'); var nv = card.querySelector('.nv'); if (nv) nv.remove(); if (D.naoLidos > 0) { D.naoLidos--; badgeMural(D.naoLidos); } }).catch(function () { });
    }
    card.onclick = function () { if (aberto) { aberto = false; card.classList.remove('aberto'); ac.textContent = ''; } else abre(); };
    return card;
  }
  function murLeitores(x) {
    var sh = janelaCheia('Quem leu: ' + x.titulo), box = el('div', { txt: 'Carregando…' }); sh.appendChild(box);
    api('muralleitores', { id: x.id }).then(function (r) {
      box.textContent = ''; if (!r.ok) { box.textContent = r.msg || 'Não foi possível carregar.'; return; }
      var aba = 'faltam';
      function pinta() {
        box.textContent = '';
        var t = el('div', { cls: 'mur-ltabs' }), b1 = el('button', { cls: 'ch' + (aba === 'faltam' ? ' on' : ''), txt: 'Faltam (' + r.faltam.length + ')' }), b2 = el('button', { cls: 'ch' + (aba === 'leram' ? ' on' : ''), txt: 'Leram (' + r.leram.length + ')' });
        b1.onclick = function () { aba = 'faltam'; pinta(); }; b2.onclick = function () { aba = 'leram'; pinta(); }; t.appendChild(b1); t.appendChild(b2); box.appendChild(t);
        box.appendChild(el('div', { cls: 'muted', txt: r.leram.length + ' de ' + r.total + ' já abriram este card' + (r.ciencia ? '; ' + r.leram.filter(function (p) { return p.ciente; }).length + ' deram ciência' : '') + '.' }));
        var lista = aba === 'faltam' ? r.faltam : r.leram, turma = '';
        if (aba === 'faltam' && lista.length) { var cp = el('button', { cls: 'sec', style: 'margin:8px 0', txt: 'Copiar nomes de quem falta' }); cp.onclick = function () { copiar(lista.map(function (p) { return p.nome + ' (' + p.turma + ')'; }).join('\n'), 'Lista copiada'); }; box.appendChild(cp); }
        lista.forEach(function (p) { if (p.turma !== turma) { turma = p.turma; box.appendChild(el('div', { cls: 'mt-sec', txt: String(turma).toUpperCase() })); } box.appendChild(el('div', { cls: 'mt-pp' }, [el('b', { txt: p.nome }), el('small', { txt: aba === 'leram' ? ('lido em ' + p.quando + (p.ciente ? ' · ciente' : '')) : 'ainda não abriu' })])); });
        if (!lista.length) box.appendChild(el('div', { cls: 'card muted', txt: aba === 'faltam' ? '✔ Todos já leram.' : 'Ninguém abriu ainda.' }));
      }
      pinta();
    }).catch(function (e) { box.textContent = ''; box.appendChild(erroBox(e)); });
  }
  function murConfig(D, volta) {
    var sh = janelaCheia('Nome e faixa do mural'), box = el('div'); sh.appendChild(box);
    var nome = el('input', { cls: 'fi', maxlength: '40', value: D.nome }), msg = el('div', { cls: 'msg' }), fi = el('input', { type: 'file', accept: 'image/png,image/jpeg', style: 'display:none' }), prev = el('img', { cls: 'mur-faixa', alt: '', style: D.faixaId ? '' : 'display:none' }), novaB64 = '';
    if (D.faixaId) murFaixaImg(prev, D.faixaId);
    box.appendChild(el('label', { cls: 'mt-lb', txt: 'Nome do mural (aparece no topo)' })); box.appendChild(nome);
    box.appendChild(el('label', { cls: 'mt-lb', txt: 'Faixa personalizada (opcional): uma imagem larga, como um banner da campanha do mês' })); box.appendChild(prev);
    var esc = el('button', { cls: 'sec', style: 'width:100%;margin-top:6px', txt: 'Escolher imagem JPG ou PNG' }); esc.onclick = function () { fi.click(); }; box.appendChild(esc); box.appendChild(fi);
    fi.onchange = function () { var f = fi.files[0]; if (!f) return; msg.textContent = 'Ajustando a imagem…'; murImagem(f, 1200, 240, true, 0.8).then(function (r) { novaB64 = r.b64; prev.src = 'data:image/jpeg;base64,' + r.b64; prev.style.display = ''; msg.textContent = 'Faixa pronta (' + murTam(r.tam) + '). Toque em Salvar.'; }).catch(function () { msg.textContent = 'Imagem inválida.'; }); };
    var go = el('button', { cls: 'prim', style: 'margin-top:10px;width:100%', txt: 'Salvar' }), lim = el('button', { cls: 'sec', style: 'margin-top:8px;width:100%', txt: 'Tirar a faixa' });
    go.onclick = function () { go.disabled = true; api('muralconfigsalvar', { nome: nome.value, faixa: novaB64 }).then(function (r) { go.disabled = false; if (!r.ok) { msg.textContent = r.msg; return; } toast('Mural atualizado'); var fx = sh.querySelector('.fechar'); if (fx) fx.click(); volta(); }).catch(function (e) { go.disabled = false; msg.textContent = erroTxt(e); }); };
    lim.onclick = function () { api('muralconfigsalvar', { limparFaixa: true }).then(function () { toast('Faixa retirada'); var fx = sh.querySelector('.fechar'); if (fx) fx.click(); volta(); }).catch(function (e) { msg.textContent = erroTxt(e); }); };
    box.appendChild(go); if (D.faixaId) box.appendChild(lim); box.appendChild(msg);
  }
  function murEditor(D, x, volta) {
    var P = D.pode, sh = janelaCheia(x ? 'Editar card' : 'Novo card no mural'), box = el('div', { cls: 'mur-ed' }); sh.appendChild(box);
    var cat = selectOf(Object.keys(D.cats).map(function (k) { return [k, D.cats[k]]; }), x ? x.cat : 'AVISO'), tit = el('input', { cls: 'fi', maxlength: '80', placeholder: 'Título do card', value: x ? x.titulo : '' }), tx = el('textarea', { cls: 'fi', rows: '5', maxlength: '1200', placeholder: 'Escreva o texto (até 1200 letras)' }); tx.value = x ? x.texto : '';
    var msg = el('div', { cls: 'msg' });
    // para quem: bolinhas, varios murais de uma vez (cada publicador dentro do seu poder)
    var sel = {}, dbox = el('div', { cls: 'mur-dest' }), alcance = el('div', { cls: 'mur-alc' });
    if (x) (x.destinos || []).forEach(function (t) { sel[t] = 1; }); else if (!P.destinos.some(function (d) { return d.k === 'TODOS'; })) { var tt = P.destinos.filter(function (d) { return d.turma; }); if (tt.length === 1) sel[tt[0].k] = 1; } 
    function cobre(k) { if (sel.TODOS && k !== 'TODOS') return true; if (sel.ALUNOS && k.indexOf('T:') === 0) return true; return false; }
    function reach() {
      var pa = sel.TODOS || sel.ALUNOS ? P.totais.alunos : 0, pr = (sel.TODOS || sel.PROFESSORES) ? P.totais.profs : 0;
      if (!pa) P.destinos.forEach(function (d) { if (d.turma && sel[d.k]) pa += d.n; });
      return pa + pr;
    }
    function pintaD() {
      dbox.textContent = '';
      function grupo(rot, lista) {
        if (!lista.length) return; dbox.appendChild(el('div', { cls: 'gr', txt: rot })); var w = el('div', { cls: 'bol' });
        lista.forEach(function (d) {
          var on = !!sel[d.k], cv = cobre(d.k), b = el('button', { cls: 'mur-dot' + ((on || cv) ? ' on' : '') + (cv ? ' cv' : ''), type: 'button' }, [el('i'), el('span', { txt: d.rot }), el('small', { txt: String(d.n) })]);
          b.onclick = function () { if (cv) return; if (sel[d.k]) delete sel[d.k]; else sel[d.k] = 1; if (d.k === 'TODOS' && sel.TODOS) { delete sel.ALUNOS; delete sel.PROFESSORES; P.destinos.forEach(function (z) { if (z.turma) delete sel[z.k]; }); } if (d.k === 'ALUNOS' && sel.ALUNOS) P.destinos.forEach(function (z) { if (z.turma) delete sel[z.k]; }); pintaD(); }; w.appendChild(b);
        });
        dbox.appendChild(w);
      }
      grupo('MURAIS DA ESCOLA', P.destinos.filter(function (d) { return !d.turma; })); var tl = P.destinos.filter(function (d) { return d.turma; }); grupo('TURMAS', tl);
      if (tl.length > 1 && !cobre(tl[0].k)) { var tdas = el('button', { cls: 'mur-todas', type: 'button', txt: tl.every(function (d) { return sel[d.k]; }) ? 'Desmarcar as turmas' : 'Marcar todas as turmas' }); tdas.onclick = function () { var all = tl.every(function (d) { return sel[d.k]; }); tl.forEach(function (d) { if (all) delete sel[d.k]; else sel[d.k] = 1; }); pintaD(); }; dbox.appendChild(tdas); }
      var n = reach(), ks = Object.keys(sel).length; alcance.textContent = ks ? (sel.TODOS || sel.ALUNOS ? '(Para escolher só alguns murais, desmarque “' + (sel.TODOS ? 'Toda a escola' : 'Todos os alunos') + '”.) ' : '') + '📣 Vai aparecer em ' + (sel.TODOS ? 'toda a escola' : ks + ' mural' + (ks > 1 ? 'es' : '')) + ' · cerca de ' + n + ' pessoa' + (n === 1 ? '' : 's') : 'Marque onde o card vai aparecer.';
    }
    pintaD();
    var dref = el('input', { cls: 'fi', type: 'date', value: x ? x.dataRef : '' }), ini = el('input', { cls: 'fi', type: 'date', value: x ? x.inicio : D.hoje, min: D.hoje });
    var dias = selectOf(P.dias.map(function (n) { return [String(n), n === 0 ? 'Sem prazo (fica no mural)' : n + ' dias']; }), '15'), fx = el('input', { type: 'checkbox' }), ci = el('input', { type: 'checkbox' }); fx.checked = x ? x.fixado : false; ci.checked = x ? x.ciencia : false; var av = el('input', { type: 'checkbox' });
    function linhaChk(inp, t) { return el('label', { cls: 'mur-chk' }, [inp, el('span', { txt: t })]); }
    [el('label', { cls: 'mt-lb', txt: 'Tipo' }), cat, el('label', { cls: 'mt-lb', txt: 'Título' }), tit, el('label', { cls: 'mt-lb', txt: 'Texto' }), tx, el('label', { cls: 'mt-lb', txt: 'Onde publicar (marque quantos quiser)' }), dbox, alcance,
      el('label', { cls: 'mt-lb', txt: 'Data do evento ou prazo (opcional: aparece marcada na semana do mural)' }), dref, el('label', { cls: 'mt-lb', txt: 'Publicar a partir de' }), ini, el('label', { cls: 'mt-lb', txt: 'Fica no mural por' }), dias].forEach(function (n) { box.appendChild(n); });
    if (x) { dias.value = x.expira ? '' : '0'; if (x.expira) { var dd = Math.round((new Date(x.expira + 'T12:00') - new Date(x.inicio + 'T12:00')) / 86400000); dias.value = String(P.dias.indexOf(dd) >= 0 ? dd : 15); } }
    if (P.fixar) box.appendChild(linhaChk(fx, 'Fixar no topo do mural')); box.appendChild(linhaChk(ci, 'Pedir ciência (a pessoa toca em “Estou ciente”)')); if (!x) box.appendChild(linhaChk(av, 'Avisar no celular (aviso curto para quem ativou os avisos)'));
    // anexos
    var ja = x ? x.anexos.slice() : [], novos = [], axBox = el('div', { cls: 'mur-axed' }), fi = el('input', { type: 'file', multiple: 'multiple', accept: '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.png,.jpg,.jpeg', style: 'display:none' });
    function pintaAx() {
      axBox.textContent = '';
      ja.forEach(function (a) { var rm = el('button', { cls: 'mt-rm', txt: '×' }); rm.onclick = function () { if (!confirm('Tirar o arquivo ' + a.nome + '?')) return; api('muralanexodel', { id: x.id, anexo: a.id }).then(function () { ja = ja.filter(function (z) { return z.id !== a.id; }); pintaAx(); }).catch(function (e) { msg.textContent = erroTxt(e); }); }; axBox.appendChild(el('div', { cls: 'mur-axl' }, [el('span', { cls: 'ext', txt: String(a.ext).toUpperCase().slice(0, 4) }), el('span', { cls: 'nm', txt: a.nome }), el('small', { txt: murTam(a.tam) }), rm])); });
      novos.forEach(function (n, k) { var rm = el('button', { cls: 'mt-rm', txt: '×' }); rm.onclick = function () { novos.splice(k, 1); pintaAx(); }; axBox.appendChild(el('div', { cls: 'mur-axl novo' }, [el('span', { cls: 'ext', txt: 'NOVO' }), el('span', { cls: 'nm', txt: n.nome }), el('small', { txt: murTam(n.tam) }), rm])); });
    }
    var add = el('button', { cls: 'mt-add', txt: '+ Anexar arquivo (até ' + P.maxAnexos + ', ' + P.mb + ' MB cada)' }); add.onclick = function () { if (ja.length + novos.length >= P.maxAnexos) { msg.textContent = 'Máximo de ' + P.maxAnexos + ' arquivos por card.'; return; } fi.click(); };
    fi.onchange = function () {
      var fs = Array.prototype.slice.call(fi.files); fi.value = ''; msg.textContent = '';
      fs.reduce(function (p, f) { return p.then(function () {
        if (ja.length + novos.length >= P.maxAnexos) return;
        if (/^image\//.test(f.type)) return murImagem(f, 1800, 1800, false, 0.82).then(function (r) { novos.push(r); });
        if (f.size > P.mb * 1048576) { msg.textContent = f.name + ' passa de ' + P.mb + ' MB.'; return; }
        return murLerB64(f).then(function (b) { novos.push({ nome: f.name, b64: b, tam: f.size }); });
      }); }, Promise.resolve()).then(pintaAx).catch(function () { msg.textContent = 'Não consegui ler o arquivo.'; });
    };
    box.appendChild(el('label', { cls: 'mt-lb', txt: 'Arquivos do card (PDF, Word, Excel, PowerPoint, imagens)' })); box.appendChild(axBox); box.appendChild(add); box.appendChild(fi); pintaAx();
    var go = el('button', { cls: 'mt-save', txt: x ? 'Salvar alterações' : 'Publicar no mural' }); box.appendChild(msg); box.appendChild(el('div', { cls: 'mt-bar' }, [go]));
    go.onclick = function () {
      go.disabled = true; msg.textContent = 'Salvando…';
      api('muralsalvar', { id: x ? x.id : '', cat: cat.value, titulo: tit.value, texto: tx.value, destinos: Object.keys(sel).filter(function (k) { return sel[k]; }), dataRef: dref.value, inicio: ini.value, dias: Number(dias.value), fixado: fx.checked, ciencia: ci.checked, avisar: !x && av.checked }).then(function (r) {
        if (!r.ok) { go.disabled = false; msg.textContent = r.msg; return; }
        return novos.reduce(function (p, n, k) { return p.then(function () { msg.textContent = 'Enviando arquivo ' + (k + 1) + ' de ' + novos.length + '…'; return api('muralanexo', { id: r.id, nome: n.nome, dados: n.b64 }).then(function (z) { if (!z.ok) throw new Error(z.msg || 'Arquivo não aceito'); }); }); }, Promise.resolve()).then(function () { toast(x ? 'Card atualizado' : ((r.push && r.push.msg) || 'Publicado no mural')); var f = sh.querySelector('.fechar'); if (f) f.click(); volta(); });
      }).catch(function (e) { go.disabled = false; msg.textContent = (e && e.message && e.message.indexOf('Failed') < 0 && !offline(e)) ? erroTxt(e) : 'Sem internet ou arquivo grande demais. O card foi salvo; edite-o para anexar de novo.'; });
    };
  }
  function badgeMural(n) {
    try { tabN('Mural', n); } catch (e) { }
  }
  // ---------- trocar PIN (sem e-mail) ----------
  function telaTrocarPin() {
    limpaTimers(); var nav = document.querySelector('.tabs'); if (nav) nav.style.display = 'none';
    var atual = el('input', { type: 'password', maxlength: '12', autocomplete: 'current-password' }), novo = el('input', { type: 'password', maxlength: '12', autocomplete: 'new-password' }), rep = el('input', { type: 'password', maxlength: '12', autocomplete: 'new-password' });
    var mostrar = el('input', { type: 'checkbox', id: 'ver' }); mostrar.onchange = function () { [atual, novo, rep].forEach(function (i) { i.type = mostrar.checked ? 'text' : 'password'; }); };
    var msg = el('div', { cls: 'msg' }), ok = el('button', { txt: 'Salvar novo PIN' }), cancel = el('button', { cls: 'sec', style: 'margin-top:8px;width:100%', txt: 'Cancelar' });
    function volta() { if (nav) nav.style.display = ''; iniciar(); }
    cancel.onclick = volta;
    function aviso(t) { msg.style.color = ''; msg.textContent = t; msg.className = 'msg pinerr'; try { msg.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { } }
    ok.onclick = function () {
      msg.style.color = ''; msg.textContent = '';
      if (novo.value.length < 4 || novo.value.length > 12) { aviso('O novo PIN deve ter de 4 a 12 caracteres.'); return; }
      if (!/^[\x21-\x7E]+$/.test(novo.value)) { aviso('Use letras sem acento, números e símbolos (@ # ! ...). Sem espaços e sem acentos.'); return; }
      if (/^\d+$/.test(novo.value) && novo.value.length > 6) { aviso('PIN só de números: no máximo 6 dígitos. Com letras e números pode ter até 12.'); return; }
      if (novo.value !== rep.value) { aviso('Os dois campos do novo PIN não são iguais.'); return; }
      ok.disabled = true;
      api('trocarpin', { atual: atual.value, novo: novo.value }).then(function (r) {
        ok.disabled = false;
        if (!r.ok) { aviso(r.msg); return; }
        S.trocado = true; sessionStorage.setItem('pt', '1'); msg.style.color = '#1B7F3B'; msg.textContent = 'PIN alterado! Use o novo PIN no próximo acesso.'; ok.style.display = 'none'; cancel.textContent = 'Voltar';
      }).catch(function (e) { ok.disabled = false; msg.textContent = offline(e) ? 'Sem internet.' : 'Não foi possível salvar: ' + (e && e.message ? e.message : 'erro do servidor') + '. Se persistir, avise o professor Lauenberg.'; });
    };
    $app.textContent = '';
    $app.appendChild(el('div', { cls: 'card' }, [el('h1', { txt: 'Trocar PIN' }), el('div', { cls: 'muted', txt: 'Escolha algo fácil para você lembrar: só números (4 a 6 dígitos) ou letras, números e símbolos como @ # ! (4 a 12 caracteres, sem acento nem espaço). Evite datas óbvias, 1234 e sua matrícula.' }),
      el('label', { txt: 'PIN atual (o da etiqueta ou o último que você usou)' }), atual, el('label', { txt: 'Novo PIN' }), novo, el('label', { txt: 'Repita o novo PIN' }), rep,
      el('label', { style: 'display:flex;gap:8px;align-items:center;margin-top:8px' }, [mostrar, el('span', { txt: 'Mostrar o que estou digitando' })]), msg, el('div', { style: 'margin-top:10px' }, [ok]), cancel,
      el('div', { cls: 'muted', style: 'margin-top:10px', txt: 'Esqueceu o PIN? Procure a coordenação: ela emite um novo.' })]));
  }
  function erroTxt(e) {
    var m = e && e.message;
    if (offline(e)) return 'Sem internet.';
    if (m === 'ACAO_INVALIDA') { var u = String((window.CFG && window.CFG.API_URL) || ''), fim = u.replace(/\/exec.*$/, '').slice(-8); return 'O Apps Script que o app está chamando é antigo e não conhece esta função. O app usa o link terminado em …' + fim + '/exec. Confira se é o mesmo do seu "Código de implantação" (config.js no GitHub) e, em Implantar > Gerenciar implantações > lápis, escolha “Nova versão”.'; }
    if (m === 'SESSAO_EXPIRADA') return 'Sessão expirada. Toque em Sair e entre de novo.';
    return 'Não foi possível carregar.' + (m ? ' (' + m + ')' : '');
  }
  function erroBox(e) { return el('div', { cls: 'msg', txt: erroTxt(e) }); }
  // ---- plano B: monta busca e ficha a partir do que o app ja le (filtros + boletim), sem depender de acao nova no Apps Script ----
  var cacheF = null, cacheT = {};
  function filtrosC() { if (!cacheF) cacheF = api('filtros').catch(function (e) { cacheF = null; throw e; }); return cacheF; }
  function norm(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function alunosViaBoletim() {
    return filtrosC().then(function (d) {
      var vistos = {}, ts = []; d.filtros.forEach(function (f) { if (!vistos[f.turma]) { vistos[f.turma] = 1; ts.push(f); } });
      return Promise.all(ts.map(function (f) {
        if (!cacheT[f.turma]) cacheT[f.turma] = api('boletim', { turma: f.turma, comp: f.comp, bim: f.bim }).then(function (b) { return b.linhas.map(function (l) { return { mat: l.mat, nome: l.nome, turma: f.turma }; }); }).catch(function () { delete cacheT[f.turma]; return []; });
        return cacheT[f.turma];
      })).then(function (a) { return [].concat.apply([], a); });
    });
  }
  function buscaViaBoletim(q) {
    var n = norm(q); return alunosViaBoletim().then(function (all) { return { itens: all.filter(function (a) { return norm(a.nome).indexOf(n) >= 0; }).slice(0, 10) }; });
  }
  function fichaViaBoletim(mat, turma, nome) {
    return filtrosC().then(function (d) {
      var F = d.filtros.filter(function (f) { return f.turma === turma; });
      return Promise.all(F.map(function (f) {
        return api('boletim', { turma: f.turma, comp: f.comp, bim: f.bim }).then(function (b) {
          var me = null, s = 0, n = 0; b.linhas.forEach(function (l) { var m = num(l.media); if (m !== null) { s += m; n++; } if (l.mat === mat) me = l; });
          return me ? { turma: f.turma, comp: f.comp, bim: f.bim, av1: me.av1, rp1: me.rp1, av2: me.av2, media: me.media, sit: me.sit, pend: me.pend, turmaMedia: n ? Math.round(s / n * 10) / 10 : '', _nome: me.nome } : null;
        }).catch(function () { return null; });
      }));
    }).then(function (L) {
      L = L.filter(Boolean).sort(function (a, b) { return (Number(a.bim) - Number(b.bim)) || a.comp.localeCompare(b.comp); });
      if (!L.length) return { ok: false, msg: 'Aluno não encontrado nas notas publicadas.' };
      return { ok: true, mat: mat, nome: nome || L[0]._nome, turma: turma, linhas: L, atualizado: '', faltas: null };
    });
  }

  // ---------- aluno: notas ----------
  function telaNotas() {
    $app.textContent = ''; $app.appendChild(el('div', { cls: 'card', txt: 'Carregando…' }));
    api('aluno').then(function (d) {
      $app.textContent = ''; $app.appendChild(topo('Matrícula ' + d.matricula + ' · ' + d.turma));
      if (d.frase) $app.appendChild(el('div', { cls: 'card', style: 'border-left:4px solid #F5C518' }, [el('div', { cls: 'muted', txt: 'Personagem' }), el('div', { style: 'font-style:italic;color:#0B1F4B;margin-top:4px', txt: d.frase })]));
      if (!d.linhas.length) $app.appendChild(el('div', { cls: 'card', txt: 'Ainda não há notas publicadas para você.' }));
      var bims = {}; d.linhas.forEach(function (l) { (bims[l.bim] = bims[l.bim] || []).push(l); });
      Object.keys(bims).sort().forEach(function (b) {
        var t = el('table', {}, [el('tr', {}, [el('th', { cls: 'l', txt: 'Componente' }), el('th', { txt: 'AV1' }), el('th', { txt: 'RP1' }), el('th', { txt: 'AV2' }), el('th', { txt: 'Média' }), el('th', { txt: 'Situação' })])]);
        bims[b].forEach(function (l) {
          var s = l.media === '' ? 'EM ANDAMENTO' : l.sit;
          t.appendChild(el('tr', {}, [el('td', { cls: 'l', txt: l.comp }), el('td', { txt: fmt(l.av1) }), el('td', { txt: fmt(l.rp1) }), el('td', { txt: fmt(l.av2) }), el('td', { cls: sitCls(s), txt: fmt(l.media) }), el('td', {}, [el('span', { cls: 'chip ' + sitCls(s), txt: s })])]));
          if (l.pend) t.appendChild(el('tr', {}, [el('td', { cls: 'l muted', colspan: '6', txt: '↳ ' + l.pend + ' (ainda não lançada)' })]));
        });
        $app.appendChild(el('div', { cls: 'card' }, [el('h2', { txt: b + 'º bimestre' }), t]));
      });
      if (d.linhas.length) {
        var bp = el('button', { style: 'width:100%;margin-bottom:10px;background:#C62828', txt: '📄 Minha ficha · PDF / JPG' });
        bp.onclick = function () { saidaDoc(fichaDoc(Object.assign({}, d, { mat: d.matricula, nome: d.nome || S.nome }), false), 'Ficha_' + (d.nome || S.nome) + '_' + anoAtual()); };
        $app.insertBefore(bp, $app.children[1] || null);
      }
      if (d.docs.length) { var c = el('div', { cls: 'card' }, [el('h2', { txt: 'Documentos' })]); d.docs.forEach(function (x) { c.appendChild(el('a', { cls: 'doc', href: x.url, target: '_blank', rel: 'noopener', txt: '📄 ' + x.titulo })); }); $app.appendChild(c); }
      $app.appendChild(el('div', { cls: 'muted', txt: 'Dados atualizados em ' + (d.atualizado || '—') + '. Média ≥ 6,0 = aprovado.' }));
    }).catch(function (e) { $app.textContent = ''; $app.appendChild(erroBox(e)); });
  }


  // ---------- boletim em PDF (v9): abre a janela de impressao; o usuario escolhe "Salvar como PDF" ----------
  function esc(t) { return String(t === null || t === undefined ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // Excel padrao dos resultados da prova: codigo (matricula), nome, turma, prova, acertos e nota por componente, nota final e % de acerto
  function xlResultado(c, d) {
    var cols = ['Código (matrícula)', 'Nome do aluno', 'Turma', 'Prova (tipo)', 'Período', 'Avaliação'], fmt = {}, bl = d.blocos;
    bl.forEach(function (b) { cols.push((b.comp.slice(0, 22)) + ' - acertos'); cols.push(b.comp.slice(0, 22) + ' - nota (0 a ' + b.total + ')'); });
    cols.push('Nota final'); cols.push('% de acerto'); fmt[cols.length - 2] = 2; fmt[cols.length - 1] = 3; bl.forEach(function (b, i) { fmt[6 + i * 2 + 1] = 2; });
    var rows = d.itens.map(function (a) {
      var r = [a.mat, a.nome, c.turma, TIPO_NOME[a.tipo] || a.tipo, c.bim + 'º período', AV_ROT[c.av] || c.av], soma = 0, n = 0, ac = 0, nq = 0;
      bl.forEach(function (b) { var ace = a.acertos ? a.acertos[b.n] : null, nt = a.notas[b.n]; r.push(typeof ace === 'number' ? ace : null); r.push(typeof nt === 'number' ? nt : null); if (typeof nt === 'number') { soma += nt; n++; } if (typeof ace === 'number') { ac += ace; nq += b.nq || 0; } });
      r.push(n ? Math.round(soma / n * 100) / 100 : null); r.push(nq ? Math.round(ac / nq * 1000) / 1000 : null); return r;
    });
    var out = [{ nome: 'Resultados', cols: cols, rows: rows, fmt: fmt }];
    if (d.faltam && d.faltam.length) out.push({ nome: 'Ainda não lidos', cols: ['Código (matrícula)', 'Nome do aluno', 'Turma'], rows: d.faltam.map(function (a) { return [a.mat, a.nome, c.turma]; }) });
    return { sheets: out };
  }
  function pdfBoletim(titulo, sub, cab, linhas, kpis, extra, nomeArq, semMedia, xl) {
    var w = cab.map(function (c, i) { return i === 0 ? 3.2 : (i === cab.length - 1 ? 2.4 : 1); });
    saidaDoc({ ano: anoAtual(), titulo: titulo, sub: sub, kpis: kpis, cols: cab, w: w, rows: linhas.map(function (r) { return r.map(function (c) { return (c && c.t !== undefined) ? { t: c.t, c: c.cls } : c; }); }), nota: (extra || '') + (semMedia ? '' : ' Média >= 6,0 = aprovado.'), xl: xl || null }, nomeArq);
  }
  function anoAtual() { return new Date().getFullYear(); }
  function nomeSeguro(t) { return String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 70) || 'documento'; }
  function baixar(blob, nome) {
    var u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = nome; a.style.display = 'none'; document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(u); }, 5000);
  }
  function janela(titulo) {
    var ov = el('div', { cls: 'ov' }), sh = el('div', { cls: 'sheet' }), fe = el('button', { cls: 'sec fechar', txt: '✕ Fechar' });
    pushCamada(function () { ov.remove(); document.body.classList.remove('trava'); });
    fe.onclick = voltaCamada;
    sh.appendChild(el('div', { cls: 'sh-top' }, [el('b', { txt: titulo }), fe])); ov.appendChild(sh); document.body.appendChild(ov); document.body.classList.add('trava');
    ov.onclick = function (e) { if (e.target === ov) fe.onclick(); };
    return sh;
  }
  function janelaCheia(t) { var sh = janela(t); sh.classList.add('tela'); return sh; }
  function botaoCor(txt, cor, fn) { var b = el('button', { cls: 'cb', style: 'background:' + cor, txt: txt }); b.onclick = fn; return b; }
  // abre a janela de saida: pre-visualizacao + salvar PDF (vai direto para Downloads) + salvar JPG + compartilhar
  function saidaDoc(doc, nomeArq) {
    var base = nomeSeguro(nomeArq || doc.titulo), sh = janela(doc.titulo), corpo = el('div', { cls: 'muted', txt: 'Gerando o documento…' }); sh.appendChild(corpo);
    if (!window.DocGen) { corpo.textContent = 'Falta o arquivo docs.js no GitHub. Envie docs.js, atualize o app (2 vezes) e tente de novo.'; return; }
    Promise.all([DocGen.pdf(doc), DocGen.jpg(doc)]).then(function (r) {
      var pdf = r[0], jpg = r[1], url = URL.createObjectURL(jpg); corpo.remove();
      var msg = el('div', { cls: 'okmsg' });
      sh.appendChild(el('div', { cls: 'prev' }, [el('img', { src: url, alt: 'Pré-visualização' })]));
      var bar = el('div', { cls: 'acoes' });
      bar.appendChild(botaoCor('⬇ Salvar PDF', '#C62828', function () { baixar(pdf, base + '.pdf'); msg.textContent = '✔ PDF salvo. Procure em Arquivos > Downloads (ou toque em Abrir PDF): ' + base + '.pdf'; }));
      bar.appendChild(botaoCor('Abrir PDF', '#0B1F4B', function () { window.open(URL.createObjectURL(pdf), '_blank'); }));
      if (doc.xl && window.XL) bar.appendChild(botaoCor('📊 Salvar Excel', '#1D6F42', function () { try { baixar(XL.xlsx(doc.xl.sheets), base + '.xlsx'); msg.textContent = '✔ Excel salvo em Downloads: ' + base + '.xlsx'; } catch (e) { msg.textContent = 'Não consegui gerar o Excel.'; } }));
      else bar.appendChild(botaoCor('🖼 Salvar JPG', '#2E7D32', function () { baixar(jpg, base + '.jpg'); msg.textContent = '✔ Imagem salva em Downloads: ' + base + '.jpg'; }));
      if (doc.qr && doc.qr.url) bar.appendChild(botaoCor('▣ QR da ficha', '#7C3AED', function () { qrJanela({ nome: doc.nome || doc.titulo, mat: doc.cod || '', url: doc.qr.url }); }));
      try {
        var f = new File([pdf], base + '.pdf', { type: 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) bar.appendChild(botaoCor('📤 Compartilhar', '#1E88E5', function () { navigator.share({ files: [f], title: doc.titulo }).catch(function () { }); }));
      } catch (e) { }
      sh.appendChild(bar); sh.appendChild(msg);
    }).catch(function (e) { corpo.textContent = 'Não foi possível gerar o documento. ' + (e && e.message ? e.message : ''); });
  }
  function urlFicha(mat) { return location.origin + location.pathname.replace(/[^\/]*$/, '') + '?m=' + encodeURIComponent(mat); }
  function num(v) { return (v === '' || v === null || v === undefined || isNaN(Number(v))) ? null : Number(v); }
  // Ficha do Aluno (padrao unico). prof=true inclui a media da turma (visao exclusiva do professor).
  function pctTxt(v) { return String(v).replace('.', ',') + '%'; }
  function sitFreq(fl) {
    if (fl.pct === null || fl.pct === undefined) return { t: 'percentual indisponível', c: 'amb', o: 'o percentual ainda não está disponível (total de aulas não informado).' };
    if (fl.pct >= 25) return { t: 'acima do limite', c: 'rec', o: 'faltas acima do limite de 25%. Procure a coordenação.' };
    if (fl.pct >= 15) return { t: 'em alerta', c: 'amb', o: 'atenção: faltas a partir de 15% (limite de 25%).' };
    return { t: 'dentro do limite', c: 'ok', o: 'dentro do limite de faltas.' };
  }
  function fichaDoc(d, prof) {
    var L = d.linhas.slice().sort(function (a, b) { return (Number(a.bim) - Number(b.bim)) || String(a.comp).localeCompare(b.comp); });
    var ms = L.map(function (l) { return num(l.media); }).filter(function (x) { return x !== null; }), mg = ms.length ? ms.reduce(function (x, y) { return x + y; }, 0) / ms.length : null;
    var fl = d.faltas || { F: 0, FJ: 0, AT: 0, ATR: 0, faltas: 0, aulas: 0, pct: null }, sf = sitFreq(fl);
    var rec = L.filter(function (l) { return String(l.sit).indexOf('RECUPERA') === 0; }).length, aprov = ms.filter(function (m) { return m >= 6; }).length;
    var evo = [1, 2, 3, 4].map(function (p) { var v = L.filter(function (l) { return Number(l.bim) === p; }).map(function (l) { return num(l.media); }).filter(function (x) { return x !== null; }); return { m: v.length ? v.reduce(function (x, y) { return x + y; }, 0) / v.length : null }; });
    var ant = null; evo.forEach(function (e) { e.v = (e.m !== null && ant !== null) ? Math.round((e.m - ant) * 10) / 10 : null; if (e.m !== null) ant = e.m; });
    return {
      tipo: 'ficha', ano: anoAtual(), prof: prof ? S.nome : '', turma: d.turma, nome: d.nome, cod: d.mat, situacao: 'Ativo', comTurma: !!prof,
      mediaGeral: mg === null ? '—' : fmt(mg), aprovados: aprov + ' de ' + L.length, faltasTxt: fl.pct !== null && fl.pct !== undefined ? fl.faltas + ' · ' + pctTxt(fl.pct) : String(fl.faltas),
      alertas: rec ? rec + ' em recuperação' : (fl.pct >= 15 ? 'faltas em alerta' : 'Sem alertas'), alertasCor: (rec || fl.pct >= 15) ? 'rec' : 'ok',
      comps: L.map(function (l) { var st = l.media === '' ? 'EM ANDAMENTO' : l.sit; return { per: l.bim, comp: l.comp, av1: fmt(l.av1), rp1: fmt(l.rp1), av2: fmt(l.av2), media: num(l.media), turma: prof ? num(l.turmaMedia) : null, sitTxt: st, cls: sitCls(st) }; }),
      evo: evo,
      freq: { linhas: ['Faltas computadas (F + FJ): ' + fl.faltas, fl.pct !== null && fl.pct !== undefined ? 'Faltas: ' + pctTxt(fl.pct) + ' · alerta a partir de 15% · limite 25%' : 'F ' + fl.F + ' · FJ ' + fl.FJ + ' · AT ' + fl.AT + ' · ATR ' + fl.ATR, 'Situação: ' + sf.t], pct: fl.pct },
      orient: [rec ? 'Notas: ' + rec + ' componente(s) abaixo da nota mínima (6,0). Procure o professor para organizar a recuperação (RP1).' : (ms.length ? 'Notas: todas as médias lançadas estão na nota mínima (6,0) ou acima.' : 'Notas: ainda não há médias lançadas.'), 'Frequência: ' + sf.o],
      qr: { url: urlFicha(d.mat) }, nota: 'Média >= 6,0 = aprovado. Dados atualizados em ' + (d.atualizado || '—') + '.'
    };
  }
  function boletimDoc(b, turma, comp, bim) {
    var L = b.linhas, tem = function (v) { return num(v) !== null; }, N = L.length, avg = function (k) { var v = L.map(function (l) { return num(l[k]); }).filter(function (x) { return x !== null; }); return v.length ? v.reduce(function (x, y) { return x + y; }, 0) / v.length : null; };
    var apr = L.filter(function (l) { return String(l.sit).indexOf('APROV') === 0; }).length, rec = L.filter(function (l) { return String(l.sit).indexOf('RECUPERA') === 0; }).length;
    var recup = L.filter(function (l) { return tem(l.rp1) && String(l.sit).indexOf('APROV') === 0; }).length, nums = L.map(function (l) { return num(l.media); }).filter(function (x) { return x !== null; });
    var cnt = function (re) { return L.filter(function (l) { return re.test(l.pend || ''); }).length; };
    return {
      tipo: 'boletim', ano: anoAtual(), turma: turma, comp: comp, prof: S.nome, periodo: bim + 'º Período',
      cards: { n: N, medTurma: avg('media'), mdn: mediana(nums), apr: apr, pct: N ? (apr / N * 100).toFixed(1).replace('.', ',') + '%' : '0%', rec: rec, conv: rec + recup, recup: recup, pend: L.filter(function (l) { return l.pend; }).length, pAv2: cnt(/AV2/i), pRp1: cnt(/RP1/i), pAv1: cnt(/AV1/i) },
      medias: { av1: avg('av1'), rp1: avg('rp1'), av2: avg('av2'), media: avg('media') },
      rows: L.map(function (l) { var st = l.media === '' ? 'EM ANDAMENTO' : l.sit; return { nome: l.nome, av1: fmt(l.av1), rp1: fmt(l.rp1), av2: fmt(l.av2), media: num(l.media), sitTxt: st, cls: sitCls(st), lanc: l.pend ? l.pend : (l.media === '' ? 'a lançar' : 'completo'), lancCls: l.pend || l.media === '' ? 'amb' : 'ok' }; }),
      nota: 'Visão do professor: contém a média da turma.'
    };
  }
  function qrJanela(d) {
    var sh = janela('QR da ficha'), url = d.url || urlFicha(d.mat), q = qrcode(0, 'M'); q.addData(url); q.make();
    var img = el('img', { alt: 'QR da ficha', src: q.createDataURL(10, 4), style: 'width:260px;height:260px;display:block;margin:12px auto' });
    sh.appendChild(el('div', { style: 'text-align:center' }, [el('b', { txt: d.nome }), el('div', { cls: 'muted', txt: 'Aponte a câmera: abre o app já com a matrícula ' + d.mat + ' (o aluno ainda digita o PIN).' }), img]));
    var bar = el('div', { cls: 'acoes' }), msg = el('div', { cls: 'okmsg' });
    bar.appendChild(botaoCor('⬇ Salvar QR (imagem)', '#1E88E5', function () { fetch(img.src).then(function (r) { return r.blob(); }).then(function (b) { baixar(b, 'QR_' + nomeSeguro(d.nome) + '.png'); msg.textContent = '✔ QR salvo em Downloads.'; }); }));
    if (navigator.share) bar.appendChild(botaoCor('📤 Compartilhar link', '#7C3AED', function () { navigator.share({ title: 'Ficha de ' + d.nome, url: url }).catch(function () { }); }));
    sh.appendChild(bar); sh.appendChild(msg);
  }
  function mediana(a) { if (!a.length) return null; var b = a.slice().sort(function (x, y) { return x - y; }), m = Math.floor(b.length / 2); return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }

  // ---------- Diário (v10): professor e aluno ----------
  function subLimpa() { var x = document.getElementById('subbar'); if (x) x.remove(); }
  function subDe(fn, volta, rot) {
    subLimpa(); var sb = el('div', { id: 'subbar', style: 'padding:8px 12px 0' }), b = el('button', { cls: 'sec', txt: rot || '← Diário' });
    pushCamada(function () { subLimpa(); volta(); });
    b.onclick = voltaCamada; sb.appendChild(b); $app.parentNode.insertBefore(sb, $app); fn();
  }
  function mItem(ico, cor, tit, desc, fn) {
    var ic = el('span', { cls: 'ico', style: 'background:' + cor + '1F;color:' + cor }); if (ico === 'enem') ic.appendChild(el('img', { src: ENM_IMG, alt: '', style: 'height:24px;width:auto;display:block' })); else if (ICO[ico]) ic.appendChild(icone(ico, 24)); else ic.textContent = ico;
    var b = el('button', { cls: 'mi' }, [ic, el('span', { cls: 'tx' }, [el('b', { txt: tit }), el('small', { txt: desc })]), el('span', { cls: 'ch', style: 'color:' + cor, txt: '›' })]);
    b.onclick = fn; return b;
  }
  function chavePath() { return 'M1,15 C1,9 5,8 16,8 H38 C45,8 48,5 50,1 C52,5 55,8 62,8 H84 C95,8 99,9 99,15'; }
  var PERIODOS = [['#1E88E5', '1º'], ['#2E7D32', '2º'], ['#EF6C00', '3º'], ['#C62828', '4º']];
  function grupoSem(rot, a) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 100 16'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'chave');
    var p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', chavePath()); p.setAttribute('fill', 'none'); p.setAttribute('stroke', '#9AA6C4'); p.setAttribute('stroke-width', '2.2'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('vector-effect', 'non-scaling-stroke'); svg.appendChild(p);
    var g = el('div', { cls: 'sem' }, [el('div', { cls: 'sem-t', txt: rot })]); g.appendChild(svg);
    var tl = el('div', { cls: 'tls' });
    [a, a + 1].forEach(function (i) {
      var t = el('button', { cls: 'tl', style: 'background:' + PERIODOS[i][0] }, [el('b', { txt: PERIODOS[i][1] }), el('span', { txt: 'Período' })]);
      t.onclick = function () { subDe(function () { telaPeriodo(i + 1); }, telaDiario); }; tl.appendChild(t);
    });
    g.appendChild(tl); return g;
  }
  function telaDiario() {
    limpaTimers(); subLimpa(); $app.textContent = '';
    var tp = topo('Centro Educa Mais Padre Fábio Bertagnolli · ' + anoAtual()), h1 = tp.querySelector('h1'), esqd = tp.querySelector('.top > div');
    if (h1) h1.textContent = 'Diário Prof. ' + S.nome;
    
    $app.appendChild(tp);
    var raiz = el('div', { cls: 'pane' }, [el('div', { cls: 'raiz' }, [el('span', { cls: 'rz', txt: '📘 Diário ' + anoAtual() })]), el('div', { cls: 'arv' }, [grupoSem('1º Semestre', 0), grupoSem('2º Semestre', 2)]), el('div', { cls: 'muted', style: 'text-align:center;margin-top:10px', txt: 'Toque em um período para ver a turma e abrir a ficha do aluno.' })]);
    $app.appendChild(raiz);
    var fer = el('div', { cls: 'pane' }, [el('div', { cls: 'sec-t big', txt: 'Ferramentas' })]), gm = (S.papel === 'DIRECAO' || S.papel === 'ADMIN');
    fer.appendChild(pushCartao());
    fer.appendChild(grupoFerr('p00', 'Conselho de Classe', '#7A1F2B', [mItem('aviso', '#7A1F2B', 'Conselho de Classe', 'Pautas, votação, reuniões, cadeiras e eleição', function () { telaConselho(); })]));
    if (gm) fer.appendChild(grupoFerr('ppsh', 'Avisos no celular', '#0A3BD2', [mItem('aviso', '#0A3BD2', 'Push · Avisos no celular', 'Chave geral, turmas do piloto, regras e aviso do Trio Gestor', telaPush)]));
    var mp = mItem('aviso', '#C62828', 'Caixa de pendências', 'O que precisa da sua atenção agora', telaPendencias); var gpen = grupoFerr('p0', 'Pendências', '#C62828', [mp], true); fer.appendChild(gpen);
    api('pendenciaslista').then(function (r) { if (r.total) { var sm = mp.querySelector('small'); if (sm) sm.textContent = r.total + (r.total === 1 ? ' item pede a sua atenção' : ' itens pedem a sua atenção'); var bd = el('span', { cls: 'pen-bd', txt: String(r.total) }); var ch = mp.querySelector('.ch'); if (ch) mp.insertBefore(bd, ch); var gs = gpen.querySelector('summary small'); if (gs) { gs.textContent = String(r.total); gs.classList.add('pend'); gs.setAttribute('aria-label', r.total + (r.total === 1 ? ' pendência' : ' pendências')); } } }).catch(function () { });
    fer.appendChild(grupoFerr('p1', 'Turma e aula', '#7C3AED', [
      mItem('aluno', '#7C3AED', 'Ficha do aluno', 'Buscar por nome · PDF, JPG e QR', function () { subDe(telaBoletimAluno, telaDiario); }),
      mItem('faltas', '#0288D1', 'Relatório de faltas', 'Faltas, justificativas, atestados e atrasos', function () { subDe(telaFaltas, telaDiario); }),
      mItem('rp', '#EF6C00', 'RP-1', 'Quem precisa de recuperação', function () { subDe(telaRP1, telaDiario); }),
      mItem('chamada', '#2E7D32', 'Chamada', 'Lista da turma', function () { subDe(telaChamada, telaDiario); })], true));
    fer.appendChild(grupoFerr('p2', 'Provas', '#0B1F4B', [mItem('qr', '#0B1F4B', 'Correção Automática Provas QR', 'Leitor de gabarito · provas, gabaritos e cartões', function () { subDe(telaCorrecao, telaDiario); })]));
    fer.appendChild(grupoFerr('p3', 'Eventos e turma', '#0F766E', [
      mItem('camisaM', '#0F766E', 'Eventos', 'Camisa, amigo secreto, passeio · pedidos, confirmações e aprovações', function () { subDe(telaEventos, telaDiario); }),
      mItem('aluno', '#B45309', 'Líderes de turma', 'Líder e vice-líder · incluir, excluir e relação geral', function () { subDe(telaLideres, telaDiario); }),
      mItem('refeicao', '#D84315', 'Minha refeição', 'Peça seu almoço ou lanche até 10:45', function () { subDe(telaPedidoRef, telaDiario); })]));
    fer.appendChild(grupoFerr('ptz', 'Tertúlia e ENEM', '#7C3AED', [mItem('tertulia', '#7C3AED', 'Tertúlia', 'Enviar um texto em PDF e acompanhar quem leu', telaTertulia), enemCardStaff('Aulão por área' + (gm ? ', inscrição e termômetro' : ''))]));
    fer.appendChild(grupoFerr('pcz', 'Infraestrutura e Conservação', '#B45309', [mItem('chamado', '#B45309', 'Chamados', 'Abrir chamado com foto' + (gm ? ' · acompanhar e conferir' : ''), telaChamados)]));
    fer.appendChild(grupoFerr('p6', 'Alunos e trabalhos', '#B45309', [
      mItem('aluno', '#B45309', 'Alunos em acompanhamento', 'Área reservada · pede a sua senha de professor', telaAcomp),
      mItem('doc', '#0F766E', 'Trabalhos recebidos', 'Trabalhos enviados pelos alunos · abrir, visto ou devolver', telaTrabProf)]));
    fer.appendChild(grupoFerr('p4', 'Documentos', '#1E88E5', [mItem('doc', '#1E88E5', 'Declaração Escolar', 'Participação em atividade · PDF numerado por aluno', telaDeclaracao), mItem('chamada', '#0F766E', 'Autorizações e embarque', 'Autorização de menores · lista de embarque · leitura de QR', telaAutPasseio)].concat(gm ? [mItem('aluno', '#475569', 'Datas de nascimento', 'Maioridade: só menores precisam de autorização', telaNascimentos)] : [])));
    fer.appendChild(grupoFerr('prt', 'Rotina da escola', '#0E7490', [mItem('plantao', '#0E7490', 'Plantão', 'Abrir horários para o aluno reservar' + (gm ? ' · ver todos' : ''), telaPlantao), mItem('local', '#4D7C0F', 'Onde fica', 'Espaços da escola e o que está marcado hoje' + (gm ? ' · cadastrar' : ''), telaEspacos)]));
    fer.appendChild(grupoFerr('p7', 'Horário da escola', '#0B1F4B', [mItem('chamada', '#0B1F4B', 'Horário escolar', 'Minhas aulas, grade geral, PDF e ajustes', telaHorario), mItem('aluno', '#7C3AED', 'Visão da turma', 'Equipe de professores da turma e calendário de avaliações', telaTurma)]));
    var conh = [mItem('aluno', '#7C3AED', 'Visitar como aluno', 'Use as telas do aluno (60 min) e volte à sua tela', function () { visitar('aluno'); }), mItem('aluno', '#B45309', 'Visitar como líder', 'Use as telas do líder de turma (60 min)', function () { visitar('lider'); }), mItem('som', '#475569', 'Teste de rede', 'Mede a velocidade de resposta do servidor', telaRede)];
    if (gm) conh.push(mItem('doc', '#475569', 'Espaço usado no Drive', 'Quanto falta de espaço para imagens e entregas', telaDrive));
    fer.appendChild(grupoFerr('p5', 'Conhecer e conferir', '#475569', conh));
    $app.appendChild(fer);
    $app.appendChild(el('div', { cls: 'lema', txt: 'O que construímos hoje definirá nosso amanhã!' })); $app.appendChild(el('div', { cls: 'appver', txt: verTxt() }));
  }

  // ---------- v31: Meus prazos (home do aluno) ----------
  var PRZ_K = { prova: ['prz_prova', '#C62828', 'Provas'], trab: ['prz_trab', '#7C3AED', 'Trabalhos'], pag: ['prz_pag', '#B7791F', 'Pagamentos'], evento: ['prz_ev', '#0F766E', 'Eventos'], enem: ['prz_prova', '#0B2564', 'ENEM'] };
  function przQuando(x) {
    if (x.dias === null || x.dias === undefined || !x.data) return { t: 'sem data', c: '' };
    if (x.dias < 0) return { t: 'há ' + (-x.dias) + (x.dias === -1 ? ' dia' : ' dias'), c: 'u' };
    if (x.dias === 0) return { t: 'HOJE', c: 'u' };
    if (x.dias === 1) return { t: 'AMANHÃ', c: 'u' };
    var p = x.data.split('-'); return { t: p[2] + '/' + p[1], c: x.dias <= 2 ? 'u' : '' };
  }
  function przLinha(x, fecha) {
    var k = PRZ_K[x.k] || PRZ_K.evento, q = przQuando(x), ic = el('span', { cls: 'prz-i', style: 'background:' + k[1] }); ic.appendChild(icone(k[0], 18));
    var b = el('button', { cls: 'prz-it' }, [ic, el('span', { cls: 'prz-x' }, [el('b', { txt: x.titulo }), el('small', { txt: x.sub })]), el('span', { cls: 'prz-q ' + q.c, txt: q.t })]);
    b.onclick = function () {
      var ir = x.origem === 'material' ? telaMaterial : (x.origem === 'tertulia' ? telaTertulia : (x.origem === 'enem' ? telaEnem : (x.origem === 'evento' ? function () { subDe(telaEventos, telaDiarioAluno); } : telaCalAluno)));
      if (fecha) { fecha(); setTimeout(ir, 60); } else ir();
    };
    return b;
  }
  function prazosCard() {
    var cx = el('div', { cls: 'prz-card' }), cab = el('div', { cls: 'prz-h' }, [el('span', { cls: 'prz-hi' }), el('b', { txt: 'Meus prazos' })]);
    cab.firstChild.appendChild(icone('prz_rel', 22)); cx.appendChild(cab); cx.style.display = 'none';
    api('prazos').then(function (d) {
      if (!d || !d.ok || !d.itens.length) { cx.style.display = ''; cx.appendChild(el('div', { cls: 'hj-ok', txt: '✔ Nenhum prazo por enquanto.' })); return; }
      var urg = d.itens.filter(function (x) { return x.dias !== null && x.dias <= 2; }).length;
      if (urg) cab.appendChild(el('span', { cls: 'prz-urg', txt: urg + (urg === 1 ? ' urgente' : ' urgentes') }));
      d.itens.slice(0, 4).forEach(function (x) { cx.appendChild(przLinha(x)); });
      var mais = el('button', { cls: 'prz-mais', txt: d.itens.length > 4 ? 'Ver todos os prazos (' + d.itens.length + ') ›' : 'Abrir meus prazos ›' }); mais.onclick = function () { telaPrazos(d); }; cx.appendChild(mais);
      cx.appendChild(el('div', { cls: 'prz-up', txt: 'Atualizado em ' + String(d.atualizado || '').slice(-5) }));
      cx.style.display = '';
    }).catch(function () { });
    return cx;
  }
  /** v50: destaque da prova do ENEM em Meus prazos (data oficial do Inep, cadastrada pela gestao) */
  function enemPrazoCard(itens) {
    var L = itens.filter(function (x) { return x.k === 'enem' && x.dias !== null && x.dias >= 0; }); if (!L.length) return el('span');
    var x = L[0], d = x.dias, fase = d === 0 ? ['É hoje!', 'Documento com foto e caneta preta de corpo transparente. Chegue cedo e respire.', 'vm'] : (d === 1 ? ['Véspera', 'Bolsa pronta, alarmes revistos e uma boa noite de sono.', 'vm'] : (d <= 7 ? ['Semana da prova', 'Revise erros recorrentes, confira documento, caneta, rota e lanche.', 'am'] : (d <= 14 ? ['Reta final', 'Confira o local no Cartão de Confirmação e organize o trajeto.', 'am'] : ['Com calma', 'Mantenha a rotina de estudos e confira seus dados na Página do Participante.', 'az'])));
    var seg = L.length > 1 ? 'Próxima prova · ' + rotDia(x.data) : rotDia(x.data);
    var c = el('div', { cls: 'prz-enem ' + fase[2] }, [el('div', { cls: 'pe-top' }, [el('small', { txt: x.titulo }), el('em', { txt: fase[0] })]), el('div', { cls: 'pe-n' }, [el('b', { txt: d === 0 ? 'HOJE' : String(d) }), el('span', { txt: d === 0 ? '' : (d === 1 ? 'dia' : 'dias') })]), el('div', { cls: 'pe-d', txt: seg }), el('div', { cls: 'pe-t', txt: fase[1] })]);
    return c;
  }
  function telaPrazos(d0) {
    var sh = janelaCheia('Meus prazos'), cx = el('div'); sh.appendChild(cx);
    var filtro = 'todos', fil = el('div', { cls: 'prz-fil' }), lis = el('div');
    var FIL = [['todos', 'Todos'], ['prova', 'Provas'], ['trab', 'Trabalhos'], ['pag', 'Pagamentos'], ['evento', 'Eventos']];
    if (d0.itens.some(function (x) { return x.k === 'enem'; })) FIL.push(['enem', 'ENEM']);
    FIL.forEach(function (f) { var b = el('button', { cls: 'prz-f' + (f[0] === 'todos' ? ' on' : ''), txt: f[1] }); b.onclick = function () { filtro = f[0]; Array.prototype.forEach.call(fil.children, function (c) { c.classList.remove('on'); }); b.classList.add('on'); desenha(); }; fil.appendChild(b); });
    cx.appendChild(fil); cx.appendChild(enemPrazoCard(d0.itens)); cx.appendChild(lis);
    function grupo(tit, cor, arr) { if (!arr.length) return; var g = el('div', { cls: 'prz-g' }, [el('div', { cls: 'prz-gt', style: 'color:' + cor, txt: tit })]); arr.forEach(function (x) { g.appendChild(przLinha(x, voltaCamada)); }); lis.appendChild(g); }
    var D = d0;
    function desenha() {
      lis.textContent = ''; var L = D.itens.filter(function (x) { return filtro === 'todos' || x.k === filtro; });
      if (!L.length) { lis.appendChild(el('div', { cls: 'muted', txt: 'Nada por aqui.' })); return; }
      grupo('Atrasado', '#C62828', L.filter(function (x) { return x.dias !== null && x.dias < 0; }));
      grupo('Hoje e esta semana', '#0B1F4B', L.filter(function (x) { return x.dias !== null && x.dias >= 0 && x.dias <= 7; }));
      grupo('Depois', '#475569', L.filter(function (x) { return x.dias !== null && x.dias > 7; }));
      grupo('Sem data', '#475569', L.filter(function (x) { return x.dias === null; }));
    }
    desenha();
    cx.appendChild(el('div', { cls: 'prz-up', txt: 'Atualizado em ' + String(D.atualizado || '').slice(-5) + '. Os prazos vêm do calendário da turma, dos eventos e do material do trabalho.' }));
  }

  // ---------- v65: Novidades (home do aluno) ----------
  var NOV_K = { mural: ['prz_ev', '#0B2564'], trab: ['prz_trab', '#7C3AED'], prova: ['prz_prova', '#C62828'], enem: ['prz_prova', '#0B2564'] };
  function novQuando(x, hoje) {
    var a = String(x.data || '').split('-'), b = String(hoje || '').split('-'); if (a.length !== 3 || b.length !== 3) return '';
    var n = Math.round((new Date(+b[0], +b[1] - 1, +b[2]) - new Date(+a[0], +a[1] - 1, +a[2])) / 86400000);
    return n <= 0 ? 'hoje' : (n === 1 ? 'ontem' : 'há ' + n + ' dias');
  }
  function novAbrir(x, fecha) {
    var ir = x.origem === 'mural' ? function () { subDe(telaMural, telaDiarioAluno); } : (x.origem === 'trab' ? telaTrabAluno : (x.origem === 'enem' ? telaEnem : telaCalAluno));
    if (fecha) { fecha(); setTimeout(ir, 60); } else ir();
  }
  function novLinha(x, hoje, fecha) {
    var k = NOV_K[x.k] || NOV_K.mural, ic = el('span', { cls: 'prz-i', style: 'background:' + k[1] }); ic.appendChild(icone(k[0], 18));
    var tit = el('b', { txt: x.titulo }); if (x.novo) tit.insertBefore(el('i', { cls: 'nov-dot' }), tit.firstChild);
    var b = el('button', { cls: 'prz-it' }, [ic, el('span', { cls: 'prz-x' }, [tit, el('small', { txt: x.sub })]), el('span', { cls: 'prz-q', txt: novQuando(x, hoje) })]);
    b.onclick = function () { novAbrir(x, fecha); }; return b;
  }
  function novidadesCard() {
    var cx = el('div', { cls: 'prz-card nov-card' }), cab = el('div', { cls: 'prz-h' }, [el('span', { cls: 'prz-hi' }), el('b', { txt: 'Novidades' })]);
    cab.firstChild.appendChild(icone('prz_ev', 22)); cx.appendChild(cab); cx.style.display = 'none';
    setTimeout(function () {   // carrega depois da home abrir, para nao atrasar a tela
      api('novidades').then(function (d) {
        if (!d || !d.ok || !d.itens.length) return;
        var nn = d.itens.filter(function (x) { return x.novo; }).length;
        if (nn) cab.appendChild(el('span', { cls: 'prz-urg', txt: nn + (nn === 1 ? ' novo' : ' novos') }));
        d.itens.slice(0, 4).forEach(function (x) { cx.appendChild(novLinha(x, d.hoje)); });
        var mais = el('button', { cls: 'prz-mais', txt: d.itens.length > 4 ? 'Ver tudo (' + d.itens.length + ') ›' : 'Abrir novidades ›' }); mais.onclick = function () { telaNovidades(d); }; cx.appendChild(mais);
        cx.appendChild(el('div', { cls: 'prz-up', txt: 'Últimos ' + (d.dias || 7) + ' dias · atualizado às ' + String(d.atualizado || '').slice(-5) }));
        cx.style.display = '';
      }).catch(function () { });
    }, 500);
    return cx;
  }
  function telaNovidades(d) {
    var sh = janelaCheia('Novidades'), cx = el('div'); sh.appendChild(cx);
    cx.appendChild(el('div', { cls: 'muted', style: 'margin-bottom:8px', txt: 'O que chegou para você nos últimos ' + (d.dias || 7) + ' dias, do mais recente ao mais antigo.' }));
    var g = el('div', { cls: 'prz-g' }); d.itens.forEach(function (x) { g.appendChild(novLinha(x, d.hoje, voltaCamada)); }); cx.appendChild(g);
    cx.appendChild(el('div', { cls: 'prz-up', txt: 'Atualizado às ' + String(d.atualizado || '').slice(-5) + '. As notas não aparecem aqui; abra Meu boletim.' }));
  }

  // ---------- v65: calendario do aluno em Semana / Mes / Lista, ligado aos prazos ----------
  var CAL_SING = { pag: 'Pagamento', evento: 'Evento', enem: 'ENEM', trab: 'Trabalho', prova: 'Prova' };
  function isoDe(dt) { return dt.getFullYear() + '-' + ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2); }
  function dtDe(iso) { var p = String(iso).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function somaDias(dt, n) { return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n); }
  function telaCalAluno() {
    var sh = janelaCheia('Calendário da turma'), cx = el('div'); sh.appendChild(cx); cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
    Promise.all([api('calendariolista', { passado: 45 }), api('prazos').catch(function () { return { itens: [] }; })]).then(function (rs) {
      var d = rs[0], hojeIso = d.hoje || isoDe(new Date()), amanhaIso = isoDe(somaDias(dtDe(hojeIso), 1)), ev = [];
      d.itens.forEach(function (x) { ev.push({ data: x.data, tipo: x.tipo, titulo: x.titulo, sub: x.comp + (x.prof ? ' · ' + x.prof : ''), cor: CAL_COR[x.tipo] || '#475569', av: true, raw: x }); });
      (rs[1].itens || []).forEach(function (x) {   // pagamentos, eventos, ENEM e plantao com data (as avaliacoes ja vieram do calendario)
        if (!x.data || x.origem === 'cal' || x.dias === null || x.dias < 0) return;
        ev.push({ data: x.data, tipo: CAL_SING[x.k] || 'Evento', titulo: x.titulo, sub: x.sub, cor: x.k === 'pag' ? '#B7791F' : '#0B2564', av: false, origem: x.origem });
      });
      ev.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
      var modo = 'sem', ref = dtDe(hojeIso), selDia = hojeIso;
      function porDia(iso) { return ev.filter(function (x) { return x.data === iso; }); }
      function linhaEv(x) {
        var q = x.data === hojeIso ? ['HOJE', 'u'] : (x.data === amanhaIso ? ['AMANHÃ', 'u'] : ['', '']);
        var b = el('div', { cls: 'cv-it', style: 'border-left-color:' + x.cor }, [el('span', { cls: 'cv-x' }, [el('b', { txt: x.titulo }), el('small', { txt: x.tipo + (x.sub ? ' · ' + x.sub : '') })])]);
        if (q[0]) b.appendChild(el('span', { cls: 'prz-q ' + q[1], txt: q[0] }));
        return b;
      }
      function nav(titulo, passo) {
        var a = el('button', { cls: 'cv-nv', txt: '‹' }), c = el('button', { cls: 'cv-nv', txt: '›' }), h = el('button', { cls: 'cv-hj', txt: 'Hoje' });
        a.onclick = function () { passo(-1); }; c.onclick = function () { passo(1); }; h.onclick = function () { ref = dtDe(hojeIso); selDia = hojeIso; desenha(); };
        return el('div', { cls: 'cv-nav' }, [a, el('b', { txt: titulo }), h, c]);
      }
      function semana(box) {
        var seg0 = somaDias(ref, -((ref.getDay() + 6) % 7)), fim = somaDias(seg0, 6), nAv = 0, i;
        box.appendChild(nav(dataBr(isoDe(seg0)) + ' a ' + dataBr(isoDe(fim)), function (n) { ref = somaDias(ref, 7 * n); desenha(); }));
        var dias = [];
        for (i = 0; i < 7; i++) { var dt = somaDias(seg0, i), iso = isoDe(dt), L = porDia(iso); L.forEach(function (x) { if (x.av) nAv++; }); if (i < 5 || L.length) dias.push([dt, iso, L]); }
        box.appendChild(el('div', { cls: 'cv-res', txt: nAv ? nAv + (nAv === 1 ? ' avaliação ou entrega nesta semana' : ' avaliações ou entregas nesta semana') : 'Nenhuma avaliação ou entrega nesta semana' }));
        dias.forEach(function (r) {
          var dt = r[0], iso = r[1], L = r[2], cab = el('div', { cls: 'cv-dia' + (iso === hojeIso ? ' hj' : '') + (iso === amanhaIso ? ' am' : '') }, [el('b', { txt: ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'][dt.getDay()] }), el('span', { txt: dataBr(iso) })]);
          var linha = el('div', { cls: 'cv-lin' }, [cab]), col = el('div', { cls: 'cv-col' });
          if (!L.length) col.appendChild(el('small', { cls: 'cv-vz', txt: 'Livre' })); else L.forEach(function (x) { col.appendChild(linhaEv(x)); });
          linha.appendChild(col); box.appendChild(linha);
        });
      }
      function mes(box) {
        var y = ref.getFullYear(), m = ref.getMonth(), off = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate(), i;
        box.appendChild(nav(MESES_N[m] + ' / ' + y, function (k) { ref = new Date(y, m + k, 1); selDia = ''; desenha(); }));
        var g = el('div', { cls: 'cal-grid' }); ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'].forEach(function (x) { g.appendChild(el('div', { cls: 'cal-h', txt: x })); });
        for (i = 0; i < off; i++) g.appendChild(el('div', { cls: 'cal-day vazio' }));
        for (i = 1; i <= n; i++) (function (dia) {
          var iso = y + '-' + ('0' + (m + 1)).slice(-2) + '-' + ('0' + dia).slice(-2), L = porDia(iso);
          var c = el('div', { cls: 'cal-day cv-c' + (iso === hojeIso ? ' hj' : '') + (iso === amanhaIso && L.length ? ' am' : '') + (iso === selDia ? ' sel' : '') }, [el('span', { cls: 'dn', txt: String(dia) })]);
          if (L.length) { var pts = el('span', { cls: 'cv-pts' }); var cs = []; L.forEach(function (x) { if (cs.indexOf(x.cor) < 0) cs.push(x.cor); }); cs.slice(0, 3).forEach(function (cc) { pts.appendChild(el('i', { style: 'background:' + cc })); }); c.appendChild(pts); }
          c.onclick = function () { selDia = iso; desenha(); };
          g.appendChild(c);
        })(i);
        for (i = 0; i < (7 - (off + n) % 7) % 7; i++) g.appendChild(el('div', { cls: 'cal-day vazio' }));
        box.appendChild(g);
        var lg = el('div', { cls: 'cv-leg' }); [['Prova', '#C62828'], ['Trabalho', '#1E88E5'], ['Entrega', '#0F766E'], ['Pagamento', '#B7791F'], ['Evento', '#0B2564']].forEach(function (z) { lg.appendChild(el('span', {}, [el('i', { style: 'background:' + z[1] }), document.createTextNode(z[0])])); }); box.appendChild(lg);
        var det = el('div', { cls: 'cv-det' });
        if (selDia) { var L2 = porDia(selDia); det.appendChild(el('div', { cls: 'cv-dt', txt: rotDia(selDia) })); if (!L2.length) det.appendChild(el('small', { cls: 'cv-vz', txt: 'Nada marcado neste dia.' })); else L2.forEach(function (x) { det.appendChild(linhaEv(x)); }); }
        else det.appendChild(el('small', { cls: 'cv-vz', txt: 'Toque em um dia para ver o que está marcado.' }));
        box.appendChild(det);
      }
      function lista(box) {
        var F = ev.filter(function (x) { return x.data >= hojeIso; });
        if (!F.length) { box.appendChild(el('div', { cls: 'muted', style: 'padding:14px', txt: 'Nada marcado para os próximos dias.' })); return; }
        var l = el('div', { cls: 'au-list' }); F.forEach(function (x) { if (x.raw) { var r = {}; for (var k in x.raw) r[k] = x.raw[k]; r.avisoDia = false; r.cargaSem = false; l.appendChild(calItem(r)); } else l.appendChild(el('div', { cls: 'au-row cal-row' }, [el('span', { cls: 'cal-d' }, [el('b', { txt: dataBr(x.data) }), el('small', { txt: diaSem(x.data) })]), el('div', { cls: 'au-n' }, [el('b', { txt: x.titulo }), el('small', { txt: x.tipo + (x.sub ? ' · ' + x.sub : '') })])])); }); box.appendChild(l);
      }
      function desenha() {
        cx.textContent = '';
        cx.appendChild(el('div', { cls: 'muted', style: 'margin-bottom:2px', txt: 'Turma ' + d.turma + ' · avaliações, entregas e prazos' }));
        cx.appendChild(seg([['sem', 'Semana'], ['mes', 'Mês'], ['lista', 'Lista']], modo, function (v) { modo = v; desenha(); }));
        var box = el('div'); cx.appendChild(box); (modo === 'sem' ? semana : (modo === 'mes' ? mes : lista))(box);
      }
      desenha();
    }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); });
  }

  // ---------- v68: Push (avisos no celular): aparelho do usuario e tela do Trio Gestor ----------
  function pushIos() { return /iphone|ipad|ipod/i.test(navigator.userAgent); }
  function pushStandalone() { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone; }
  function pushSuporte() { return !!(window.CFG && window.CFG.FCM && window.CFG.FCM.vapidKey && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window); }
  function pushCarrega(i, fim) {
    var lis = ['vendor/firebase-app-compat.js', 'vendor/firebase-messaging-compat.js'];
    if (window.firebase && window.firebase.messaging) return fim();
    if (i === 0 && window.firebase) return pushCarrega(1, fim);   // v73: o Firestore pode ter carregado o núcleo antes
    if (i >= lis.length) return fim();
    var sc = document.createElement('script'); sc.src = lis[i]; sc.onload = function () { pushCarrega(i + 1, fim); }; sc.onerror = function () { fim(new Error('Não carregou o serviço de avisos.')); }; document.head.appendChild(sc);
  }
  function pushMsg() { return new Promise(function (ok, no) { pushCarrega(0, function (e) { if (e || !window.firebase) return no(e || new Error('Serviço de avisos indisponível.')); try { if (!firebase.apps.length) firebase.initializeApp(window.CFG.FCM); ok(firebase.messaging()); } catch (x) { no(x); } }); }); }
  function pushAtivar() {
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error('Permissão negada. Libere as notificações do app nas configurações do celular.');
      return Promise.all([pushMsg(), navigator.serviceWorker.ready]);
    }).then(function (r) { return r[0].getToken({ vapidKey: window.CFG.FCM.vapidKey, serviceWorkerRegistration: r[1] }); })
      .then(function (tk) { if (!tk) throw new Error('Não consegui ativar neste aparelho.'); return api('pushregistrar', { token: tk }); })
      .then(function (r) { if (!r.ok) throw new Error(r.msg || 'Não foi possível ativar.'); try { sessionStorage.setItem('psh', '1'); } catch (e) { } return r; });
  }
  function pushDesativar() {
    try { sessionStorage.removeItem('psh'); } catch (e) { }
    return api('pushcancelar').then(function () { return pushMsg().then(function (m) { return m.deleteToken(); }).catch(function () { }); });
  }
  /** cartao "Avisos no celular" (aluno e professor): so aparece quando o Trio liberou e este aparelho consegue receber */
  function pushCartao() {
    var cx = el('div', { cls: 'prz-card psh-card' }); cx.style.display = 'none';
    if (!pushSuporte()) return cx;
    api('pushstatus').then(function (d) {
      if (!d || !d.ok || !d.disponivel || !d.permitido) return;
      var ligado = d.registrado && Notification.permission === 'granted', msg = el('div', { cls: 'prz-up' });
      if (ligado) { try { sessionStorage.setItem('psh', '1'); } catch (e) { } }
      var sw = iosSw(ligado, function (v) {
        sw.input.disabled = true; msg.textContent = v ? 'Ativando…' : 'Desativando…';
        (v ? pushAtivar() : pushDesativar()).then(function () { sw.input.disabled = false; msg.textContent = v ? 'Pronto: este celular vai receber os avisos da escola.' : 'Avisos desligados neste celular.'; })
          .catch(function (e) { sw.input.checked = !v; sw.input.disabled = false; msg.textContent = String(e && e.message || e); });
      });
      var bloqueio = pushIos() && !pushStandalone();
      if (bloqueio) sw.input.disabled = true;
      cx.appendChild(el('div', { cls: 'prz-h' }, [el('b', { txt: 'Avisos no celular' })]));
      cx.appendChild(el('div', { cls: 'ios-row' }, [el('span', { txt: 'Receber avisos neste celular' }), sw.box]));
      cx.appendChild(el('div', { cls: 'prz-up', txt: bloqueio ? 'No iPhone, primeiro instale o app: Safari > Compartilhar > Adicionar à Tela de Início. Depois abra por lá e ative.' : 'Um aviso curto quando houver novidade. Nunca mostra nota, falta ou nome.' }));
      cx.appendChild(msg); cx.style.display = '';
    }).catch(function () { });
    return cx;
  }
  // v73: liga e testa o aulão em tempo real (Firestore). Desligado = tudo funciona como antes.
  function fsCartao() {
    var box = el('div', { cls: 'fsbox' }), st = el('span', { cls: 'psh-st', txt: '…' }), ul = el('span', { cls: 'psh-st', txt: '—' }), msg = el('div', { cls: 'prz-up' });
    function pinta(r) { sw.input.checked = !!r.ligado; st.textContent = r.temChave ? 'chave encontrada' : 'sem chave do Firebase'; st.className = 'psh-st ' + (r.temChave ? 'ok' : ''); ul.textContent = r.ultimo || 'nenhuma ainda'; ul.className = 'psh-st ' + (/^OK/.test(r.ultimo || '') ? 'ok' : ''); }
    var sw = iosSw(false, function (v) { api('fsconfig', { ligar: v }).then(function (r) { pinta(r); toast(v ? 'Aulão em tempo real ligado' : 'Aulão em tempo real desligado'); }).catch(function (e) { sw.input.checked = !v; toast(erroTxt(e)); }); });
    var bt = el('button', { cls: 'sec', style: 'margin-top:8px;width:100%', txt: 'Testar conexão com o Firestore' });
    bt.onclick = function () { bt.disabled = true; msg.textContent = 'Testando…'; api('fsteste').then(function (r) { bt.disabled = false; msg.textContent = r.msg || ''; api('fsconfig').then(pinta).catch(function () { }); }).catch(function (e) { bt.disabled = false; msg.textContent = erroTxt(e); }); };
    box.appendChild(teSec('Aulão em tempo real (Firestore)'));
    box.appendChild(el('div', { cls: 'ios-group' }, [el('div', { cls: 'ios-row' }, [el('span', { txt: 'Ligado' }), sw.box]), el('div', { cls: 'ios-row' }, [el('span', { txt: 'Chave' }), st]), el('div', { cls: 'ios-row' }, [el('span', { txt: 'Última gravação' }), ul])]));
    box.appendChild(bt); box.appendChild(msg);
    box.appendChild(el('div', { cls: 'prz-up', txt: 'Só o aulão do ENEM usa. O app do aluno passa a receber a mudança na hora (liberar, pausar, revelar, encerrar) em vez de perguntar ao servidor a cada poucos segundos. Se falhar, volta sozinho ao modo de antes.' }));
    api('fsconfig').then(pinta).catch(function () { st.textContent = 'sem acesso'; });
    return box;
  }
  function telaPush() {
    var sh = janelaCheia('Push · Avisos no celular'), cx = el('div'); sh.appendChild(cx); cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
    function recarrega() { return api('pushler').then(function (d) { cx.textContent = ''; desenha(d); }).catch(function (e) { cx.textContent = ''; cx.appendChild(erroBox(e)); }); }
    recarrega();
    function desenha(d) {
      var R = d.regras, E = d.estado;
      cx.appendChild(E.envioReal
        ? el('div', { cls: 'psh-aviso ok' }, [el('b', { txt: 'Envio real ativo (piloto)' }), el('span', { txt: 'Os avisos saem de verdade, só para as turmas liberadas e para os professores que ativaram.' })])
        : el('div', { cls: 'psh-aviso' }, [el('b', { txt: 'Modo simulação' }), el('span', { txt: E.configurado ? 'A chave do Firebase foi encontrada. Ligue a chave geral para enviar de verdade.' : 'Nenhum aviso real sai do app enquanto o Firebase não for configurado. O que você enviar fica só no histórico.' })]));
      cx.appendChild(pushCartao());
      cx.appendChild(teSec('Chave geral'));
      var sw = iosSw(E.ligado, function (v) { api('pushsalvar', { ligado: v }).then(function () { toast(v ? 'Push ligado' : 'Push desligado'); recarrega(); }).catch(function (e) { toast(erroTxt(e)); }); });
      cx.appendChild(el('div', { cls: 'ios-group' }, [
        el('div', { cls: 'ios-row' }, [el('span', { txt: 'Push ligado' }), sw.box]),
        el('div', { cls: 'ios-row' }, [el('span', { txt: 'Chave do Firebase' }), el('span', { cls: 'psh-st ' + (E.configurado ? 'ok' : ''), txt: E.configurado ? 'encontrada' : 'aguardando configuração' })]),
        el('div', { cls: 'ios-row' }, [el('span', { txt: 'Envio real' }), el('span', { cls: 'psh-st ' + (E.envioReal ? 'ok' : ''), txt: E.envioReal ? 'ativo' : 'ainda não ativo' })])]));
      cx.appendChild(fsCartao());
      cx.appendChild(teSec('Piloto: turmas liberadas para receber'));
      var chs = {}, gT = el('div', { cls: 'ios-group' });
      d.turmas.forEach(function (t) { var s2 = iosSw(E.piloto.indexOf(t) >= 0); chs[t] = s2; gT.appendChild(el('div', { cls: 'ios-row' }, [el('span', { txt: 'Turma ' + t }), s2.box])); });
      if (!d.turmas.length) gT.appendChild(el('div', { cls: 'ios-row' }, [el('span', { cls: 'muted', txt: 'Nenhuma turma cadastrada.' })]));
      cx.appendChild(gT);
      var svT = el('button', { cls: 'sec', style: 'margin-top:8px;width:100%', txt: 'Salvar turmas do piloto' });
      svT.onclick = function () { var lis = Object.keys(chs).filter(function (t) { return chs[t].input.checked; }); api('pushsalvar', { turmas: lis }).then(function () { toast('Piloto: ' + (lis.length ? lis.join(', ') : 'nenhuma turma')); recarrega(); }).catch(function (e) { toast(erroTxt(e)); }); };
      cx.appendChild(svT);
      cx.appendChild(el('div', { cls: 'prz-up', txt: 'Só alunos destas turmas conseguem ativar o aviso. Professores e gestão sempre podem.' }));
      cx.appendChild(teSec('Regras para não virar excesso de aviso'));
      function num(v, min, max) { var i = el('input', { type: 'number', cls: 'psh-n', value: String(v) }); i.min = min; i.max = max; return i; }
      var iDia = num(R.dia, 1, 10), iSem = num(R.semana, 1, 10), iIni = num(R.silIni, 0, 23), iFim = num(R.silFim, 0, 23);
      var sT = iosSw(R.trab), sA = iosSw(R.aulao), sV = iosSw(R.vespera);
      cx.appendChild(el('div', { cls: 'ios-group' }, [
        el('div', { cls: 'ios-row' }, [el('span', { txt: 'Máx. de avisos por dia (cada publicador)' }), iDia]),
        el('div', { cls: 'ios-row' }, [el('span', { txt: 'Máx. de avisos por semana (cada público)' }), iSem]),
        el('div', { cls: 'ios-row' }, [el('span', { txt: 'Silêncio a partir das (h)' }), iIni]),
        el('div', { cls: 'ios-row' }, [el('span', { txt: 'Silêncio até às (h)' }), iFim]),
        el('div', { cls: 'ios-row' }, [el('span', { txt: 'Automático: trabalho devolvido' }), sT.box]),
        el('div', { cls: 'ios-row' }, [el('span', { txt: 'Automático: aulão começando' }), sA.box]),
        el('div', { cls: 'ios-row' }, [el('span', { txt: 'Automático: lembrete de véspera (em breve)' }), sV.box])]));
      var sv = el('button', { cls: 'prim', style: 'margin-top:10px;width:100%', txt: 'Salvar regras' });
      sv.onclick = function () { sv.disabled = true; api('pushsalvar', { regras: { dia: iDia.value, semana: iSem.value, silIni: iIni.value, silFim: iFim.value, trab: sT.input.checked, aulao: sA.input.checked, vespera: sV.input.checked } }).then(function () { sv.disabled = false; toast('Regras salvas'); }).catch(function (e) { sv.disabled = false; toast(erroTxt(e)); }); };
      cx.appendChild(sv);
      cx.appendChild(teSec('Quem pode avisar'));
      cx.appendChild(el('div', { cls: 'psh-reg' }, [
        el('div', { txt: 'Trio Gestor: toda a escola, uma turma ou os professores.' }),
        el('div', { txt: 'Professor: só as próprias turmas (próxima versão, na publicação de card e evento).' }),
        el('div', { txt: 'Responsável por evento da escola inteira: avisa a escola naquele evento.' }),
        el('div', { txt: 'Esportes: resultados liberados para a escola inteira (quando a área esportiva existir).' })]));
      cx.appendChild(teSec('Novo aviso do Trio Gestor'));
      var sel = selectOf(d.destinos.map(function (x) { return [x.k, x.rot + ' · ' + x.at + ' ativos de ' + x.n]; }), d.destinos[0].k);
      var tt = el('input', { type: 'text', maxlength: '40', placeholder: 'Título curto (máx. 40 letras)', cls: 'psh-in' }), tx = el('textarea', { maxlength: '100', placeholder: 'Texto curto (máx. 100 letras). Nunca nota, falta ou nome de aluno.', cls: 'psh-in', rows: '3' });
      var msg = el('div'), btn = el('button', { cls: 'prim', style: 'margin-top:10px;width:100%' }), bt2 = el('button', { cls: 'sec', style: 'margin-top:8px;width:100%', txt: 'Enviar teste só para mim' }), pronto = false;
      var rot = E.envioReal ? 'Enviar aviso' : 'Enviar aviso (simulação)'; btn.textContent = rot;
      cx.appendChild(el('div', { cls: 'ios-group psh-comp' }, [el('div', { cls: 'ios-row' }, [el('span', { txt: 'Para' }), sel]), tt, tx]));
      cx.appendChild(msg); cx.appendChild(btn); cx.appendChild(bt2);
      [sel, tt, tx].forEach(function (c) { c.addEventListener('input', function () { pronto = false; btn.textContent = rot; }); });
      function envia(extra, b0) {
        b0.disabled = true; alerta(msg, '');
        api('pushenviar', Object.assign({ alvo: sel.value, titulo: tt.value, texto: tx.value, confirmo: true }, extra)).then(function (r) {
          b0.disabled = false; pronto = false; btn.textContent = rot;
          if (!r.ok) { alerta(msg, r.msg || 'Não deu'); return; }
          toast(r.msg); recarrega();
        }).catch(function (e) { b0.disabled = false; pronto = false; btn.textContent = rot; alerta(msg, erroTxt(e)); });
      }
      btn.onclick = function () { if (!pronto) { pronto = true; btn.textContent = 'Toque de novo para confirmar'; return; } envia({}, btn); };
      bt2.onclick = function () { envia({ modo: 'teste' }, bt2); };
      cx.appendChild(teSec('Histórico'));
      var h = el('div', { cls: 'ios-group' });
      if (!d.historico.length) h.appendChild(el('div', { cls: 'ios-row' }, [el('span', { cls: 'muted', txt: 'Nenhum aviso registrado ainda.' })]));
      d.historico.forEach(function (x) { h.appendChild(el('div', { cls: 'psh-h' }, [el('b', { txt: x.titulo }), el('small', { txt: x.alvo + ' · ' + x.n + ' pessoas · ' + x.quando + ' · ' + x.quem }), el('small', { cls: 'psh-e', txt: x.estado })])); });
      cx.appendChild(h);
    }
  }

  // ---------- v31 etapa 2: Infraestrutura e Conservacao ----------
  var CH_ET = ['Problema confirmado', 'Encaminhado ao ADM', 'Prazo definido', 'Resolvido e conferido'];
  var CH_ORI = { LIDER: 'Líder de turma', PROF: 'Professor', TRIO: 'Trio Gestor', ADM: 'Administrativo', PORTARIA: 'Portaria', CANTINA: 'Cantina', ALUNO: 'Aluno' };
  function chData(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : ''; }
  function chStatus(x) {
    if (x.nat === 'SUGESTAO') return x.status === 'ACATADA' ? ['Acatada pela escola', 'ok'] : (x.status === 'ARQUIVADA' ? ['Arquivada', ''] : ['Em análise', 'am']);
    if (x.status === 'RESOLVIDO') return ['Resolvido', 'ok'];
    if (x.etapas[2]) return ['Prazo ' + chData(x.prazo), 'am']; if (x.etapas[1]) return ['Encaminhado ao ADM', 'am']; if (x.etapas[0]) return ['Confirmado', 'am']; return ['Aberto', 'ver'];
  }
  function chCard(x, d, recarrega) {
    var st = chStatus(x), sug = x.nat === 'SUGESTAO';
    var cab = el('div', { cls: 'ch-h' }, [el('b', { txt: (sug ? 'Sugestão #' : 'Chamado #') + x.num }), el('span', { cls: 'ch-st ' + st[1], txt: st[0] })]);
    var c = el('div', { cls: 'ch-c' }, [cab, el('div', { cls: 'ch-t', txt: (sug ? 'Melhoria · ' : 'Infraestrutura e Conservação · ') + x.tipo }),
      el('div', { cls: 'ch-m', txt: x.local + ' · ' + x.quando.slice(0, 10) + (x.autor ? ' · ' + (CH_ORI[x.origem] || '') + ': ' + x.autor : '') }), el('div', { cls: 'ch-d', txt: x.desc })]);
    if (x.obs) c.appendChild(el('div', { cls: 'ch-o', txt: 'Escola: ' + x.obs }));
    if (d.gestao && x.foto) {
      var bf = el('button', { cls: 'sec ch-f', txt: 'Ver foto' }), box = el('div'); bf.onclick = function () { bf.disabled = true; api('chamadofoto', { id: x.id }).then(function (r) { if (r.ok) { box.textContent = ''; box.appendChild(el('img', { src: 'data:image/jpeg;base64,' + r.dados, cls: 'ch-img' })); } else toast(r.msg || 'Sem foto'); bf.disabled = false; }).catch(function () { bf.disabled = false; }); };
      c.appendChild(bf); c.appendChild(box);
    }
    if (d.gestao && !sug) {
      var lis = el('div', { cls: 'ch-ck' }), dt = el('input', { type: 'date', cls: 'ch-dt' });
      if (x.prazo) dt.value = x.prazo;
      CH_ET.forEach(function (nome, i) {
        var on = x.etapas[i], b = el('button', { cls: 'ch-et' + (on ? ' on' : '') }, [el('span', { cls: 'ch-bx', txt: on ? '✔' : '' }), el('span', { cls: 'ch-en', txt: nome + (i === 2 && on ? ' · ' + chData(x.prazo) : '') })]);
        if (i === 3 && !d.trio) { b.disabled = true; b.title = 'Só o Trio Gestor'; b.appendChild(el('small', { txt: ' só o Trio' })); }
        b.onclick = function () {
          var pay = { id: x.id, etapa: i + 1, marca: !on };
          if (i === 2 && !on) { if (!dt.value) { toast('Escolha a data do prazo'); return; } pay.data = dt.value; }
          b.disabled = true; api('chamadoetapa', pay).then(function (r) { if (!r.ok) { toast(r.msg || 'Não deu'); b.disabled = false; return; } recarrega(); }).catch(function () { b.disabled = false; toast('Sem conexão'); });
        };
        lis.appendChild(b); if (i === 2) lis.appendChild(el('div', { cls: 'ch-dtl' }, [el('small', { txt: 'Data do prazo: ' }), dt]));
      });
      c.appendChild(lis);
    }
    if (d.gestao && sug && x.status === 'ANALISE') {
      if (d.trio) {
        var ob = el('input', { type: 'text', placeholder: 'Resposta da escola (opcional)', maxlength: '200' }), ba = el('button', { txt: 'Acatar' }), bq = el('button', { cls: 'sec', txt: 'Arquivar' });
        function dec(v) { api('chamadodecidir', { id: x.id, decisao: v, obs: ob.value }).then(function (r) { if (!r.ok) { toast(r.msg || 'Não deu'); return; } recarrega(); }); }
        ba.onclick = function () { dec('ACATADA'); }; bq.onclick = function () { dec('ARQUIVADA'); };
        c.appendChild(ob); c.appendChild(el('div', { cls: 'row' }, [ba, bq]));
      } else c.appendChild(el('div', { cls: 'muted', txt: 'A decisão é do Trio Gestor.' }));
    }
    if (!d.gestao && !x.etapas[0] && x.status !== 'ACATADA' && x.status !== 'ARQUIVADA') {
      var bx = el('button', { cls: 'sec ch-f', txt: 'Apagar' }); bx.onclick = function () { bx.disabled = true; api('chamadoexcluir', { id: x.id }).then(function (r) { if (!r.ok) { toast(r.msg || 'Não deu'); bx.disabled = false; return; } recarrega(); }); }; c.appendChild(bx);
    }
    return c;
  }
  function telaChamados() {
    var sh = janelaCheia('Infraestrutura e Conservação'), cx = el('div'); sh.appendChild(cx);
    var aba = 'meus';
    function carrega() { cx.textContent = ''; cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' })); api('chamadolista').then(function (d) { desenha(d); }).catch(function () { cx.textContent = 'Sem conexão. Tente de novo.'; }); }
    function formChamado(d, fim) {
      var tipo = '', chips = el('div', { cls: 'prz-fil' }), loc = el('input', { type: 'text', placeholder: 'Onde? (sala, corredor, banheiro…)', maxlength: '60' }), ds = el('textarea', { placeholder: 'O que está acontecendo?', maxlength: '400', rows: '3' });
      d.tipos.forEach(function (t) { var b = el('button', { cls: 'prz-f', txt: t }); b.onclick = function () { tipo = t; Array.prototype.forEach.call(chips.children, function (c) { c.classList.remove('on'); }); b.classList.add('on'); }; chips.appendChild(b); });
      var foto = '', fi = el('input', { type: 'file', accept: 'image/*', style: 'display:none' }), fb = el('button', { cls: 'sec', txt: '📷 Foto (opcional)' }), pv = el('img', { cls: 'ch-img', style: 'display:none' });
      fb.onclick = function () { fi.click(); };
      fi.onchange = function () { var f = fi.files && fi.files[0]; if (!f) return; murImagem(f, 1280, 1280, false, 0.72).then(function (r) { foto = r.b64; pv.src = 'data:image/jpeg;base64,' + r.b64; pv.style.display = ''; fb.textContent = '📷 Trocar foto'; }).catch(function () { toast('Foto inválida'); }); };
      var msg = el('div', { cls: 'msg' }), env = el('button', { txt: 'Enviar chamado' });
      env.onclick = function () {
        if (!tipo) { msg.textContent = 'Escolha o tipo.'; return; } env.disabled = true; msg.textContent = '';
        api('chamadoabrir', { tipo: tipo, local: loc.value, desc: ds.value, foto: foto }).then(function (r) { env.disabled = false; if (!r.ok) { msg.textContent = r.msg; return; } toast('Chamado enviado'); aba = 'meus'; carrega(); }).catch(function () { env.disabled = false; msg.textContent = 'Sem conexão.'; });
      };
      return el('div', { cls: 'ch-form' }, [el('label', { txt: 'Tipo do problema' }), chips, el('label', { txt: 'Onde' }), loc, el('label', { txt: 'Descrição' }), ds, fb, fi, pv,
        el('div', { cls: 'muted', txt: 'Sem pessoas na foto. Ela vai só para o Administrativo e o Trio Gestor.' }), env, msg]);
    }
    function formSug(d) {
      var it = el('select'), loc = el('input', { type: 'text', placeholder: 'Em qual sala ou lugar?', maxlength: '60' }), ds = el('textarea', { placeholder: 'Em uma frase: o que melhoraria?', maxlength: '300', rows: '3' });
      it.appendChild(el('option', { value: '', txt: 'Escolha o equipamento…' })); d.itensSug.forEach(function (t) { it.appendChild(el('option', { value: t, txt: t })); });
      var msg = el('div', { cls: 'msg' }), env = el('button', { txt: 'Enviar sugestão' });
      env.onclick = function () { env.disabled = true; msg.textContent = ''; api('chamadosugerir', { item: it.value, local: loc.value, desc: ds.value }).then(function (r) { env.disabled = false; if (!r.ok) { msg.textContent = r.msg; return; } toast('Sugestão enviada'); aba = 'meus'; carrega(); }).catch(function () { env.disabled = false; msg.textContent = 'Sem conexão.'; }); };
      return el('div', { cls: 'ch-form' }, [el('div', { cls: 'muted', txt: 'Aqui entram sugestões sobre coisas e equipamentos da escola (ar-condicionado, ventilador, carteiras…). A escola analisa e decide.' }), el('label', { txt: 'Equipamento' }), it, el('label', { txt: 'Onde' }), loc, el('label', { txt: 'Sua sugestão' }), ds, env, msg]);
    }
    function desenha(d) {
      cx.textContent = '';
      var abas = [['meus', 'Meus'], ['novo', d.pode === 'chamado' ? 'Abrir chamado' : 'Sugerir melhoria']]; if (d.gestao) abas.push(['todos', 'Acompanhar' + (d.abertos ? ' (' + d.abertos + ')' : '')]);
      var fil = el('div', { cls: 'prz-fil' }); abas.forEach(function (a) { var b = el('button', { cls: 'prz-f' + (a[0] === aba ? ' on' : ''), txt: a[1] }); b.onclick = function () { aba = a[0]; desenha(d); }; fil.appendChild(b); }); cx.appendChild(fil);
      if (aba === 'novo') { cx.appendChild(d.pode === 'chamado' ? formChamado(d) : formSug(d)); if (d.pode === 'chamado' && d.sugestaoTambem) { var bs = el('button', { cls: 'sec', style: 'margin-top:12px', txt: 'Prefiro enviar uma sugestão de melhoria' }); bs.onclick = function () { d.pode = 'sugestao'; desenha(d); }; cx.appendChild(bs); } return; }
      var L = aba === 'todos' ? d.todos : d.meus;
      if (aba === 'todos') {
        var ff = el('div', { cls: 'prz-fil' }), mf = d._f || 'abertos'; [['abertos', 'Abertos'], ['sug', 'Sugestões'], ['res', 'Resolvidos']].forEach(function (f) { var b = el('button', { cls: 'prz-f' + (f[0] === mf ? ' on' : ''), txt: f[1] }); b.onclick = function () { d._f = f[0]; desenha(d); }; ff.appendChild(b); }); cx.appendChild(ff);
        L = L.filter(function (x) { return mf === 'abertos' ? (x.nat === 'CHAMADO' && x.status === 'ABERTO') : (mf === 'sug' ? x.nat === 'SUGESTAO' : (x.nat === 'CHAMADO' && x.status === 'RESOLVIDO')); });
      }
      if (!L.length) { cx.appendChild(el('div', { cls: 'muted', style: 'margin-top:10px', txt: aba === 'todos' ? 'Nada por aqui.' : 'Você ainda não abriu nada. Toque em "' + abas[1][1] + '".' })); return; }
      L.forEach(function (x) { cx.appendChild(chCard(x, d, carrega)); });
    }
    carrega();
  }

  // ---------- v35: Tertulia (guia tecnico iOS: 2 paginas para o professor) ----------
  var TE_F = { TURMA: 'Turma inteira', GRUPOS: 'Em grupos', INDIVIDUAL: 'Individual' };
  var TE_ST = { devolveu: ['Devolveu', '#16A34A'], leu: ['Leu', '#F59E0B'], enviado: ['Enviado', '#0066B3'], pendente: ['Pendente', '#DC2626'] };
  function teChip(st) { return el('span', { cls: 'status-chip st-' + st, txt: TE_ST[st][0] }); }
  function teGrupo(filhos) { return el('div', { cls: 'group' }, filhos); }
  function teRow(esq, dir) { return el('div', { cls: 'row' }, [typeof esq === 'string' ? el('span', { txt: esq }) : esq, dir || el('span')]); }
  function teSec(t) { return el('div', { cls: 'section-label', txt: t }); }
  function teObrig(t) { return el('span', {}, [el('span', { txt: t }), el('b', { style: 'color:#dc2626', txt: '*' })]); }
  function teHoje() { var n = new Date(); return n.getFullYear() + '-' + ('0' + (n.getMonth() + 1)).slice(-2) + '-' + ('0' + n.getDate()).slice(-2); }
  function telaTertulia() {
    var sh = janelaCheia('Tertúlia'), wrap = el('div', { cls: 'ter-wrap' }); sh.classList.add('ter-sheet'); sh.appendChild(wrap);
    function topbar(volta, titulo, dir) {
      var b = el('button', { cls: 'btn-back', txt: '‹ Voltar' }); b.onclick = volta;
      return el('div', { cls: 'topbar' }, [b, el('strong', { txt: titulo }), dir || el('span', { style: 'width:28px' })]);
    }
    function btnX() { var x = el('button', { cls: 'btn-x', txt: '✕' }); x.onclick = voltaCamada; return x; }
    function tela(nodes) { wrap.textContent = ''; nodes.forEach(function (n) { wrap.appendChild(n); }); }
    function carrega(ir) { wrap.textContent = ''; wrap.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' })); api('tertulialista').then(function (d) { if (d.papel === 'aluno') aluno(d, ir); else prof(d, ir); }).catch(function () { wrap.textContent = 'Sem conexão. Tente de novo.'; }); }
    function baixa(id, btn) { btn.disabled = true; api('tertulialeu', { id: id }); api('tertuliabaixar', { id: id }).then(function (r) { btn.disabled = false; if (r.ok) baixaB64(r.nome, r.mime, r.dados); else toast(r.msg || 'Não deu'); }).catch(function () { btn.disabled = false; toast('Sem conexão'); }); }
    // ================= ALUNO =================
    function aluno(d) {
      var nodes = [topbar(voltaCamada, 'Tertúlia'), teSec('Suas tertúlias')];
      if (!d.itens.length) nodes.push(teGrupo([el('div', { cls: 'row' }, [el('span', { cls: 'muted', txt: 'Nenhuma tertúlia por enquanto. Quando um professor enviar um texto para a sua turma, ele aparece aqui.' })])]));
      else nodes.push(teGrupo(d.itens.map(function (x) {
        var r = el('button', { cls: 'row lnk' }, [el('span', { cls: 'tx' }, [el('b', { txt: x.titulo }), el('small', { txt: (x.comp ? x.comp + ' · ' : '') + TE_F[x.formato] + (x.prazo ? ' · até ' + chData(x.prazo) : '') + (x.status !== 'ABERTA' ? ' · encerrada' : '') })]), el('span', { cls: 'dir' }, [teChip(x.st), el('i', { cls: 'chev', txt: '›' })])]);
        r.onclick = function () { detalhe(x); }; return r;
      })));
      tela(nodes);
    }
    function detalhe(x) {
      var ab = x.status === 'ABERTA', ta = el('textarea', { cls: 'field-full', rows: '6', maxlength: '1500', placeholder: x.formato === 'GRUPOS' ? 'O ponto de vista do grupo (qualquer um do grupo pode escrever e devolver)' : 'O seu ponto de vista sobre o texto' }), msg = el('div', { cls: 'msg' }); ta.value = x.texto || '';
      var info = [teRow('Título', el('b', { txt: x.titulo })), teRow('Componente', el('span', { cls: 'pill', txt: x.comp || '—' })), teRow('Professor', el('span', { cls: 'muted', txt: x.prof })), teRow('Formato', el('span', { cls: 'pill', txt: TE_F[x.formato] + (x.grupo ? ' · G' + x.grupo : '') }))];
      if (x.colegas.length) info.push(teRow('Com', el('span', { cls: 'muted', txt: x.colegas.join(', ') })));
      info.push(teRow(teObrig('Devolver até '), el('span', { cls: 'pill pill-date', txt: chData(x.prazo) + '/' + String(x.prazo).slice(0, 4) })));
      var nodes = [topbar(function () { carrega(); }, 'Tertúlia', btnX()), teSec('Texto'), teGrupo(info)];
      if (x.instrucao) nodes.push(teSec('Orientação'), teGrupo([el('div', { cls: 'row' }, [el('span', { txt: x.instrucao })])]));
      if (x.temArq) { var bl = el('button', { cls: 'dropzone', style: 'margin:10px' }, [el('span', { cls: 'pdf-ico', txt: 'PDF' }), el('br'), el('strong', { txt: 'Ler o texto (PDF)' }), el('br'), el('small', { style: 'color:#6c6c70', txt: x.arqNome || 'Toque para abrir' })]); bl.onclick = function () { baixa(x.id, bl); }; nodes.push(teSec('Anexo'), teGrupo([bl])); } else api('tertulialeu', { id: x.id });
      nodes.push(teSec(x.formato === 'GRUPOS' ? 'Ponto de vista do grupo' : 'Meu ponto de vista'), teGrupo([el('div', { cls: 'row' }, [ta])]));
      if (x.devolveuEm) nodes.push(el('div', { cls: 'ter-nota', txt: 'Devolvido em ' + x.devolveuEm }));
      if (ab) {
        var bd = el('button', { cls: 'btn-submit', txt: x.est === 'DEVOLVEU' ? 'Devolver de novo' : 'Devolver' });
        bd.onclick = function () { bd.disabled = true; api('tertuliadevolver', { id: x.id, texto: ta.value }).then(function (r) { bd.disabled = false; if (!r.ok) { msg.textContent = r.msg; return; } toast('Devolvido'); carrega(); }).catch(function () { bd.disabled = false; msg.textContent = 'Sem conexão.'; }); };
        nodes.push(bd);
      } else nodes.push(el('div', { cls: 'ter-nota', txt: 'Esta tertúlia foi encerrada pelo professor.' }));
      nodes.push(msg); tela(nodes);
    }
    // ================= PROFESSOR: pagina 2 (Acompanhamento) e pagina 1 (Nova Tertulia) =================
    function prof(d, sel) {
      var itens = d.itens, atual = null;
      itens.forEach(function (x) { if (sel && x.id === sel) atual = x; }); if (!atual) atual = itens[0] || null;
      var badge = el('span', { cls: 'badge-prof', txt: 'Professor' }), corpo = el('div'), filtro = '';
      var nova = el('button', { cls: 'row lnk', style: 'color:#0066b3;font-weight:600' }, [el('span', { txt: '＋ Nova tertúlia' }), el('i', { cls: 'chev', txt: '›' })]); nova.onclick = function () { form(d); };
      var linhas = [];
      if (itens.length) {
        var se = el('select', { cls: 'pill' }); itens.forEach(function (x) { se.appendChild(el('option', { value: x.id, txt: x.turma + ' · ' + x.titulo.slice(0, 28) })); }); se.value = atual.id; se.onchange = function () { prof(d, se.value); };
        linhas.push(teRow('Tertúlia', se));
      }
      linhas.push(nova);
      tela([topbar(voltaCamada, 'Acompanhamento', badge), teSec('Tertúlia'), teGrupo(linhas), corpo]);
      if (!atual) { corpo.appendChild(el('div', { cls: 'ter-nota', txt: 'Você ainda não enviou nenhuma tertúlia. Toque em "Nova tertúlia".' })); return; }
      corpo.appendChild(el('div', { cls: 'muted', style: 'padding:10px 8px', txt: 'Carregando…' }));
      api('tertuliapainel', { id: atual.id }).then(function (r) { corpo.textContent = ''; painel(corpo, r, atual, d); }).catch(function () { corpo.textContent = 'Sem conexão.'; });
    }
    function painel(corpo, r, atual, d) {
      var filtro = '', pil = el('div', { cls: 'filters' }), lis = el('div'), unid = r.porGrupo ? 'Grupos da turma' : 'Alunos da turma';
      ['devolveu', 'leu', 'enviado', 'pendente'].forEach(function (st) {
        var b = el('button', { cls: 'filter-pill' }, [el('i', { cls: 'dt', style: 'background:' + TE_ST[st][1] }), el('span', { txt: TE_ST[st][0] + ' ' + r.cont[st] })]);
        b.onclick = function () { filtro = filtro === st ? '' : st; Array.prototype.forEach.call(pil.children, function (c) { c.classList.remove('on'); }); if (filtro) b.classList.add('on'); des(); }; pil.appendChild(b);
      });
      function icone(st) { var c = el('i', { cls: 'st-ic', style: 'background:' + TE_ST[st][1], txt: st === 'devolveu' ? '✓' : (st === 'pendente' ? '!' : '') }); return c; }
      function det(u) { return u.est === 'devolveu' ? 'Devolvido · ' + u.quando : (u.est === 'leu' ? 'Leu · ' + u.quando : (u.est === 'enviado' ? 'Enviado · ' + u.quando : 'Não abriu ainda')); }
      function des() {
        lis.textContent = ''; var L = r.unidades.filter(function (u) { return !filtro || u.est === filtro; });
        if (!L.length) { lis.appendChild(teGrupo([el('div', { cls: 'row' }, [el('span', { cls: 'muted', txt: 'Ninguém neste filtro.' })])])); return; }
        lis.appendChild(teGrupo(L.map(function (u) {
          var cx = el('div', { cls: 'un' }), det2 = el('div', { cls: 'un-det', style: 'display:none' });
          u.membros.forEach(function (m) { det2.appendChild(el('div', { cls: 'un-m' }, [el('span', { txt: m.nome }), teChip(m.est)])); });
          det2.appendChild(el('div', { cls: 'un-t', txt: u.texto || 'Sem ponto de vista devolvido ainda.' }));
          var row = el('button', { cls: 'row lnk' }, [el('span', { cls: 'esq' }, [icone(u.est), el('span', { cls: 'tx' }, [el('b', { txt: u.nome }), el('small', { txt: det(u) })])]), el('span', { cls: 'dir' }, [teChip(u.est), el('i', { cls: 'chev', txt: '›' })])]);
          row.onclick = function () { det2.style.display = det2.style.display === 'none' ? '' : 'none'; };
          cx.appendChild(row); cx.appendChild(det2); return cx;
        })));
      }
      corpo.appendChild(pil); corpo.appendChild(teSec(unid)); corpo.appendChild(lis); des();
      corpo.appendChild(el('div', { cls: 'ter-nota', txt: 'Resumo: ' + r.cont.devolveu + ' devolveu · ' + r.cont.leu + ' leu · ' + r.cont.enviado + ' enviado · ' + r.cont.pendente + ' pendente' }));
      var T = r.unidades.length, lido = r.unidades.filter(function (u) { return u.est === 'devolveu' || u.est === 'leu'; }).length, dev = r.cont.devolveu, enc = r.status !== 'ABERTA';
      function stp(ok, andando) { return ok ? 'Concluído' : (andando ? 'Em andamento' : 'Aguardando'); }
      corpo.appendChild(teSec('Itinerário da tertúlia'));
      corpo.appendChild(teGrupo([teRow('Leitura e Debate', el('span', { cls: 'muted', txt: stp(T && lido === T, lido > 0) })), teRow(r.porGrupo ? 'Ponto de vista do grupo' : 'Ponto de vista', el('span', { cls: 'muted', txt: stp(T && dev === T, dev > 0) })), teRow('Fechamento', el('span', { cls: 'muted', txt: enc ? 'Concluído' : (T && dev === T ? 'Em andamento' : 'Aguardando') }))]));
      corpo.appendChild(el('div', { cls: 'ter-nota', txt: atual.turma + ' · ' + (r.comp || '') + ' · ' + TE_F[r.formato] + ' · devolver até ' + chData(r.prazo) }));
      var en = el('button', { cls: 'btn-submit sec', txt: enc ? 'Reabrir tertúlia' : 'Encerrar tertúlia' }); en.onclick = function () { api('tertuliaencerrar', { id: atual.id, reabrir: enc }).then(function () { carrega(atual.id); }); }; corpo.appendChild(en);
    }
    function form(d) {
      var tu = el('select', { cls: 'pill', id: 'turma' }), co = el('select', { cls: 'pill' }), ti = el('input', { cls: 'field-full', placeholder: 'Título do texto', maxlength: '90' }), ori = el('textarea', { cls: 'field-full', rows: '3', maxlength: '800', placeholder: 'Orientação para a discussão (opcional se enviar o PDF)' });
      var pz = el('input', { cls: 'pill pill-date', type: 'date', required: 'required' }), fm = 'TURMA', pdfOk = false, arq = null, msg = el('div', { cls: 'msg' });
      pz.min = teHoje(); var env = el('button', { cls: 'btn-submit', txt: 'Enviar para a turma' }); env.disabled = true;
      function validar() { env.disabled = !(ti.value.trim() && pz.value && pz.value >= teHoje() && (pdfOk || ori.value.trim())); }
      d.turmas.forEach(function (t) { tu.appendChild(el('option', { value: t, txt: t })); });
      function comps() { co.textContent = ''; (d.comps[tu.value] || []).forEach(function (c) { co.appendChild(el('option', { value: c, txt: c })); }); } tu.onchange = comps; comps();
      var seg = el('div', { cls: 'segmented' }), tg = el('select', { cls: 'pill' }), rowTg = el('div', { cls: 'row', style: 'display:none' }, [el('span', { txt: 'Pessoas por grupo' }), tg]); for (var k = 2; k <= 8; k++) tg.appendChild(el('option', { value: String(k), txt: String(k) })); tg.value = '4';
      Object.keys(TE_F).forEach(function (f) { var b = el('button', { cls: f === 'TURMA' ? 'active' : '', txt: TE_F[f] }); b.onclick = function () { fm = f; Array.prototype.forEach.call(seg.children, function (c) { c.classList.remove('active'); }); b.classList.add('active'); rowTg.style.display = f === 'GRUPOS' ? '' : 'none'; }; seg.appendChild(b); });
      var lbl = el('strong', { txt: 'Toque para anexar o PDF' }), fi = el('input', { type: 'file', accept: 'application/pdf', style: 'display:none' });
      fi.onchange = function () { var a = fi.files && fi.files[0]; if (!a) { pdfOk = false; arq = null; validar(); return; } if (a.size > 5 * 1024 * 1024) { toast('O arquivo excede o limite de 5 MB.'); fi.value = ''; pdfOk = false; arq = null; lbl.textContent = 'Toque para anexar o PDF'; validar(); return; } pdfOk = true; arq = a; lbl.textContent = a.name + ' (' + (a.size / 1048576).toFixed(1) + ' MB)'; validar(); };
      ti.oninput = validar; ori.oninput = validar; pz.onchange = validar; pz.oninput = validar;
      var dz = el('label', { cls: 'dropzone' }, [el('span', { cls: 'pdf-ico', txt: 'PDF' }), el('br'), lbl, el('br'), el('small', { style: 'color:#6c6c70', txt: 'Escolha no celular (máx. 5 MB)' }), fi]);
      env.onclick = function () {
        msg.textContent = ''; env.disabled = true;
        function manda(b64, nome) { api('tertuliacriar', { turma: tu.value, comp: co.value, titulo: ti.value.trim(), formato: fm, tamGrupo: tg.value, prazo: pz.value, instrucao: ori.value.trim(), arquivo: b64, arquivoNome: nome }).then(function (r) { if (!r.ok) { msg.textContent = r.msg; validar(); return; } toast('Tertúlia enviada'); carrega(r.id); }).catch(function () { msg.textContent = 'Sem conexão.'; validar(); }); }
        if (arq) lerB64(arq).then(function (b) { manda(b, arq.name); }).catch(function (e) { msg.textContent = e.message; validar(); }); else manda('', '');
      };
      tela([topbar(function () { carrega(); }, 'Tertúlia', btnX()), teSec('Turma e componente'), teGrupo([teRow('Turma', tu), teRow('Componente', co)]), teSec('Conteúdo da tertúlia'), teGrupo([el('div', { cls: 'row' }, [ti]), el('div', { cls: 'row' }, [ori])]),
        teSec('Formato e prazo'), teGrupo([el('div', { cls: 'row' }, [seg]), rowTg, teRow(teObrig('Devolver até '), pz)]), teSec('Anexo (PDF até 5 MB)'), teGrupo([dz]), env, msg]);
    }
    carrega();
  }
  // ---------- v32: ENEM ----------
  function barrasV(itens, alt) {
    var cx = el('div', { cls: 'enm-bars' });
    itens.forEach(function (x) { var cor = x.pct < 34 ? '#3B82F6' : (x.pct < 67 ? '#F59E0B' : '#DC2626'), col = el('div', { cls: 'enm-col' }, [el('b', { txt: x.pct + '%' }), el('div', { cls: 'enm-t', style: 'height:' + (alt || 90) + 'px' }, [el('i', { style: 'height:' + Math.max(3, x.pct) + '%;background:' + cor })]), el('small', { txt: x.rot })]); cx.appendChild(col); });
    return cx;
  }
  function enmDatas(c) { var l = []; if (c.insIni || c.insFim) l.push('Inscrição: ' + (c.insIni ? chData(c.insIni) : '?') + ' a ' + (c.insFim ? chData(c.insFim) : '?')); if (c.prova1) l.push('1º dia: ' + chData(c.prova1)); if (c.prova2) l.push('2º dia: ' + chData(c.prova2)); return l.join(' · '); }
  var ENM_IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHEAAAB4CAYAAADFcR0YAAA5WElEQVR42u19d5xcVdn/9znn3Dt1ezbZ9JAGJPTAS2cT5EWU2NBZkKKoiApKFV5EZHZAf3ZQEd4XFAQUkBlCL5G2uwKhpLdNz6bubrbPTr/3nvP8/phdCAiYQBIC5nw+k/1jszN3zvc87fuUA+xbO7Wi0agAgNN+cdsxR//8zv/9ZvyfF720sa9i8PeROMs9/UxiHyw7t2IDe8YVw7+ZGjbxuw3tuVuveGbOvLOfePVXs7M8OlFHGgBF4nG5D8S9dNUO/MwjkOpxQ16rb0ShWVeOf7mDr7r+by8s/Maj8y5mZpGoq9OIxCUz0z4Q97KVHjGiCIqXZ1uAFAVhWUO4K+v3FvdZVf9sdf542l+ef/rGV1adhESdJiLe3VK5D8SdXOHWVgaAoZa3wp/tkVau36ezGSMgpQhWcrcb8pb0+U59aP7GpvMenfd/zFySqKvTuxNI2gfLB/JuBNfXy8/c8tTN643vnB6pynvzHoLlozQKQrp5rRWnaFSpFmW51pemHzbp4l9OP3QpInHJ8YghIt4HIgCAiQe2oh6g5gQIEWBKYyMB09G2ej4BwPzt/mIagOGTpzHQiObO6TwlAkY9UF+PouH6AJt788IV455dtf6Czn7xvc35ksqkE4IIV2pj8sInPe3XGTWC+70jhoauvDNy7B+KHmxcJurq9H8kiNEoi+apCeqorqamGTM0gF16omsbGhQATJ8+3dQD/G8lJhKXSBTBeLKdx/99fvPVy7d1fXNdhqycQyBfmSkNlMGXS1F5poXGVzq/fvyCM6JElKuNRlVTLOZ98kFkpkgiIYAIEnX1DMTM4K9sQShoE2jMoKyLUdXjYWiyO1We7E+XpvKFSselUCaTFZ52hTEOBJEpKQlzWWm40ybkaoZVtVeV+tuGhZGcBvTXWKo37+l3YFSM+aZEwDEi815xYyOmi6bYDA8A/tpROOKefzTFWjNm5qZ0EHlUej7bLwLog190ixFW/yufP2bqJdcdOmUB4nGJXSCRtPfhxlSXgEgsByP21sZJAI9leez8lq6JLR3JupTBJJfEyGQqOQpWwO/CEo4B8h7DQMGDgqsZxBrMLkgQbJ8FxS6E0fArCQWHlTSeT1rJkGWtCiq5aliQ5k8eM7Txu1W+LUTU/05Qpyyv51gsZt4NzFjzVEKiTisCbly06aRnF6z7zZp+cVSPZwH+gDa2YMvtVZP8TvqE8aO/84fpB95f29CgmmbM8D4ZIDJTJAExECwPAqp+u7b/v1ra2qdtSmVm9mbzx7u+8tC2gkS/kfCEDcfzACXhuB5Ly2YmyWDJhgQzJATRgKljGNYwxhGCAWgtBBsSxCAlAPZQ6idUiAKGKA2/dtaPsQMNo2qGPH/I2Ool51aIZke/qV0pEo+LRCRi3mlHo8wiRvUAYoaZA1977LXvLdvS8cNWhIen7SoNGWAv3aX2szM47cCRZ/5u+tR4bbRBDUryxxLEKLOIJRI0qFaYOfCT5e1nbujPfa7fFVOSGXNAezKPXpLIuB60sA3ssCHlIzaKjMekpQcDQ0T05rdiZgAEggBIAIyi98IGBIDAUEawZAlNLhx4RgrDEi5RIS/8QlCp5UOZn1BBWafaz0uHKO+Rs06cct9/E23wtrOjjdOn63faz+2dl4Z0uua3j8/9v2V9zhd6udwYEWSJtBjqdulPTx56/i2nHX3fh7GR9NGCB8KA5LUwl9+6vO+bm3t7v7s+nZ+0IU9wKAQ3p1jCbwoKMAShBROEAJEANIGYwK6BIABgCMGA0YBgA2IWIBAkmIBBHUhMEAwwGB4xmDWElGBPC8NMgiUAMoINe9qBVFoGhIsqKmC/kJUcURqct1/I+dkNh417mYjc9wSTmWobG2XTjBmeLSW+NOu5m+duzF7W4ZUAPr+nCym1n5XlUw4cGfnDf0+b9UFVK30U4DUnEjR4Su9pdY58tWXbxWs7c59f6/kq+zyNnGbNwTAMLDKsBLEAwQAwYAKYTPHJjYHwDJMMamM0oAskWZNkI/xKQggDNi4ABlPxT7gYnRT/XBjAEhAkoDXBcw20kYaUnz0W8BgslSQyLDzHMT5itoWnApZAhdeD8aXWsnFhvuuG4yfdOWTAfkaYZQJ4m5qNRqMiBgCxmLnqjQ3nzVm65n/X93khR1R52kCOsPv0KRPCdX/47HGPRBsaVGwngaQ96bBMHziVAHDrFue4eRs3XtjSlfpqS85vp3UQOb9fOxKkBQtmAbCC0D4oLcAiDxDDkAKDDRnXKCcvg4JIhQykdBBkDcspIFwooMznXxPy250+H2Ck0TAD/JR5i6cSBkyaFEuFnDbo6e8/MKf8FSnPoGAkyA4gV9DwNAA7ZBwjWLMiFoLhFYTSBaqWDsbahZYjJgz/yw8PrrptFFH3oBO0vX3fXsXevnjTwbPmr35oUZ+c7IaHFZDts8cjmfnS4QfWXlc7bsHOSuQeATHCLBNU/EJP5nj87JVbLlvU1nfR2oItU44Frco8AZ800iWPGIYZDAYbAaktKEgYmTMwniHXU2FbolR5KMn2YEJlSSvJzNyA5WVHDClfYPLewhF+f8+VU0auIqLszjzn4z3ZMa+sbxuTymfGOp6ZWDBifCrnjGnr6Tuu2yqx+6xS9LsWXOEzRBYryw/2NKSTkfuVAJNkdsP46vJf3nzksD8TkfduQf0guI+05cbd+cqyJ+Z1m4PSeeGoAuwpZYXVP/zaQZ89I1C+DtGowLt4wXscRGYmqksIJOo0M5dfv7r/ggVbNl6zrM+tai344AVrNBmfUCxIGAPAg2GAMEAzkmbWjvGcrAjbhioDCqMsRoXy5g7xW02Th5Y+84X9yxdPGTj976K7d44bjv1rLGgRcMOCFePatFXblucvt/dlprfnTUk/l6M/Bxh/QCsryJxPwSr0q9EVIUySucRJE4bddvmBFY1FT5bf5nUPgruJufK7f/vnPQva8zMzgVGOpH778FDvsl9//jMnHPn7+hTX1/OOUHS0Wx2XgQD5th4+e96G3ujCtu7Jm/qzyFslXkGWSY+DJAxDoQBJBYAlPCZIKdnovPF5WVlhaQz3EYb7TPOw0tATh4wf+sxF1dZLtH3wHY/L2upqGjp9OiORwJRIhHeIcXkPRmhgq9FR3fg2ZkgCWMA86q9vrDmpI29HWlO5E7Z49pC2gkTeJSZJWhK4wpLWOOrHkaNC9TcfNfoGIuJ3BvaD+8PM4vP3Nzz0cj9/KaVK8pX5lP84v3v3o98+7RuIRhV2wGOl3ak+mdn3w0V9Ny/qzHxvaXcaaSjPSJ8kO0Au2zBaQbABRBYk8rC0YEHGkJOS1X7G+AB3ji0JPzp1VM1Dl4/xv0D01mmubWA1tDPB8ciuJ5TfLZBvrq+nBL3FGgkAW5mH/uyNjWe1dGe+sTXlHdZqAkhrAZRWuJTtlcNNShxZHXjppMkjb7hobMnziMclb/e8AxLJbcyBc+9/6p8Lk74jbFmeL81v8x8zquy79375xNt3hGel3RWwP5bjiU8v6bxj7tbcjPUpT5tQCTlSCU8YeEYDUBDGBgwgRYEZOaNSKTm2PIDxfqd9XJn83YXHTPjb4URbt+c2h3ZO50QEZqfI6oHELA+Q5e/5/+qL/9TX13ORD//Xz3jTQWtsNIM2y6ckfrFi67Fz1vf9cGVH/xmrZRjwlXk+IxDQjpqkUnzkMPvy3504+ffv1FLRKItYjMySvr6KSx9eMHthn/dfGeW6B4QMXThtytQfHDZh9eD/2SPe50A4jd9uSp39xec39A5/YD377291gw91s//BTvbN6mTxaCvTrHYWD/ewfCzJ1qxWI+9exiMTq/jUx5fmLpnXdu8q5pHbq8oIsxx87x15jiiziMRZxpklPlRmnQnRqIgyi3fL0DMzDfCrBAAKwE8Xbjns5MdenXPgU2s4+Ld17Ev05Cse2KQP+tsb/NXZ8/+yjrlsUFttr1oB4J7mZNW0WxNrSn/3DJfe0sAn3P3CAmb2RaNR8X7fg3aZA0PEShCuW5+++MWVLX9c0cNIWlVaWyFpjIYEF1kTEGAIlm3BdZJe2OtRUwLGHFBemqg7dtyNp/touXkfJmRH7fA7ns9aswZipUmVdANDclwIOZ4r2DMulFsAABLKyzmeW+Igry1XHzXEnz5uzJjce0k13pG6isTjMrF8OSNWpNuuXLz5gua2/A/XOcExHX0ZBC14IVuryf7U3HOOHHvWOTU167cPJQa91tgbS496akFbw6q08FeV++SJleJH95xx/C/eT63SrnJgVjIPuWtF5q7n1rR9rjld0OQrE8YqI08TwAymIu9lsYQ0LlOhB8PLiQ6vwJaZU8d97RsV1MADm8Tvocp2ZC1q41BDV9sYT2BcjvXolDanGeEfx45WxpgSkqrEgH1sjM1aWyBBEMWQhgggGC2VMETcK427yLhOr4/x2hB/6PFRB4/ZWEdvj/3ATG8L7Lc7SBuYh//8lY2XLNrcceUmE7RSwpcvDxj//ki2nzZu+BevOmz069s7PIMc6hVPzP/8cy3bHt3o2WZKqcp8/+RDDjl3fOWmaJTp3dQq7QoAmdn6wYLu5xo6srVr+jxP2GXK01S0e0LBsAZEkWkJCFfb/d1yol3AMVNG33vuweWx/yJaH4nH5ZRI5D1TPu9r15kRfWJ+gMYPO6+f5PeznhkPlkEtCHkhoIJB+CBBpkjJSe0C2bQrQe3Qop+gtQHnSXBOCBQYyBNYCsFB0lr4mNtChucj7y4LSv8WCvv60rqzMOnww3v+BdR30G0AcFtH9sQn31h513ptT+zIKs8HVgeGTPqo0eVf++XhIx/ZnhgYBPKMv754/as9OlZg4Pgh6r6nz5tx7hlfictE4l+lkT6sCmXm0EUvtz/0UnvutFWe8XSgVJH2QYDALEBCAPCgvSyEyehqKy0P8cvOT40bdfHVU8sTHzbTHY1GRSwWM79bsO6oVfn8a/1VNcLThLJgCch1YdI98ClsCVn2Zttwi9HeYh9Me0haq/cP+VedPqYsBUALerNQ4F82yDDL3zy72O8FhS3tEp/PcitTbna0Bd2tbNGm2tq6Lv3MZ5x3Olvbs1RLmCvuXLD+2tdX9V/aShVWmh0zrsQVn5lQcvbPpox54E3VSgAejEvfuefo4/73qTmLerPHjgzbmDFp1Jm3fOqQ+LvtlfowQXwfc+lFS7oeeHpT76c7dcizK6pUxilAkoYHAgtACIbf5DhkeszwsJHHDA03fOWo8d89nWh1JM5yIOH6gROj9fX1HIvFUCmCzaWWe5PKpSKey6rEeMsDilb4A/KVA6tKX/nCkGDnIFn9nhIdjVK0vh7NieLhTkRgmIgHQpvMwAsA2gE0R5ctswP5fMCMGKHigFcHvO17DJgELxKPy0OIegFcddPS9HNNLVvuWphzR65Ne84/Vm6567ql61I/PXjCk2/ypsuXc8Fx6YuHjjsv/8byxnW5/Mi5a7dcYSkVTyxfzrvMC1UALlva8czkZ1qY7l/vykQ32/E+9ie62f9QJ1sPd7N4OMm+h7pN1X2r9DGPLuVLFm7+NTOr7UshdvX66+rNo+It22reMwTiotf6psc5+Hp/df221wepJWVmqo1GFQA835UZ+elZDfNGPrSQK+5v9o55YF7up02LjwCA6MC+DO7PF/4cP3/irY/z/rc8lr/2pdeOGdRcH6o4KdrQoKQgXLOk82dTH1zC1t/WufKJXsbDXWw/lGR/PMnWgz1szepl30NtuvLeVXzCg4v09Uu2fWOAA6NBl3p3JJbfBlg8LiNxlv/ORd+T1RGD4DBz6CuNy/4xbtY6rrlrmXvSg69uvqGl4/Dtw4/aaIOaN2+eddIfHm0Y9dun+OQ7Hmtg/pDfZ7DmpH5Z55W1T63ksruWef6HuxmPdjMe6WQ5q4etRD/bj/SzfGiTCf51sZ7xxGrvN6uyXx08Qbu7IjoajYo9UXX9YVZ8YB+ZOXRmw5rGKQ8u4tH3vMqfm71sw0M9PHbwoA9K3I+fXnbCEb9+zN3/1wm+7LkFp3xgaRyUnls3F752ypOrdPW9K7yqRzqNmNXFeLST8Wgni0d6WCR6OPDINuO/f6E54ZllfNNm9ytvncB9Za7v3E9mDlzwyqq/H5KYz/s9uIw/8+SCOcwsB1sABsGa+fvHfzPxpif5v+/8xzPMLDDQ2LPDFeCROMsYkbmvn09oWNt29+sdBZENVotel4mFHKCGBYxhKPLYS7abw0sVPnfwuG9dMdp6qDY6GNTyPvTeTJiQiTILIsr96bjJ5x5aac1ys71YlTfHXvjS0nok6vT0xkY5JRJhAHTQxDF3lCmZ73bo1F8ubz8SsZgZ1IxiR+xMoo60rST+ubz1Z69vy1EhWKVzQhFbEgyGhIJwCQEGkOrSR4+okF84aFL0f0aF74owy6b66XofbO8BZDQqiMjce/LBdYeV6z+RW8DC1uy11y7a/OWmGTO85gGv+VenH7Z6ZNj3eMqFmL9mw3kAkEBixyQxChAzq2tX9P98zpb+kzpdpeEPSqZihoZYgLRAKUn40j3e5KBR00eEfnftfv4baxtYvbNUYd96B5CxmIkyg4j4iS/WfvfwkHy+p2DEnBXr//h0f391or6eo9OnCwPg6ImjYnaqM7+lrf3MPuYK1NVpMJPYEUbmri6c9fqGzmtW9xW0CldKV5uBnECRD7WhIDMZr0YZdeKYivgvDq663HwlIptOFt7eCmA8HpfRAZd/b5DISDwuiMh8+6ip50wt97VvLQRq4nM2/0HeEDOYPt3URhvUj0+a3DxmSPlf0mxVX/7M3EMAoLaxUYr3i2tiADOz9fq6rZctak+zLKkh11VQIBAYRAQhGCbbwdUqq46pCSw+45gRF3nXR0U0Hmfw3ocfD3hXHW8srx6WRiUA4r3A40rU1ekos/j08JKOzx938Mxq5W1b0ps767o1fWfFiMzQqdUCAJ189DG3BfJ5vXbFhlMBoOm2zveO1+oBAhH/qiVz2ZKO9LQ0BdnIoOBiJSeEEGAQLHJNiNIY589u+MGxoz/730TdXF//QTjQPbIG0fLpfkcnu8qxF3lbMSJT29Cgvl1tz59x4NAfMVzMeWPRz5jZl1ie8CLxuLjqsKplYeM+x9q9jJmDSNRp8X5q9BnmqXNWb71+TdIzri9ADhlowfAAaGYIMCjXx5PKbDrtqIN/Oi1ErdEGVrR320AGQN+++eYeXz553F9/cE7pAIx7RfzTNGOGV9vQoH4xbeJf9rO8v3emnfEXPzX/O4jFTKotrMBMw2qGPOFIEbz02bnj39OxiRGYmemFBZ31y1MinFJVXBABMmRgyIBJgEhCckEP9UMeM6rsH5eOxt+izKJ+OvZ6TzQeiQgACDqFaWNk4DwicEM0KveW55ve2Gg0IK798gk/GFkeaGnu6fnpnT186OxLiiT7V8495REvlyqsal5z/LuCWAxCCY+7OK65I3l6R84y2lcmmCQkMQQxGALKGOPLJcVhVVZP3WFDriKiAuo/eB5wT67lHR0EAKm2TfP7e7f9mJl9M2IxL7pdAP1Re6yReJyOJOo6eFTlhdofKHl2weKrQMS48HYrQtRWGQwsyGbSM98VxFixDoIbV3V/b0MWAa0CrBlEMCAUwwqLDexsP0/wazpyTNU1xxEtjcTjco/UgeySoz7dAIBjhxcX3OywzNM/vZuTz1XVT22mDwvkAOVHu8LRiTDLXx039flhNt2zYfXaLz7S0lKO3ueNAWAx/8lz8jVKiLeDGI2yABEWMI9ctmnLaduyDmtASMEguAAMDDGE8XQ5ufLoUeXPxvYr/dOu7nzdEycdAF36YsPCdD7zhr9n9VnYPO8aqkvo+umNHwpEGmzBqq1VkUhEbg/ozh6QKfX1bKJRcfJBE64uJ5O/d/a8C5BIaAA0vKzyxWDIP+xrD88e8bY3jRVrLvnBhVsv2JhTVTkRMMJSJDwHBAYLghRg6fTQ5HK4pxw16hqPQUDkYxdkxyMQYE1O3jy8atFq7SRbLl4579Iv0owmj/kDpXqImemyq6+bGv3tbyvR1OQlihvOAFQ0HrdjsZgZAHaHHKlYLGYiU6fSRROHdwQ8Or8n1XvJbRs3VgDAXy6YubG3bcvL69+Yf5R4mxqIRMwW5qq1HfkLu70wPF+YXDAkEyQrMAhSu6bG74hpY8JNXwGWAeB4BObjBmIkAQMQ50JH3/36kq4CdbUGqu3k39evuvloojodj0d2BkiaNm2aIiJu29ZW/fADs2ZNO7Y2dv4FP/jCNdf8vEJK4W154Z+XXXzppccmEgk9DdOsHQ1tEnV1GvG4fPQHkSeFX3Y/2TjnIgDMAJVL62G/JU98E8Q6QICIH1iT+fzGjDci42rDRMKQgGGC9jzYbFhmU2JCOOAcM2H4r4jIHSzT+LiBSADHIxF52axbO4Wv6vGNi7tMZa7DKs03P9y38b7xdXUJzbzD6o/nz5/vvvrqq8OOPnTqqqC0Z7du3HL97Ccee/TBB+7adODkQ/7y9OOPn/7Csy/+48Lv/WDGfMx3zz77exUA8E6V+64HbuBn0JI35LZ1fmrwM4eOGrY5azwhBpO9CcAoKbBqW/c5W7Ri9oVZQ0ATQQuGlBLk5vUQv8TocOjRM/xoQJQFfcx5UTYGwjf8lrXLkgKbu02Vu2SEyrxxb9FBiYHf344JADh+xqmHjp84ZfbXv3bBwjv/dE9r++bNP7fZeOw47KSz4d6OjvMtppO627eVPD979uMzZ55xs+bUjwFgO5X7/tLITEd+9+uPDbFK15/723snAsCWjq71gUCwTBTDiiI780C/Pnp9f+74FNvQ0hYGDAjACIKQBLe/W4wvUXTouGGPEpEXnf7xHmZUl0gYBqj8oM8u6ujC2p4V/Qq9XW5QNB/ftfKHdxCRoWId6XtJCk+ZMsUeMaRs2fhx4+/zCk7Nti2tDM8j8rQK2wHyScW2EJ5NZEp8PnYLTnD+3Dcuy/SnS5RSOPPMsyPf/OY3x/47Oxmtr6cYkQmC/1jIpfYHgHBNuH9YReUKAQDNiWITydz1fee3mpDfIWVMEViAis2dRhd0TVmJGOvT8786Ak+CmT4Ogf2/E8TG2lr5+dh3slag5q7mxRmgUEXZnvU6LJdekFl33V+YNwUAoveQSG5ubnbi8Ti7rqOMp/NBvw+WkixIDLaWkyBSRnsCABnPI6/g6g0t6+smjt+/Ze2adZeNHj2ZAYhoNErv61EzU9b0rPIF/FsAYPallxb2Lyv7qyjmC+s0M4fb+nKntvc5gBEktC5GjMbAAoPzBYwoDWLS8Oq7q4lSEeBjr0oBoHEgZsyW7Xf/pr6SbHKrLf0IiELHXB3Ey+fnWm69n0gZ1Mf4HTaSZs68MDj10Gn1o0ZPWN+yfu1dBbcQEEKQ1ppA/PbGAwIYBkSgUCgotm5tLdfMNZ8+6VNficWu2bRd6IP3k8bElVfmCCj/4g2/nwYAPz77Cx2iOCcGSKRwWEeWR+XJZhKCRLGTttjfDsMh8mSFm8kfPzn8JECYUv/JSNPHYjETjUJc8MDdG9mqenrNvG0knYDxwZHJba+50lv4xY7VV/0aYBDFDMffdEQYJalgd1d3GxPNIZKeLS1dbEx/C0CmwRb1YhW8FILz+TwHAoHkjBknHP//fvf/2gacG7MDz8oA4HrZNZZf6oHYnsSg79O8JXfihqyxC0oZV4C0ZDAJMHzw4JrqoMb+Q4J/P5loA6JGfGzYmR1YU5sjBDZQJaNu6WphL7PSIWUNg48sK9+zUJfS6z/MtFw9q2/T7EqqS2jmIvf65AMPdHW0bbp95hdOX0GkpJc3EFpA/IsJNQPZV4bnuUYpIaZMOfDnd9xxx4Jp06ZZA87NjpL3+Pv//KB1SrW7AQDFYmREog5GAGjv6ju0AAFpW2AQSBTHhAgYUCGPMDzUlIX/yQBF6j9ZFU91A5t45oP3vdLZa29c19AlVHeNUQjB5rQsdC/Qdv6VL9nOY3M4fc/hRAnNfLvFzDRz5syS4SNqHigt9SUMaWEgPIIYnPAw2FtVlEwh4RkjS8rK+PgTj50VjUbFzJkzP4hfQbFvXN43+AECINbMdp/jHZZ0DECKwMU5MAQDYRwOS5YTq0ra6w4ofwoAJz6BFU9xRCQR6aHDD2rsXm6h5zVjlKmGxYSAyUine4Vn517bP7n5hX/0bfzDKUTfcYmIa2q25mPXXrs2WFIxT/kUCeEaA7eYah4EEQIAwTAbaSkES8Lz6+vrN8VisTdV5AdIp709zrmrDcd2FLzxyZzLniHBVOxkEgIgaFMVsjC2uuSpSUQdA11A5pMGIiJFs7LfAYf/nbyhZtmslSK9VrDkSgAKthSqkNykZf9r1aan4bH+dbFreNOmwB13zHeXxSN25MKv3x8MhNYTtG0r8gADYwwMASCCZxgkFQtLsQrYfyEiB9tNZcGHHVq7pS85ta1gLKMCBkaBmIrlM2xAbDgAA+UW1jCKncD4BK5Ios4AwOSrrnmNw2X9sj8g1s9uBXrLQRSAVgXYvqy0eQv7Cq8F/brx5zn9m5fzXfEpB9UlnCvPP3/rYYcceJ6UIp/PFxSYXSFocGwOlG3D0czpfIHaOzrWY1dPHi5ojM+RDUg/BBTEWyPM4LmuCNvgMSOGtgPEH0Oue4dpOAAkRlppWVG6sERVwJ3nmK5XslBODcgVEPBgySzZsoPdvjmenWs8It/+6CvJlut+2b7xzvEPPjZrzoTJYz9XUVnaykZbYCZjPI+ZTTaXN0JKNXrsGG/CxImFAcpt14BIAPozuUl5w4BSGByCJoSClDYzGxGykD6iCnOLtgMGn9B1+7Rpij0POclNfjuEst6A2fh8D/qX+OEz+wFeeKDnkikgtfKS64xKN5aXeC9dbacb53Stv/Hrz7z82vNfPGfN6AMPnPw/JWXBViah8q4RodJSceghB1945lfPGndi5KhXt6PcPvRShtl3dsPWoa4nYUuHXOlAGAVmhmc0h6ShEi+/5WhgTTFfhk/smhyeycB8lI4Y1lNo2YhSKcnaaqPtiR6Ey8cD4zw42AxFBRgpoCxXKLONdXePDtCmYQXdcXfv6m9dSeoXPymNvfIrwLv50IOPvC5dcC60Q8GXn3/2mT8989Tju/y5xUpgeMFxR0EzCEw8MEONmEHGmNKAD9Wlpa8KIrc43OeTWwg8fXrxZ0BaAR9ZgAZKuQTZ5gzWPrQC3loJH2qgjQXpaUjNABGRYiWpm2X6DeNPzT7Y6Z3z6Lal35nLvb89fcXq5dG1q5aMWLX4jci117qqoSGqmHdtiCY6Cwi6nlfqMQMkBt6di0yDm0dIMmqGVPQzgMjUT3ZHzPwn24qlFX05K6AJtvGxVVCoKlQi80YeG2e1wlvpg61HACxhQGBIGAOQzlFY5YTKtxl/bg5X4qUj3bamRzbN+erC3lX152htrFgM3owZMY8IzByRvItqelSfB3/BmKBjeMDP0QP0EIG0EUGTR6kl2gaSIp9kDDFt/h2ahOBkb+8xJb1pWKyEIgGfVvCJEehe3IE1ziZMOmMS1KEToLkHbNIQygFBQGsJRkD4VQ7SWacLXjtV2FWHGW7/67Yl50c7Vl/ySPXYI+8TgW8tJiraw/hApn/5lCkc28FZbv8CYncKpQVmxVINaFQMlmKwRSRC0FwZkssAYKBD5xO54pGIpERCb3r56crVF//iZB+YSQgBGDC7EAVCJSrQsbQTLfmtCG8tx9DDRkONSMPVrSBZgICE0BIEAnRB+siB5/Ya193IZf7qiRaGXNW9dv1lyXXfmqvksGf6vNF/HTH+go0fWhIdJ28bKSAsG8ZgYBylgTQEdl2UltjemEq14ZMKHgPUWFsrZyQSnrQtLLv+T/eNSqYDQUXGcbSkYlYVggiWRxhqVSGzJoOtrVvRtzCJYccOQcXUCaBqF+A0TC4F9vtBygdAQwpP+IwHlU+aQrLf+NFuBfKdxwn7oON8SVzoPfeHm5fPWT9v1WZvS92f/9jCRd9xp4RFZXJuwPE0jCkStIzieGU2BvAMAiQ6PwV0A0A9wLFPCnjRqGhsbBTU1OShqcnrem116drf/O4ua8mK08LJrHGNIyGLpKdgAyG4CKZjUGr5UFqw0LPYwYaWTqwfrlBxYBjV+5ehdPQQQHrF4yEI0IYVMcMl+NgnfK7RToc0fRtbONvWNnrb5sJNXS1p9PTpOIAzG1ErgSZv5yTRuIG8a6DZY2GBDBEMSxBJhsUE2/QC6PukXGfD0aioj8VARftjXn755ZLMbXd9ufnqK348ZGvPxHB/WtskpJESIBcggmEMjPAEiCSgAS/HqBBBhNMWNizpwYr5LWip8iMwwoaqligfUm78fr+BEEoKH6X6cujt7oIuAH1dKZlLapi8hFuQGBkagsqcKz5EnAjWnh5AiLcjcggMAwip8AkgvJmZElQnKBbTEAKtN98zZXVj4/npq/7fOSW9yRFVfSmUua4WbGRBETQBPjPgH4AGhsPTwHweQLOAJIVsOgupDUYFhsHtzyOXJSTXkN6gu2XeItHKhXyB0W0HyiCUn8tLSrf5rZqCGqqUJBVgT4e3pPN2zq870AY0omnnQbSDVsHn84Gd964j+biDGI8UMxQAdPNPbzli6ysv/2j5nXd/cXi2oFQ6g5AxOui5ZBktNQyMKVamiHek5hlFcI1hCFvBYQ1HeygJBkEuAFOCnPIhFSyXmZJAS+noqj9PGTf00RsLhTXzbr+dAbDy+bRhM3BTAKAdZzDJbL5LhBiw04PclWDJlmUBzr/qS35rrIgC4H5cU0x1iYTe+njDkPV/+utPOh958uJR/f1S9fYiSMJjSVJoV3raBQkBDwxiCUXizWS7AYGJijlBEjASyJgClLDAgqAdD1LaXAhWYINS7npbXPq5p+6598iRI98cX0133PHu7VkfYhDTm8G+IArw4Ix6Irz5KqogGGMIQBAfM3FkgKKAqENC/+N7Pzx19a9v+eeQpasuGbGpVYT6e3VYaSguKMtzSBGDbAVXKjhCwCUBjwEjBDwiaCJ4BJDfB08JpLWDPBkYnwXy+Yp5e5+lOwKS+scOvTq26qX/O3LkyGy0tlYNlO7Tdq93a5n8UO6GKi8LZMPBIDj9Hr3fvGtyXnsWQKZ6EMWUNHPrLrg8+/qCm6rae1FeKHggR2mC1MwQxamKA/ZCQDNDWT6AAc+4cNhAGwMtCCwkstk+SOWHSwwPGo6bhXYNQrbFrvZUp5vaUv6Fs/4SefFROSUa5Vgs5qGpaacSvB8IRMtGgd/vvYg8fMwkkECAlOaFz3/rAVq8+qya3g4TMga2cBVgoD0auLWmWL1gSBRtnU/AIY1sIQdjDMjVsPw2cp5XnBSpLBSIoSXBYwPjGQipYMActCRVhPzJMy69tD8KiA/KvnwgdVoqkA1LnfaRhiHDhrwib8pMNhRsUuXtH3CQ30cBYB0gmFm+emokPmzFyrMqurp0yDGCtCcK2oNhgoCE4xoYYcMVEo5Q6Pc0+h3DOQP2LIsLFrEO2tzvFJgsCwwJkA1BApYU8Ak/AkJBag8gQZ2uq/MFvd9dnz3zjBhgorW1e2zPxPgA2n3GdFk8QNcAAJmiY82EdDpfuTiP0uJEw707VGysrZUJKfRjnzv31pKWLZGyni7Xx1oO6EcokiAh4BBD2xaS7KKdHW7ngpcOBHS/sCkHP3kcJJdDlLECZELllNNSK1+p52llGALsGRBJkBTwWQrZXJ4cQ4J7M8FgZ/+9L1x549hYU9Mea1oVU4CtAcvqU0aC9OB0qGJ9DZRCV39GtOecIN4cdL73hhEzmpq8x2eef1HV+i0XBrt7XJ82ltQeAA0SgBYMxwIypJE1LvqNq7stRR0+W7VXlMtFPomFfl/fsvKK3hWVQ3qbgyW9S21fdmvFELlRWCpfViHSnvBctozreXA9DwzAb1tQmTwN11JXbOoOrXuu4aHnfnF7GWIxsSeAVIIoe9WC5IYQ9x/Wr4lJiGJWkQ25hjknpZV2cSiAJXt7GLHg+z8+Jdn48i01HR1eAJ6S2kAaAEogbwtk4MFhjYxhw5ZN3covV9kyqxXdPXLyfnONFVjtO2DEslFTp5pkfz8t/McCHl2Cqu7OvhlbVq45sczLnzYqHB5RbTyUeK528znhOS4FLQtDQ2GkC5DsuV7AMUcueuiBv8QEnRGPNctdVRD1niAygKDEnBKpv7hNa5AlIMBgJjgkNSqHqo6UcwiAN4e57m12sB4JnhOPB/puv+/3o/t6hWVy7ClBrA38kCgQI8UaKcMgX0D3+lhuCwc4XRK+c3Nl6W9ueuHplVi1+L0+Ig3gbhDuvvlrl5YnN647J9Xbe9moZH6iTwuEAJ13MjJgEayAQjqXU/4Uu8OM/aXLJ0z9Tt2axO0RQCaw+/pWBABUBO15FbaGYJcGwxYiAnw2JQsuupKZA5QgJOr2vlLFRCQiYoBpvfvvV5du2DQlVMh5JCELxIDfh0LQRp/QSDKQVpa7SZBsqaxYpo464pSL5r90wU3PPrkyoo1sqK1V8UhE8sBwordeTNHaWhVhyMvv+X3fhY1P3lr67VMOzx044YbmoL11rYBMV5SZNp0zKSoAQQMnk1QjC67Z31/2h3suvGTMFEQ5it2nVgkA1jEPu3z2hhUNSX9FxvYxCSYYARJs/Ll2cVol1iROPfBQIsq9c/o8PtKLoovzv9/4+U3jOxKPLTlg07ZAiSlQQQkyJGEpHzpzSXi2QN5Sus1WcmNJybNXPvP4GTR8eCZa9LpNbAeLvxigBCKiDsWE7j9uu3fo3Ntu+c0wt3DeMM9BuODoMCkpXYaSAa81EFQLygM3/Xhew5VR1KrYTmYndkoSxwNdQytDi3zSKV4eqQHBDO0ayhsb/YYq2oGSvY21mdrcTCBC73MvRsf050K2NiwMkdAGQgpkvAJyBUaeQ946WHJTVcV9X34k/gUaPjwTra1VMcCL7UT1HgFch4RmgBpqa9WnL/pax3XN876WGTnk1E1VJavaBMmCa7RPSRgnJ4cYNkP7na//7ylfnVSPJr27hukKRKNCEOmqAC2u9DOkmwd7GhASimwIWcKdeZS90INJ+HfX9OxhKaxLJPTsy66faPX2n2WlU0yCpDHFcD8PjRS7EOWVXrsVVL0jRiWunPf6ufvtt18hiqiINTV9mDt8eUZTk8dgihoWl7344nPPTBx67MaycFOyrExmDHk+v5/82jNjXVSl27ZdQwDX0/TdMvBIxKfWEwOYMHTIvBrhGV/BIUUKxUIuQZa0TE4FrbXd6dMAoHkvAXFQCmnthu+XJbO2BW0IHrQwUOEgep0C0kKYjpCt1pbKF864+dtfjxgjo9EoxbBr2BQC8WBg/9T9T/V+/ic/nrk0qBLtJaWqF8Lt6u8WlO7gMpOp/fNVV5XE0KR3xzBAERmYfPHtYXi0RujVYXIFExkDHpikKNFdcLG2vfOzxZwc6b2CmUkk9Lq5z5aJbR1n+9MZWMyCoQFboiedgg4ETdryUQuZ1YHlr54+5ri63BSAdwcdFmtq8qKAOKiuLv2jha/XLQL/bWvQb+UUmwo/oSKbmlCYt/xgAFz/Pt3AH7wCnIgj8bgkosz+I4c9MTSoQHANCQazC8NaphyP210+6KEkpm0/v/qjZGYAYNVv7vtyZTpVXQrypGGCJBSY4UgbSS24r7SCyiZM/NGlRIWGog3cbd51DDDRIuVH9esWnNcxqvpXXeWlKmvYHeoP8PCS8OkAML2xUewWx2aw0XRyVdkTNSLHlO1VPhho0nAlw1N+s4199vKO3OkAqHE3PMhOgdg03YAIYlvP58P5LCyjYQsLEAquUMgrn+72B2V7eekt5//joYcH2Zzd/VwxwBARrvc88f0Xn/yf3NixN24sLbe3OS4vXb6iAgAeSKdpt4A4MEyIzh2BBaMrypaVS0AWPMNCwiMJIwPYmsxjayo7XQLcNH263tGr8HZHmUUMMdM2++Whvv7cjIDjgAwkGQmSPmS0Nlllyc6gf2PlBXVXX6+1iCQSezK+5XqAoyfVqu+8+NT17VXVV7QFwyIvZGG3BvsDKlUQUWZMdcXDI/wCIpdnqQnEAkpYIpN3eUN38oh4ig8CEUf5o3FwGqfXSwBoue/+44cVnFJKZ7RkQfAY2XQW8IewQXvGLQtf/o1vfCM/NRLZ6RLAXdFhFWtq8moNq6tefvrmzWXh29b77anMTL3z55vdpE7fKgw++oDgI+NKyLFMRihXA64Ba03KF9Zdnq90QUvvGcXd/Gj6FBubikWThbYtB8m+HgStAJNQxbIKKXWSSfSWlzRc/crsRyKArNtFnUcfZDUBOgqI38x59uLwQQfHX0286t8d9JvYfkQmAHwaWLP/8Ipnqkv9JElrKRVco+AiINr6cmjesOUrzGzFpkPjo7kJxoAIWc85GYbhGU0FcpBRHm+Dpu7yMOyqip8CoF3V//dhVGtsoNrxzgfu/PNxdcfldps6HbyVM1oc85WdNqLy51Wc7tOZbkFsGCoAI4IiZSyzLmMO/u3mwukg4gg+oq5hZqTbOsr8QsAQwZAHLY3OhcOizVaP/uDl2Y0RQHyUUvhO9brddMXdCCKAWIxMNMoiMoReP2hUxbPDw4KklzMSDA0BR4W4S4WxcP3mK5nZSgxcoLwn48MYYHjdurISaVWQ64IFiJiRyjlim+VHxcQDfgWtsRdI4duJ+t14oMS73nDNTKceOurWSSGd97l9wtJZFsaBsH2y3xO8Mc8n/KE9fx7ef+7ZbslYAMALv/zdEZXKHmeR0I72hJG2RriS+v3BBWfHb389uhdJ4Z5Y4t3G+gPAmWHxzwNHVDVVBIiUlzLSy8FAQ1t+XtmT4cWbt13LzCF6a2TyHluta9aSyhcAzwUEkBKS0qXlVDVp/K1EZFBbK/AftMR7zNcU2jD232/Y7ROH+OHkemApAxQ0mC2RowAv68xMuKnN+RKIuG5gtNieWtLhkNQaDANh+TgFKda4uY66C77xCANU39io/+NBTBDpKLO4uFI8cvAQ//015T6pHVdbRoK0gmuXY1WK+I11bb9m5spEXZ3ZI0VBAz2u5ZXVk8l14AlGwbDOqzB0VXWcZp7YW19bK+k/7G6q9914w4yzD6r+4dFlga6glxTC77LHGkL6haOCZnFPruZHq5PXCYCbp9bTHgs52GPBDAnBBUCu57wzqfbk/wOA+oGpiftA3O5+vyOJ2k4cM/L7B5RL8rxeZpvguAxPhWRLv2fmbum5/O4cfyNRRzq6h9JUxjVaMACSxvX5yCkLzfrUr65YzoCgPVi0+7GQxBgRR5nF5fv7HzykKvRIhXSFkI4WksFGgEJDsLQ7h4YlW25k5rIYgaPR3Z/hMAS/gYCWFif9NjLCexgA1eM/y6HZ0ZtMGQC0YfrmcWN+dFJNeZ8v1S58yBtyHWgNkXKVntuWHvmTVclLAOLmPTBhQ2tvq1EW0kJY/eWlyamnfnY+AEb0P0+V7tAlmANqlf6LaNUpB4z81rFVPkJym7AJLDUAu0RsSMPM2dD143uS/NlEXdEp2i1POxC/F9KZNiMUjD8gCqHA7E//9icte7r/4WMFIgDEBBkw07eH0MPTxw+9fHypXdBOzkgCF+AjN1CFxZ1Z31ML1//5Geb9i5c6stxNGGLCQQd7rs9nMtKC8vmfZ4Cm10b/I1XpTq9p8+ZZAPD9+R1/PGz2Vg79bWNBPJJmeriPA/et9sYlmvnMhjVvMLM9eM347qAimdl6eNppa2b912cKc377p8rtL7fcJ4n/Zs2cNk1HmcWXjqi+5bhq+40qK2NLr0+TcUFWWHbnSM9rTR31zRdX/I2ZZYyIdzWbEy0O4nK7fCrXbYnG4354YU8ExTkX+0DcwZs26wH+FNGqa48Y8tljhqlFFV6PFLmU9uBDPlAlt6BUv9onIz9Y0H43M1uUSIhdCuQApdbtV3f2+X13gHmvI7v3ahC3qwKQo4i6zzps0ldOqPBvrdB5STCepwLwQlVyo6vcl9sz51wyd+uNqKvTVN8odxWQg5RafujIxLbh+80G3prhvW9hZ2/HLjou97Vy7ZmN23oq/rqSrXirp2Z1sHpoC/vuXuoe88QqvnZh6x/k2y7Y3Ld21z3JH8w+NbCKzSDvviQf+8SS9gcaNmwbm7FKtSOD0k8Eke0x48tIHDe24v5bDh16ARHl4syybhfUrvJbo1f5Px3ED9WSHJtBXrShQZ1TRq8+xny6pbz4P7fkpmxz4UFAeYEqsbyQ9TJtmbPPT64sZ+YziSgdYZYftgiZ9oG3a9egmlzEHLpwTsevpz22icv+3Oz5411GPdzHgb+vd8fEF/JZc9YvfZX5wIE/EvzR1OjsU6fvB2SMyChBuGJe5+2vbum5cHHSwAmWayWF9HJJHSZHHhFG96kHT/7m1WOtxw2ASJxloo72OSZ7jURGowIDzZQ/Xdt/4edeXJce9uAKtu9f7/of6TbqoQ7tu3cFH/HQMr5iwdb/ZWY/BoDcJ5V7gSRu53IQIgmBRJ1OOHzk4/Nbf7WkszBjTVLDCZR4wiJByS4eG4I8ZmzZY5+aMvKXXw/SqwAQYZbxYin8Pnv30YI4EIIMeKHM7L9hTe7qOWs3X9KcLlR1s8UqVGUclxE0rpwkkubosaW/+9rho35zJFHbIJgJKt75uw+ijxDE7e0kADye5wOeeGPtdcu7+s9ZnZVI2pVaWmHjy/ZaYe7GoSNCWz41df/rTx8qnziAqGufZO4lIA4U+lJtY6NsmjHDA4BbW3IzXlrfcuPKrDp+cz/D00pDSWM4Z40L5HHQ0PJNUypKbvjZYTV35t1iI1MkHpdABIkIDPYB+hGAuL1UJhKE4q2p9vUruz+3dPXG77a6/lNasgIZ4dNS5nSQ2B4qCGNC9tyjxg2/PTolNIuI+gbfp7ahQU2fPt3EirdS7gP0o5gIHYnHZaKuTg+2qd24su/rS1qTP2rpzkzugEJ/rgCXLSdgK3tCeQAVhd5N42qGPjx5lP34FaPKXyWi/Hbcn4wUp0mZQV53H4jYY70UFElADMaHzBy6aZ1Xu6y147ur27ad1hMstdryHlJZ1w2yZdWUVaA80InhQawZKQIP1k4Y/+CZNVhDRIV3iLsoXsCSGBwVZmigz2Sn9oQZHycpp494MPfbwBQA7k/zoW+0dHxzRVvXGe0ZbxTb5UincmgvFGDZClU+wsiwKFT7rTXVSry6X9mQ+PemhJeEgQwRZf7td92+Z765mSKRCBKRyMfa1tLeMmS9LgGRqHsrrGDm8G3t3lFbe3sObN3aeey6bv2llLJD3VRAHzwoAKUuo8YoBINoNyLfXVMxZEMJaBEZ9fRho4anzxtvt5UAXXaxt+t9GwMHBxt9PXpzub/UH/rU6Kr2BIBB1b8PxJ10gJoTCXrn5j3Zx+Pnb+o8cHN/8r9b87n98p45rLc3VaMdz/bKhiELAYsNSgXBcgooYQ8+z3EgnO5coT+rhIAUgom5IA0KgoRRcFt8yK1SntseZOfxro3hbTWVBX9Bd4buuOKKtn2SuCukExAdjY3U1NhosF0lmwDQxzzkrs3pmoKTGtPtBI/qSuWru9rbSUjBppDn/mSvzxjPFoICikylVDKthEpLMCQDAuTa0u3kXN/zQZNdftcFF7R+XNXp/weFVT1J99JlaAAAAABJRU5ErkJggg==';
  function iosSw(on, fn) { var i = el('input', { type: 'checkbox' }); i.checked = !!on; if (fn) i.onchange = function () { fn(i.checked); }; return { box: el('label', { cls: 'switch' }, [i, el('span', { cls: 'slider' })]), input: i }; }
  function enmBanner(ano, sub, sw) {
    var l = el('div', { cls: 'enm-bl' }, [el('div', { cls: 'enm-tile' }, [el('img', { src: ENM_IMG, alt: '', cls: 'enm-sim' })]), el('div', {}, [el('strong', { txt: 'ENEM' + (ano ? ' ' + ano : '') }), el('br'), el('small', { txt: sub })])]);
    return el('div', { cls: 'ios-banner' }, sw ? [l, sw] : [l]);
  }
  function enemIconeFlut() { return el('span', { cls: 'icone-enem' }, [el('img', { src: ENM_IMG, alt: '', style: 'height:34px;width:auto;display:block' })]); }
  /** card azul-marinho (gradiente #0F2942 > #0066B3), icone flutuando; mesmo tamanho dos outros cards da tela */
  function enemCard() {
    var cx = el('div', { cls: 'card-enem-destaque', style: 'display:none' });
    api('enemlista').then(function (d) {
      if (!d || !d.ok || !d.elegivel || !d.ativo) return;
      var dt = enmDatas(d.cfg), go = el('a', { cls: 'enem-go', href: d.cfg.link, target: '_blank', rel: 'noopener', txt: 'Abrir a página de inscrição ›' }), mais = el('button', { cls: 'enem-mais', txt: 'Abrir ENEM ›' });
      mais.onclick = telaEnem;
      var corpo = el('div', { cls: 'enem-corpo' }, [el('b', { txt: 'ENEM' + (d.cfg.ano ? ' ' + d.cfg.ano : '') + ' · Inscrição' })]);
      if (dt) corpo.appendChild(el('small', { txt: dt }));
      corpo.appendChild(el('small', { txt: d.minha === 'SIM' ? '✔ Você marcou que já confirmou.' : 'A confirmação oficial é no site. Depois marque no app.' }));
      corpo.appendChild(el('div', { cls: 'enem-links' }, [go, mais]));
      cx.appendChild(enemIconeFlut()); cx.appendChild(corpo); cx.style.display = '';
    }).catch(function () { });
    return cx;
  }
  /** versao da gestao/professor: mesmo card, abre a tela do ENEM */
  function enemCardStaff(sub) {
    var b = el('button', { cls: 'card-enem-destaque card-enem-btn' }, [enemIconeFlut(), el('div', { cls: 'enem-corpo' }, [el('b', { txt: 'ENEM' }), el('small', { txt: sub })]), el('span', { cls: 'enem-seta', txt: '›' })]);
    b.onclick = telaEnem; return b;
  }
  /** calendario do mes com bolinhas (pincel), como no guia de UX/UI */
  var MESES_N = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  function enmCalendario(d, podeMarcar) {
    var raiz = el('div'), hoje = new Date(), ag = d.agenda || [], pin = null, permitida = function (disc) { var ok = false; (d.areasDef || []).forEach(function (a) { a.discs.forEach(function (x) { if (x.s === disc) ok = true; }); if (a.id === 'lin' && (disc === 'Port' || disc === 'Lit' || disc === 'LE')) ok = true; }); return ok; }, mes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    var pr = d.cfg && d.cfg.prova1 ? d.cfg.prova1.split('-') : null, ini = hoje.getFullYear() + '-' + ('0' + (hoje.getMonth() + 1)).slice(-2) + '-01', fut = ag.map(function (x) { return x.data; }).filter(function (x) { return x >= ini; }).sort()[0];
    if (pr) mes = new Date(Number(pr[0]), Number(pr[1]) - 1, 1); else if (fut) { var q = fut.split('-'); mes = new Date(Number(q[0]), Number(q[1]) - 1, 1); }
    function iso(y, m, dia) { return y + '-' + ('0' + (m + 1)).slice(-2) + '-' + ('0' + dia).slice(-2); }
    function des() {
      raiz.textContent = '';
      var mi = el('input', { type: 'month', cls: 'ov' }); mi.value = mes.getFullYear() + '-' + ('0' + (mes.getMonth() + 1)).slice(-2);
      mi.onchange = function () { var p = mi.value.split('-'); if (p.length === 2) { mes = new Date(Number(p[0]), Number(p[1]) - 1, 1); des(); } };
      mi.onclick = function () { try { if (mi.showPicker) mi.showPicker(); } catch (e) { } };
      raiz.appendChild(el('div', { cls: 'enm-it' }, [el('b', { txt: 'Itinerário — ' + MESES_N[mes.getMonth()] + ' / ' + mes.getFullYear() }), el('label', { cls: 'pill-btn' }, [el('span', { txt: 'Trocar mês ▾' }), mi])]));
      if (podeMarcar) {
        var pc = el('div', { cls: 'enm-pin' });
        if (!d.areasDef.length) pc.appendChild(el('div', { cls: 'muted', txt: 'O Trio Gestor ainda não liberou nenhuma área.' }));
        d.areasDef.forEach(function (a) { a.discs.forEach(function (ds) { var sel = pin && pin.disc === ds.s, b = el('button', { cls: 'chip' + (sel ? ' selected' : ''), style: sel ? 'border-color:' + a.cor + ';background:' + a.cor + '1f;color:' + a.cor : '' }, [el('i', { cls: 'dt', style: 'background:' + a.cor }), el('span', { txt: ds.n })]); b.onclick = function () { pin = { disc: ds.s, cor: a.cor }; des(); }; pc.appendChild(b); }); });
        raiz.appendChild(pc);
      }
      var g = el('div', { cls: 'cal-grid' }); ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'].forEach(function (x) { g.appendChild(el('div', { cls: 'cal-h', txt: x })); });
      var y = mes.getFullYear(), m = mes.getMonth(), off = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate(), i;
      for (i = 0; i < off; i++) g.appendChild(el('div', { cls: 'cal-day vazio' }));
      for (i = 1; i <= n; i++) (function (dia) {
        var k = iso(y, m, dia), marcas = ag.filter(function (x) { return x.data === k && permitida(x.disc); }), c = el('div', { cls: 'cal-day', style: podeMarcar ? '' : 'cursor:default' }, [el('span', { cls: 'dn', txt: String(dia) })]);
        if (marcas.length) {
          // quadradinho inteiro na cor da disciplina; dois ou mais saberes de areas diferentes dividem a cor
          var cores = []; marcas.forEach(function (x) { if (cores.indexOf(x.cor) < 0) cores.push(x.cor); });
          var tudoClaro = cores.every(function (cc) { return String(cc).toLowerCase() === '#f5b700'; });
          c.classList.add('cheio'); if (tudoClaro) c.classList.add('escuro'); else if (cores.length > 1) c.classList.add('misto');
          c.style.background = cores.length === 1 ? cores[0] : 'linear-gradient(135deg,' + cores.map(function (cc, i2) { return cc + ' ' + Math.round(100 * i2 / cores.length) + '%,' + cc + ' ' + Math.round(100 * (i2 + 1) / cores.length) + '%'; }).join(',') + ')';
          c.appendChild(el('span', { cls: 'cal-sigla', txt: marcas.map(function (x) { return x.disc; }).join('·') }));
        }
        if (podeMarcar) c.onclick = function () {
          if (!pin) { toast('Escolha a disciplina primeiro'); return; }
          api('enemdia', { data: k, disc: pin.disc }).then(function (r) { if (!r.ok) { toast(r.msg || 'Não deu'); return; } if (r.marcado) ag.push({ data: k, disc: pin.disc, cor: pin.cor, por: '' }); else ag = ag.filter(function (x) { return !(x.data === k && x.disc === pin.disc); }); d.agenda = ag; des(); }).catch(function () { toast('Sem conexão'); });
        };
        g.appendChild(c);
      })(i);
      for (i = 0; i < (7 - (off + n) % 7) % 7; i++) g.appendChild(el('div', { cls: 'cal-day vazio' }));
      raiz.appendChild(g);
      if (podeMarcar) raiz.appendChild(el('div', { cls: 'cal-dica', txt: pin ? 'Toque no mesmo dia novamente com a mesma disciplina para desmarcar.' : 'Escolha a disciplina e toque no número do dia.' }));
    }
    des(); return raiz;
  }
  function enmSerTxt(a) { var n = (a || [2, 3]).slice().sort().map(function (x) { return x + 'º'; }); return n.length > 1 ? n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1] : n[0] || ''; }
  /** ---- relatorio em PDF: turma / alunos / quantitativos e percentuais / media + barras horizontais por turma ---- */
  function enmCorTemp(pct) { return pct < 34 ? [59, 130, 246] : (pct < 67 ? [245, 158, 11] : [220, 38, 38]); }
  function enmRelatorioPdf(p, cfg, cb) {
    Promise.all([DocGen.lib(), ccLogo()]).then(function (rs) {
      var logo = rs[1], J = window.jspdf.jsPDF, doc = new J({ unit: 'mm', format: 'a4' }), W = 210, M = 14, y = 0, NAVY = [11, 31, 75], hoje = new Date();
      function pct(a, b) { return b ? Math.round(100 * a / b) : 0; }
      function dt2(n) { return ('0' + n).slice(-2); }
      var agora = dt2(hoje.getDate()) + '/' + dt2(hoje.getMonth() + 1) + '/' + hoje.getFullYear() + ' ' + dt2(hoje.getHours()) + ':' + dt2(hoje.getMinutes());
      var turmas = p.turmas.map(function (t) { return { turma: t.turma, total: t.total, sim: t.sim, pend: t.total - t.sim, pct: pct(t.sim, t.total) }; });
      var mediaTurmas = turmas.length ? Math.round(turmas.reduce(function (a, t) { return a + t.pct; }, 0) / turmas.length) : 0, R = p.resumo;
      function cab() {
        doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]); doc.rect(0, 0, W, 32, 'F'); doc.setFillColor(255, 212, 31); doc.rect(0, 32, W, 1.6, 'F');
        var tx = M; if (logo) { try { doc.addImage(logo, 'PNG', M, 9.4, 38, 12.3); tx = M + 43; } catch (e) { } }
        doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text('CENTRO EDUCA MAIS PADRE FÁBIO BERTAGNOLLI', tx, 13); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text('App CEMPFB · Balsas, Maranhão', tx, 19.5);
        doc.setFillColor(255, 212, 31); doc.roundedRect(W - M - 36, 7, 36, 18, 2, 2, 'F'); doc.setTextColor(11, 31, 75); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.text('RELATÓRIO', W - M - 18, 12.5, { align: 'center' }); doc.setFontSize(14); doc.text('ENEM' + (cfg.ano ? ' ' + cfg.ano : ''), W - M - 18, 21, { align: 'center' });
      }
      function quebra(n) { if (y + n > 280) { doc.addPage(); cab(); y = 42; } }
      cab(); y = 44;
      doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('Confirmação da inscrição no ENEM', M, y); y += 6;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(90, 100, 130); doc.text('Séries: ' + enmSerTxt(cfg.series) + ' ano · Todo aluno entra pré-inscrito e só vira confirmado quando marca no aplicativo.', M, y); y += 8;
      // cartoes de resumo
      var cards = [['Pré-inscritos', String(R.pre)], ['Confirmados', String(R.conf)], ['Pendentes', String(R.pend)], ['% confirmado', pct(R.conf, R.pre) + '%'], ['Média das turmas', mediaTurmas + '%']], cw = (W - 2 * M - 4 * 3) / 5;
      cards.forEach(function (c, i) { var x = M + i * (cw + 3); doc.setDrawColor(190, 198, 220); doc.setFillColor(248, 250, 252); doc.roundedRect(x, y, cw, 20, 2, 2, 'FD'); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]); doc.text(c[1], x + cw / 2, y + 10, { align: 'center' }); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(90, 100, 130); doc.text(c[0], x + cw / 2, y + 16, { align: 'center' }); });
      y += 28;
      // por serie
      function tabela(cols, linhas, larg, destaque) {
        var x0 = M; doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]); doc.rect(M, y, W - 2 * M, 7, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
        var xs = []; var ac = M; larg.forEach(function (w) { xs.push(ac); ac += w; });
        cols.forEach(function (c, i) { doc.text(c, i === 0 ? xs[i] + 2 : xs[i] + larg[i] - 2, y + 4.8, { align: i === 0 ? 'left' : 'right' }); }); y += 7;
        linhas.forEach(function (l, k) {
          quebra(7); var forte = destaque && k >= linhas.length - destaque; if (forte) { doc.setFillColor(234, 245, 252); doc.rect(M, y, W - 2 * M, 6.5, 'F'); } else if (k % 2) { doc.setFillColor(247, 248, 252); doc.rect(M, y, W - 2 * M, 6.5, 'F'); }
          doc.setFont('helvetica', forte ? 'bold' : 'normal'); doc.setFontSize(9); doc.setTextColor(20, 20, 30);
          l.forEach(function (c, i) { doc.text(String(c), i === 0 ? xs[i] + 2 : xs[i] + larg[i] - 2, y + 4.5, { align: i === 0 ? 'left' : 'right' }); }); y += 6.5;
        });
        y += 6;
      }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]); doc.text('POR SÉRIE', M, y); y += 3;
      var LG = [62, 30, 30, 30, 30];
      tabela(['Série', 'Alunos', 'Confirmados', 'Pendentes', '%'], p.series.map(function (x) { return [x.serie + 'º ano', x.pre, x.conf, x.pre - x.conf, pct(x.conf, x.pre) + '%']; }), LG, 0);
      // grafico: barras horizontais por turma (padrao unico)
      quebra(30 + turmas.length * 8); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]); doc.text('VISÃO POR TURMA · % DE CONFIRMADOS', M, y); y += 5;
      var lx = M, tx0 = M + 30, tw = W - 2 * M - 30 - 30, top = y;
      turmas.forEach(function (t) {
        var cor = enmCorTemp(t.pct); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]); doc.text(t.turma, lx, y + 4.6);
        doc.setFillColor(228, 233, 247); doc.roundedRect(tx0, y, tw, 6, 1.5, 1.5, 'F'); if (t.pct > 0) { doc.setFillColor(cor[0], cor[1], cor[2]); doc.roundedRect(tx0, y, Math.max(2, tw * t.pct / 100), 6, 1.5, 1.5, 'F'); }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(20, 20, 30); doc.text(t.pct + '%  (' + t.sim + '/' + t.total + ')', tx0 + tw + 3, y + 4.6); y += 8;
      });
      // linha da media
      var mx = tx0 + tw * mediaTurmas / 100; doc.setDrawColor(NAVY[0], NAVY[1], NAVY[2]); doc.setLineDashPattern([1.2, 1.2], 0); doc.line(mx, top - 1, mx, y); doc.setLineDashPattern([], 0);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]); doc.text('média ' + mediaTurmas + '%', mx, y + 3, { align: 'center' }); y += 7;
      [[59, 130, 246, 'até 33%'], [245, 158, 11, '34% a 66%'], [220, 38, 38, '67% ou mais']].forEach(function (c, i) { var x = lx + i * 38; doc.setFillColor(c[0], c[1], c[2]); doc.rect(x, y - 2.6, 3.4, 3.4, 'F'); doc.setTextColor(90, 100, 130); doc.setFontSize(7.5); doc.text(c[3], x + 5, y); });
      doc.setTextColor(90, 100, 130); doc.text('Temperatura da confirmação', lx, y - 4.2); y += 9;
      // tabela por turma
      quebra(20 + turmas.length * 6.5); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]); doc.text('QUANTITATIVOS E PERCENTUAIS POR TURMA', M, y); y += 3;
      var ls = turmas.map(function (t) { return [t.turma, t.total, t.sim, t.pend, t.pct + '%']; });
      ls.push(['Média das turmas', '', '', '', mediaTurmas + '%']); ls.push(['Total geral', R.pre, R.conf, R.pend, pct(R.conf, R.pre) + '%']);
      tabela(['Turma', 'Alunos', 'Confirmados', 'Pendentes', '%'], ls, LG, 2);
      // alunos por turma
      var por = {}; p.lista.forEach(function (a) { (por[a.turma] = por[a.turma] || []).push(a); });
      Object.keys(por).sort().forEach(function (tn) {
        doc.addPage(); cab(); y = 44; var al = por[tn], c = al.filter(function (a) { return a.conf; }).length;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]); doc.text('Turma ' + tn, M, y); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90, 100, 130); doc.text(al.length + ' alunos · ' + c + ' confirmados · ' + (al.length - c) + ' pendentes · ' + pct(c, al.length) + '%', W - M, y, { align: 'right' }); y += 6;
        doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]); doc.rect(M, y, W - 2 * M, 7, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text('Nº', M + 2, y + 4.8); doc.text('Aluno', M + 14, y + 4.8); doc.text('Pré-inscrito', W - M - 40, y + 4.8, { align: 'right' }); doc.text('Situação', W - M - 2, y + 4.8, { align: 'right' }); y += 7;
        al.sort(function (a, b) { return a.nome < b.nome ? -1 : 1; }).forEach(function (a, k) {
          if (y + 7 > 280) { doc.addPage(); cab(); y = 44; } if (k % 2) { doc.setFillColor(247, 248, 252); doc.rect(M, y, W - 2 * M, 6.2, 'F'); }
          doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(20, 20, 30); doc.text(String(k + 1), M + 2, y + 4.3); doc.text(String(a.nome).slice(0, 52), M + 14, y + 4.3); doc.text('Sim', W - M - 40, y + 4.3, { align: 'right' });
          doc.setFont('helvetica', 'bold'); if (a.conf) doc.setTextColor(22, 101, 52); else doc.setTextColor(153, 27, 27); doc.text(a.conf ? 'Confirmado' : 'Pendente', W - M - 2, y + 4.3, { align: 'right' }); y += 6.2;
        });
      });
      var n = doc.internal.getNumberOfPages(), i;
      for (i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(120, 130, 150); doc.text('App CEMPFB · gerado em ' + agora + ' · contém nomes de alunos: uso interno da gestão.', M, 290); doc.text('Página ' + i + ' de ' + n, W - M, 290, { align: 'right' }); }
      var nome = 'Relatorio_ENEM_' + hoje.getFullYear() + dt2(hoje.getMonth() + 1) + dt2(hoje.getDate()) + '.pdf';
      if (cb) cb(doc.output('blob'), nome); else { baixar(doc.output('blob'), nome); toast('PDF salvo em Downloads'); }
    }).catch(function () { toast('Não foi possível gerar o PDF'); });
  }
  /** ---- Prancheta: material de apoio e esquenta, por area (aluno le; professor e gestao postam) ---- */
  function enmPrancheta(box, sub, topoExtra) {
    box.textContent = ''; box.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
    api('enemprancheta').then(function (d) {
      box.textContent = ''; if (topoExtra) box.appendChild(topoExtra);
      if (!d.elegivel) { box.appendChild(el('div', { cls: 'muted', txt: 'Sem material para a sua série ainda.' })); return; }
      var filtro = 'Todas', chips = el('div', { cls: 'enm-pin' }), lista = el('div');
      function des() {
        chips.textContent = ''; ['Todas'].concat(d.areas).forEach(function (a) { var tem = a === 'Todas' ? d.itens.length : d.itens.filter(function (x) { return x.area === a; }).length, b = el('button', { cls: 'chip' + (a === filtro ? ' selected' : '') + (tem ? '' : ' dim'), txt: a + (tem ? ' · ' + tem : '') }); b.onclick = function () { filtro = a; des(); }; chips.appendChild(b); });
        lista.textContent = ''; var L = d.itens.filter(function (x) { return filtro === 'Todas' || x.area === filtro; });
        if (!L.length) lista.appendChild(el('div', { cls: 'ch-c prancheta-vazia', txt: d.podePostar ? 'Nada por aqui ainda. Toque em "+ Novo material".' : 'Ainda sem material nesta área. Quando o professor postar, aparece aqui.' }));
        L.forEach(function (x) {
          var k = el('div', { cls: 'ch-c' }, [el('div', { cls: 'ch-h' }, [el('b', { txt: x.titulo }), el('span', { cls: 'ch-st ' + (x.tipo === 'Esquenta' ? 'am' : 'ok'), txt: x.tipo })]), el('div', { cls: 'ch-m', txt: x.area + ' · ' + x.prof + ' · ' + chData(x.criado) })]);
          if (x.texto) k.appendChild(el('div', { cls: 'ch-d', txt: x.texto }));
          if (x.link) k.appendChild(el('a', { cls: 'enm-go', href: x.link, target: '_blank', rel: 'noopener', txt: 'Abrir o link ›' }));
          if (x.temArq) { var pb = el('button', { cls: 'sec ch-f', txt: '📄 ' + (x.arqNome || 'Material (PDF)') }); pb.onclick = function () { pb.disabled = true; api('enempranchetaarq', { id: x.id }).then(function (r) { pb.disabled = false; if (r.ok) baixaB64(r.nome, r.mime, r.dados); else toast(r.msg || 'Não deu'); }).catch(function () { pb.disabled = false; toast('Sem conexão'); }); }; k.appendChild(pb); }
          if (x.meu) { var ap = el('button', { cls: 'sec ch-f', txt: 'Apagar' }); ap.onclick = function () { ap.disabled = true; api('enempranchetaapagar', { id: x.id }).then(function () { enmPrancheta(box, sub); }); }; k.appendChild(ap); }
          lista.appendChild(k);
        });
      }
      if (d.podePostar) { var nb = el('button', { txt: '+ Novo material' }); nb.onclick = function () { form(); }; box.appendChild(nb); }
      else if (sub) box.appendChild(el('div', { cls: 'ter-nota', style: 'margin:0 0 10px', txt: 'Você vê o material, mas não está marcado(a) em nenhuma área do ENEM. Para postar, peça ao Trio Gestor ou ao Pedagógico para liberar.' }));
      box.appendChild(chips); box.appendChild(lista); des();
      /** Trio e Pedagogico: liberar professores (sem amarracao com o horario) */
      function aut() {
        box.textContent = ''; box.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
        api('enempranchetaaut').then(function (a) {
          box.textContent = ''; var cd = el('input', { type: 'text', maxlength: '6', placeholder: 'Código, ex.: P012' }), ar = el('select'), msg = el('div', { cls: 'msg' });
          a.areas.forEach(function (x) { ar.appendChild(el('option', { value: x, txt: x })); });
          var ad = el('button', { cls: 'btn-primary', txt: 'Liberar' }), vl = el('button', { cls: 'sec', txt: '‹ Voltar à Prancheta' }); vl.onclick = function () { enmPrancheta(box, sub); };
          ad.onclick = function () { ad.disabled = true; api('enempranchetaautsalvar', { cod: cd.value, area: ar.value }).then(function (r) { ad.disabled = false; if (!r.ok) { msg.textContent = r.msg; return; } toast('Liberado'); aut(); }).catch(function () { ad.disabled = false; msg.textContent = 'Sem conexão.'; }); };
          box.appendChild(el('div', { cls: 'ch-t', txt: 'Quem pode postar na Prancheta' }));
          box.appendChild(el('div', { cls: 'ch-d', txt: 'Já podem postar: o Trio Gestor, o Pedagógico e os professores que eles liberarem. Os demais só leem. Para incluir alguém, libere abaixo.' }));
          if (!a.itens.length) box.appendChild(el('div', { cls: 'muted', style: 'margin:8px 0', txt: 'Nenhuma liberação extra por enquanto.' }));
          a.itens.forEach(function (x) { var k = el('div', { cls: 'ch-c' }, [el('div', { cls: 'ch-h' }, [el('b', { txt: x.nome }), el('span', { cls: 'ch-st ok', txt: x.area })]), el('div', { cls: 'ch-m', txt: x.cod + ' · liberado por ' + x.por })]), rm = el('button', { cls: 'sec ch-f', txt: 'Retirar' }); rm.onclick = function () { rm.disabled = true; api('enempranchetaautapagar', { cod: x.cod, area: x.area }).then(function () { aut(); }); }; k.appendChild(rm); box.appendChild(k); });
          box.appendChild(el('div', { cls: 'ch-form' }, [el('label', { txt: 'Código do professor' }), cd, el('label', { txt: 'Área' }), ar, ad, vl, msg]));
        }).catch(function () { box.textContent = 'Sem conexão.'; });
      }
      function form() {
        box.textContent = ''; var ar = el('select'), ti = el('input', { type: 'text', maxlength: '90', placeholder: 'Ex.: Letramento: leitura de gráficos' }), tx = el('textarea', { rows: '4', maxlength: '1200', placeholder: 'Orientação para o aluno (o que ler, o que observar)…' }), lk = el('input', { type: 'text', maxlength: '300', placeholder: 'https:// (opcional)' }), fi = el('input', { type: 'file', accept: 'application/pdf,.pdf' }), msg = el('div', { cls: 'msg' }), tipo = 'Esquenta', seg = el('div', { cls: 'segmented' });
        (d.podeAreas || []).forEach(function (a) { ar.appendChild(el('option', { value: a, txt: a })); });
        d.tipos.forEach(function (t) { var b = el('button', { cls: t === tipo ? 'active' : '', txt: t }); b.onclick = function () { tipo = t; Array.prototype.forEach.call(seg.children, function (c) { c.classList.remove('active'); }); b.classList.add('active'); }; seg.appendChild(b); });
        var sv = el('button', { cls: 'btn-primary', txt: 'Publicar na Prancheta' }), vl = el('button', { cls: 'sec', txt: 'Cancelar' }); vl.onclick = function () { enmPrancheta(box, sub); };
        sv.onclick = function () {
          msg.textContent = ''; sv.disabled = true;
          function manda(b, n) { api('enempranchetasalvar', { area: ar.value, tipo: tipo, titulo: ti.value, texto: tx.value, link: lk.value, arquivo: b, arquivoNome: n }).then(function (r) { sv.disabled = false; if (!r.ok) { msg.textContent = r.msg; return; } toast('Publicado na Prancheta'); enmPrancheta(box, sub); }).catch(function () { sv.disabled = false; msg.textContent = 'Sem conexão.'; }); }
          var f = fi.files && fi.files[0]; if (f) { if (f.size > 5 * 1024 * 1024) { sv.disabled = false; msg.textContent = 'O PDF passou de 5 MB.'; return; } lerB64(f).then(function (b) { manda(b, f.name); }); } else manda('', '');
        };
        box.appendChild(el('div', { cls: 'ch-form' }, [el('div', { cls: 'ch-t', txt: 'Novo material' }), el('label', { txt: 'Área' }), ar, el('label', { txt: 'Tipo' }), seg, el('label', { txt: 'Título' }), ti, el('label', { txt: 'Orientação' }), tx, el('label', { txt: 'Link (opcional)' }), lk, el('label', { txt: 'PDF (opcional, até 5 MB)' }), fi, sv, vl, msg]));
      }
    }).catch(function () { box.textContent = 'Sem conexão.'; });
  }
  /** ================= v41: AULAO AO VIVO (enquete e questionario) ================= */
  function qzFmt(ms) { ms = Math.max(0, ms); var t = Math.ceil(ms / 1000), m = Math.floor(t / 60), x = t % 60; return m + ':' + ('0' + x).slice(-2); }
  /** aluno: cartao no topo da tela do ENEM. Consulta a cada 4 s com questao aberta, 12 s fora dela. */
  function enmAoVivoAluno(box) {
    var st = null, off = 0, pol = null, tm = null, abertoAte = 0, tSt = 0, animFeito = {};
    var unsub = null, fsOn = false, fsPrimeiro = true, fsCam = '', fsTent = 0;
    function vivo() { return document.body.contains(box); }
    // v73: Firestore como "sino". Só avisa que algo mudou; os dados continuam vindo do servidor (gabarito nunca passa por aqui).
    function fsDesliga() { if (unsub) { try { unsub(); } catch (e) { } } unsub = null; fsOn = false; fsCam = ''; }
    function fsSdk() {
      return new Promise(function (ok, no) {
        function carrega(arq, pronto, fim) { if (pronto()) return fim(); var sc = document.createElement('script'); sc.src = arq; sc.onload = fim; sc.onerror = function () { no(new Error('sdk')); }; document.head.appendChild(sc); }
        carrega('vendor/firebase-app-compat.js', function () { return !!window.firebase; }, function () {
          carrega('vendor/firebase-firestore-compat.js', function () { return !!(window.firebase && window.firebase.firestore); }, function () { ok(); });
        });
      });
    }
    function fsLiga(c) {
      if (VIS || unsub || document.hidden || !c || !c.col || !c.doc || !window.CFG || !window.CFG.FCM || fsTent >= 3) return;
      var chave = c.col + '/' + c.doc; fsCam = chave; fsPrimeiro = true; fsTent++;
      fsSdk().then(function () {
        if (!vivo() || fsCam !== chave || unsub) return;
        if (!firebase.apps.length) firebase.initializeApp(window.CFG.FCM);
        unsub = firebase.firestore().collection(c.col).doc(c.doc).onSnapshot(function (snap) {
          if (!vivo()) { fsDesliga(); return; }
          fsOn = true; fsTent = 0;
          if (fsPrimeiro) { fsPrimeiro = false; return; }      // 1º retorno = estado atual (acabamos de consultar o servidor)
          clearTimeout(pol); pol = setTimeout(poll, Math.random() * 1500);   // espalha os alunos para o servidor não receber todos no mesmo segundo
        }, function () { fsDesliga(); agenda(); });
      }).catch(function () { fsDesliga(); });
    }
    function fsAjusta(c) { if (c) fsLiga(c); else if (unsub) fsDesliga(); }
    function para() { clearTimeout(pol); clearInterval(tm); fsDesliga(); }
    function poll() {
      if (!vivo()) { para(); return; }
      api('quizestado').then(function (r) { if (r && r.ok) { fsAjusta(r.fs); var velho = st && st.q && r.q && r.q.n !== st.q.n && r.q.fim < st.q.fim && Date.now() - tSt < 15000; if (!velho) { off = r.agora - Date.now(); st = r; tSt = Date.now(); des(); } } agenda(); }).catch(function () { agenda(); });
    }
    function agenda() { clearTimeout(pol); var rapido = st && st.ativa && st.q && !st.q.rev; pol = setTimeout(poll, fsOn ? 25000 + Math.random() * 4000 : (rapido ? 4000 : 6000) + Math.random() * 800); }
    function restante() { return st && st.q ? st.q.fim - (Date.now() + off) : 0; }
    function des() {
      clearInterval(tm); box.textContent = '';
      if (!st || !st.ativa) return;
      var S = st.sess, q = st.q;
      var cab = el('div', { cls: 'qz-cab' }, [el('div', {}, [el('b', { txt: S.titulo }), el('small', { txt: S.area })]), el('span', { cls: 'qz-live', txt: st.status === 'ENCERRADA' ? 'ENCERRADO' : (st.status === 'PAUSADA' ? 'PAUSA' : '● AO VIVO') })]);
      var card = el('div', { cls: 'qz-card' }, [cab]); box.appendChild(card);
      if (st.status === 'ENCERRADA') {
        card.appendChild(el('div', { cls: 'qz-msg', txt: 'O aulão terminou. Veja como você foi.' }));
        var rb = el('button', { cls: 'btn-submit', txt: 'Ver meu resultado ›' }); rb.onclick = function () { qzResultadoAluno(S.id); }; card.appendChild(rb); return;
      }
      if (st.status === 'PAUSADA') { card.appendChild(el('div', { cls: 'qz-msg', txt: 'Pausa. O aulão volta em instantes, fique com este aplicativo aberto.' })); return; }
      if (!q) { card.appendChild(el('div', { cls: 'qz-msg', txt: 'Aguardando o professor liberar a primeira questão…' })); return; }
      card.appendChild(el('div', { cls: 'qz-q', txt: 'Questão ' + q.n + (S.nq ? ' de ' + S.nq : '') + ' · caderno impresso' }));
      var tempo = el('div', { cls: 'qz-tempo' }), barra = el('i'); tempo.appendChild(el('div', { cls: 'qz-barra' }, [barra]));
      var txt = el('b', { cls: 'qz-seg' }); tempo.appendChild(txt);
      if (!q.rev) card.appendChild(tempo);
      var anim = q.rev && !animFeito[S.id + '_' + q.n]; if (q.rev) animFeito[S.id + '_' + q.n] = 1; if (anim && q.minha && q.minha === q.correta) { try { if (navigator.vibrate) navigator.vibrate([30, 40, 30]); } catch (x) { } }
      var lista = el('div', { cls: 'qz-alts' + (anim ? ' anim' : '') }); card.appendChild(lista);
      var aberta = !q.fechada && restante() > 0 && !q.rev;
      'ABCDE'.split('').forEach(function (a) {
        var cls = 'qz-alt' + (q.minha === a ? ' on' : '');
        if (q.rev) { if (q.correta === a) cls = 'qz-alt ok'; else if (q.minha === a) cls = 'qz-alt err'; else cls = 'qz-alt'; }
        var b = el('button', { cls: cls }, [el('i', { txt: a }), el('span', { txt: 'Alternativa ' + a }), (q.minha === a && !q.rev ? el('em', { txt: 'enviada' }) : (q.rev && q.correta === a ? el('em', { cls: 'qz-ok', txt: '✔ Correta' }) : (q.rev && q.minha === a ? el('em', { txt: 'Sua resposta' }) : el('em')))) ]);
        b.disabled = !aberta; b.onclick = function () { if (!aberta) return; q.minha = a; des(); (function envia(t) { api('quizvoto', { id: S.id, n: q.n, alt: a }).then(function (r) { if (!r.ok) { toast(r.msg || 'Não enviou'); poll(); } }).catch(function () { if (t < 2) setTimeout(function () { envia(t + 1); }, 500 + Math.random() * 900); else toast('Sem conexão. Toque de novo.'); }); })(0); };
        lista.appendChild(b);
      });
      if (q.rev) card.appendChild(el('div', { cls: 'qz-gab ' + (q.minha === q.correta ? 'acertou' : 'errou') }, [el('i', { txt: q.correta }), el('span', {}, [el('small', { txt: 'Resposta correta' }), el('b', { txt: !q.minha ? 'Você não respondeu' : (q.minha === q.correta ? 'Você acertou!' : 'Você marcou ' + q.minha) })])]));
      if (q.rev) { } else if (!aberta) card.appendChild(el('div', { cls: 'qz-msg', txt: (q.minha ? 'Tempo encerrado. Sua resposta: ' + q.minha + '. ' : 'Tempo encerrado. ') + 'Aguarde o professor revelar o gabarito.' }));
      else card.appendChild(el('div', { cls: 'qz-msg', txt: q.minha ? 'Resposta enviada. Você pode trocar até o tempo acabar.' : 'Toque na alternativa para responder.' }));
      if (aberta) {
        var total = Math.max(1, (q.fim - (st.agora - 0)) , 1), tot0 = restante();
        tm = setInterval(function () { var r = restante(); if (r <= 0) { clearInterval(tm); q.fechada = true; des(); return; } txt.textContent = qzFmt(r); barra.style.width = Math.min(100, 100 * r / Math.max(tot0, 1)) + '%'; }, 250);
        txt.textContent = qzFmt(tot0); barra.style.width = '100%';
      }
    }
    document.addEventListener('visibilitychange', function vc() { if (!vivo()) { document.removeEventListener('visibilitychange', vc); fsDesliga(); return; } if (!document.hidden) { clearTimeout(pol); poll(); } else fsDesliga(); });
    poll();
  }
  function qzResultadoAluno(id) {
    var sh = janelaCheia('Meu resultado'), wrap = el('div', { cls: 'ter-wrap qz-wrap' }); sh.classList.add('ter-sheet'); sh.appendChild(wrap);
    wrap.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
    api('quizresultado', { id: id }).then(function (r) {
      wrap.textContent = ''; var X = document.createElement('div'); wrap.appendChild(X);
      var bk = el('button', { cls: 'btn-back', txt: '‹ Voltar' }); bk.onclick = voltaCamada; X.appendChild(el('div', { cls: 'topbar' }, [bk, el('strong', { txt: 'Meu resultado' }), el('span', { style: 'width:28px' })]));
      if (!r.ok) { X.appendChild(el('div', { cls: 'ter-nota', txt: r.msg || 'Sem resultado.' })); return; }
      var e = r.eu;
      X.appendChild(el('div', { cls: 'qz-big' }, [el('b', { txt: e.pts + ' de ' + e.total }), el('small', { txt: 'acertos · ' + r.titulo })]));
      if (e.posTurma) X.appendChild(el('div', { cls: 'ter-nota', txt: 'Na turma ' + e.turma + ' você ficou em ' + e.posTurma + 'º lugar entre ' + e.nTurma + ' que participaram.' }));
      X.appendChild(teSec('Suas respostas')); X.appendChild(teGrupo(r.minhas.map(function (m) { var ok = m.minha === m.correta; return teRow(el('span', {}, [el('b', { txt: 'Q' + m.n })]), el('span', { cls: 'status-chip ' + (!m.minha ? 'st-pendente' : (ok ? 'st-devolveu' : 'st-pendente')), txt: (m.minha || '—') + (ok ? ' ✓' : ' · certa ' + m.correta) })); })));
      X.appendChild(teSec('Turmas · média de acertos por aluno')); X.appendChild(qzBarrasTurma(r.sessao.turmas, r.sessao.total, false));
      if (r.nSess > 1) { X.appendChild(teSec('Aulão inteiro (' + r.nSess + ' sessões)')); X.appendChild(qzBarrasTurma(r.inteiro.turmas, r.inteiro.total, false)); }
    }).catch(function () { wrap.textContent = 'Sem conexão.'; });
  }
  /** barras horizontais por turma (mesmo padrao do relatorio em PDF) */
  function qzBarrasTurma(turmas, total, escuro) {
    var cx = el('div', { cls: 'qz-hb' + (escuro ? ' esc' : '') }); if (!turmas.length) cx.appendChild(el('div', { cls: 'muted', txt: 'Ainda sem respostas.' }));
    turmas.forEach(function (t, i) { cx.appendChild(el('div', { cls: 'qz-hr' }, [el('i', { cls: 'qz-rk' + (t.media > 0 && i === 0 ? ' um' : ''), txt: String(i + 1) }), el('span', { cls: 'qz-hn t', txt: t.turma }), el('div', { cls: 'qz-ht' }, [el('i', { style: 'width:' + Math.max(3, t.pct) + '%;background:' + (t.media > 0 && i === 0 ? '#16a34a' : '#3B82F6') })]), el('b', { txt: t.media.toFixed(1).replace('.', ',') + ' / ' + total }), t.ele !== undefined ? el('small', { cls: 'qz-pt2', txt: t.n + '/' + t.ele }) : el('small')])); });
    return cx;
  }

  /** estilos do modo do aulão, lista de sessões alinhada, enunciado e cartão de divulgação (injetados: o navegador pode servir style.css antigo) */
  function qz3Css() {
    if (document.getElementById('qz3css')) return;
    var st = document.createElement('style'); st.id = 'qz3css';
    st.textContent = '.qz3-acoes{display:flex!important;align-items:center;justify-content:flex-end;gap:10px;flex:none}'
      + '.qz3-acoes .qz-tr,.qz3-acoes .qz3-tr0{width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;flex:none}.qz3-tr0{visibility:hidden}'
      + '.qz3-chip{min-width:92px;text-align:center;box-sizing:border-box;white-space:nowrap}'
      + '.qz3-seg{display:flex;background:#e9e9ee;border-radius:10px;padding:2px;gap:2px}.qz3-seg button{flex:1;border:0;background:transparent;border-radius:8px;padding:9px 6px;font-size:14px;font-weight:600;color:#3a3a3c;cursor:pointer;margin:0;width:auto}'
      + '.qz3-seg button.on{background:#fff;color:#0A3BD2;box-shadow:0 1px 3px rgba(0,0,0,.18)}.qz3-desc{display:block;color:#6c6c70;font-size:12.5px;margin-top:8px;line-height:1.35}'
      + '.qz3-en{display:flex;flex-direction:column;gap:8px;padding:12px}.qz3-en textarea{width:100%;box-sizing:border-box;border:1px solid #d1d1d6;border-radius:10px;padding:10px;font:inherit;font-size:15px;min-height:120px;resize:vertical}'
      + '.qz3-en input{width:100%;box-sizing:border-box;border:1px solid #d1d1d6;border-radius:10px;padding:10px;font:inherit;font-size:14px}.qz3-en small{color:#6c6c70;font-size:12px}.qz3-en .ok{color:#15803d;font-weight:600}'
      + '.pj3-en{width:100%;max-width:1200px;margin:18px auto 0;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);border-radius:16px;padding:16px 22px;box-sizing:border-box;color:#f1f5f9;text-align:left}'
      + '.pj3-en .pj3-t{white-space:pre-wrap;line-height:1.4;font-weight:500}.pj3-en .pj3-i{display:block;max-width:100%;max-height:30vh;margin:12px auto 0;border-radius:10px;background:#fff}'
      + '.qz3-div{background:#f3f7ff;border:1.5px solid #9db8f5;border-radius:16px;overflow:hidden;margin:6px 0 12px;box-shadow:0 2px 10px rgba(10,59,210,.10)}.qz3-div .hd{font-size:12px;font-weight:800;letter-spacing:.08em;color:#0A3BD2;padding:12px 14px 0}.qz3-div .hd::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:#E1141C;margin-right:7px;vertical-align:1px}'
      + '.qz3-lin{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 14px}.qz3-lin.bloq{opacity:.72}.qz3-lin strong{display:block;font-size:15px;color:#1c1c1e}.qz3-lin small{display:block;font-size:12.5px;color:#6c6c70;margin-top:2px}'
      + '.qz3-bd{font-size:12px;font-weight:700;padding:5px 10px;border-radius:10px;background:#f2f2f7;color:#6c6c70;white-space:nowrap}'
      + '.qz3-btn{border:0;border-radius:10px;padding:9px 14px;font-size:13px;font-weight:700;background:#0A3BD2;color:#fff;cursor:pointer;white-space:nowrap;margin:0;width:auto}.qz3-btn:disabled{opacity:.5}'
      + '.qz3-pv{display:flex;align-items:center;gap:12px;padding:12px 14px;border-bottom:1px solid #e5e5ea;background:linear-gradient(135deg,#0B2564,#0A3BD2);color:#fff}.qz3-pv img{height:46px;width:auto}.qz3-pv b{display:block;font-size:20px}.qz3-pv small{opacity:.85;font-size:12.5px}'
      + '@keyframes pj3in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}.pj3-in{animation:pj3in .32s ease-out both}'
      + '.qz3-venc{position:relative;display:block;width:100%;text-align:left;border:1.5px solid #9db8f5;background:linear-gradient(135deg,#f3f7ff,#dbe7ff);border-radius:14px;padding:13px 76px 13px 15px;overflow:hidden;cursor:pointer;margin:0;color:#0B2564}'
      + '.qz3-venc b{display:block;font-size:15px}.qz3-venc small{display:block;font-size:12.5px;color:#475569;margin-top:2px;line-height:1.3}.qz3-venc img{position:absolute;right:12px;top:50%;height:58px;width:auto;transform:translateY(-50%) rotate(8deg);opacity:.34;pointer-events:none}'
      + '.qz3-venc.dk{background:linear-gradient(135deg,rgba(10,59,210,.55),rgba(11,37,100,.6));border-color:rgba(150,185,255,.55);color:#fff;max-width:none;margin:0 0 14px}.qz3-venc.dk small{color:#cfe0ff}.qz3-venc.dk img{opacity:.4}'
      + '.enem-wrap .segmented button.tb2{background:#e3ecff!important;border:1px solid #9db8f5!important;border-radius:9px}.enem-wrap .segmented button.tb2.active{background:#fff!important;border-color:#0A3BD2!important}.enem-wrap .segmented .tb2a{font-size:10.5px!important;font-weight:800!important;opacity:1!important;color:#0A3BD2;letter-spacing:.08em}.enem-wrap .segmented .tb2b{font-weight:700}'
      + '.qz3-lin+.qz3-lin{border-top:1px solid #d6e0f5}.qz3-btn.sec{background:#fff;color:#0A3BD2;border:1px solid #9db8f5}';
    document.head.appendChild(st);
  }


  /** Importar questões: lê texto colado, tabela do Excel (colar células) ou CSV. Aceita "1) C" + enunciado, "1 C", "CADBE" e colunas Nº / Gabarito / Enunciado / Imagem */
  function qzParse(txt) {
    var out = { itens: [], avisos: [] }, bruto = String(txt || '').replace(/^\uFEFF/, '').replace(/\r/g, '');
    if (!bruto.trim()) return out;
    function add(n, g, t, i) { n = parseInt(n, 10); g = String(g || '').toUpperCase(); if (!(n >= 1 && n <= 60) || 'ABCDE'.indexOf(g) < 0 || g.length !== 1) return; var dup = out.itens.filter(function (x) { return x.n === n; })[0]; if (dup) { out.avisos.push('Q' + n + ' apareceu mais de uma vez; vale a última.'); out.itens.splice(out.itens.indexOf(dup), 1); } out.itens.push({ n: n, g: g, t: String(t || '').trim(), i: String(i || '').trim() }); }
    /* 1) so letras: CADBE, "C A D B E", "C, A, D" */
    if (/^[A-Ea-e\s,;\-]+$/.test(bruto)) { var ls = bruto.replace(/[^A-Ea-e]/g, '').split(''); ls.forEach(function (c, k) { add(k + 1, c, '', ''); }); return out; }
    /* 2) pares "1 C 2 A 3 D" (uma ou varias linhas), sem enunciado */
    if (/^(?:\s*\d{1,2}\s*[\)\.\-:–]?\s*[A-Ea-e]\s*[,;]?)+$/.test(bruto)) { var re = /(\d{1,2})\s*[\)\.\-:–]?\s*([A-Ea-e])/g, m; while ((m = re.exec(bruto))) add(m[1], m[2], '', ''); return out; }
    /* 3) tabela (colar do Excel = TAB; CSV brasileiro = ;) */
    var dl = bruto.indexOf('\t') >= 0 ? '\t' : (/^\s*"?\d{1,2}"?\s*;\s*"?[A-Ea-e]"?\s*(;|$)/m.test(bruto) ? ';' : '');
    if (dl) {
      var rows = [], row = [], cur = '', q = false, k;
      for (k = 0; k < bruto.length; k++) { var c = bruto.charAt(k); if (q) { if (c === '"') { if (bruto.charAt(k + 1) === '"') { cur += '"'; k++; } else q = false; } else cur += c; } else if (c === '"' && !cur) q = true; else if (c === dl) { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c; }
      row.push(cur); rows.push(row);
      rows.forEach(function (r) { if (r.length >= 2 && /^\s*\d{1,2}\s*$/.test(r[0]) && /^\s*[A-Ea-e]\s*$/.test(r[1])) add(r[0], r[1].trim(), r[2], r[3]); else if (r.join('').trim() && !/^\s*(n|nº|n°|n\.|questão|num)/i.test(r[0])) out.avisos.push('Linha ignorada: ' + r.join(' ').trim().slice(0, 40)); });
      return out;
    }
    /* 4) texto corrido: "1) C" numa linha, enunciado nas linhas seguintes, "[img] link" opcional */
    var H = /^\s*(?:q(?:uest[ãa]o)?\s*)?(\d{1,2})\s*[\)\.\-:–]?\s*\(?([A-Ea-e])\)?\s*$/i, cur2 = null, ign = 0;
    bruto.split('\n').forEach(function (ln) {
      var h = H.exec(ln); if (h) { cur2 = { n: h[1], g: h[2], t: [], i: '' }; out.itens.push(cur2); return; }
      if (!cur2) { if (ln.trim()) ign++; return; }
      var im = /^\s*\[img\]\s*(\S+)/i.exec(ln); if (im) { cur2.i = im[1]; return; }
      cur2.t.push(ln);
    });
    var bs = out.itens; out.itens = []; bs.forEach(function (x) { add(x.n, x.g, x.t.join('\n'), x.i); });
    if (ign) out.avisos.push(ign + ' linha(s) antes da primeira questão foram ignoradas.');
    return out;
  }
  var QZ_EXEMPLO = '1) C\nO gráfico mostra o consumo de energia elétrica no Brasil entre 2000 e 2020. A matriz energética brasileira se caracteriza por qual das alternativas?\n\n2) A\nSegundo o texto, a Revolução Industrial alterou a relação entre campo e cidade principalmente porque:\n\n3) D\nEm uma loja de Balsas, o preço de um produto subiu de R$ 80,00 para R$ 100,00. O aumento percentual foi de:\n\n4) B\nA figura representa a divisão política do Brasil em 1822.\n[img] https://exemplo.com/mapa.png\n\n5) E\nO trecho de Machado de Assis apresenta um narrador que:';

  /** botão em destaque para abrir a tela da turma vencedora (azulado, com troféu esmaecido) */
  function qz3Venc(tit, sub, fn, dk) { qz3Css(); var b = el('button', { cls: 'qz3-venc' + (dk ? ' dk' : ''), type: 'button' }, [el('b', { txt: tit }), el('small', { txt: sub }), (function () { var im = el('img', { src: 'icons/trofeu.png', alt: '' }); im.style.cssText = 'position:absolute;right:14px;top:50%;height:' + (dk ? 64 : 58) + 'px;width:auto;max-width:none;transform:translateY(-50%) rotate(8deg);opacity:' + (dk ? .45 : .34) + ';pointer-events:none;border:0;background:none;margin:0'; return im; })()]); b.onclick = fn; return b; }
  /** busca o resultado e abre a tela da turma vencedora (para os vários caminhos de acesso) */
  function qzAbreVenc(id, b, topN) { if (b) b.disabled = true; api('quizresultado', { id: id }).then(function (r) { if (b) b.disabled = false; if (!r.ok || !r.sessao) { toast(r.msg || 'Atualize o Apps Script para ver o resultado.'); return; } qzVencedora(r, r.nSess > 1 ? 'int' : 'ses', topN || 0); }).catch(function () { if (b) b.disabled = false; toast('Sem conexão'); }); }
  function qz3SegX(lista, atual, fn) {
    var bs = lista.map(function (a) { var b = el('button', { type: 'button', cls: atual === a[0] ? 'on' : '', txt: a[1] }); b.onclick = function () { bs.forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); fn(a[0]); }; return b; });
    return el('div', { cls: 'qz3-seg' }, bs);
  }
  function qz3DescModo(m) { return m === 'COM' ? 'Mostra o texto da questão e a imagem na tela de projeção, junto do cronômetro e das barras.' : 'Você lê a questão no PDF ou no quadro; o app funciona como cartão-resposta e telão.'; }
  /** seletor segmentado Sem enunciado | Com enunciado */
  function qz3Seg(atual, fn) {
    var bs = [['SEM', 'Sem enunciado'], ['COM', 'Com enunciado']].map(function (a) { var b = el('button', { type: 'button', cls: atual === a[0] ? 'on' : '', txt: a[1] }); b.onclick = function () { bs.forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); fn(a[0]); }; return b; });
    return el('div', { cls: 'qz3-seg' }, bs);
  }
  /** professor: lista de sessoes e criacao */
  function telaAoVivoProf() {
    qz3Css();
    var sh = janelaCheia('AULÃO ENEM'), wrap = el('div', { cls: 'ter-wrap qz-wrap' }); sh.classList.add('ter-sheet'); sh.appendChild(wrap);
    function top(t, volta) { var b = el('button', { cls: 'btn-back', txt: '‹ Voltar' }); b.onclick = volta; return el('div', { cls: 'topbar' }, [b, el('strong', { txt: t }), el('span', { style: 'width:28px' })]); }
    function lista() {
      wrap.textContent = ''; wrap.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
      api('quizlista').then(function (d) {
        wrap.textContent = ''; var tp0 = top('AULÃO ENEM', voltaCamada), lx = el('button', { cls: 'qz-lx', title: 'Lixeira', 'aria-label': 'Lixeira' }, [el('span', { txt: '🗑' }), d.lixo ? el('i', { txt: String(d.lixo) }) : el('i', { cls: 'v' })]); lx.onclick = lixeira; tp0.replaceChild(lx, tp0.lastChild); wrap.appendChild(tp0);
        wrap.appendChild(teSec('Sessões')); var nb = el('button', { cls: 'row lnk', style: 'color:#0066b3;font-weight:600' }, [el('span', { txt: '＋ Nova sessão' }), el('i', { cls: 'chev', txt: '›' })]); nb.onclick = function () { nova(d); };
        var g = [nb]; d.itens.forEach(function (x) { var r = el('button', { cls: 'row lnk' }, [el('span', { cls: 'tx' }, [el('b', { txt: x.titulo }), el('small', { txt: x.area + ' · ' + chData(x.data) + ' · ' + x.nq + ' questões' + (x.modo === 'COM' ? ' · com enunciado' : '') })]), el('span', { cls: 'dir qz3-acoes' }, [trashDe(x), el('span', { cls: 'qz3-chip status-chip ' + (x.status === 'ABERTA' ? 'st-devolveu' : (x.status === 'ENCERRADA' ? 'st-enviado' : 'st-leu')), txt: x.status === 'ABERTA' ? 'Ao vivo' : (x.status === 'ENCERRADA' ? 'Encerrada' : (x.status === 'PAUSADA' ? 'Pausada' : 'Aguardando')) }), el('i', { cls: 'chev', txt: '›' })])]); r.onclick = function () { controle(x); }; g.push(r); });
        wrap.appendChild(teGrupo(g));
        wrap.appendChild(el('div', { cls: 'ter-nota', txt: 'O aluno vê a sessão no dia marcado no calendário do aulão. Você cola o gabarito, libera uma questão por vez e o cronômetro encerra sozinho.' }));
      }).catch(function () { wrap.textContent = 'Sem conexão.'; });
    }
    function trashDe(x) {
      if (!x.podeApagar || x.status === 'ABERTA') return el('span', { cls: 'qz3-tr0' }); /* lixeira some (mas segura o lugar) em sessão ao vivo */
      var t = el('span', { cls: 'qz-tr', role: 'button', tabindex: '0', 'aria-label': 'Mover para a Lixeira', txt: '🗑' });
      t.onclick = function (e) { e.stopPropagation(); e.preventDefault(); pedeSenha('Mover para a Lixeira', x.titulo + ' · ' + x.area + '. Os outros professores deixam de ver. Dá para restaurar em Lixeira.', 'Mover para a Lixeira', function (senha, fim) { api('quizapagar', { id: x.id, senha: senha }).then(function (r) { if (!r.ok) { fim(r.msg || 'Não foi possível.'); return; } fim(); toast('Sessão na Lixeira'); lista(); }).catch(function () { fim('Sem conexão.'); }); }); };
      return t;
    }
    function lixeira() {
      wrap.textContent = ''; wrap.appendChild(top('Lixeira', lista)); wrap.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
      api('quizlixeira').then(function (d) {
        wrap.textContent = ''; wrap.appendChild(top('Lixeira', lista));
        if (!d.itens.length) { wrap.appendChild(el('div', { cls: 'ter-nota', txt: 'A Lixeira está vazia. O que for apagado fica aqui por 30 dias e pode ser restaurado.' })); return; }
        wrap.appendChild(teSec('Sessões apagadas'));
        wrap.appendChild(teGrupo(d.itens.map(function (x) {
          var rs = el('button', { cls: 'qz-mini', txt: 'Restaurar' }), ac = [rs];
          rs.onclick = function () { pedeSenha('Restaurar sessão', x.titulo, 'Restaurar', function (senha, fim) { api('quizrestaurar', { id: x.id, senha: senha }).then(function (r) { if (!r.ok) { fim(r.msg || 'Não restaurou.'); return; } fim(); toast('Sessão restaurada'); lixeira(); }).catch(function () { fim('Sem conexão.'); }); }); };
          if (d.gestao) { var ex = el('button', { cls: 'qz-mini ver', txt: 'Excluir' }); ex.onclick = function () { qzSheet('Excluir de vez?', 'A sessão e todos os votos somem e não voltam.', 'Excluir definitivamente', function () { pedeSenha('Excluir definitivamente', x.titulo, 'Excluir', function (senha, fim) { api('quizexcluir', { id: x.id, senha: senha }).then(function (r) { if (!r.ok) { fim(r.msg || 'Não excluiu.'); return; } fim(); toast('Sessão excluída'); lixeira(); }).catch(function () { fim('Sem conexão.'); }); }); }); }; ac.push(ex); }
          return el('div', { cls: 'row' }, [el('span', { cls: 'tx' }, [el('b', { txt: x.titulo }), el('small', { txt: x.area + ' · ' + chData(x.data) + ' · apagada ' + String(x.apagadoEm || '').slice(0, 10).split('-').reverse().slice(0, 2).join('/') + (x.apagadoPor ? ' por ' + x.apagadoPor.split(' ')[0] : '') })]), el('span', { cls: 'dir' }, ac)]);
        })));
        wrap.appendChild(el('div', { cls: 'ter-nota', txt: 'A Lixeira se esvazia sozinha depois de 30 dias. Restaurar pede a sua senha.' }));
      }).catch(function () { wrap.textContent = 'Sem conexão.'; });
    }
    function nova(d) {
      wrap.textContent = ''; wrap.appendChild(top('Nova sessão', lista));
      var dsc, dt = el('select', { cls: 'pill' }), ar = el('select', { cls: 'pill' }), ti = el('input', { cls: 'field-full', placeholder: 'Título (ex.: Aulão de Física)', maxlength: '80' }), msg = el('div', { cls: 'msg' });
      d.datas.forEach(function (x) { dt.appendChild(el('option', { value: x, txt: chData(x) + '/' + x.slice(0, 4) })); }); if (d.datas.indexOf(d.hoje) >= 0) dt.value = d.hoje;
      d.areas.forEach(function (x) { ar.appendChild(el('option', { value: x, txt: x })); });
      if (!d.datas.length) wrap.appendChild(el('div', { cls: 'ter-nota', txt: 'Nenhum dia marcado no calendário do aulão. Marque o dia na aba Aulões primeiro.' }));
      if (!d.areas.length) wrap.appendChild(el('div', { cls: 'ter-nota', txt: 'Você não está marcado em nenhuma área do ENEM.' }));
      wrap.appendChild(teSec('Data e área')); wrap.appendChild(teGrupo([teRow('Data do aulão', dt), teRow('Área', ar), el('div', { cls: 'row' }, [ti])]));
      var modoN = 'SEM'; wrap.appendChild(teSec('Modo do aulão')); wrap.appendChild(teGrupo([el('div', { style: 'padding:12px 14px' }, [qz3Seg(modoN, function (m) { modoN = m; dsc.textContent = qz3DescModo(m); }), (dsc = el('small', { cls: 'qz3-desc', txt: qz3DescModo('SEM') }))])]));
      var ok = el('button', { cls: 'btn-submit', txt: 'Criar sessão' }); ok.disabled = !d.datas.length || !d.areas.length;
      ok.onclick = function () { ok.disabled = true; api('quizcriar', { data: dt.value, area: ar.value, titulo: ti.value, modo: modoN }).then(function (r) { if (!r.ok) { ok.disabled = false; msg.textContent = r.msg; return; } api('quizlista').then(function (d2) { var x = d2.itens.filter(function (i) { return i.id === r.id; })[0]; controle(x); }); }).catch(function () { ok.disabled = false; msg.textContent = 'Sem conexão.'; }); };
      wrap.appendChild(ok); wrap.appendChild(msg);
    }
    /** Controle do aulao em 2 telas: (1) Gabarito (cadastro, manual) e (2) Aulao (liberar -> projetar -> revelar -> proxima) */
    function controle(x0, vista) {
      var id = x0.id, est = null, off = 0, pol = null, tmr = null, sel = x0.qAtiva || 1, seg = [30, 60, 90, 120].indexOf(x0.seg) >= 0 ? x0.seg : 60, chScroll = 0, enunL = null, pendEn = null, kCad = '', revAuto = {}, autoOn = false, arr = null, aviso = '', v = vista || null, brilho = false, kAnt = '', caixa = el('div'), ALT = ['A', 'B', 'C', 'D', 'E'];
      wrap.textContent = '';
      var eb = el('button', { cls: 'btn-encerrar-topo', txt: 'Encerrar' });
      var tp = top('Controle ao vivo', function () { parar(); lista(); }); tp.replaceChild(eb, tp.lastChild); wrap.appendChild(tp); wrap.appendChild(caixa);
      qzWake(function () { return document.body.contains(wrap); });
      function parar() { clearTimeout(pol); clearInterval(tmr); }
      eb.onclick = function () { if (est && est.p.status === 'ENCERRADA') { toast('A sessão já está encerrada.'); return; } qzSheet('Encerrar o aulão?', 'Os alunos passam a ver o resultado.', 'Encerrar aulão', function () { acao('quizencerrar'); }); };
      function acao(a, extra) { return api(a, Object.assign({ id: id }, extra || {})).then(function (r) { if (r && r.ok === false && r.msg) toast(r.msg); consulta(); return r; }); }
      function salva() { return api('quizgab', { id: id, gab: arr.filter(Boolean).join('') }).then(function (r) { if (!r.ok) toast(r.msg || 'Não salvou o gabarito.'); return r; }).catch(function () { toast('Sem conexão. Toque de novo para salvar.'); }); }
      function nq() { return arr.filter(Boolean).length; }
      var esp = null;
      function consulta() {
        clearTimeout(pol); if (!document.body.contains(wrap)) { parar(); return; }
        api('quizcontrole', { id: id }).then(function (r) {
          if (r && r.ok) {
            if (qzVelho(esp, r)) { pol = setTimeout(consulta, 800); return; } if (esp && Date.now() <= esp.ate) esp.ate = 0; est = r; off = r.agora - Date.now();
            if (arr === null) { arr = String(r.gab || '').split('').filter(Boolean); if (!arr.length) arr = ['']; if (!v) v = arr.filter(Boolean).length ? 'palco' : 'cad'; if (v === 'palco') sel = qzAtual(r.p); if (r.p.modo === 'COM') carregaEnun(); }
            var kk = r.p.status + '|' + r.p.qAtiva + '|' + r.p.rev.join(',') + '|' + (r.podeApagar ? 1 : 0); if (v === 'cad' && kk === kCad) { /* gabarito: nada se redesenha sozinho */ } else { kCad = kk; des(); }
          } pol = setTimeout(consulta, 3000);
        }).catch(function () { pol = setTimeout(consulta, 5000); });
      }
      function carregaEnun() { if (enunL !== null) return; enunL = []; api('quizenun', { id: id }).then(function (r) { if (r && r.ok) { enunL = r.enun || []; if (v === 'cad' || est.p.modo === 'COM') des(); } else enunL = null; }).catch(function () { enunL = null; }); }
      function flushEn() { if (pendEn) { clearTimeout(pendEn.t); var f = pendEn.f; pendEn = null; f(); } }
      function des() { flushEn(); clearInterval(tmr); caixa.textContent = ''; if (v === 'cad') desCad(); else desPalco(); if (est.podeApagar) caixa.appendChild(lixoBtn()); }
      function lixoBtn() {
        var b = el('button', { cls: 'qz-lixo', txt: 'Mover esta sessão para a Lixeira' });
        b.onclick = function () { pedeSenha('Mover para a Lixeira', 'Os alunos deixam de ver a sessão e o ranking dela. Você pode restaurar por 30 dias.', 'Mover para a Lixeira', function (senha, fim) { api('quizapagar', { id: id, senha: senha }).then(function (r) { if (!r.ok) { fim(r.msg || 'Não foi possível.'); return; } fim(); parar(); toast('Sessão na Lixeira'); lista(); }).catch(function () { fim('Sem conexão.'); }); }); };
        return b;
      }
      function cabeca() { var p = est.p; caixa.appendChild(el('div', { cls: 'section-label', txt: p.titulo + ' · ' + p.area })); }
      /* ---------- tela 1: gabarito (manual, nada se move sozinho) ---------- */
      function apaga(n) {
        var p = est.p; if (n <= p.qAtiva || p.rev.indexOf(n) >= 0) { toast('Questão já liberada aos alunos não pode ser excluída.'); return; }
        var snap = arr.slice(), sSnap = sel; arr.splice(n - 1, 1); if (!arr.length) arr = ['']; if (sel > arr.length) sel = arr.length; aviso = '';
        des(); salva();
        qzDesfazer('Questão ' + n + ' excluída', function () { arr = snap; sel = sSnap; des(); salva(); });
      }
      function chipSegura(b, n) {
        var t = null, fired = false, x0p = 0, y0p = 0;
        function cancela() { clearTimeout(t); t = null; b.classList.remove('hold'); }
        b.addEventListener('pointerdown', function (e) { if (!arr[n - 1]) return; fired = false; x0p = e.clientX; y0p = e.clientY; b.classList.add('hold'); t = setTimeout(function () { t = null; fired = true; b.classList.remove('hold'); try { if (navigator.vibrate) navigator.vibrate(25); } catch (x) { } apaga(n); }, 1000); });
        b.addEventListener('pointermove', function (e) { if (t && (Math.abs(e.clientX - x0p) > 8 || Math.abs(e.clientY - y0p) > 8)) cancela(); });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (k) { b.addEventListener(k, cancela); });
        b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        b.onclick = function () { if (fired) { fired = false; return; } sel = n; des(); };
      }
      function desCad() {
        var p = est.p, enc = p.status === 'ENCERRADA'; cabeca();
        var ch = el('div', { cls: 'lista-questoes' });
        arr.forEach(function (l, i) { var b = el('button', { cls: 'q-chip' + (i + 1 === sel ? ' active' : ''), txt: 'Q' + (i + 1) + (l ? ' · ' + l : '') }); if (!enc) chipSegura(b, i + 1); else b.onclick = function () { sel = i + 1; des(); }; ch.appendChild(b); });
        if (!enc) { var nv = el('button', { cls: 'q-chip nova', txt: '+ Nova' }); nv.onclick = function () { if (arr[arr.length - 1]) { if (arr.length >= 60) { toast('No máximo 60 questões.'); return; } arr.push(''); } sel = arr.length; aviso = ''; chScroll = 99999; des(); }; ch.appendChild(nv); }
        caixa.appendChild(el('div', { cls: 'section-label', txt: 'Questões' })); caixa.appendChild(el('div', { cls: 'group', style: 'padding:10px 12px 8px' }, [ch, el('div', { cls: 'qz-dica', txt: 'Segure uma questão por 1 segundo para excluir' })]));
        ch.scrollLeft = chScroll; ch.addEventListener('scroll', function () { chScroll = ch.scrollLeft; });
        caixa.appendChild(el('div', { cls: 'section-label', txt: 'Gabarito rápido (toque na correta)' }));
        var gr = el('div', { cls: 'gabarito-grid' }); ALT.forEach(function (a) { var b = el('button', { cls: 'btn-alt' + (arr[sel - 1] === a ? ' correta' : ''), txt: a }); b.onclick = function () { define(a); }; gr.appendChild(b); });
        caixa.appendChild(el('div', { cls: 'group', style: 'padding:12px' }, [gr, el('div', { cls: 'gabarito-status', txt: aviso || ('Questão ' + sel + ' · visível só para você') })]));
        var com = p.modo === 'COM';
        if (!enc) { var bi = el('button', { cls: 'row lnk', type: 'button' }, [el('span', { cls: 'tx' }, [el('b', { txt: 'Importar questões' }), el('small', { txt: 'Cole várias de uma vez: gabarito e enunciados' })]), el('i', { cls: 'chev', txt: '›' })]); bi.onclick = abreImportar; caixa.appendChild(el('div', { cls: 'section-label', txt: 'Várias questões de uma vez' })); caixa.appendChild(teGrupo([bi])); }
        /* modo do aulão + enunciado da questão (mesmo JSON de questões, cronômetro e ranking) */
        if (!enc) {
          caixa.appendChild(el('div', { cls: 'section-label', txt: 'Modo do aulão' }));
          caixa.appendChild(el('div', { cls: 'group', style: 'padding:12px 14px' }, [qz3Seg(p.modo || 'SEM', function (m) { var ant = p.modo; p.modo = m; api('quizmodo', { id: id, modo: m }).then(function (r) { if (!r || !r.ok) { p.modo = ant; toast((r && r.msg) || 'Não mudou o modo.'); } else if (m === 'COM') carregaEnun(); des(); }).catch(function () { p.modo = ant; toast('Sem conexão.'); des(); }); }), el('small', { cls: 'qz3-desc', txt: qz3DescModo(p.modo || 'SEM') })]));
        }
        if (com) {
          var eq = (enunL && enunL[sel - 1]) || { t: '', i: '' }, ta = el('textarea', { placeholder: 'Cole aqui o enunciado para aparecer na projeção…', maxlength: '1500' }), im = el('input', { type: 'url', placeholder: 'Link da imagem (opcional, https://…)' }), st = el('small', { txt: eq.t || eq.i ? 'Enunciado salvo' : 'Sem enunciado nesta questão' });
          ta.value = eq.t || ''; im.value = eq.i || ''; var nSel = sel;
          function grava() { if (!enunL) enunL = []; while (enunL.length < nSel) enunL.push({ t: '', i: '' }); enunL[nSel - 1] = { t: ta.value, i: im.value.trim() }; st.className = ''; st.textContent = 'Salvando…'; return api('quizenunsalvar', { id: id, n: nSel, t: ta.value, img: im.value.trim() }).then(function (r) { if (r && r.ok) { st.className = 'ok'; st.textContent = 'Enunciado salvo'; } else { st.textContent = (r && r.msg) || 'Não salvou.'; toast(st.textContent); } }).catch(function () { st.textContent = 'Sem conexão. Toque em Salvar.'; }); }
          function agenda() { if (pendEn) clearTimeout(pendEn.t); pendEn = { f: grava, t: setTimeout(function () { var f = pendEn && pendEn.f; pendEn = null; if (f) f(); }, 1200) }; st.className = ''; st.textContent = 'Digitando…'; }
          ta.oninput = agenda; im.oninput = agenda;
          var sv = el('button', { cls: 'qz3-btn', type: 'button', txt: 'Salvar enunciado' }); sv.onclick = function () { if (pendEn) { clearTimeout(pendEn.t); pendEn = null; } grava(); };
          caixa.appendChild(el('div', { cls: 'section-label', txt: 'Enunciado da questão ' + sel + ' (aparece só na projeção)' }));
          caixa.appendChild(el('div', { cls: 'group qz3-en' }, [ta, im, el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:10px' }, [st, sv]), el('small', { txt: 'Os alunos não veem o enunciado no celular. Para imagem, use um link direto (https) de um arquivo PNG ou JPG.' })]));
        }
        var ir = el('button', { cls: 'btn-submit', txt: enc ? 'Ver resultado e ranking' : 'Ir para o aulão ›' }); ir.disabled = !enc && !nq();
        ir.onclick = function () { if (enc) { telaProjecao(id, true); return; } v = 'palco'; sel = Math.min(qzAtual(est.p), nq()) || 1; des(); }; caixa.appendChild(ir);
      }
      /* ---------- importar várias questões (texto colado, Excel ou CSV) ---------- */
      function abreImportar() {
        var sh = janelaCheia('Importar questões'), bx = el('div', { cls: 'ter-wrap' }); sh.appendChild(bx);
        var ta = el('textarea', { placeholder: 'Cole aqui as questões…', style: 'width:100%;box-sizing:border-box;min-height:200px;border:1px solid #d1d1d6;border-radius:12px;padding:12px;font:13.5px/1.4 ui-monospace,Menlo,Consolas,monospace;resize:vertical' }), pv = el('div'), msg = el('div', { cls: 'msg' });
        bx.appendChild(teSec('Como escrever'));
        bx.appendChild(el('div', { cls: 'group', style: 'padding:12px 14px;font-size:13.5px;line-height:1.45;color:#3a3a3c' }, [
          el('div', { txt: 'Número e letra da resposta certa na primeira linha; o enunciado vem nas linhas de baixo. Para imagem, uma linha [img] com o link https. Você não precisa tocar nas bolinhas: o app já marca o gabarito de cada questão.' }),
          el('pre', { style: 'background:#f2f2f7;border-radius:10px;padding:10px;margin:10px 0 0;font:12.5px/1.4 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap', txt: '1) C\nTexto do enunciado da questão 1\n\n2) A\nTexto da questão 2\n[img] https://site.com/figura.png' }),
          el('div', { style: 'margin-top:8px', txt: 'Só o gabarito? Escreva CADBE, ou 1 C, 2 A, 3 D. Vindo de uma planilha: cole as colunas Nº, Gabarito, Enunciado e Imagem. Questão com o mesmo número é atualizada; questão já liberada aos alunos não muda.' })]));
        var bm = el('button', { cls: 'qz3-btn', type: 'button', style: 'background:#1D6F42', txt: 'Baixar modelo Excel' }), be = el('button', { cls: 'qz3-btn', type: 'button', style: 'background:#6b7280', txt: 'Inserir exemplo' }), ar = el('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', style: 'display:none' }), ba = el('button', { cls: 'qz3-btn', type: 'button', style: 'background:#6b7280', txt: 'Abrir arquivo' });
        bm.onclick = function () { try { baixar(XL.xlsx([{ nome: 'Questões', cols: ['Nº', 'Gabarito', 'Enunciado', 'Imagem (link https)'], rows: [[1, 'C', 'Texto do enunciado da questão 1', ''], [2, 'A', 'Texto do enunciado da questão 2', 'https://site.com/figura.png'], [3, 'D', 'Texto do enunciado da questão 3', '']], larg: [6, 12, 70, 40] }]), 'Modelo_Importar_Questoes.xlsx'); toast('Modelo salvo em Downloads'); } catch (e) { toast('Não consegui gerar o modelo.'); } };
        be.onclick = function () { ta.value = QZ_EXEMPLO; le(); };
        ba.onclick = function () { ar.click(); }; ar.onchange = function () { var f = ar.files && ar.files[0]; if (!f) return; var fr = new FileReader(); fr.onload = function () { ta.value = String(fr.result || ''); le(); }; fr.readAsText(f, 'utf-8'); };
        bx.appendChild(el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin:12px 0' }, [bm, be, ba, ar]));
        bx.appendChild(teSec('Texto das questões')); bx.appendChild(ta);
        var lb = el('button', { cls: 'btn-submit', txt: 'Ler e conferir' }); lb.onclick = le; bx.appendChild(lb); bx.appendChild(pv); bx.appendChild(msg);
        function le() {
          pv.textContent = ''; msg.textContent = ''; var o = qzParse(ta.value), p = est.p, lib = Math.max(p.qAtiva || 0, p.rev.length ? Math.max.apply(null, p.rev) : 0), nova = arr.filter(Boolean).slice(), erros = [], pul = [];
          if (!o.itens.length) { msg.textContent = 'Não encontrei nenhuma questão. Veja o modelo acima: número, letra e o enunciado embaixo.'; return; }
          o.itens.sort(function (a, b) { return a.n - b.n; }).forEach(function (x) { if (x.n <= lib && nova[x.n - 1] !== x.g) { pul.push(x); return; } nova[x.n - 1] = x.g; });
          var faltam = []; for (var k = 0; k < nova.length; k++) if (!nova[k]) faltam.push(k + 1);
          if (faltam.length) erros.push('Faltam as questões ' + faltam.slice(0, 8).join(', ') + (faltam.length > 8 ? '…' : '') + '. A numeração precisa seguir sem buracos.');
          var okI = o.itens.filter(function (x) { return pul.indexOf(x) < 0; }), cE = okI.filter(function (x) { return x.t; }).length, cI = okI.filter(function (x) { return x.i; }).length;
          pv.appendChild(teSec('Conferência'));
          pv.appendChild(el('div', { cls: 'group', style: 'padding:12px 14px;font-weight:700', txt: okI.length + ' questão(ões) lida(s) · ' + cE + ' com enunciado · ' + cI + ' com imagem' + (pul.length ? ' · ' + pul.length + ' já liberada(s), não muda' : '') }));
          pv.appendChild(teGrupo(okI.slice(0, 60).map(function (x) { return el('div', { cls: 'row' }, [el('span', { cls: 'tx' }, [el('b', { txt: 'Q' + x.n + ' · ' + x.g }), el('small', { txt: (x.t || 'sem enunciado').replace(/\s+/g, ' ').slice(0, 70) + (x.i ? ' · imagem' : '') })])]); })));
          o.avisos.concat(erros).forEach(function (a) { pv.appendChild(el('div', { cls: 'ter-nota', style: 'color:' + (erros.indexOf(a) >= 0 ? '#c00' : '#92400e'), txt: a })); });
          if (cE && p.modo !== 'COM') pv.appendChild(el('div', { cls: 'ter-nota', txt: 'Os enunciados serão guardados, mas só aparecem na projeção no modo "Com enunciado".' }));
          var go = el('button', { cls: 'btn-submit', txt: 'Importar ' + okI.length + ' questão(ões)' }); go.disabled = !!erros.length || !okI.length;
          go.onclick = function () {
            go.disabled = true; go.textContent = 'Importando…';
            api('quizimportar', { id: id, gab: nova.join(''), enun: okI.filter(function (x) { return x.t || x.i; }).map(function (x) { return { n: x.n, t: x.t, i: x.i }; }) }).then(function (r) {
              if (!r || !r.ok) { go.disabled = false; go.textContent = 'Importar ' + okI.length + ' questão(ões)'; msg.textContent = (r && r.msg) || 'Não importou.'; return; }
              arr = nova.slice(); if (!arr.length) arr = ['']; enunL = null; if (est.p.modo === 'COM') carregaEnun(); sel = okI[0].n; toast(okI.length + ' questões importadas' + (r.avisos && r.avisos.length ? ' · ' + r.avisos[0] : '')); voltaCamada(); consulta(); des();
            }).catch(function () { go.disabled = false; go.textContent = 'Importar ' + okI.length + ' questão(ões)'; msg.textContent = 'Sem conexão.'; });
          };
          pv.appendChild(go);
        }
      }
      function define(letra) {
        if (est.p.status === 'ENCERRADA') { toast('Sessão encerrada.'); return; }
        if (est.p.rev.indexOf(sel) >= 0) { toast('Gabarito já revelado aos alunos.'); return; }
        arr[sel - 1] = letra; aviso = 'Q' + sel + ' definida como ' + letra; des(); salva();
      }
      /* ---------- tela 2: aulao (liberar -> projetar -> revelar -> proxima) ---------- */
      function rest() { return est.p.fim - (Date.now() + off); }
      function estadoQ(n) { var p = est.p; if (p.status === 'PAUSADA' && p.qAtiva === n) return 'pausa'; if (p.rev.indexOf(n) >= 0) return 'rev'; if (p.qAtiva === n) return rest() > 0 ? 'live' : 'closed'; return 'idle'; }
      function ctlObj() { return { est: function () { return est; }, off: function () { return off; }, esp: function () { return esp; }, seg: function () { return seg; }, auto: function () { return autoOn; }, setAuto: function (v2) { autoOn = !!v2; try { localStorage.setItem('qzAutoRev', autoOn ? '1' : '0'); } catch (e3) { } }, libera: function (n) { sel = n; liberar(true); }, pausa: pausar, retoma: retomar, revela: function () { sel = est.p.qAtiva || sel; revelar(); } }; }
      function liberar(semProj) {
        var p = est.p; esp = { n: sel, antFim: p.fim, ate: Date.now() + 12000 }; p.qAtiva = sel; p.fim = Date.now() + off + seg * 1000; p.rev = p.rev.filter(function (x) { return x !== sel; }); est.cont = { A: 0, B: 0, C: 0, D: 0, E: 0 }; est.n = 0; brilho = true; des(); if (!semProj && projAuto()) telaProjecao(id, false, { r: est, off: off, esp: esp, ctl: ctlObj() });
        api('quizabrir', { id: id, n: sel, seg: seg }).then(function (r) { if (r && r.ok === false) { esp = null; toast(r.msg || 'Não liberou.'); } consulta(); }).catch(function () { esp = null; toast('Sem conexão.'); consulta(); });
      }
      function pausar() { api('quizpausar', { id: id }).then(function (r) { if (r && r.ok === false && r.msg) toast(r.msg); consulta(); }).catch(function () { toast('Sem conexão.'); }); }
      function retomar() { api('quizretomar', { id: id }).then(function (r) { if (r && r.ok === false && r.msg) toast(r.msg); consulta(); }).catch(function () { toast('Sem conexão.'); }); }
      try { autoOn = localStorage.getItem('qzAutoRev') === '1'; } catch (e1) { }
      function revelar() { var p = est.p; esp = { rev: sel, ate: Date.now() + 12000 }; if (p.rev.indexOf(sel) < 0) p.rev.push(sel); des(); api('quizrevelar', { id: id }).then(function () { consulta(); }).catch(function () { toast('Sem conexão.'); consulta(); }); }
      function desPalco() {
        var p = est.p, enc = p.status === 'ENCERRADA', N = nq(); cabeca();
        if (!enc) { var vg = el('button', { cls: 'qz-volta', txt: '‹ Gabarito' }); vg.onclick = function () { pedeSenha('Voltar ao Gabarito', 'Digite a sua senha para editar o gabarito. Evita alterações acidentais durante o aulão.', 'Entrar', function (senha, fim) { api('quizsenha', { senha: senha }).then(function (r) { if (!r || !r.ok) { fim((r && r.msg) || 'Senha incorreta.'); return; } fim(); v = 'cad'; sel = Math.min(sel, arr.length) || 1; des(); }).catch(function () { fim('Sem conexão.'); }); }); }; caixa.appendChild(vg); }
        var ch = el('div', { cls: 'lista-questoes' });
        for (var n = 1; n <= N; n++) (function (n) { var e = estadoQ(n), b = el('button', { cls: 'q-chip' + (n === sel ? ' active' : '') + ' e-' + e, txt: 'Q' + n }); b.appendChild(el('i', { cls: 'q-dot' })); b.onclick = function () { sel = n; des(); }; ch.appendChild(b); })(n);
        var chG = el('div', { cls: 'group', style: 'padding:10px 12px 8px' }, [ch]); caixa.appendChild(chG);
        if (p.modo === 'COM') { if (enunL === null) carregaEnun(); var te = enunL && enunL[sel - 1]; caixa.appendChild(el('div', { cls: 'qz3-desc', style: 'margin:6px 4px 2px', txt: te && (te.t || te.i) ? 'Modo com enunciado · a questão ' + sel + ' será mostrada na projeção.' : 'Modo com enunciado · a questão ' + sel + ' está sem enunciado (a projeção mostra só as barras).' })); }
        var e0 = estadoQ(sel), barG = null, fq = null; kAnt = e0 + sel;
        var bt = el('button', { cls: 'qz-btn' }); var passos = el('div', { cls: 'qz-passos' });
        function pintaPassos(e) { passos.textContent = ''; [['idle', '1 Liberar'], ['live', '2 Projetar'], ['closed', '3 Revelar'], ['rev', 'Próxima'], ['pausa', 'Em pausa']].forEach(function (x) { passos.appendChild(el('span', { cls: x[0] === e ? 'on' : '', txt: x[1] })); }); }
        function pinta() {
          var e = estadoQ(sel); if (e + sel !== kAnt) { des(); return; }
          bt.className = 'qz-btn ' + e + (brilho ? ' shine' : '');
          if (e === 'idle') bt.textContent = 'Liberar questão ' + sel;
          else if (e === 'live') bt.textContent = '● Ao vivo · ' + qzFmt(rest());
          else if (e === 'pausa') bt.textContent = 'Retomar' + (p.resto ? ' · restam ' + qzFmt(p.resto) : '');
          else if (e === 'closed') { var dec = Date.now() + off - p.fim; bt.textContent = 'Abrir projeção para revelar'; var ck = id + '_' + sel + '_' + p.fim; if (autoOn && dec >= 0 && dec < 120000 && !revAuto[ck]) { revAuto[ck] = 1; revelar(); } }
          else bt.textContent = sel < N ? 'Próxima questão ' + (sel + 1) + ' ›' : 'Encerrar aulão';
          var dot = ch.querySelector('.q-chip.e-live .q-dot'); if (dot) dot.style.setProperty('--p', Math.max(0, Math.min(100, 100 * (1 - rest() / ((p.seg || 60) * 1000)))) + '%');
        }
        function pdfBtn() { var pdb = el('button', { cls: 'btn-submit sec', txt: enc ? 'Gerar PDF (troféu e ata)' : 'Ver o PDF (prévia sem resultado)' }); pdb.onclick = function () { pdb.disabled = true; api('quizresultado', { id: id }).then(function (r) { pdb.disabled = false; if (!r.ok || !r.pdf) { toast(r.msg || 'Atualize o Apps Script para gerar o PDF.'); return; } qzPdfTela(id, r); }).catch(function () { pdb.disabled = false; toast('Sem conexão'); }); }; return pdb; }
        if (enc) { var rs = el('button', { cls: 'btn-submit', txt: 'Ver resultado e ranking' }); rs.onclick = function () { telaProjecao(id, true); }; caixa.appendChild(rs); var vb0 = qz3Venc('Tela da turma vencedora', 'Abrir a tela de premiação para o telão', function () { qzAbreVenc(id, vb0); }); vb0.style.margin = '10px 0'; caixa.appendChild(vb0); caixa.appendChild(pdfBtn()); }
        else {
          { var sg = el('select', { cls: 'pill' }); [30, 60, 90, 120].forEach(function (x) { sg.appendChild(el('option', { value: String(x), txt: x + ' s' })); }); sg.value = String(seg); sg.onchange = function () { seg = Number(sg.value); }; var grT = teGrupo([teRow('Cronômetro', sg)]); caixa.appendChild(grT); if (e0 === 'idle') { var sw = iosSw(projAuto(), function (on) { try { localStorage.setItem('qz_proj_auto', on ? '1' : '0'); } catch (x) { } }); caixa.appendChild(teGrupo([teRow('Projetar ao liberar', sw.box)])); } }
          if (e0 !== 'idle') {
            var nvz = est.n || 0, barras = el('div', { cls: 'qz-hb' });
            ALT.forEach(function (a) { var pc = nvz ? Math.round(100 * est.cont[a] / nvz) : 0; barras.appendChild(el('div', { cls: 'qz-hr' }, [el('span', { cls: 'qz-hn', txt: a }), el('div', { cls: 'qz-ht' }, [el('i', { style: 'width:' + Math.max(2, pc) + '%;background:' + (e0 === 'rev' && est.correta === a ? '#16a34a' : '#3B82F6') })]), el('b', { txt: pc + '%' })])); });
            var rodape = e0 === 'rev' ? (nvz ? Math.round(100 * est.cont[est.correta] / nvz) + '% acertaram · gabarito ' + est.correta : 'Ninguém respondeu') : nvz + ' de ' + est.total + ' responderam';
            barG = el('div', { cls: 'qz-acerto', style: 'text-align:center;padding:12px 0;color:#475569;font-weight:700', txt: e0 === 'rev' ? 'Questão revelada na projeção' : nvz + ' de ' + est.total + ' responderam' }); caixa.appendChild(barG);
          }
          bt.onclick = function () {
            var e = estadoQ(sel);
            if (e === 'idle') { if (projAuto()) qzTelaCheia(); liberar(); } else if (e === 'closed') telaProjecao(id, false, { r: est, off: off, esp: esp, ctl: ctlObj() }); else if (e === 'pausa') retomar();
            else if (e === 'rev') { if (sel < N) { sel++; des(); } else qzSheet('Encerrar o aulão?', 'Os alunos passam a ver o resultado.', 'Encerrar aulão', function () { acao('quizencerrar'); }); }
          };
          caixa.appendChild(bt); pintaPassos(e0); caixa.appendChild(passos);
          var nav = el('div', { cls: 'qz-nav' }), bp = el('button', { txt: '‹ Anterior', 'aria-label': 'Questão anterior' }), bn = el('button', { txt: 'Próxima ›', 'aria-label': 'Próxima questão' }), bz = null;
          bp.disabled = sel <= 1; bn.disabled = sel >= N; bp.onclick = function () { sel--; des(); }; bn.onclick = function () { sel++; des(); };
          nav.setAttribute('style', 'display:grid;grid-template-columns:1fr 1fr;gap:10px'); nav.appendChild(bp); nav.appendChild(bn); caixa.appendChild(nav);
          /* ordem planejada: tempo, revelar, bolinhas das questões, barra ‹ Pausa ›, barras de votos, passos */
          var pend = null, grT0 = typeof grT === 'undefined' ? null : grT;
          var swAu = iosSw(autoOn, function (v2) { autoOn = v2; try { localStorage.setItem('qzAutoRev', v2 ? '1' : '0'); } catch (e2) { } pinta(); });
          var gAu = el('div', null, [teGrupo([el('div', { cls: 'row' }, [el('span', { cls: 'tx' }, [el('b', { txt: 'Revelar sozinho' }), el('small', { txt: 'Desligado: só você revela, no botão. Ligado: revela assim que o tempo zera (você ainda avança manualmente).' })]), swAu.box])])]);
          [grT0, bt, fq, pend, chG, nav, barG, passos, gAu].forEach(function (nd) { if (nd) caixa.appendChild(nd); }); caixa.appendChild(pdfBtn());
          pinta(); brilho = false; tmr = setInterval(pinta, 300);
        }
        var pj = el('button', { cls: 'btn-submit sec', style: 'flex:1;margin:0', txt: 'Abrir projeção' }); pj.onclick = function () { telaProjecao(id, false, { r: est, off: off, esp: esp, ctl: ctlObj() }); };
        var vivo = !enc && p.qAtiva && rest() > 0, est1 = enc ? ['Encerrada', 'qz-st cinza'] : (p.status === 'PAUSADA' ? ['Em pausa', 'qz-st ambar'] : (vivo ? ['Ao vivo', 'qz-st verde'] : (p.qAtiva ? ['Questão encerrada', 'qz-st cinza'] : ['Aguardando liberação', 'qz-st ambar'])));
        var rkb = el('button', { cls: 'btn-submit sec', style: 'flex:1;margin:0', txt: 'Ver ranking' }); rkb.onclick = function () { telaProjecao(id, true); };
        caixa.appendChild(el('div', { cls: 'qz-linha' }, [pj, rkb, el('span', { cls: est1[1], txt: '● ' + est1[0] })]));
      }
      consulta();
    }
    lista();
  }
  /* ================= v50: PDFs do resultado do aulao (troféu para o mural, ata para o diretor) ================= */
  var QZ_AZ = [11, 37, 100], QZ_RY = [10, 59, 210], QZ_VM = [225, 20, 28], QZ_GE = [234, 241, 251];
  function qzImgPng(src) { return new Promise(function (ok) { try { var im = new Image(); im.onload = function () { try { var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); ok({ d: c.toDataURL('image/png'), w: im.naturalWidth, h: im.naturalHeight }); } catch (e) { ok(null); } }; im.onerror = function () { ok(null); }; im.src = src; } catch (e) { ok(null); } }); }
  function qzLogoPng() { return new Promise(function (ok) { try { var im = new Image(); im.onload = function () { try { var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); ok({ d: c.toDataURL('image/png'), w: im.naturalWidth, h: im.naturalHeight }); } catch (e) { ok(null); } }; im.onerror = function () { ok(null); }; im.src = 'icons/logo-cempfb.png'; } catch (e) { ok(null); } }); }
  function qzCorta(t, n) { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '.' : t; }
  function qzDataBR(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
  function qzMed(x) { return Number(x).toFixed(1).replace('.', ','); }
  function qzLogoAdd(doc, logo, x, y, h, centro) { if (!logo) return 0; var w = h * logo.w / logo.h; try { doc.addImage(logo.d, 'PNG', centro ? x - w / 2 : x, y, w, h); } catch (e) { return 0; } return w; }
  function qzTrofeuPdf(J, r, esc, topN, logo) {
    var doc = new J({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true }), W = 297, H = 210, D = esc === 'int' ? r.inteiro : r.sessao, t = D.turmas[0], prev = !(t && t.media > 0);
    doc.setFillColor(QZ_GE[0], QZ_GE[1], QZ_GE[2]); doc.rect(0, 0, W, H, 'F');
    doc.setDrawColor(QZ_AZ[0], QZ_AZ[1], QZ_AZ[2]); doc.setLineWidth(2.4); doc.rect(8, 8, W - 16, H - 16); doc.setDrawColor(QZ_VM[0], QZ_VM[1], QZ_VM[2]); doc.setLineWidth(0.8); doc.rect(12, 12, W - 24, H - 24);
    qzLogoAdd(doc, logo, W / 2, 18, 22, true);
    doc.setTextColor(QZ_VM[0], QZ_VM[1], QZ_VM[2]); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('AULÃO ENEM ' + String(r.data || '').slice(0, 4), W / 2, 53, { align: 'center' });
    doc.setTextColor(QZ_AZ[0], QZ_AZ[1], QZ_AZ[2]); doc.setFontSize(34); doc.text('TURMA VENCEDORA', W / 2, 70, { align: 'center' });
    doc.setTextColor(QZ_RY[0], QZ_RY[1], QZ_RY[2]); doc.setFontSize(86); if (prev) doc.setTextColor(170, 180, 200); doc.text(prev ? 'XXX ADM' : String(t.turma), W / 2, 112, { align: 'center' }); if (prev) { doc.setFontSize(20); doc.setTextColor(QZ_VM[0], QZ_VM[1], QZ_VM[2]); doc.text('PRÉVIA · MODELO SEM RESULTADO', W / 2, 82, { align: 'center' }); }
    doc.setTextColor(QZ_AZ[0], QZ_AZ[1], QZ_AZ[2]); doc.setFont('helvetica', 'normal'); doc.setFontSize(15);
    doc.text(prev ? 'O nome da turma e a média aparecem aqui quando houver respostas' : 'Média de ' + qzMed(t.media) + ' acertos em ' + D.total + ' questões por aluno · ' + (esc === 'int' ? 'todas as disciplinas' : r.area), W / 2, 126, { align: 'center' });
    var y = 140;
    topN = Number(topN) || 0;
    if (topN && D.top.length) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(QZ_VM[0], QZ_VM[1], QZ_VM[2]); doc.text('DESTAQUES DO AULÃO', W / 2, y, { align: 'center' }); y += 7; doc.setFont('helvetica', 'normal'); doc.setTextColor(QZ_AZ[0], QZ_AZ[1], QZ_AZ[2]);
      var lst = D.top.slice(0, topN);
      if (topN <= 3) { doc.setFontSize(13); lst.forEach(function (a, i) { doc.text((i + 1) + 'º  ' + a.nome + ' · ' + a.turma + ' · ' + a.pts + ' acertos', W / 2, y, { align: 'center' }); y += 7; }); }
      else { var half = Math.ceil(lst.length / 2); doc.setFontSize(10.5); lst.forEach(function (a, i) { var col = i < half ? 0 : 1, row = i < half ? i : i - half; doc.text((i + 1) + 'º  ' + qzCorta(a.nome, 26) + ' · ' + a.turma + ' · ' + a.pts, col ? W / 2 + 6 : W / 2 - 6, y + row * 5.6, { align: col ? 'left' : 'right' }); }); y += half * 5.6; }
    }
    doc.setFont('helvetica', 'italic'); doc.setFontSize(12); doc.setTextColor(QZ_AZ[0], QZ_AZ[1], QZ_AZ[2]); doc.text('O que construímos hoje definirá nosso amanhã!', W / 2, 184, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90, 100, 130); doc.text('Centro Educa Mais Padre Fábio Bertagnolli · Balsas, Maranhão · ' + qzDataBR(r.data), W / 2, 192, { align: 'center' });
    return doc;
  }

  /** Troféu · modelo "tela vencedora": fundo azul-marinho, logos CEMPFB + ENEM, troféu e média; complementa o troféu claro (que continua) */
  function qzTrofeuTelaPdf(J, r, esc, topN, im) {
    var doc = new J({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true }), W = 297, H = 210, D = esc === 'int' ? r.inteiro : r.sessao, t = D.turmas[0], prev = !(t && t.media > 0), i, g = function (o) { return new doc.GState({ opacity: o }); };
    var C0 = [16, 62, 150], C1 = [4, 13, 36];
    doc.setFillColor(C1[0], C1[1], C1[2]); doc.rect(0, 0, W, H, 'F');
    for (i = 0; i <= 26; i++) { var f = i / 26, rad = 175 * (1 - f) + 14 * f; doc.setFillColor(Math.round(C1[0] + (C0[0] - C1[0]) * f), Math.round(C1[1] + (C0[1] - C1[1]) * f), Math.round(C1[2] + (C0[2] - C1[2]) * f)); doc.circle(W / 2, 92, rad, 'F'); }
    doc.setFillColor(4, 13, 36); doc.setGState(g(0.55)); doc.rect(0, 0, W, 12, 'F'); doc.rect(0, H - 12, W, 12, 'F'); doc.setGState(g(1));
    var sd = 7; doc.setFillColor(190, 210, 255); doc.setGState(g(0.28)); for (i = 0; i < 70; i++) { sd = (sd * 9301 + 49297) % 233280; var px = 8 + (sd / 233280) * (W - 16); sd = (sd * 9301 + 49297) % 233280; var py = 8 + (sd / 233280) * (H - 16); doc.circle(px, py, i % 5 === 0 ? 0.7 : 0.4, 'F'); } doc.setGState(g(1));
    doc.setDrawColor(255, 255, 255); doc.setGState(g(0.16)); doc.setLineWidth(0.4); doc.roundedRect(8, 8, W - 16, H - 16, 3, 3); doc.setGState(g(1));
    /* cabeçalho */
    doc.setFillColor(255, 255, 255); doc.setGState(g(0.09)); doc.roundedRect(14, 14, W - 28, 21, 4, 4, 'F'); doc.setGState(g(1));
    var wl = qzLogoAdd(doc, im.cempfb, 20, 18, 13);
    doc.setDrawColor(255, 255, 255); doc.setGState(g(0.35)); doc.setLineWidth(0.3); doc.line(20 + wl + 5, 19, 20 + wl + 5, 31); doc.setGState(g(1));
    var ex = 20 + wl + 10, ew = im.enem ? 12.4 * im.enem.w / im.enem.h : 0;
    if (im.enem) { doc.setFillColor(255, 255, 255); doc.roundedRect(ex, 17.5, ew + 6, 14.6, 3, 3, 'F'); qzLogoAdd(doc, im.enem, ex + 3, 18.6, 12.4); }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(255, 255, 255); doc.text('AULÃO ENEM ' + String(r.data || '').slice(0, 4), ex + ew + 11, 26.6);
    var pw = 58; doc.setFillColor(QZ_VM[0], QZ_VM[1], QZ_VM[2]); doc.roundedRect(W - 20 - pw, 19.5, pw, 11.5, 5.75, 5.75, 'F'); doc.setFontSize(11); doc.setTextColor(255, 255, 255); doc.text('TURMA VENCEDORA', W - 20 - pw / 2, 26.9, { align: 'center' });
    if (prev) { doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(255, 214, 90); doc.setDrawColor(255, 214, 90); doc.setLineWidth(0.3); doc.roundedRect(W / 2 - 25, 38.5, 50, 6.4, 3.2, 3.2); doc.text('PRÉVIA · SEM RESULTADO', W / 2, 42.9, { align: 'center' }); }
    /* brilho + troféu */
    doc.setFillColor(255, 214, 90); for (i = 0; i < 4; i++) { doc.setGState(g(0.05)); doc.circle(W / 2, 76, 46 - i * 9, 'F'); } doc.setGState(g(1));
    if (im.trofeu) { var th = 54, tw = th * im.trofeu.w / im.trofeu.h; doc.addImage(im.trofeu.d, 'PNG', W / 2 - tw / 2, 46, tw, th); }
    /* turma */
    doc.setFont('helvetica', 'bold'); doc.setFontSize(78); if (prev) doc.setTextColor(122, 145, 200); else doc.setTextColor(255, 255, 255); doc.text(prev ? 'XXX ADM' : String(t.turma), W / 2, 124, { align: 'center' });
    doc.setFillColor(10, 59, 210); doc.rect(W / 2 - 24, 129.4, 16, 1.6, 'F'); doc.setFillColor(255, 255, 255); doc.rect(W / 2 - 8, 129.4, 16, 1.6, 'F'); doc.setFillColor(QZ_VM[0], QZ_VM[1], QZ_VM[2]); doc.rect(W / 2 + 8, 129.4, 16, 1.6, 'F');
    /* cartão da média */
    doc.setFillColor(255, 255, 255); doc.setGState(g(0.1)); doc.roundedRect(W / 2 - 82, 136, 164, 29, 5, 5, 'F'); doc.setGState(g(1)); doc.setDrawColor(150, 185, 255); doc.setGState(g(0.55)); doc.setLineWidth(0.35); doc.roundedRect(W / 2 - 82, 136, 164, 29, 5, 5); doc.setGState(g(1));
    doc.setFontSize(9); doc.setTextColor(150, 190, 255); doc.text('MÉDIA DA TURMA', W / 2, 143, { align: 'center' });
    doc.setFontSize(21); doc.setTextColor(255, 255, 255); doc.text(prev ? '-- acertos' : qzMed(t.media) + ' acertos', W / 2, 153, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(185, 200, 230);
    doc.text(prev ? 'O nome da turma e a média aparecem aqui quando houver respostas' : 'por aluno, em ' + D.total + ' questões · ' + (esc === 'int' ? 'todas as disciplinas' : r.area), W / 2, 160.5, { align: 'center' });
    var yq = 177; topN = Number(topN) || 0;
    if (topN && D.top.length) {
      var lst = D.top.slice(0, topN);
      if (topN <= 3) { doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(150, 190, 255); doc.text('DESTAQUES DO AULÃO', W / 2, 171.2, { align: 'center' }); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(255, 255, 255); lst.forEach(function (a, k) { doc.text((k + 1) + 'º  ' + a.nome + ' · ' + a.turma + ' · ' + a.pts + ' acertos', W / 2, 176.4 + k * 5, { align: 'center' }); }); yq = 192.5; }
      else { /* duas colunas ao lado do troféu */
        var half = Math.ceil(lst.length / 2);
        [[16, lst.slice(0, half), 0], [W - 16 - 86, lst.slice(half), half]].forEach(function (cl) {
          if (!cl[1].length) return; var x0 = cl[0], h0 = 7 + cl[1].length * 7.6 + 2.5;
          doc.setFillColor(255, 255, 255); doc.setGState(g(0.09)); doc.roundedRect(x0, 50, 86, h0, 4, 4, 'F'); doc.setGState(g(1));
          doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(150, 190, 255); doc.text(cl[2] === 0 ? 'DESTAQUES DO AULÃO' : 'CONTINUAM NO RANKING', x0 + 5, 56.5);
          cl[1].forEach(function (a, k) { var yy = 64 + k * 7.6; doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(255, 214, 90); doc.text((cl[2] + k + 1) + 'º', x0 + 5, yy); doc.setTextColor(255, 255, 255); doc.text(qzCorta(a.nome, 24), x0 + 13, yy); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(185, 200, 230); doc.text(a.turma + ' · ' + a.pts + ' acertos', x0 + 13, yy + 3.6); });
        });
      }
    }
    doc.setFont('helvetica', 'italic'); doc.setFontSize(12); doc.setTextColor(225, 234, 255); doc.text('"O que construímos hoje definirá nosso amanhã!"', W / 2, yq, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(150, 168, 205); doc.text('Centro Educa Mais Padre Fábio Bertagnolli · Balsas, Maranhão · ' + qzDataBR(r.data), W / 2, H - 11.5, { align: 'center' });

    return doc;
  }
  function qzAtaPdf(J, r, esc, logo) {
    var doc = new J({ orientation: 'portrait', unit: 'mm', format: 'a4' }), W = 210, M = 16, y = 0, D = esc === 'int' ? r.inteiro : r.sessao, S = r.stats;
    function cab() {
      doc.setFillColor(QZ_AZ[0], QZ_AZ[1], QZ_AZ[2]); doc.rect(0, 0, W, 30, 'F'); doc.setFillColor(QZ_VM[0], QZ_VM[1], QZ_VM[2]); doc.rect(0, 30, W, 1.6, 'F');
      var tx = M, lw = 0; if (logo) { doc.setFillColor(255, 255, 255); doc.roundedRect(M - 3, 5.5, 58, 19, 2, 2, 'F'); lw = qzLogoAdd(doc, logo, M, 9.2, 11.6); tx = M + 62; }
      doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('CENTRO EDUCA MAIS PADRE FÁBIO BERTAGNOLLI', tx, 14); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.text('Ata do resultado · Aulão ENEM' + (S && !(D.turmas[0] && D.turmas[0].media > 0) ? ' · PRÉVIA SEM RESULTADO' : ''), tx, 20);
    }
    function quebra(n) { if (y + n > 275) { doc.addPage(); cab(); y = 42; } }
    cab(); y = 44;
    doc.setTextColor(QZ_AZ[0], QZ_AZ[1], QZ_AZ[2]); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('Resultado do Aulão ENEM', M, y); y += 6;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(70, 80, 110);
    doc.text((esc === 'int' ? 'Aulão inteiro (' + r.nSess + (r.nSess === 1 ? ' sessão' : ' sessões') + ')' : r.titulo + ' · ' + r.area) + ' · ' + qzDataBR(r.data), M, y); y += 9;
    var ind = [[String(D.part) + ' de ' + S.elegiveis, 'Alunos participaram'], [String(D.resp), 'Respostas'], [D.acertos + (D.resp ? ' (' + Math.round(100 * D.acertos / D.resp) + '%)' : ''), 'Acertos'], [String(D.total), 'Questões no aulão']], cw = (W - 2 * M - 3 * 4) / 4;
    ind.forEach(function (c, i) { var x = M + i * (cw + 4); doc.setFillColor(QZ_GE[0], QZ_GE[1], QZ_GE[2]); doc.roundedRect(x, y, cw, 18, 2, 2, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(QZ_AZ[0], QZ_AZ[1], QZ_AZ[2]); doc.text(c[0], x + cw / 2, y + 8, { align: 'center' }); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(90, 100, 130); doc.text(c[1], x + cw / 2, y + 14, { align: 'center' }); });
    y += 26;
    function sec(t) { quebra(14); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(QZ_VM[0], QZ_VM[1], QZ_VM[2]); doc.text(t, M, y); y += 5; }
    sec('Ranking das turmas');
    var max = Math.max.apply(null, D.turmas.map(function (t) { return t.media; }).concat([0.001])), bw = 74;
    D.turmas.forEach(function (t, i) {
      quebra(8); if (i % 2) { doc.setFillColor(247, 249, 253); doc.rect(M, y - 4.4, W - 2 * M, 7, 'F'); }
      doc.setFont('helvetica', i === 0 && t.media > 0 ? 'bold' : 'normal'); doc.setFontSize(10); doc.setTextColor(20, 30, 60); doc.text(String(i + 1) + 'º', M + 2, y); doc.text(String(t.turma), M + 14, y);
      var w = Math.max(1, bw * t.media / max); doc.setFillColor(i === 0 && t.media > 0 ? QZ_RY[0] : 130, i === 0 && t.media > 0 ? QZ_RY[1] : 150, i === 0 && t.media > 0 ? QZ_RY[2] : 190); doc.rect(M + 40, y - 3.2, w, 3.8, 'F');
      doc.text(qzMed(t.media) + ' / ' + D.total, M + 40 + bw + 4, y); doc.setTextColor(90, 100, 130); doc.setFontSize(8.5); doc.text(t.ele ? t.n + ' de ' + t.ele + ' alunos' : t.n + ' alunos', W - M - 2, y, { align: 'right' }); y += 7;
    });
    y += 5; sec('Top 10 alunos');
    D.top.slice(0, 10).forEach(function (a, i) { quebra(7); if (i % 2) { doc.setFillColor(247, 249, 253); doc.rect(M, y - 4.4, W - 2 * M, 7, 'F'); } doc.setFont('helvetica', i < 3 ? 'bold' : 'normal'); doc.setFontSize(10); doc.setTextColor(20, 30, 60); doc.text(String(i + 1) + 'º', M + 2, y); doc.text(a.nome, M + 14, y); doc.text(String(a.turma), M + 90, y); doc.text(a.pts + (a.pts === 1 ? ' acerto' : ' acertos'), W - M - 2, y, { align: 'right' }); y += 7; });
    if (!D.top.length) { doc.setFontSize(10); doc.setTextColor(90, 100, 130); doc.text('Ainda sem pontuação.', M, y); y += 7; }
    quebra(48); y = Math.max(y + 18, 232);
    doc.setDrawColor(QZ_AZ[0], QZ_AZ[1], QZ_AZ[2]); doc.setLineWidth(0.4); doc.line(M + 10, y, M + 85, y); doc.line(W - M - 85, y, W - M - 10, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(QZ_AZ[0], QZ_AZ[1], QZ_AZ[2]); doc.text('Direção', M + 47.5, y + 5, { align: 'center' }); doc.text('Data: ____ / ____ / ________', W - M - 47.5, y + 5, { align: 'center' });
    doc.setFontSize(8); doc.setTextColor(120, 130, 150); doc.text('Documento interno com nomes de alunos. Guarde com a direção e apague o arquivo depois do uso.', W / 2, 285, { align: 'center' });
    return doc;
  }

  /** Tela da turma vencedora (para o telão na premiação) */
  function qzVencedora(r0, esc, topN) {
    var D = esc === 'int' ? r0.inteiro : r0.sessao, t = D.turmas[0], prev = !(t && t.media > 0), ov = el('div', { cls: 'vc2' });
    if (!document.getElementById('vc2css')) {
      var st = document.createElement('style'); st.id = 'vc2css';
      st.textContent = '.vc2{position:fixed;inset:0;z-index:99990;overflow:auto;color:#fff;background:radial-gradient(circle at 50% 38%,#0f3f96 0,#08224f 45%,#040d24 100%);display:flex;flex-direction:column;align-items:center;padding:18px 22px 20px}'
        + '.vc2::before{content:"";position:absolute;inset:0;background-image:radial-gradient(rgba(190,210,255,.22) 1px,transparent 1.2px),radial-gradient(rgba(190,210,255,.12) 1.5px,transparent 1.8px);background-size:42px 42px,67px 67px;pointer-events:none}'
        + '.vc2>*{position:relative;z-index:2}.vc2-top{width:100%;max-width:1240px;display:flex;align-items:center;gap:14px;padding:10px 16px;border-radius:18px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);flex-wrap:wrap}'
        + '.vc2-top img.c{height:38px;width:auto}.vc2-enem{background:#fff;border-radius:10px;padding:3px 10px;display:flex}.vc2-enem img{height:34px;width:auto}.vc2-ed{font-weight:800;font-size:16px;letter-spacing:.04em}'
        + '.vc2-sp{flex:1}.vc2-pill{background:#E1141C;color:#fff;font-weight:800;font-size:15px;letter-spacing:.08em;padding:9px 22px;border-radius:999px;box-shadow:0 6px 20px rgba(225,20,28,.45)}'
        + '.vc2-b{border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.1);color:#fff;font-weight:700;font-size:14px;padding:9px 16px;border-radius:12px;cursor:pointer;margin:0;width:auto}'
        + '.vc2-main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;width:100%;max-width:900px;padding:10px 0}'
        + '.vc2-tr{position:relative;margin-top:4px;animation:vc2f 3.6s ease-in-out infinite}.vc2-tr::before{content:"";position:absolute;left:50%;top:50%;width:360px;height:360px;transform:translate(-50%,-50%);background:radial-gradient(circle,rgba(255,214,90,.42) 0,rgba(255,214,90,0) 65%);animation:vc2g 3.6s ease-in-out infinite}'
        + '.vc2-tr img{position:relative;height:min(30vh,270px);width:auto;filter:drop-shadow(0 10px 26px rgba(0,0,0,.5))}'
        + '@keyframes vc2f{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}@keyframes vc2g{0%,100%{opacity:.75}50%{opacity:1}}'
        + '.vc2-n{font-size:clamp(54px,11vw,128px);font-weight:900;letter-spacing:-.02em;line-height:1.05;margin:8px 0 2px;background:linear-gradient(135deg,#fff 40%,#bcd4ff);-webkit-background-clip:text;background-clip:text;color:transparent;animation:vc2p .9s cubic-bezier(.2,1.4,.4,1) both}'
        + '@keyframes vc2p{0%{transform:scale(.6);opacity:0}100%{transform:none;opacity:1}}.vc2-n.pv{background:none;color:#7a91c8}'
        + '.vc2-tl{display:flex;height:6px;width:200px;border-radius:3px;overflow:hidden;margin:6px 0 16px}.vc2-tl i{flex:1}'
        + '.vc2-cd{background:rgba(255,255,255,.1);border:1px solid rgba(150,185,255,.5);border-radius:20px;padding:16px 44px;min-width:min(540px,92vw);backdrop-filter:blur(8px)}.vc2-cd small{display:block;color:#9cc0ff;font-weight:800;letter-spacing:.14em;font-size:13px}.vc2-cd b{display:block;font-size:44px;font-weight:900;margin:2px 0}.vc2-cd span{color:#c3d2ee;font-size:14px}'
        + '.vc2-pd{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap;justify-content:center}.vc2-pd span{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:7px 16px;font-weight:700;font-size:15px}'
        + '.vc2-top5{margin-top:14px;max-width:980px}.vc2-top5 small{display:block;color:#9cc0ff;font-weight:800;letter-spacing:.14em;font-size:12px;margin-bottom:8px}.vc2-gl{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.vc2-gl span{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:6px 14px;font-size:14px;font-weight:600}.vc2-gl b{color:#ffd54a;margin-right:2px}.vc2-q{font-style:italic;font-size:19px;color:#e1eaff;margin-top:18px}.vc2-ft{text-align:center;font-size:13px;color:#9aaccc;margin-top:6px}.vc2-bar{display:flex;width:min(500px,80vw);height:4px;border-radius:2px;overflow:hidden;margin:10px auto 0}.vc2-bar i{flex:1}'
        + '.vc2-cf{pointer-events:none;position:absolute!important;top:-24px;width:9px;height:16px;border-radius:2px;opacity:.9;z-index:1!important;animation:vc2c linear infinite}@keyframes vc2c{0%{transform:translateY(0) rotate(0)}100%{transform:translateY(112vh) rotate(720deg)}}'
        + '@media(prefers-reduced-motion:reduce){.vc2-tr,.vc2-tr::before,.vc2-n{animation:none}.vc2-cf{display:none}}';
      document.head.appendChild(st);
    }
    function fecha() { document.removeEventListener('keydown', kd); ov.remove(); }
    function kd(e) { if (e.key === 'Escape') fecha(); }
    document.addEventListener('keydown', kd);
    var cor = ['#E1141C', '#0A3BD2', '#ffffff', '#ffd54a', '#22c55e', '#38bdf8'];
    if (!prev) for (var k = 0; k < 46; k++) { var cf = el('i', { cls: 'vc2-cf' }); cf.style.cssText = 'left:' + (Math.random() * 100).toFixed(1) + '%;background:' + cor[k % cor.length] + ';animation-duration:' + (4 + Math.random() * 4).toFixed(1) + 's;animation-delay:' + (-Math.random() * 6).toFixed(1) + 's;width:' + (6 + Math.random() * 6).toFixed(0) + 'px'; ov.appendChild(cf); }
    var bf = el('button', { cls: 'vc2-b', txt: 'Fechar' }); bf.onclick = fecha; var bs = [bf];
    if (r0.pdf) { var bp = el('button', { cls: 'vc2-b', txt: 'Gerar PDF' }); bp.onclick = function () { qzPdfTela(r0.id || null, r0); }; bs.unshift(bp); }
    ov.appendChild(el('div', { cls: 'vc2-top' }, [el('img', { cls: 'c', src: 'icons/logo-cempfb.png', alt: 'CEMPFB' }), el('span', { cls: 'vc2-enem' }, [el('img', { src: 'icons/logo-enem.png', alt: 'ENEM' })]), el('span', { cls: 'vc2-ed', txt: 'AULÃO ENEM ' + String(r0.data || '').slice(0, 4) }), el('span', { cls: 'vc2-sp' }), el('span', { cls: 'vc2-pill', txt: 'TURMA VENCEDORA' })].concat(bs)));
    var pd = el('div', { cls: 'vc2-pd' }); D.turmas.slice(1, 4).forEach(function (x, i) { if (x.media > 0) pd.appendChild(el('span', { txt: (i + 2) + 'º  ' + x.turma + ' · ' + qzMed(x.media) })); });
    topN = Number(topN) || 0; var tp = null;
    if (topN && D.top && D.top.length) { tp = el('div', { cls: 'vc2-top5' }, [el('small', { txt: 'DESTAQUES DO AULÃO' })]); var gl = el('div', { cls: 'vc2-gl' }); D.top.slice(0, topN).forEach(function (a, i) { gl.appendChild(el('span', {}, [el('b', { txt: (i + 1) + 'º' }), document.createTextNode(' ' + a.nome + ' · ' + a.turma + ' · ' + a.pts)])); }); tp.appendChild(gl); }
    var tl = el('div', { cls: 'vc2-tl' }); ['#0A3BD2', '#fff', '#E1141C'].forEach(function (c) { var q = el('i'); q.style.background = c; tl.appendChild(q); });

    ov.appendChild(el('div', { cls: 'vc2-main' }, [el('div', { cls: 'vc2-tr' }, [el('img', { src: 'icons/trofeu.png', alt: '' })]), el('div', { cls: 'vc2-n' + (prev ? ' pv' : ''), txt: prev ? 'XXX ADM' : String(t.turma) }), tl,
      el('div', { cls: 'vc2-cd' }, [el('small', { txt: prev ? 'PRÉVIA · SEM RESULTADO' : 'MÉDIA DA TURMA' }), el('b', { txt: prev ? '-- acertos' : qzMed(t.media) + ' acertos' }), el('span', { txt: prev ? 'O nome da turma e a média aparecem aqui quando houver respostas' : 'por aluno, em ' + D.total + ' questões · ' + (esc === 'int' ? 'todas as disciplinas' : r0.area) })]), pd, tp || el('span'),
      el('div', { cls: 'vc2-q', txt: '“O que construímos hoje definirá nosso amanhã!”' })]));
    ov.appendChild(el('div', {}, [el('div', { cls: 'vc2-ft', txt: 'Centro Educa Mais Padre Fábio Bertagnolli · Balsas, Maranhão · ' + qzDataBR(r0.data) })]));
    document.body.appendChild(ov);
  }
  function qzPdfTela(id, r0) {
    var sh = janelaCheia('Gerar PDF do resultado'), cx = el('div', { cls: 'ter-wrap' }); sh.classList.add('ter-sheet'); sh.appendChild(cx);
    cx.appendChild(iosTop('Gerar PDF do resultado', voltaCamada));
    var esc = r0.nSess > 1 ? 'int' : 'ses', sw = el('div', { cls: 'segmented' }), bt = el('button', { cls: 'btn-submit', txt: 'Gerar PDFs' }), msg = el('div', { cls: 'msg' }), mur = el('div');
    var swT = iosSw(true, function () { }), swA = iosSw(true, function () { }), swV = iosSw(true, function () { }), topN = 0;
    [['int', 'Aulão inteiro'], ['ses', 'Só esta sessão']].forEach(function (a) { var b = el('button', { cls: a[0] === esc ? 'active' : '', txt: a[1] }); b.onclick = function () { esc = a[0]; Array.prototype.forEach.call(sw.children, function (c) { c.classList.remove('active'); }); b.classList.add('active'); desMural(); }; sw.appendChild(b); });
    cx.appendChild(sw);
    function dono() { return (esc === 'int' ? r0.inteiro : r0.sessao).turmas[0]; }
    cx.appendChild(teSec('Documentos'));
    cx.appendChild(teGrupo([el('div', { cls: 'row' }, [el('span', { cls: 'tx' }, [el('b', { txt: 'Troféu da turma' }), el('small', { txt: 'Para o mural · A4 deitado · fundo claro' })]), swT.box]), el('div', { cls: 'row' }, [el('span', { cls: 'tx' }, [el('b', { txt: 'Troféu · tela vencedora' }), el('small', { txt: 'Modelo escuro com logos CEMPFB e ENEM · A4 deitado' })]), swV.box]), el('div', { cls: 'row' }, [el('span', { cls: 'tx' }, [el('b', { txt: 'Ata do resultado' }), el('small', { txt: 'Para o diretor assinar · A4 em pé' })]), swA.box])]));
    cx.appendChild(teSec('Destaques dos alunos no troféu')); cx.appendChild(teGrupo([el('div', { style: 'padding:12px 14px' }, [qz3SegX([[0, 'Nenhum'], [3, 'Top 3'], [5, 'Top 5'], [10, 'Top 10']], 0, function (v) { topN = v; }), el('small', { cls: 'qz3-desc', txt: 'Top 5 e Top 10 aparecem em duas colunas, ao lado do troféu. Mostram nomes: use só se a gestão autorizar.' })])]));
    cx.appendChild(el('div', { style: 'margin:12px 0 4px' }, [qz3Venc('Ver a tela da turma vencedora', 'Para projetar no telão na hora da premiação', function () { qzVencedora(r0, esc, topN); })]));
    cx.appendChild(bt); cx.appendChild(msg);
    cx.appendChild(mur);
    function desMural() {
      qz3Css(); mur.textContent = ''; var t = dono(), ok = t && t.media > 0, card = el('div', { cls: 'qz3-div' }, [el('div', { cls: 'hd', txt: 'DIVULGAÇÃO' })]);
      if (!ok) {
        card.appendChild(el('div', { cls: 'qz3-lin bloq' }, [el('div', { cls: 'mi' }, [el('strong', { txt: 'Publicar no mural' }), el('small', { txt: 'Libera quando houver uma turma vencedora' })]), el('span', { cls: 'qz3-bd', txt: 'Aguardando' })]));
      } else {
        card.appendChild(el('div', { cls: 'qz3-pv' }, [el('img', { src: 'icons/trofeu.png', alt: '' }), el('div', {}, [el('small', { txt: 'Turma vencedora' }), el('b', { txt: t.turma }), el('small', { txt: 'Média ' + qzMed(t.media) + ' acertos por aluno' })])]));
        var b2 = el('button', { cls: 'qz3-btn', type: 'button', txt: 'Publicar' }); b2.onclick = function () { publica('TURMA', b2); };
        card.appendChild(el('div', { cls: 'qz3-lin' }, [el('div', { cls: 'mi' }, [el('strong', { txt: 'Mural da turma ' + t.turma }), el('small', { txt: 'Parabéns só para a turma vencedora, com o PDF do troféu' })]), b2]));
        if (r0.gestao) { var b1 = el('button', { cls: 'qz3-btn', type: 'button', txt: 'Publicar' }); b1.onclick = function () { publica('ESCOLA', b1); }; card.appendChild(el('div', { cls: 'qz3-lin' }, [el('div', { cls: 'mi' }, [el('strong', { txt: 'Mural da Escola' }), el('small', { txt: 'Todos os alunos e professores veem · só a gestão' })]), b1])); }
      }
      var bt3 = el('button', { cls: 'qz3-btn sec', type: 'button', txt: 'Testar' }); bt3.onclick = function () { publica('TURMA', bt3, true); };
      if (r0.gestao || true) card.appendChild(el('div', { cls: 'qz3-lin' }, [el('div', { cls: 'mi' }, [el('strong', { txt: 'Testar a publicação' }), el('small', { txt: 'Fase de teste · publica um card [TESTE] que só você vê, mesmo sem resultado' })]), bt3]));
      mur.appendChild(card); mur.appendChild(el('div', { cls: 'ter-nota', txt: 'O card traz a turma, a média e o PDF do troféu, sem nome de aluno. Fica 30 dias no mural.' }));
    }
    function publica(dest, b, teste) {
      b.disabled = true; var t = dono();
      /* anexa o Troféu (tela vencedora), sem nomes de alunos; se não der para gerar, publica só o texto */
      Promise.all([DocGen.lib(), qzLogoPng(), qzImgPng('icons/logo-enem.png'), qzImgPng('icons/trofeu.png')]).then(function (rs) {
        try { var d = qzTrofeuTelaPdf(window.jspdf.jsPDF, r0, esc, 0, { cempfb: rs[1], enem: rs[2], trofeu: rs[3] }).output('datauristring'); return d.split(',')[1] || ''; } catch (e) { return ''; }
      }).catch(function () { return ''; }).then(function (b64) {
        var q = { id: id, destino: dest }; if (teste) q.teste = true; if (b64) { q.dados = b64; }
        return api('quizmural', q);
      }).then(function (r) { b.disabled = false; toast(r.ok ? (teste ? 'Card de teste publicado: só você vê no Mural' : (r.anexo ? 'Publicado no mural com o PDF do troféu' : 'Publicado no mural')) : (r.msg || 'Não publicou')); }).catch(function () { b.disabled = false; toast('Sem conexão'); });
    }
    bt.onclick = function () {
      var t = dono() || { turma: 'previa' }; if (!swT.input.checked && !swA.input.checked && !swV.input.checked) { msg.textContent = 'Marque pelo menos um documento.'; return; }
      msg.textContent = ''; bt.disabled = true; bt.textContent = 'Gerando…';
      Promise.all([DocGen.lib(), qzLogoPng(), qzImgPng('icons/logo-enem.png'), qzImgPng('icons/trofeu.png')]).then(function (rs) {
        var J = window.jspdf.jsPDF, nome = String(t.turma).replace(/[^\w]+/g, '_'), dl = 0;
        if (swT.input.checked) { baixar(qzTrofeuPdf(J, r0, esc, topN, rs[1]).output('blob'), 'Trofeu_Aulao_ENEM_' + nome + '.pdf'); dl++; }
        if (swV.input.checked) setTimeout(function () { baixar(qzTrofeuTelaPdf(J, r0, esc, topN, { cempfb: rs[1], enem: rs[2], trofeu: rs[3] }).output('blob'), 'Trofeu_Tela_Vencedora_' + nome + '.pdf'); }, 400 * dl++);
        if (swA.input.checked) setTimeout(function () { baixar(qzAtaPdf(J, r0, esc, rs[1]).output('blob'), 'Ata_Aulao_ENEM.pdf'); }, 400 * dl);
        bt.disabled = false; bt.textContent = 'Gerar PDFs'; toast(t.media > 0 ? 'PDF salvo em Downloads' : 'Prévia salva em Downloads (sem resultado)');
      }).catch(function () { bt.disabled = false; bt.textContent = 'Gerar PDFs'; msg.textContent = 'Não foi possível gerar. Tente de novo.'; });
    };
    desMural();
  }
  /** folha iOS que pede a senha (PIN) de quem esta logado; fn(senha, fim) chama fim(msgErro) ou fim() quando deu certo */
  function pedeSenha(titulo, msg, okTxt, fn) {
    var ov = el('div', { cls: 'as-ov' }), fe = function () { ov.remove(); };
    var inp = el('input', { type: 'password', cls: 'field-full qz-senha', placeholder: 'Sua senha (PIN)', autocomplete: 'current-password' }), er = el('div', { cls: 'msg qz-senha-er' });
    var ok = el('button', { cls: 'as-ok', txt: okTxt }), no = el('button', { cls: 'as-no', txt: 'Cancelar' });
    ok.onclick = function () { if (!inp.value) { er.textContent = 'Digite sua senha.'; return; } ok.disabled = true; er.textContent = ''; fn(inp.value, function (m) { ok.disabled = false; if (m) { er.textContent = m; inp.value = ''; inp.focus(); } else fe(); }); };
    inp.onkeydown = function (e) { if (e.key === 'Enter') ok.onclick(); }; no.onclick = fe; ov.onclick = function (e) { if (e.target === ov) fe(); };
    ov.appendChild(el('div', { cls: 'as-box' }, [el('div', { cls: 'as-card' }, [el('div', { cls: 'as-t' }, [el('b', { txt: titulo }), el('small', { txt: msg })]), el('div', { cls: 'qz-senha-bx' }, [inp, er]), ok]), no]));
    document.body.appendChild(ov); setTimeout(function () { try { inp.focus(); } catch (x) { } }, 50);
  }
  /** barra de aviso com Desfazer (acao destrutiva sem confirmacao previa) */
  function qzTelaCheia() { try { if (window.innerWidth >= 900 && !document.fullscreenElement && document.documentElement.requestFullscreen) { var pr = document.documentElement.requestFullscreen(); if (pr && pr.catch) pr.catch(function () { }); } } catch (x) { } }
  function projAuto() { try { return localStorage.getItem('qz_proj_auto') !== '0'; } catch (x) { return true; } }
  /** questão em andamento: a ao vivo/encerrada sem revelar, senão a primeira ainda não revelada */
  function qzAtual(p) { var N = p.nq || 1, a = p.qAtiva; if (a && p.rev.indexOf(a) < 0) return a; for (var n = (a || 0) + 1; n <= N; n++) if (p.rev.indexOf(n) < 0) return n; for (var m = 1; m <= N; m++) if (p.rev.indexOf(m) < 0) return m; return N; }
  function qzDesfazer(msg, fn) {
    var old = document.querySelector('.qz-undo'); if (old) old.remove();
    var b = el('button', { txt: 'Desfazer' }), bar = el('div', { cls: 'qz-undo' }, [el('span', { txt: msg }), b]), t = setTimeout(function () { bar.remove(); }, 5000);
    b.onclick = function () { clearTimeout(t); bar.remove(); fn(); }; document.body.appendChild(bar);
  }
  /** mantem a tela do celular/notebook acesa durante o aulao */
  function qzWake(vivo) {
    var l = null; function pede() { try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (x) { l = x; }).catch(function () { }); } catch (e) { } }
    pede(); var iv = setInterval(function () { if (!vivo()) { clearInterval(iv); try { if (l) l.release(); } catch (e) { } } else if (!l || l.released) pede(); }, 5000);
  }
  /** folha de acao no estilo iOS (confirmacao rapida) */
  function qzSheet(titulo, msg, okTxt, fn, azul) {
    var ov = el('div', { cls: 'as-ov' }), fe = function () { ov.remove(); };
    var ok = el('button', { cls: 'as-ok' + (azul ? ' az' : ''), txt: okTxt }), no = el('button', { cls: 'as-no', txt: 'Cancelar' });
    ok.onclick = function () { fe(); fn(); }; no.onclick = fe; ov.onclick = function (e) { if (e.target === ov) fe(); };
    ov.appendChild(el('div', { cls: 'as-box' }, [el('div', { cls: 'as-card' }, [el('div', { cls: 'as-t' }, [el('b', { txt: titulo }), el('small', { txt: msg })]), ok]), no]));
    document.body.appendChild(ov);
  }
  /** projecao no data show: acompanha sozinha o que o professor faz (pronta, ao vivo, tempo encerrado, gabarito, ranking). So em computador tem tela cheia. */
  /** v46: resposta do servidor mais antiga que a acao que o professor acabou de fazer (liberar/revelar ainda gravando) e ignorada por ate 12 s */
  function qzVelho(esp, r) {
    if (!esp || !r || !r.p || Date.now() > esp.ate) return false;
    if (esp.n && !(r.p.qAtiva === esp.n && r.p.fim > esp.antFim)) return true;
    if (esp.rev && r.p.rev.indexOf(esp.rev) < 0) return true;
    return false;
  }
  function telaProjecao(id, resultado, est0) {
    qz3Css();
    var sh = janelaCheia('Projeção'), wrap = el('div', { cls: 'qz-proj' }); sh.appendChild(wrap); document.body.classList.add('proj'); qzWake(function () { return document.body.contains(wrap); });
    var offOk = !!est0, animKey = '', animAte = 0, lastRes = null, pol = null, modo = resultado ? 'res' : 'ao', auto = !resultado, aba = 'ses', off = est0 ? est0.off : 0, last = est0 ? est0.r : null, desk = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;
    function fs() { try { if (document.fullscreenElement) { document.exitFullscreen(); } else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen(); } catch (x) { } }
    function live() { return document.body.contains(wrap); }
    function espAtual() { return est0 ? (est0.ctl ? est0.ctl.esp() : est0.esp) : null; }
    var mainFn = null, pick = 0, vis = {};
    function qEst(r, n) { var p = r.p; if (p.status === 'PAUSADA' && p.qAtiva === n) return 'pausa'; if (p.rev.indexOf(n) >= 0) return 'rev'; if (p.qAtiva === n) return (p.fim - (Date.now() + off)) > 0 ? 'live' : 'closed'; return 'idle'; }
    function toque(b, fn) { var t = 0; b.addEventListener('pointerdown', function (ev) { t = Date.now(); ev.preventDefault(); fn(); }); b.addEventListener('click', function () { if (Date.now() - t > 800) fn(); }); }
    function apos() { var c = est0.ctl; last = c.est() || last; off = c.off(); desAo(); clearTimeout(pol); pol = setTimeout(tick, 450); }
    /* controles do professor dentro da projeção: Revelar/Liberar/Próxima, bolinhas das questões e Pausa */
    function faixaCtl(r) {
      var c = est0 && est0.ctl; mainFn = null; if (!c || r.p.status === 'ENCERRADA') return null;
      var p = r.p, N = p.nq || 0, a = p.qAtiva || 0, e = a ? qEst(r, a) : 'idle', prox = 0, n;
      if (pick && qEst(r, pick) === 'idle') prox = pick; else pick = 0;
      for (n = a + 1; n <= N && !prox; n++) if (qEst(r, n) === 'idle') prox = n; for (n = 1; n <= N && !prox; n++) if (qEst(r, n) === 'idle') prox = n;
      var main = el('button', { cls: 'btn-submit qz-cm' }), fn;
      if (e === 'live') { main.textContent = 'Revelar agora'; fn = function () { c.revela(); apos(); }; }
      else if (e === 'closed') { main.textContent = 'Revelar resposta'; fn = function () { c.revela(); apos(); }; }
      else if (e === 'pausa') { main.textContent = 'Retomar'; fn = function () { c.retoma(); clearTimeout(pol); pol = setTimeout(tick, 350); }; }
      else if (prox) { main.textContent = (e === 'rev' ? 'Próxima questão ' + prox + ' ›' : 'Liberar questão ' + prox) + ' · ' + c.seg() + ' s'; fn = function () { qzTelaCheia(); c.libera(prox); apos(); }; }
      else { main.textContent = 'Ver ranking'; fn = function () { auto = false; modo = 'res'; tick(); }; }
      mainFn = fn;
      main.setAttribute('style', 'display:block;width:auto;min-width:230px;align-self:center;background:#fff;color:#0b1f33;font-size:19px;font-weight:800;padding:13px 28px;margin:0;border:0;border-radius:12px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.35)');
      toque(main, fn); var box = el('div', { cls: 'qz-ctl', style: 'display:flex;flex-direction:column;align-items:center;gap:16px;margin:12px auto 8px;max-width:760px;width:100%' + (a && p.rev.indexOf(a) >= 0 ? ';position:sticky;bottom:0;background:rgba(8,33,59,.94);border-radius:16px;padding:12px 0 8px;z-index:3' : '') }, [main]), ds = el('div', { cls: 'qz-cds', style: 'display:flex;gap:8px;justify-content:center;flex-wrap:wrap' });
      for (n = 1; n <= N; n++) (function (n) {
        var st = qEst(r, n), big = N <= 12, cor = st === 'rev' ? 'background:#16a34a;border:1px solid #22c55e;color:#fff' : (st === 'closed' || st === 'pausa' ? 'background:#f59e0b;border:1px solid #fbbf24;color:#1c1400' : (st === 'live' ? 'background:linear-gradient(90deg,#0a5cb8 ' + Math.max(0, Math.min(100, 100 * (1 - (p.fim - (Date.now() + off)) / ((p.seg || 60) * 1000)))) + '%,rgba(255,255,255,.14) 0);border:2px solid #fff;color:#fff' : 'background:rgba(255,255,255,' + (n === prox ? '.26' : '.1') + ');border:1px solid rgba(255,255,255,.28);color:#fff'));
        var d = el('button', { cls: 'qz-cd ' + st + (n === a ? ' cur' : ''), txt: (st === 'rev' ? '\u2713 ' : '') + 'Q' + n, style: 'min-width:' + (big ? 66 : 52) + 'px;height:' + (big ? 40 : 34) + 'px;padding:0 ' + (big ? 16 : 10) + 'px;border-radius:999px;font-size:' + (big ? 17 : 14) + 'px;font-weight:700;cursor:' + (st === 'idle' ? 'pointer' : 'default') + ';width:auto;flex:0 0 auto;display:inline-block;' + cor });
        if (st === 'idle') toque(d, function () { pick = n; desAo(); }); ds.appendChild(d);
      })(n);
      box.appendChild(ds);
      if (e !== 'pausa') { var pz = el('button', { cls: 'qz-cp', txt: '\u2016 Pausa', style: 'display:block;width:auto;min-width:130px;background:rgba(255,255,255,.12);color:#fff;font-size:16px;font-weight:700;padding:10px 24px;margin:0;border:1px solid rgba(255,255,255,.25);border-radius:12px;cursor:pointer' }); toque(pz, function () { c.pausa(); clearTimeout(pol); pol = setTimeout(tick, 350); }); box.appendChild(pz); }
      return box;
    }
    document.addEventListener('keydown', function kd(ev) { if (!live()) { document.removeEventListener('keydown', kd); return; } if (modo !== 'ao' || !est0 || !est0.ctl || ev.target !== document.body) return; if ((ev.key === ' ' || ev.key === 'Enter') && mainFn) { ev.preventDefault(); mainFn(); } else if ((ev.key === 'p' || ev.key === 'P') && last && last.p.status !== 'PAUSADA') { est0.ctl.pausa(); clearTimeout(pol); pol = setTimeout(tick, 350); } });

    function pjCss() {
      if (document.getElementById('pj2css')) return; var st = document.createElement('style'); st.id = 'pj2css';
      st.textContent = '.qz-proj.pj2on{background:radial-gradient(circle at 50% 30%,#0b4a86 0,#08213b 55%,#050f1c 100%);position:relative;padding-bottom:40px;min-height:calc(100vh - 110px)}'
        + '.qz-proj.pj2on::after{content:"";position:absolute;left:16px;bottom:14px;width:260px;height:6px;border-radius:3px;background:linear-gradient(90deg,#0A3BD2 0 20%,#22b8e0 20% 40%,#facc15 40% 60%,#22c55e 60% 80%,#ef4444 80% 100%)}'
        + '.pj2-top{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:16px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);flex-wrap:wrap}.pj2-sp{flex:1}'
        + '.pj2-btn{border:1px solid rgba(255,255,255,.26);background:rgba(255,255,255,.1);color:#fff;font-weight:700;font-size:14px;padding:9px 14px;border-radius:10px;cursor:pointer;width:auto;margin:0}'
        + '.pj2-zerar{border-color:rgba(239,68,68,.55);background:rgba(220,38,38,.22);color:#fecaca}'
        + '.pj2-logo{height:34px;width:auto}.pj2-tit{font-weight:700;font-size:19px}.pj2-pill{border:1px solid rgba(255,255,255,.32);border-radius:999px;padding:4px 10px;font-size:11px;letter-spacing:.07em;color:#cbd5e1}'
        + '.pj2-corpo{display:grid;grid-template-columns:minmax(240px,1fr) 2fr;gap:24px;align-items:center;margin-top:26px}@media(max-width:820px){.pj2-corpo{grid-template-columns:1fr}}'
        + '.pj2on .qz-qn{margin-top:22px}.pj2-q{font-size:38px;font-weight:800}.pj2-t{font-size:92px;font-weight:900;line-height:1.02;color:#facc15}.pj2-t.verm{color:#ef4444;text-shadow:0 0 26px rgba(239,68,68,.6)}.pj2-t.fim{font-size:44px}'
        + '.pj2-bar{height:6px;border-radius:4px;background:rgba(255,255,255,.18);margin:10px 0 14px;width:230px;max-width:100%}.pj2-bar i{display:block;height:100%;border-radius:4px;background:currentColor}'
        + '.pj2-resp{margin:26px auto 0;max-width:340px;text-align:center;padding:18px;border-radius:18px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16)}.pj2-resp b{display:block;font-size:42px;font-weight:800}.pj2-resp span{color:#cbd5e1;font-size:17px}'
        + '.pj2-zov{position:fixed;inset:0;background:rgba(3,10,20,.72);display:flex;align-items:center;justify-content:center;z-index:99999;padding:16px}.pj2-zc{background:#fff;color:#111827;border-radius:22px;max-width:440px;width:100%;padding:26px 24px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.5)}'
        + '.pj2-zi{width:58px;height:58px;border-radius:16px;background:#fee2e2;color:#dc2626;font-size:30px;font-weight:900;display:flex;align-items:center;justify-content:center;margin:0 auto 12px}.pj2-zc h3{margin:0 0 6px;font-size:24px}.pj2-zc p{margin:0 0 14px;color:#4b5563;font-size:14px;line-height:1.4}'
        + '.pj2-zf{display:flex;align-items:center;border:1px solid #d1d5db;background:#f3f4f6;border-radius:12px;padding:0 6px 0 14px}.pj2-zf input{flex:1;border:0;background:transparent;font-size:19px;font-weight:700;padding:13px 0;outline:none;width:100%;margin:0}.pj2-zf button{border:0;background:none;color:#475569;font-weight:700;padding:10px;cursor:pointer;width:auto;margin:0}'
        + '.pj2-zm{color:#b91c1c;font-size:13px;min-height:18px;margin:8px 0 2px;font-weight:600}.pj2-zb{display:flex;gap:10px;margin-top:10px}.pj2-zb button{flex:1;border:0;border-radius:12px;padding:14px;font-size:16px;font-weight:800;cursor:pointer;margin:0;width:auto}.pj2-zb .nao{background:#e5e7eb;color:#111827}.pj2-zb .sim{background:#dc2626;color:#fff}';
      document.head.appendChild(st);
    }
    pjCss();
    var autoDone = {};
    function zerarModal() {
      var ov = el('div', { cls: 'pj2-zov' }), inp = el('input', { type: 'password', placeholder: 'Sua senha', autocomplete: 'current-password' }), msg = el('div', { cls: 'pj2-zm' }), ver = el('button', { type: 'button', txt: 'Ver' });
      ver.onclick = function () { inp.type = inp.type === 'password' ? 'text' : 'password'; ver.textContent = inp.type === 'password' ? 'Ver' : 'Ocultar'; };
      var no = el('button', { cls: 'nao', txt: 'Cancelar' }), ok = el('button', { cls: 'sim', txt: 'Confirmar e zerar' });
      no.onclick = function () { ov.remove(); };
      ok.onclick = function () {
        if (!inp.value) { msg.textContent = 'Digite sua senha.'; return; } ok.disabled = true; ok.textContent = 'Zerando…'; msg.textContent = '';
        api('quizzerar', { id: id, senha: inp.value }).then(function (r) { ok.disabled = false; ok.textContent = 'Confirmar e zerar'; if (!r || !r.ok) { msg.textContent = (r && r.msg) || 'Não foi possível zerar.'; return; } ov.remove(); toast('Resultados zerados. A sessão voltou ao início.'); vis = {}; autoDone = {}; clearTimeout(pol); tick(); if (est0 && est0.ctl && est0.ctl.refresca) est0.ctl.refresca(); }).catch(function () { ok.disabled = false; ok.textContent = 'Confirmar e zerar'; msg.textContent = 'Sem conexão.'; });
      };
      ov.appendChild(el('div', { cls: 'pj2-zc' }, [el('div', { cls: 'pj2-zi', txt: '!' }), el('h3', { txt: 'Zerar resultados?' }), el('p', { txt: 'Ação restrita ao criador do projeto. Apaga as respostas desta sessão e volta ao início; o gabarito é mantido. Digite a sua senha para confirmar.' }), el('div', { cls: 'pj2-zf' }, [inp, ver]), msg, el('div', { cls: 'pj2-zb' }, [no, ok])]));
      ov.onclick = function (e) { if (e.target === ov) ov.remove(); }; document.body.appendChild(ov); setTimeout(function () { inp.focus(); }, 50);
    }
    function cabecaAo(r) {
      var p = r.p, b0 = el('button', { cls: 'pj2-btn', txt: '← Voltar ao controle' }); toque(b0, function () { voltaCamada(); });
      var rk = el('button', { cls: 'pj2-btn', txt: 'Ver ranking' }); toque(rk, function () { auto = false; modo = 'res'; tick(); });
      var bs = [rk]; if (desk) { var f = el('button', { cls: 'pj2-btn', txt: document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia' }); toque(f, fs); bs.push(f); }
      if (r.dono) { var z = el('button', { cls: 'pj2-btn pj2-zerar', txt: 'Zerar' }); toque(z, zerarModal); bs.push(z); }
      return el('div', { cls: 'pj2-top' }, [b0, el('img', { cls: 'pj2-logo', src: 'icons/logo-cempfb.png', alt: 'CEMPFB' }), el('img', { cls: 'pj2-logo', src: ENM_IMG, alt: 'ENEM', style: 'height:30px;border-radius:5px' }), el('span', { cls: 'pj2-tit', txt: p.qAtiva ? 'Questão ' + p.qAtiva : 'Aulão ENEM' }), el('span', { cls: 'pj2-pill', txt: p.status === 'PAUSADA' ? 'PAUSADO' : (p.status === 'ENCERRADA' ? 'ENCERRADO' : 'AULÃO AO VIVO') }), el('span', { cls: 'pj2-sp' })].concat(bs));
    }
    function cabeca(tit) {
      var v = el('button', { cls: 'qz-fs', txt: modo === 'res' ? 'Voltar ao vivo' : 'Ver ranking' }); v.onclick = function () { auto = false; modo = modo === 'res' ? 'ao' : 'res'; tick(); };
      var bs = [v]; if (modo === 'res' && lastRes && lastRes.ok && lastRes.pdf) { var bpdf = el('button', { cls: 'qz-fs', txt: 'Gerar PDF' }); bpdf.onclick = function () { qzPdfTela(id, lastRes); }; bs.push(bpdf); }
      if (modo === 'res' && lastRes && lastRes.ok && lastRes.sessao) { var bvc = el('button', { cls: 'qz-fs', txt: 'Turma vencedora' }); bvc.onclick = function () { qzVencedora(lastRes, lastRes.nSess > 1 ? 'int' : 'ses'); }; bs.push(bvc); }
      if (desk) { var f = el('button', { cls: 'qz-fs', txt: document.fullscreenElement ? 'Sair da tela cheia' : '⛶ Tela cheia' }); f.onclick = fs; bs.push(f); }
      return el('div', { cls: 'qz-pt' }, [el('b', { txt: tit }), el('span', {}, bs)]);
    }
    /** enunciado na projeção (modo "com enunciado"): só texto e imagem https; fonte ajustada ao tamanho do texto */
    function enunEl(e, comp) {
      if (!e || !(e.t || e.i)) return null; var k = [], n = String(e.t || '').length, fs = comp ? (n > 600 ? 17 : 20) : (n > 900 ? 20 : (n > 500 ? 24 : 30));
      if (e.t) { var t = el('div', { cls: 'pj3-t', txt: e.t }); t.style.fontSize = fs + 'px'; k.push(t); }
      if (e.i && /^https:\/\//i.test(e.i)) { var im = el('img', { cls: 'pj3-i', src: e.i, alt: '', referrerPolicy: 'no-referrer' }); im.onerror = function () { im.style.display = 'none'; }; if (comp) im.style.maxHeight = '22vh'; k.push(im); }
      return el('div', { cls: 'pj3-en' }, k);
    }
    function medalha(i) { return el('i', { cls: 'qz-md m' + (i < 3 ? i + 1 : 0), txt: String(i + 1) }); }
    function indic(D, S, G) {
      var pa = D.resp ? Math.round(100 * D.acertos / D.resp) : 0;
      var it = G ? [[G.encerradas + ' de ' + G.sessoes, 'Sessões encerradas'], [G.nrev + ' de ' + G.nq, 'Questões reveladas']] : [[S.nrev + ' de ' + S.nq, 'Questões reveladas']];
      it = it.concat([[String(D.resp), 'Respostas gravadas'], [D.part + ' de ' + S.elegiveis, 'Alunos participaram'], [D.acertos + ' (' + pa + '%)', 'Acertos']]);
      return el('div', { cls: 'qz-ind' }, it.map(function (x) { return el('div', {}, [el('b', { txt: x[0] }), el('small', { txt: x[1] })]); }));
    }
    function motivo(D, S, G) {
      if (D.resp) return ''; if (G) return 'Nenhuma resposta gravada nas sessões deste dia ainda.'; if (S.status !== 'ENCERRADA' && !S.nrev) return 'Nenhuma resposta gravada ainda. Os votos entram aqui quando cada questão termina.';
      return D.part ? '' : 'Ninguém respondeu ainda.';
    }
    function res() {
      api('quizresultado', { id: id }).then(function (r) {
        if (!live() || modo !== 'res') return; lastRes = r; var sig1 = aba + '|' + JSON.stringify(r); if (wrap.__rs === sig1 && wrap.children.length) { clearTimeout(pol); pol = setTimeout(function () { if (live() && modo === 'res') res(); }, 5000); return; } wrap.__rs = sig1; wrap.textContent = ''; wrap.appendChild(cabeca(r.ok ? r.titulo + ' · resultado' : 'Resultado'));
        if (!r.ok) { wrap.appendChild(el('div', { cls: 'qz-vazio', txt: r.msg || 'Sem resultado.' })); return; }
        var sg = el('div', { cls: 'qz-seg2' }); [['ses', 'Sessão atual'], ['ger', 'Ranking geral']].forEach(function (a) { var b = el('button', { cls: aba === a[0] ? 'on' : '', txt: a[1] }); b.onclick = function () { aba = a[0]; res(); }; sg.appendChild(b); }); wrap.appendChild(sg);
        var Dw = aba === 'ses' ? r.sessao : (r.inteiro || r.sessao), w0 = Dw.turmas && Dw.turmas[0];
        wrap.appendChild(qz3Venc('Tela da turma vencedora', w0 && w0.media > 0 ? w0.turma + ' · média ' + qzMed(w0.media) + ' · toque para abrir a premiação' : 'Ainda sem resultado · toque para ver o modelo', function () { qzVencedora(r, aba === 'ger' ? 'int' : 'ses', 0); }, true));
        var D = aba === 'ses' ? r.sessao : (r.inteiro || r.sessao), S = r.stats, G = aba === 'ger' ? S.geral : null;
        wrap.appendChild(indic(D, S, G)); var mt = motivo(D, S, G); if (mt) wrap.appendChild(el('div', { cls: 'qz-motivo', txt: mt }));
        wrap.appendChild(el('div', { cls: 'qz-box tur' }, [el('div', { cls: 'qz-sec', txt: (aba === 'ses' ? 'Turmas · ' + r.area : 'Turmas · aulão inteiro (' + r.nSess + ' sess.)') }), qzBarrasTurma(D.turmas, D.total, true)]));
        var t5 = el('div', { cls: 'qz-top' }); if (!D.top.length) t5.appendChild(el('div', { cls: 'qz-t5' }, [el('span', { txt: '—' }), el('em', { txt: 'sem pontuação ainda' })]));
        D.top.slice(0, 10).forEach(function (a, i) { t5.appendChild(el('div', { cls: 'qz-t5' }, [medalha(i), el('span', { txt: a.nome + ' · ' + a.turma }), el('em', { txt: a.pts + ' ac.' })])); });
        wrap.appendChild(el('div', { cls: 'qz-box top5' }, [el('div', { cls: 'qz-sec', txt: aba === 'ger' ? 'Top 10 alunos · aulão inteiro' : 'Top 10 alunos' }), t5]));
        clearTimeout(pol); pol = setTimeout(function () { if (live() && modo === 'res') res(); }, 5000);
      }).catch(function () { clearTimeout(pol); pol = setTimeout(function () { if (live() && modo === 'res') res(); }, 6000); });
    }
    function tick() {
      clearTimeout(pol); if (!live()) return;
      if (modo === 'res') { if (!wrap.firstChild) wrap.appendChild(el('div', { cls: 'qz-vazio', txt: 'Carregando…' })); res(); return; }
      api('quizcontrole', { id: id }).then(function (r) {
        if (!live()) return; if (r && r.ok && qzVelho(espAtual(), r)) { pol = setTimeout(tick, 700); return; } if (r && r.ok) { var e1 = espAtual(); if (e1 && Date.now() <= e1.ate) e1.ate = 0; last = r; var of1 = r.agora - Date.now(); off = (!offOk || Math.abs(of1 - off) > 2500) ? of1 : off + (of1 - off) * 0.15; offOk = true; if (auto && r.p.status === 'ENCERRADA') { modo = 'res'; tick(); return; } }
        if (modo === 'ao' && last) desAo(); pol = setTimeout(tick, 1500);
      }).catch(function () { pol = setTimeout(tick, 3000); });
    }
    function desAo() {
      var rr = last, k0 = '';
      if (rr && rr.p) { var pp = rr.p, rv0 = pp.rev.indexOf(pp.qAtiva) >= 0; k0 = [pp.status, pp.qAtiva, rv0 ? (vis[pp.id + '_' + pp.qAtiva] || 's') : 'n'].join('|'); }
      desAo0();
      if (k0 && wrap.__lay !== k0) { wrap.__lay = k0; Array.prototype.forEach.call(wrap.children, function (ch, i) { if (i > 0 && !ch.classList.contains('pj2-corpo')) ch.classList.add('pj3-in'); }); }
    }
    function desAo0() {
      var r = last, p = r.p, chv0 = p.qAtiva ? p.id + '_' + p.qAtiva : '';
      if (chv0 && p.rev.indexOf(p.qAtiva) >= 0 && animKey === chv0 && Date.now() < animAte && wrap.getAttribute('data-anim') === chv0) return;
      var c00 = est0 && est0.ctl, rest0 = p.fim - (Date.now() + off), band0 = rest0 <= 0 ? 'f' : (rest0 <= 10000 ? 'r' : (rest0 <= 30000 ? 'a' : 'g')),
        sk = [(r.enun ? r.enun.t.length + '/' + (r.enun.i || '') : ''), p.id, p.status, p.qAtiva, (p.rev || []).join(','), p.nq, p.seg, c00 ? c00.auto() : '', !!document.fullscreenElement, r.dono ? 1 : 0, band0, chv0 ? vis[chv0] : '', r.total].join('|');
      if (wrap.__pt && wrap.__sk === sk && p.status === 'ABERTA' && p.qAtiva && p.rev.indexOf(p.qAtiva) < 0 && rest0 > 0) {
        var pt = wrap.__pt, tot0 = Math.max(1, (p.seg || 60) * 1000), tx = qzFmt(rest0), n0 = (r.n || 0) + ' de ' + r.total;
        if (pt.t.textContent !== tx) pt.t.textContent = tx; if (pt.tt.textContent !== tx) pt.tt.textContent = tx;
        pt.bar.style.width = Math.max(0, Math.min(100, 100 * rest0 / tot0)) + '%'; if (pt.rb.textContent !== n0) pt.rb.textContent = n0; return;
      }
      wrap.__pt = null; wrap.__sk = '';
      wrap.textContent = ''; var c0 = est0 && est0.ctl; wrap.classList.toggle('pj2on', !!c0); wrap.appendChild(c0 ? cabecaAo(r) : cabeca(p.titulo + ' · ' + p.area));
      var fx = faixaCtl(r);
      /* faixa de cima igual à do cronômetro (título à esquerda, botões no centro) em todos os estados */
      function banda(sub, extra) { if (!(c0 && fx)) return fx; var esq0 = el('div', {}, [el('div', { style: 'color:#cbd5e1;font-weight:700;font-size:16px;margin-bottom:4px', txt: p.titulo })].concat(sub ? [el('div', { style: 'color:#fff;font-weight:800;font-size:22px;margin-bottom:8px', txt: sub })] : [], extra ? [extra] : [])); wrap.appendChild(el('div', { cls: 'pj2-corpo' }, [esq0, fx])); return null; }
      if (p.status === 'PAUSADA') { wrap.setAttribute('data-anim', ''); var fxP = banda('Questão ' + (p.qAtiva || '')); wrap.appendChild(el('div', { cls: 'qz-pronta' }, [el('b', { txt: 'Pausa' }), el('span', { txt: 'O aulão volta em instantes' })])); if (fxP) wrap.appendChild(fxP); return; }
      if (!p.qAtiva) { var fxN = banda(''); wrap.appendChild(el('div', { cls: 'qz-pronta' }, [el('b', { txt: p.nq ? 'Sessão pronta!' : 'Falta o gabarito' }), el('span', { txt: p.nq ? (fx ? 'Toque em Liberar questão 1 abaixo para iniciar' : 'Toque em Liberar questão 1 no Controle ao vivo para iniciar') : 'Toque nas letras do gabarito no Controle ao vivo' })])); if (fxN) wrap.appendChild(fxN); return; }
      var rest = p.fim - (Date.now() + off), rev = p.rev.indexOf(p.qAtiva) >= 0, n = r.n || 0, chv = p.id + '_' + p.qAtiva;
      if (!rev) vis[chv] = 'n'; else if (!vis[chv]) vis[chv] = 's';
      if (rev && vis[chv] === 's' && est0 && est0.ctl) {
        wrap.setAttribute('data-anim', ''); var rv = el('button', { cls: 'qz-fs', txt: 'Rever a resposta da questão ' + p.qAtiva, style: 'margin:10px auto 0;display:block' }); toque(rv, function () { vis[chv] = 'n'; desAo(); });
        var fxR = banda('Questão ' + p.qAtiva, c0 && fx ? (function () { rv.style.margin = '4px 0 0'; rv.style.display = 'inline-block'; return rv; })() : null);
        wrap.appendChild(el('div', { cls: 'qz-pronta' }, [el('b', { txt: 'Pronta para a próxima' }), el('span', { txt: 'A questão ' + p.qAtiva + ' já foi revelada.' })])); if (fxR) { wrap.appendChild(fxR); wrap.appendChild(rv); } return;
      }
      if (c0 && !rev && rest <= 0 && c0.auto() && p.status === 'ABERTA') { var ak = chv + '_' + p.fim; if (!autoDone[ak]) { autoDone[ak] = 1; c0.revela(); apos(); return; } }
      if (c0 && !rev) {
        var tot = Math.max(1, (p.seg || 60) * 1000), pct = Math.max(0, Math.min(100, 100 * rest / tot)), sc = Math.ceil(Math.max(0, rest) / 1000), cb = sc <= 10 ? '#ef4444' : (sc <= 30 ? '#f59e0b' : '#10b981'), ct = sc <= 10 ? '#ef4444' : (sc <= 30 ? '#facc15' : '#ffffff');
        var tT, tS, tB, tR, ab = el('button', { cls: 'pj2-btn', txt: 'Revelar ao fim do tempo: ' + (c0.auto() ? 'ON' : 'OFF'), style: 'font-size:14px' }); toque(ab, function () { c0.setAuto(!c0.auto()); desAo(); });
        var esq = el('div', {}, [el('div', { style: 'color:#cbd5e1;font-weight:700;font-size:16px;margin-bottom:4px', txt: p.titulo }), (tT = el('div', { cls: 'pj2-t' + (rest <= 0 ? ' fim' : (rest <= 10000 ? ' verm' : '')), txt: rest > 0 ? qzFmt(rest) : 'Tempo encerrado' })), el('div', { style: 'height:14px' }), ab]);
        wrap.setAttribute('data-anim', ''); wrap.appendChild(el('div', { cls: 'pj2-corpo' }, fx ? [esq, fx] : [esq])); var enB = enunEl(r.enun, false); if (enB) wrap.appendChild(enB);
        wrap.appendChild(el('div', { style: 'width:100%;max-width:1200px;margin:26px auto 0' }, [el('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:6px' }, [el('span', { txt: 'Q' + p.qAtiva, style: 'background:#0066b3;color:#fff;font-size:14px;font-weight:800;padding:4px 14px;border-radius:999px;border:2px solid #fff' }), (tS = el('span', { txt: rest > 0 ? qzFmt(rest) : '0:00', style: 'font-size:26px;font-weight:800;color:' + ct }))]), el('div', { style: 'width:100%;height:14px;border-radius:999px;background:rgba(255,255,255,.16);overflow:hidden' }, [(tB = el('div', { style: 'height:100%;border-radius:999px;transition:width .9s linear,background-color .3s;width:' + pct + '%;background:' + cb }))])]));
        wrap.appendChild(el('div', { cls: 'pj2-resp' }, [(tR = el('b', { txt: n + ' de ' + r.total })), el('span', { txt: 'responderam' })])); wrap.__pt = { t: tT, tt: tS, bar: tB, rb: tR }; wrap.__sk = sk; return;
      }
      if (rev && animKey !== chv) { animKey = chv; animAte = Date.now() + 1800; }
      var anim = rev && Date.now() < animAte; wrap.setAttribute('data-anim', rev ? chv : '');
      var gabEl = rev ? el('div', { cls: 'qz-gab grande' + (anim ? ' anim' : '') }, [el('i', { txt: r.correta }), el('span', {}, [el('small', { txt: 'Resposta correta' }), el('b', { txt: 'Alternativa ' + r.correta })])]) : null;
      if (c0 && rev) { /* mesma faixa de cima do cronômetro (título à esquerda, botões no centro): nada "pula" ao revelar ou ao passar de questão */
        var esq2 = el('div', {}, [el('div', { style: 'color:#cbd5e1;font-weight:700;font-size:16px;margin-bottom:4px', txt: p.titulo }), el('div', { style: 'color:#fff;font-weight:800;font-size:22px;margin-bottom:8px', txt: 'Questão ' + p.qAtiva }), gabEl]);
        wrap.appendChild(el('div', { cls: 'pj2-corpo' }, fx ? [esq2, fx] : [esq2])); var enD = enunEl(r.enun, true); if (enD) wrap.appendChild(enD);
      } else {
        wrap.appendChild(el('div', { cls: 'qz-qn', txt: 'Questão ' + p.qAtiva })); var enC = enunEl(r.enun, true); if (enC) wrap.appendChild(enC);
        if (rev) wrap.appendChild(gabEl);
      }
      if (!rev) wrap.appendChild(el('div', { cls: 'qz-rel ' + (rest <= 0 ? 'fim' : (rest <= 10000 ? 'verm' : (rest <= 15000 ? 'ambar' : ''))), txt: rest > 0 ? qzFmt(rest) : 'Tempo encerrado' }));
      if (!rev && fx) wrap.appendChild(fx);
      if (rev && n) wrap.appendChild(el('div', { cls: 'qz-rel acerto', txt: Math.round(100 * r.cont[r.correta] / n) + '% acertaram' }));
      var cx = el('div', { cls: 'qz-hb esc grande' + (anim ? ' anim' : '') }); 'ABCDE'.split('').forEach(function (a) { var pc = n ? Math.round(100 * r.cont[a] / n) : 0, c = rev ? (r.correta === a ? '#16a34a' : '#3B82F6') : '#3B82F6'; cx.appendChild(el('div', { cls: 'qz-hr' + (rev && r.correta === a ? ' cert' : '') }, [el('span', { cls: 'qz-hn', txt: a }), el('div', { cls: 'qz-ht' }, [el('i', { style: 'width:' + Math.max(2, pc) + '%;background:' + c })]), el('b', { txt: pc + '%' })])); });
      if (rev) wrap.appendChild(cx); else wrap.appendChild(el('div', { cls: 'qz-veil' }, [el('b', { txt: n + ' de ' + r.total }), el('span', { txt: 'responderam' })]));
      wrap.appendChild(el('div', { cls: 'qz-sec', txt: n + ' de ' + r.total + ' responderam' + (Object.keys(r.por || {}).length ? ' · ' + Object.keys(r.por).sort().map(function (t) { return t + ': ' + r.por[t]; }).join(' · ') : '') }));
      if (rev && fx && !c0) wrap.appendChild(fx);
    }
    function fim() { document.body.classList.remove('proj'); try { if (document.fullscreenElement) document.exitFullscreen(); } catch (x) { } }
    document.addEventListener('fullscreenchange', function fc() { if (!live()) { document.removeEventListener('fullscreenchange', fc); return; } if (modo === 'ao' && last) desAo(); });
    if (modo === 'ao') { if (last) desAo(); else wrap.appendChild(el('div', { cls: 'qz-vazio', txt: 'Conectando…' })); }
    tick(); var rel = setInterval(function () { if (!live()) { clearInterval(rel); clearTimeout(pol); fim(); return; } if (modo === 'ao' && last) desAo(); }, 500);
  }
  /* ================= v46: ROTINA DA ESCOLA (Trilha, Plantao, Onde fica) ================= */
  var DIAS_ = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], ESP_IMG = {};
  function rotDia(iso) { var p = String(iso || '').split('-'); if (p.length !== 3) return ''; return DIAS_[new Date(+p[0], +p[1] - 1, +p[2]).getDay()] + ' ' + p[2] + '/' + p[1]; }
  function iosTop(t, volta) { var b = el('button', { cls: 'btn-back', txt: '‹ Voltar' }); b.onclick = volta; return el('div', { cls: 'topbar' }, [b, el('strong', { txt: t }), el('span', { style: 'width:28px' })]); }
  function rotJanela(titulo) { var sh = janelaCheia(titulo), wrap = el('div', { cls: 'ter-wrap' }); sh.classList.add('ter-sheet'); sh.appendChild(wrap); wrap.appendChild(iosTop(titulo, voltaCamada)); var cx = el('div'); wrap.appendChild(cx); return cx; }
  function rotLinha(tit, sub, dir, fn) {
    var b = el('button', { cls: 'row lnk' }, [el('span', { cls: 'tx' }, [el('b', { txt: tit }), el('small', { txt: sub })]), el('span', { cls: 'dir' }, dir)]); if (fn) b.onclick = fn; else b.style.cursor = 'default'; return b;
  }
  function rotChip(txt, cls) { return el('span', { cls: 'status-chip ' + cls, txt: txt }); }
  /* ---- Trilha do bimestre ---- */
  /* ================= v47: CONFERENCIA DA GRADE ================= */
  function horEdita() { try { return localStorage.getItem('hr_edit') === '1'; } catch (e) { return false; } }
  function hrFolha(titulo, msg, opcoes) {
    var ov = el('div', { cls: 'as-ov' }), fe = function () { ov.remove(); }, no = el('button', { cls: 'as-no', txt: 'Fechar' });
    var card = el('div', { cls: 'as-card' }, [el('div', { cls: 'as-t' }, [el('b', { txt: titulo }), el('small', { txt: msg })])]);
    opcoes.forEach(function (o) { var b = el('button', { cls: 'as-ok az', txt: o.t }); if (o.sub) b.appendChild(el('small', { cls: 'as-sub', txt: o.sub })); b.onclick = function () { fe(); o.fn(); }; card.appendChild(b); });
    no.onclick = fe; ov.onclick = function (e) { if (e.target === ov) fe(); }; ov.appendChild(el('div', { cls: 'as-box' }, [card, no])); document.body.appendChild(ov);
  }
  function telaConferir(d0) {
    var cx = rotJanela('Conferência da grade'), aba = 'conf', D = null;
    function carrega() { cx.textContent = ''; cx.appendChild(el('div', { cls: 'hr-status', style: 'background:#eef1f8;color:#475569' }, [el('i', { cls: 'hr-spin' }), el('b', { txt: 'Analisando a grade…' })])); api('horarioconf').then(function (r) { D = r; des(); }).catch(function () { cx.textContent = 'Sem conexão.'; }); }
    function nm(t) { return (D.siglas.filter(function (x) { return x.c === t; })[0] || {}).nome || t; }
    function des() {
      cx.textContent = ''; var ok = !D.total;
      cx.appendChild(el('div', { cls: 'hr-status ' + (ok ? 'ok' : 'ruim') }, [el('b', { txt: ok ? '✓ Grade sem conflitos' : '⚠ ' + D.total + (D.total === 1 ? ' conflito' : ' conflitos') }), el('small', { txt: ok ? 'Nenhum professor está em duas turmas ao mesmo tempo.' : 'Toque num conflito para ver as trocas sugeridas.' })]));
      var sg = el('div', { cls: 'segmented', style: 'margin:10px 0 4px' }); [['conf', 'Conflitos'], ['regras', 'Regras']].forEach(function (a) { var b = el('button', { cls: aba === a[0] ? 'active' : '', txt: a[1] }); b.onclick = function () { aba = a[0]; des(); }; sg.appendChild(b); }); cx.appendChild(sg);
      if (aba === 'regras') return regras();
      if (!D.conflitos.length) cx.appendChild(el('div', { cls: 'ter-nota', style: 'margin-top:14px', txt: 'Tudo certo. A conferência roda de novo sempre que você abrir esta tela.' }));
      var dias = []; D.conflitos.forEach(function (c) { if (dias.indexOf(c.diaNome) < 0) dias.push(c.diaNome); });
      dias.forEach(function (dn) {
        cx.appendChild(teSec(dn)); cx.appendChild(teGrupo(D.conflitos.filter(function (c) { return c.diaNome === dn; }).map(function (c) {
          var who = (c.profNome || c.prof), tt = c.itens.map(function (i) { return i.t + ' (' + i.c + ')'; }).join(' e ');
          return rotLinha(c.slot + ' · ' + who, tt, [rotChip(c.sug.length ? c.sug.length + (c.sug.length === 1 ? ' troca' : ' trocas') : 'manual', 'st-pendente'), el('i', { cls: 'chev', txt: '›' })], function () { abre(c); });
        })));
      });
      if (D.nSemProf) { cx.appendChild(teSec('Avisos')); cx.appendChild(teGrupo([rotLinha('Aulas sem professor', D.nSemProf + (D.nSemProf === 1 ? ' aula tem' : ' aulas têm') + ' disciplina e nenhuma sigla de professor', [rotChip(String(D.nSemProf), 'st-leu')], D.semProf.length ? function () { hrFolha('Aulas sem professor', 'Corrija em Horário > Modo edição.', D.semProf.slice(0, 8).map(function (x) { return { t: d0.diasNome[x.dia].slice(0, 3) + ' ' + x.slot + ' · ' + x.t + ' · ' + x.c, fn: function () { } }; })); } : null)])); }
      if (!D.editar) cx.appendChild(el('div', { cls: 'ter-nota', txt: 'Você acompanha a conferência. As trocas são feitas por quem edita o horário.' }));
    }
    function abre(c) {
      var ops = []; c.sug.forEach(function (x) {
        var quando = x.a.dia === x.b.dia ? (d0.diasNome[x.b.dia].slice(0, 3) + ' ' + x.b.slot) : (d0.diasNome[x.b.dia].slice(0, 3) + ' ' + x.b.slot);
        ops.push({ t: 'Turma ' + x.a.turma + ': trocar com ' + quando, sub: nm(x.a.comp) + ' ↔ ' + nm(x.b.comp) + ' · sem novo conflito', fn: function () { aplica(x); } });
      });
      if (!c.sug.length) ops.push({ t: 'Sem troca automática segura', sub: 'Altere a célula em Horário > Modo edição.', fn: function () { } });
      hrFolha(c.slot + ' · ' + (c.profNome || c.prof), d0.diasNome[c.dia] + ' · ' + c.itens.map(function (i) { return i.t; }).join(' e '), D.editar ? ops : [{ t: 'Só quem edita o horário aplica trocas', fn: function () { } }]);
    }
    function aplica(x) {
      api('horariotrocar', { a: x.a, b: x.b }).then(function (r) {
        if (!r.ok) { toast(r.msg || 'Não foi possível trocar.'); return; }
        qzDesfazer('Troca feita. Aluno e professor foram avisados.', function () { api('horariotrocar', { a: { dia: x.b.dia, slot: x.b.slot, turma: x.b.turma }, b: { dia: x.a.dia, slot: x.a.slot, turma: x.a.turma }, forcar: true }).then(function () { toast('Troca desfeita'); carrega(); }); });
        carrega();
      }).catch(function () { toast('Sem conexão.'); });
    }
    function regras() {
      cx.appendChild(teSec('Pode ficar em várias turmas ao mesmo tempo'));
      var multi = D.multi.slice(), ls = D.siglas.slice().sort(function (a, b) { var x = D.padrao.indexOf(a.c) >= 0 || multi.indexOf(a.c) >= 0 ? 0 : 1, y = D.padrao.indexOf(b.c) >= 0 || multi.indexOf(b.c) >= 0 ? 0 : 1; return x - y || (a.c < b.c ? -1 : 1); });
      cx.appendChild(teGrupo(ls.map(function (g) {
        var on = multi.indexOf(g.c) >= 0, sw = iosSw(on, function (v) { if (!D.editar) { sw.input.checked = !v; toast('Só quem edita o horário muda as regras.'); return; } multi = multi.filter(function (x) { return x !== g.c; }); if (v) multi.push(g.c); api('horarioconfig', { multi: multi }).then(function () { carrega(); }).catch(function () { toast('Sem conexão.'); }); });
        return el('div', { cls: 'row' }, [el('span', { cls: 'tx' }, [el('b', { txt: g.c + (g.nome ? ' · ' + g.nome : '') }), el('small', { txt: g.n + (g.n === 1 ? ' aula' : ' aulas') })]), sw.box]);
      })));
      cx.appendChild(el('div', { cls: 'ter-nota', txt: 'Ligado: a sigla não conta como conflito (ex.: EOA e Eletiva ocupam a escola toda; Tutoria e PV podem juntar turmas). Desligado: o mesmo professor em duas turmas no mesmo horário vira conflito. EOA e Eletiva também nunca entram em troca.' }));
    }
    carrega();
  }
  function telaTrilha() {
    var cx = rotJanela('Trilha do bimestre'); cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
    api('trilha').then(function (d) {
      cx.textContent = '';
      if (d.bim) cx.appendChild(el('div', { cls: 'trl-bim' }, [el('div', { cls: 'trl-bt' }, [el('b', { txt: 'Bimestre · ' + d.bim.pct + '% concluído' }), el('small', { txt: d.bim.faltam === 1 ? 'falta 1 dia' : 'faltam ' + d.bim.faltam + ' dias' })]), el('div', { cls: 'trl-barra' }, [el('i', { style: 'width:' + d.bim.pct + '%' })])]));
      var G = [['Hoje e amanhã', function (x) { return x.dias !== null && x.dias >= 0 && x.dias <= 1; }], ['Esta semana', function (x) { return x.dias >= 2 && x.dias <= 6; }], ['Próxima semana', function (x) { return x.dias >= 7 && x.dias <= 13; }], ['Mais adiante', function (x) { return x.dias >= 14; }], ['Sem data', function (x) { return x.dias === null; }], ['Já passou', function (x) { return x.dias !== null && x.dias < 0; }]], n = 0;
      G.forEach(function (g) {
        var L = d.itens.filter(g[1]); if (!L.length) return; n += L.length; cx.appendChild(teSec(g[0]));
        cx.appendChild(teGrupo(L.map(function (x) {
          var k = PRZ_K[x.k] || PRZ_K.evento, q = x.dias === null ? '' : (x.dias === 0 ? 'hoje' : (x.dias === 1 ? 'amanhã' : (x.dias < 0 ? 'há ' + (-x.dias) + ' d' : rotDia(x.data))));
          var r = el('div', { cls: 'trl-row' + (x.dias !== null && x.dias < 0 ? ' passou' : '') }, [el('i', { cls: 'trl-dot', style: 'background:' + k[1] }), el('span', { cls: 'tx' }, [el('b', { txt: x.titulo }), el('small', { txt: x.sub || k[2] })]), el('span', { cls: 'trl-q' + (x.dias !== null && x.dias <= 1 && x.dias >= 0 ? ' urg' : ''), txt: q })]);
          var go = { plantao: telaPlantao, tertulia: telaTertulia, enem: telaEnem }[x.origem]; if (go) { r.style.cursor = 'pointer'; r.onclick = go; } return r;
        })));
      });
      if (!n) cx.appendChild(el('div', { cls: 'ter-nota', txt: 'Nenhum marco por enquanto. Quando os professores marcarem provas, trabalhos e entregas, eles aparecem aqui na ordem.' }));
      else cx.appendChild(el('div', { cls: 'ter-nota', txt: 'Reúne o calendário da turma, a Tertúlia, o ENEM, os eventos e os seus plantões.' }));
    }).catch(function () { cx.textContent = 'Sem conexão.'; });
  }
  /* ---- Plantao com professor ---- */
  function telaPlantao() {
    var cx = rotJanela('Plantão com professor'), aba = 'dis';
    function carrega() { cx.textContent = ''; cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' })); api('plantaolista').then(function (d) { if (d.aluno) alu(d); else prof(d); }).catch(function () { cx.textContent = 'Sem conexão.'; }); }
    function dias(L) { var m = {}, o = []; L.forEach(function (x) { if (!m[x.data]) { m[x.data] = []; o.push(x.data); } m[x.data].push(x); }); return o.map(function (k) { return [k, m[k]]; }); }
    function alu(d) {
      cx.textContent = ''; var sg = el('div', { cls: 'segmented' }), minhas = d.itens.filter(function (x) { return x.minha; });
      [['dis', 'Disponíveis'], ['min', 'Minhas reservas' + (minhas.length ? ' (' + minhas.length + ')' : '')]].forEach(function (a) { var b = el('button', { cls: aba === a[0] ? 'active' : '', txt: a[1] }); b.onclick = function () { aba = a[0]; alu(d); }; sg.appendChild(b); });
      cx.appendChild(el('div', { style: 'margin:6px 0 4px' }, [sg]));
      var L = aba === 'dis' ? d.itens.filter(function (x) { return !x.minha; }) : minhas;
      if (!L.length) cx.appendChild(el('div', { cls: 'ter-nota', style: 'margin-top:18px', txt: aba === 'dis' ? 'Nenhum plantão aberto agora. Quando um professor abrir horários, eles aparecem aqui.' : 'Você ainda não reservou nenhum plantão.' }));
      dias(L).forEach(function (g) {
        cx.appendChild(teSec(rotDia(g[0]) + (g[0] === d.hoje ? ' · hoje' : '')));
        cx.appendChild(teGrupo(g[1].map(function (x) {
          var chip = x.minha ? rotChip('Reservado ✓', 'st-devolveu') : rotChip(x.livres + (x.livres === 1 ? ' vaga' : ' vagas'), x.livres > 1 ? 'st-leu' : 'st-enviado');
          return rotLinha(x.profNome, x.ini + ' às ' + x.fim + ' · ' + x.local + (x.obs ? ' · ' + x.obs : ''), [chip, el('i', { cls: 'chev', txt: '›' })], function () {
            var qd = x.profNome + ' · ' + rotDia(x.data) + ' · ' + x.ini + ' às ' + x.fim;
            if (x.minha) { if (x.data <= d.hoje) { toast('Hoje não dá mais para cancelar aqui. Fale com o professor.'); return; } qzSheet('Cancelar a reserva?', qd, 'Cancelar reserva', function () { api('plantaocancelar', { id: x.id }).then(function (r) { toast(r.ok ? 'Reserva cancelada' : r.msg); carrega(); }).catch(function () { toast('Sem conexão.'); }); }); }
            else qzSheet('Reservar este plantão?', qd + ' · ' + x.local, 'Reservar', function () { api('plantaoreservar', { id: x.id }).then(function (r) { toast(r.ok ? 'Reserva feita' : r.msg); carrega(); }).catch(function () { toast('Sem conexão.'); }); }, true);
          });
        })));
      });
      cx.appendChild(el('div', { cls: 'ter-nota', txt: 'Até ' + d.max + ' reservas ao mesmo tempo. Você pode cancelar até o dia anterior.' }));
    }
    function prof(d) {
      cx.textContent = '';
      if (d.podeCriar) { var nb = rotLinha('＋ Novo plantão', 'Abra horários para os alunos reservarem', [el('i', { cls: 'chev', txt: '›' })], function () { novo(d); }); nb.querySelector('b').style.color = '#0066b3'; cx.appendChild(teGrupo([nb])); }
      if (!d.itens.length) cx.appendChild(el('div', { cls: 'ter-nota', style: 'margin-top:14px', txt: 'Você ainda não abriu plantões.' }));
      dias(d.itens).forEach(function (g) {
        cx.appendChild(teSec(rotDia(g[0]) + (g[0] === d.hoje ? ' · hoje' : '')));
        cx.appendChild(teGrupo(g[1].map(function (x) {
          var r = rotLinha((x.meu ? '' : x.profNome + ' · ') + x.ini + ' às ' + x.fim, x.local + (x.obs ? ' · ' + x.obs : ''), [rotChip(x.passou ? 'Encerrado' : x.n + ' de ' + x.vagas, x.passou ? 'st-pendente' : (x.n ? 'st-devolveu' : 'st-leu')), el('i', { cls: 'chev', txt: '›' })], function () { det(d, x); }); if (x.passou) r.style.opacity = '.55'; return r;
        })));
      });
    }
    function det(d, x) {
      cx.textContent = ''; var vb = el('button', { cls: 'qz-volta', txt: '‹ Plantões' }); vb.onclick = function () { carrega(); }; cx.appendChild(vb);
      cx.appendChild(teSec(rotDia(x.data) + ' · ' + x.ini + ' às ' + x.fim)); cx.appendChild(teGrupo([teRow('Professor', el('b', { txt: x.profNome })), teRow('Local', el('b', { txt: x.local })), teRow('Vagas', el('b', { txt: x.n + ' de ' + x.vagas }))]));
      cx.appendChild(teSec('Quem reservou'));
      cx.appendChild(x.reservas.length ? teGrupo(x.reservas.map(function (a) { return teRow(a.nome, el('small', { style: 'color:#6c6c70', txt: a.turma })); })) : el('div', { cls: 'ter-nota', txt: 'Ninguém reservou ainda.' }));
      if (!x.passou) { var cb = el('button', { cls: 'btn-submit sec', style: 'color:#dc2626', txt: 'Cancelar este plantão' }); cb.onclick = function () { qzSheet('Cancelar o plantão?', x.reservas.length ? 'Os ' + x.reservas.length + ' alunos que reservaram perdem a vaga.' : 'Ninguém reservou ainda.', 'Cancelar plantão', function () { api('plantaoapagar', { id: x.id }).then(function (r) { toast(r.ok ? 'Plantão cancelado' : r.msg); carrega(); }).catch(function () { toast('Sem conexão.'); }); }); }; cx.appendChild(cb); }
    }
    function novo(d) {
      cx.textContent = ''; var vb = el('button', { cls: 'qz-volta', txt: '‹ Plantões' }); vb.onclick = function () { prof(d); }; cx.appendChild(vb);
      var dt = el('input', { type: 'date', cls: 'pill', value: d.hoje, min: d.hoje }), ini = el('input', { type: 'time', cls: 'pill', value: '13:00' }), fim = el('input', { type: 'time', cls: 'pill', value: '13:40' }), vg = el('select', { cls: 'pill' }), lc = el('select', { cls: 'pill' }), lo = el('input', { cls: 'field-full', placeholder: 'Digite o local', maxlength: '40', style: 'text-align:right' }), ob = el('input', { cls: 'field-full', placeholder: 'Observação (opcional)', maxlength: '120' }), msg = el('div', { cls: 'msg' });
      for (var k = 1; k <= 10; k++) vg.appendChild(el('option', { value: String(k), txt: k + (k === 1 ? ' vaga' : ' vagas') })); vg.value = '3';
      d.espacos.forEach(function (e) { lc.appendChild(el('option', { value: e.id, txt: e.nome })); }); lc.appendChild(el('option', { value: '', txt: 'Outro local…' }));
      var rl = el('div', { cls: 'row', style: 'display:none' }, [lo]); lc.onchange = function () { rl.style.display = lc.value ? 'none' : ''; };
      cx.appendChild(teSec('Quando')); cx.appendChild(teGrupo([teRow('Data', dt), teRow('Início', ini), teRow('Fim', fim)]));
      cx.appendChild(teSec('Onde e quantos')); cx.appendChild(teGrupo([teRow('Local', lc), rl, teRow('Vagas', vg), el('div', { cls: 'row' }, [ob])]));
      var ok = el('button', { cls: 'btn-submit', txt: 'Abrir plantão' });
      ok.onclick = function () { ok.disabled = true; msg.textContent = ''; api('plantaosalvar', { data: dt.value, ini: ini.value, fim: fim.value, vagas: vg.value, espId: lc.value, local: lo.value, obs: ob.value }).then(function (r) { if (!r.ok) { ok.disabled = false; msg.textContent = r.msg; return; } toast('Plantão aberto'); carrega(); }).catch(function () { ok.disabled = false; msg.textContent = 'Sem conexão.'; }); };
      cx.appendChild(ok); cx.appendChild(msg);
    }
    carrega();
  }
  /* ---- Onde fica ---- */
  function espFoto(id, img) {
    if (ESP_IMG[id]) { img.src = ESP_IMG[id]; return; }
    api('espacoimg', { id: id }).then(function (r) { if (r.ok) { ESP_IMG[id] = 'data:image/jpeg;base64,' + r.dados; img.src = ESP_IMG[id]; } }).catch(function () { });
  }
  function telaEspacos() {
    var cx = rotJanela('Onde fica');
    function carrega() { cx.textContent = ''; cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' })); api('espacolista').then(lista).catch(function () { cx.textContent = 'Sem conexão.'; }); }
    function lista(d) {
      cx.textContent = '';
      if (d.gerencia) { var nb = rotLinha('＋ Novo espaço', 'Cadastre sala, laboratório, quadra…', [el('i', { cls: 'chev', txt: '›' })], function () { form(d, null); }); nb.querySelector('b').style.color = '#0066b3'; cx.appendChild(teGrupo([nb])); }
      if (!d.itens.length) cx.appendChild(el('div', { cls: 'ter-nota', txt: 'Nenhum espaço cadastrado ainda.' }));
      var tipos = []; d.itens.forEach(function (x) { if (tipos.indexOf(x.tipo) < 0) tipos.push(x.tipo); });
      tipos.forEach(function (t) {
        cx.appendChild(teSec(t));
        cx.appendChild(teGrupo(d.itens.filter(function (x) { return x.tipo === t; }).map(function (x) {
          var agora = x.uso.filter(function (u) { return u.agora; })[0], prox = x.uso.filter(function (u) { return !u.agora && u.ini; })[0];
          var th = el('span', { cls: 'esp-th' }, [icone('local', 20)]); if (x.temFoto) { var im = el('img', { alt: '' }); th.textContent = ''; th.appendChild(im); espFoto(x.id, im); }
          var b = el('button', { cls: 'row lnk' }, [el('span', { cls: 'esq' }, [th, el('span', { cls: 'tx' }, [el('b', { txt: x.nome }), el('small', { txt: x.desc || x.tipo })])]), el('span', { cls: 'dir' }, [agora ? rotChip('Em uso agora', 'st-enviado') : (prox ? rotChip('Hoje ' + prox.ini, 'st-leu') : el('span')), el('i', { cls: 'chev', txt: '›' })])]);
          b.onclick = function () { det(d, x); }; return b;
        })));
      });
      cx.appendChild(el('div', { cls: 'ter-nota', txt: 'O aviso "hoje" vem dos plantões e do Aulão do ENEM marcados para o espaço.' }));
    }
    function det(d, x) {
      cx.textContent = ''; var vb = el('button', { cls: 'qz-volta', txt: '‹ Espaços' }); vb.onclick = function () { carrega(); }; cx.appendChild(vb);
      if (x.temFoto) { var im = el('img', { cls: 'esp-foto', alt: x.nome }); cx.appendChild(im); espFoto(x.id, im); }
      cx.appendChild(teSec(x.tipo)); cx.appendChild(teGrupo([el('div', { cls: 'row' }, [el('span', { cls: 'tx' }, [el('b', { txt: x.nome }), el('small', { txt: x.desc || 'Sem descrição' })])])]));
      cx.appendChild(teSec('Hoje neste espaço'));
      cx.appendChild(x.uso.length ? teGrupo(x.uso.map(function (u) { return teRow(el('span', { cls: 'tx' }, [el('b', { txt: u.txt }), el('small', { txt: (u.ini ? u.ini + (u.fim ? ' às ' + u.fim : '') : 'horário a definir') })]), u.agora ? rotChip('agora', 'st-enviado') : el('span')); })) : el('div', { cls: 'ter-nota', txt: 'Nada marcado para hoje. O espaço está livre.' }));
      if (d.gerencia) { var ed = el('button', { cls: 'btn-submit sec', txt: 'Editar espaço' }); ed.onclick = function () { form(d, x); }; cx.appendChild(ed); var oc = el('button', { cls: 'btn-submit sec', style: 'color:#dc2626', txt: 'Ocultar espaço' }); oc.onclick = function () { qzSheet('Ocultar ' + x.nome + '?', 'Ele some da lista dos alunos.', 'Ocultar', function () { api('espacoapagar', { id: x.id }).then(function () { carrega(); }); }); }; cx.appendChild(oc); }
    }
    function form(d, x) {
      cx.textContent = ''; var vb = el('button', { cls: 'qz-volta', txt: '‹ Cancelar' }); vb.onclick = function () { carrega(); }; cx.appendChild(vb);
      var nm = el('input', { cls: 'field-full', placeholder: 'Nome do espaço', maxlength: '60', value: x ? x.nome : '' }), tp = el('select', { cls: 'pill' }), ds = el('input', { cls: 'field-full', placeholder: 'Descrição curta (opcional)', maxlength: '140', value: x ? x.desc : '' }), fl = el('input', { type: 'file', accept: 'image/*', style: 'display:none' }), fb = el('button', { cls: 'pill', txt: x && x.temFoto ? 'Trocar foto' : 'Escolher foto' }), msg = el('div', { cls: 'msg' }), foto = '';
      d.tipos.forEach(function (t) { tp.appendChild(el('option', { value: t, txt: t })); }); tp.value = x ? x.tipo : 'Sala de aula';
      fb.onclick = function () { fl.click(); }; fl.onchange = function () { if (!fl.files[0]) return; murImagem(fl.files[0], 800, 500, true, 0.8).then(function (r) { foto = r.b64; fb.textContent = 'Foto pronta ✓'; }).catch(function () { toast('Imagem inválida'); }); };
      cx.appendChild(teSec(x ? 'Editar espaço' : 'Novo espaço')); cx.appendChild(teGrupo([el('div', { cls: 'row' }, [nm]), teRow('Tipo', tp), el('div', { cls: 'row' }, [ds]), teRow('Foto', el('span', {}, [fb, fl]))]));
      var ok = el('button', { cls: 'btn-submit', txt: 'Salvar' }); ok.onclick = function () { ok.disabled = true; api('espacosalvar', { id: x ? x.id : '', nome: nm.value, tipo: tp.value, desc: ds.value, foto: foto }).then(function (r) { if (!r.ok) { ok.disabled = false; msg.textContent = r.msg; return; } if (x) delete ESP_IMG[x.id]; toast('Espaço salvo'); carrega(); }).catch(function () { ok.disabled = false; msg.textContent = 'Sem conexão.'; }); };
      cx.appendChild(ok); cx.appendChild(msg);
    }
    carrega();
  }
  function telaEnem() {
    var sh = janelaCheia('ENEM'), wrap = el('div', { cls: 'enem-wrap' }), shTop = sh.querySelector('.sh-top'), cx = el('div'); wrap.appendChild(cx); sh.appendChild(wrap); if (shTop) shTop.replaceChild(el('img', { cls: 'logo-cempfb-topo esq', src: 'icons/logo-cempfb.png', alt: 'CEMPFB' }), shTop.firstChild);
    function carrega() { cx.textContent = ''; cx.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' })); api('enemlista').then(function (d) { cx.textContent = ''; if (d.staff) staff(d); else aluno(d); }).catch(function () { cx.textContent = 'Sem conexão. Tente de novo.'; }); }
    function pdfBtn(a) { var b = el('button', { cls: 'sec ch-f', txt: '📄 Programação (PDF)' }); b.onclick = function () { b.disabled = true; api('enemarq', { id: a.id }).then(function (r) { b.disabled = false; if (r.ok) baixaB64(r.nome, r.mime, r.dados); else toast(r.msg || 'Não deu'); }).catch(function () { b.disabled = false; }); }; return b; }
    function areaBarras(d) { return barrasV(d.areasDef.map(function (a) { var m = 0; d.aulas.forEach(function (x) { if (x.area === a.nome && x.pct > m) m = x.pct; }); return { rot: a.nome.replace('Ciências ', 'C. '), pct: m }; }), 100); }
    function aluno(d) {
      if (!d.elegivel) { cx.appendChild(el('div', { cls: 'muted', txt: 'O ENEM ainda não foi liberado para a sua série.' })); return; }
      if (!d.ativo) { cx.appendChild(el('div', { cls: 'muted', txt: 'A escola ainda vai abrir o ENEM aqui no app. Fique de olho no Mural.' })); return; }
      var c = d.cfg; cx.appendChild(enmBanner(c.ano, 'Convocado para o aulão · ' + enmSerTxt(c.series) + ' ano'));
      var avb = el('div'); cx.appendChild(avb); enmAoVivoAluno(avb);
      cx.appendChild(el('div', { cls: 'section-label', txt: 'Inscrição' }));
      var ins = el('div', { cls: 'ch-c' });
      if (c.aviso) ins.appendChild(el('div', { cls: 'ch-o', txt: c.aviso }));
      var dt = enmDatas(c); if (dt) ins.appendChild(el('div', { cls: 'ch-m', txt: dt }));
      ins.appendChild(el('div', { cls: 'ch-d', txt: 'Você já está pré-inscrito pela escola do estado, mas precisa confirmar. A confirmação oficial é no site do INEP.' }));
      ins.appendChild(el('a', { cls: 'enm-go', href: c.link, target: '_blank', rel: 'noopener', txt: 'Abrir a página de inscrição ›' }));
      var r1 = el('button', { cls: d.minha === 'SIM' ? '' : 'sec', txt: 'Já confirmei' }), r2 = el('button', { cls: d.minha === 'NAO' ? '' : 'sec', txt: 'Ainda não' });
      function marca(st) { api('enemmarcar', { status: st }).then(function () { carrega(); }); } r1.onclick = function () { marca('SIM'); }; r2.onclick = function () { marca('NAO'); };
      ins.appendChild(el('div', { cls: 'ch-m', style: 'margin-top:8px', txt: 'Marque aqui para a escola acompanhar (só você e a coordenação sabem a sua resposta):' })); ins.appendChild(el('div', { cls: 'row' }, [r1, r2]));
      ins.appendChild(el('div', { cls: 'ch-t', txt: 'Temperatura da confirmação' })); ins.appendChild(barrasV(d.barrasInsc, 90)); cx.appendChild(ins);
      cx.appendChild(el('div', { cls: 'section-label', txt: 'Aulão do ENEM · por área' }));
      var au = el('div', { cls: 'ch-c' }, [el('div', { cls: 'ch-d', txt: 'Aula de resolução de questões no auditório. Não precisa se inscrever. No dia, ela ocupa o horário do professor e a turma vai junto.' }), enmCalendario(d, false)]);
      if (d.aulas.length) { au.appendChild(el('div', { cls: 'ch-t', txt: 'Quem vai, por área' })); au.appendChild(areaBarras(d)); }
      cx.appendChild(au);
      cx.appendChild(el('div', { cls: 'section-label', txt: '📋 Prancheta · esquenta e material de apoio' })); var prb = el('div'); cx.appendChild(prb); enmPrancheta(prb, false);
      d.aulas.forEach(function (a) {
        var k = el('div', { cls: 'ch-c' }, [el('div', { cls: 'ch-h' }, [el('b', { txt: a.area }), el('span', { cls: 'ch-st', txt: chData(a.data) + (a.hora ? ' · ' + a.hora : '') })]), el('div', { cls: 'ch-m', txt: a.local + (a.profNome ? ' · ' + a.profNome : '') })]);
        if (a.prog) k.appendChild(el('div', { cls: 'ch-d', txt: a.prog })); if (a.temArq) k.appendChild(pdfBtn(a));
        var v = el('button', { cls: a.vou ? '' : 'sec ch-f', txt: a.vou ? '✔ Eu vou' : 'Eu vou' }); v.onclick = function () { v.disabled = true; api('enemvou', { id: a.id, vou: !a.vou }).then(function () { carrega(); }); }; k.appendChild(v);
        k.appendChild(el('div', { cls: 'ch-m', txt: 'Revise a programação antes: você chega mais preparado.' })); cx.appendChild(k);
      });
    }
    function staff(d) {
      var ab = 'aul', tabs = [['aul', 'Aulões'], ['pra', 'Prancheta']], ativoV = !!d.cfg.ativo, an0 = String(d.cfg.ano || ''), serieV = (d.cfg.series || [2, 3]).slice(); if (d.gestao) { tabs.push(['pai', '🌡 Termômetro']); tabs.push(['cfg', 'Configurar']); }
      var bnC = el('div'), seg = el('div', { cls: 'segmented' }), area = el('div'); cx.appendChild(bnC); cx.appendChild(seg); cx.appendChild(area);
      // faixa fixa nas 3 abas: so em Configurar a chave liga/desliga e editavel; nas outras e selo de leitura
      function faixa() {
        bnC.textContent = '';
        var ctl = null;
        if (ab === 'cfg') { var sw = iosSw(ativoV, function (v) { ativoV = v; }); ctl = sw.box; }
        else ctl = el('span', { cls: 'badge-status ' + (ativoV ? 'badge-aberto' : 'badge-fechado'), txt: ativoV ? '● Aberto' : '● Fechado' });
        bnC.appendChild(enmBanner(an0, 'Pré-inscrição automática (' + enmSerTxt(serieV) + ' ano) • Confirmação no app', ctl));
      }
      qz3Css(); tabs.forEach(function (t) { var b = el('button', { cls: t[0] === ab ? 'active' : '' }); if (t[0] === 'pra') { b.classList.add('tb2'); b.appendChild(el('span', { cls: 'tb2a', txt: 'Auditório' })); b.appendChild(el('span', { cls: 'tb2b', txt: 'Prancheta' })); } else b.textContent = t[1]; b.onclick = function () { ab = t[0]; Array.prototype.forEach.call(seg.children, function (c) { c.classList.remove('active'); }); b.classList.add('active'); des(); }; seg.appendChild(b); });
      function des() { faixa(); area.textContent = ''; if (ab === 'aul') aulas(); else if (ab === 'pra') { var vv = el('button', { cls: 'btn-primary', style: 'margin-bottom:10px', txt: '▶ AULÃO ENEM (questões e cronômetro)' }); vv.onclick = telaAoVivoProf; enmPrancheta(area, true, vv); } else if (ab === 'pai') painel(); else cfg(); }
      function aulas() {
        area.appendChild(enmCalendario(d, true));
        area.appendChild(el('div', { cls: 'section-label', txt: 'Aulões com horário e local' }));
        if (d.gestao) { var nb = el('button', { txt: '+ Novo aulão' }); nb.onclick = function () { formAulao(null); }; area.appendChild(nb); }
        if (!d.aulas.length) area.appendChild(el('div', { cls: 'muted', style: 'margin-top:10px', txt: 'Nenhum aulão com horário marcado.' }));
        d.aulas.forEach(function (a) {
          var k = el('div', { cls: 'ch-c' }, [el('div', { cls: 'ch-h' }, [el('b', { txt: a.area }), el('span', { cls: 'ch-st', txt: chData(a.data) + (a.hora ? ' · ' + a.hora : '') })]), el('div', { cls: 'ch-m', txt: a.local + (a.profNome ? ' · ' + a.profNome : ' · sem professor definido') + ' · ' + a.nVou + ' de ' + d.totalAlunos + ' dizem que vão' })]);
          if (a.prog) k.appendChild(el('div', { cls: 'ch-d', txt: a.prog })); if (a.temArq) k.appendChild(pdfBtn(a));
          if (d.gestao || a.meu) { var pb = el('button', { cls: 'sec ch-f', txt: 'Programação prévia' }); pb.onclick = function () { formProg(a); }; k.appendChild(pb); }
          if (d.gestao) { var eb = el('button', { cls: 'sec ch-f', txt: 'Editar' }); eb.onclick = function () { formAulao(a); }; var xb = el('button', { cls: 'sec ch-f', txt: 'Apagar' }); xb.onclick = function () { xb.disabled = true; api('enemaulaoapagar', { id: a.id }).then(function () { carrega(); }); }; k.appendChild(el('div', { cls: 'row' }, [eb, xb])); }
          area.appendChild(k);
        });
      }
      function formAulao(a) {
        area.textContent = ''; var sl = el('select'), dt = el('input', { type: 'date' }), hr = el('input', { type: 'time' }), lc = el('input', { type: 'text', maxlength: '60', placeholder: 'Auditório' }), pn = el('input', { type: 'text', maxlength: '60', placeholder: 'Professor responsável (nome)' }), pc = el('input', { type: 'text', maxlength: '12', placeholder: 'Código do professor (opcional, ex.: P012)' }), msg = el('div', { cls: 'msg' });
        var nomes = d.areas.slice(); if (a && nomes.indexOf(a.area) < 0) nomes.push(a.area); nomes.forEach(function (x) { sl.appendChild(el('option', { value: x, txt: x })); }); if (a) { sl.value = a.area; dt.value = a.data; hr.value = a.hora; lc.value = a.local; pn.value = a.profNome; pc.value = a.profId || ''; }
        var sv = el('button', { cls: 'btn-primary', txt: 'Salvar aulão' }), vl = el('button', { cls: 'sec', txt: 'Cancelar' }); vl.onclick = carrega;
        sv.onclick = function () { sv.disabled = true; api('enemaulao', { id: a ? a.id : '', area: sl.value, data: dt.value, hora: hr.value, local: lc.value, profNome: pn.value, profId: pc.value }).then(function (r) { sv.disabled = false; if (!r.ok) { msg.textContent = r.msg; return; } carrega(); }).catch(function () { sv.disabled = false; msg.textContent = 'Sem conexão.'; }); };
        area.appendChild(el('div', { cls: 'ch-form' }, [el('label', { txt: 'Área' }), sl, el('label', { txt: 'Data' }), dt, el('label', { txt: 'Horário' }), hr, el('label', { txt: 'Local' }), lc, el('label', { txt: 'Professor responsável' }), pn, pc, el('div', { cls: 'muted', txt: 'Com o código, o professor consegue postar a programação prévia dele mesmo.' }), sv, vl, msg]));
      }
      function formProg(a) {
        area.textContent = ''; var tx = el('textarea', { rows: '6', maxlength: '1500', placeholder: 'O que será resolvido, assuntos a revisar, questões para ver antes…' }), fi = el('input', { type: 'file', accept: 'application/pdf,.pdf' }), msg = el('div', { cls: 'msg' }); tx.value = a.prog || '';
        var sv = el('button', { cls: 'btn-primary', txt: 'Salvar programação' }), vl = el('button', { cls: 'sec', txt: 'Cancelar' }); vl.onclick = carrega;
        sv.onclick = function () { sv.disabled = true; function manda(b, n) { api('enemprog', { id: a.id, prog: tx.value, arquivo: b, arquivoNome: n }).then(function (r) { sv.disabled = false; if (!r.ok) { msg.textContent = r.msg; return; } toast('Programação salva'); carrega(); }).catch(function () { sv.disabled = false; msg.textContent = 'Sem conexão.'; }); } var f = fi.files && fi.files[0]; if (f) { if (f.size > 5 * 1024 * 1024) { sv.disabled = false; msg.textContent = 'O PDF passou de 5 MB.'; return; } lerB64(f).then(function (b) { manda(b, f.name); }); } else manda('', ''); };
        area.appendChild(el('div', { cls: 'ch-form' }, [el('div', { cls: 'ch-t', txt: 'Programação · ' + a.area }), el('label', { txt: 'Texto' }), tx, el('label', { txt: 'PDF (opcional, até 5 MB)' }), fi, sv, vl, msg]));
      }
      function painel() {
        area.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
        api('enempainel').then(function (p) {
          area.textContent = '';
          var R = p.resumo || { pre: 0, conf: 0, pend: 0 };
          function pc(x) { return x.pre ? Math.round(100 * x.conf / x.pre) : 0; }
          var g = el('div', { cls: 'ch-c' }, [el('div', { cls: 'ch-h' }, [el('b', { txt: 'Confirmação da inscrição' }), el('span', { cls: 'ch-st am', txt: R.conf + ' de ' + R.pre })]),
            barrasV(p.series.map(function (x) { return { rot: x.serie + 'º Ano (' + x.conf + ' de ' + x.pre + ')', pct: pc(x) }; }), 110)]);
          area.appendChild(g);
          var rp = el('button', { cls: 'btn-primary', style: 'margin-top:10px', txt: 'Gerar relatório em PDF' }); rp.onclick = function () { rp.disabled = true; enmRelatorioPdf(p, { ano: an0, series: serieV }); setTimeout(function () { rp.disabled = false; }, 2500); }; area.appendChild(rp);
          // Turmas: botao unico Recolher / Expandir
          var lista = el('div', { cls: 'turmas-lista' }), rb = el('button', { cls: 'btn-recolher', txt: 'Recolher' });
          rb.onclick = function () { var rec = lista.classList.toggle('recolhida'); rb.textContent = rec ? 'Expandir' : 'Recolher'; rb.setAttribute('aria-expanded', rec ? 'false' : 'true'); };
          area.appendChild(el('div', { cls: 'term-cab' }, [el('strong', { txt: 'Turmas' }), rb]));
          p.turmas.forEach(function (t) { var k = el('div', { cls: 'ch-c' }, [el('div', { cls: 'ch-h' }, [el('b', { txt: t.turma }), el('span', { cls: 'ch-st ' + (t.sim === t.total ? 'ok' : 'am'), txt: t.sim + ' de ' + t.total })])]); if (t.faltam.length) { var dd = el('details'); dd.appendChild(el('summary', { txt: 'Quem ainda não confirmou (' + t.faltam.length + ')' })); dd.appendChild(el('div', { cls: 'ch-d', txt: t.faltam.join(', ') })); k.appendChild(dd); } lista.appendChild(k); });
          area.appendChild(lista);
          if (p.aulas.length) area.appendChild(el('div', { cls: 'ch-c' }, [el('div', { cls: 'ch-t', txt: 'Esquenta do aulão, por área' }), barrasV(p.aulas.map(function (a) { return { rot: a.area, pct: a.total ? Math.round(100 * a.n / a.total) : 0 }; }), 90)]));
          // Relatorio para a Gestao (so totais; o arquivo e o PDF)
          area.appendChild(el('div', { cls: 'term-gestao' }, [el('strong', { txt: 'Gestão — Dados de Pré-inscritos e Confirmados' }), el('div', { cls: 'term-res' }, [el('span', {}, [el('b', { txt: String(R.pre) }), el('small', { txt: 'Pré-inscritos' })]), el('span', {}, [el('b', { txt: String(R.conf) }), el('small', { txt: 'Confirmados' })]), el('span', {}, [el('b', { txt: String(R.pend) }), el('small', { txt: 'Pendentes' })])]), el('small', { cls: 'muted', txt: 'Todo aluno das séries liberadas já entra como pré-inscrito. Só vira confirmado quando ele marca no aplicativo.' })]));
        }).catch(function () { area.textContent = 'Sem conexão.'; });
      }
      function cfg() {
        var c = d.cfg, ativas = {}, link = c.link || '', aviso = c.aviso || '', dts = { ini: c.insIni || '', fim: c.insFim || '', p1: c.prova1 || '', p2: c.prova2 || '' };
        (c.areas || []).forEach(function (id) { ativas[id] = 1; });
        // fonte unica de verdade: ligar/desligar uma area muda na hora os chips e o calendario da aba Aulões; nada e apagado do banco
        function sincAreas() { d.areasDef = d.areasTodas.filter(function (a) { return ativas[a.id]; }); d.areas = d.areasDef.map(function (a) { return a.nome; }); }
        var msg = el('div', { cls: 'msg' });
        function fmt(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
        function row(rot, ctl) { return el('div', { cls: 'ios-row' }, [el('span', { txt: rot }), ctl]); }
        function pillData(chave) {
          var t = el('span', { txt: dts[chave] ? fmt(dts[chave]) : 'Definir', cls: dts[chave] ? '' : 'sem' }), i = el('input', { type: 'date', cls: 'ov' }); i.value = dts[chave];
          i.onchange = function () { dts[chave] = i.value; t.textContent = i.value ? fmt(i.value) : 'Definir'; t.className = i.value ? '' : 'sem'; };
          i.onclick = function () { try { if (i.showPicker) i.showPicker(); } catch (e) { } };
          return el('label', { cls: 'pill-btn' }, [t, i]);
        }
        function pillAno() {
          var t = el('span', { txt: (an0 || 'Definir') + ' ▾' }), se = el('select', { cls: 'ov' }), y0 = new Date().getFullYear(), ys = [], k;
          for (k = y0; k <= y0 + 6; k++) ys.push(String(k)); if (an0 && ys.indexOf(an0) < 0) ys.unshift(an0);
          ys.forEach(function (y) { se.appendChild(el('option', { value: y, txt: y })); }); se.value = an0 || String(y0 + 1) ; if (!an0) an0 = '';
          se.onchange = function () { an0 = se.value; t.textContent = an0 + ' ▾'; faixa(); };
          return el('label', { cls: 'pill-btn' }, [t, se]);
        }
        var linkIn = el('input', { type: 'text', cls: 'ios-field', maxlength: '300', placeholder: 'https://…' }), avIn = el('input', { type: 'text', cls: 'ios-field', maxlength: '200', placeholder: 'Aviso curto para os alunos (opcional)' });
        linkIn.value = link; avIn.value = aviso;
        var linkEd = el('div', { cls: 'ios-row-sub', style: 'display:none;padding-left:14px' }, [linkIn]), avEd = el('div', { cls: 'ios-row-sub', style: 'display:none;padding-left:14px' }, [avIn]);
        function curto(u) { u = String(u || '').replace(/^https?:\/\//, ''); return u.length > 20 ? u.slice(0, 18) + '… ›' : u + ' ›'; }
        var lkB = el('button', { cls: 'pill-btn', txt: curto(link) }), avB = el('button', { cls: 'pill-btn', txt: aviso ? 'Editar ›' : 'Opcional ›' });
        lkB.onclick = function () { linkEd.style.display = linkEd.style.display === 'none' ? '' : 'none'; }; linkIn.oninput = function () { link = linkIn.value; lkB.textContent = curto(link); };
        avB.onclick = function () { avEd.style.display = avEd.style.display === 'none' ? '' : 'none'; }; avIn.oninput = function () { aviso = avIn.value; avB.textContent = aviso ? 'Editar ›' : 'Opcional ›'; };
        area.appendChild(el('div', { cls: 'section-label', txt: 'Configuração geral' }));
        area.appendChild(el('div', { cls: 'ios-group' }, [row('Ano do ENEM', pillAno()), row('Link da inscrição (INEP)', lkB), linkEd, row('Aviso para os alunos', avB), avEd]));
        area.appendChild(el('div', { cls: 'section-label', txt: 'Cronograma oficial' }));
        area.appendChild(el('div', { cls: 'ios-group' }, [row('Inscrição: início', pillData('ini')), row('Inscrição: fim', pillData('fim')), row('Prova do 1º dia', pillData('p1')), row('Prova do 2º dia', pillData('p2'))]));
        // chave seletora de series: Todos / 1o / 2o / 3o ano (mesmo modelo das areas)
        var serSw = {}, swTodos;
        function sincSer() { swTodos.input.checked = [1, 2, 3].every(function (n) { return serieV.indexOf(n) >= 0; }); faixa(); }
        swTodos = iosSw([1, 2, 3].every(function (n) { return serieV.indexOf(n) >= 0; }), function (v) { serieV.length = 0; (v ? [1, 2, 3] : [2, 3]).forEach(function (n) { serieV.push(n); serSw[n].input.checked = serieV.indexOf(n) >= 0; }); faixa(); });
        var gs = el('div', { cls: 'ios-group' }, [el('div', { cls: 'ios-row' }, [el('span', { cls: 'ar-n' }, [el('i', { cls: 'ar-dot', style: 'background:#0F2942' }), el('span', { txt: 'Todos' })]), swTodos.box])]);
        [1, 2, 3].forEach(function (n) {
          serSw[n] = iosSw(serieV.indexOf(n) >= 0, function (v) { var k = serieV.indexOf(n); if (v && k < 0) serieV.push(n); if (!v && k >= 0) serieV.splice(k, 1); serieV.sort(); sincSer(); });
          gs.appendChild(el('div', { cls: 'ios-row' }, [el('span', { cls: 'ar-n' }, [el('i', { cls: 'ar-dot', style: 'background:#0066B3' }), el('span', { txt: n + 'º ano' })]), serSw[n].box]));
        });
        area.appendChild(el('div', { cls: 'section-label', txt: 'Séries no ENEM (Termômetro e aulão)' })); area.appendChild(gs);
        area.appendChild(el('div', { cls: 'section-label', txt: 'Áreas do aulão (chaves do Trio Gestor)' }));
        var gr = el('div', { cls: 'ios-group' });
        d.areasTodas.forEach(function (a) {
          var multi = a.discs.length > 1, sub = el('div', { cls: 'ios-row-sub', style: (ativas[a.id] && multi) ? '' : 'display:none' });
          a.discs.forEach(function (x) { sub.appendChild(el('span', { cls: 'chip' }, [el('i', { cls: 'dt', style: 'background:#1c1c1e' }), el('span', { txt: x.n })])); });
          var sw = iosSw(!!ativas[a.id], function (v) { if (v) ativas[a.id] = 1; else delete ativas[a.id]; sub.style.display = (v && multi) ? '' : 'none'; sincAreas(); });
          gr.appendChild(el('div', { cls: 'ios-row' }, [el('span', { cls: 'ar-n' }, [el('i', { cls: 'ar-dot', style: 'background:' + a.cor }), el('span', { txt: a.nome })]), sw.box])); gr.appendChild(sub);
        });
        area.appendChild(gr);
        var sv = el('button', { cls: 'btn-primary', txt: 'Salvar e Publicar Configurações' }); sv.onclick = function () { sv.disabled = true; api('enemcfg', { link: link, ano: an0, ativo: ativoV, insIni: dts.ini, insFim: dts.fim, prova1: dts.p1, prova2: dts.p2, aviso: aviso, areas: Object.keys(ativas), series: serieV }).then(function (r) { sv.disabled = false; msg.textContent = r.ok ? 'Salvo.' : r.msg; if (r.ok) { toast('Configurações publicadas'); carrega(); } }).catch(function () { sv.disabled = false; msg.textContent = 'Sem conexão.'; }); };
        area.appendChild(sv); area.appendChild(msg);
      }
      des();
    }
    carrega();
  }
  var FRASES_ALUNO = ['Cada tarefa entregue hoje é um passo para o seu amanhã.', 'Quem constrói um pouco todo dia chega longe.', 'Pergunte, tente, erre, aprenda: é assim que se cresce.', 'Você é protagonista da sua história. Escreva um bom capítulo hoje.', 'Pequenas vitórias fazem grandes formaturas.', 'Constância vence talento quando o talento não se esforça.', 'Hoje é um ótimo dia para entregar o seu melhor.', 'Quem ajuda a turma, cresce junto com ela.', 'Organização é o primeiro passo da conquista.', 'O que construímos hoje definirá nosso amanhã.'];
  function primeiroNome(n) { var p = String(n || '').trim().split(/\s+/)[0] || ''; return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : ''; }
  function telaDiarioAluno() {
    limpaTimers(); subLimpa(); $app.textContent = ''; $app.appendChild(topo('Meu diário'));
    var h = new Date().getHours(), sd = h < 12 ? 'Bom dia' : (h < 18 ? 'Boa tarde' : 'Boa noite'), dia = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
    var p = el('div', { cls: 'pane ad' });
    var __hero = el('div', { cls: 'hero-a' }, [el('img', { cls: 'hero-logo', src: 'icons/logo-cempfb.png', alt: 'CEMPFB' }), el('span', { cls: 'hav', txt: iniciais(S.nome).toUpperCase() }), el('div', { cls: 'htx' }, [el('small', { txt: sd + ',' }), el('b', { txt: primeiroNome(S.nome) || 'estudante' }), el('em', { txt: FRASES_ALUNO[dia % FRASES_ALUNO.length] })])]);
    p.appendChild(__hero); p.appendChild(enemCard());   // ENEM ativado: o card sobe para logo abaixo da saudacao
    var hoje = el('div', { cls: 'hoje' }, [el('div', { cls: 'hj-t', txt: 'Para você hoje' }), el('div', { cls: 'hj-l' }, [el('span', { cls: 'muted', txt: 'Verificando…' })])]); p.appendChild(hoje);
    p.appendChild(prazosCard());
    p.appendChild(novidadesCard());
    p.appendChild(pushCartao());
    var badges = {};
    function tile(ico, cor, tit, desc, fn, chave, largo) {
      var ic = el('span', { cls: 'tl-i', style: 'background:' + cor + '22;color:' + cor }); if (ico === 'enem') ic.appendChild(el('img', { src: ENM_IMG, alt: '', style: 'height:26px;width:auto;display:block' })); else if (ICO[ico]) ic.appendChild(icone(ico, 26)); else ic.textContent = ico;
      var b = el('button', { cls: 'tl' + (largo ? ' w' : ''), style: 'border-left:5px solid ' + cor }, [ic, el('span', { cls: 'tl-x' }, [el('b', { txt: tit }), el('small', { txt: desc })]), el('span', { cls: 'tl-ch', style: 'color:' + cor, txt: '›' })]); b.onclick = fn; if (chave) badges[chave] = b; return b;
    }
    function selo(chave, n) { var b = badges[chave]; if (!b || !n) return; b.insertBefore(el('span', { cls: 'bd', txt: String(n) }), b.querySelector('.tl-ch')); }
    if (pmPend()) { var bq = el('button', { cls: 'prim', style: 'margin-top:12px;width:100%', txt: '▣ Você recebeu uma lista de material: abrir e copiar' }); bq.onclick = function () { telaMaterial(); }; p.appendChild(bq); }
    p.appendChild(el('div', { cls: 'sec-t', style: 'margin-top:16px', txt: 'Meu diário ' + anoAtual() }));
    p.appendChild(el('div', { cls: 'tiles' }, [
      tile('aviso', '#0B1F4B', 'Mural escolar', 'Avisos, documentos e a semana da escola', function () { subDe(telaMural, telaDiarioAluno); }, 'mu', true),
      tile('boletim', '#7C3AED', 'Meu boletim', 'Notas e médias', function () { subDe(telaNotas, telaDiarioAluno); }),
      tile('aviso', '#EF6C00', 'Mensagens', 'Avisos da escola', function () { subDe(telaAvisos, telaDiarioAluno); }, 'av'),
      tile('aviso', '#7A1F2B', 'Conselho de Classe', 'Decisões da escola em vigor', telaConselhoAluno),
      tile('camisaM', '#0F766E', 'Eventos', 'Camisa, rifas, trabalhos', function () { subDe(telaEventos, telaDiarioAluno); }),
      tile('doc', '#0288D1', 'Meus trabalhos', 'Enviar ao professor', telaTrabAluno, 'tr'),
      tile('chamada', '#0B1F4B', 'Horário da semana', 'Suas aulas de cada dia', telaHorario, 'hr'),
      tile('chamada', '#C62828', 'Calendário da turma', 'Provas, trabalhos e entregas', telaCalAluno),
      tile('trilha', '#2563EB', 'Trilha do bimestre', 'Seus marcos, semana a semana', telaTrilha),
      tile('plantao', '#0E7490', 'Plantão com professor', 'Reserve um horário para tirar dúvida', telaPlantao),
      tile('local', '#4D7C0F', 'Onde fica', 'Salas, quadras e auditório', telaEspacos),
      tile('tertulia', '#7C3AED', 'Tertúlia', 'Textos para ler e debater com a turma', telaTertulia),
      tile('chamado', '#B45309', 'Infraestrutura e Conservação', 'Sugerir melhoria ou, se for líder, abrir chamado', telaChamados),
      tile('chamada', '#1E7B4F', 'Material do trabalho', 'O que preciso e quanto custa', telaMaterial),
      tile('pesquisa', '#BE185D', 'Pesquisa', 'Dê a sua opinião', function () { subDe(telaPesqAluno, telaDiarioAluno); }),
      tile('som', '#475569', 'Teste de rede', 'Velocidade do app', telaRede)]));
    $app.appendChild(p);
    swLer('home', function () { return Promise.all([api('avisos').catch(function () { return { itens: [] }; }), api('trabalunolista').catch(function () { return { itens: [] }; }), api('murallista').catch(function () { return { naoLidos: 0 }; }), api('horariomud').catch(function () { return { itens: [] }; })]); }, function (rs) {
      selo('mu', rs[2].naoLidos || 0); var nH = hrNovos(rs[3].itens).length; selo('hr', nH);
      var v = avVisto(), nA = rs[0].itens.filter(function (a) { return a.ts > v; }).length, dev = rs[1].itens.filter(function (t) { return t.status === 'DEVOLVIDO'; }).length, ag = rs[1].itens.filter(function (t) { return t.status === 'ENVIADO'; }).length, l = hoje.querySelector('.hj-l'); l.textContent = '';
      selo('av', nA); selo('tr', dev);
      function chip(t, c, fn) { var b = el('button', { cls: 'hj-c ' + c, txt: t }); b.onclick = fn; l.appendChild(b); }
      if (nH) chip(nH === 1 ? 'O horário da sua turma mudou' : nH + ' mudanças no horário da sua turma', 'a', telaHorario);
      if (dev) chip(dev + (dev === 1 ? ' trabalho devolvido para refazer' : ' trabalhos devolvidos para refazer'), 'rec', telaTrabAluno);
      var mE = rs[2].naoLidosEscola || 0, mT = rs[2].naoLidosTurma || 0;
      if (mE) chip(mE + (mE === 1 ? ' card novo no mural da escola' : ' cards novos no mural da escola'), 'a', function () { murEstado.pasta = 'escola'; subDe(telaMural, telaDiarioAluno); });
      if (mT) chip(mT + (mT === 1 ? ' card novo no mural da sua turma' : ' cards novos no mural da sua turma'), 'a', function () { murEstado.pasta = 'turma'; subDe(telaMural, telaDiarioAluno); });
      if (nA) chip(nA + (nA === 1 ? ' aviso novo' : ' avisos novos'), 'a', function () { subDe(telaAvisos, telaDiarioAluno); });
      if (ag) chip(ag + (ag === 1 ? ' trabalho aguardando o professor' : ' trabalhos aguardando o professor'), 'b', telaTrabAluno);
      if (!l.children.length) l.appendChild(el('span', { cls: 'hj-ok', txt: '✔ Tudo em dia. Bom estudo!' }));
    });
  }
  // ---- periodo: turma (esquerda) + ficha do aluno (direita) ----
  function iniciais(n) { var p = String(n).trim().split(/\s+/); return ((p[0] || '')[0] || '') + ((p.length > 1 ? p[p.length - 1][0] : '') || ''); }
  function chipSit(l) { var st = l.media === '' ? 'EM ANDAMENTO' : l.sit; return sitCls(st); }
  function chaveSvg() {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 100 16'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'chave');
    var p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', chavePath()); p.setAttribute('fill', 'none'); p.setAttribute('stroke', '#9AA6C4'); p.setAttribute('stroke-width', '2.2'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('vector-effect', 'non-scaling-stroke'); svg.appendChild(p); return svg;
  }
  var estreito = function () { return window.matchMedia && window.matchMedia('(max-width:899px)').matches; };
  // ---- periodo: turma (esquerda) + ficha do aluno (direita). Avaliacoes (AV-1, RP-1, AV-2) -> Media ----
  function telaPeriodo(n) {
    limpaTimers(); $app.classList.add('wide'); $app.textContent = ''; $app.appendChild(topo('Diário · ' + n + 'º Período'));
    var cor = PERIODOS[n - 1][0], split = el('div', { cls: 'split' }), esq = el('div', { cls: 'pane esq' }), dir = el('div', { cls: 'pane dir' });
    dir.appendChild(el('div', { cls: 'vazio', txt: 'Toque em um estudante para abrir a ficha.' })); split.appendChild(esq); split.appendChild(dir); $app.appendChild(split);
    esq.appendChild(el('div', { cls: 'faixa', style: 'background:' + cor }, [el('b', { txt: n + 'º Período' }), el('span', { txt: String(anoAtual()) })]));
    var lista = el('div'), fil = el('div', { txt: 'Carregando…', cls: 'muted' }); esq.appendChild(fil); esq.appendChild(lista);
    api('filtros').then(function (d) {
      var F = d.filtros.filter(function (f) { return String(f.bim) === String(n); });
      if (!F.length) { fil.textContent = 'Ainda não há notas publicadas neste período.'; return; }
      var sT = el('select'), sC = el('select');
      function opt(x, v) { x.textContent = ''; v.forEach(function (y) { x.appendChild(el('option', { value: y, txt: y })); }); }
      function cT() { opt(sC, uniq(F.filter(function (f) { return f.turma === sT.value; }).map(function (f) { return f.comp; }))); carregar(); }
      opt(sT, uniq(F.map(function (f) { return f.turma; }))); sT.onchange = cT; sC.onchange = carregar;
      fil.textContent = ''; fil.className = 'filtros'; fil.appendChild(el('div', {}, [el('label', { txt: 'Turma' }), sT])); fil.appendChild(el('div', {}, [el('label', { txt: 'Componente' }), sC]));
      function carregar() {
        lista.textContent = ''; lista.appendChild(el('div', { cls: 'muted', txt: 'Carregando…' }));
        api('boletim', { turma: sT.value, comp: sC.value, bim: String(n) }).then(function (b) {
          lista.textContent = ''; var L = b.linhas, N = L.length, tem = function (v) { return num(v) !== null; }, filtro = '';
          var nums = L.map(function (l) { return num(l.media); }).filter(function (x) { return x !== null; }), med = nums.length ? nums.reduce(function (x, y) { return x + y; }, 0) / nums.length : null, mdn = mediana(nums), r = b.resumo;
          var kfil = '', kbtn = {};
          var KP = [['Estudantes', r.n, '', '#1E88E5'], ['Aprovados', r.apr, 'apr', '#2E7D32'], ['Recuperação', r.rec, 'rec', '#EF6C00'], ['A lançar', r.pend, 'pend', '#7C3AED'], ['Média da turma', fmt(med), null], ['Mediana', fmt(mdn), null]];
          lista.appendChild(el('div', { cls: 'kpis6' }, KP.map(function (k) {
            var b = el(k[2] === null ? 'div' : 'button', { cls: 'kp' + (k[2] === null ? '' : ' kpb'), style: k[3] ? '--kc:' + k[3] : '' }, [el('b', { txt: k[1] }), el('span', { txt: k[0] })]);
            if (k[2] !== null) { kbtn[k[2]] = b; b.onclick = function () { kfil = (kfil === k[2] || k[2] === '') ? '' : k[2]; filtro = ''; marca(); pintar(); if (kfil) { try { rowsBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { } } }; }
            return b;
          })));
          function marca() { Object.keys(kbtn).forEach(function (x) { kbtn[x].classList.toggle('on', x !== '' && x === kfil); }); }
          // Avaliacoes: chave abracando AV-1, RP-1 e AV-2 que levam a Media
          var conv = L.filter(function (l) { return String(l.sit).indexOf('RECUPERA') === 0 || tem(l.rp1); });
          var AV = [['av1', 'AV-1', '#1E88E5', L.filter(function (l) { return tem(l.av1); }).length, N], ['rp1', 'RP-1', '#EF6C00', conv.filter(function (l) { return tem(l.rp1); }).length, conv.length], ['av2', 'AV-2', '#7C3AED', L.filter(function (l) { return tem(l.av2); }).length, N]];
          var avl = el('div', { cls: 'avl' }), top = el('div', { cls: 'avl-top' }, [el('span', { txt: 'Avaliações' })]); top.appendChild(chaveSvg()); avl.appendChild(top);
          var pills = {}, rowsBox = el('div'), dica = el('div', { cls: 'muted', style: 'margin:6px 2px 2px' });
          AV.forEach(function (a) {
            var pb = el('button', { cls: 'pill', style: 'background:' + a[2] + '22;color:' + a[2] }, [el('b', { txt: a[1] }), el('span', { txt: a[3] + '/' + a[4] })]); pills[a[0]] = [pb, a[2]];
            pb.onclick = function () { filtro = filtro === a[0] ? '' : a[0]; kfil = ''; marca(); AV.forEach(function (x) { var p = pills[x[0]]; p[0].classList.toggle('on', filtro === x[0]); p[0].style.background = filtro === x[0] ? x[2] : x[2] + '22'; p[0].style.color = filtro === x[0] ? '#fff' : x[2]; }); pintar(); }; avl.appendChild(pb);
          });
          avl.appendChild(el('div', { cls: 'pill fim' }, [el('b', { txt: '= Média' }), el('span', { txt: nums.length + '/' + N })]));
          lista.appendChild(avl); lista.appendChild(dica); lista.appendChild(rowsBox);
          function pintar() {
            rowsBox.textContent = '';
            var vis = L.filter(function (l) {
              if (kfil === 'apr') return l.sit === 'APROVADO'; if (kfil === 'rec') return String(l.sit).indexOf('RECUPERA') === 0; if (kfil === 'pend') return !!l.pend;
              if (!filtro) return true; if (filtro === 'rp1') return conv.indexOf(l) >= 0 && !tem(l.rp1); return !tem(l[filtro]);
            });
            if (kfil) { dica.textContent = 'Mostrando ' + vis.length + ' em “' + { apr: 'Aprovados', rec: 'Recuperação', pend: 'A lançar' }[kfil] + '”. Toque no cartão de novo para ver todos · toque em um nome para abrir a ficha.'; }
            else dica.textContent = filtro ? 'Mostrando ' + vis.length + ' sem ' + (filtro === 'rp1' ? 'RP-1 (entre os convocados)' : filtro === 'av1' ? 'AV-1' : 'AV-2') + '. Toque de novo no botão para ver todos.' : 'Toque em AV-1, RP-1 ou AV-2 para ver quem ainda não tem a nota.';
            vis.forEach(function (l) {
              var c = chipSit(l), row = el('button', { cls: 'lin' }, [el('span', { cls: 'av', style: 'background:' + cor + '22;color:' + cor, txt: iniciais(l.nome) }), el('span', { cls: 'nm' }, [el('b', { txt: l.nome }), el('small', { cls: c, txt: l.pend ? l.pend : (l.media === '' ? 'EM ANDAMENTO' : l.sit) })]), el('span', { cls: 'md ' + c, txt: fmt(l.media) })]);
              row.onclick = function () {
                var all = rowsBox.querySelectorAll('.lin'); for (var i = 0; i < all.length; i++) all[i].classList.remove('sel'); row.classList.add('sel');
                if (estreito() && !split.classList.contains('ver')) pushCamada(function () { split.classList.remove('ver'); });
                split.classList.add('ver'); renderFicha(dir, l.mat, voltaCamada, { nome: l.nome, turma: sT.value }); window.scrollTo(0, 0);
              };
              rowsBox.appendChild(row);
            });
          }
          pintar();
          lista.appendChild(botaoCor('📄 Boletim da turma · PDF / JPG', cor, function () { saidaDoc(boletimDoc(b, sT.value, sC.value, n), 'Boletim_' + sT.value + '_' + sC.value + '_' + n + 'periodo_' + anoAtual()); }));
        }).catch(function (e) { lista.textContent = ''; lista.appendChild(erroBox(e)); });
      }
      cT();
    }).catch(function (e) { fil.textContent = ''; fil.appendChild(erroBox(e)); });
  }
  // Ficha do aluno na tela: notas por periodo + media da turma + frequencia + PDF / JPG / QR
  function renderFicha(box, mat, volta, ref) {
    box.textContent = ''; box.appendChild(el('div', { cls: 'muted', txt: 'Carregando a ficha…' }));
    api('diarioaluno', { mat: mat }).catch(function (e) {
      if (e && e.message === 'ACAO_INVALIDA' && ref && ref.turma) return fichaViaBoletim(mat, ref.turma, ref.nome);
      throw e;
    }).then(function (d) {
      box.textContent = ''; if (!d.ok) { box.appendChild(el('div', { txt: d.msg })); return; }
      if (volta) { var vb = el('button', { cls: 'sec so-estreito', txt: '← Turma' }); vb.onclick = volta; box.appendChild(vb); }
      var ms = d.linhas.map(function (l) { return num(l.media); }).filter(function (x) { return x !== null; }), mg = ms.length ? ms.reduce(function (x, y) { return x + y; }, 0) / ms.length : null;
      box.appendChild(el('div', { cls: 'fh' }, [el('span', { cls: 'av g', txt: iniciais(d.nome) }), el('div', {}, [el('b', { cls: 'fn', txt: d.nome }), el('div', { cls: 'muted', txt: 'Matrícula ' + d.mat + ' · ' + d.turma })]), el('div', { cls: 'mg' }, [el('b', { txt: fmt(mg) }), el('span', { txt: 'média geral' })])]));
      var acoes = el('div', { cls: 'acoes' }), nome = 'Ficha_' + d.nome + '_' + anoAtual();
      acoes.appendChild(botaoCor('📄 PDF', '#C62828', function () { saidaDoc(fichaDoc(d, true), nome); }));
      acoes.appendChild(botaoCor('🖼 JPG', '#2E7D32', function () { saidaDoc(fichaDoc(d, true), nome); }));
      acoes.appendChild(botaoCor('▣ QR', '#1E88E5', function () { qrJanela(d); }));
      box.appendChild(acoes); blocoFreq(box, d.faltas);
      if (!d.linhas.length) { box.appendChild(el('div', { cls: 'vazio', txt: 'Sem notas publicadas para este aluno.' })); return; }
      var bims = {}; d.linhas.forEach(function (l) { (bims[l.bim] = bims[l.bim] || []).push(l); });
      Object.keys(bims).sort().forEach(function (b) {
        var cor = PERIODOS[Math.max(0, Math.min(3, Number(b) - 1))][0];
        box.appendChild(el('div', { cls: 'bh', style: 'color:' + cor }, [el('i', { style: 'background:' + cor }), document.createTextNode(b + 'º Período')]));
        bims[b].forEach(function (l) {
          var st = l.media === '' ? 'EM ANDAMENTO' : l.sit, c = sitCls(st);
          box.appendChild(el('div', { cls: 'comp' }, [
            el('div', { cls: 'ct' }, [el('b', { txt: l.comp }), el('span', { cls: 'tag ' + c, txt: l.pend ? l.pend : st })]),
            el('div', { cls: 'nt' }, [el('span', { txt: 'AV-1 ' + fmt(l.av1) }), el('span', { txt: 'RP-1 ' + fmt(l.rp1) }), el('span', { txt: 'AV-2 ' + fmt(l.av2) }), el('span', { cls: 'm ' + c, txt: 'Média ' + fmt(l.media) }), el('span', { cls: 'tm', txt: 'Turma ' + fmt(l.turmaMedia) })])]));
        });
      });
      box.appendChild(el('div', { cls: 'muted', style: 'margin-top:8px', txt: 'A média da turma aparece só para o professor. Dados atualizados em ' + (d.atualizado || '—') + '.' }));
    }).catch(function (e) { box.textContent = ''; box.appendChild(erroBox(e)); });
  }
  function blocoFreq(box, fl) {
    if (!fl) return; var sf = sitFreq(fl);
    var c = el('div', { cls: 'comp' }, [el('div', { cls: 'ct' }, [el('b', { txt: 'Frequência' }), el('span', { cls: 'tag ' + sf.c, txt: sf.t })]),
      el('div', { cls: 'nt' }, [el('span', { txt: 'F ' + fl.F }), el('span', { txt: 'FJ ' + fl.FJ }), el('span', { txt: 'AT ' + fl.AT }), el('span', { txt: 'ATR ' + fl.ATR }), el('span', { cls: 'm', txt: 'Faltas (F+FJ) ' + fl.faltas + (fl.pct !== null && fl.pct !== undefined ? ' · ' + pctTxt(fl.pct) : '') })])]);
    if (fl.lista && fl.lista.length) c.appendChild(el('div', { cls: 'muted', style: 'margin-top:6px;font-size:11px', txt: 'Últimos registros: ' + fl.lista.slice(-4).reverse().map(function (x) { return x.data.slice(0, 5) + ' ' + x.tipo + (x.obs ? ' (' + x.obs + ')' : ''); }).join(' · ') }));
    box.appendChild(c);
  }
  // ---- Relatorio de faltas (turma) ----
  var MESES = ['Todo o ano', 'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  function telaFaltas() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('Relatório de faltas'));
    var pane = el('div', { cls: 'pane' }), out = el('div'); $app.appendChild(pane); pane.appendChild(el('div', { cls: 'sec-t', txt: 'Faltas, justificativas, atestados e atrasos' })); pane.appendChild(out); out.textContent = 'Carregando…';
    api('filtros').then(function (d) {
      var sT = el('select'), sM = el('select'), box = el('div', { cls: 'filtros' }), res = el('div');
      uniq(d.filtros.map(function (f) { return f.turma; })).forEach(function (t) { sT.appendChild(el('option', { value: t, txt: t })); });
      MESES.forEach(function (m, i) { sM.appendChild(el('option', { value: i ? String(i) : '', txt: m })); });
      box.appendChild(el('div', {}, [el('label', { txt: 'Turma' }), sT])); box.appendChild(el('div', {}, [el('label', { txt: 'Mês' }), sM]));
      out.textContent = ''; out.appendChild(box); out.appendChild(res);
      function carregar() {
        res.textContent = 'Carregando…';
        api('faltasturma', { turma: sT.value, mes: sM.value }).then(function (f) {
          res.textContent = ''; var t = f.total;
          res.appendChild(el('div', { cls: 'kpis6' }, [['Faltas (F)', t.F], ['Justificadas (FJ)', t.FJ], ['Atestados (AT)', t.AT], ['Atrasos (ATR)', t.ATR]].map(function (k) { return el('div', { cls: 'kp' }, [el('b', { txt: k[1] }), el('span', { txt: k[0] })]); })));
          if (!f.aulas) res.appendChild(el('div', { cls: 'muted', style: 'margin-bottom:8px', txt: 'Para ver o percentual e os alertas (15% e 25%), preencha AULAS_ANO na aba Config da planilha.' }));
          if (!f.itens.length) res.appendChild(el('div', { cls: 'vazio', txt: 'Nenhum estudante nesta turma.' }));
          f.itens.forEach(function (i) {
            var x = i.f, c = x.pct === null ? '' : (x.pct >= 25 ? 'rec' : (x.pct >= 15 ? 'amb' : 'ok'));
            var row = el('button', { cls: 'lin' }, [el('span', { cls: 'av g', txt: iniciais(i.nome) }), el('span', { cls: 'nm' }, [el('b', { txt: i.nome }), el('small', { txt: 'F ' + x.F + ' · FJ ' + x.FJ + ' · AT ' + x.AT + ' · ATR ' + x.ATR + (x.pct !== null ? ' · ' + pctTxt(x.pct) : '') })]), el('span', { cls: 'md ' + c, txt: String(x.faltas) })]);
            row.onclick = function () { var sh = janela('Ficha do aluno'), inner = el('div'); sh.appendChild(inner); renderFicha(inner, i.mat, null, { nome: i.nome, turma: sT.value }); }; res.appendChild(row);
          });
          if (f.itens.length) res.appendChild(botaoCor('📄 Relatório de faltas · PDF / JPG', '#0288D1', function () {
            pdfBoletim('Relatório de Faltas', f.turma + ' · ' + (sM.value ? MESES[Number(sM.value)] + ' de ' + anoAtual() : 'ano letivo ' + anoAtual()) + ' · Prof. ' + S.nome, ['Estudante', 'F', 'FJ', 'AT', 'ATR', 'Faltas', '%', 'Situação'],
              f.itens.map(function (i) { var x = i.f, sf = sitFreq(x); return [i.nome, String(x.F), String(x.FJ), String(x.AT), String(x.ATR), { t: String(x.faltas), cls: x.pct === null ? '' : sf.c }, x.pct === null ? '—' : pctTxt(x.pct), { t: x.pct === null ? '—' : sf.t, cls: x.pct === null ? '' : sf.c }]; }),
              [['Faltas (F)', t.F], ['Justificadas (FJ)', t.FJ], ['Atestados (AT)', t.AT], ['Atrasos (ATR)', t.ATR]], 'F = falta · FJ = falta justificada · AT = atestado · ATR = atraso (não é falta). Faltas computadas = F + FJ.', 'Faltas_' + f.turma + '_' + (sM.value ? 'mes' + sM.value + '_' : '') + anoAtual(), true);
          }));
        }).catch(function (e) { res.textContent = ''; res.appendChild(erroBox(e)); });
      }
      sT.onchange = carregar; sM.onchange = carregar; carregar();
    }).catch(function (e) { out.textContent = ''; out.appendChild(erroBox(e)); });
  }
  function filtroTurma(destino, aoMudar) {
    var box = el('div', { cls: 'card', txt: 'Carregando…' }); destino.appendChild(box);
    api('filtros').then(function (d) {
      var F = d.filtros, sT = el('select'), sC = el('select'), sB = el('select');
      function opt(x, v) { x.textContent = ''; v.forEach(function (y) { x.appendChild(el('option', { value: y, txt: y })); }); }
      function cT() { opt(sC, uniq(F.filter(function (f) { return f.turma === sT.value; }).map(function (f) { return f.comp; }))); cC(); }
      function cC() { opt(sB, uniq(F.filter(function (f) { return f.turma === sT.value && f.comp === sC.value; }).map(function (f) { return f.bim; }))); aoMudar(sT.value, sC.value, sB.value); }
      opt(sT, uniq(F.map(function (f) { return f.turma; }))); sT.onchange = cT; sC.onchange = cC; sB.onchange = function () { aoMudar(sT.value, sC.value, sB.value); };
      box.textContent = ''; [['Turma', sT], ['Componente', sC], ['Bimestre', sB]].forEach(function (x) { box.appendChild(el('label', { txt: x[0] })); box.appendChild(x[1]); }); cT();
    }).catch(function (e) { box.textContent = ''; box.appendChild(erroBox(e)); });
  }
  function telaBoletimAluno() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('Ficha do aluno'));
    var q = el('input', { placeholder: 'Nome do aluno (3 letras ou mais)', autocomplete: 'off' }), lista = el('div'), res = el('div', { cls: 'pane' });
    $app.appendChild(el('div', { cls: 'pane' }, [el('div', { cls: 'sec-t', txt: 'Buscar aluno' }), q, lista])); $app.appendChild(res); res.style.display = 'none';
    var tm = null;
    q.oninput = function () { clearTimeout(tm); tm = setTimeout(function () {
      if (q.value.trim().length < 3) { lista.textContent = ''; return; }
      lista.textContent = ''; lista.appendChild(el('div', { cls: 'muted', txt: 'Buscando…' }));
      api('diarioaluno', { q: q.value }).catch(function (e) { if (e && e.message === 'ACAO_INVALIDA') return buscaViaBoletim(q.value); throw e; }).then(function (d) {
        lista.textContent = ''; if (!d.itens.length) lista.appendChild(el('div', { cls: 'muted', txt: 'Nenhum aluno encontrado.' }));
        d.itens.forEach(function (i) { var b = el('button', { cls: 'lin' }, [el('span', { cls: 'av g', txt: iniciais(i.nome) }), el('span', { cls: 'nm' }, [el('b', { txt: i.nome }), el('small', { txt: i.turma })])]); b.onclick = function () { res.style.display = 'block'; renderFicha(res, i.mat, null, i); res.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; lista.appendChild(b); });
      }).catch(function (e) { lista.textContent = ''; lista.appendChild(erroBox(e)); });
    }, 350); };
  }
  function telaRP1() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('RP-1 · recuperação')); var out = el('div');
    $app.appendChild(el('div', { cls: 'card muted', txt: 'Lista quem está em recuperação e se a RP-1 já foi lançada.' }));
    filtroTurma($app, function (t, c, b) {
      out.textContent = 'Carregando…';
      api('boletim', { turma: t, comp: c, bim: b }).then(function (d) {
        out.textContent = ''; var lista = d.linhas.filter(function (l) { return String(l.sit).indexOf('RECUPERA') === 0; });
        var falta = lista.filter(function (l) { return l.rp1 === '' || l.rp1 === null; }).length;
        var card = el('div', { cls: 'card' }, [el('h2', { txt: lista.length + ' em recuperação · ' + falta + ' sem RP-1 lançada' })]);
        if (!lista.length) card.appendChild(el('div', { txt: 'Ninguém em recuperação nesta turma e componente.' })); else {
          var tb = el('table', {}, [el('tr', {}, [el('th', { cls: 'l', txt: 'Estudante' }), el('th', { txt: 'AV1' }), el('th', { txt: 'AV2' }), el('th', { txt: 'RP1' }), el('th', { txt: 'Média' })])]);
          lista.forEach(function (l) { tb.appendChild(el('tr', {}, [el('td', { cls: 'l', txt: l.nome }), el('td', { txt: fmt(l.av1) }), el('td', { txt: fmt(l.av2) }), el('td', { cls: l.rp1 === '' ? 'rec' : 'ok', txt: l.rp1 === '' ? 'FALTA' : fmt(l.rp1) }), el('td', { txt: fmt(l.media) })])); });
          card.appendChild(tb); var bp = el('button', { style: 'width:100%;margin-top:12px', txt: '📄 Baixar lista de RP-1 em PDF' });
          bp.onclick = function () { pdfBoletim('RP-1 · lista de recuperação', t + ' · ' + c + ' · ' + b + 'º bimestre · Prof. ' + S.nome, ['Estudante', 'AV1', 'AV2', 'RP1', 'Média'], lista.map(function (l) { return [l.nome, fmt(l.av1), fmt(l.av2), { t: l.rp1 === '' ? 'FALTA' : fmt(l.rp1), cls: l.rp1 === '' ? 'rec' : 'ok' }, fmt(l.media)]; }), [['Em recuperação', lista.length], ['Sem RP-1 lançada', falta]], '', 'RP1 ' + t + ' ' + c); };
          card.appendChild(bp);
        }
        out.appendChild(card);
      }).catch(function (e) { out.textContent = ''; out.appendChild(erroBox(e)); });
    }); $app.appendChild(out);
  }
  function telaRastreio() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('Rastreio AV-1 · RP-1 · AV-2')); var out = el('div');
    filtroTurma($app, function (t, c, b) {
      out.textContent = 'Carregando…';
      api('boletim', { turma: t, comp: c, bim: b }).then(function (d) {
        out.textContent = ''; var has = function (v) { return v !== '' && v !== null && v !== undefined; };
        var n = d.linhas.length, sem = { av1: 0, rp1: 0, av2: 0 }; d.linhas.forEach(function (l) { ['av1', 'rp1', 'av2'].forEach(function (k) { if (!has(l[k]) && (k !== 'rp1' || String(l.sit).indexOf('RECUPERA') === 0)) sem[k]++; }); });
        out.appendChild(el('div', { cls: 'kpis' }, [['Estudantes', n], ['Sem AV-1', sem.av1], ['Sem AV-2', sem.av2], ['Sem RP-1', sem.rp1]].map(function (k) { return el('div', { cls: 'kpi' }, [el('b', { txt: k[1] }), el('span', { txt: k[0] })]); })));
        var tb = el('table', {}, [el('tr', {}, [el('th', { cls: 'l', txt: 'Estudante' }), el('th', { txt: 'AV-1' }), el('th', { txt: 'RP-1' }), el('th', { txt: 'AV-2' })])]);
        d.linhas.forEach(function (l) { tb.appendChild(el('tr', {}, [el('td', { cls: 'l', txt: l.nome })].concat(['av1', 'rp1', 'av2'].map(function (k) { return el('td', { cls: has(l[k]) ? 'ok' : (k === 'rp1' && String(l.sit).indexOf('RECUPERA') !== 0 ? 'muted' : 'rec'), txt: has(l[k]) ? fmt(l[k]) : (k === 'rp1' && String(l.sit).indexOf('RECUPERA') !== 0 ? 'n/a' : 'falta') }); })))); });
        out.appendChild(el('div', { cls: 'card' }, [tb, el('div', { cls: 'muted', style: 'margin-top:8px', txt: 'RP-1 só é exigida de quem está em recuperação (n/a = não precisa).' })]));
      }).catch(function (e) { out.textContent = ''; out.appendChild(erroBox(e)); });
    }); $app.appendChild(out);
  }
  // ---------- aluno: QR rotativo ----------
  function desenharQR(texto, alvo) {
    var q = qrcode(0, 'M'); q.addData(texto); q.make(); alvo.src = q.createDataURL(8, 2);
  }
  function telaQR() {
    var img = el('img', { alt: 'QR de presença' }), barra = el('i'), info = el('div', { cls: 'muted', txt: 'Gerando…' }), msg = el('div', { cls: 'msg' });
    $app.textContent = ''; $app.appendChild(topo('Mostre este QR ao professor'));
    $app.appendChild(el('div', { cls: 'card qrbox' }, [img, el('div', { cls: 'bar' }, [barra]), info, msg,
      el('div', { cls: 'muted', style: 'margin-top:8px', txt: 'O código muda a cada poucos segundos. Não envie print para colegas: ele não vale depois de ~2 minutos.' })]));
    var fim = 0;
    function novo() {
      api('qr').then(function (r) { desenharQR(r.code, img); fim = Date.now() + r.valeMs; msg.textContent = ''; info.textContent = 'Matrícula ' + r.matricula; })
        .catch(function (e) { msg.textContent = VIS ? 'Na visita o QR do aluno não é gerado: ele é pessoal de cada aluno.' : (offline(e) ? 'Sem internet: o QR precisa de conexão.' : 'Não foi possível gerar o QR.'); });
    }
    novo(); timers.push(setInterval(novo, 35000));
    timers.push(setInterval(function () { var p = Math.max(0, (fim - Date.now()) / 45000); barra.style.width = Math.min(100, p * 100) + '%'; }, 500));
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(function () {}); } catch (e) {}
  }

  // ---------- cardápio ----------
  function telaCardapio() {
    $app.textContent = ''; $app.appendChild(topo('Cardápio da cantina')); var box = el('div', { cls: 'card', txt: 'Carregando…' }); $app.appendChild(box);
    swLer('cardapio', function () { return api('cardapio'); }, function (d) {
      box.textContent = ''; box.appendChild(el('h2', { txt: 'Próximos dias' }));
      if (!d.itens.length) box.appendChild(el('div', { cls: 'muted', txt: 'Cardápio ainda não publicado.' }));
      d.itens.forEach(function (i) { box.appendChild(el('div', { cls: 'pres' }, [el('div', {}, [el('b', { txt: i.data + ' · ' + i.refeicao }), el('div', { txt: i.prato }), i.obs ? el('div', { cls: 'muted', txt: i.obs }) : null])])); });
    }, function (e) { box.textContent = ''; box.appendChild(erroBox(e)); });
  }

  // ---------- portaria: achar o aluno pelo nome (esqueceu / perdeu o celular) ----------
  function buscaNome(acaoFn, extra, res, aoOk) {
    var q = el('input', { placeholder: 'Digite o nome (3 letras ou mais)', autocomplete: 'off' }), b = el('button', { cls: 'sec', style: 'margin-top:8px;width:100%', txt: 'Buscar aluno pelo nome' }), lista = el('div');
    function busca() {
      if (q.value.trim().length < 3) { lista.textContent = ''; lista.appendChild(el('div', { cls: 'muted', txt: 'Digite pelo menos 3 letras.' })); return; }
      lista.textContent = 'Buscando…';
      api('buscaaluno', { q: q.value }).then(function (d) {
        lista.textContent = ''; if (!d.itens.length) { lista.appendChild(el('div', { cls: 'muted', txt: 'Nenhum aluno encontrado.' })); return; }
        d.itens.forEach(function (x) {
          var bt = el('button', { style: 'width:100%;margin-top:6px;text-align:left;padding:12px', txt: x.nome + ' · ' + x.turma }); bt.onclick = function () { lista.textContent = ''; q.value = ''; enviarComFila(acaoFn(), Object.assign({ manual: x.mat }, extra()), res, aoOk); }; lista.appendChild(bt);
        });
      }).catch(function (e) { lista.textContent = ''; lista.appendChild(erroBox(e)); });
    }
    b.onclick = busca; q.onkeydown = function (e) { if (e.key === 'Enter') busca(); };
    return el('div', { style: 'margin-top:14px' }, [el('label', { txt: 'Sem celular: buscar pelo nome' }), q, b, lista]);
  }

  // ---------- gestão (Trio Gestor e Administrativo): PINs, cardápio e pesquisas ----------
  function btnVoltar() { var b = el('button', { cls: 'sec', style: 'margin-bottom:10px', txt: '← Gestão' }); b.onclick = telaGestao; return b; }
  function telaGestao() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo((S.papel === 'DIRECAO' ? 'Trio Gestor' : 'Administrativo') + ' · gestão'));
    var c = el('div', { cls: 'pane' }, [el('div', { cls: 'sec-t big', txt: 'Gestão' })]), L = function (f) { return function () { subDe(f, telaGestao, '← Gestão'); }; };
    c.appendChild(grupoFerr('g1', 'Pessoas e acesso', '', [
      mItem('lc_key_round', '', 'PINs', 'Renovar senha de aluno ou da equipe', telaPins),
      mItem('lc_users', '', 'Líderes e vice-líderes das turmas', 'Incluir, excluir e relação geral', L(telaLideres)),
      mItem('lc_eye', '', 'Visitar como aluno', 'Use as telas do aluno (60 min) e volte à sua tela', function () { visitar('aluno'); })], true));
    c.appendChild(grupoFerr('g2', 'Avisos e eventos', '', [
      mItem('lc_bell_ring', '', 'Push · avisos no celular', 'Chave geral, turmas do piloto, regras e envio', telaPush),
      mItem('camisaM', '', 'Eventos', 'Pedidos, confirmações e aprovações', L(telaEventos)),
      mItem('lc_bus', '', 'Autorizações e embarque', 'Autorização de menores, lista e leitura de QR', L(telaAutPasseio))]));
    c.appendChild(grupoFerr('g3', 'Alimentação', '', [
      mItem('lc_utensils', '', 'Cardápio', 'Publicar ou corrigir', telaCardapioAdm),
      mItem('lc_clipboard_list', '', 'Pesquisas sobre o cardápio', 'Respostas dos alunos', function () { telaPesquisas(telaGestao); })]));
    c.appendChild(grupoFerr('g4', 'Escola e ensino', '', [
      mItem('lc_scale', '', 'Conselho de Classe', 'Pautas, votação e reuniões', function () { telaConselho(); }),
      mItem('lc_calendar_clock', '', 'Horário escolar', 'Grade geral, minhas aulas e ajustes', L(telaHorario)),
      mItem('lc_target', '', 'ENEM', 'Inscrição, aulões e termômetro', telaEnem),
      mItem('lc_book_open', '', 'Tertúlia', 'Enviar e acompanhar', telaTertulia)]));
    var op = [
      mItem('lc_circle_alert', '', 'Caixa de pendências', 'O que precisa de atenção agora', telaPendencias),
      mItem('lc_wrench', '', 'Infraestrutura e Conservação', 'Chamados: acompanhar e conferir', telaChamados),
      mItem('lc_hard_drive', '', 'Espaço usado no Drive', 'Quanto falta de espaço para imagens e entregas', telaDrive),
      mItem('lc_wifi', '', 'Teste de rede', 'Mede a resposta do servidor neste aparelho', telaRede)];
    if (S.papel === 'DIRECAO') op.push(mItem('lc_tablet', '', 'Estação (QR do tablet)', 'Abrir a estação de leitura', function () { telaEstacao('D'); }));
    c.appendChild(grupoFerr('g5', 'Operação e sistema', '', op));
    $app.appendChild(c);
  }
  function telaPins() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('PINs'));
    var q = el('input', { placeholder: 'Nome, matrícula ou código (2 letras ou mais)', autocomplete: 'off' }), b = el('button', { txt: 'Buscar', style: 'margin-top:8px;width:100%' }), lista = el('div'), aviso = el('div', { cls: 'msg' }), resumo = el('div', { cls: 'muted', style: 'margin-top:10px' });
    function mostraPin(r) {
      lista.textContent = ''; aviso.textContent = '';
      var ok = el('button', { cls: 'sec', style: 'margin-top:10px', txt: 'Entendi, buscar outra pessoa' }); ok.onclick = function () { lista.textContent = ''; q.value = ''; };
      lista.appendChild(el('div', { cls: 'res ok' }, [el('span', { txt: 'Novo PIN de ' + r.nome + ' (' + r.id + ')' }), el('div', { style: 'font-size:36px;font-weight:800;letter-spacing:5px;margin:8px 0', txt: r.pin }),
        el('small', { txt: 'Entregue em mãos. Este PIN não fica salvo e não aparece de novo. A pessoa deve trocá-lo no primeiro acesso ("Trocar PIN").' })])); lista.appendChild(ok);
    }
    function linha(x) {
      var rb = el('button', { cls: 'sec', txt: 'Renovar PIN' }), acoes = [rb];
      rb.onclick = function () {
        if (!confirm('Renovar o PIN de ' + x.nome + '? O PIN atual deixa de valer.')) return; rb.disabled = true; aviso.textContent = '';
        api('pinsrenovar', { perfil: x.perfil, id: x.id }).then(function (r) { if (!r.ok) { rb.disabled = false; aviso.textContent = r.msg; return; } mostraPin(r); })
          .catch(function (e) { rb.disabled = false; aviso.textContent = offline(e) ? 'Sem internet.' : 'Não foi possível renovar.'; });
      };
      if (x.perfil === 'aluno') {
        var bb = el('button', { cls: 'sec', style: 'margin-left:6px', txt: x.status === 'BLOQUEADO' ? 'Desbloquear' : 'Bloquear' });
        bb.onclick = function () { api('pinsbloq', { id: x.id, bloquear: x.status !== 'BLOQUEADO' }).then(function (r) { if (r.ok) { x.status = r.status; bb.textContent = r.status === 'BLOQUEADO' ? 'Desbloquear' : 'Bloquear'; aviso.style.color = '#1B7F3B'; aviso.textContent = x.nome + ': ' + (r.status === 'BLOQUEADO' ? 'bloqueado.' : 'desbloqueado.'); } else { aviso.style.color = ''; aviso.textContent = r.msg; } }); };
        acoes.push(bb);
      }
      lista.appendChild(el('div', { cls: 'pres', style: 'flex-direction:column;gap:8px' }, [el('div', {}, [el('b', { txt: x.nome }), el('div', { cls: 'muted', txt: x.id + ' · ' + x.sub + (x.status === 'BLOQUEADO' ? ' · BLOQUEADO' : '') })]), el('div', {}, acoes)]));
    }
    function busca() {
      aviso.style.color = ''; aviso.textContent = ''; lista.textContent = 'Buscando…';
      api('pinsbusca', { q: q.value }).then(function (d) { lista.textContent = ''; if (!d.itens.length) { aviso.textContent = 'Ninguém encontrado.'; return; } d.itens.forEach(linha); }).catch(function (e) { lista.textContent = ''; lista.appendChild(erroBox(e)); });
    }
    b.onclick = busca; q.onkeydown = function (e) { if (e.key === 'Enter') busca(); };
    $app.appendChild(el('div', { cls: 'card' }, [btnVoltar(), el('h2', { txt: 'Renovar PIN' }), el('div', { cls: 'muted', txt: 'Use quando alguém esqueceu o PIN. O novo PIN aparece uma vez, na sua tela.' }), q, b, aviso, lista, resumo]));
    api('pinsresumo').then(function (d) { resumo.textContent = 'Acessos da equipe: ' + d.equipe.map(function (e) { return e.nome + ' ' + e.usados + '/' + e.max; }).join(' · '); }).catch(function () {});
  }
  function telaCardapioAdm() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('Cardápio'));
    var hoje = new Date(), iso = hoje.getFullYear() + '-' + ('0' + (hoje.getMonth() + 1)).slice(-2) + '-' + ('0' + hoje.getDate()).slice(-2);
    var dt = el('input', { type: 'date', min: iso, value: iso }), ref = el('select'), prato = el('input', { maxlength: '120', placeholder: 'Ex.: Arroz, feijão e frango assado' }), obs = el('input', { maxlength: '200', placeholder: 'Observação (opcional)' });
    var msg = el('div', { cls: 'msg' }), lista = el('div'), ok = el('button', { style: 'margin-top:10px;width:100%', txt: 'Publicar no cardápio' });
    function carrega() {
      api('cardadm').then(function (d) {
        if (!ref.options.length) d.refeicoes.forEach(function (x) { ref.appendChild(el('option', { value: x, txt: x })); });
        lista.textContent = ''; if (!d.itens.length) lista.appendChild(el('div', { cls: 'muted', txt: 'Nada publicado de hoje em diante.' }));
        d.itens.forEach(function (i) {
          var ex = el('button', { cls: 'sec', txt: 'Excluir' });
          ex.onclick = function () { if (!confirm('Excluir ' + i.data + ' · ' + i.refeicao + '?')) return; api('cardexcluir', { data: i.data, refeicao: i.refeicao }).then(function (r) { if (r.ok) carrega(); else msg.textContent = r.msg; }); };
          lista.appendChild(el('div', { cls: 'pres' }, [el('div', {}, [el('b', { txt: i.data.slice(0, 5) + ' · ' + i.refeicao }), el('div', { txt: i.prato }), i.obs ? el('div', { cls: 'muted', txt: i.obs }) : null]), ex]));
        });
      }).catch(function (e) { lista.textContent = ''; lista.appendChild(erroBox(e)); });
    }
    ok.onclick = function () {
      msg.style.color = ''; msg.textContent = ''; if (!dt.value) { msg.textContent = 'Escolha a data.'; return; }
      var p = dt.value.split('-'); ok.disabled = true;
      api('cardsalvar', { data: p[2] + '/' + p[1] + '/' + p[0], refeicao: ref.value, prato: prato.value, obs: obs.value }).then(function (r) {
        ok.disabled = false; if (!r.ok) { msg.textContent = r.msg; return; }
        msg.style.color = '#1B7F3B'; msg.textContent = r.alterado ? 'Cardápio atualizado.' : 'Publicado!'; prato.value = ''; obs.value = ''; carrega();
      }).catch(function (e) { ok.disabled = false; msg.textContent = offline(e) ? 'Sem internet.' : 'Não foi possível salvar.'; });
    };
    $app.appendChild(el('div', { cls: 'card' }, [btnVoltar(), el('h2', { txt: 'Publicar prato' }), el('label', { txt: 'Data' }), dt, el('label', { txt: 'Refeição' }), ref, el('label', { txt: 'Prato' }), prato, el('label', { txt: 'Observação' }), obs, ok, msg]));
    $app.appendChild(el('div', { cls: 'card' }, [el('h2', { txt: 'Já publicado' }), lista])); carrega();
  }
  // ---------- pesquisas do cardápio: resultados (gestão e cantina) e resposta do aluno ----------
  function barras(itens) {
    return el('div', {}, itens.map(function (c) {
      return el('div', { style: 'margin:6px 0' }, [el('div', { style: 'display:flex;justify-content:space-between;font-size:13px' }, [el('span', { txt: c.op }), el('b', { txt: c.n + ' · ' + c.pct + '%' })]),
        el('div', { cls: 'prog' }, [el('i', { style: 'width:' + c.pct + '%;background:#0B1F4B' })])]);
    }));
  }
  function telaPesquisas(voltar) {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('Pesquisas do cardápio'));
    var topoBox = el('div', { cls: 'card' }), box = el('div', { txt: 'Carregando…' });
    if (voltar) { var bv = el('button', { cls: 'sec', style: 'margin-bottom:10px', txt: '← Gestão' }); bv.onclick = voltar; topoBox.appendChild(bv); }
    topoBox.appendChild(el('h2', { txt: 'Resultados' })); topoBox.appendChild(el('div', { cls: 'muted', txt: 'As respostas dos alunos são anônimas (ninguém vê quem respondeu).' })); $app.appendChild(topoBox); $app.appendChild(box);
    function form(tipos) {
      var tp = el('select'), ti = el('input', { maxlength: '120' }), op = el('textarea', { rows: '4', placeholder: 'Uma opção por linha (2 a 8)\nEx.:\nEscondidinho de carne\nStrogonoff de frango' }), fim = el('input', { type: 'date' }), ms = el('div', { cls: 'msg' }), go = el('button', { style: 'margin-top:10px;width:100%', txt: 'Publicar pesquisa' });
      var dicas = { AVALIAR: 'Ex.: Como você avalia o almoço de hoje?', NOVO: 'Ex.: Qual novo prato você quer no cardápio?', RETIRAR: 'Ex.: Qual prato você retiraria do cardápio?' };
      Object.keys(tipos).forEach(function (k) { tp.appendChild(el('option', { value: k, txt: tipos[k] })); });
      var opBox = el('div', { style: 'display:none' }, [el('label', { txt: 'Opções' }), op]);
      function muda() { opBox.style.display = tp.value === 'AVALIAR' ? 'none' : 'block'; ti.setAttribute('placeholder', dicas[tp.value] || ''); } tp.onchange = muda; muda();
      go.onclick = function () {
        ms.style.color = ''; ms.textContent = ''; var f = ''; if (fim.value) { var p = fim.value.split('-'); f = p[2] + '/' + p[1] + '/' + p[0]; } go.disabled = true;
        api('pesqcriar', { tipo: tp.value, titulo: ti.value, opcoes: op.value, fim: f }).then(function (r) { go.disabled = false; if (!r.ok) { ms.textContent = r.msg; return; } telaPesquisas(voltar); })
          .catch(function (e) { go.disabled = false; ms.textContent = offline(e) ? 'Sem internet.' : 'Não foi possível publicar.'; });
      };
      return el('div', { cls: 'card' }, [el('h2', { txt: 'Nova pesquisa' }), el('label', { txt: 'Tipo' }), tp, el('label', { txt: 'Pergunta' }), ti, opBox, el('label', { txt: 'Encerrar em (opcional)' }), fim, go, ms]);
    }
    api('pesqlista').then(function (d) {
      box.textContent = '';
      if (d.pode) box.appendChild(form(d.tipos));
      if (!d.itens.length) box.appendChild(el('div', { cls: 'card muted', txt: 'Nenhuma pesquisa ainda.' }));
      d.itens.forEach(function (p) {
        var k = [el('b', { txt: p.titulo }), el('div', { cls: 'muted', txt: p.rotulo + ' · ' + (p.aberta ? 'aberta' + (p.fim ? ' até ' + p.fim : '') : 'encerrada') + ' · ' + p.total + ' resposta(s) · ' + p.pctParticipacao + '% dos alunos' })];
        if (p.media !== null) k.push(el('div', { style: 'font-size:22px;font-weight:800;color:#0B1F4B;margin:6px 0', txt: '★ ' + String(p.media).replace('.', ',') + ' de 5' }));
        k.push(barras(p.contagem.map(function (c) { return { op: p.tipo === 'AVALIAR' ? c.op + ' ★' : c.op, n: c.n, pct: c.pct }; })));
        if (d.pode && p.aberta) { var en = el('button', { cls: 'sec', style: 'margin-top:8px', txt: 'Encerrar pesquisa' }); en.onclick = function () { if (confirm('Encerrar esta pesquisa?')) api('pesqencerrar', { id: p.id }).then(function () { telaPesquisas(voltar); }); }; k.push(en); }
        box.appendChild(el('div', { cls: 'card' }, k));
      });
    }).catch(function (e) { box.textContent = ''; box.appendChild(erroBox(e)); });
  }
  function telaPesqAluno() {
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo('Sua opinião sobre o cardápio')); var box = el('div', { txt: 'Carregando…' }); $app.appendChild(box);
    api('pesqlista').then(function (d) {
      box.textContent = ''; if (!d.itens.length) { box.appendChild(el('div', { cls: 'card muted', txt: 'Nenhuma pesquisa aberta agora. Volte em breve!' })); return; }
      d.itens.forEach(function (p) {
        var c = el('div', { cls: 'card' }, [el('b', { txt: p.titulo }), el('div', { cls: 'muted', txt: p.rotulo + (p.fim ? ' · até ' + p.fim : '') + ' · resposta anônima' })]), ms = el('div', { cls: 'msg' });
        if (p.respondida) { c.appendChild(el('div', { cls: 'res ok', txt: '✔ Você já respondeu. Obrigado!' })); box.appendChild(c); return; }
        var rot = { '1': '1 · Ruim', '2': '2', '3': '3 · Regular', '4': '4', '5': '5 · Ótimo' };
        p.opcoes.forEach(function (o) {
          var b = el('button', { cls: 'sec', style: 'width:100%;margin-top:8px;text-align:left;padding:13px', txt: p.tipo === 'AVALIAR' ? '★ ' + rot[o] : o });
          b.onclick = function () {
            c.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
            api('pesqresp', { id: p.id, resp: o }).then(function (r) { if (r.ok) { c.textContent = ''; c.appendChild(el('b', { txt: p.titulo })); c.appendChild(el('div', { cls: 'res ok', txt: '✔ Resposta registrada. Obrigado!' })); } else { ms.textContent = r.msg; } })
              .catch(function (e) { c.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); ms.textContent = offline(e) ? 'Sem internet. Tente de novo.' : 'Não foi possível enviar.'; });
          }; c.appendChild(b);
        });
        c.appendChild(ms); box.appendChild(c);
      });
    }).catch(function (e) { box.textContent = ''; box.appendChild(erroBox(e)); });
  }

  // ---------- professor: boletim ----------
  function telaBoletim() {
    $app.textContent = ''; $app.appendChild(topo('Boletim da turma')); var box = el('div', { cls: 'card', txt: 'Carregando…' }); $app.appendChild(box);
    api('filtros').then(function (d) {
      var F = d.filtros, sT = el('select'), sC = el('select'), sB = el('select'), res = el('div');
      function opt(s, v) { s.textContent = ''; v.forEach(function (x) { s.appendChild(el('option', { value: x, txt: x })); }); }
      function cT() { opt(sC, uniq(F.filter(function (f) { return f.turma === sT.value; }).map(function (f) { return f.comp; }))); cC(); }
      function cC() { opt(sB, uniq(F.filter(function (f) { return f.turma === sT.value && f.comp === sC.value; }).map(function (f) { return f.bim; }))); car(); }
      function car() {
        res.textContent = 'Carregando…';
        api('boletim', { turma: sT.value, comp: sC.value, bim: sB.value }).then(function (b) {
          res.textContent = ''; var r = b.resumo;
          res.appendChild(el('div', { cls: 'kpis' }, [['Estudantes', r.n], ['Aprovados', r.apr], ['Recuperação', r.rec], ['A lançar', r.pend]].map(function (k) { return el('div', { cls: 'kpi' }, [el('b', { txt: k[1] }), el('span', { txt: k[0] })]); })));
          var t = el('table', {}, [el('tr', {}, [el('th', { cls: 'l', txt: 'Estudante' }), el('th', { txt: 'AV1' }), el('th', { txt: 'RP1' }), el('th', { txt: 'AV2' }), el('th', { txt: 'Média' }), el('th', { txt: 'Situação' })])]);
          b.linhas.forEach(function (l) { var s = l.media === '' ? 'EM ANDAMENTO' : l.sit; t.appendChild(el('tr', {}, [el('td', { cls: 'l', txt: l.nome }), el('td', { txt: fmt(l.av1) }), el('td', { txt: fmt(l.rp1) }), el('td', { txt: fmt(l.av2) }), el('td', { cls: sitCls(s), txt: fmt(l.media) }), el('td', {}, [el('span', { cls: 'chip ' + sitCls(s), txt: l.pend ? l.pend : s })])])); });
          res.appendChild(t);
          var bp = el('button', { style: 'width:100%;margin-top:12px', txt: '📄 Baixar boletim da turma em PDF' });
          bp.onclick = function () {
            var nums = b.linhas.filter(function (l) { return l.media !== '' && !isNaN(Number(l.media)); }).map(function (l) { return Number(l.media); });
            var med = nums.length ? nums.reduce(function (x, y) { return x + y; }, 0) / nums.length : null, mdn = mediana(nums);
            var ls = b.linhas.map(function (l) { var st = l.media === '' ? 'EM ANDAMENTO' : l.sit; return [l.nome, fmt(l.av1), fmt(l.rp1), fmt(l.av2), { t: fmt(l.media), cls: sitCls(st) }, { t: l.pend ? l.pend : st, cls: sitCls(st) }]; });
            pdfBoletim('Boletim da turma', sT.value + ' · ' + sC.value + ' · ' + sB.value + 'º bimestre · Prof. ' + S.nome, ['Estudante', 'AV1', 'RP1', 'AV2', 'Média', 'Situação'], ls,
              [['Estudantes', r.n], ['Aprovados', r.apr], ['Recuperação', r.rec], ['A lançar', r.pend], ['Média da turma', fmt(med)], ['Mediana', fmt(mdn)]], 'Visão do professor: contém a média da turma.', 'Boletim ' + sT.value + ' ' + sC.value);
          };
          res.appendChild(bp);
        }).catch(function (e) { res.textContent = ''; res.appendChild(erroBox(e)); });
      }
      opt(sT, uniq(F.map(function (f) { return f.turma; }))); sT.onchange = cT; sC.onchange = cC; sB.onchange = car; box.textContent = '';
      box.appendChild(el('h2', { txt: 'Boletim da turma' })); [['Turma', sT], ['Componente', sC], ['Bimestre', sB]].forEach(function (x) { box.appendChild(el('label', { txt: x[0] })); box.appendChild(x[1]); }); box.appendChild(res); cT();
    }).catch(function (e) { box.textContent = ''; box.appendChild(erroBox(e)); });
  }

  // ---------- professor: chamada por QR ----------
  var FILA_KEY = 'filaPresenca';
  function fila() { try { return JSON.parse(localStorage.getItem(FILA_KEY) || '[]'); } catch (e) { return []; } }
  function salvaFila(f) { localStorage.setItem(FILA_KEY, JSON.stringify(f)); }
  function sincronizarFila() {
    var f = fila(); if (!f.length || !S.tok || !navigator.onLine) return;
    var item = f[0];
    api(item.a || 'presenca', item).then(function () { var g = fila(); g.shift(); salvaFila(g); atualizaPend(); sincronizarFila(); })
      .catch(function (e) { if (!offline(e)) { var g = fila(); g.shift(); salvaFila(g); atualizaPend(); sincronizarFila(); } });
  }
  window.addEventListener('online', sincronizarFila);
  function atualizaPend() { var p = $('pend'); if (p) { var n = fila().length; p.textContent = n ? ('⚠ ' + n + ' leitura(s) aguardando internet') : ''; p.style.display = n ? 'block' : 'none'; } }
  function pararCam() { if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; } }

  function decodificar(video, canvas, detector) {
    if (detector) return detector.detect(video).then(function (r) { return r.length ? r[0].rawValue : null; }).catch(function () { return null; });
    var w = video.videoWidth, h = video.videoHeight; if (!w) return Promise.resolve(null);
    canvas.width = w; canvas.height = h; var ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(video, 0, 0, w, h);
    var im = ctx.getImageData(0, 0, w, h), r = window.jsQR(im.data, w, h, { inversionAttempts: 'dontInvert' });
    return Promise.resolve(r ? r.data : null);
  }
  window.__decodificarImagem = function (canvas) { var ctx = canvas.getContext('2d'), im = ctx.getImageData(0, 0, canvas.width, canvas.height), r = window.jsQR(im.data, canvas.width, canvas.height); return r ? r.data : null; };

  function telaChamada() {
    $app.textContent = ''; $app.appendChild(topo('Chamada por QR')); var box = el('div', { cls: 'card', txt: 'Carregando…' }); $app.appendChild(box);
    api('filtros').then(function (d) {
      var F = d.filtros, sT = el('select'), sC = el('select'), sA = el('select'), pend = el('div', { id: 'pend', cls: 'off', style: 'display:none' });
      function opt(s, v) { s.textContent = ''; v.forEach(function (x) { s.appendChild(el('option', { value: x, txt: x })); }); }
      function cT() { opt(sC, uniq(F.filter(function (f) { return f.turma === sT.value; }).map(function (f) { return f.comp; }))); }
      opt(sT, uniq(F.map(function (f) { return f.turma; }))); sT.onchange = cT; cT(); opt(sA, ['1ª aula', '2ª aula', '3ª aula', '4ª aula', '5ª aula', '6ª aula', 'Ensaio', 'Evento']);
      var video = el('video', { playsinline: '', muted: '', autoplay: '' }), canvas = document.createElement('canvas'), res = el('div'), cont = el('div', { cls: 'muted', txt: 'Presentes lidos nesta sessão: 0' }), lista = el('div');
      var btnCam = el('button', { txt: '📷 Abrir câmera e ler QR' }), btnLista = el('button', { cls: 'sec', style: 'margin-top:10px;width:100%', txt: 'Ver presentes e faltantes' }), n = 0, vistos = {}, detector = null, loop = null;
      try { if ('BarcodeDetector' in window) detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { detector = null; }
      function params() { return { turma: sT.value, comp: sC.value, aula: sA.value }; }
      function mostra(cls, titulo, sub) { res.textContent = ''; res.appendChild(el('div', { cls: 'res ' + cls }, [el('span', { txt: titulo }), el('small', { txt: sub || '' })])); if (navigator.vibrate) navigator.vibrate(cls === 'ok' ? 80 : [60, 60, 60]); }
      function enviar(code) {
        var p = Object.assign(params(), { code: code, ts: Date.now() });
        api('presenca', p).then(function (r) {
          if (r.dup) mostra('amb', r.nome + ' · já registrado', 'Presença repetida ignorada (' + r.turma + ')');
          else { vistos[r.matricula] = 1; n++; cont.textContent = 'Presentes lidos nesta sessão: ' + n; mostra(r.alerta ? 'amb' : 'ok', '✔ ' + r.nome, (r.turma || '') + (r.alerta ? ' · ' + r.alerta : '')); }
        }).catch(function (e) {
          if (offline(e)) { var f = fila(); f.push(p); salvaFila(f); atualizaPend(); mostra('amb', 'Sem internet', 'Leitura guardada; envio automático quando voltar.'); }
          else mostra('rec', 'QR não aceito', String(e.message).replace('Error:', '') === 'QR_INVALIDO' ? 'Código inválido ou vencido. Peça para o aluno atualizar o QR.' : String(e.message));
        });
      }
      function varrer() {
        if (!stream) return;
        decodificar(video, canvas, detector).then(function (v) {
          if (v) { var agora = Date.now(); if (!ultimo[v] || agora - ultimo[v] > 6000) { ultimo[v] = agora; enviar(v); } }
          loop = setTimeout(varrer, 250);
        });
      }
      btnCam.onclick = function () {
        if (stream) { pararCam(); btnCam.textContent = '📷 Abrir câmera e ler QR'; video.style.display = 'none'; return; }
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(function (s) {
          stream = s; video.srcObject = s; video.style.display = 'block'; video.play(); btnCam.textContent = '■ Parar câmera'; varrer();
        }).catch(function () { mostra('rec', 'Câmera bloqueada', 'Permita o uso da câmera no navegador.'); });
      };
      video.style.display = 'none';
      btnLista.onclick = function () {
        lista.textContent = 'Carregando…';
        api('chamada', params()).then(function (c) {
          lista.textContent = ''; lista.appendChild(el('h2', { txt: c.presentes + ' presentes · ' + c.faltantes + ' faltantes' }));
          c.alunos.forEach(function (a) { lista.appendChild(el('div', { cls: 'pres' }, [el('span', { txt: a.nome }), el('span', { cls: a.presente ? 'ok' : 'rec', txt: a.presente ? 'Presente' : 'Falta' })])); });
        }).catch(function (e) { lista.textContent = ''; lista.appendChild(erroBox(e)); });
      };
      box.textContent = ''; box.appendChild(el('h2', { txt: 'Chamada' }));
      [['Turma', sT], ['Componente', sC], ['Aula', sA]].forEach(function (x) { box.appendChild(el('label', { txt: x[0] })); box.appendChild(x[1]); });
      box.appendChild(pend); box.appendChild(btnCam); box.appendChild(el('div', { style: 'margin-top:10px' }, [video])); box.appendChild(res); box.appendChild(cont); box.appendChild(btnLista);
      $app.appendChild(el('div', { cls: 'card' }, [lista])); atualizaPend();
    }).catch(function (e) { box.textContent = ''; box.appendChild(erroBox(e)); });
  }

  // ---------- leitor de QR reutilizável (portaria / cantina) ----------
  function leitor(aoLer, aoErro) {
    var video = el('video', { playsinline: '', muted: '', autoplay: '' }), canvas = document.createElement('canvas'), btn = el('button', { txt: '📷 Abrir câmera' }), loop = null, detector = null;
    try { if ('BarcodeDetector' in window) detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { detector = null; }
    video.style.display = 'none';
    function varrer() {
      if (!stream) return;
      decodificar(video, canvas, detector).then(function (v) {
        if (v) { var agora = Date.now(); if (!ultimo[v] || agora - ultimo[v] > 8000) { ultimo[v] = agora; aoLer(v); } }
        loop = setTimeout(varrer, 250);
      });
    }
    btn.onclick = function () {
      if (stream) { pararCam(); btn.textContent = '📷 Abrir câmera'; video.style.display = 'none'; return; }
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(function (s) {
        stream = s; video.srcObject = s; video.style.display = 'block'; video.play(); btn.textContent = '■ Parar câmera'; varrer();
      }).catch(function () { aoErro('Câmera bloqueada', 'Permita o uso da câmera no navegador.'); });
    };
    return [btn, el('div', { style: 'margin-top:10px' }, [video])];
  }
  function mostraRes(alvo, cls, titulo, sub) { alvo.textContent = ''; alvo.appendChild(el('div', { cls: 'res ' + cls }, [el('span', { txt: titulo }), el('small', { txt: sub || '' })])); if (navigator.vibrate) navigator.vibrate(cls === 'ok' ? 80 : [60, 60, 60]); }
  function enviarComFila(acao, p, res, aoOk) {
    p.a = acao; p.ts = Date.now();
    api(acao, p).then(aoOk).catch(function (e) {
      if (offline(e)) { if (acao === 'checkin') p.fila = true; var f = fila(); f.push(p); salvaFila(f); atualizaPend(); mostraRes(res, 'amb', 'Sem internet', 'Leitura guardada; envio automático quando voltar.'); }
      else { var m = String(e.message).replace('Error:', '').trim(); mostraRes(res, 'rec', 'Não registrado', m === 'QR_INVALIDO' ? 'Código inválido. Aponte para o QR do tablet.' : (m === 'QR_VENCIDO' ? 'Código vencido. Espere o QR do tablet mudar e leia de novo.' : m)); }
    });
  }
  function entradaManual(acaoFn, extra, res, aoOk) {
    var m = el('input', { inputmode: 'numeric', maxlength: '20', placeholder: 'Matrícula (aluno sem celular)' }), b = el('button', { cls: 'sec', style: 'margin-top:8px;width:100%', txt: 'Registrar pela matrícula' });
    b.onclick = function () { if (!m.value) return; enviarComFila(acaoFn(), Object.assign({ manual: m.value.trim() }, extra()), res, function (r) { m.value = ''; aoOk(r); }); };
    return el('div', { style: 'margin-top:14px' }, [el('label', { txt: 'Sem celular ou sem QR' }), m, b]);
  }
  // quantidade sem identificação (ex.: "3 alunos da 200 ADM sem celular"): entra nos totais, não em nomes
  function loteBox(titulo, turmas, acaoFn, extra, res, aoOk) {
    var t = el('select'), q = el('input', { type: 'number', min: '1', max: '100', value: '1', inputmode: 'numeric' }), b = el('button', { cls: 'sec', style: 'margin-top:8px;width:100%', txt: 'Registrar quantidade' });
    if (turmas) { t.appendChild(el('option', { value: '', txt: 'Turma…' })); turmas.forEach(function (x) { t.appendChild(el('option', { value: x, txt: x })); }); }
    b.onclick = function () { var n = parseInt(q.value, 10); if (!(n >= 1)) return; if (turmas && !t.value) { mostraRes(res, 'amb', 'Escolha a turma', ''); return; }
      enviarComFila(acaoFn(), Object.assign({ lote: { turma: t.value, qtd: n } }, extra()), res, function (r) { q.value = '1'; aoOk(r); }); };
    var kids = [el('label', { txt: titulo })]; if (turmas) kids.push(t); kids.push(el('label', { txt: 'Quantidade' })); kids.push(q); kids.push(b);
    return el('div', { style: 'margin-top:14px' }, kids);
  }

  // ---------- portaria: entrada e saída ----------
  function telaPortaria() {
    $app.textContent = ''; $app.appendChild(topo('Portaria · lançamento manual'));
    var modo = 'entrada', res = el('div'), cont = el('div', { cls: 'muted', txt: 'Lidos nesta sessão: 0' }), n = 0, pend = el('div', { id: 'pend', cls: 'off', style: 'display:none' });
    var bE = el('button', { txt: '↘ Entrada' }), bS = el('button', { cls: 'sec', style: 'width:100%;margin-top:12px;padding:13px', txt: '↗ Saída' }), seg = el('div', { cls: 'row' }, [bE, bS]);
    var motivo = el('select'); ['Liberação antecipada', 'Consulta / atendimento', 'Fim do turno', 'Outro motivo'].forEach(function (x) { motivo.appendChild(el('option', { value: x, txt: x })); });
    var motivoBox = el('div', { style: 'display:none' }, [el('label', { txt: 'Motivo da saída' }), motivo]);
    function marca() { crBox.style.display = modo === 'entrada' ? 'block' : 'none'; bE.className = modo === 'entrada' ? '' : 'sec'; bS.className = modo === 'saida' ? '' : 'sec'; bE.style.cssText = bS.style.cssText = 'width:100%;margin-top:12px;padding:13px'; motivoBox.style.display = modo === 'saida' ? 'block' : 'none'; res.textContent = ''; }
    bE.onclick = function () { modo = 'entrada'; marca(); }; bS.onclick = function () { modo = 'saida'; marca(); };
    var cr = el('select', {}, [el('option', { value: '', txt: 'Padrão (dia útil conta; sáb/dom a confirmar)' }), el('option', { value: 'sim', txt: 'Vai almoçar/comer (conta)' }), el('option', { value: 'nao', txt: 'Não conta refeição' })]);
    var crBox = el('div', {}, [el('label', { txt: 'Refeição deste aluno' }), cr]);
    function extra() { if (modo === 'saida') return { motivo: motivo.value }; return cr.value === 'sim' ? { contaRef: true } : (cr.value === 'nao' ? { contaRef: false } : {}); }
    function ok(r) {
      var tipo = r.tipo === 'saida' ? 'Saída' : 'Entrada';
      if (r.lote) { n += r.qtd; cont.textContent = 'Lidos nesta sessão: ' + n; mostraRes(res, 'ok', '✔ ' + r.qtd + ' aluno(s) · ' + r.turma, tipo + ' sem identificação · ' + r.hora); }
      else if (r.dup) mostraRes(res, 'amb', r.nome + ' · ' + tipo.toLowerCase() + ' já registrada', 'Às ' + r.hora + ' (' + r.turma + ')');
      else { n++; cont.textContent = 'Lidos nesta sessão: ' + n; mostraRes(res, 'ok', (r.tipo === 'saida' ? '↗ ' : '✔ ') + r.nome, (r.turma || '') + ' · ' + r.hora + (r.manual ? ' · manual' : '')); }
    }
    var box = el('div', { cls: 'card' }, [el('div', { cls: 'muted', txt: 'Para aluno sem celular, sem bateria ou que esqueceu. O aluno com celular lê o QR do tablet (aba Estação).' }), seg, motivoBox, crBox, pend].concat([res, cont, buscaNome(function () { return modo; }, extra, res, ok), entradaManual(function () { return modo; }, extra, res, ok)]));
    var loteHolder = el('div'); box.appendChild(loteHolder); $app.appendChild(box); marca(); atualizaPend();
    api('hoje').then(function (d) { loteHolder.appendChild(loteBox('Sem identificação (informe turma e quantidade)', d.turmas || [], function () { return modo; }, extra, res, ok)); }).catch(function () {});
  }

  // ---------- cantina: refeição servida ----------
  function telaRefeicao() {
    $app.textContent = ''; $app.appendChild(topo('Cantina · refeição servida'));
    var sel = el('select'); ['Café da manhã', 'Almoço', 'Lanche da tarde'].forEach(function (x) { sel.appendChild(el('option', { value: x, txt: x })); });
    var res = el('div'), cont = el('div', { cls: 'muted', txt: 'Servidos nesta sessão: 0' }), n = 0, pend = el('div', { id: 'pend', cls: 'off', style: 'display:none' });
    function ok(r) {
      if (r.lote) { n += r.qtd; cont.textContent = 'Servidos nesta sessão: ' + n; mostraRes(res, 'ok', '✔ ' + r.qtd + ' sem leitura', r.refeicao); }
      else if (r.dup) mostraRes(res, 'amb', r.nome + ' · já foi servido', sel.value + ' (' + r.turma + ')');
      else { n++; cont.textContent = 'Servidos nesta sessão: ' + n; mostraRes(res, r.aviso ? 'amb' : 'ok', '✔ ' + r.nome, (r.turma || '') + (r.aviso ? ' · ' + r.aviso : '')); }
    }
    function extra() { return { refeicao: sel.value }; }
    $app.appendChild(el('div', { cls: 'card' }, [el('h2', { txt: 'Refeição (direção)' }), el('label', { txt: 'Refeição em andamento' }), sel, pend].concat([res, cont,
      entradaManual(function () { return 'refeicao'; }, extra, res, ok), loteBox('Servidos sem leitura do QR (só quantidade)', null, function () { return 'refeicao'; }, extra, res, ok)])));
    atualizaPend();
  }


  // ---------- estação: QR fixo que muda a cada 30 s (tablet da portaria / cantina) ----------
  function hmacHex(msg, key) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']).then(function (k) { return crypto.subtle.sign('HMAC', k, enc.encode(msg)); })
      .then(function (b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); });
  }
  function telaEstacao(grupo) {
    var MODOS = { P: [['E', '↘ ENTRADA'], ['S', '↗ SAÍDA']], C: [['R0', '☕ Café'], ['R1', '🍽 Almoço'], ['R2', '🥪 Lanche']], D: [['E', '↘ Entrada'], ['S', '↗ Saída'], ['R0', '☕ Café'], ['R1', '🍽 Almoço'], ['R2', '🥪 Lanche']] }[grupo];
    var modo = MODOS[0][0], chave = '', off = 0, slotMs = 30000, ult = '', ocupado = false;
    var img = el('img', { alt: 'QR da estação', style: 'display:none' }), barra = el('i'), titulo = el('div', { cls: 'estt', txt: '' }), msg = el('div', { cls: 'muted', txt: 'Conectando…' });
    var seg = el('div', { cls: 'row' }, MODOS.map(function (m) { var b = el('button', { txt: m[1], cls: m[0] === modo ? '' : 'sec' }); b.onclick = function () { modo = m[0]; ult = ''; seg.querySelectorAll('button').forEach(function (x) { x.className = 'sec'; }); b.className = ''; tick(); }; return b; }));
    limpaTimers(); $app.textContent = ''; $app.appendChild(topo(grupo === 'C' ? 'Cantina · QR da refeição' : 'Estação · QR do tablet'));
    var fs = el('button', { cls: 'sec', style: 'margin-top:8px', txt: '⛶ Tela cheia' }); fs.onclick = function () { try { document.documentElement.requestFullscreen(); } catch (e) {} };
    $app.appendChild(el('div', { cls: 'card qrbox' }, [seg, titulo, img, el('div', { cls: 'bar' }, [barra]), msg, el('div', { cls: 'muted', style: 'margin-top:8px', txt: 'Deixe esta tela aberta e voltada para os alunos. O código muda sozinho a cada 30 segundos. Aluno: abra o app, toque em "Registrar" e aponte a câmera. Pode usar 2 tablets (entre com o login da portaria nos dois).' }), fs]));
    function carrega() {
      api('estacao').then(function (r) { chave = r.chave; slotMs = r.slotMs || 30000; off = r.agora - Date.now(); msg.textContent = 'Pronto.'; tick(); })
        .catch(function (e) { msg.textContent = offline(e) ? 'Sem internet para iniciar a estação. Tentando de novo…' : String(e.message); });
    }
    function tick() {
      if (!chave || ocupado) return;
      var agora = Date.now() + off, slot = Math.floor(agora / slotMs), chv = modo + '.' + slot;
      barra.style.width = (100 - (agora % slotMs) * 100 / slotMs) + '%';
      var m = MODOS.filter(function (x) { return x[0] === modo; })[0]; titulo.textContent = m[1];
      if (chv === ult) return; ocupado = true;
      hmacHex(chv, chave).then(function (h) { ult = chv; desenharQR(chv + '.' + h.slice(0, 16), img); img.style.display = 'inline-block'; ocupado = false; })
        .catch(function () { ocupado = false; msg.textContent = 'Este navegador não calcula o código (use Chrome com https).'; });
    }
    carrega(); timers.push(setInterval(tick, 500)); timers.push(setInterval(carrega, 1800000));
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(function () {}); } catch (e) {}
  }

  // ---------- aluno: lê o QR da estação ----------
  function telaRegistrar() {
    $app.textContent = ''; $app.appendChild(topo('Registrar presença ou refeição'));
    var res = el('div'), pend = el('div', { id: 'pend', cls: 'off', style: 'display:none' });
    function ok(r) {
      if (r.refeicao) { if (r.dup) mostraRes(res, 'amb', 'Refeição já registrada', r.refeicao); else mostraRes(res, r.aviso ? 'amb' : 'ok', '✔ ' + r.refeicao + ' registrado', r.aviso || r.hora || ''); return; }
      var t = r.tipo === 'saida' ? 'Saída' : 'Entrada';
      if (r.dup) mostraRes(res, 'amb', t + ' já registrada', 'Às ' + (r.hora || ''));
      else mostraRes(res, 'ok', '✔ ' + t + ' registrada', (r.hora || '') + (r.fds ? ' · fim de semana: a portaria confirma sua refeição' : ''));
    }
    var nodes = leitor(function (v) { enviarComFila('checkin', { code: v }, res, ok); }, function (t, s2) { mostraRes(res, 'rec', t, s2); });
    $app.appendChild(el('div', { cls: 'card' }, [el('h2', { txt: 'Aponte para o QR do tablet' }), el('div', { cls: 'muted', txt: 'Portaria: entrada ou saída. Cantina: refeição. Sem internet? A leitura fica guardada e é enviada quando voltar.' }), pend].concat(nodes).concat([res])));
    atualizaPend();
  }

  // ---------- portaria: fim de semana ----------
  function telaFds() {
    $app.textContent = ''; $app.appendChild(topo('Sábado e domingo · confirmar refeição'));
    var box = el('div', { cls: 'card', txt: 'Carregando…' }); $app.appendChild(box);
    function carrega() {
      api('fds').then(function (d) {
        box.textContent = ''; box.appendChild(el('h2', { txt: 'Quem vai comer hoje?' }));
        box.appendChild(el('div', { cls: 'muted', txt: d.fds ? 'Confirme com cada aluno. "Não" = não conta na previsão de refeições.' : 'Hoje não é sábado nem domingo: a confirmação só vale no fim de semana.' }));
        if (!d.itens.length) box.appendChild(el('div', { cls: 'muted', style: 'margin-top:10px', txt: 'Nenhum aluno registrado hoje.' }));
        d.itens.forEach(function (x) {
          var st = el('span', { cls: x.ok === 'SIM' ? 'ok' : (x.ok === 'NAO' ? 'rec' : 'amb'), txt: x.ok === 'SIM' ? 'Vai comer' : (x.ok === 'NAO' ? 'Não vai' : 'Pendente') });
          var bs = el('button', { style: 'padding:8px 14px', txt: 'Sim' }), bn = el('button', { cls: 'sec', style: 'padding:8px 14px;margin-left:6px', txt: 'Não' });
          function envia(v) { bs.disabled = bn.disabled = true; api('confirmaref', { mat: x.mat, ok: v }).then(function () { carrega(); }).catch(function (e) { bs.disabled = bn.disabled = false; st.textContent = offline(e) ? 'Sem internet' : String(e.message); }); }
          bs.onclick = function () { envia('SIM'); }; bn.onclick = function () { envia('NAO'); };
          box.appendChild(el('div', { cls: 'pres' }, [el('div', {}, [el('b', { txt: x.nome }), el('div', { cls: 'muted', txt: x.turma + ' · ' + x.hora }), st]), el('div', {}, [bs, bn])]));
        });
        var b = el('button', { cls: 'sec', style: 'margin-top:12px', txt: '↻ Atualizar' }); b.onclick = carrega; box.appendChild(b);
      }).catch(function (e) { box.textContent = ''; box.appendChild(erroBox(e)); });
    }
    carrega();
  }

  // ---------- cantina: lista da turma (só primeiro nome) ----------
  function telaListaCantina() {
    $app.textContent = ''; $app.appendChild(topo('Cantina · lista da turma'));
    var tSel = el('select'), rSel = el('select'), lista = el('div'), res = el('div'), turmasL = [];
    ['Café da manhã', 'Almoço', 'Lanche da tarde'].forEach(function (x) { rSel.appendChild(el('option', { value: x, txt: x })); }); rSel.value = 'Almoço';
    var card = el('div', { cls: 'card' }, [el('h2', { txt: 'Turma liberada ou lanche avulso' }), el('div', { cls: 'muted', txt: 'Use quando poucos alunos ficaram na escola. Só aparece número e primeiro nome. Cinza = já saiu ou não está na escola.' }),
      el('label', { txt: 'Turma' }), tSel, el('label', { txt: 'Refeição' }), rSel, res, lista]);
    $app.appendChild(card);
    function carrega() {
      if (!tSel.value) return; lista.textContent = 'Carregando…';
      api('cantturma', { turma: tSel.value, refeicao: rSel.value }).then(function (d) {
        lista.textContent = ''; if (!d.itens.length) lista.appendChild(el('div', { cls: 'muted', txt: 'Nenhum aluno nesta turma.' }));
        d.itens.forEach(function (i) {
          var b = el('button', { style: 'width:100%;margin-top:6px;text-align:left;padding:13px' + (i.estado === 'cinza' ? ';opacity:.45' : ''), cls: i.estado === 'servido' ? 'sec' : '', txt: i.n + ' · ' + i.nome + (i.estado === 'servido' ? '  ✔ servido' : '') });
          if (i.estado !== 'ativo') b.disabled = true;
          b.onclick = function () { b.disabled = true; api('cantregistra', { k: i.k, refeicao: rSel.value }).then(function (r) { if (r.dup) mostraRes(res, 'amb', i.nome + ' · já servido', rSel.value); else mostraRes(res, 'ok', '✔ ' + i.nome, rSel.value); carrega(); }).catch(function (e) { b.disabled = false; mostraRes(res, 'rec', 'Não registrado', offline(e) ? 'Sem internet.' : String(e.message)); }); };
          lista.appendChild(b);
        });
        var rb = el('button', { cls: 'sec', style: 'margin-top:10px', txt: '↻ Atualizar' }); rb.onclick = carrega; lista.appendChild(rb);
      }).catch(function (e) { lista.textContent = ''; lista.appendChild(erroBox(e)); });
    }
    tSel.onchange = carrega; rSel.onchange = carrega;
    api('hoje').then(function (d) {
      turmasL = d.turmas || []; tSel.appendChild(el('option', { value: '', txt: 'Escolha a turma…' })); turmasL.forEach(function (x) { tSel.appendChild(el('option', { value: x, txt: x })); });
      card.appendChild(loteBox('Só a quantidade (sem lista)', turmasL, function () { return 'refeicao'; }, function () { return { refeicao: rSel.value }; }, res, function (r) { mostraRes(res, 'ok', '✔ ' + r.qtd + ' servido(s)', rSel.value); }));
    }).catch(function (e) { lista.appendChild(erroBox(e)); });
  }

  // ---------- painel do dia (portaria, cantina e direção): gráficos ----------
  function kpi(v, l) { return el('div', { cls: 'kpi' }, [el('b', { txt: v }), el('span', { txt: l })]); }
  function barH(rot, v, tot, txt, cor) { var p = tot ? Math.min(100, v * 100 / tot) : 0; return el('div', { cls: 'hb' }, [el('div', { cls: 'hbt' }, [el('span', { txt: rot }), el('b', { txt: txt })]), el('div', { cls: 'prog' }, [el('i', { style: 'width:' + p + '%;background:' + (cor || 'var(--navy)') })])]); }
  function barsV(itens, cor) {
    var max = Math.max.apply(null, itens.map(function (x) { return x.n; }).concat([1])), box = el('div', { cls: 'vb' });
    itens.forEach(function (x) { box.appendChild(el('div', { cls: 'vbc' }, [el('small', { txt: x.n ? x.n : '' }), el('i', { style: 'height:' + Math.max(2, x.n * 100 / max) + '%;background:' + (cor || 'var(--navy)') }), el('small', { txt: x.faixa.slice(0, 5) })])); });
    return el('div', { cls: 'vbw' }, [box]);
  }
  function telaHoje() {
    $app.textContent = ''; $app.appendChild(topo('Painel de hoje'));
    var box = el('div', { cls: 'card', txt: 'Carregando…' }); $app.appendChild(box);
    function carrega() {
      api('hoje').then(function (d) {
        box.textContent = '';
        if (d.simulado) box.appendChild(el('div', { cls: 'off', txt: 'Dados de demonstração (simulados) · nenhum aluno real' }));
        box.appendChild(el('h2', { txt: d.data + ' · atualizado às ' + d.agora }));
        box.appendChild(el('div', { cls: 'kpis' }, [kpi(d.naEscola, 'Na escola agora'), kpi(d.presentes, 'Presentes (' + d.pctPresenca + '%)'), kpi(d.sairam, 'Já saíram'), kpi(d.ausentes, 'Ausentes')]));
        box.appendChild(el('div', { cls: 'muted', txt: d.media5 === null ? 'Sem dias anteriores para comparar.' : 'Média de presentes nos últimos ' + d.diasBase + ' dias: ' + d.media5 + '.' }));
        box.appendChild(el('h2', { style: 'margin-top:16px', txt: 'Refeições: servidos ÷ esperados' }));
        d.refeicoes.forEach(function (r) {
          var cls = r.status === 'encerrada' ? 'ok' : (r.status === 'em andamento' ? 'amb' : '');
          var linha = r.status === 'prevista' ? ('Esperados: ' + r.esperados + (r.previsao !== null ? ' · previsão de servidos: ~' + r.previsao : '')) : ('Esperados ' + r.esperados + ' · servidos ' + r.servidos);
          var c = el('div', { cls: 'meal' }, [el('div', { cls: 'hbt' }, [el('b', { txt: r.nome + ' · ' + r.hora }), el('span', { cls: 'chip ' + (cls || 'amb'), txt: r.status })]),
            el('div', { cls: 'big', txt: r.status === 'prevista' ? (r.previsao !== null ? '~' + r.previsao : '—') : r.servidos + (r.pct !== null ? ' · ' + r.pct + '%' : '') }),
            el('div', { cls: 'prog' }, [el('i', { style: 'width:' + Math.min(100, r.pct || 0) + '%;background:' + (r.pct >= 90 ? 'var(--grn)' : 'var(--yel)') })]),
            el('div', { cls: 'muted', txt: linha + (r.adesaoMedia !== null ? ' · adesão média: ' + r.adesaoMedia + '%' : '') })]);
          box.appendChild(c);
        });
        box.appendChild(el('div', { cls: 'muted', txt: 'Esperados = quem já tinha chegado e ainda não tinha saído até o horário da refeição (liberações antecipadas descontadas). Cada aluno conta uma vez por refeição.' }));
        if (d.chegadas.length) { box.appendChild(el('h2', { style: 'margin-top:16px', txt: 'Chegadas por horário (a cada 15 min)' })); box.appendChild(barsV(d.chegadas, 'var(--navy)')); }
        if (d.saidas.length) { box.appendChild(el('h2', { style: 'margin-top:16px', txt: 'Saídas por horário' })); box.appendChild(barsV(d.saidas, 'var(--red)')); }
        if (d.encerrado) box.appendChild(el('div', { cls: 'off', txt: 'Expediente encerrado (após ' + d.fim + '): sem lanche e sem registro de saída.' }));
        if (d.fds) box.appendChild(el('div', { cls: 'off', txt: 'Fim de semana: refeição só conta depois da confirmação da portaria. Pendentes: ' + d.pendFds }));
        function grupo(tit, arr) {
          box.appendChild(el('h2', { style: 'margin-top:16px', txt: tit }));
          arr.forEach(function (x) { box.appendChild(barH(x.k, x.presentes, x.total, x.presentes + '/' + x.total + ' · ' + x.pct + '%', x.pct >= 85 ? 'var(--grn)' : 'var(--navy)')); box.appendChild(el('div', { cls: 'muted', txt: 'Servidos: café ' + x.serv[0] + ' · almoço ' + x.serv[1] + ' · lanche ' + x.serv[2] })); });
        }
        if (d.porSerie && d.porSerie.length) grupo('Por série (100 / 200 / 300)', d.porSerie);
        if (d.porCurso && d.porCurso.length) grupo('Por curso (ADM / INT / MKT)', d.porCurso);
        box.appendChild(el('h2', { style: 'margin-top:16px', txt: 'Presença por turma' }));
        d.porTurma.forEach(function (x) { box.appendChild(barH(x.turma, x.presentes, x.total, x.presentes + '/' + x.total + ' · ' + x.pct + '%', x.pct >= 85 ? 'var(--grn)' : 'var(--navy)')); });
        if (d.ultimos && d.ultimos.length) { box.appendChild(el('h2', { style: 'margin-top:16px', txt: 'Últimas entradas' })); d.ultimos.forEach(function (u) { box.appendChild(el('div', { cls: 'pres' }, [el('span', { txt: u.nome + ' · ' + u.turma }), el('span', { cls: 'muted', txt: u.hora })])); }); }
        var b = el('button', { cls: 'sec', style: 'margin-top:12px', txt: '↻ Atualizar' }); b.onclick = carrega; box.appendChild(b);
        var mb = el('div'); box.appendChild(mb);
        api('mensal').then(function (m) {
          mb.appendChild(el('h2', { style: 'margin-top:18px', txt: 'Refeições por mês · ' + m.ano }));
          var t = el('table', { cls: 'tb' }, [el('tr', {}, ['Mês', 'Café', 'Almoço', 'Lanche', 'Total'].map(function (h) { return el('th', { txt: h }); }))]);
          m.meses.forEach(function (x) { t.appendChild(el('tr', {}, [x.rot.toUpperCase() + (x.fechado ? '' : '*'), x.cafe, x.almoco, x.lanche, x.total].map(function (v) { return el('td', { txt: String(v) }); }))); });
          var y = m.totalAno; t.appendChild(el('tr', { style: 'font-weight:800' }, ['TOTAL ' + m.ano, y.cafe, y.almoco, y.lanche, y.total].map(function (v) { return el('td', { txt: String(v) }); })));
          mb.appendChild(t); mb.appendChild(el('div', { cls: 'muted', txt: '* mês em andamento. Meses fechados ficam guardados só com os totais.' + (m.anoAnterior ? ' Ano anterior: ' + m.anoAnterior.total + ' refeições.' : '') }));
        }).catch(function () {});
      }).catch(function (e) { box.textContent = ''; box.appendChild(erroBox(e)); });
    }
    carrega(); timers.push(setInterval(carrega, 60000));
  }

  // ---------- início ----------
  if ('serviceWorker' in navigator) { window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); }); }
  if (S.tok) iniciar(); else telaLogin();
})();
