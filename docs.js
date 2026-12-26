/* docs.js (v12) - gera PDF (jsPDF) e JPG (canvas) a partir do MESMO desenho, no padrao das fichas V3.
   DocGen.pdf(d) -> Promise<Blob>   DocGen.jpg(d) -> Promise<Blob>
   d.tipo: 'ficha' (Ficha do Aluno V3) | 'boletim' (Boletim da Turma V3) | outro = tabela generica
   Texto so em Latin-1 (a fonte padrao do PDF nao tem emoji nem alguns simbolos). */
(function () {
  'use strict';
  var NAVY = '#0B1F4B', YEL = '#FFD41F', INK = '#1B2547', GRY = '#6B7794', BG = '#F4F6FB', LINE = '#D7DDEC', CREME = '#FFF6D6';
  var VERDE = '#1E7B4F', AMBAR = '#C98A12', VERM = '#B42318', TXT = { ok: '#17803d', rec: '#b42318', amb: '#8a6d00' };
  var PW = 210, PH = 297, M = 12, CW = PW - 2 * M, ROWH = 6.2, FIM = PH - 17;
  var logoCache = null, medidor = null;

  // ---------- biblioteca de PDF: tenta vendor/, raiz e CDN ----------
  function carregaLib() {
    if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve();
    var urls = ['vendor/jspdf.umd.min.js', 'jspdf.umd.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.2/jspdf.umd.min.js'];
    return urls.reduce(function (p, u) {
      return p.catch(function () { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = u; s.onload = function () { (window.jspdf && window.jspdf.jsPDF) ? ok() : no(); }; s.onerror = no; document.head.appendChild(s); }); });
    }, Promise.reject()).catch(function () { throw new Error('Não foi possível carregar a biblioteca de PDF. Envie o arquivo jspdf.umd.min.js ao GitHub (raiz) e atualize o app.'); });
  }
  function J() { return window.jspdf.jsPDF; }
  function medir(s, size, bold) { if (!medidor) medidor = new (J())({ unit: 'mm', format: 'a4' }); medidor.setFont('helvetica', bold ? 'bold' : 'normal'); medidor.setFontSize(size); return medidor.getTextWidth(String(s)); }
  function cabe(s, size, bold, maxw) { s = String(s); if (medir(s, size, bold) <= maxw) return s; while (s.length > 1 && medir(s + '…', size, bold) > maxw) s = s.slice(0, -1); return s.trim() + '…'; }
  function quebra(s, size, bold, maxw) {
    var pal = String(s).split(/\s+/), lin = [], at = '';
    pal.forEach(function (p) { var t = at ? at + ' ' + p : p; if (medir(t, size, bold) <= maxw || !at) at = t; else { lin.push(at); at = p; } });
    if (at) lin.push(at); return lin;
  }
  function hoje() { return new Date().toLocaleDateString('pt-BR'); }
  function f1(v) { return (v === null || v === undefined || v === '' || isNaN(Number(v))) ? '—' : Number(v).toFixed(1).replace('.', ','); }
  function faixa(v) { return v >= 7 ? VERDE : (v >= 6 ? AMBAR : VERM); }
  function logo() {
    if (logoCache) return Promise.resolve(logoCache);
    return (function(){return new Promise(function(ok){try{var im=new Image();im.onload=function(){try{var c=document.createElement('canvas');c.width=680;c.height=220;var x=c.getContext('2d');x.fillStyle='#0B1F4B';x.fillRect(0,0,680,220);var r=36;x.fillStyle='#FFFFFF';x.beginPath();x.moveTo(r,0);x.arcTo(680,0,680,220,r);x.arcTo(680,220,0,220,r);x.arcTo(0,220,0,0,r);x.arcTo(0,0,680,0,r);x.closePath();x.fill();var w=600,h=Math.round(w*im.naturalHeight/im.naturalWidth);x.drawImage(im,40,Math.round((220-h)/2),w,h);ok(c.toDataURL('image/png'));}catch(e){ok('');}};im.onerror=function(){ok('');};im.src='icons/logo-cempfb.png';}catch(e){ok('');}});})().then(function (u) { logoCache = u; return u; });
  }
  function matrizQR(url) { var q = qrcode(0, 'M'); q.addData(url); q.make(); var n = q.getModuleCount(), m = []; for (var r = 0; r < n; r++) { m[r] = []; for (var c = 0; c < n; c++) m[r][c] = q.isDark(r, c); } return m; }

  // ---------- pagina: lista de operacoes (mm; texto em pt) ----------
  function Pag(d, logoData) { this.d = d; this.logo = logoData; this.pages = []; this.nova(); }
  Pag.prototype.nova = function () {
    var o = this.ops = []; this.pages.push(o);
    o.push({ k: 'rect', x: M, y: 10, w: CW, h: 22, f: NAVY }, { k: 'rect', x: M, y: 32, w: CW, h: 1.6, f: YEL });
    if (this.logo) o.push({ k: 'img', d: this.logo, x: M + 4, y: 15.5, w: 34, h: 11 });
    o.push({ k: 'txt', s: 'CENTRO EDUCA MAIS PADRE FÁBIO BERTAGNOLLI', x: M + 42, y: 19.5, z: 10.5, b: 1, c: '#FFFFFF' });
    o.push({ k: 'txt', s: 'Protagonismo em ação · App CEMPFB ' + (this.d.ano || new Date().getFullYear()), x: M + 42, y: 25.5, z: 8, c: '#DDE3F5' });
    this.y = 40;
  };
  Pag.prototype.livre = function (h) { if (this.y + h > FIM) this.nova(); };
  Pag.prototype.r = function (x, y, w, h, f, extra) { var o = { k: 'rect', x: x, y: y, w: w, h: h, f: f }; if (extra) for (var k in extra) o[k] = extra[k]; this.ops.push(o); };
  Pag.prototype.t = function (s, x, y, z, b, c, a) { this.ops.push({ k: 'txt', s: String(s), x: x, y: y, z: z, b: b ? 1 : 0, c: c || INK, a: a }); };
  Pag.prototype.tri = function (a, b, c, f) { this.ops.push({ k: 'tri', p: [a, b, c], f: f }); };
  Pag.prototype.secao = function (txt, x, w) { x = x === undefined ? M : x; w = w || CW; this.r(x, this.y, w, 6.2, NAVY); this.t(txt, x + 2, this.y + 4.3, 8, 1, '#FFFFFF'); this.y += 6.2; };
  Pag.prototype.titulo = function (t1, t2) { this.t(t1, M, this.y + 5, 15, 1, NAVY); this.t(t2, M, this.y + 10.5, 8, 0, GRY); this.y += 14; };
  // celulas de informacao (rotulo pequeno + valor)
  Pag.prototype.info = function (cels) {
    var tot = cels.reduce(function (s, c) { return s + (c.w || 1); }, 0), x = M, y = this.y; this.r(M, y, CW, 12, BG);
    cels.forEach(function (c, i) {
      var w = CW * (c.w || 1) / tot; this.t(c.l, x + 2, y + 4, 6.3, 1, GRY); this.t(cabe(c.v, 10, true, w - 4), x + 2, y + 9.3, 10, 1, INK); x += w;
    }, this); this.y += 14.5;
  };
  Pag.prototype.cards = function (cs) {
    var n = cs.length, g = 3, w = (CW - g * (n - 1)) / n, y = this.y;
    cs.forEach(function (c, i) {
      var x = M + i * (w + g); this.r(x, y, w, 21, BG); this.r(x, y, 1.1, 21, NAVY);
      this.t(c.l, x + 3.5, y + 5, 6.3, 1, GRY);
      this.t(cabe(c.v, c.z || 17, true, w - 5), x + 3.5, y + 13.2, c.z || 17, 1, c.c || NAVY);
      if (c.s) this.t(cabe(c.s, 6.3, false, w - 5), x + 3.5, y + 18.3, 6.3, 0, GRY);
    }, this); this.y += 24;
  };
  // barra 0-10 com marca no 6,0
  Pag.prototype.barra = function (x, y, w, v) {
    this.r(x, y, w, 3.4, '#E4E9F5');
    if (v !== null && v !== undefined && !isNaN(v)) this.r(x, y, w * Math.max(0, Math.min(10, v)) / 10, 3.4, faixa(v));
    this.r(x + w * 0.6 - 0.15, y - 0.6, 0.3, 4.6, '#222222');
  };
  Pag.prototype.tracejado = function (x, y, w, c) { for (var i = 0; i < w; i += 3) this.r(x + i, y, Math.min(1.7, w - i), 0.25, c || '#444444'); };
  // grafico de barras verticais (0-10). itens: [{r, a, b}] ; b = media da turma (losango)
  Pag.prototype.vbars = function (x, y, w, h, titulo, itens, comTurma) {
    this.r(x, y, w, h, '#FFFFFF', { s: LINE });
    this.t(titulo, x + w / 2, y + 5, 8, 1, INK, 'c');
    var px = x + 9, pw = w - 13, py = y + 9, ph = h - 9 - 17, n = Math.max(1, itens.length), slot = pw / n, bw = Math.min(slot * 0.55, 11);
    for (var g = 0; g <= 10; g += 2) { var gy = py + ph - ph * g / 10; this.r(px, gy, pw, 0.12, '#E3E7F0'); this.t(String(g), px - 1.5, gy + 1, 6, 0, GRY, 'r'); }
    this.tracejado(px, py + ph - ph * 0.6, pw, '#333333');
    itens.forEach(function (it, i) {
      var cx = px + slot * i + slot / 2;
      if (it.a !== null && it.a !== undefined && !isNaN(it.a)) { var bh = ph * it.a / 10; this.r(cx - bw / 2, py + ph - bh, bw, bh, faixa(it.a)); this.t(f1(it.a), cx, py + ph - bh - 1.2, 7, 1, INK, 'c'); }
      if (comTurma && it.b !== null && it.b !== undefined && !isNaN(it.b)) { var dy = py + ph - ph * it.b / 10, s = 1.7; this.tri([cx - s, dy], [cx + s, dy], [cx, dy - s], '#7A8099'); this.tri([cx - s, dy], [cx + s, dy], [cx, dy + s], '#7A8099'); }
      quebra(it.r, 5.8, false, slot - 1).slice(0, 3).forEach(function (l, j) { this.t(l, cx, py + ph + 3.6 + j * 2.6, 5.8, 0, INK, 'c'); }, this);
    }, this);
    // legenda
    var ly = y + h - 3, lx = x + 4;
    [[VERDE, '>= 7,0'], [AMBAR, '6,0 a 6,9'], [VERM, '< 6,0']].forEach(function (L) { this.r(lx, ly - 1.8, 4, 1.4, L[0]); this.t(L[1], lx + 5, ly - 0.3, 5.5, 0, INK); lx += 15; }, this);
    this.tracejado(lx, ly - 1.1, 5, '#333333'); if (w > 70) { this.t('Mínima 6,0', lx + 6, ly - 0.3, 5.5, 0, INK); lx += 19; } else lx += 8;
    if (comTurma) { this.tri([lx, ly - 1.1], [lx + 3, ly - 1.1], [lx + 1.5, ly - 2.6], '#7A8099'); this.tri([lx, ly - 1.1], [lx + 3, ly - 1.1], [lx + 1.5, ly + 0.4], '#7A8099'); this.t('Turma', lx + 4.5, ly - 0.3, 5.5, 0, INK); }
  };
  Pag.prototype.rodapes = function () {
    var n = this.pages.length, d = this.d;
    this.pages.forEach(function (p, i) {
      p.push({ k: 'rect', x: M, y: PH - 14, w: CW, h: 0.5, f: YEL });
      p.push({ k: 'txt', s: 'O que construímos hoje definirá nosso amanhã!', x: PW / 2, y: PH - 4.6, z: 7, b: 1, c: NAVY, a: 'c' });
      var nota = (d.nota ? d.nota + ' ' : '') + 'Documento gerado pelo App CEMPFB; conferir na secretaria em caso de dúvida.';
      quebra(nota, 6.3, false, CW - 36).slice(0, 2).forEach(function (t, j) { p.push({ k: 'txt', s: t, x: M, y: PH - 10 + j * 2.9, z: 6.3, c: GRY }); });
      p.push({ k: 'txt', s: 'Emitido em ' + hoje() + ' · pág. ' + (i + 1) + '/' + n, x: M + CW, y: PH - 10, z: 6.3, c: GRY, a: 'r' });
    });
  };
  // tabela com colunas flexiveis. cols:[{h, w, a:'l'|'c', f:(row)=>cell|'bar'}]
  Pag.prototype.tabela = function (cols, rows, opt) {
    opt = opt || {}; var self = this, tot = cols.reduce(function (s, c) { return s + c.w; }, 0), cw = cols.map(function (c) { return CW * c.w / tot; });
    function cab() { self.r(M, self.y, CW, 7, NAVY); var x = M; cols.forEach(function (c, i) { c.a === 'l' ? self.t(c.h, x + 2, self.y + 4.6, 7.5, 1, '#FFFFFF') : self.t(c.h, x + cw[i] / 2, self.y + 4.6, 7.5, 1, '#FFFFFF', 'c'); x += cw[i]; }); self.y += 7; }
    this.livre(7 + ROWH * 2); cab();
    rows.forEach(function (row, ri) {
      if (self.y + ROWH > FIM) { self.nova(); cab(); }
      if (ri % 2) self.r(M, self.y, CW, ROWH, '#F7F9FD');
      var x = M;
      cols.forEach(function (c, i) {
        var cel = row[i]; if (c.bar) { var v = cel === '' || cel === null || cel === undefined ? null : Number(cel); self.barra(x + 2, self.y + 1.4, cw[i] - 4, v); x += cw[i]; return; }
        var t = (cel && cel.t !== undefined) ? cel.t : cel, cor = cel && cel.c ? TXT[cel.c] : INK, b = !!(cel && (cel.c || cel.b));
        if (c.a === 'l') self.t(cabe(t, 8.2, false, cw[i] - 3), x + 2, self.y + 4.3, 8.2, 0, INK);
        else self.t(cabe(t, 8.2, b, cw[i] - 2), x + cw[i] / 2, self.y + 4.3, 8.2, b, cor, 'c');
        x += cw[i];
      });
      self.r(M, self.y + ROWH - 0.15, CW, 0.15, LINE); self.y += ROWH;
    });
    if (!rows.length) { this.t('Sem dados para exibir.', M + 2, this.y + 5, 9, 0, GRY); this.y += 8; }
  };

  // ---------- layouts ----------
  function layFicha(d, logoData) {
    var P = new Pag(d, logoData);
    P.titulo('FICHA DO ALUNO · notas e evolução', (d.prof ? 'Prof. ' + d.prof + ' · ' : '') + 'Emissão: ' + hoje());
    P.info([{ l: 'TURMA', v: d.turma, w: 1.1 }, { l: 'ALUNO', v: d.nome, w: 3.2 }, { l: 'CÓD. / MATRÍCULA', v: d.cod, w: 1.5 }, { l: 'SITUAÇÃO', v: d.situacao || 'Ativo', w: 1 }]);
    P.cards([{ l: 'MÉDIA GERAL (das médias)', v: d.mediaGeral }, { l: 'COMPONENTES APROVADOS', v: d.aprovados }, { l: 'FALTAS · LIMITE 25%', v: d.faltasTxt || '—', z: 15 }, { l: 'ALERTAS', v: d.alertas, c: d.alertasCor === 'rec' ? VERM : (d.alertasCor === 'ok' ? VERDE : NAVY), z: 13 }]);
    P.secao('NOTAS POR COMPONENTE');
    var cols = [{ h: 'Per.', w: 0.8 }, { h: 'Componente', w: 3.0, a: 'l' }, { h: 'AV-1', w: 0.9 }, { h: 'RP-1', w: 0.9 }, { h: 'AV-2', w: 0.9 }, { h: 'Média', w: 1 }, { h: 'Nota (0–10)', w: 2.0, bar: 1 }];
    if (d.comTurma) cols.push({ h: 'Turma', w: 1 }); cols.push({ h: 'Situação', w: 3.3 });
    P.tabela(cols, d.comps.map(function (c) {
      var r = [c.per + 'º', c.comp, c.av1, c.rp1, c.av2, { t: f1(c.media), c: c.cls }, c.media]; if (d.comTurma) r.push(f1(c.turma)); r.push({ t: c.sitTxt, c: c.cls }); return r;
    }));
    P.t('Barra = nota do aluno; marca = nota mínima 6,0.' + (d.comTurma ? ' A coluna Turma é a média da turma no componente: apenas informativa, não entra no cálculo da nota.' : ''), M, P.y + 3.6, 6.3, 0, GRY); P.y += 7;
    // evolucao + frequencia
    P.livre(34); var y0 = P.y, hw = CW / 2 - 2;
    P.secao('EVOLUÇÃO POR PERÍODO', M, hw);
    d.evo.forEach(function (e, i) {
      var y = P.y; if (i % 2) P.r(M, y, hw, 6, '#F7F9FD'); P.t((i + 1) + 'º per.', M + 2, y + 4.1, 8, 1, INK);
      if (e.m === null) P.t('sem lançamentos', M + hw / 2 + 4, y + 4.1, 7.5, 0, GRY, 'c');
      else { P.barra(M + 18, y + 1.3, 40, e.m); P.t(f1(e.m), M + 62, y + 4.2, 8, 1, INK); if (e.v !== null && e.v !== undefined) P.t((e.v > 0 ? '+' : '') + String(e.v.toFixed(1)).replace('.', ',') + (e.v > 0 ? ' (sobe)' : (e.v < 0 ? ' (cai)' : '')), M + hw - 2, y + 4.2, 7.5, 1, e.v < 0 ? VERM : (e.v > 0 ? VERDE : GRY), 'r'); }
      P.y += 6;
    });
    var yFim = P.y; P.y = y0; var fx = M + CW / 2 + 2;
    P.secao('FREQUÊNCIA', fx, hw); var fy = P.y;
    (d.freq && d.freq.linhas ? d.freq.linhas : ['Sem registros de frequência no período.']).forEach(function (l, i) { P.t(l, fx + 2, fy + 4.2 + i * 5.2, 7.5, i === 0 ? 1 : 0, INK); });
    if (d.freq && d.freq.pct !== null && d.freq.pct !== undefined) {
      var bw = hw - 8, by = fy + 4.2 + (d.freq.linhas.length) * 5.2 + 1; P.r(fx + 4, by, bw, 3.4, '#E4E9F5'); var p = Math.min(30, d.freq.pct);
      P.r(fx + 4, by, bw * p / 30, 3.4, d.freq.pct >= 25 ? VERM : (d.freq.pct >= 15 ? AMBAR : VERDE)); P.r(fx + 4 + bw * 15 / 30 - 0.15, by - 0.6, 0.3, 4.6, '#222222'); P.r(fx + 4 + bw * 25 / 30 - 0.15, by - 0.6, 0.3, 4.6, '#222222');
      P.t('15%', fx + 4 + bw * 15 / 30, by + 7, 5.8, 0, GRY, 'c'); P.t('25%', fx + 4 + bw * 25 / 30, by + 7, 5.8, 0, GRY, 'c');
    }
    P.y = Math.max(yFim, y0 + 6.2 + 5.2 * 4 + 6) + 3;
    // orientacoes
    P.livre(20); P.secao('ORIENTAÇÕES');
    d.orient.forEach(function (o, i) { P.r(M, P.y, CW, 6, i % 2 ? '#F7F9FD' : '#FFFFFF'); P.t(cabe(o, 7.8, false, CW - 4), M + 2, P.y + 4.1, 7.8, 0, INK); P.y += 6; });
    P.y += 3;
    // graficos + QR
    var gh = 62; P.livre(gh + 8); P.secao('GRÁFICOS · média por componente e por período (verde >= 7,0 · âmbar 6,0 a 6,9 · vermelho < 6,0)');
    var gy = P.y + 1.5, w1 = 86, w2 = 58, qx = M + w1 + w2 + 6;
    P.vbars(M, gy, w1, gh, 'Média por componente', d.comps.map(function (c) { return { r: c.comp, a: c.media, b: c.turma }; }), d.comTurma);
    P.vbars(M + w1 + 3, gy, w2, gh, 'Média por período', d.evo.map(function (e, i) { return { r: (i + 1) + 'º per.', a: e.m }; }), false);
    var qw = CW - (qx - M); var q = Math.min(qw - 2, 32); P.r(qx + (qw - q) / 2 - 1.5, gy, q + 3, q + 3, '#FFFFFF', { s: LINE });
    P.ops.push({ k: 'qr', m: matrizQR(d.qr.url), x: qx + (qw - q) / 2, y: gy + 1.5, w: q });
    quebra('Aponte a câmera do celular para abrir a ficha digital.', 6, false, qw).forEach(function (l, i) { P.t(l, qx + qw / 2, gy + q + 8 + i * 2.8, 6, 0, GRY, 'c'); });
    P.y = gy + gh + 2; P.rodapes(); return P.pages;
  }
  function layBoletim(d, logoData) {
    var P = new Pag(d, logoData), c = d.cards;
    P.titulo('BOLETIM DA TURMA · relatório de notas e indicadores', 'Apoio ao acompanhamento do lançamento de notas');
    P.info([{ l: 'TURMA', v: d.turma, w: 1 }, { l: 'COMPONENTE', v: d.comp, w: 2 }, { l: 'PROFESSOR', v: d.prof, w: 2 }, { l: 'PERÍODO', v: d.periodo, w: 1 }, { l: 'EMISSÃO', v: hoje(), w: 1 }]);
    P.cards([{ l: 'ESTUDANTES', v: String(c.n), s: 'média da turma ' + f1(c.medTurma) + ' · mediana ' + f1(c.mdn) }, { l: 'APROVADOS', v: String(c.apr), c: VERDE, s: c.pct + ' da turma' }, { l: 'EM RECUPERAÇÃO', v: String(c.rec), c: VERM, s: 'RP-1: ' + c.conv + ' convocados · ' + c.recup + ' recuperados' }, { l: 'A LANÇAR', v: String(c.pend), c: AMBAR, s: 'AV-2: ' + c.pAv2 + ' · RP-1: ' + c.pRp1 + ' · AV-1: ' + c.pAv1 }]);
    P.t('LISTA NOMINAL', M, P.y + 2, 7.5, 1, INK); P.y += 4;
    var cols = [{ h: '#', w: 0.6 }, { h: 'Estudante', w: 3.6, a: 'l' }, { h: 'AV-1', w: 0.9 }, { h: 'RP-1', w: 0.9 }, { h: 'AV-2', w: 0.9 }, { h: 'Média', w: 1 }, { h: 'Nota (0–10)', w: 2.1, bar: 1 }, { h: 'Situação', w: 2.2 }, { h: 'Lançamento', w: 2 }];
    P.tabela(cols, d.rows.map(function (r, i) { return [String(i + 1), r.nome, r.av1, r.rp1, r.av2, { t: f1(r.media), c: r.cls, b: 1 }, r.media, { t: r.sitTxt, c: r.cls }, { t: r.lanc, c: r.lancCls }]; }));
    P.livre(14); var y = P.y + 1; P.r(M, y, CW, 0.5, NAVY); P.r(M, y + 0.5, CW, 7, BG);
    var tot = cols.reduce(function (s, k) { return s + k.w; }, 0), cx = M, pos = [];
    cols.forEach(function (k) { pos.push([cx, CW * k.w / tot]); cx += CW * k.w / tot; });
    P.t('MÉDIA DA TURMA', M + 2, y + 5, 7.5, 1, NAVY);
    [['av1', 2], ['rp1', 3], ['av2', 4]].forEach(function (a) { P.t(f1(d.medias[a[0]]), pos[a[1]][0] + pos[a[1]][1] / 2, y + 5, 8.2, 1, INK, 'c'); });
    P.t(f1(d.medias.media), pos[5][0] + pos[5][1] / 2, y + 5, 8.2, 1, VERDE, 'c'); P.barra(pos[6][0] + 2, y + 2.4, pos[6][1] - 4, d.medias.media);
    P.t(c.pct + ' aprovados', pos[7][0] + pos[7][1] / 2, y + 5, 7.5, 1, INK, 'c');
    P.y = y + 10;
    quebra('Média = melhor entre AV-1 e RP-1, combinada com a AV-2 (média simples; sem AV-2, vale a 1ª avaliação), arredondada a 1 casa. APROVADO >= 6,0 · RECUPERAÇÃO < 6,0. "Lançamento" mostra o que ainda falta lançar.', 6.3, false, CW).forEach(function (l, i) { P.t(l, M, P.y + 2 + i * 2.8, 6.3, 0, GRY); });
    P.y += 9; P.rodapes(); return P.pages;
  }
  function layGenerico(d, logoData) {
    var P = new Pag(d, logoData); P.titulo(d.titulo, ''); quebra(d.sub || '', 8.5, false, CW).slice(0, 2).forEach(function (t, i) { P.t(t, M, P.y - 3.2 + i * 4, 8.5, 0, GRY); }); P.y += 2;
    if (d.kpis && d.kpis.length) P.cards(d.kpis.slice(0, 6).map(function (k) { return { l: String(k[0]).toUpperCase(), v: String(k[1]), z: 15 }; }));
    var tot = (d.w || d.cols.map(function () { return 1; }));
    P.tabela(d.cols.map(function (h, i) { return { h: h, w: tot[i], a: i === 0 ? 'l' : 'c' }; }), d.rows);
    P.y += 2; P.rodapes(); return P.pages;
  }
  // ---------- v18.4: declaracoes / autorizacoes (uma pagina por aluno) ----------
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function dataExt() { var n = new Date(); return n.getDate() + ' de ' + MESES[n.getMonth()] + ' de ' + n.getFullYear(); }
  function layDeclaracao(d, logoData) {
    var P = new Pag(d, logoData), first = true;
    d.docs.forEach(function (x) {
      if (!first) P.nova(); first = false;
      P.t(d.titulo, PW / 2, P.y + 6, 13, 1, NAVY, 'c'); P.y += 11;
      if (/^AUT-/.test(x.numero)) { P.ops.push({ k: 'qr', m: matrizQR('CEMPFB-AUT:' + x.numero), x: PW - M - 27, y: P.y - 2, w: 25 }); P.t('Leitura do professor', PW - M - 14.5, P.y + 24, 6.5, 0, GRY, 'c'); }
      P.t('Nº ' + x.numero, PW / 2, P.y + 1, 8, 0, GRY, 'c'); P.y += 9;
      x.paragrafos.forEach(function (par) {
        quebra(par, 10.5, false, CW - 4).forEach(function (ln) { P.livre(7); P.t(ln, M + 2, P.y + 4, 10.5, 0, INK); P.y += 5.6; }); P.y += 3;
      });
      P.livre(30); P.y += 4; P.t('Balsas/MA, ' + dataExt() + '.', M + 2, P.y + 4, 10, 0, INK); P.y += 14;
      if (d.bloco) {
        P.livre(60); P.secao('RESPONSÁVEL', M, CW);
        ['Nome completo:', 'CPF / RG:', 'Telefone de contato:'].forEach(function (l) { P.t(l, M + 2, P.y + 7, 9, 1, GRY); P.r(M + 38, P.y + 7.6, CW - 40, 0.2, '#9AA6C4'); P.y += 9; });
        if (d.saude) { ['Restrições de saúde, alergias ou medicamentos:', 'Contato de emergência (nome e telefone):'].forEach(function (l) { P.t(l, M + 2, P.y + 7, 9, 1, GRY); P.y += 9; P.r(M + 2, P.y + 4, CW - 4, 0.2, '#9AA6C4'); P.y += 5; }); }
        P.y += 8; P.r(M + 30, P.y + 6, CW - 60, 0.3, '#0B1F4B'); P.t('Assinatura do responsável', PW / 2, P.y + 11, 8.5, 0, GRY, 'c'); P.y += 18;
      } else {
        P.livre(44); P.y += 12; var ass = [[d.assina || '', 'Professor(a) responsável']]; if (d.assinaturas && d.assinaturas.length) d.assinaturas.slice(0, 3).forEach(function (a) { ass.push([a.n, a.f]); }); else { if (d.coord) ass.push([d.coord, 'Coordenação Pedagógica']); ass.push([d.direcao || '', 'Direção']); }
        var gap = 10, mw = (CW - gap * (ass.length - 1)) / ass.length, y0 = P.y + 8, sz = ass.length > 2 ? 8.5 : 9.5;
        ass.forEach(function (c, i) {
          var x0 = M + i * (mw + gap); P.r(x0, y0, mw, 0.3, '#0B1F4B');
          if (c[0]) P.t(cabe(c[0], sz, true, mw), x0 + mw / 2, y0 + 5, sz, 1, INK, 'c');
          P.t(c[1], x0 + mw / 2, y0 + (c[0] ? 10 : 5), 8, 0, GRY, 'c');
        });
        P.t('Centro Educa Mais Padre Fábio Bertagnolli', PW / 2, y0 + 17, 8.5, 0, GRY, 'c'); P.y += 28;
      }
    });
    P.rodapes(); return P.pages;
  }
  function layout(d, logoData) { if (d.tipo === 'declaracao') return layDeclaracao(d, logoData); return d.tipo === 'ficha' ? layFicha(d, logoData) : (d.tipo === 'boletim' ? layBoletim(d, logoData) : layGenerico(d, logoData)); }

  // ---------- renderizadores ----------
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function renderPdf(pages) {
    var pdf = new (J())({ unit: 'mm', format: 'a4', compress: true });
    pages.forEach(function (ops, pi) {
      if (pi) pdf.addPage();
      ops.forEach(function (o) {
        if (o.k === 'rect') {
          var f = rgb(o.f); pdf.setFillColor(f[0], f[1], f[2]);
          if (o.s) { var s = rgb(o.s); pdf.setDrawColor(s[0], s[1], s[2]); pdf.setLineWidth(0.2); pdf.rect(o.x, o.y, o.w, o.h, 'FD'); } else pdf.rect(o.x, o.y, o.w, o.h, 'F');
        } else if (o.k === 'tri') { var g = rgb(o.f); pdf.setFillColor(g[0], g[1], g[2]); pdf.triangle(o.p[0][0], o.p[0][1], o.p[1][0], o.p[1][1], o.p[2][0], o.p[2][1], 'F'); }
        else if (o.k === 'txt') { var c = rgb(o.c); pdf.setTextColor(c[0], c[1], c[2]); pdf.setFont('helvetica', o.b ? 'bold' : 'normal'); pdf.setFontSize(o.z); pdf.text(String(o.s), o.x, o.y, { align: o.a === 'c' ? 'center' : (o.a === 'r' ? 'right' : 'left') }); }
        else if (o.k === 'img') { try { pdf.addImage(o.d, 'PNG', o.x, o.y, o.w, o.h); } catch (e) { } }
        else if (o.k === 'qr') { pdf.setFillColor(0, 0, 0); var n = o.m.length, u = o.w / (n + 4); for (var r = 0; r < n; r++) for (var c2 = 0; c2 < n; c2++) if (o.m[r][c2]) pdf.rect(o.x + (c2 + 2) * u, o.y + (r + 2) * u, u + 0.02, u + 0.02, 'F'); }
      });
    });
    return pdf.output('blob');
  }
  function renderJpg(pages) {
    var K = 1240 / PW, pt = K * 25.4 / 72, cv = document.createElement('canvas'); cv.width = 1240; cv.height = Math.round(PH * K * pages.length);
    var x = cv.getContext('2d'); x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, cv.width, cv.height); var pend = [];
    pages.forEach(function (ops, pi) {
      var oy = pi * PH; if (pi) { x.fillStyle = '#C9D0E3'; x.fillRect(0, oy * K - 3, cv.width, 6); }
      ops.forEach(function (o) {
        if (o.k === 'rect') { x.fillStyle = o.f; x.fillRect(o.x * K, (o.y + oy) * K, o.w * K, o.h * K); if (o.s) { x.strokeStyle = o.s; x.lineWidth = 1.5; x.strokeRect(o.x * K, (o.y + oy) * K, o.w * K, o.h * K); } }
        else if (o.k === 'tri') { x.fillStyle = o.f; x.beginPath(); x.moveTo(o.p[0][0] * K, (o.p[0][1] + oy) * K); x.lineTo(o.p[1][0] * K, (o.p[1][1] + oy) * K); x.lineTo(o.p[2][0] * K, (o.p[2][1] + oy) * K); x.closePath(); x.fill(); }
        else if (o.k === 'txt') { x.fillStyle = o.c; x.font = (o.b ? 'bold ' : '') + (o.z * pt) + 'px Helvetica, Arial, sans-serif'; x.textAlign = o.a === 'c' ? 'center' : (o.a === 'r' ? 'right' : 'left'); x.textBaseline = 'alphabetic'; x.fillText(String(o.s), o.x * K, (o.y + oy) * K); }
        else if (o.k === 'img') { pend.push(new Promise(function (ok) { var im = new Image(); im.onload = function () { x.drawImage(im, o.x * K, (o.y + oy) * K, o.w * K, o.h * K); ok(); }; im.onerror = ok; im.src = o.d; })); }
        else if (o.k === 'qr') { var n = o.m.length, u = o.w * K / (n + 4); x.fillStyle = '#000000'; for (var r2 = 0; r2 < n; r2++) for (var c2 = 0; c2 < n; c2++) if (o.m[r2][c2]) x.fillRect(o.x * K + (c2 + 2) * u, (o.y + oy) * K + (r2 + 2) * u, u + 0.5, u + 0.5); }
      });
    });
    return Promise.all(pend).then(function () { return new Promise(function (ok) { cv.toBlob(ok, 'image/jpeg', 0.92); }); });
  }
  function prepara(d) { return carregaLib().then(logo).then(function (l) { return layout(d, l); }); }
  window.DocGen = {
    pdf: function (d) { return prepara(d).then(renderPdf); },
    jpg: function (d) { return prepara(d).then(renderJpg); },
    paginas: function (d) { return prepara(d).then(function (p) { return p.length; }); },
    lib: carregaLib, _lay: function (d) { return prepara(d); }
  };
})();
