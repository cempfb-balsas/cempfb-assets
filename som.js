/* SOM.js - retorno sonoro e vibracao da leitura de cartoes  [v16]
   Web Audio API (sem arquivos de audio, funciona offline). Um unico AudioContext, liberado no 1o toque do usuario.
   Padroes distintos por TIMBRE e RITMO (nao so pelo tom), para a sala barulhenta:
     sucesso   = 2 notas agudas ascendentes (pi-pi!)     -> cartao corrigido sem duvida
     duvida    = 1 nota media longa                       -> corrigido, mas confira as questoes amarelas
     duplicado = 3 pings curtos iguais                    -> aluno ja lido nesta sessao
     erro      = 2 notas graves "buzina" descendentes     -> falha / QR ilegivel / sem permissao
   Vibracao (Android) acompanha cada som e continua funcionando com o som desligado (sala em silencio). */
(function () {
  var ctx = null, KEY = 'cempfb_som_mudo', mudo = false, VOL = 0.4;
  try { mudo = localStorage.getItem(KEY) === '1'; } catch (e) { }
  function AC() { return window.AudioContext || window.webkitAudioContext; }
  function unlock() {
    try {
      if (!ctx) { var C = AC(); if (!C) return false; ctx = new C(); }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') { var p = ctx.resume(); if (p && p.catch) p.catch(function () { }); }
      return true;
    } catch (e) { return false; }
  }
  function tom(freq, t0, dur, tipo, vol) {
    var o = ctx.createOscillator(), g = ctx.createGain(), v = Math.max(0.0002, vol * VOL);
    o.type = tipo || 'sine'; o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.01);          // ataque suave: sem "estalo"
    g.gain.setValueAtTime(v, t0 + Math.max(0.012, dur - 0.025)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function vibra(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } }
  function toca(notas, vib) {
    vibra(vib);
    if (mudo || !unlock()) return;
    try { var t = ctx.currentTime + 0.01; notas.forEach(function (n) { tom(n[0], t + n[1], n[2], n[3], n[4] || 1); }); } catch (e) { }
  }
  var SOM = {
    unlock: unlock,
    sucesso: function () { toca([[1175, 0, 0.07, 'sine', 1], [1568, 0.09, 0.1, 'sine', 1]], 35); },
    duvida: function () { toca([[784, 0, 0.24, 'triangle', 1]], [40, 50, 40]); },
    duplicado: function () { toca([[880, 0, 0.055, 'sine', 0.9], [880, 0.1, 0.055, 'sine', 0.9], [880, 0.2, 0.055, 'sine', 0.9]], [30, 40, 30, 40, 30]); },
    erro: function () { toca([[330, 0, 0.15, 'square', 0.45], [247, 0.19, 0.24, 'square', 0.45]], [120, 60, 120]); },
    estaMudo: function () { return mudo; },
    mudo: function (v) { mudo = !!v; try { localStorage.setItem(KEY, mudo ? '1' : '0'); } catch (e) { } return mudo; }
  };
  window.SOM = SOM;
  // navegadores moveis so liberam audio depois de um toque: destrava no primeiro (e em cada retorno ao app)
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(function (ev) { document.addEventListener(ev, function () { if (!ctx || ctx.state !== 'running') unlock(); }, true); });
})();
