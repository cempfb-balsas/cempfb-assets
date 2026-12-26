/* omr.js (v13) - Correcao automatica por QR: gera o CARTAO-RESPOSTA (PDF/JPG) e le a foto do cartao (QR + 4 ancoras + bolinhas).
   Cartao em BLOCOS (uma coluna por disciplina; padrao 8 questoes, AEE 4, ate 10), 6 ou 8 cartoes por folha A4, com linha de corte e tesoura.
   Leitura em JavaScript puro (canvas), sem OpenCV.  OMR.cartoes(prova, itens) -> Promise<{pdf,jpg,paginas}>   OMR.lerQuadro(src) -> {qr, est, ok, blocos, resp, flags, motivo}
   QR = CQ-<prova>-<matricula>-<tipo A|B|C>-<estrutura>-<assinatura>  (estrutura: nº de questoes de cada bloco, 1-9 e A=10).  Texto so em Latin-1. */
(function () {
  'use strict';
  var NAVY = '#0B1F4B', YEL = '#FFD41F', INK = '#1B2547', GRY = '#6B7794', LINE = '#C9D0E3', BOL = '#9AA3B5', FAIXA = '#F4F6FB', CUT = '#555555';
  var TIPOS = { A: { nome: 'LARANJA', cor: '#F57C00', faixa: '' }, B: { nome: 'MELANCIA', cor: '#C2185B', faixa: '#2E7D32' }, C: { nome: 'UVA', cor: '#6A1B9A', faixa: '#FFD41F' } };
  var FM = { P6: { W: 99, H: 95, pmax: 5.6, fim: 83.8 }, P8: { W: 99, H: 71, pmax: 5.0, fim: 59.8 } };   // formatos: 6 ou 8 cartoes por folha A4 (retrato)
  var AS = 5, A0 = 3, MARG = 6, Y_HDR = 38.6, Y_ROW0 = 49.5;
  var medidor = null;

  function qch(n) { return n >= 10 ? 'A' : String(n); }            // 1..10 -> '1'..'9','A'
  function chq(c) { return c === 'A' ? 10 : Number(c); }
  function fmtDe(est) { var m = 0; for (var i = 0; i < est.length; i++) m = Math.max(m, chq(est.charAt(i))); return m <= 4 ? 'P8' : 'P6'; }
  function ancoras(fmt) { var F = FM[fmt], a = A0 + AS / 2; return [[a, a], [F.W - a, a], [a, F.H - a], [F.W - a, F.H - a]]; }   // TL, TR, BL, BR (centros, mm)
  function geom(est) {
    var fmt = fmtDe(est), F = FM[fmt], nb = est.length, ns = [], i, nmax = 0; for (i = 0; i < nb; i++) { ns.push(chq(est.charAt(i))); nmax = Math.max(nmax, ns[i]); }
    var bw = Math.min(91 / nb, 30), x0 = (F.W - nb * bw) / 2, pitch = Math.min(F.pmax, (F.fim - Y_ROW0) / Math.max(1, nmax - 1)), R = Math.min(1.5, pitch * 0.36);
    return { fmt: fmt, W: F.W, H: F.H, nb: nb, ns: ns, nmax: nmax, bw: bw, x0: x0, pitch: pitch, R: R, bdx: Math.min(4.8, (bw - 7 - R - 0.5) / 4) };
  }
  function bolha(g, b, q, j) { return [g.x0 + b * g.bw + 7 + j * g.bdx, Y_ROW0 + q * g.pitch]; }

  // ---------- biblioteca de PDF ----------
  function lib() {
    if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve();
    if (window.DocGen && DocGen.lib) return DocGen.lib();
    return Promise.reject(new Error('Biblioteca de PDF ausente.'));
  }
  function medir(s, z, b) { if (!medidor) medidor = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }); medidor.setFont('helvetica', b ? 'bold' : 'normal'); medidor.setFontSize(z); return medidor.getTextWidth(String(s)); }
  function cabe(s, z, b, max) { s = String(s); if (medir(s, z, b) <= max) return s; while (s.length > 1 && medir(s + '...', z, b) > max) s = s.slice(0, -1); return s.trim() + '...'; }
  function quebra(s, z, b, max) { var pal = String(s).split(/\s+/), lin = [], at = ''; pal.forEach(function (p) { var t = at ? at + ' ' + p : p; if (medir(t, z, b) <= max || !at) at = t; else { lin.push(at); at = p; } }); if (at) lin.push(at); return lin; }
  function logo() {
    return fetch('icons/logo-cempfb.png').then(function (r) { return r.blob(); }).then(function (b) { return new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { ok(fr.result); }; fr.readAsDataURL(b); }); }).catch(function () { return ''; });
  }
  function matrizQR(txt) { var q = qrcode(0, 'M'); q.addData(txt, 'Alphanumeric'); q.make(); var n = q.getModuleCount(), m = []; for (var r = 0; r < n; r++) { m[r] = []; for (var c = 0; c < n; c++) m[r][c] = q.isDark(r, c); } return m; }
  function avRot(av) { return { AV1: 'AV-1', RP1: 'RP-1', AV2: 'AV-2' }[av] || av; }
  function f1(v) { return String(Math.round(Number(v) * 100) / 100).replace('.', ','); }

  // ---------- desenho de UM cartao (mm da folha; ox, oy = canto do cartao) ----------
  // p: {id, turma, bim, av, grupo, blocos:[{comp, nq, prof}]}   it: {mat, nome, tipo, qr}
  function cartao(o, ox, oy, p, it, logoData) {
    var est = p.blocos.map(function (b) { return qch(b.nq); }).join(''), g = geom(est), W = g.W, H = g.H;
    function R(x, y, w, h, f, s) { var q = { k: 'rect', x: ox + x, y: oy + y, w: w, h: h, f: f }; if (s) q.s = s; o.push(q); }
    function T(s, x, y, z, b, c, a) { o.push({ k: 'txt', s: String(s), x: ox + x, y: oy + y, z: z, b: b ? 1 : 0, c: c || INK, a: a }); }
    var tp = TIPOS[it.tipo] || TIPOS.A, QS = 18;
    ancoras(g.fmt).forEach(function (a) { R(a[0] - AS / 2, a[1] - AS / 2, AS, AS, '#000000'); });
    if (logoData) o.push({ k: 'img', d: logoData, x: ox + 10, y: oy + 3.4, w: 20, h: 4.9 });
    T('CARTÃO-RESPOSTA', 33, 7.4, 9, 1, NAVY); T('CENTRO EDUCA MAIS PADRE FÁBIO BERTAGNOLLI', 33, 10.6, 4.4, 1, GRY);
    var tw = W - 3 - QS - 2 - 10;
    T(cabe(it.nome, 6.8, true, tw), 10, 16.4, 6.8, 1, INK);
    T(cabe('Matrícula ' + it.mat + '  ·  Turma ' + p.turma, 5.4, false, tw), 10, 20, 5.4, 0, INK);
    T(cabe(avRot(p.av) + '  ·  ' + p.bim + 'º período  ·  ' + g.ns.reduce(function (a, b) { return a + b; }, 0) + ' questões', 5.2, false, tw), 10, 23.2, 5.2, 0, GRY);
    R(W - 3 - QS - 0.75, 8.5, QS + 1.5, QS + 1.5, '#FFFFFF', LINE); o.push({ k: 'qr', m: matrizQR(it.qr), x: ox + W - 3 - QS, y: oy + 9.2, w: QS });
    R(3, 28.4, W - 6, 5, tp.cor); T('PROVA ' + tp.nome + '  ·  Tipo ' + it.tipo + (p.grupo === 'AEE' ? '  ·  AEE' : ''), W / 2, 32, 7, 1, '#FFFFFF', 'c');
    if (tp.faixa) R(3, 33.4, W - 6, 1, tp.faixa);
    T('Preencha TODO o círculo com caneta preta ou azul escura. Uma alternativa por questão. Não rasure.', W / 2, 37.2, 4.4, 0, GRY, 'c');
    for (var b = 0; b < g.nb; b++) {
      var bx = g.x0 + b * g.bw, bl = p.blocos[b];
      R(bx + 0.5, Y_HDR, g.bw - 1, 8, '#E8ECF7');
      quebra(String(bl.comp).toUpperCase(), 4.2, true, g.bw - 2.2).slice(0, 2).forEach(function (l, i) { T(l, bx + g.bw / 2, Y_HDR + 2.7 + i * 2.3, 4.2, 1, NAVY, 'c'); });
      T(cabe('Prof. ' + (bl.prof || ''), 3.6, false, g.bw - 2), bx + g.bw / 2, Y_HDR + 7.2, 3.6, 0, GRY, 'c');
      for (var q = 0; q < g.ns[b]; q++) {
        var y = Y_ROW0 + q * g.pitch; if (q % 2 === 0) R(bx + 0.5, y - g.pitch / 2, g.bw - 1, g.pitch, FAIXA);
        T(('0' + (q + 1)).slice(-2), bx + 1.4, y + 0.7, 4.6, 1, INK);
        for (var j = 0; j < 5; j++) { var c = bolha(g, b, q, j); o.push({ k: 'circ', x: ox + c[0], y: oy + c[1], r: g.R, s: BOL, lw: 0.25 }); T('ABCDE'.charAt(j), c[0], c[1] + 0.55, 3.6, 0, BOL, 'c'); }
      }
    }
    T('Prova ' + p.id + '  ·  O que construímos hoje definirá nosso amanhã!', W / 2, H - 1.6, 4, 1, NAVY, 'c');
  }
  function tesoura(o, cx, cy, ang) {   // icone de tesoura em linhas (longe dos pontos pretos de orientacao)
    var ca = Math.cos(ang), sa = Math.sin(ang);
    function P(x, y) { return [cx + x * ca - y * sa, cy + x * sa + y * ca]; }
    [[-1.7, -1], [-1.7, 1]].forEach(function (h) { var p = P(h[0], h[1]); o.push({ k: 'circ', x: p[0], y: p[1], r: 0.75, s: CUT, lw: 0.25 }); });
    var a = P(-1.5, -0.9), b = P(2.2, 0.55), c = P(-1.5, 0.9), d = P(2.2, -0.55);
    o.push({ k: 'line', x1: a[0], y1: a[1], x2: b[0], y2: b[1], lw: 0.3, c: CUT }, { k: 'line', x1: c[0], y1: c[1], x2: d[0], y2: d[1], lw: 0.3, c: CUT });
  }
  function tracejado(o, x1, y1, x2, y2) {
    var L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    for (var t = 0; t < L; t += 3) { var e = Math.min(1.8, L - t); o.push({ k: 'line', x1: x1 + ux * t, y1: y1 + uy * t, x2: x1 + ux * (t + e), y2: y1 + uy * (t + e), lw: 0.2, c: CUT }); }
  }
  function paginas(prova, itens, logoData) {
    var est = prova.blocos.map(function (b) { return qch(b.nq); }).join(''), F = FM[fmtDe(est)], lin = F.H === 95 ? 3 : 4, por = lin * 2, out = [];
    for (var i = 0; i < itens.length; i += por) {
      var o = [];
      itens.slice(i, i + por).forEach(function (it, k) { cartao(o, MARG + (k % 2) * F.W, MARG + Math.floor(k / 2) * F.H, prova, it, logoData); });
      for (var v = 0; v <= 2; v++) { var x = MARG + v * F.W; tracejado(o, x, MARG, x, MARG + lin * F.H); }
      for (var h = 0; h <= lin; h++) { var y = MARG + h * F.H; tracejado(o, MARG, y, MARG + 2 * F.W, y); tesoura(o, 3.2, y, 0); }
      for (var v2 = 1; v2 <= 2; v2++) tesoura(o, MARG + v2 * F.W, 3, Math.PI / 2);
      out.push(o);
    }
    return out;
  }

  // ---------- renderizadores ----------
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function renderPdf(pages) {
    var pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    pages.forEach(function (ops, pi) {
      if (pi) pdf.addPage('a4', 'portrait');
      ops.forEach(function (o) {
        if (o.k === 'rect') { var f = rgb(o.f); pdf.setFillColor(f[0], f[1], f[2]); if (o.s) { var s = rgb(o.s); pdf.setDrawColor(s[0], s[1], s[2]); pdf.setLineWidth(0.2); pdf.rect(o.x, o.y, o.w, o.h, 'FD'); } else pdf.rect(o.x, o.y, o.w, o.h, 'F'); }
        else if (o.k === 'circ') { var d = rgb(o.s); pdf.setDrawColor(d[0], d[1], d[2]); pdf.setLineWidth(o.lw); pdf.circle(o.x, o.y, o.r, 'S'); }
        else if (o.k === 'line') { var l = rgb(o.c); pdf.setDrawColor(l[0], l[1], l[2]); pdf.setLineWidth(o.lw); pdf.line(o.x1, o.y1, o.x2, o.y2); }
        else if (o.k === 'txt') { var c = rgb(o.c); pdf.setTextColor(c[0], c[1], c[2]); pdf.setFont('helvetica', o.b ? 'bold' : 'normal'); pdf.setFontSize(o.z); pdf.text(String(o.s), o.x, o.y, { align: o.a === 'c' ? 'center' : (o.a === 'r' ? 'right' : 'left') }); }
        else if (o.k === 'img') { try { pdf.addImage(o.d, 'PNG', o.x, o.y, o.w, o.h); } catch (e) { } }
        else if (o.k === 'qr') { pdf.setFillColor(0, 0, 0); var n = o.m.length, u = o.w / (n + 4); for (var r = 0; r < n; r++) for (var c2 = 0; c2 < n; c2++) if (o.m[r][c2]) pdf.rect(o.x + (c2 + 2) * u, o.y + (r + 2) * u, u + 0.02, u + 0.02, 'F'); }
      });
    });
    return pdf.output('blob');
  }
  function paginaCanvas(ops, K) {   // K = pixels por mm; folha A4 retrato
    var cv = document.createElement('canvas'); cv.width = Math.round(210 * K); cv.height = Math.round(297 * K);
    var x = cv.getContext('2d'), pt = K * 25.4 / 72, pend = []; x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, cv.width, cv.height);
    ops.forEach(function (o) {
      if (o.k === 'rect') { x.fillStyle = o.f; x.fillRect(o.x * K, o.y * K, o.w * K, o.h * K); if (o.s) { x.strokeStyle = o.s; x.lineWidth = 1.2; x.strokeRect(o.x * K, o.y * K, o.w * K, o.h * K); } }
      else if (o.k === 'circ') { x.strokeStyle = o.s; x.lineWidth = o.lw * K; x.beginPath(); x.arc(o.x * K, o.y * K, o.r * K, 0, 6.2832); x.stroke(); }
      else if (o.k === 'line') { x.strokeStyle = o.c; x.lineWidth = Math.max(1, o.lw * K); x.beginPath(); x.moveTo(o.x1 * K, o.y1 * K); x.lineTo(o.x2 * K, o.y2 * K); x.stroke(); }
      else if (o.k === 'txt') { x.fillStyle = o.c; x.font = (o.b ? 'bold ' : '') + (o.z * pt) + 'px Helvetica, Arial, sans-serif'; x.textAlign = o.a === 'c' ? 'center' : (o.a === 'r' ? 'right' : 'left'); x.textBaseline = 'alphabetic'; x.fillText(String(o.s), o.x * K, o.y * K); }
      else if (o.k === 'img') { pend.push(new Promise(function (ok) { var im = new Image(); im.onload = function () { x.drawImage(im, o.x * K, o.y * K, o.w * K, o.h * K); ok(); }; im.onerror = ok; im.src = o.d; })); }
      else if (o.k === 'qr') { var n = o.m.length, u = o.w * K / (n + 4); x.fillStyle = '#000000'; for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (o.m[r][c]) x.fillRect(o.x * K + (c + 2) * u, o.y * K + (r + 2) * u, u + 0.5, u + 0.5); }
    });
    return Promise.all(pend).then(function () { return cv; });
  }
  function cartoes(prova, itens) {
    if (!itens.length) return Promise.reject(new Error('Nenhum aluno selecionado.'));
    return lib().then(logo).then(function (l) {
      var pg = paginas(prova, itens, l), pdf = renderPdf(pg);
      return paginaCanvas(pg[0], 5).then(function (cv) { return new Promise(function (ok) { cv.toBlob(function (jpg) { ok({ pdf: pdf, jpg: jpg, paginas: pg.length, porFolha: pg.length ? (prova.blocos.length && fmtDe(prova.blocos.map(function (b) { return qch(b.nq); }).join('')) === 'P8' ? 8 : 6) : 0 }); }, 'image/jpeg', 0.9); }); });
    });
  }

  // =====================================================================================
  // LEITURA
  // =====================================================================================
  function trabalho(src, maxL) {   // devolve um canvas de trabalho (lado maior <= maxL, padrao 1600)
    var w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height, L = Math.max(w, h), M = maxL || 1600, s = L > M ? M / L : 1;
    var cv = document.createElement('canvas'); cv.width = Math.round(w * s); cv.height = Math.round(h * s);
    var x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, cv.width, cv.height); return cv;
  }
  function cinza(d, n) { var g = new Uint8Array(n); for (var i = 0, j = 0; i < n; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 151 + d[j + 2] * 28) >> 8; return g; }
  function otsu(g) {
    var h = new Array(256).fill(0), n = g.length, i; for (i = 0; i < n; i += 3) h[g[i]]++; var tot = 0, sum = 0; for (i = 0; i < 256; i++) { tot += h[i]; sum += i * h[i]; }
    var sb = 0, wb = 0, mx = -1, t = 128; for (i = 0; i < 256; i++) { wb += h[i]; if (!wb) continue; var wf = tot - wb; if (!wf) break; sb += i * h[i]; var mb = sb / wb, mf = (sum - sb) / wf, v = wb * wf * (mb - mf) * (mb - mf); if (v > mx) { mx = v; t = i; } }
    return t;
  }
  function blocosPretos(g, w, h, T) {   // blocos pretos quadrados com limiar T (candidatos a ancora)
    var L = Math.max(w, h), n = w * h, mask = new Uint8Array(n), i, stack = new Int32Array(n), cand = [], lo = 0.007 * L, hi = 0.11 * L;
    for (i = 0; i < n; i++) mask[i] = g[i] < T ? 1 : 0;
    for (i = 0; i < n; i++) {
      if (mask[i] !== 1) continue;
      var sp = 0, area = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; stack[sp++] = i; mask[i] = 2;
      while (sp) {
        var p = stack[--sp], y = (p / w) | 0, x = p - y * w; area++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && mask[p - 1] === 1) { mask[p - 1] = 2; stack[sp++] = p - 1; } if (x < w - 1 && mask[p + 1] === 1) { mask[p + 1] = 2; stack[sp++] = p + 1; }
        if (y > 0 && mask[p - w] === 1) { mask[p - w] = 2; stack[sp++] = p - w; } if (y < h - 1 && mask[p + w] === 1) { mask[p + w] = 2; stack[sp++] = p + w; }
      }
      var bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      if (bw < lo || bh < lo || bw > hi || bh > hi) continue;
      if (x0 <= 0 || y0 <= 0 || x1 >= w - 1 || y1 >= h - 1) continue;
      if (Math.min(bw, bh) / Math.max(bw, bh) < 0.55 || area / (bw * bh) < 0.55) continue;
      cand.push({ x: sx / area, y: sy / area, a: area, fill: area / (bw * bh), sq: Math.min(bw, bh) / Math.max(bw, bh) });
    }
    return cand;
  }
  function achaAncoras(g, w, h) {   // devolve ate 4 blocos pretos quadrados (os 4 maiores), sem ordem. Se faltar algum, repete com limiares mais escuros (a sombra do cartao cola no quadrado e o desfaz)
    var n = w * h, i, hh = new Array(256).fill(0), ac = 0, p90 = 255, L = Math.max(w, h);
    for (i = 0; i < n; i += 5) hh[g[i]]++; var tt = Math.ceil(n / 5) * 0.9; for (i = 0; i < 256; i++) { ac += hh[i]; if (ac >= tt) { p90 = i; break; } }
    var T0 = Math.max(35, Math.min(otsu(g), Math.round(0.42 * p90))), Ts = [T0, Math.round(Math.min(0.62 * p90, T0 * 1.4)), Math.round(T0 * 0.72), Math.round(T0 * 0.52)], todos = [], k, q = null, ult = [];
    function junta(lst) { lst.forEach(function (c) { for (var j = 0; j < todos.length; j++) if (Math.hypot(todos[j].x - c.x, todos[j].y - c.y) < 0.012 * L) { if (c.fill > todos[j].fill) todos[j] = c; return; } todos.push(c); }); }
    function escolhe() {
      var cand = todos.filter(function (c) { return c.fill >= 0.6; });
      if (cand.length < 4) return { n: cand.length, cand: cand };
      // 4 blocos de area parecida (ate 2x), bem quadrados e bem cheios, que formem um quadrilatero (nao quatro pontos alinhados)
      var melhor = null, ci;
      for (ci = 0; ci < cand.length; ci++) {
        var A = cand[ci].a, S = cand.filter(function (c) { return c.a >= A / 1.9 && c.a <= A * 1.9; }).sort(function (u, v) { return (v.fill + v.sq) - (u.fill + u.sq); });
        if (S.length < 4) continue; var q4 = S.slice(0, 4), xs = q4.map(function (c) { return c.x; }), ys = q4.map(function (c) { return c.y; });
        var ext = Math.min(Math.max.apply(null, xs) - Math.min.apply(null, xs), Math.max.apply(null, ys) - Math.min.apply(null, ys)); if (ext < 0.12 * L) continue;
        var sc = q4.reduce(function (t, c) { return t + c.fill + c.sq; }, 0) / 4, am = q4.reduce(function (t, c) { return t + c.a; }, 0) / 4; if (sc < 1.5) continue; if (!melhor || am > melhor.A) melhor = { sc: sc, q: q4, A: am };
      }
      if (!melhor) return { n: Math.min(3, cand.length), cand: cand };
      return { n: 4, q: melhor.q, cand: cand };    }
    for (k = 0; k < Ts.length; k++) { junta(blocosPretos(g, w, h, Ts[k])); q = escolhe(); if (q.n === 4) break; }
    return q;
  }
  function ordena(q, qr) {   // define TL, TR, BL, BR a partir da posicao do QR (o QR fica sempre perto do canto superior direito): funciona com o cartao girado
    var cx = 0, cy = 0; q.forEach(function (c) { cx += c.x / 4; cy += c.y / 4; });
    var s = q.slice().sort(function (a, b) { return Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx); });   // sentido horario na tela
    var k = 0, best = 1e18; s.forEach(function (c, i) { var d = Math.hypot(c.x - qr[0], c.y - qr[1]); if (d < best) { best = d; k = i; } });
    var TR = s[k], BR = s[(k + 1) % 4], BL = s[(k + 2) % 4], TL = s[(k + 3) % 4];
    return [TL, TR, BL, BR].map(function (c) { return [c.x, c.y]; });
  }
  function homografia(src, dst) {   // src: pontos em mm; dst: pontos em pixels
    var A = [], b = [], i;
    for (i = 0; i < 4; i++) { var u = src[i][0], v = src[i][1], x = dst[i][0], y = dst[i][1]; A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x); A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y); }
    var n = 8, M = A.map(function (r, k) { return r.concat([b[k]]); }), c, r2, k2;
    for (c = 0; c < n; c++) {
      var piv = c; for (r2 = c + 1; r2 < n; r2++) if (Math.abs(M[r2][c]) > Math.abs(M[piv][c])) piv = r2;
      var tmp = M[c]; M[c] = M[piv]; M[piv] = tmp; if (Math.abs(M[c][c]) < 1e-12) return null;
      for (r2 = c + 1; r2 < n; r2++) { var f = M[r2][c] / M[c][c]; for (k2 = c; k2 <= n; k2++) M[r2][k2] -= f * M[c][k2]; }
    }
    var h = new Array(n); for (c = n - 1; c >= 0; c--) { var s = M[c][n]; for (k2 = c + 1; k2 < n; k2++) s -= M[c][k2] * h[k2]; h[c] = s / M[c][c]; }
    return h;
  }
  function proj(h, u, v) { var d = h[6] * u + h[7] * v + 1; return [(h[0] * u + h[1] * v + h[2]) / d, (h[3] * u + h[4] * v + h[5]) / d]; }
  function leBolhas(g, w, h, H, G) {
    var blocos = [], flags = [], fill = [], i, j, b, q, escuro = 0, total = 0;
    var c0 = proj(H, 0, 0), cu = proj(H, 1, 0), cv = proj(H, 0, 1), esc = (Math.hypot(cu[0] - c0[0], cu[1] - c0[1]) + Math.hypot(cv[0] - c0[0], cv[1] - c0[1])) / 2;   // pixels por mm
    var ri = Math.max(1.6, 0.62 * G.R * esc), r1 = 1.4 * G.R * esc, r2 = 1.9 * G.R * esc;
    function amostra(cx, cy) {
      var gi = [], ring = [], cnt = 0, x, y, d2, x0 = Math.max(0, Math.floor(cx - r2)), x1 = Math.min(w - 1, Math.ceil(cx + r2)), y0 = Math.max(0, Math.floor(cy - r2)), y1 = Math.min(h - 1, Math.ceil(cy + r2));
      for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) { d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy); if (d2 <= ri * ri) gi.push(g[y * w + x]); else if (d2 >= r1 * r1 && d2 <= r2 * r2) ring.push(g[y * w + x]); }
      if (!gi.length || !ring.length) return { f: 0, bg: 0 };
      ring.sort(function (a, b) { return a - b; }); var bg = ring[Math.floor(ring.length * 0.8)], thr = bg * 0.62; gi.forEach(function (v) { if (v < thr) cnt++; });
      return { f: cnt / gi.length, bg: bg };
    }
    for (b = 0; b < G.nb; b++) {
      var resp = [];
      for (q = 0; q < G.ns[b]; q++) {
        var fs = [], marc = []; total++;
        for (j = 0; j < 5; j++) { var bb = bolha(G, b, q, j), p = proj(H, bb[0], bb[1]), s = amostra(p[0], p[1]); fs.push(s.f); if (s.bg < 70) escuro++; if (s.f >= 0.40) marc.push(j); }
        fill.push(fs); var mx = Math.max.apply(null, fs);
        if (marc.length === 1) { resp.push('ABCDE'.charAt(marc[0])); flags.push({ b: b, q: q, f: fs[marc[0]] < 0.55 ? 'duvida' : 'ok' }); }
        else if (marc.length === 0) { resp.push('-'); flags.push({ b: b, q: q, f: mx >= 0.22 ? 'duvida' : 'branco' }); }
        else { resp.push('*'); flags.push({ b: b, q: q, f: 'multi' }); }
      }
      blocos.push(resp.join(''));
    }
    var multi = flags.filter(function (f) { return f.f === 'multi'; }).length;
    if (total >= 4 && multi > total / 2) return { ok: false, motivo: 'A leitura ficou desalinhada. Segure o celular reto, com o cartão inteiro na tela.' };
    if (escuro > total * 2.5) return { ok: false, motivo: 'Pouca luz. Aproxime de uma luz e evite sombra sobre o cartão.' };
    return { ok: true, blocos: blocos, flags: flags, fill: fill };
  }
  // fonte: canvas, video ou imagem. O QR traz a estrutura do cartao (CQ-prova-matricula-tipo-estrutura-assinatura), entao nao precisa de cadastro previo.
  // --- busca do QR: varias tentativas (normal, contraste esticado, binarizado, nitidez). Em video alterna uma tentativa extra por quadro.
  var rr = 0;
  function prepQR(d, w, h, pass) {
    var n = w * h, g = cinza(d, n), o = new Uint8ClampedArray(n * 4), i, v;
    if (pass === 3) { var sh = new Uint8Array(n), y, xx, pp; for (y = 1; y < h - 1; y++) for (xx = 1; xx < w - 1; xx++) { pp = y * w + xx; v = 5 * g[pp] - g[pp - 1] - g[pp + 1] - g[pp - w] - g[pp + w]; sh[pp] = v < 0 ? 0 : v > 255 ? 255 : v; } g = sh; }
    if (pass === 2) { var t = otsu(g); for (i = 0; i < n; i++) { v = g[i] > t ? 255 : 0; o[4 * i] = o[4 * i + 1] = o[4 * i + 2] = v; o[4 * i + 3] = 255; } return o; }
    var hh = new Array(256).fill(0), tot = Math.ceil(n / 2), ac = 0, lo = 0, hi = 255; for (i = 0; i < n; i += 2) hh[g[i]]++;
    for (i = 0; i < 256; i++) { ac += hh[i]; if (ac >= tot * 0.02) { lo = i; break; } } ac = 0; for (i = 255; i >= 0; i--) { ac += hh[i]; if (ac >= tot * 0.02) { hi = i; break; } }
    var sc = 255 / Math.max(20, hi - lo); for (i = 0; i < n; i++) { v = (g[i] - lo) * sc; v = v < 0 ? 0 : v > 255 ? 255 : v; o[4 * i] = o[4 * i + 1] = o[4 * i + 2] = v; o[4 * i + 3] = 255; }
    return o;
  }
  function qrAcha(cq, ehVideo) {
    var w = cq.width, h = cq.height, d = cq.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, pas = [0, 2], k, r = null;
    for (k = 0; k < pas.length && !r; k++) { try { r = window.jsQR(pas[k] === 0 ? d : prepQR(d, w, h, pas[k]), w, h, { inversionAttempts: 'dontInvert' }); } catch (e) { r = null; } if (r && !r.data) r = null; }
    return r;
  }
  // fonte: canvas, video ou imagem. hint (opcional, do leitor nativo do celular): {qr, pts:[{x,y}x4], sw}. O QR traz a estrutura do cartao (CQ-prova-matricula-tipo-estrutura-assinatura).
  function lerQuadro(src, hint) {
    var sw0 = src.videoWidth || src.naturalWidth || src.width, sh0 = src.videoHeight || src.naturalHeight || src.height;
    var cv = trabalho(src), w = cv.width, h = cv.height, x = cv.getContext('2d', { willReadFrequently: true }), im = x.getImageData(0, 0, w, h), out = { qr: null, anc: 0, ok: false, w: w, h: h }, r = null;
    // 1) os 4 quadrados pretos primeiro (rapido): o leitor ja mostra os cantos achados mesmo sem QR
    var g = cinza(im.data, w * h), a = achaAncoras(g, w, h); out.anc = a.n || 0;
    out.cantos = (a.q || a.cand || []).slice(0, 4).map(function (c) { return [c.x / w, c.y / h]; });
    if (!a.q) { out.motivo = out.anc ? 'Achei ' + out.anc + ' de 4 cantos pretos. Mostre o cartão inteiro, sem sombra nos cantos.' : 'Aponte a câmera para o cartão: preciso ver os 4 quadrados pretos dos cantos.'; return out; }
    var xs = a.q.map(function (c) { return c.x; }), ys = a.q.map(function (c) { return c.y; }), bx0 = Math.min.apply(null, xs), bx1 = Math.max.apply(null, xs), by0 = Math.min.apply(null, ys), by1 = Math.max.apply(null, ys);
    out.ocupa = Math.max((bx1 - bx0) / w, (by1 - by0) / h);
    // 2) QR: so na regiao do cartao (mais rapido e mais nitido que a tela toda)
    var pad = 0.14 * Math.max(bx1 - bx0, by1 - by0), rx0 = Math.max(0, bx0 - pad), ry0 = Math.max(0, by0 - pad), rx1 = Math.min(w, bx1 + pad), ry1 = Math.min(h, by1 + pad);
    var sc = w / sw0, cx0 = rx0 / sc, cy0 = ry0 / sc, cw = (rx1 - rx0) / sc, ch = (ry1 - ry0) / sc, M = 1500, ks = Math.min(2.5, M / Math.max(cw, ch));
    var cq = document.createElement('canvas'); cq.width = Math.max(8, Math.round(cw * ks)); cq.height = Math.max(8, Math.round(ch * ks));
    cq.getContext('2d', { willReadFrequently: true }).drawImage(src, cx0, cy0, cw, ch, 0, 0, cq.width, cq.height);
    try { r = qrAcha(cq, !!src.videoWidth); } catch (e) { r = null; }
    var kf = 1 / (ks * sc);   // pixel do recorte -> pixel do quadro de trabalho: (px/ks + cx0) * sc
    function volta(p) { return { x: p.x / ks * sc + rx0, y: p.y / ks * sc + ry0 }; }
    if (r) { var l0 = r.location; r = { data: r.data, location: { topLeftCorner: volta(l0.topLeftCorner), bottomRightCorner: volta(l0.bottomRightCorner) } }; }
    if (!r && hint && hint.qr && hint.pts && hint.pts.length >= 3) { var kk = w / (hint.sw || sw0); r = { data: hint.qr, location: { topLeftCorner: { x: hint.pts[0].x * kk, y: hint.pts[0].y * kk }, bottomRightCorner: { x: hint.pts[2].x * kk, y: hint.pts[2].y * kk } } }; }
    if (r && r.data) out.qr = String(r.data).trim().toUpperCase();
    if (!out.qr) { out.motivo = 'Cantos ok. Falta ler o QR: chegue um pouco mais perto e evite reflexo.'; return out; }
    var p = out.qr.split('-');
    if (p[0] !== 'CQ' || p.length !== 6 || !/^[1-9A]{1,6}$/.test(p[4])) { out.motivo = 'Este QR não é de um cartão-resposta.'; return out; }
    out.est = p[4]; var G = geom(out.est);
    var L = r.location, qc = [(L.topLeftCorner.x + L.bottomRightCorner.x) / 2, (L.topLeftCorner.y + L.bottomRightCorner.y) / 2], P = ordena(a.q, qc);
    var asp = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) / Math.max(1, Math.hypot(P[2][0] - P[0][0], P[2][1] - P[0][1])), esperado = G.fmt === 'P8' ? 1.467 : 1.048;
    if (Math.abs(asp - esperado) / esperado > 0.28) { out.motivo = 'Segure o celular reto, com o cartão inteiro na tela.'; return out; }
    var H = homografia(ancoras(G.fmt), P); if (!H) { out.motivo = 'Não foi possível alinhar o cartão.'; return out; }
    var o = leBolhas(g, w, h, H, G); if (!o.ok) { out.motivo = o.motivo; return out; }
    out.ok = true; out.blocos = o.blocos; out.resp = o.blocos.join('|'); out.flags = o.flags; out.fill = o.fill; return out;
  }
  function _qrPasso(cv, pass) { var w = cv.width, h = cv.height, d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, r = null; try { r = window.jsQR(pass === 0 ? d : prepQR(d, w, h, pass), w, h, { inversionAttempts: 'dontInvert' }); } catch (e) { } return r && r.data ? r.data : null; }
  window.OMR = { TIPOS: TIPOS, FM: FM, geom: geom, ancoras: ancoras, bolha: bolha, cartoes: cartoes, paginas: paginas, paginaCanvas: paginaCanvas, lerQuadro: lerQuadro, _qr: _qrPasso, qch: qch, fmtDe: fmtDe, _logo: logo, _anc: achaAncoras, _gray: cinza, _trab: trabalho, _h: homografia, _proj: proj };
})();
