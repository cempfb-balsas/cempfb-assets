/* docs.js (v11) - gera PDF (jsPDF) e JPG (canvas) a partir do MESMO desenho.
   Uso: DocGen.pdf(doc) -> Promise<Blob>   DocGen.jpg(doc) -> Promise<Blob>
   doc = { ano, titulo, sub, kpis:[[rotulo,valor]], cols:[], w:[], rows:[[celula]], grafico:{titulo,la,lb,itens:[{r,a,b}]},
           qr:{url,rotulo}, nota }   celula = texto | { t:texto, c:'ok'|'rec'|'amb' }
   Sem emoji nem simbolos fora do Latin-1 (a fonte padrao do PDF nao tem). */
(function () {
  'use strict';
  var NAVY = '#0B1F4B', YEL = '#FFD41F', INK = '#1B2547', GRY = '#6B7794', BG = '#F4F6FB', LINE = '#D7DDEC';
  var COR = { ok: '#17803d', rec: '#b42318', amb: '#8a6d00' };
  var PW = 210, PH = 297, M = 12, CW = PW - 2 * M, ROWH = 6.4;
  var logoCache = null, medidor = null;

  function jsPDFctor() { var j = window.jspdf && window.jspdf.jsPDF; if (!j) throw new Error('Biblioteca de PDF não carregada.'); return j; }
  function medir(s, size, bold) { if (!medidor) medidor = new (jsPDFctor())({ unit: 'mm', format: 'a4' }); medidor.setFont('helvetica', bold ? 'bold' : 'normal'); medidor.setFontSize(size); return medidor.getTextWidth(String(s)); }
  function cabe(s, size, bold, maxw) { s = String(s); if (medir(s, size, bold) <= maxw) return s; while (s.length > 1 && medir(s + '…', size, bold) > maxw) s = s.slice(0, -1); return s.trim() + '…'; }
  function quebra(s, size, bold, maxw) {
    var pal = String(s).split(/\s+/), lin = [], at = '';
    pal.forEach(function (p) { var t = at ? at + ' ' + p : p; if (medir(t, size, bold) <= maxw || !at) at = t; else { lin.push(at); at = p; } });
    if (at) lin.push(at); return lin;
  }
  function hoje() { return new Date().toLocaleDateString('pt-BR'); }

  function logo() {
    if (logoCache) return Promise.resolve(logoCache);
    return fetch('icons/icon-192.png').then(function (r) { return r.blob(); }).then(function (b) {
      return new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { logoCache = fr.result; ok(logoCache); }; fr.readAsDataURL(b); });
    }).catch(function () { return ''; });
  }
  function matrizQR(url) { var q = qrcode(0, 'M'); q.addData(url); q.make(); var n = q.getModuleCount(), m = []; for (var r = 0; r < n; r++) { m[r] = []; for (var c = 0; c < n; c++) m[r][c] = q.isDark(r, c); } return m; }

  // ---------- layout: lista de operacoes por pagina (unidades em mm; texto em pt) ----------
  function layout(d, logoData) {
    var pages = [], ops = null, y = 0;
    function nova(primeira) {
      ops = []; pages.push(ops);
      ops.push({ k: 'rect', x: M, y: 10, w: CW, h: 22, f: NAVY });
      ops.push({ k: 'rect', x: M, y: 32, w: CW, h: 1.6, f: YEL });
      if (logoData) ops.push({ k: 'img', d: logoData, x: M + 4, y: 12, w: 18, h: 18 });
      ops.push({ k: 'txt', s: 'CENTRO EDUCA MAIS PADRE FÁBIO BERTAGNOLLI', x: M + 26, y: 19.5, z: 10.5, b: 1, c: '#FFFFFF' });
      ops.push({ k: 'txt', s: 'Protagonismo em ação · Painel Escolar ' + (d.ano || new Date().getFullYear()), x: M + 26, y: 25.5, z: 8, c: '#DDE3F5' });
      y = 42;
      if (primeira) return;
    }
    function rodape(i, n) {
      var p = pages[i];
      p.push({ k: 'rect', x: M, y: PH - 14, w: CW, h: 0.5, f: YEL });
      var nota = (d.nota ? d.nota + ' ' : '') + 'Documento informativo; o registro oficial é o do sistema da escola.';
      var l = quebra(nota, 6.5, false, CW - 34);
      l.slice(0, 2).forEach(function (t, j) { p.push({ k: 'txt', s: t, x: M, y: PH - 10 + j * 3, z: 6.5, c: GRY }); });
      p.push({ k: 'txt', s: 'Emitido em ' + hoje() + ' · pág. ' + (i + 1) + '/' + n, x: M + CW, y: PH - 10, z: 6.5, c: GRY, a: 'r' });
    }
    nova(true);
    // titulo (e QR a direita, se houver)
    var larg = d.qr ? CW - 32 : CW;
    ops.push({ k: 'txt', s: cabe(d.titulo, 17, true, larg), x: M, y: y + 4, z: 17, b: 1, c: NAVY });
    var sy = y + 10;
    quebra(d.sub || '', 9, false, larg).slice(0, 3).forEach(function (t) { ops.push({ k: 'txt', s: t, x: M, y: sy, z: 9, c: GRY }); sy += 4.4; });
    var fimTopo = sy;
    if (d.qr) {
      var q = 26, qx = M + CW - q;
      ops.push({ k: 'rect', x: qx - 1.5, y: y - 1.5, w: q + 3, h: q + 3, f: '#FFFFFF', s: LINE });
      ops.push({ k: 'qr', m: matrizQR(d.qr.url), x: qx, y: y, w: q });
      ops.push({ k: 'txt', s: d.qr.rotulo || 'Abrir ficha digital', x: qx + q / 2, y: y + q + 5, z: 6.5, c: GRY, a: 'c' });
      fimTopo = Math.max(fimTopo, y + q + 7);
    }
    y = fimTopo + 2;
    // kpis
    if (d.kpis && d.kpis.length) {
      var porLinha = Math.min(d.kpis.length, d.kpis.length > 4 ? Math.ceil(d.kpis.length / 2) : d.kpis.length), g = 3, w = (CW - g * (porLinha - 1)) / porLinha;
      d.kpis.forEach(function (k, i) {
        var cx = M + (i % porLinha) * (w + g), cy = y + Math.floor(i / porLinha) * 17;
        ops.push({ k: 'rect', x: cx, y: cy, w: w, h: 14.5, f: BG, r: 1.5 });
        ops.push({ k: 'rect', x: cx, y: cy, w: 1.2, h: 14.5, f: NAVY });
        ops.push({ k: 'txt', s: String(k[1]), x: cx + w / 2, y: cy + 7, z: 14, b: 1, c: NAVY, a: 'c' });
        ops.push({ k: 'txt', s: cabe(k[0], 6.8, false, w - 3), x: cx + w / 2, y: cy + 11.6, z: 6.8, c: GRY, a: 'c' });
      });
      y += Math.ceil(d.kpis.length / porLinha) * 17 + 2;
    }
    // grafico (aluno x turma)
    if (d.grafico && d.grafico.itens && d.grafico.itens.length) {
      var gr = d.grafico, hh = 8 + gr.itens.length * 7.5 + 4;
      ops.push({ k: 'rect', x: M, y: y, w: CW, h: hh, f: BG, r: 2 });
      ops.push({ k: 'txt', s: gr.titulo, x: M + 4, y: y + 5.5, z: 9, b: 1, c: NAVY });
      ops.push({ k: 'rect', x: M + CW - 60, y: y + 3, w: 3, h: 3, f: NAVY });
      ops.push({ k: 'txt', s: gr.la, x: M + CW - 56, y: y + 5.5, z: 7, c: INK });
      if (gr.lb) { ops.push({ k: 'rect', x: M + CW - 30, y: y + 3, w: 3, h: 3, f: YEL }); ops.push({ k: 'txt', s: gr.lb, x: M + CW - 26, y: y + 5.5, z: 7, c: INK }); }
      var bx = M + 52, bw = CW - 52 - 16;
      gr.itens.forEach(function (it, i) {
        var by = y + 10 + i * 7.5;
        ops.push({ k: 'txt', s: cabe(it.r, 7.5, false, 46), x: M + 4, y: by + 3.4, z: 7.5, c: INK });
        ops.push({ k: 'rect', x: bx, y: by, w: bw, h: 5.6, f: '#E4E9F5' });
        var a = Math.max(0, Math.min(10, Number(it.a) || 0)), bb = it.b === null || it.b === undefined ? null : Math.max(0, Math.min(10, Number(it.b) || 0));
        if (a > 0) ops.push({ k: 'rect', x: bx, y: by, w: bw * a / 10, h: bb === null ? 5.6 : 3, f: NAVY });
        if (bb !== null && bb > 0) ops.push({ k: 'rect', x: bx, y: by + 3, w: bw * bb / 10, h: 2.6, f: YEL });
        ops.push({ k: 'txt', s: String(it.a === null || isNaN(Number(it.a)) ? '—' : Number(it.a).toFixed(1).replace('.', ',')) + (bb === null ? '' : ' / ' + bb.toFixed(1).replace('.', ',')), x: M + CW - 2, y: by + 3.8, z: 7.2, b: 1, c: INK, a: 'r' });
      });
      // marca da nota 6 (media)
      ops.push({ k: 'rect', x: bx + bw * 0.6, y: y + 9, w: 0.3, h: gr.itens.length * 7.5, f: '#B7791F' });
      y += hh + 4;
    }
    // tabela
    var tot = (d.w || d.cols.map(function () { return 1; })).reduce(function (s, v) { return s + v; }, 0), cw = (d.w || d.cols.map(function () { return 1; })).map(function (v) { return CW * v / tot; });
    function cab() {
      ops.push({ k: 'rect', x: M, y: y, w: CW, h: 7.2, f: NAVY });
      var x = M; d.cols.forEach(function (c, i) { ops.push(i === 0 ? { k: 'txt', s: c, x: x + 2, y: y + 4.8, z: 8, b: 1, c: '#FFFFFF' } : { k: 'txt', s: c, x: x + cw[i] / 2, y: y + 4.8, z: 8, b: 1, c: '#FFFFFF', a: 'c' }); x += cw[i]; });
      y += 7.2;
    }
    cab();
    d.rows.forEach(function (r, ri) {
      if (y + ROWH > PH - 18) { nova(false); cab(); }
      if (ri % 2) ops.push({ k: 'rect', x: M, y: y, w: CW, h: ROWH, f: '#F7F9FD' });
      var x = M;
      r.forEach(function (c, i) {
        var t = (c && c.t !== undefined) ? c.t : c, cor = c && c.c ? COR[c.c] : INK, bold = !!(c && c.c) || i === 0 && false;
        if (i === 0) ops.push({ k: 'txt', s: cabe(t, 8.5, false, cw[i] - 3), x: x + 2, y: y + 4.4, z: 8.5, c: INK });
        else ops.push({ k: 'txt', s: cabe(t, 8.5, bold, cw[i] - 2), x: x + cw[i] / 2, y: y + 4.4, z: 8.5, b: bold ? 1 : 0, c: cor, a: 'c' });
        x += cw[i];
      });
      ops.push({ k: 'rect', x: M, y: y + ROWH - 0.15, w: CW, h: 0.15, f: LINE });
      y += ROWH;
    });
    if (!d.rows.length) { ops.push({ k: 'txt', s: 'Sem dados para exibir.', x: M + 2, y: y + 6, z: 9, c: GRY }); }
    pages.forEach(function (p, i) { rodape(i, pages.length); });
    return pages;
  }

  // ---------- renderizadores ----------
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function renderPdf(pages) {
    var pdf = new (jsPDFctor())({ unit: 'mm', format: 'a4', compress: true });
    pages.forEach(function (ops, pi) {
      if (pi) pdf.addPage();
      ops.forEach(function (o) {
        if (o.k === 'rect') {
          var f = rgb(o.f); pdf.setFillColor(f[0], f[1], f[2]);
          if (o.s) { var s = rgb(o.s); pdf.setDrawColor(s[0], s[1], s[2]); pdf.setLineWidth(0.2); pdf.rect(o.x, o.y, o.w, o.h, 'FD'); }
          else if (o.r) pdf.roundedRect(o.x, o.y, o.w, o.h, o.r, o.r, 'F'); else pdf.rect(o.x, o.y, o.w, o.h, 'F');
        } else if (o.k === 'txt') {
          var c = rgb(o.c); pdf.setTextColor(c[0], c[1], c[2]); pdf.setFont('helvetica', o.b ? 'bold' : 'normal'); pdf.setFontSize(o.z);
          pdf.text(String(o.s), o.x, o.y, { align: o.a === 'c' ? 'center' : (o.a === 'r' ? 'right' : 'left') });
        } else if (o.k === 'img') { try { pdf.addImage(o.d, 'PNG', o.x, o.y, o.w, o.h); } catch (e) { } }
        else if (o.k === 'qr') {
          pdf.setFillColor(0, 0, 0); var n = o.m.length, u = o.w / (n + 4);
          for (var r = 0; r < n; r++) for (var c2 = 0; c2 < n; c2++) if (o.m[r][c2]) pdf.rect(o.x + (c2 + 2) * u, o.y + (r + 2) * u, u + 0.02, u + 0.02, 'F');
        }
      });
    });
    return pdf.output('blob');
  }
  function renderJpg(pages) {
    var K = 1240 / PW, pt = K * 25.4 / 72, cv = document.createElement('canvas'); cv.width = 1240; cv.height = Math.round(PH * K * pages.length);
    var x = cv.getContext('2d'); x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, cv.width, cv.height);
    var pend = [];
    pages.forEach(function (ops, pi) {
      var oy = pi * PH;
      if (pi) { x.fillStyle = '#C9D0E3'; x.fillRect(0, oy * K - 3, cv.width, 6); }
      ops.forEach(function (o) {
        if (o.k === 'rect') {
          x.fillStyle = o.f;
          if (o.r) { var rx = o.x * K, ry = (o.y + oy) * K, rw = o.w * K, rh = o.h * K, r = o.r * K; x.beginPath(); x.moveTo(rx + r, ry); x.arcTo(rx + rw, ry, rx + rw, ry + rh, r); x.arcTo(rx + rw, ry + rh, rx, ry + rh, r); x.arcTo(rx, ry + rh, rx, ry, r); x.arcTo(rx, ry, rx + rw, ry, r); x.closePath(); x.fill(); }
          else x.fillRect(o.x * K, (o.y + oy) * K, o.w * K, o.h * K);
          if (o.s) { x.strokeStyle = o.s; x.lineWidth = 1.5; x.strokeRect(o.x * K, (o.y + oy) * K, o.w * K, o.h * K); }
        } else if (o.k === 'txt') {
          x.fillStyle = o.c; x.font = (o.b ? 'bold ' : '') + (o.z * pt) + 'px Helvetica, Arial, sans-serif'; x.textAlign = o.a === 'c' ? 'center' : (o.a === 'r' ? 'right' : 'left'); x.textBaseline = 'alphabetic';
          x.fillText(String(o.s), o.x * K, (o.y + oy) * K);
        } else if (o.k === 'img') {
          pend.push(new Promise(function (ok) { var im = new Image(); im.onload = function () { x.drawImage(im, o.x * K, (o.y + oy) * K, o.w * K, o.h * K); ok(); }; im.onerror = ok; im.src = o.d; }));
        } else if (o.k === 'qr') {
          var n = o.m.length, u = o.w * K / (n + 4); x.fillStyle = '#000';
          for (var r2 = 0; r2 < n; r2++) for (var c2 = 0; c2 < n; c2++) if (o.m[r2][c2]) x.fillRect(o.x * K + (c2 + 2) * u, (o.y + oy) * K + (r2 + 2) * u, u + 0.5, u + 0.5);
        }
      });
    });
    return Promise.all(pend).then(function () { return new Promise(function (ok) { cv.toBlob(ok, 'image/jpeg', 0.92); }); });
  }

  window.DocGen = {
    pdf: function (d) { return logo().then(function (l) { return renderPdf(layout(d, l)); }); },
    jpg: function (d) { return logo().then(function (l) { return renderJpg(layout(d, l)); }); },
    paginas: function (d) { return logo().then(function (l) { return layout(d, l).length; }); }
  };
})();
