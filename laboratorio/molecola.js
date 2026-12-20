/* Vista 3D del peptide su canvas 2D, senza WebGL e senza librerie: proiezione ortografica,
   primitive ordinate per profondità, sfere ombreggiate con un gradiente radiale, legami divisi a
   metà con il colore dei due atomi. 52 atomi si disegnano in meno di un millisecondo.
   Comandi: trascina = ruota, rotella = ingrandisci, tasto destro o Maiuscole + trascina = sposta,
   doppio clic = centra; con il tocco, un dito ruota e due dita ingrandiscono.
   Colori: per residuo (un colore netto per alanina, ACE e NME in grigio), per elemento, oppure
   per regione (opzioni.coloriResidui: un colore per residuo, dato da chi usa la vista). Con
   { etichette: true } il nome di ogni residuo in una pillola accanto al suo Cα (nei cappucci,
   accanto al metile). Le miniature degli stati usano { rotella: false } (la rotella resta alla
   pagina) e la vista dritta sugli assi principali ({ vista: "piana" }). */
"use strict";

(function () {
  // raggi di van der Waals di Bondi (nm) e colori chimici consueti (come NGL)
  const RAGGIO_VDW = { H: 0.12, C: 0.17, N: 0.155, O: 0.152, S: 0.18 };
  const COLORE_ELEMENTO = { H: "#f2f2f2", C: "#909090", N: "#3050f8", O: "#ff2a2a", S: "#ffd23f" };
  // Un colore netto per alanina (18/12: la rampa viola di prima non distingueva i residui):
  // viola, giallo, magenta, verde, tinte della palette di riferimento lontane da quelle delle
  // regioni (arancio, blu, acqua), in un ordine che dà le tinte più diverse alle alanine vicine
  // nella catena; ACE e NME nel grigio dei capi del cruscotto. Validate a tutte le coppie
  // (validate_palette.js della skill dataviz, --pairs all): nel tema chiaro, su #fcfcfb, passano,
  // con contrasto sotto 3:1 per giallo e magenta (per questo le etichette); nel tema scuro, su
  // #0f1a2c, passano con il verde scurito a #0d7a22 (con #0aac23 verde e giallo si confondono per
  // i protanopi: ΔE 2,9).
  const COLORI_RESIDUI = {
    scuro: ["#586882", "#9887ef", "#d28e05", "#e24d8b", "#0d7a22", "#586882"],
    chiaro: ["#3f4856", "#6a4ce2", "#f2a600", "#ee7fac", "#008a17", "#3f4856"],
  };
  // le pillole delle etichette: testo e fondo delle schede del cruscotto in ciascun tema
  const ETICHETTA = {
    scuro: { testo: "#dbe4f0", fondo: "rgba(17,27,46,0.88)", neutro: "#8b97a8" },
    chiaro: { testo: "#141b26", fondo: "rgba(255,255,255,0.9)", neutro: "#6b7280" },
  };
  const SFONDO = { scuro: [15, 26, 44], chiaro: [252, 252, 251] };
  const RAPPR = {
    // raggio delle sfere (frazione del raggio di vdW, o un valore fisso in nm), raggio dei legami
    bastoncini: { sfera: () => 0.024, legame: 0.024 },
    "sfere e bastoncini": { sfera: (e) => 0.3 * (RAGGIO_VDW[e] || 0.16), legame: 0.012 },
    "sfere piene": { sfera: (e) => RAGGIO_VDW[e] || 0.16, legame: 0 },
    scheletro: { sfera: () => 0.012, legame: 0.012, catena: 0.04 },
    // le miniature degli stati: bastoncini più spessi, perché si leggano piccoli
    miniatura: { sfera: () => 0.05, legame: 0.05 },
  };
  const CATENA = new Set(["N", "CA", "C", "CH3"]);

  const rgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const css = (c) => `rgb(${c.map((x) => Math.round(Math.max(0, Math.min(255, x)))).join(",")})`;
  const mescola = (a, b, f) => a.map((x, k) => x + (b[k] - x) * f);

  function moltiplica(a, b) {
    const c = new Array(9).fill(0);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) c[3 * i + j] += a[3 * i + k] * b[3 * k + j];
    return c;
  }
  const rotX = (a) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
  const rotY = (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];

  class Molecola {
    constructor(canvas, impostazioni = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.impostazioni = Object.assign({ rotella: true, vista: "inclinata", scala: 1 }, impostazioni);
      this.opzioni = { rappresentazione: "bastoncini", colore: "residuo", idrogeni: true, profondita: true, tema: "scuro", coloriResidui: null, etichette: false };
      this.etichetteDisegnate = []; // [{ nome, x, y, colore }] dell'ultimo disegno, in px CSS
      this.centra();
      this.xyz = null;
      this._eventi();
      new ResizeObserver(() => this._adatta()).observe(canvas);
      this._adatta();
    }

    imposta(topologia) {
      this.atomi = topologia.atomi;
      this.legami = topologia.legami;
      this.residui = topologia.residui;
      this.catena = this.atomi.map((a) => CATENA.has(a.nome));
      // dove scrivere il nome di ogni residuo: il Cα; nei cappucci il metile, cioè CH3 in ACE e
      // l'ultimo atomo pesante in NME (che qui, come in MDTraj, si chiama C)
      this.ancore = this.residui.map((_, k) => {
        const qui = this.atomi.map((a, i) => [a, i]).filter(([a]) => a.residuo === k);
        const pesanti = qui.filter(([a]) => a.elemento !== "H");
        const trova = (nome) => (qui.find(([a]) => a.nome === nome) || [])[1];
        return trova("CA") ?? trova("CH3") ?? (pesanti.length ? pesanti[pesanti.length - 1][1] : null);
      });
    }

    aggiorna(opzioni) {
      Object.assign(this.opzioni, opzioni);
      this.disegna();
    }

    mostra(xyz) {
      this.xyz = xyz; // Float32Array di 3 × atomi, nm, centrata
      this.disegna();
    }

    centra() {
      this.rotazione = this.impostazioni.vista === "piana" ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : moltiplica(rotX(-0.35), rotY(0.5));
      this.scala = this.impostazioni.scala;
      this.spostamento = [0, 0];
      this.disegna && this.xyz && this.disegna();
    }

    coloreAtomo(i) {
      const a = this.atomi[i];
      if (this.opzioni.colore === "elemento") return COLORE_ELEMENTO[a.elemento] || "#c0c0c0";
      if (this.opzioni.colore === "regione" && this.opzioni.coloriResidui) return this.opzioni.coloriResidui[a.residuo];
      return COLORI_RESIDUI[this.opzioni.tema][a.residuo];
    }

    legenda() {
      if (!this.residui) return [];
      if (this.opzioni.colore === "elemento") return ["C", "O", "N", "H"].map((e) => [e, COLORE_ELEMENTO[e]]);
      return this.residui.map((nome, k) => [nome, COLORI_RESIDUI[this.opzioni.tema][k]]);
    }

    _adatta() {
      const r = this.canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(10, Math.round(r.width * dpr));
      const h = Math.max(10, Math.round(r.height * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.disegna();
    }

    disegna() {
      const ctx = this.ctx, W = this.canvas.width, H = this.canvas.height;
      ctx.clearRect(0, 0, W, H);
      if (!this.xyz || !this.atomi) return;
      const dpr = window.devicePixelRatio || 1;
      const R = this.rotazione;
      const s = (this.scala * Math.min(W, H)) / 2.3; // ±1,15 nm riempiono la vista
      const cx = W / 2 + this.spostamento[0] * dpr, cy = H / 2 + this.spostamento[1] * dpr;
      const n = this.atomi.length;
      const X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n);
      let zmin = Infinity, zmax = -Infinity;
      for (let i = 0; i < n; i++) {
        const x = this.xyz[3 * i], y = this.xyz[3 * i + 1], z = this.xyz[3 * i + 2];
        const xr = R[0] * x + R[1] * y + R[2] * z, yr = R[3] * x + R[4] * y + R[5] * z, zr = R[6] * x + R[7] * y + R[8] * z;
        X[i] = cx + s * xr; Y[i] = cy - s * yr; Z[i] = zr;
        if (zr < zmin) zmin = zr;
        if (zr > zmax) zmax = zr;
      }
      const visibile = this.atomi.map((a) => this.opzioni.idrogeni || a.elemento !== "H");
      const rap = RAPPR[this.opzioni.rappresentazione] || RAPPR.bastoncini;
      const fondo = SFONDO[this.opzioni.tema];
      const profondita = (z) => (this.opzioni.profondita && zmax > zmin ? 0.55 * (1 - (z - zmin) / (zmax - zmin)) : 0);
      const colore = (i, z) => mescola(rgb(this.coloreAtomo(i)), fondo, profondita(z));
      const primitive = [];
      for (let i = 0; i < n; i++) if (visibile[i]) primitive.push({ t: 0, z: Z[i], i });
      if (rap.legame > 0) {
        for (const [a, b] of this.legami) {
          if (!visibile[a] || !visibile[b]) continue;
          const spesso = rap.catena && this.catena[a] && this.catena[b] ? rap.catena : rap.legame;
          const mx = (X[a] + X[b]) / 2, my = (Y[a] + Y[b]) / 2, mz = (Z[a] + Z[b]) / 2;
          primitive.push({ t: 1, z: (Z[a] + mz) / 2 - 1e-4, i: a, x0: X[a], y0: Y[a], x1: mx, y1: my, w: 2 * spesso * s });
          primitive.push({ t: 1, z: (Z[b] + mz) / 2 - 1e-4, i: b, x0: X[b], y0: Y[b], x1: mx, y1: my, w: 2 * spesso * s });
        }
      }
      primitive.sort((p, q) => p.z - q.z);
      ctx.lineCap = "round";
      for (const p of primitive) {
        if (p.t === 1) {
          const c = colore(p.i, p.z);
          ctx.strokeStyle = css(mescola(c, [0, 0, 0], 0.25));
          ctx.lineWidth = p.w;
          ctx.beginPath(); ctx.moveTo(p.x0, p.y0); ctx.lineTo(p.x1, p.y1); ctx.stroke();
          ctx.strokeStyle = css(c);
          ctx.lineWidth = p.w * 0.72;
          ctx.beginPath(); ctx.moveTo(p.x0, p.y0); ctx.lineTo(p.x1, p.y1); ctx.stroke();
          ctx.strokeStyle = css(mescola(c, [255, 255, 255], 0.45));
          ctx.lineWidth = p.w * 0.22;
          const o = -p.w * 0.16;
          ctx.beginPath(); ctx.moveTo(p.x0 + o, p.y0 + o); ctx.lineTo(p.x1 + o, p.y1 + o); ctx.stroke();
        } else {
          const raggio = rap.sfera(this.atomi[p.i].elemento) * s;
          if (raggio < 0.6) continue;
          const c = colore(p.i, p.z);
          const x = X[p.i], y = Y[p.i];
          const g = ctx.createRadialGradient(x - 0.35 * raggio, y - 0.35 * raggio, 0.1 * raggio, x, y, raggio);
          g.addColorStop(0, css(mescola(c, [255, 255, 255], 0.55)));
          g.addColorStop(0.5, css(c));
          g.addColorStop(1, css(mescola(c, [0, 0, 0], 0.45)));
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(x, y, raggio, 0, 2 * Math.PI); ctx.fill();
          if (raggio > 3) {
            ctx.strokeStyle = "rgba(0,0,0,0.35)";
            ctx.lineWidth = Math.max(0.5, raggio * 0.06);
            ctx.stroke();
          }
        }
      }
      this.etichetteDisegnate = [];
      if (this.opzioni.etichette && this.ancore) this._etichette(X, Y, dpr);
    }

    // Il nome di ogni residuo in una pillola sopra la molecola, accanto alla sua ancora: bordo e
    // pallino nel colore del residuo (neutri «per elemento»), testo nel colore del testo. Si prova
    // in alto a destra dell'atomo, poi negli altri tre angoli, per non coprire un'altra etichetta.
    _etichette(X, Y, dpr) {
      const ctx = this.ctx, st = ETICHETTA[this.opzioni.tema] || ETICHETTA.scuro;
      const W = this.canvas.width, H = this.canvas.height;
      const fs = 11.5 * dpr, padX = 5 * dpr, padY = 3 * dpr, r = 3.2 * dpr, gap = 4 * dpr, d = 7 * dpr;
      ctx.font = `600 ${fs}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
      ctx.textBaseline = "middle";
      const fatte = [];
      const sovrapposta = (q) => fatte.some((f) => q.x < f.x + f.w + 2 && f.x < q.x + q.w + 2 && q.y < f.y + f.h + 2 && f.y < q.y + q.h + 2);
      this.residui.forEach((nome, k) => {
        const i = this.ancore[k];
        if (i == null) return;
        const col = this.opzioni.colore === "elemento" ? st.neutro
          : this.opzioni.colore === "regione" && this.opzioni.coloriResidui ? this.opzioni.coloriResidui[k]
          : COLORI_RESIDUI[this.opzioni.tema][k];
        const w = padX + 2 * r + gap + ctx.measureText(nome).width + padX, h = fs + 2 * padY;
        const dentro = (x, y) => ({ x: Math.min(W - w - 2, Math.max(2, x)), y: Math.min(H - h - 2, Math.max(2, y)), w, h });
        const prove = [[d, -d - h], [-d - w, -d - h], [d, d], [-d - w, d]].map(([dx, dy]) => dentro(X[i] + dx, Y[i] + dy));
        const q = prove.find((p) => !sovrapposta(p)) || prove[0];
        fatte.push(q);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(q.x, q.y, w, h, h / 2); else ctx.rect(q.x, q.y, w, h);
        ctx.fillStyle = st.fondo; ctx.fill();
        ctx.lineWidth = 1.5 * dpr; ctx.strokeStyle = col; ctx.stroke();
        ctx.beginPath(); ctx.arc(q.x + padX + r, q.y + h / 2, r, 0, 2 * Math.PI);
        ctx.fillStyle = col; ctx.fill();
        ctx.fillStyle = st.testo;
        ctx.fillText(nome, q.x + padX + 2 * r + gap, q.y + h / 2 + 0.5 * dpr);
        this.etichetteDisegnate.push({ nome, x: q.x / dpr, y: q.y / dpr, colore: col });
      });
    }

    _eventi() {
      const c = this.canvas;
      const puntatori = new Map();
      let trascina = null, pizzico = null;
      c.addEventListener("contextmenu", (e) => e.preventDefault());
      c.addEventListener("pointerdown", (e) => {
        c.setPointerCapture(e.pointerId);
        puntatori.set(e.pointerId, [e.clientX, e.clientY]);
        if (puntatori.size === 2) {
          const [a, b] = [...puntatori.values()];
          pizzico = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), scala: this.scala };
          trascina = null;
        } else {
          trascina = { x: e.clientX, y: e.clientY, sposta: e.button === 2 || e.shiftKey };
        }
      });
      c.addEventListener("pointermove", (e) => {
        if (!puntatori.has(e.pointerId)) return;
        puntatori.set(e.pointerId, [e.clientX, e.clientY]);
        if (pizzico && puntatori.size === 2) {
          const [a, b] = [...puntatori.values()];
          const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          this.scala = Math.min(8, Math.max(0.3, (pizzico.scala * d) / Math.max(1, pizzico.d)));
          this.disegna();
          return;
        }
        if (!trascina) return;
        const dx = e.clientX - trascina.x, dy = e.clientY - trascina.y;
        trascina.x = e.clientX; trascina.y = e.clientY;
        if (trascina.sposta) {
          this.spostamento = [this.spostamento[0] + dx, this.spostamento[1] + dy];
        } else {
          this.rotazione = moltiplica(moltiplica(rotX(dy * 0.01), rotY(dx * 0.01)), this.rotazione);
        }
        this.disegna();
      });
      const fine = (e) => {
        puntatori.delete(e.pointerId);
        if (puntatori.size < 2) pizzico = null;
        if (puntatori.size === 0) trascina = null;
      };
      c.addEventListener("pointerup", fine);
      c.addEventListener("pointercancel", fine);
      if (this.impostazioni.rotella) c.addEventListener("wheel", (e) => {
        e.preventDefault();
        this.scala = Math.min(8, Math.max(0.3, this.scala * Math.exp(-e.deltaY * 0.0015)));
        this.disegna();
      }, { passive: false });
      c.addEventListener("dblclick", () => this.centra());
    }
  }

  window.Molecola = Molecola;
})();
