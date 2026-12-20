/* Cruscotto PR1 per il browser: la versione web del laboratorio virtuale (notebook 03,
   analisi/cruscotto.py). Dati da prepara_dati.py (dati/indice.js e dati/repNN.js, caricati quando
   servono); niente server remoti. Le parti che cambiano a ogni frame (molecola, scia, punti,
   cursori) si disegnano su canvas sovrapposti; i grafici Plotly si rifanno solo quando cambiano
   i dati mostrati, e durante il play al più ogni 0,3 s (energia libera, termalizzazione). */
"use strict";

(function () {
  const I = window.PR1_CR;
  const avviso = document.getElementById("avviso");
  function errore(html) { avviso.hidden = false; avviso.innerHTML = html; }
  const COMANDO = "<code>uv run python -X utf8 web/pr1-cruscotto/prepara_dati.py</code>";
  if (!I) { errore(`Mancano i dati del cruscotto. Dalla radice del progetto: ${COMANDO}.`); return; }
  if (!window.Plotly) { errore(`Manca <code>vendor/plotly.min.js</code>: lo copia ${COMANDO}.`); return; }
  if (!window.DecompressionStream) { errore("Questo browser non sa scompattare i dati (DecompressionStream): serve Chrome, Edge, Firefox o Safari recenti."); return; }

  // ------------------------------------------------------------------ costanti
  // Copia pubblica (il sito): data-pubblico="si" sull'html. Spariscono i rimandi al progetto
  // (notebook, registro, script, libro degli appunti), utili solo a chi ha il progetto.
  const PUBBLICO = document.documentElement.dataset.pubblico === "si";
  const interno = (testo) => (PUBBLICO ? "" : testo);
  const RESIDUI = ["Ala1", "Ala2", "Ala3", "Ala4"];
  const REG = I.regioni.nomi; // alfaR, beta, PPII, altro
  const ETICH = REG.map((n) => I.regioni.etichette[n]);
  const ALFA = REG.indexOf("alfaR");
  const NB = I.bordi.angolo.length - 1; // 36 bin di 10°
  const CENTRI_ANG = I.bordi.angolo.slice(0, -1).map((b, k) => (b + I.bordi.angolo[k + 1]) / 2);
  const CENTRI_RG = I.bordi.rg.slice(0, -1).map((b, k) => (b + I.bordi.rg[k + 1]) / 2);
  const GMAX = I.g_max;
  const KT = I.kT;
  const VELOCITA = { lenta: [250, 1], normale: [120, 1], veloce: [60, 2], rapidissima: [40, 6] };
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const RAMPA_BLU = ["#cce3fd", "#b6d5f8", "#9dc8f7", "#84b9f3", "#6aabf1", "#519ced", "#338ced",
    "#257de0", "#2370cd", "#1b64be", "#1757ac", "#0f4a96", "#0e3d7e"];
  // colori delle regioni come nel cruscotto: αR arancio, β blu, PPII verde, altro neutro; con simbolo
  const TEMI = {
    scuro: {
      testo: "#dbe4f0", testo2: "#a3b3ca", griglia: "rgba(219,228,240,0.08)", asse: "#3a4a68",
      regioni: ["#e76624", "#338ced", "#00a888", "#8b97a8"], fondoPunti: "rgba(163,179,202,0.35)",
      puntiReplica: "rgba(163,179,202,0.75)", tuttiPunti: "rgba(163,179,202,0.18)", scia: "#dbe4f0",
      cursore: "#ffffff", banda: "rgba(219,228,240,0.07)", linea: "#6cb4ff", rif: "#8b97a8",
      rifBanda: "rgba(139,151,168,0.25)", hover: "#0f1a2c",
      // 0…4 residui in αR: arancio come αR, dal fondo verso il chiaro (validata: ordinale, #111b2e)
      alfaN: ["#923801", "#bd4c09", "#e06c35", "#fe8f5d", "#ffc1a7"], scheda: "#111b2e",
      // ACE e NME nelle viste «per regione»: neutro più scuro di «altro» (validato: ΔE 15,9 da
      // «altro», contrasto ≥ 3:1 su #0f1a2c; un grigio non passa la soglia di croma, di proposito)
      capo: "#586882",
    },
    chiaro: {
      testo: "#141b26", testo2: "#4a5566", griglia: "rgba(20,27,38,0.08)", asse: "#9aa5b5",
      regioni: ["#f47230", "#257de0", "#00b894", "#6b7280"], fondoPunti: "rgba(74,85,102,0.30)",
      puntiReplica: "rgba(74,85,102,0.65)", tuttiPunti: "rgba(74,85,102,0.15)", scia: "#141b26",
      cursore: "#111111", banda: "rgba(20,27,38,0.06)", linea: "#1f6fd1", rif: "#6b7280",
      rifBanda: "rgba(107,114,128,0.22)", hover: "#ffffff",
      alfaN: ["#fe976a", "#ee7843", "#d46129", "#ba4902", "#983b02"], scheda: "#ffffff", // ordinale, #ffffff
      capo: "#3f4856", // ACE e NME «per regione»: ΔE 15,2 da «altro», contrasto ≥ 3:1 su #fcfcfb
    },
  };
  const SIMBOLO_REG = ["●", "■", "▲", "✕"];
  const SIMBOLO_PLOTLY = ["circle", "square", "triangle-up", "x"]; // gli stessi simboli nei grafici
  // lo stato di un frame (analisi.stati): le regioni dei quattro residui, il primo come cifra più alta
  const regioniDi = (c) => [0, 1, 2, 3].map((r) => (c >> (2 * (3 - r))) & 3);
  const codiceDi = (g) => g[0] * 64 + g[1] * 16 + g[2] * 4 + g[3];
  const ALTEZZA_G = 480; // i due grafici dell'energia libera

  // ------------------------------------------------------------------ numeri all'italiana
  function it(x, cifre) {
    if (x === null || x === undefined || !Number.isFinite(x)) return "—";
    let s = cifre === undefined ? String(x) : x.toFixed(cifre);
    const negativo = s.startsWith("-");
    if (negativo) s = s.slice(1);
    let [intero, decimali] = s.split(".");
    if (intero.length >= 5) intero = intero.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    s = intero + (decimali !== undefined ? "," + decimali : "");
    return negativo && /[1-9]/.test(s) ? "−" + s : s;
  }
  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------------------------ dati delle repliche
  const caricate = {};
  const inAttesa = {};
  window.PR1_CR_REGISTRA = (nome, campi) => { if (inAttesa[nome]) inAttesa[nome](campi); };
  async function scompatta(campo) {
    const testo = atob(campo.b64);
    const byte = new Uint8Array(testo.length);
    for (let k = 0; k < testo.length; k++) byte[k] = testo.charCodeAt(k);
    const flusso = new Blob([byte]).stream().pipeThrough(new DecompressionStream("gzip"));
    const buf = await new Response(flusso).arrayBuffer();
    return new ({ int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array }[campo.tipo])(buf);
  }
  const inCorso = {};
  function caricaReplica(nome) {
    if (caricate[nome]) return Promise.resolve(caricate[nome]);
    if (inCorso[nome]) return inCorso[nome];
    inCorso[nome] = new Promise((ok, ko) => {
      inAttesa[nome] = async (campi) => {
        try {
          const n = campi.n;
          const [d, phi, psi, rg, reg, bphi, bpsi, brg, dm] = await Promise.all(
            ["coord", "phi", "psi", "rg", "regioni", "bin_phi", "bin_psi", "bin_rg", "dm"].map((k) => scompatta(campi[k])));
          // coordinate: differenze nel tempo per atomo e coordinata → posizioni in nm, frame per frame
          const m = campi.coord.forma[0], ris = campi.coord.risoluzione_nm;
          const coord = new Float32Array(n * m);
          for (let j = 0; j < m; j++) {
            let somma = 0;
            const base = j * n;
            for (let f = 0; f < n; f++) { somma += d[base + f]; coord[f * m + j] = somma * ris; }
          }
          const R = {
            nome, n, m, coord,
            phi: Float32Array.from(phi, (v) => v * campi.phi.scala),
            psi: Float32Array.from(psi, (v) => v * campi.psi.scala),
            rg: Float32Array.from(rg, (v) => v * campi.rg.scala),
            reg, bphi, bpsi, brg, dm,
            nalfa: new Uint8Array(n),
            eventi: I.eventi[nome].map(([r, da, a, u, e, tu, te], k) => ({ k, residuo: r, da, a, uscita: u, entrata: e, t_uscita: tu, t_entrata: te })),
          };
          for (let r = 0; r < 4; r++) for (let f = 0; f < n; f++) if (reg[r * n + f] === ALFA) R.nalfa[f] += 1;
          caricate[nome] = R;
          ok(R);
        } catch (err) { ko(err); }
      };
      const s = document.createElement("script");
      // nel sito pubblicato ogni file ha la sua impronta (window.PR1_VERSIONI, da web/sito/costruisci.py):
      // un aggiornamento cambia l'indirizzo, e il browser non può riusare la replica vecchia
      const versione = (window.PR1_VERSIONI || {})[nome];
      s.src = `dati/${nome}.js${versione ? `?v=${versione}` : ""}`;
      s.onerror = () => ko(new Error(`manca dati/${nome}.js`));
      document.head.appendChild(s);
    }).finally(() => { delete inCorso[nome]; });
    return inCorso[nome];
  }

  // ------------------------------------------------------------------ stato
  function predefinito() {
    return {
      replica: I.repliche[0], passo: 10, velocita: "normale", ripeti: false,
      rappresentazione: "bastoncini", colore: "residuo", idrogeni: true, profondita: true, etichette: true,
      residuo: 1, scia: 30, regioni: true, vistaG: "superficie", riferimento: true,
      evResiduo: "tutti", evVerso: "entrambi", margine: 50,
      fascia: 6, quante: "nalfa", dmColore: "replica", dmSola: false, dmCoord: "dc1",
      grandezze: ["T", "densita"], termProd: "3", termMedia: 0, termScala: true,
    };
  }
  let stato = predefinito();
  let tema = "chiaro"; // il predefinito; lo scuro (blu notte) a richiesta
  let R = null; // la replica caricata
  let serie = null; // { indici (1 ps), evento }
  let i = 0; // frame mostrato nella serie
  let inPlay = false, timer = null;
  const T = () => TEMI[tema];
  const tempo = (k) => k + 1; // ps del frame k (1 ps) della replica
  const kDi = (j) => serie.indici[j];

  function serieReplica(passo) {
    const idx = [];
    for (let k = passo - 1; k < R.n; k += passo) idx.push(k);
    return { indici: Int32Array.from(idx), evento: null, attorno: null };
  }
  // una finestra attorno a un frame scelto (punto della mappa, struttura di uno stato): ± margine
  // ps, un frame per ps, così il frame scelto c'è esattamente
  function serieAttorno(k, margine, etichetta) {
    const inizio = Math.max(0, k - margine), fine = Math.min(R.n - 1, k + margine);
    const idx = [];
    for (let f = inizio; f <= fine; f++) idx.push(f);
    return { indici: Int32Array.from(idx), evento: null, attorno: { k, etichetta, margine } };
  }
  function serieEvento(e, margine) {
    const inizio = Math.max(0, Math.ceil(e.t_uscita - margine) - 1); // primo frame con t ≥ uscita − margine
    const fine = Math.min(R.n, Math.floor(e.t_entrata + margine)); // frame con t ≤ entrata + margine
    const idx = [];
    for (let k = inizio; k < fine; k++) idx.push(k);
    return { indici: Int32Array.from(idx), evento: e, attorno: null };
  }

  // frazioni delle regioni del residuo scelto nei frame 0…i della serie (somme cumulate)
  let cumulate = null;
  function preparaCumulate() {
    const r = stato.residuo, n = serie.indici.length;
    cumulate = new Int32Array((n + 1) * 4);
    for (let j = 0; j < n; j++) {
      for (let g = 0; g < 4; g++) cumulate[(j + 1) * 4 + g] = cumulate[j * 4 + g];
      cumulate[(j + 1) * 4 + R.reg[r * R.n + kDi(j)]] += 1;
    }
  }

  // energia libera dal vivo: conteggi dei frame a 1 ps con t ≤ t del frame mostrato
  const conteggi = { chiave: null, k: 0, pp: new Float64Array(NB * NB), rg: new Float64Array(CENTRI_RG.length) };
  function contaFinoA(k) {
    const r = stato.residuo;
    const chiave = `${R.nome}|${r}`;
    if (conteggi.chiave !== chiave) { conteggi.chiave = chiave; conteggi.k = 0; conteggi.pp.fill(0); conteggi.rg.fill(0); }
    const base = r * R.n;
    if (k > conteggi.k) {
      for (let f = conteggi.k; f < k; f++) { conteggi.pp[R.bphi[base + f] * NB + R.bpsi[base + f]] += 1; conteggi.rg[R.brg[f]] += 1; }
    } else {
      for (let f = k; f < conteggi.k; f++) { conteggi.pp[R.bphi[base + f] * NB + R.bpsi[base + f]] -= 1; conteggi.rg[R.brg[f]] -= 1; }
    }
    conteggi.k = k;
  }
  function energia(c) {
    // G = −k_BT ln P, minimo a zero (bin uguali: P ∝ conteggio); NaN nei bin vuoti
    let max = 0;
    for (const x of c) if (x > max) max = x;
    return Array.from(c, (x) => (x > 0 ? -KT * Math.log(x / max) : NaN));
  }

  // ------------------------------------------------------------------ canvas sovrapposti ai grafici
  const sovrapposte = {};
  function sovrapposta(id) {
    if (sovrapposte[id]) return sovrapposte[id];
    const gd = $(id);
    const c = document.createElement("canvas");
    c.className = "sovrapposta";
    gd.parentElement.appendChild(c);
    sovrapposte[id] = c;
    return c;
  }
  function preparaSovrapposta(id) {
    const gd = $(id), c = sovrapposta(id);
    const dpr = window.devicePixelRatio || 1;
    const w = gd.clientWidth, h = gd.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      c.style.width = w + "px"; c.style.height = h + "px";
    }
    const ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return ctx;
  }
  // opacità di un tratto della scia: i più vecchi quasi trasparenti, l'ultimo pieno
  const sbiadita = (j, da) => 0.12 + (0.78 * (j - da)) / Math.max(1, i - da);
  function px(gd, asse, valore) { const a = gd._fullLayout[asse]; return a._offset + a.l2p(valore); }
  function inArea(gd, ax, ay, x, y) {
    const a = gd._fullLayout[ax], b = gd._fullLayout[ay];
    return x >= a._offset - 1 && x <= a._offset + a._length + 1 && y >= b._offset - 1 && y <= b._offset + b._length + 1;
  }
  const visibile = (id) => !$(id).closest(".pannello").hidden && $(id).offsetParent !== null;

  // ------------------------------------------------------------------ grafici: impostazioni comuni
  function base(altezza) {
    return {
      height: altezza, autosize: true, margin: { l: 54, r: 16, t: 34, b: 44 },
      paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: FONT, color: T().testo, size: 12 }, separators: ", ",
      hoverlabel: { bgcolor: T().hover, font: { family: FONT, color: T().testo } },
      showlegend: false,
    };
  }
  function asse(extra) {
    return Object.assign({ showgrid: true, gridcolor: T().griglia, zeroline: false, showline: true, mirror: true,
      linecolor: T().asse, ticks: "outside", ticklen: 4, tickcolor: T().asse, tickfont: { size: 11 } }, extra);
  }
  // doppio clic: torna allo zoom iniziale e basta (con «autosize» Plotly ricalcolerebbe gli assi)
  const CONFIG = { responsive: true, displaylogo: false, doubleClick: "reset", modeBarButtonsToRemove: ["select2d", "lasso2d", "autoScale2d"] };
  // titoli in alto a sinistra, alla stessa altezza in tutti i grafici
  function titolo(testo) {
    return { text: testo, x: 0.01, xanchor: "left", y: 1, yref: "container", yanchor: "top", pad: { t: 8 }, font: { size: 13, color: T().testo } };
  }

  // ------------------------------------------------------------------ piano di Ramachandran
  function disegnaRama() {
    const r = stato.residuo, n = R.n;
    const x = [], y = [];
    for (const k of serie.indici) { x.push(R.phi[r * n + k]); y.push(R.psi[r * n + k]); }
    const forme = [], note = [];
    if (stato.regioni) {
      REG.forEach((nome, g) => (I.regioni.rettangoli[nome] || []).forEach(([p0, p1, s0, s1], j) => {
        forme.push({ type: "rect", x0: p0, x1: p1, y0: s0, y1: s1, line: { color: T().regioni[g], width: 1.2, dash: "dash" }, layer: "above" });
        if (j === 0) note.push({ x: p0 + 3, y: s1 - 3, xanchor: "left", yanchor: "top", text: ETICH[g], showarrow: false, font: { size: 11, color: T().regioni[g] } });
      }));
    }
    const quali = serie.evento ? "frame dell'evento" : "tutti i frame";
    const layout = Object.assign(base(Math.min(520, Math.max(320, $("g-rama").clientWidth))), {
      title: titolo(`${RESIDUI[r]}: ${quali} (grigio), scia e frame attuale`),
      xaxis: asse({ range: [-180, 180], tickvals: [-180, -90, 0, 90, 180], title: { text: `φ${"₁₂₃₄"[r]} (°)`, standoff: 4 } }),
      yaxis: asse({ range: [-180, 180], tickvals: [-180, -90, 0, 90, 180], scaleanchor: "x", scaleratio: 1, title: { text: `ψ${"₁₂₃₄"[r]} (°)`, standoff: 2 } }),
      shapes: forme, annotations: note, uirevision: `${R.nome}|${r}`,
    });
    const traccia = { type: "scattergl", mode: "markers", x, y, marker: { size: 3, color: T().fondoPunti }, hoverinfo: "skip", name: "frame" };
    return Plotly.react("g-rama", [traccia], layout, CONFIG);
  }
  function sovrapponiRama() {
    if (!visibile("g-rama")) return;
    const gd = $("g-rama");
    if (!gd._fullLayout || !gd._fullLayout.xaxis) return;
    const ctx = preparaSovrapposta("g-rama");
    const r = stato.residuo, n = R.n;
    const da = Math.max(0, i - stato.scia);
    ctx.strokeStyle = T().scia; ctx.lineWidth = 1.1;
    let prima = null;
    for (let j = da; j <= i; j++) {
      const k = kDi(j), p = R.phi[r * n + k], s = R.psi[r * n + k];
      const X = px(gd, "xaxis", p), Y = px(gd, "yaxis", s);
      // la scia sbiadisce all'indietro e si spezza dove un angolo passa per ±180°
      if (prima && Math.abs(p - prima[0]) <= 180 && Math.abs(s - prima[1]) <= 180) {
        ctx.globalAlpha = sbiadita(j, da);
        ctx.beginPath(); ctx.moveTo(prima[2], prima[3]); ctx.lineTo(X, Y); ctx.stroke();
      }
      prima = [p, s, X, Y];
    }
    ctx.globalAlpha = 1;
    const k = kDi(i);
    const X = px(gd, "xaxis", R.phi[r * n + k]), Y = px(gd, "yaxis", R.psi[r * n + k]);
    ctx.fillStyle = T().regioni[R.reg[r * n + k]];
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(X, Y, 6, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
  }

  // ------------------------------------------------------------------ linea del tempo
  function disegnaTempo() {
    const t = [], rg = [], na = [];
    for (const k of serie.indici) { t.push(tempo(k)); rg.push(R.rg[k]); na.push(R.nalfa[k]); }
    const t0 = t[0], t1 = t[t.length - 1] > t0 ? t[t.length - 1] : t0 + 1;
    const rgMin = Math.min(...rg), rgMax = Math.max(...rg), margine = Math.max(0.01, 0.05 * (rgMax - rgMin));
    const forme = [
      { type: "rect", xref: "x", yref: "paper", x0: 0, x1: I.scarto_ps, y0: 0, y1: 1, fillcolor: T().banda, line: { width: 0 }, layer: "below" },
      { type: "rect", xref: "paper", yref: "y", x0: 0, x1: 1, y0: rgMin - margine, y1: I.zona_compatta_nm, fillcolor: T().banda, line: { width: 0 }, layer: "below" },
    ];
    const note = [];
    if (t0 < I.scarto_ps) note.push({ xref: "x", yref: "paper", x: Math.max(t0, 0), y: 1, xanchor: "left", yanchor: "top", text: " primo ns, scartato", showarrow: false, font: { size: 10, color: T().testo2 } });
    if (rgMin - margine < I.zona_compatta_nm) note.push({ xref: "paper", yref: "y", x: 0.005, y: I.zona_compatta_nm, xanchor: "left", yanchor: "top", text: "non convergente", showarrow: false, font: { size: 10, color: T().testo2 } });
    const layout = Object.assign(base(300), {
      margin: { l: 58, r: 16, t: 14, b: 42 }, hovermode: "x",
      xaxis: asse({ domain: [0, 1], range: [t0, t1], anchor: "y2", title: { text: "t (ps)", standoff: 4 } }),
      yaxis: asse({ domain: [0.40, 1], range: [rgMin - margine, rgMax + margine], title: { text: "R<sub>g</sub> (nm)", standoff: 2 } }),
      yaxis2: asse({ domain: [0, 0.30], range: [-0.3, 4.3], tickvals: [0, 1, 2, 3, 4], anchor: "x", title: { text: "residui<br>in αR", standoff: 2 } }),
      shapes: forme, annotations: note, uirevision: `${R.nome}|${serie.evento ? serie.evento.k : stato.passo}`,
    });
    const tracce = [
      { type: "scatter", mode: "lines", x: t, y: rg, line: { color: T().linea, width: 1 }, name: "R_g", hovertemplate: "t = %{x:,} ps · R<sub>g</sub> = %{y:.3f} nm<extra></extra>" },
      { type: "scatter", mode: "lines", x: t, y: na, yaxis: "y2", line: { color: T().regioni[0], width: 1, shape: "hv" }, name: "αR", hovertemplate: "t = %{x:,} ps · residui in αR: %{y}<extra></extra>" },
    ];
    return Plotly.react("g-tempo", tracce, layout, CONFIG);
  }
  function sovrapponiTempo() {
    if (!visibile("g-tempo")) return;
    const gd = $("g-tempo");
    if (!gd._fullLayout || !gd._fullLayout.xaxis) return;
    const ctx = preparaSovrapposta("g-tempo");
    const X = px(gd, "xaxis", tempo(kDi(i)));
    const ya = gd._fullLayout.yaxis, yb = gd._fullLayout.yaxis2;
    ctx.strokeStyle = T().cursore; ctx.lineWidth = 1.2;
    for (const a of [ya, yb]) { ctx.beginPath(); ctx.moveTo(X, a._offset); ctx.lineTo(X, a._offset + a._length); ctx.stroke(); }
  }

  // ------------------------------------------------------------------ energia libera dal vivo
  let ultimoG = 0;
  function disegnaEnergia(forza) {
    if (!visibile("g-superficie")) return Promise.resolve();
    const adesso = performance.now();
    if (!forza && inPlay && adesso - ultimoG < 300) return Promise.resolve(); // nel play ~3 volte al secondo
    ultimoG = adesso;
    const k = kDi(i), t = tempo(k);
    contaFinoA(t); // i frame a 1 ps con tempo ≤ t
    const r = stato.residuo;
    const g = energia(conteggi.pp); // [a·NB + b], a = bin di φ, b = bin di ψ
    const z = [], alto = [];
    for (let b = 0; b < NB; b++) {
      const riga = [], rigaAlto = [];
      for (let a = 0; a < NB; a++) {
        const v = g[a * NB + b];
        riga.push(Number.isFinite(v) ? v : null);
        rigaAlto.push(Number.isFinite(v) ? Math.min(v, GMAX) : GMAX);
      }
      z.push(riga); alto.push(rigaAlto);
    }
    const a0 = R.bphi[r * R.n + k], b0 = R.bpsi[r * R.n + k];
    const gPunto = g[a0 * NB + b0];
    const titoloG = `${RESIDUI[r]}: G(φ, ψ), t = 1…${it(t)} ps (${it(t)} frame)`;
    const scala = RAMPA_BLU.slice().reverse().map((c, j, a) => [j / (a.length - 1), c]);
    const phi = R.phi[r * R.n + k], psi = R.psi[r * R.n + k];
    let tracce, layout;
    if (stato.vistaG === "superficie") {
      tracce = [
        { type: "surface", x: CENTRI_ANG, y: CENTRI_ANG, z: alto, cmin: 0, cmax: GMAX, colorscale: scala, showscale: false, hoverinfo: "skip",
          lighting: { ambient: 0.75, diffuse: 0.5 }, contours: { z: { show: false } } },
        { type: "scatter3d", mode: "markers", x: [phi], y: [psi], z: [Math.min(gPunto, GMAX)], marker: { size: 5, color: T().regioni[R.reg[r * R.n + k]], line: { color: "#ffffff", width: 1 } }, hoverinfo: "skip" },
      ];
      const assi3 = (testo, rng, tv) => ({ title: { text: testo }, range: rng, tickvals: tv, gridcolor: T().griglia, color: T().testo2, backgroundcolor: "rgba(0,0,0,0)" });
      layout = Object.assign(base(ALTEZZA_G), {
        margin: { l: 0, r: 0, t: 34, b: 0 }, title: titolo(titoloG), uirevision: "superficie",
        scene: { xaxis: assi3("φ (°)", [-180, 180], [-90, 0, 90]), yaxis: assi3("ψ (°)", [-180, 180], [-90, 0, 90]),
          zaxis: assi3("G (kJ/mol)", [0, GMAX], [0, 5, 10, 15, 20]), camera: { eye: { x: -1.5, y: -1.35, z: 1.1 } }, aspectmode: "cube" },
      });
    } else {
      tracce = [
        { type: "heatmap", x: CENTRI_ANG, y: CENTRI_ANG, z, zmin: 0, zmax: GMAX, colorscale: scala, hoverongaps: false,
          colorbar: { title: { text: "G (kJ/mol)", side: "right" }, thickness: 10, outlinewidth: 0, tickfont: { size: 10 } },
          hovertemplate: "φ = %{x}°, ψ = %{y}° · G = %{z:.1f} kJ/mol<extra></extra>" },
        { type: "scatter", mode: "markers", x: [phi], y: [psi], marker: { size: 10, color: T().regioni[R.reg[r * R.n + k]], line: { color: "#ffffff", width: 1.5 } }, hoverinfo: "skip" },
      ];
      layout = Object.assign(base(ALTEZZA_G), {
        title: titolo(titoloG), uirevision: "mappa",
        xaxis: asse({ range: [-180, 180], tickvals: [-180, -90, 0, 90, 180], title: { text: "φ (°)", standoff: 4 } }),
        yaxis: asse({ range: [-180, 180], tickvals: [-180, -90, 0, 90, 180], scaleanchor: "x", title: { text: "ψ (°)", standoff: 2 } }),
      });
    }
    const fatto = Plotly.react("g-superficie", tracce, layout, CONFIG);
    // G(R_g)
    const grg = energia(conteggi.rg).map((v) => (Number.isFinite(v) ? v : null));
    const rif = I.riferimento_rg;
    const tr = [];
    if (stato.riferimento) {
      const su = rif.g.map((v, j) => (v === null || rif.sigma[j] === null ? null : v + rif.sigma[j]));
      const giu = rif.g.map((v, j) => (v === null || rif.sigma[j] === null ? null : v - rif.sigma[j]));
      tr.push({ type: "scatter", mode: "lines", x: CENTRI_RG, y: giu, line: { width: 0 }, hoverinfo: "skip", showlegend: false });
      tr.push({ type: "scatter", mode: "lines", x: CENTRI_RG, y: su, line: { width: 0 }, fill: "tonexty", fillcolor: T().rifBanda, hoverinfo: "skip", showlegend: false });
      tr.push({ type: "scatter", mode: "lines", x: CENTRI_RG, y: rif.g, line: { color: T().rif, width: 1.6 }, name: `${rif.repliche} repliche, dopo il primo ns (± errore)`,
        hovertemplate: "R<sub>g</sub> = %{x:.4f} nm · G = %{y:.2f} kJ/mol<extra>quattro repliche</extra>" });
    }
    tr.push({ type: "scatter", mode: "lines+markers", x: CENTRI_RG, y: grg, line: { color: T().linea, width: 2 }, marker: { size: 4 }, name: "questa replica, fino a t",
      hovertemplate: "R<sub>g</sub> = %{x:.4f} nm · G = %{y:.2f} kJ/mol<extra>fino a t</extra>" });
    const b = I.bordi.rg;
    // la striscia: per ogni bin di R_g, la quota dei frame (4 repliche, dopo il primo ns) con 4, 3, 2,
    // 1, 0 residui in αR, impilate dal basso (l'elica in basso); la legenda va da 0 a 4
    const comp = I.composizione_rg;
    if (comp) {
      const tot = comp.conteggi.map((riga) => riga.reduce((x, y) => x + y, 0));
      for (let nA = 4; nA >= 0; nA--) {
        tr.push({ type: "bar", x: CENTRI_RG, y: comp.conteggi.map((riga, q) => (tot[q] ? riga[nA] / tot[q] : null)),
          customdata: comp.conteggi.map((riga, q) => [b[q], b[q + 1], riga[nA], tot[q]]),
          width: b[1] - b[0], yaxis: "y2", legend: "legend2", legendrank: nA, name: String(nA),
          marker: { color: T().alfaN[nA], line: { color: T().scheda, width: 1 } },
          hovertemplate: `R<sub>g</sub> %{customdata[0]:.3f}–%{customdata[1]:.3f} nm: %{y:.0%} dei frame con ${nA} residu${nA === 1 ? "o" : "i"} in αR (%{customdata[2]:,} su %{customdata[3]:,})<extra></extra>` });
      }
    }
    const layoutRg = Object.assign(base(ALTEZZA_G), {
      margin: { l: 54, r: 16, t: 62, b: 62 },
      title: titolo(`PR1 ${R.nome}: G(R<sub>g</sub>) fino a t = ${it(t)} ps`), showlegend: true, barmode: "stack", bargap: 0,
      legend: { orientation: "h", x: 0, xanchor: "left", y: 1.01, yanchor: "bottom", bgcolor: "rgba(0,0,0,0)", font: { size: 11 } },
      // la legenda della striscia sotto la sua scritta (una scritta a parte: con il titolo della
      // legenda Plotly sposta le voci a destra e sul telefono escono dal grafico)
      legend2: { orientation: "h", x: 0, xanchor: "left", y: 0.205, yanchor: "bottom", bgcolor: "rgba(0,0,0,0)", font: { size: 11 },
        traceorder: "normal", itemwidth: 30 },
      xaxis: asse({ range: [b[0], b[b.length - 1]], anchor: "y2", title: { text: "R<sub>g</sub> (nm)", standoff: 4 } }),
      yaxis: asse({ domain: [0.38, 1], range: [-0.5, GMAX], title: { text: "G (kJ/mol)", standoff: 2 } }),
      yaxis2: asse({ domain: [0, 0.2], range: [0, 1], tickvals: [0, 1], tickformat: ".0%", showgrid: false }),
      // la zona non convergente, nei due pannelli (non dietro la legenda in mezzo)
      shapes: ["y domain", "y2 domain"].map((yref) => ({ type: "rect", xref: "x", yref, x0: b[0], x1: I.zona_compatta_nm, y0: 0, y1: 1, fillcolor: T().banda, line: { width: 0 }, layer: "below" })),
      annotations: [
        { xref: "x", yref: "y domain", x: b[0], xshift: 4, y: 0.02, xanchor: "left", yanchor: "bottom", text: "non convergente", showarrow: false, font: { size: 10, color: T().testo2 } },
        { xref: "paper", yref: "paper", x: 0, y: 0.275, xanchor: "left", yanchor: "bottom", text: "residui in αR, quota dei frame a quel R<sub>g</sub>:", showarrow: false, font: { size: 11, color: T().testo } },
        { xref: "paper", yref: "paper", x: 0, y: 0, xanchor: "left", yanchor: "top", yshift: -36, text: "← compatto, elica", showarrow: false, font: { size: 11, color: T().testo2 } },
        { xref: "paper", yref: "paper", x: 1, y: 0, xanchor: "right", yanchor: "top", yshift: -36, text: "disteso →", showarrow: false, font: { size: 11, color: T().testo2 } },
      ],
      uirevision: "rg",
    });
    const fattoRg = Plotly.react("g-rg", tr, layoutRg, CONFIG).then(sovrapponiRg);
    $("n-energia").textContent = `${it(t)} frame a 1 ps contati, primo ns compreso`;
    window.CR._g = { t, gpp: g, grg: grg.map((v) => (v === null ? NaN : v)) };
    return Promise.all([fatto, fattoRg]);
  }
  function sovrapponiRg() {
    if (!visibile("g-rg")) return;
    const gd = $("g-rg");
    if (!gd._fullLayout || !gd._fullLayout.xaxis) return;
    const ctx = preparaSovrapposta("g-rg");
    const X = px(gd, "xaxis", R.rg[kDi(i)]);
    ctx.strokeStyle = T().cursore; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]);
    for (const a of [gd._fullLayout.yaxis, gd._fullLayout.yaxis2]) {
      if (!a) continue;
      ctx.beginPath(); ctx.moveTo(X, a._offset); ctx.lineTo(X, a._offset + a._length); ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // ------------------------------------------------------------------ diffusion map
  const PEDICI = "₀₁₂₃₄₅₆₇₈₉";
  const pedice = (testo) => testo.replace(/\d/g, (c) => PEDICI[Number(c)]);
  const NOME2 = I.mappa ? pedice(I.mappa.nome2) : "";
  let testiDm = null; // il testo del riquadro di ogni punto, preparato una volta
  function testoPunto(j) {
    if (!testiDm) {
      const M = I.mappa;
      testiDm = M.dc1.map((_, q) => {
        const g = regioniDi(M.stato[q]);
        return `PR1 ${I.repliche[M.replica[q]]} · t = ${it(M.tempo[q])} ps<br>` +
          g.map((x, r) => `${RESIDUI[r]} ${SIMBOLO_REG[x]} ${ETICH[x]}`).join(" · ") +
          `<br>R<sub>g</sub> = ${it(M.rg[q], 3)} nm · residui in αR: ${g.filter((x) => x === ALFA).length}`;
      });
    }
    return testiDm[j];
  }
  // i punti scelti (tutte le repliche o solo quella mostrata) divisi in gruppi: [nome, colore, simbolo, indici]
  function gruppiDm() {
    const M = I.mappa, kRep = I.repliche.indexOf(R.nome);
    const scelti = [];
    for (let j = 0; j < M.dc1.length; j++) if (!stato.dmSola || M.replica[j] === kRep) scelti.push(j);
    if (stato.dmColore === "nalfa") {
      return [0, 1, 2, 3, 4].map((n) => [String(n), T().alfaN[n], "circle",
        scelti.filter((j) => regioniDi(M.stato[j]).filter((x) => x === ALFA).length === n)]);
    }
    if (stato.dmColore === "regione") {
      const r = stato.residuo;
      return [3, 2, 1, 0].map((g) => [ETICH[g], T().regioni[g], SIMBOLO_PLOTLY[g],
        scelti.filter((j) => regioniDi(M.stato[j])[r] === g)]);
    }
    const altre = stato.dmSola ? [] : scelti.filter((j) => M.replica[j] !== kRep);
    return [["altre repliche", T().tuttiPunti, "circle", altre],
      [`PR1 ${R.nome}`, T().puntiReplica, "circle", scelti.filter((j) => M.replica[j] === kRep)]];
  }
  function disegnaDm() {
    const M = I.mappa;
    if (!M) {
      return Plotly.react("g-dm", [], Object.assign(base(430), { title: titolo("mappa non disponibile") }), CONFIG);
    }
    const tracce = gruppiDm().map(([nome, colore, simbolo, idx]) => ({
      type: "scattergl", mode: "markers", name: nome,
      x: idx.map((j) => M.dc1[j]), y: idx.map((j) => M.dc2[j]), customdata: idx, text: idx.map(testoPunto),
      marker: { size: simbolo === "circle" ? 4 : 5, color: colore, symbol: simbolo },
      hovertemplate: `%{text}<br>DC₁ = %{x:.2f} · ${NOME2} = %{y:.2f}<extra></extra>`,
    }));
    const titoloLegenda = { nalfa: "residui in αR", regione: `regione di ${RESIDUI[stato.residuo]}`, replica: "" }[stato.dmColore];
    const layout = Object.assign(base(520), {
      title: titolo(`Diffusion map${interno(" A9")}: ${it(M.dc1.length)} punti delle quattro repliche${interno(" (notebook 02, § 9)")}`), showlegend: true,
      margin: { l: 54, r: 16, t: 38, b: 46 },
      legend: { x: 1, xanchor: "right", y: 1, yanchor: "top", bgcolor: T().hover, bordercolor: T().asse, borderwidth: 1, font: { size: 11 },
        itemsizing: "constant", traceorder: stato.dmColore === "replica" ? "normal" : "reversed", title: { text: titoloLegenda, font: { size: 11 } } },
      xaxis: asse({ title: { text: "DC₁", standoff: 4 } }), yaxis: asse({ title: { text: NOME2, standoff: 2 } }),
      uirevision: "dm", hovermode: "closest",
    });
    return Plotly.react("g-dm", tracce, layout, CONFIG);
  }
  function sovrapponiDm() {
    if (!visibile("g-dm")) return;
    const M = I.mappa, gd = $("g-dm");
    const k = kDi(i), t = tempo(k);
    let testo = "non disponibile";
    if (M && gd._fullLayout && gd._fullLayout.xaxis) {
      const ctx = preparaSovrapposta("g-dm");
      const da = Math.max(0, i - stato.scia);
      ctx.strokeStyle = T().scia; ctx.lineWidth = 1.1;
      let prima = null;
      for (let j = da; j <= i; j++) {
        const d = R.dm[kDi(j)];
        if (d < 0) { prima = null; continue; }
        const X = px(gd, "xaxis", M.dc1[d]), Y = px(gd, "yaxis", M.dc2[d]);
        if (prima) {
          ctx.globalAlpha = sbiadita(j, da);
          ctx.beginPath(); ctx.moveTo(prima[0], prima[1]); ctx.lineTo(X, Y); ctx.stroke();
        }
        prima = [X, Y];
      }
      ctx.globalAlpha = 1;
      const d = R.dm[k];
      if (d >= 0) {
        const X = px(gd, "xaxis", M.dc1[d]), Y = px(gd, "yaxis", M.dc2[d]);
        ctx.fillStyle = T().cursore; ctx.strokeStyle = T().hover; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(X, Y, 6, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
        testo = `t = ${it(t)} ps: punto della mappa a t = ${it(M.tempo[d])} ps, DC₁ = ${it(M.dc1[d], 2)}, ${NOME2} = ${it(M.dc2[d], 2)}`;
      } else {
        const positivi = RESIDUI.filter((_, r) => R.phi[r * R.n + k] > 0);
        if (t <= I.scarto_ps) testo = `t = ${it(t)} ps: primo ns, non è nella mappa`;
        else if (positivi.length) testo = `t = ${it(t)} ps: ${positivi.join(", ")} a φ > 0, fuori dalla mappa (che ha solo i frame con tutti i φ < 0)`;
        else testo = `t = ${it(t)} ps: nessun punto della mappa entro ${M.passo} ps`;
      }
    }
    $("n-mappa").textContent = `Il frame mostrato (cerchio pieno, con la sua scia): ${testo}.`;
  }
  // ------------------------------------------------------------------ diffusion map sui piani di Ramachandran
  // Gli stessi punti della mappa nei quattro piani (φᵢ, ψᵢ): la posizione è locale al residuo, il
  // colore è una coordinata dell'intero peptide (DC₁ o la seconda), con la stessa scala nei quattro
  // piani. Come la figura 9(a) di Trstanova, Leimkuhler e Lelièvre (2020) e il laboratorio
  // web/pr1-diffusion-maps; qui in più un clic porta al frame e l'anello segue il frame mostrato.
  let angoliDm = null; // { phi, psi }: Float32Array [residuo · n + punto], in gradi
  let ordineDm = null; // i punti in un ordine fisso e mescolato: nessuna replica copre le altre
  async function preparaAngoliDm() {
    const M = I.mappa;
    if (!M || !M.phi || angoliDm) return;
    const [p, s] = await Promise.all([scompatta(M.phi), scompatta(M.psi)]);
    angoliDm = { phi: Float32Array.from(p, (v) => v * M.phi.scala), psi: Float32Array.from(s, (v) => v * M.psi.scala) };
    const n = M.dc1.length;
    ordineDm = Array.from({ length: n }, (_, j) => j);
    let seme = 20261220; // Fisher–Yates con un generatore congruenziale a 32 bit: la stessa figura a ogni apertura
    for (let j = n - 1; j > 0; j--) {
      seme = (Math.imul(seme, 1664525) + 1013904223) >>> 0;
      const q = seme % (j + 1);
      [ordineDm[j], ordineDm[q]] = [ordineDm[q], ordineDm[j]];
    }
  }
  const valoriDm = () => (stato.dmCoord === "dc2" ? I.mappa.dc2 : I.mappa.dc1);
  const nomeDm = () => (stato.dmCoord === "dc2" ? NOME2 : "DC₁");
  function sceltiDm() {
    const M = I.mappa, kRep = I.repliche.indexOf(R.nome);
    return stato.dmSola ? ordineDm.filter((j) => M.replica[j] === kRep) : ordineDm;
  }
  // un quantile di numeri già ordinati, con l'interpolazione lineare di numpy.percentile
  function quantile(ordinati, q) {
    if (!ordinati.length) return NaN;
    const h = (ordinati.length - 1) * q, a = Math.floor(h), b = Math.ceil(h);
    return ordinati[a] + (ordinati[b] - ordinati[a]) * (h - a);
  }
  // per residuo e regione di Graf: [punti, 25%, mediana, 75%] della coordinata, sui punti mostrati
  function medianeDm() {
    const M = I.mappa, v = valoriDm(), scelti = sceltiDm();
    return RESIDUI.map((_, r) => REG.map((_, g) => {
      const x = scelti.filter((j) => regioniDi(M.stato[j])[r] === g).map((j) => v[j]).sort((a, b) => a - b);
      return [x.length, quantile(x, 0.25), quantile(x, 0.5), quantile(x, 0.75)];
    }));
  }
  function tabellaDm() {
    const m = medianeDm(), nome = nomeDm();
    const righe = REG.map((_, g) => `<tr><th scope="row"><span class="simbolo" style="color:${T().regioni[g]}">${SIMBOLO_REG[g]}</span> ${ETICH[g]}</th>` +
      RESIDUI.map((_, r) => {
        const [quanti, a, med, b] = m[r][g];
        return quanti ? `<td title="${it(quanti)} punti"><b>${it(med, 2)}</b> <span>${it(a, 2)} … ${it(b, 2)}</span></td>` : "<td>—</td>";
      }).join("") + "</tr>").join("");
    $("t-dmpiani").innerHTML = `<table><caption>${nome} per regione di Graf del residuo: mediana, poi i quartili 25 e 75%, sui punti mostrati</caption>` +
      `<thead><tr><th scope="col"><span class="invisibile">regione</span></th>${RESIDUI.map((r) => `<th scope="col">${r}</th>`).join("")}</tr></thead><tbody>${righe}</tbody></table>`;
  }
  const DOMINI_PIANI = [[0, 0.205], [0.245, 0.45], [0.49, 0.695], [0.735, 0.94]];
  function disegnaDmPiani() {
    const M = I.mappa;
    if (!M || !angoliDm) {
      $("t-dmpiani").innerHTML = "";
      return Plotly.react("g-dmpiani", [], Object.assign(base(320), { title: titolo(M ? "Carico gli angoli dei punti…" : "mappa non disponibile") }), CONFIG);
    }
    const n = M.dc1.length, v = valoriDm(), nome = nomeDm(), scelti = sceltiDm();
    let lo = Infinity, hi = -Infinity;
    for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; } // stessa scala con tutte le repliche o con una
    const tracce = RESIDUI.map((res, r) => ({
      type: "scattergl", mode: "markers", name: res,
      xaxis: r ? `x${r + 1}` : "x", yaxis: r ? `y${r + 1}` : "y",
      x: scelti.map((j) => angoliDm.phi[r * n + j]), y: scelti.map((j) => angoliDm.psi[r * n + j]),
      customdata: scelti, text: scelti.map((j) => `${testoPunto(j)}<br>${nome} = ${it(v[j], 2)}`),
      marker: {
        size: 3.5, opacity: 0.85, color: scelti.map((j) => v[j]), colorscale: "Viridis", cmin: lo, cmax: hi, showscale: r === 3,
        colorbar: { title: { text: nome, side: "right" }, thickness: 12, len: 0.9, x: 0.955, xanchor: "left", outlinewidth: 0, tickformat: "~g" },
      },
      hovertemplate: `%{text}<br>φ${PEDICI[r + 1]} = %{x:.0f}°, ψ${PEDICI[r + 1]} = %{y:.0f}°<extra>${res}</extra>`,
    }));
    const forme = [], note = [];
    RESIDUI.forEach((res, r) => {
      const xr = r ? `x${r + 1}` : "x", yr = r ? `y${r + 1}` : "y";
      note.push({ xref: `${xr} domain`, yref: `${yr} domain`, x: 0.03, y: 0.995, xanchor: "left", yanchor: "top", showarrow: false,
        text: `<b>${res}</b>`, font: { size: 11, color: T().testo } });
      if (!stato.regioni) return;
      REG.forEach((nomeReg, g) => (I.regioni.rettangoli[nomeReg] || []).forEach(([p0, p1, s0, s1]) => {
        if (p0 >= 0) return; // il semipiano φ > 0 non è nella mappa
        forme.push({ type: "rect", xref: xr, yref: yr, x0: p0, x1: Math.min(p1, 0), y0: s0, y1: s1,
          line: { color: T().regioni[g], width: 1.1, dash: "dash" }, layer: "above" });
      }));
    });
    const larghezza = $("g-dmpiani").clientWidth || 800;
    const layout = Object.assign(base(Math.round(Math.min(620, Math.max(380, 0.205 * larghezza * 1.9 + 84)))), {
      title: titolo(`Colore: ${nome}; ${it(scelti.length)} punti${stato.dmSola ? ` di PR1 ${R.nome}` : " delle quattro repliche"}, frame con tutti i φ < 0`),
      margin: { l: 54, r: 12, t: 38, b: 44 }, shapes: forme, annotations: note, hovermode: "closest", uirevision: "dmpiani",
    });
    RESIDUI.forEach((_, r) => {
      layout[r ? `xaxis${r + 1}` : "xaxis"] = asse({ domain: DOMINI_PIANI[r], anchor: r ? `y${r + 1}` : "y", range: [-180, 0],
        tickvals: [-180, -120, -60, 0], title: { text: `φ${PEDICI[r + 1]} (°)`, standoff: 4 } });
      layout[r ? `yaxis${r + 1}` : "yaxis"] = asse({ domain: [0, 1], anchor: r ? `x${r + 1}` : "x", range: [-180, 180],
        tickvals: [-180, -90, 0, 90, 180], showticklabels: r === 0, title: r === 0 ? { text: "ψ del residuo (°)", standoff: 2 } : undefined });
    });
    tabellaDm();
    return Plotly.react("g-dmpiani", tracce, layout, CONFIG);
  }
  function sovrapponiDmPiani() {
    if (!visibile("g-dmpiani")) return;
    const gd = $("g-dmpiani"), M = I.mappa;
    if (!M || !angoliDm || !gd._fullLayout || !gd._fullLayout.xaxis4) return;
    const ctx = preparaSovrapposta("g-dmpiani");
    const k = kDi(i), t = tempo(k), fuori = [];
    RESIDUI.forEach((res, r) => {
      const p = R.phi[r * R.n + k], s = R.psi[r * R.n + k];
      if (p >= 0) { fuori.push(res); return; }
      const X = px(gd, r ? `xaxis${r + 1}` : "xaxis", p), Y = px(gd, r ? `yaxis${r + 1}` : "yaxis", s);
      ctx.lineWidth = 3.4; ctx.strokeStyle = T().hover;
      ctx.beginPath(); ctx.arc(X, Y, 6.5, 0, 2 * Math.PI); ctx.stroke();
      ctx.lineWidth = 1.7; ctx.strokeStyle = T().cursore;
      ctx.beginPath(); ctx.arc(X, Y, 6.5, 0, 2 * Math.PI); ctx.stroke();
    });
    const d = R.dm[k];
    let testo;
    if (d >= 0) testo = `punto della mappa a t = ${it(M.tempo[d])} ps, ${nomeDm()} = ${it(valoriDm()[d], 2)}`;
    else if (t <= I.scarto_ps) testo = "primo ns, non è nella mappa";
    else if (fuori.length) testo = `${fuori.join(", ")} a φ > 0, fuori dalla mappa`;
    else testo = `nessun punto della mappa entro ${M.passo} ps`;
    $("n-dmpiani").textContent = `L'anello è il frame mostrato (t = ${it(t)} ps) nei quattro piani: ${testo}.`;
  }
  let clicDmPiani = false;
  function collegaDmPiani() {
    const gd = $("g-dmpiani");
    if (clicDmPiani || !gd.on) return;
    clicDmPiani = true;
    let attesa = null; // come clic(): un doppio clic riporta lo zoom e non salta
    gd.on("plotly_click", (ev) => {
      const pt = ev.points && ev.points[0];
      if (!pt || pt.customdata === undefined) return;
      if (attesa) { clearTimeout(attesa); attesa = null; return; }
      attesa = setTimeout(() => { attesa = null; vaiAPunto(pt.customdata); }, 300);
    });
  }

  // ------------------------------------------------------------------ termalizzazione
  const GRANDEZZE = {
    T: { asse: "T (K)", valore: "T = %{y:.1f} K", rif: "T_bersaglio" },
    densita: { asse: "densità (kg/m³)", valore: "densità = %{y:.1f} kg/m³" },
    E_pot: { asse: "E<sub>pot</sub> (kJ/mol)", valore: "E<sub>pot</sub> = %{y:,.0f} kJ/mol" },
    P: { asse: "P (bar)", valore: "P = %{y:,.0f} bar", rif: "P_bersaglio" },
  };
  const ORDINE_GRANDEZZE = ["T", "densita", "E_pot", "P"];
  const COLONNE_TERM = [[0, 0.17], [0.215, 0.43], [0.475, 1]];
  // media mobile centrata: per ogni punto, la media dei valori con |t − t_i| ≤ finestra/2
  function mediaMobile(t, y, finestra) {
    const n = t.length, out = new Array(n).fill(null);
    let a = 0, b = 0, somma = 0, conta = 0;
    for (let q = 0; q < n; q++) {
      while (b < n && t[b] <= t[q] + finestra / 2) { if (y[b] !== null) { somma += y[b]; conta++; } b++; }
      while (a < n && t[a] < t[q] - finestra / 2) { if (y[a] !== null) { somma -= y[a]; conta--; } a++; }
      if (y[q] !== null && conta > 0) out[q] = somma / conta;
    }
    return out;
  }
  const termProd = (m) => (stato.termProd === "tutta" ? m.produzione_tutta : m.produzione);
  const fineProd = (m) => { const t = termProd(m).t; return t[t.length - 1]; };
  function righeTerm() { return ORDINE_GRANDEZZE.filter((g) => stato.grandezze.includes(g)); }
  // tacche intere; lo spazio delle migliaia solo se l'asse arriva a cinque cifre (come it())
  const formatoTacche = (massimo) => (massimo >= 10000 ? ",.0f" : "d");
  // intervallo di un asse dai dati (e dal valore del bagno, se c'è), con un margine del 6%: gli
  // intervalli si calcolano qui, perché con gli assi collegati (matches) plotly.js 4.1.1 lascia
  // gli assi y fermi a [−1, 4]
  function intervallo(serie, rif) {
    let a = Infinity, b = -Infinity;
    for (const y of serie) for (const v of y || []) if (v !== null) { if (v < a) a = v; if (v > b) b = v; }
    if (rif !== undefined && Number.isFinite(rif) && a <= b) { a = Math.min(a, rif); b = Math.max(b, rif); }
    if (!(a <= b)) return undefined;
    const m = Math.max((b - a) * 0.06, Math.abs(b) * 1e-4, 1e-6);
    return [a - m, b + m];
  }
  function assiTerm(r, c) { const n = 1 + c + 3 * r; return n === 1 ? ["x", "y"] : ["x" + n, "y" + n]; }
  function disegnaTerm() {
    const m = I.termalizzazione[R.nome];
    const righe = righeTerm();
    const fasi = [["nvt", m.nvt], ["npt", m.npt], ["produzione", termProd(m)]];
    const altezza = 70 + 150 * Math.max(1, righe.length);
    const tracce = [], forme = [], note = [];
    const layout = Object.assign(base(altezza), { margin: { l: 70, r: 14, t: 52, b: 44 }, hovermode: "closest" });
    const passoY = 1 / Math.max(1, righe.length), spazio = righe.length > 1 ? 0.07 : 0;
    const etichette = {
      nvt: `<b>NVT</b> · ${it(m.nvt.t.length)} ps<br><span style="font-size:10px">Langevin, ${it(m.T_bersaglio)} K, volume fisso</span>`,
      npt: `<b>NPT</b> · ${it(m.npt.t.length)} ps<br><span style="font-size:10px">Langevin + barostato MC, ${it(m.P_bersaglio)} bar</span>`,
      produzione: `<b>produzione NPT</b> · ${stato.termProd === "tutta" ? `0–${it(fineProd(m) / 1000)} ns, un punto ogni 10 ps` : "primi 3 ns"}<br><span style="font-size:10px">Nosé–Hoover a catena + barostato MC</span>`,
    };
    righe.forEach((g, r) => {
      const dom = [1 - (r + 1) * passoY + spazio / 2, 1 - r * passoY - spazio / 2];
      const rifG = GRANDEZZE[g].rif ? m[GRANDEZZE[g].rif] : undefined;
      const comune = intervallo(fasi.map(([, d]) => d[g]), rifG);
      fasi.forEach(([f, d], c) => {
        const [xa, ya] = assiTerm(r, c), [xa0] = assiTerm(0, c), [, ya0] = assiTerm(r, 0);
        const y = d[g];
        const nome = { nvt: "NVT", npt: "NPT", produzione: "produzione" }[f];
        if (y) {
          const media = stato.termMedia > 0 ? mediaMobile(d.t, y, stato.termMedia) : null;
          const punti = g === "P" ? "lines+markers" : "lines";
          tracce.push({ type: "scatter", mode: punti, x: d.t, y, xaxis: xa, yaxis: ya, connectgaps: true, opacity: media ? 0.35 : 1,
            line: { color: T().linea, width: 0.8 }, marker: { size: 3, color: T().linea },
            hovertemplate: `t = %{x:,} ps · ${GRANDEZZE[g].valore}<extra>${nome}</extra>` });
          if (media) tracce.push({ type: "scatter", mode: "lines", x: d.t, y: media, xaxis: xa, yaxis: ya, connectgaps: true,
            line: { color: T().linea, width: 2 }, hovertemplate: `t = %{x:,} ps · media su ${it(stato.termMedia)} ps: ${GRANDEZZE[g].valore}<extra>${nome}</extra>` });
        } else {
          // una traccia vuota, perché gli assi della casella ci siano (con la scritta al centro)
          tracce.push({ type: "scatter", mode: "markers", x: [d.t[0]], y: [null], xaxis: xa, yaxis: ya, hoverinfo: "skip", showlegend: false });
          note.push({ xref: `${xa} domain`, yref: `${ya} domain`, x: 0.5, y: 0.5, showarrow: false, align: "center",
            text: "senza barostato:<br>P non calcolata", font: { size: 10, color: T().testo2 } });
        }
        const rif = GRANDEZZE[g].rif;
        if (rif && y) forme.push({ type: "line", xref: `${xa} domain`, yref: ya, x0: 0, x1: 1, y0: m[rif], y1: m[rif], line: { color: T().rif, dash: "dash", width: 1 } });
        if (f === "produzione") forme.push({ type: "rect", xref: xa, yref: `${ya} domain`, x0: 0, x1: I.scarto_ps, y0: 0, y1: 1, fillcolor: T().banda, line: { width: 0 }, layer: "below" });
        const ultima = r === righe.length - 1;
        layout["xaxis" + xa.slice(1)] = asse({ domain: COLONNE_TERM[c], anchor: ya, matches: r > 0 ? xa0 : undefined, showticklabels: ultima,
          nticks: c === 2 ? 7 : 3, tickangle: 0, tickfont: { size: 10 }, tickformat: formatoTacche(f === "produzione" ? fineProd(m) : d.t[d.t.length - 1]),
          range: f === "produzione" ? [0, fineProd(m)] : [d.t[0] - 1, d.t[d.t.length - 1]],
          title: ultima ? { text: f === "produzione" ? "t di produzione (ps)" : "t dall'inizio dell'NVT (ps)", standoff: 2, font: { size: 11 } } : undefined });
        const yr = stato.termScala ? comune : intervallo([y], y ? rifG : undefined);
        layout["yaxis" + ya.slice(1)] = asse({ domain: dom, anchor: xa, matches: c > 0 && stato.termScala ? ya0 : undefined,
          range: yr, tickformat: g === "E_pot" || g === "P" ? formatoTacche(yr ? Math.max(Math.abs(yr[0]), Math.abs(yr[1])) : 0) : undefined,
          showticklabels: c === 0 || !stato.termScala, tickfont: { size: 10 },
          title: c === 0 ? { text: GRANDEZZE[g].asse, standoff: 4, font: { size: 11 } } : undefined });
        if (r === 0) note.push({ xref: "paper", yref: "paper", x: COLONNE_TERM[c][0], y: 1, yshift: 6, xanchor: "left", yanchor: "bottom", showarrow: false, align: "left",
          text: etichette[f], font: { size: 12, color: T().testo } });
      });
    });
    layout.shapes = forme;
    layout.annotations = note;
    layout.uirevision = `term|${stato.termProd}|${righe.join()}`;
    return Plotly.react("g-term", tracce, layout, CONFIG);
  }
  function sovrapponiTerm() {
    if (!visibile("g-term")) return;
    const gd = $("g-term"), m = I.termalizzazione[R.nome];
    if (!gd._fullLayout) return;
    const ctx = preparaSovrapposta("g-term");
    const t = tempo(kDi(i)), fine = fineProd(m);
    const nota = t > fine
      ? `Il frame mostrato (t = ${it(t)} ps di produzione) è oltre i primi 3 ns: scegli «31 ns» a sinistra per vederlo.`
      : `La linea verticale nella produzione è il frame mostrato (t = ${it(t)} ps); la fascia grigia è il primo ns, scartato nelle analisi.`;
    $("n-term").textContent = nota;
    if (t > fine) return;
    ctx.strokeStyle = T().cursore; ctx.lineWidth = 1.2;
    righeTerm().forEach((_, r) => {
      const [xa, ya] = assiTerm(r, 2);
      const a = gd._fullLayout["xaxis" + xa.slice(1)], b = gd._fullLayout["yaxis" + ya.slice(1)];
      if (!a || !b) return;
      const X = a._offset + a.l2p(t);
      if (X < a._offset - 1 || X > a._offset + a._length + 1) return;
      ctx.beginPath(); ctx.moveTo(X, b._offset); ctx.lineTo(X, b._offset + b._length); ctx.stroke();
    });
  }

  // ------------------------------------------------------------------ strutture per energia libera
  // Come la figura 2 di Granata et al. 2015: gli stati (regioni dei quattro residui, analisi.stati)
  // per fasce di energia libera, con una struttura rappresentativa ciascuno e, a sinistra, R_g e
  // regioni medi della fascia, pesati con la popolazione (Σ P O / Σ P). Tutto da prepara_dati.py.
  const S = I.stati;
  let coordStati = null; // Float32Array (stati × atomi × 3) in nm, sugli assi principali
  const schede = new Map(); // codice → { el, molecola }: create la prima volta che servono
  const perCodice = new Map(S.elenco.map((e, j) => [e.codice, j]));
  let codiceAttuale = -1;
  const nomeStato = (c) => regioniDi(c).map((g) => ETICH[g]).join(" · ");
  const simboliStato = (c) => regioniDi(c).map((g) => `<span class="simbolo" style="color:${T().regioni[g]}">${SIMBOLO_REG[g]}</span>`).join("");
  const coloriStato = (c) => [T().capo, ...regioniDi(c).map((g) => T().regioni[g]), T().capo];
  function testoStato(e) {
    const visto = e.per_replica.filter((x) => x > 0).length;
    return `${regioniDi(e.codice).map((g, r) => `${RESIDUI[r]} ${ETICH[g]}`).join(" · ")}\n` +
      `G = ${it(e.g, 1)} ± ${it(e.sigma, 1)} kJ/mol · P = ${it(100 * e.p, e.p < 0.001 ? 3 : 1)}%\n` +
      `${it(e.frame)} frame, in ${visto} repliche su ${e.per_replica.length} (${e.per_replica.map((x, r) => `${I.repliche[r]} ${it(x)}`).join(", ")})\n` +
      `R_g medio ${it(e.rg, 3)} nm` + (e.compatti > 0.5 ? ` · ${it(100 * e.compatti, 0)}% nella zona compatta, non convergente` : "") + "\n" +
      `struttura: PR1 ${e.replica}, t = ${it(e.t)} ps (il frame più vicino alla media dei diedri dello stato)\n` +
      "clic: la molecola va a questo frame · trascina per girarla";
  }
  function scheda(e) {
    if (schede.has(e.codice)) return schede.get(e.codice);
    const el = document.createElement("button");
    el.type = "button"; el.className = "stato"; el.dataset.codice = e.codice;
    if (e.compatti > 0.5) el.classList.add("compatto");
    el.innerHTML = `<canvas class="miniatura"></canvas><span class="stato-nome"></span><span class="stato-g num"></span>`;
    const molecola = new window.Molecola(el.querySelector("canvas"), { rotella: false, vista: "piana", scala: 1.3 });
    molecola.imposta(I.topologia);
    const j = perCodice.get(e.codice), m = I.topologia.atomi.length * 3;
    molecola.aggiorna({ rappresentazione: "miniatura", colore: "regione", idrogeni: false, profondita: true, tema, coloriResidui: coloriStato(e.codice) });
    molecola.mostra(coordStati.subarray(j * m, (j + 1) * m));
    let giu = null;
    el.addEventListener("pointerdown", (ev) => { giu = [ev.clientX, ev.clientY]; }, true);
    el.addEventListener("click", (ev) => {
      if (giu && ev.detail > 0 && Math.hypot(ev.clientX - giu[0], ev.clientY - giu[1]) > 4) return; // era una rotazione
      vaiAFrame(e.replica, e.k, `la struttura dello stato ${nomeStato(e.codice)}`);
    });
    const voce = { el, molecola };
    schede.set(e.codice, voce);
    aggiornaScheda(e, voce);
    return voce;
  }
  function aggiornaScheda(e, voce) {
    voce.el.querySelector(".stato-nome").innerHTML = simboliStato(e.codice);
    voce.el.querySelector(".stato-g").textContent = `${it(e.g, 1)} ± ${it(e.sigma, 1)}`;
    voce.el.title = testoStato(e);
    voce.el.setAttribute("aria-label", `Stato ${nomeStato(e.codice)}, G ${it(e.g, 1)} kJ/mol: vai al frame`);
    voce.molecola.aggiorna({ tema, coloriResidui: coloriStato(e.codice) });
  }
  // medie di un gruppo di stati pesate con P: R_g e quota dei residui in ogni regione
  function medieStati(elenco) {
    let p = 0, rg = 0;
    const quota = [0, 0, 0, 0];
    for (const e of elenco) {
      p += e.p; rg += e.p * e.rg;
      for (const g of regioniDi(e.codice)) quota[g] += e.p / 4;
    }
    return { p, rg: rg / p, quota: quota.map((x) => x / p) };
  }
  function rigaMedie(md) {
    return `<span>${it(md.rg, 3)}</span>` + md.quota.map((x) => `<span>${it(100 * x, 0)}</span>`).join("");
  }
  const nAlfa = (c) => regioniDi(c).filter((g) => g === ALFA).length;
  const stati_ = (n) => `${it(n)} ${n === 1 ? "stato" : "stati"}`;
  const quota = (p) => `${it(100 * p, p < 0.0001 ? 3 : p < 0.01 ? 1 : 0)}%`;
  function disegnaStati() {
    if (!coordStati) return;
    const w = Number(stato.fascia);
    const perAlfa = stato.quante === "nalfa"; // una colonna per numero di residui in αR
    const fasce = new Map();
    for (const e of S.elenco) {
      const f = Math.floor(e.g / w + 1e-12);
      if (!fasce.has(f)) fasce.set(f, []);
      fasce.get(f).push(e);
    }
    const chiavi = [...fasce.keys()].sort((a, b) => b - a); // in alto le fasce più alte, come nell'articolo
    const quante = stato.quante === "tutte" ? Infinity : Number(stato.quante);
    const cont = $("stati");
    const testaStrutture = perAlfa
      ? `<div class="stati-strutture a-colonne">${[0, 1, 2, 3, 4].map((n) => `<span>${n} ${n === 1 ? "residuo" : "residui"} in αR</span>`).join("")}</div>`
      : `<div class="stati-nota">strutture, dalla più popolata</div>`;
    cont.innerHTML =
      `<div class="stati-testa"><div class="stati-medie"><span></span><span class="sopra">residui per regione (%)</span><span>R<sub>g</sub> (nm)</span>${REG.map((g, q) => `<span title="quota dei residui in ${ETICH[q]}, in %">${ETICH[q]}</span>`).join("")}</div>` +
      `<div class="stati-asse">G (kJ/mol) ▲</div>${testaStrutture}</div>`;
    for (const f of chiavi) {
      const elenco = fasce.get(f);
      const md = medieStati(elenco);
      const riga = document.createElement("div");
      riga.className = "fascia"; riga.dataset.fascia = f;
      riga.innerHTML = `<div class="stati-medie num">${rigaMedie(md)}</div>` +
        `<div class="stati-asse num"><b>${it(f * w)}–${it((f + 1) * w)}</b><span>${stati_(elenco.length)} · ${quota(md.p)}</span></div>` +
        `<div class="stati-strutture${perAlfa ? " a-colonne" : ""}"></div>`;
      const dove = riga.querySelector(".stati-strutture");
      if (perAlfa) {
        // lo stato più popolato (G più basso: l'elenco è ordinato) per ogni numero di residui in αR
        for (let n = 0; n <= 4; n++) {
          const e = elenco.find((x) => nAlfa(x.codice) === n);
          if (e) { const v = scheda(e); aggiornaScheda(e, v); dove.appendChild(v.el); }
          else { const vuoto = document.createElement("span"); vuoto.className = "vuoto"; vuoto.textContent = "—"; vuoto.title = `nessuno stato con ${n} residui in αR in questa fascia`; dove.appendChild(vuoto); }
        }
      } else elenco.slice(0, quante).forEach((e) => { const v = scheda(e); aggiornaScheda(e, v); dove.appendChild(v.el); });
      if (!perAlfa && elenco.length > quante) {
        const altri = document.createElement("button");
        altri.type = "button"; altri.className = "bottone-secondario altri";
        altri.textContent = `+ ${it(elenco.length - quante)} altri`;
        altri.title = "Mostra tutte le strutture di ogni fascia";
        altri.addEventListener("click", () => { stato.quante = "tutte"; $("c-quante").value = "tutte"; disegnaStati(); });
        dove.appendChild(altri);
      }
      cont.appendChild(riga);
    }
    const insieme = medieStati(S.elenco);
    const piede = document.createElement("div");
    piede.className = "fascia insieme";
    piede.innerHTML = `<div class="stati-medie num">${rigaMedie(insieme)}</div><div class="stati-asse"><b>media dell'insieme</b><span>${stati_(S.elenco.length)} · ${it(S.frame)} frame</span></div>` +
      `<p class="nota">${perAlfa ? "In ogni fascia, per ogni numero di residui in αR, lo stato più popolato; «Strutture per fascia», a sinistra, per vederne altre." : "In ogni fascia gli stati dal più popolato (G più basso)."}</p>`;
    cont.appendChild(piede);
    // ogni miniatura prende la misura della sua casella (i canvas appena inseriti)
    requestAnimationFrame(() => schede.forEach((v) => v.el.isConnected && v.molecola._adatta()));
    codiceAttuale = -1;
    if (serie) segnaStatoAttuale();
  }
  // il frame mostrato: il suo stato evidenziato fra le miniature, e una riga sotto il pannello
  function segnaStatoAttuale() {
    if (!coordStati || !serie) return;
    const k = kDi(i);
    const c = codiceDi([0, 1, 2, 3].map((r) => R.reg[r * R.n + k]));
    if (c === codiceAttuale) return;
    codiceAttuale = c;
    document.querySelectorAll("#stati .attuale").forEach((x) => x.classList.remove("attuale"));
    const e = S.elenco[perCodice.get(c)];
    const voce = schede.get(c);
    if (voce && voce.el.isConnected) voce.el.classList.add("attuale");
    const w = Number(stato.fascia), f = Math.floor(e.g / w + 1e-12);
    const riga = document.querySelector(`#stati .fascia[data-fascia="${f}"]`);
    if (riga) riga.classList.add("attuale");
    const visibile = voce && voce.el.isConnected;
    $("n-stati").innerHTML = `Il frame mostrato (PR1 ${R.nome}, t = ${it(tempo(k))} ps) è nello stato ${simboliStato(c)} ${nomeStato(c)}: ` +
      `G = ${it(e.g, 1)} ± ${it(e.sigma, 1)} kJ/mol, fascia ${it(f * w)}–${it((f + 1) * w)} kJ/mol` +
      (visibile ? " (miniatura con il bordo)." : " (non fra le miniature mostrate: scegli «tutte» in «Strutture per fascia», a sinistra).");
  }

  // ------------------------------------------------------------------ andare a un frame preciso
  // Da un collegamento, #replica=rep04&t=2325&nome=…, per esempio dalle figure della relazione: la
  // finestra attorno a quel frame, un frame per ps, come dopo un clic su una struttura. Il nome
  // passa senza i caratteri dell'HTML.
  function leggiAncora() {
    const p = new URLSearchParams(location.hash.slice(1));
    const nome = p.get("replica"), t = Number(p.get("t"));
    if (!I.repliche.includes(nome) || !Number.isInteger(t) || t < 1 || t > Math.round(I.durata_ns * 1000)) return null;
    const etichetta = (p.get("nome") || `il frame a t = ${it(t)} ps`).replace(/[<>&"]/g, "").slice(0, 90);
    return { nome, t, etichetta };
  }
  async function vaiAFrame(nome, k, etichetta) {
    ferma();
    if (!R || R.nome !== nome) {
      stato.replica = nome;
      $("c-replica").value = nome;
      if (!(await caricaR())) return;
    }
    const nuova = serieAttorno(k, stato.margine, etichetta);
    await mostraSerie(nuova, k - nuova.indici[0]);
  }

  // ------------------------------------------------------------------ stato del frame e testi
  function testiFrame() {
    const k = kDi(i), t = tempo(k), r = stato.residuo, n = serie.indici.length;
    const gettoni = RESIDUI.map((nome, q) => {
      const g = R.reg[q * R.n + k];
      return `<span class="gettone"><span class="simbolo" style="color:${T().regioni[g]}">${SIMBOLO_REG[g]}</span>${nome} ${ETICH[g]}</span>`;
    }).join("");
    $("s-frame").innerHTML =
      `<div class="grande">t = ${it(t, 1)} ps</div>` +
      `<div class="stato-riga"><span>replica</span><span>PR1 ${R.nome}${serie.evento ? " · evento" : ""}</span></div>` +
      `<div class="stato-riga"><span>frame</span><span>${it(i)} (0…${it(n - 1)})</span></div>` +
      `<div class="stato-riga"><span>R<sub>g</sub></span><span>${it(R.rg[k], 3)} nm</span></div>` +
      `<div class="stato-riga"><span>residui in αR</span><span>${R.nalfa[k]}</span></div>` +
      `<div class="gettoni">${gettoni}</div>`;
    $("t-frazioni").textContent = `${RESIDUI[r]}: frazione dei frame 0…${it(i)}`;
    $("s-frazioni").innerHTML = REG.map((_, g) => {
      const f = cumulate[(i + 1) * 4 + g] / (i + 1);
      return `<div class="barra-fraz"><span><span class="simbolo" style="color:${T().regioni[g]}">${SIMBOLO_REG[g]}</span> ${ETICH[g]}</span>` +
        `<span class="traccia"><span class="riempi" style="width:${(100 * f).toFixed(1)}%;background:${T().regioni[g]}"></span></span>` +
        `<span class="valore">${it(100 * f, 0)}%</span></div>`;
    }).join("");
    $("b-testo").textContent = `frame ${it(i)} (0…${it(n - 1)}) · t = ${it(t, 1)} ps`;
    const e = serie.evento, att = serie.attorno;
    $("scheda-evento").hidden = !(e || att);
    $("t-evento").textContent = e ? "Evento isolato" : "Finestra attorno a un frame";
    if (att) {
      const scarto = t - tempo(att.k);
      $("s-evento").innerHTML = `<p><b>${att.etichetta}</b></p><p class="nota">PR1 ${R.nome}, t = ${it(tempo(att.k))} ps, ± ${it(att.margine)} ps, un frame per ps. ` +
        `Il frame mostrato è ${scarto === 0 ? "quello scelto" : `a ${scarto > 0 ? "+" : "−"}${it(Math.abs(scarto))} ps da quello scelto`}. «Torna alla replica» riprende tutta la replica.</p>`;
    }
    if (e) {
      const nome = RESIDUI[e.residuo];
      const dove = t <= e.t_uscita ? `prima: ${nome} ancora in ${ETICH[e.da]}`
        : t < e.t_entrata ? `durante: ${nome} fuori dai nuclei` : `dopo: ${nome} arrivato in ${ETICH[e.a]}`;
      $("s-evento").innerHTML = `<p><b>${dove}</b></p><p class="nota">${nome} ${ETICH[e.da]} → ${ETICH[e.a]}: uscita ${it(e.t_uscita)} ps, entrata ${it(e.t_entrata)} ps; un frame per ps.</p>`;
    }
  }

  // ------------------------------------------------------------------ mostrare un frame
  const molecola = new window.Molecola($("molecola"));
  molecola.imposta(I.topologia);
  function vai(j, forza = false) {
    if (!serie) return;
    i = Math.max(0, Math.min(serie.indici.length - 1, j));
    $("b-frame").value = i;
    const k = kDi(i);
    if (stato.colore === "regione") molecola.opzioni.coloriResidui = coloriStato(codiceDi([0, 1, 2, 3].map((r) => R.reg[r * R.n + k])));
    molecola.mostra(R.coord.subarray(k * R.m, (k + 1) * R.m));
    segnaStatoAttuale();
    sovrapponiRama();
    sovrapponiTempo();
    sovrapponiDm();
    sovrapponiDmPiani();
    sovrapponiTerm();
    testiFrame();
    const energiaFatta = disegnaEnergia(forza);
    sovrapponiRg();
    return energiaFatta;
  }

  async function mostraSerie(nuova, j = 0) {
    serie = nuova;
    $("b-frame").max = serie.indici.length - 1;
    preparaCumulate();
    const passo = serie.evento || serie.attorno ? 1 : stato.passo;
    const da = it(tempo(serie.indici[0])), a = it(tempo(serie.indici[serie.indici.length - 1]));
    $("n-serie").textContent = serie.evento
      ? `PR1 ${R.nome}, evento ${RESIDUI[serie.evento.residuo]} ${ETICH[serie.evento.da]} → ${ETICH[serie.evento.a]}: ${da}–${a} ps, un frame per ps`
      : serie.attorno
        ? `PR1 ${R.nome}, attorno a t = ${it(tempo(serie.attorno.k))} ps (${serie.attorno.etichetta}): ${da}–${a} ps, un frame per ps`
        : `PR1 ${R.nome}: ${it(serie.indici.length)} frame, uno ogni ${passo} ps (primo ns compreso)`;
    $("c-torna").disabled = !(serie.evento || serie.attorno);
    await Promise.all([disegnaRama(), disegnaTempo(), disegnaDm(), disegnaDmPiani(), disegnaTerm()]);
    collegaDm();
    collegaDmPiani();
    vai(j, true);
  }

  // carica la replica di stato.replica e ne aggiorna i testi; false se non ci riesce
  async function caricaR() {
    $("carico").hidden = false;
    $("carico").textContent = `Carico PR1 ${stato.replica} (${it(I.durata_ns, 0)} ns, un frame per ps)…`;
    try {
      R = await caricaReplica(stato.replica);
    } catch (err) {
      errore(`Non riesco a caricare ${stato.replica}: ${err.message}. ${COMANDO}`);
      return false;
    } finally {
      $("carico").hidden = true;
    }
    $("n-dati").textContent = `${R.nome}: ${it(R.n)} frame a 1 ps (t = 1…${it(R.n)} ps), coordinate centrate sul peptide.`;
    elencaEventi();
    riempiFase();
    return true;
  }
  async function caricaEMostra() {
    ferma();
    if (await caricaR()) await mostraSerie(serieReplica(stato.passo));
  }

  // ------------------------------------------------------------------ riproduzione
  function suona() {
    if (!inPlay) return;
    const [intervallo, salto] = VELOCITA[stato.velocita];
    const ultimo = serie.indici.length - 1;
    let j = i + salto;
    if (j > ultimo) {
      if (stato.ripeti) j = 0;
      else { vai(ultimo, true); ferma(); return; }
    }
    vai(j);
    timer = setTimeout(suona, intervallo);
  }
  function play() {
    if (!serie) return;
    if (i >= serie.indici.length - 1) vai(0);
    inPlay = true;
    $("b-play").textContent = "❚❚"; $("b-play").setAttribute("aria-label", "Pausa"); $("b-play").title = "Pausa (spazio)";
    $("s-frame").setAttribute("aria-live", "off");
    suona();
  }
  function ferma() {
    inPlay = false;
    clearTimeout(timer);
    $("b-play").textContent = "▶"; $("b-play").setAttribute("aria-label", "Play"); $("b-play").title = "Play (spazio)";
    $("s-frame").setAttribute("aria-live", "polite");
    if (serie) disegnaEnergia(true);
  }

  // ------------------------------------------------------------------ eventi rari
  function eventiMostrati() {
    return R.eventi.filter((e) => (stato.evResiduo === "tutti" || e.residuo === Number(stato.evResiduo))
      && (stato.evVerso === "entrambi" || (stato.evVerso === "verso" ? e.a === ALFA : e.da === ALFA)));
  }
  function elencaEventi() {
    const scelti = eventiMostrati();
    $("c-eventi").innerHTML = scelti.map((e) => {
      const inizio = `${it(e.t_uscita)} ps · ${RESIDUI[e.residuo]} · ${ETICH[e.da]} → ${ETICH[e.a]}`, durata = it(e.t_entrata - e.t_uscita);
      return `<option value="${e.k}" title="${inizio} · passaggio in ${durata} ps">${inizio} · ${durata} ps</option>`;
    }).join("");
    if (scelti.length) $("c-eventi").value = String(scelti[0].k);
    $("c-isola").disabled = !scelti.length;
    const per = RESIDUI.map((nome, r) => `${nome} ${R.eventi.filter((e) => e.residuo === r).length}`).join(", ");
    $("n-eventi").innerHTML = `<b>PR1 ${R.nome}</b>: ${it(R.eventi.length)} passaggi αR ↔ β/PPII in ${it(I.durata_ns, 0)} ns (${per}); nell'elenco ${it(scelti.length)}.`;
  }
  async function isola() {
    const k = Number($("c-eventi").value);
    if (!Number.isFinite(k) || !R.eventi[k]) return;
    ferma();
    const e = R.eventi[k];
    stato.residuo = e.residuo;
    $("c-residuo").value = String(e.residuo);
    await mostraSerie(serieEvento(e, stato.margine));
  }
  async function torna() {
    if (!serie || !(serie.evento || serie.attorno)) return;
    ferma();
    const bersaglio = serie.evento ? serie.evento.t_uscita : tempo(serie.attorno.k);
    const nuova = serieReplica(stato.passo);
    let migliore = 0;
    nuova.indici.forEach((k, j) => { if (Math.abs(tempo(k) - bersaglio) < Math.abs(tempo(nuova.indici[migliore]) - bersaglio)) migliore = j; });
    await mostraSerie(nuova, migliore);
  }

  // ------------------------------------------------------------------ specchietti: protocollo e «i»
  // Ogni numero viene da I.protocollo (parametri.json, diari, il sistema costruito da
  // sim/openmm/modello.py) o da I.termalizzazione (i .csv delle fasi): niente trascritto a mano.
  const PR = I.protocollo, IMP = PR.impostazioni, MOD = PR.modello;
  const APICI = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
  function potenza(x) {
    const [mantissa, esponente] = x.toExponential().split("e");
    const apice = String(Number(esponente)).split("").map((c) => APICI[c]).join("");
    return `${mantissa === "1" ? "" : it(Number(mantissa)) + "·"}10${apice}`;
  }
  const kJ = (x) => `${it(x, 1)} kJ/mol`;
  const piuMeno = (v, cifre, unita) => (v ? `${it(v[0], cifre)} ± ${it(v[1], cifre)} ${unita}` : "—");
  const quando = (s) => { const [d, o] = s.split(" "); const [, mese, giorno] = d.split("-"); return `${Number(giorno)}/${Number(mese)} alle ${o.slice(0, 5)}`; };
  function libro(chiavi) {
    if (PUBBLICO) return "";
    const v = chiavi.map((c) => PR.libro[c]).filter(Boolean).map((x) => `${x.uso}, ${x.tipo} ${x.numero}, p. ${x.pagina}`);
    return v.length ? `<p class="fonte">Teoria nel libro (p1): ${v.join("; ")}.</p>` : "";
  }
  const voce = (titolo, testo) => `<dt>${titolo}</dt><dd>${testo}</dd>`;
  const FASI = [
    { id: "min", titolo: "Minimizzazione", sotto: "LocalEnergyMinimizer" },
    { id: "nvt", titolo: `NVT · ${it(IMP.nvt_ps)} ps`, sotto: `Langevin, ${it(IMP.temperatura)} K` },
    { id: "npt", titolo: `NPT · ${it(IMP.npt_ps)} ps`, sotto: `Langevin + barostato MC, ${it(IMP.pressione)} bar` },
    { id: "produzione", titolo: `Produzione NPT · ${it(IMP.produzione_ps / 1000)} ns`, sotto: "Nosé–Hoover a catena + barostato MC" },
  ];
  let faseAperta = null;
  function testoFase(id) {
    const nome = R ? R.nome : I.repliche[0];
    const m = I.termalizzazione[nome], st = m.statistiche, semi = PR.semi[nome], d = PR.diario[nome];
    const passi = (ps) => it(Math.round(ps / IMP.passo_ps));
    const dt = `${it(IMP.passo_ps * 1000)} fs`, T0 = `${it(IMP.temperatura)} K`;
    const qui = `In PR1 ${nome}`;
    const fonte = `<p class="fonte">Da dati/produzione/${nome}/parametri.json, diario.txt e dai .csv delle fasi; codice in sim/openmm/catena.py e modello.py.</p>`;
    if (id === "min") {
      const mm = d.minimizzazione;
      return `<h4>Minimizzazione</h4><dl class="specchietto">` +
        voce("Che cosa", "il minimo locale dell'energia potenziale vicino alla struttura di partenza (il cubo d'acqua" + interno(" della prova S1") + ", preparato con GROMACS), prima di dare velocità agli atomi.") +
        voce("Come", `LocalEnergyMinimizer di OpenMM, tolleranza ${it(IMP.tolleranza_minimizzazione)} kJ mol⁻¹ nm⁻¹ (il valore predefinito), con gli stessi vincoli di posizione dell'NVT: atomi pesanti del peptide, k = ${it(IMP.k_posizione)} kJ mol⁻¹ nm⁻².`) +
        voce(qui, `l'energia potenziale scende da ${kJ(mm.E_prima)} a ${kJ(mm.E_dopo)}; forza massima ${it(mm.forza_max, 1)} kJ mol⁻¹ nm⁻¹, RMS ${it(mm.forza_rms, 1)} (forze grezze, comprese le componenti lungo i legami vincolati).`) +
        `</dl>${fonte}`;
    }
    if (id === "nvt") {
      return `<h4>NVT: temperatura costante, volume fisso</h4><dl class="specchietto">` +
        voce("Che cosa", `${it(IMP.nvt_ps)} ps per portare il sistema a ${T0}. Il volume non cambia: la densità resta quella della scatola di partenza, ${it(m.nvt.densita[0], 1)} kg/m³ (cubo di lato ${it(MOD.lato_iniziale_nm, 3)} nm).`) +
        voce("Come", `LangevinMiddleIntegrator di OpenMM (schema LFMiddle): le equazioni di Newton con un attrito γ = ${it(IMP.attrito_langevin)}/ps e una forza casuale, che insieme tengono il sistema a ${T0}; passo ${dt}, ${passi(IMP.nvt_ps)} passi. Velocità iniziali estratte da Maxwell–Boltzmann a ${T0}. Partenza estesa: atomi pesanti del peptide trattenuti dove li ha lasciati la minimizzazione (k = ${it(IMP.k_posizione)} kJ mol⁻¹ nm⁻², come posre.itp del tutorial), così l'acqua si equilibra attorno al peptide fermo.`) +
        voce(qui, `al primo ps T = ${it(m.nvt.T[0], 1)} K ed E<sub>pot</sub> = ${kJ(m.nvt.E_pot[0])}, già ${it(m.nvt.E_pot[0] - d.minimizzazione.E_dopo, 0)} kJ/mol sopra la fine della minimizzazione: partendo dal minimo, parte dell'energia cinetica diventa potenziale, e il termostato la rimette in pochi ps. Seconda metà (${it(st.nvt.da)}–${it(st.nvt.a)} ps): T = ${piuMeno(st.nvt.T, 1, "K")} (media ± dev. std.).`) +
        voce("Semi", `velocità ${it(semi.velocita)}, Langevin ${it(semi.langevin_nvt)}.`) +
        `</dl>${libro(["def-langevin-equation", "def-thermostat"])}${fonte}`;
    }
    if (id === "npt") {
      return `<h4>NPT: temperatura e pressione costanti</h4><dl class="specchietto">` +
        voce("Che cosa", `${it(IMP.npt_ps)} ps a pressione costante: la scatola cambia volume finché la densità è quella di ${it(IMP.pressione)} bar e ${T0}.`) +
        voce("Come", `ancora Langevin (γ = ${it(IMP.attrito_langevin)}/ps, ${T0}), più il barostato Monte Carlo di OpenMM: ogni ${it(IMP.frequenza_barostato)} passi prova a cambiare il volume, a ${it(IMP.pressione)} bar. Senza vincoli di posizione. Passo ${dt}, ${passi(IMP.npt_ps)} passi; il tempo continua da quello dell'NVT.`) +
        voce(qui, `seconda metà (${it(st.npt.da)}–${it(st.npt.a)} ps): densità ${piuMeno(st.npt.densita, 1, "kg/m³")} (era ${it(m.nvt.densita[0], 1)} nell'NVT), T = ${piuMeno(st.npt.T, 1, "K")}, P = ${piuMeno(st.npt.P, 0, "bar")} (${it(st.npt.P[2])} valori, uno ogni ${it(IMP.pressione_ogni_ps)} ps). La pressione istantanea di ${it(MOD.atomi)} atomi oscilla di centinaia di bar: conta la media.`) +
        voce("Semi", `Langevin ${it(semi.langevin_npt)}, barostato ${it(semi.barostato_npt)}.`) +
        `</dl>${libro(["def-barostat"])}${fonte}`;
    }
    if (id === "produzione") {
      return `<h4>Produzione NPT</h4><dl class="specchietto">` +
        voce("Che cosa", `${it(IMP.produzione_ps / 1000)} ns a ${T0} e ${it(IMP.pressione)} bar: le traiettorie di tutte le analisi, scartato il primo ns. Il tempo riparte da 0.`) +
        voce("Come", `NoseHooverIntegrator di OpenMM: una catena di ${IMP.catena_nh} termostati di Nosé–Hoover, frequenza di collisione ${it(IMP.collisione_nh)}/ps, ${IMP.mts_nh} sotto-passi per il bagno, Yoshida–Suzuki di ordine ${IMP.yoshida_suzuki}; più il barostato Monte Carlo (${it(IMP.pressione)} bar, ogni ${IMP.frequenza_barostato} passi). Senza vincoli di posizione. Passo ${dt}: ${passi(IMP.produzione_ps)} passi.`) +
        voce("Uscite", `il peptide ogni ${it(IMP.ogni_ps)} ps (produzione.xtc: le traiettorie di questa pagina); una riga di produzione.csv ogni ps (energie per gruppo, T, volume, densità, energia del bagno); P ogni ${it(IMP.pressione_ogni_ps)} ps; il sistema intero, con l'acqua, e il checkpoint ogni ${it(IMP.stato_ogni_ps)} ps.`) +
        voce(qui, `dopo il primo ns (${it(st.produzione.da)}–${it(st.produzione.a)} ps): T = ${piuMeno(st.produzione.T, 2, "K")}, densità ${piuMeno(st.produzione.densita, 1, "kg/m³")}, P = ${piuMeno(st.produzione.P, 0, "bar")} (${it(st.produzione.P[2])} valori). Dal ${quando(d.inizio_produzione)} al ${quando(d.fine_produzione)}, ${it(d.ns_giorno, 1)} ns/giorno.`) +
        voce("Semi", `barostato ${it(semi.barostato_produzione)}; il termostato di Nosé–Hoover è deterministico e non ne ha.`) +
        `</dl>${libro(["eq-nose-hoover", "tab-termostati", "def-barostat"])}${fonte}`;
    }
    const acqua = MOD.vincoli - MOD.vincoli_peptide;
    return `<h4>Modello e programmi, comuni a tutte le fasi</h4><dl class="specchietto">` +
      voce("Force field", `CHARMM36m (${MOD.forcefield.join(", ")}) con la sua acqua TIP3P (${MOD.acqua.join(", ")}.itp), dalla topologia di GROMACS letta con GromacsTopFile.`) +
      voce("Sistema", `${it(MOD.atomi)} atomi: il peptide (${MOD.atomi_peptide}) e ${it(MOD.acque)} molecole d'acqua da ${MOD.atomi_per_acqua} atomi, nessuno ione; cubo di lato ${it(MOD.lato_iniziale_nm, 3)} nm all'inizio${interno(" (prova S1)")}.`) +
      voce("Interazioni", `Coulomb con PME (griglia ${MOD.pme_griglia.join(" × ")}, 1/β = ${it(MOD.pme_beta_inv_nm, 4)} nm, come GROMACS${interno(" per S1")}), cutoff ${it(MOD.cutoff_nm, 1)} nm; Lennard-Jones con il force-switch di GROMACS fra ${it(MOD.switch_nm[0], 1)} e ${it(MOD.switch_nm[1], 1)} nm; ${MOD.correzione_dispersione ? "con" : "senza"} correzione di dispersione.`) +
      voce("Vincoli", `${it(MOD.vincoli)}: l'acqua rigida (${it(acqua)}, ${it(acqua / MOD.acque)} per molecola) e i ${MOD.vincoli_peptide} legami con H del peptide, tolleranza ${potenza(IMP.tolleranza_vincoli)}; ${MOD.centro_di_massa_fermo ? "moto del centro di massa tolto" : "centro di massa libero"}. Gradi di libertà: 3 × ${it(MOD.atomi)} − ${it(MOD.vincoli)}${MOD.centro_di_massa_fermo ? " − 3" : ""} = ${it(MOD.gdl)}, gli stessi che danno T dall'energia cinetica nei .csv (T = 2 E<sub>cin</sub> / (gdl k<sub>B</sub>)).`) +
      voce("Passo", `${dt} in tutte le fasi (legami con H vincolati): ${it(1 / IMP.passo_ps)} passi per ps.`) +
      voce("Programmi", `OpenMM ${PR.openmm} sulla piattaforma ${MOD.piattaforma}${MOD.precisione ? `, precisione ${MOD.precisione === "single" ? "singola" : MOD.precisione}` : ""}; Python ${PR.python}. Quattro repliche valide con le stesse impostazioni e semi diversi, dalla struttura estesa.`) +
      `</dl>${libro(["def-leapfrog-algorithm", "def-thermostat", "def-barostat"])}<p class="fonte">Il sistema è ricostruito da sim/openmm/modello.py con gli stessi file d'ingresso delle corse (le impronte SHA-256 registrate in parametri.json, controllate da prepara_dati.py).</p>`;
  }
  function costruisciFasi() {
    $("fasi").innerHTML = FASI.map((f, q) => `${q ? '<span class="freccia" aria-hidden="true">→</span>' : ""}` +
      `<button type="button" class="fase" data-fase="${f.id}" aria-pressed="false" aria-controls="info-fase"><b>${f.titolo}</b><span>${f.sotto}</span></button>`).join("") +
      `<button type="button" class="fase comune" data-fase="modello" aria-pressed="false" aria-controls="info-fase"><b>Modello e programmi</b><span>comuni a tutte le fasi</span></button>`;
    $("fasi").querySelectorAll(".fase").forEach((b) => b.addEventListener("click", () => {
      faseAperta = faseAperta === b.dataset.fase ? null : b.dataset.fase;
      riempiFase();
    }));
  }
  function riempiFase() {
    document.querySelectorAll("#fasi .fase").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fase === faseAperta)));
    $("info-fase").hidden = !faseAperta;
    if (faseAperta) $("info-fase").innerHTML = testoFase(faseAperta);
  }
  function riempiInfo() {
    const M = I.mappa;
    const nomeOss = (n) => n.replace("n_αR", "n<sub>αR</sub>").replace("R_g", "R<sub>g</sub>").replace(/([φψ])(\d)/, (_, a, b) => a + PEDICI[Number(b)]);
    const corr = (v) => v.map(([n, r]) => `${nomeOss(n)} (${it(r, 2)})`).join(", ");
    $("info-mappa").innerHTML = M
      ? `<p><b>Che cos'è.</b> La diffusion map${interno(" A9 del notebook 02 (§ 9)")}: ${it(M.dc1.length)} punti delle quattro repliche dopo il primo ns, solo i frame con tutti i φ &lt; 0, uno ogni ${M.passo} frame rimasti; nucleo gaussiano con ε = ${it(M.eps, 1)} sui seni e coseni degli 8 diedri${interno(" (prove/openmm/diffusion_maps_pr1.py, voce A9 del registro)")}. Qui non si ricalcola niente: si leggono le coordinate salvate.</p>` +
        `<p><b>Come si legge.</b> DC₁ correla con ${corr(M.correlazioni.DC1)}: è la compattazione in elica. ${NOME2} correla con ${corr(M.correlazioni[M.nome2])}: è lo stato di Ala1 (|r| di Pearson con le osservabili dei punti${interno(", come nella voce A9")}). Colora i punti per residui in αR, o per la regione di un residuo, per vederlo.</p>` +
        `<p><b>Comandi.</b> Passa sopra un punto: replica, tempo, regioni dei quattro residui, R<sub>g</sub>. Clic su un punto: la molecola va a quel frame, con ± la finestra degli eventi, un frame per ps («Torna alla replica» per uscire). Il cerchio pieno è il frame mostrato: il punto della stessa replica più vicino nel tempo, entro ${M.passo} ps; la linea è la sua scia.</p>`
      : "<p>Manca l'archivio della mappa A9.</p>";
    if (M) $("info-mappa").innerHTML +=
      `<p><b>Variabili collettive ricavate dai dati.</b> Le coordinate di diffusione non si scelgono a mano: con α = ½ e punti distribuiti secondo Boltzmann, la matrice di Markov della mappa approssima l'operatore di Kolmogorov all'indietro di una diffusione sovrasmorzata nel paesaggio dell'energia libera, e i suoi primi autovettori sono le direzioni lente. I gruppi di punti separati da vuoti sono candidati stati metastabili: regioni in cui il peptide resta a lungo prima di uscirne. Una variabile lenta non è per forza una coordinata di reazione: lo è se parametrizza il committor, che qui non è calcolato.</p>`;
    $("info-dmpiani").innerHTML = M
      ? `<p><b>Che cosa mostra.</b> Gli stessi ${it(M.dc1.length)} punti della diffusion map, ognuno nei quattro piani di Ramachandran: la posizione è (φ, ψ) di quel residuo, il colore è la coordinata scelta, che è dell'intero peptide (calcolata sugli 8 diedri insieme), con la stessa scala nei quattro piani. Il semipiano φ &gt; 0 non c'è: la mappa usa solo i frame con tutti i φ &lt; 0.</p>` +
        `<p><b>Come si legge.</b> Con DC₁ i valori alti stanno nel bacino αR di tutti i residui, ma con un intervallo largo: a parità di angoli di un residuo, DC₁ dipende da che cosa fanno gli altri, cioè da quanto è compatto il peptide. Con ${NOME2} il contrasto più forte è nel piano di Ala1. La tabella dà, per ogni residuo e regione di Graf, la mediana della coordinata e i quartili.</p>` +
        `<p><b>Comandi.</b> La coordinata e «solo la replica mostrata» si scelgono nel gruppo Diffusion map, a sinistra; le regioni di Graf con quelle del piano di Ramachandran. Passa sopra un punto per replica, tempo e regioni; clic per andare a quel frame. L'anello è il frame mostrato.</p>`
      : "";
    $("info-stati").innerHTML =
      `<p><b>Da dove viene.</b> È la figura 2 di Granata et al. 2015 (Sci. Rep. 5, 15449), sull'Aβ40, rifatta per il tetrapeptide: strutture rappresentative a energia libera crescente e, a sinistra, R<sub>g</sub> e struttura secondaria medi per fasce di ${it(S.fascia_kJ)} kJ/mol. Nell'articolo l'energia libera viene da metadinamica con bias exchange su variabili collettive; qui dalle quattro repliche, senza bias.</p>` +
      `<p><b>Gli stati.</b> Uno stato è la sequenza delle regioni di Graf dei quattro residui (${REG.map((_, g) => `${SIMBOLO_REG[g]} ${ETICH[g]}`).join(", ")}, come nel piano di Ramachandran): 4⁴ = 256 stati, ${it(S.elenco.length)} visitati. G = −k<sub>B</sub>T ln P, con P la frazione dei ${it(S.frame)} frame delle ${S.repliche} repliche dopo il primo ns (media delle repliche, ± dalla loro dispersione), minimo a zero.</p>` +
      `<p><b>Le miniature.</b> Per ogni stato il frame più vicino alla media circolare dei suoi diedri, colorato per regione (capi ACE e NME in grigio), senza idrogeni, girato sui suoi assi principali (ACE a sinistra) e alla stessa scala delle altre: un peptide disteso è lungo, un'elica è corta. Bordo tratteggiato: più di metà dei frame nella zona compatta (R<sub>g</sub> &lt; ${it(I.zona_compatta_nm, 2)} nm), non convergente. Clic: la molecola va a quel frame; trascina per girare la miniatura; passa sopra per i numeri.</p>` +
      `<p><b>A sinistra.</b> Per ogni fascia R<sub>g</sub> medio e quota dei residui in ogni regione, pesando gli stati con P (Σ P O / Σ P, come l'⟨O⟩ dell'articolo), poi quanti stati e quanta popolazione; in fondo la media dell'insieme.</p>` +
      `<p><b>Stati e insiemi di stati.</b> Uno stato è un insieme di configurazioni, non una struttura: G = −k<sub>B</sub>T ln P ne contiene l'entropia, e la miniatura ne è solo una rappresentante. Un insieme di stati, per esempio «nessun residuo in αR», ha per probabilità la somma delle loro: G<sub>A</sub> = −k<sub>B</sub>T ln Σ e<sup>−G<sub>s</sub>/k<sub>B</sub>T</sup>, più bassa del suo stato migliore quanti più stati contano (entropia di configurazione).</p>` +
      `<p class="fonte">Calcolo: analisi/stati.py (test in tests/test_stati.py); dati da prepara_dati.py.</p>`;
    // il pannello della molecola: come nasce la traiettoria, passo d'integrazione e frame (da parametri.json)
    const dtFs = IMP.passo_ps * 1000, passiFrame = Math.round(IMP.ogni_ps / IMP.passo_ps);
    $("info-esplora").innerHTML =
      `<p><b>Come nasce la traiettoria.</b> OpenMM integra le equazioni del moto di tutti i ${it(MOD.atomi)} atomi, il peptide e ${it(MOD.acque)} molecole d'acqua, con uno schema leapfrog (le velocità a metà passo, le posizioni a passo intero) e un passo Δt = ${it(dtFs)} fs, possibile perché i legami con l'idrogeno sono vincolati e l'acqua è rigida. In produzione una catena di ${IMP.catena_nh} termostati di Nosé–Hoover, variabili fittizie accoppiate alle velocità, tiene la temperatura a ${it(IMP.temperatura)} K; il barostato Monte Carlo prova ogni ${IMP.frequenza_barostato} passi a cambiare il volume e tiene la pressione a ${it(IMP.pressione)} bar. La dinamica campiona così l'insieme isotermo-isobaro (NPT), con probabilità ∝ e<sup>−(H + PV)/k<sub>B</sub>T</sup>.</p>` +
      `<p><b>Passo e frame.</b> Il passo d'integrazione non è il frame: ogni ${it(IMP.ogni_ps)} ps, cioè ogni ${it(passiFrame)} passi, la simulazione salva le coordinate del peptide. Sono i ${it(Math.round(IMP.produzione_ps / IMP.ogni_ps))} frame di ogni replica (${it(IMP.produzione_ps / 1000)} ns, t = ${it(IMP.ogni_ps)}…${it(IMP.produzione_ps)} ps). Il primo ns è scartato nelle analisi della relazione; qui si vede, con una fascia grigia nei grafici nel tempo, e l'energia libera dal vivo lo conta.</p>` +
      `<p><b>«Un frame ogni».</b> Sceglie quanti dei frame salvati mostrare mentre la replica scorre: con ${it(IMP.ogni_ps)} ps tutti, con 10 ps uno su dieci, che scorrono più in fretta. L'energia libera dal vivo conta sempre tutti i frame a ${it(IMP.ogni_ps)} ps fino all'istante mostrato; i punti grigi del piano e le frazioni a destra usano invece solo i frame mostrati.</p>` +
      `<p><b>Variabili collettive.</b> Per seguire migliaia di atomi bastano poche variabili collettive: funzioni delle coordinate che distinguono gli stati di interesse e cambiano lentamente rispetto agli altri gradi di libertà. Qui sono gli angoli diedri della catena principale di ogni alanina: φ, la torsione attorno al legame N–Cα (atomi C<sub>i−1</sub>, N, Cα, C), e ψ, attorno a Cα–C (N, Cα, C, N<sub>i+1</sub>). Ogni coppia (φ, ψ) è un punto del piano di Ramachandran di quel residuo; il raggio di girazione R<sub>g</sub> è invece una variabile collettiva dell'intero peptide.</p>` +
      `<p><b>La molecola.</b> Solo il peptide, centrato, senza l'acqua; i colori per residuo, per elemento o per regione del frame si scelgono in Molecola 3D, a sinistra. Si gira trascinando, si ingrandisce con la rotella.</p>` +
      `<p><b>Il piano di Ramachandran.</b> Gli angoli (φ, ψ) del residuo scelto: in grigio tutti i frame della serie mostrata, la linea è la scia degli ultimi frame, il punto è il frame attuale, con il colore della sua regione; i rettangoli tratteggiati sono le regioni di Graf et al. (2007).</p>`;
    // il pannello dell'energia libera: potenziale di forza media, entropia, ipotesi ergodica
    $("info-energia").innerHTML =
      `<p><b>Potenziale di forza media.</b> È l'energia libera in funzione di una o più variabili collettive ξ: e<sup>−G(ξ)/k<sub>B</sub>T</sup> ∝ ∫ dx e<sup>−U(x)/k<sub>B</sub>T</sup> δ(ξ − ξ(x)), cioè la probabilità di ξ sommata su tutte le altre coordinate (catene laterali, acqua). Dal campione si stima come G(ξ) = −k<sub>B</sub>T ln P(ξ) + cost., con il minimo a zero; qui ξ è la coppia (φ, ψ) del residuo scelto, oppure R<sub>g</sub>.</p>` +
      `<p><b>Perché è un'energia libera.</b> Sommando su tutto il resto, G contiene anche l'entropia: un valore di ξ che si realizza in molti modi ha G più bassa anche senza un'energia più bassa. In NPT è un'energia di Gibbs, definita a meno di una costante.</p>` +
      `<p><b>Ipotesi ergodica.</b> P(ξ) si stima come la frazione del tempo passato in ogni bin: vale se la traiettoria visita tutte le regioni con le giuste proporzioni. Per questo la superficie cambia mentre la replica scorre e si assesta solo dopo molti passaggi fra i bacini; la zona compatta (R<sub>g</sub> &lt; ${it(I.zona_compatta_nm, 2)} nm) non arriva ad assestarsi.</p>`;
    $("info-term").innerHTML =
      `<p><b>Come si legge.</b> Una colonna per fase: NVT e NPT sull'orologio dell'equilibrazione (da 0 a ${it(I.termalizzazione[I.repliche[0]].durata_eq)} ps), la produzione sul suo (da 0). Una riga per grandezza, scelte a sinistra: temperatura, densità, energia potenziale, pressione (calcolata ogni ${it(IMP.pressione_ogni_ps)} ps, e solo con il barostato). Tratteggiati i valori del bagno, ${it(IMP.temperatura)} K e ${it(IMP.pressione)} bar; in grigio il primo ns di produzione, scartato nelle analisi; la linea verticale è il frame mostrato. Clic sulla produzione per andare a quell'istante.</p>` +
      `<p><b>Che cosa si vede.</b> Nell'NVT la temperatura parte sotto ${it(IMP.temperatura)} K e ci arriva in pochi ps, mentre la densità non cambia (volume fisso); nell'NPT la densità si assesta; in produzione temperatura, densità ed energia oscillano attorno a valori fissi${interno(" (gate 1, notebook 02 § 6)")}. Le fasi qui sotto aprono il protocollo di ciascuna, con le statistiche della replica mostrata.</p>` +
      `<p><b>Insiemi, termostato e barostato.</b> L'NVT è l'insieme canonico (numero di particelle, volume e temperatura fissati), l'NPT l'isotermo-isobaro (la pressione al posto del volume). Il termostato modifica le equazioni del moto perché la dinamica campioni l'insieme canonico invece del microcanonico; il barostato lascia variare il volume per campionare l'NPT. La temperatura si assesta in pochi ps e la densità in circa 100 ps; le variabili collettive lente, come le popolazioni dei bacini, chiedono nanosecondi: sono i due orologi dell'equilibrio.</p>`;
  }

  // ------------------------------------------------------------------ guida
  const GUIDA = [
    ["Come si usa",
      "<ol><li>Scegli la replica in <b>Dati</b> (la prima volta si carica in pochi secondi).</li>" +
      "<li>Premi <b>▶</b> nella barra in alto, che resta sempre in vista, o trascina il cursore del frame.</li>" +
      "<li>Cambia la <b>velocità</b> e il <b>passo</b> fra i frame a sinistra; i gruppi di comandi si chiudono con un clic sul titolo.</li>" +
      "<li>Ruota la molecola trascinandola; i grafici si ingrandiscono trascinando un rettangolo, doppio clic per tornare.</li></ol>"],
    ["Che cosa guardare",
      "<p>Il punto sul piano di Ramachandran salta fra β e PPII (in alto) e αR (in basso). Sulla linea del tempo, quando più residui sono in αR il raggio di girazione scende: il peptide si chiude in elica.</p>" +
      "<p>Le fasce grigie sono il primo ns, scartato nelle analisi, e la zona compatta (R<sub>g</sub> &lt; 0,38 nm), che non è convergente.</p>"],
    ["Energia libera",
      "<p>G = −k<sub>B</sub>T ln P: P è quanto spesso la replica passa da un bin (10° in φ e ψ, 0,005 nm in R<sub>g</sub>), contando tutti i frame a 1 ps fino all'istante mostrato.</p>" +
      "<p>All'inizio la superficie è quasi tutta tetto: bin mai visitati. Le valli compaiono dove passa il punto. In grigio, G(R<sub>g</sub>) delle quattro repliche dopo il primo ns, con l'errore.</p>" +
      "<p>R<sub>g</sub> dice quanto è compatto il peptide: a R<sub>g</sub> piccolo è avvolto in elica, a R<sub>g</sub> grande è disteso; nel mezzo lo stesso R<sub>g</sub> può avere 0, 1 o 2 residui in αR. La striscia sotto G(R<sub>g</sub>) lo mostra; un clic sul grafico porta a un frame con quel R<sub>g</sub>.</p>"],
    ["Eventi rari",
      "<p>Un passaggio va dall'ultimo frame nel nucleo di partenza al primo in quello di arrivo (Graf et al. 2007); i frame fuori dai nuclei fanno da cuscinetto, così le oscillazioni sul confine non contano.</p>" +
      "<p>Scegli un passaggio, <b>Isola</b>: si vedono solo i frame intorno, uno per ps. Confronta quanto dura il salto con l'attesa fra due salti.</p>"],
    ["Strutture e mappa",
      "<p><b>Strutture per energia libera</b>, come la figura 2 di Granata et al. 2015: ogni miniatura è uno stato, cioè la regione di ciascun residuo (colori e simboli del piano di Ramachandran); più in alto, più raro. A sinistra, per fascia, R<sub>g</sub> medio e quota dei residui in ogni regione. Clic su una miniatura: la molecola va a quel frame; trascinala per girarla.</p>" +
      "<p><b>Diffusion map</b>" + interno(" (notebook 02, § 9)") + ": passa sopra un punto per replica, tempo, regioni e R<sub>g</sub>; clic per andare a quel frame. Colora i punti per residui in αR o per la regione del residuo scelto: DC₁ segue la compattazione in elica, DC₂ lo stato di Ala1.</p>" +
      "<p><b>Diffusion map sui piani di Ramachandran</b>: gli stessi punti nei quattro piani, colorati per DC₁ o DC₂ (si sceglie nel gruppo Diffusion map, a sinistra). La posizione dice che cosa fa il residuo, il colore che cosa fa l'intero peptide; l'anello è il frame mostrato.</p>"],
    ["Termalizzazione",
      "<p>Le fasi sopra il grafico (minimizzazione, NVT, NPT, produzione) aprono ciascuna uno specchietto: integratore, termostato, barostato, vincoli, durata, passo, semi e le statistiche della replica; «Modello e programmi» dice il resto.</p>" +
      "<p>La temperatura arriva a 298 K nell'NVT, la densità si assesta nell'NPT (nell'NVT il volume è fisso), poi la produzione. A sinistra: le grandezze (anche energia potenziale e pressione), la produzione intera e la media mobile. Clic sulla produzione per andare a quell'istante.</p>"],
  ];
  function costruisciGuida() {
    const tab = $("tab"), pannelli = $("pannelli-tab");
    GUIDA.forEach(([titoloG, corpo], k) => {
      const b = document.createElement("button");
      b.type = "button"; b.setAttribute("role", "tab"); b.id = `tab-${k}`;
      b.setAttribute("aria-selected", k === 0 ? "true" : "false"); b.textContent = titoloG;
      tab.appendChild(b);
      const p = document.createElement("div");
      p.className = "pannello-tab"; p.id = `guida-${k}`; p.setAttribute("role", "tabpanel"); p.innerHTML = corpo; p.hidden = k !== 0;
      pannelli.appendChild(p);
      b.addEventListener("click", () => {
        tab.querySelectorAll("[role=tab]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
        pannelli.querySelectorAll(".pannello-tab").forEach((x) => { x.hidden = x.id !== `guida-${k}`; });
      });
    });
  }

  // ------------------------------------------------------------------ comandi
  function legendaColori() {
    if (stato.colore === "regione") {
      $("legenda-colori").innerHTML = "colori: " + REG.map((_, g) =>
        `<span class="gettone"><span class="simbolo" style="color:${T().regioni[g]}">${SIMBOLO_REG[g]}</span>${ETICH[g]}</span>`).join(" ") +
        ` <span class="gettone"><span class="simbolo" style="color:${T().capo}">●</span>ACE, NME</span> (la regione di ogni residuo nel frame mostrato)`;
      return;
    }
    $("legenda-colori").innerHTML = "colori: " + molecola.legenda().map(([n, c]) =>
      `<span class="gettone"><span class="simbolo" style="color:${c}">●</span>${n}</span>`).join(" ") +
      (stato.colore === "residuo" ? " (un colore per alanina; i cappucci ACE e NME in grigio)" : "");
  }
  function sincronizza() {
    $("c-replica").value = stato.replica;
    $("c-passo").value = String(stato.passo);
    $("c-velocita").value = stato.velocita;
    $("c-ripeti").checked = stato.ripeti;
    $("c-rappr").value = stato.rappresentazione;
    $("c-colore").value = stato.colore;
    $("c-idrogeni").checked = stato.idrogeni;
    $("c-profondita").checked = stato.profondita;
    $("c-etichette").checked = stato.etichette;
    $("c-residuo").value = String(stato.residuo);
    $("c-scia").value = stato.scia; $("v-scia").textContent = stato.scia;
    $("c-regioni").checked = stato.regioni;
    $("c-vista-g").value = stato.vistaG;
    $("c-riferimento").checked = stato.riferimento;
    $("c-ev-residuo").value = stato.evResiduo;
    $("c-ev-verso").value = stato.evVerso;
    $("c-margine").value = String(stato.margine);
    $("c-fascia").value = String(stato.fascia);
    $("c-quante").value = stato.quante;
    $("c-dm-colore").value = stato.dmColore;
    $("c-dm-sola").checked = stato.dmSola;
    $("c-dm-coord").value = stato.dmCoord;
    document.querySelectorAll("[data-grandezza]").forEach((x) => { x.checked = stato.grandezze.includes(x.dataset.grandezza); });
    $("c-term-prod").value = stato.termProd;
    $("c-term-media").value = String(stato.termMedia);
    $("c-term-scala").checked = stato.termScala;
    molecola.aggiorna({ rappresentazione: stato.rappresentazione, colore: stato.colore, idrogeni: stato.idrogeni, profondita: stato.profondita, etichette: stato.etichette, tema });
    legendaColori();
  }
  function collega() {
    $("c-replica").innerHTML = I.repliche.map((r) => `<option value="${r}">PR1 ${r} (${it(I.durata_ns, 0)} ns)</option>`).join("");
    $("c-replica").addEventListener("change", (e) => { stato.replica = e.target.value; caricaEMostra(); });
    $("c-passo").addEventListener("change", (e) => {
      stato.passo = Number(e.target.value);
      if (!R) return;
      const t = serie ? tempo(kDi(i)) : 0;
      const nuova = serieReplica(stato.passo);
      mostraSerie(nuova, Math.max(0, Math.min(nuova.indici.length - 1, Math.round(t / stato.passo) - 1)));
    });
    $("c-velocita").addEventListener("change", (e) => { stato.velocita = e.target.value; });
    $("c-ripeti").addEventListener("change", (e) => { stato.ripeti = e.target.checked; });
    const opzioniMolecola = () => { molecola.aggiorna({ rappresentazione: stato.rappresentazione, colore: stato.colore, idrogeni: stato.idrogeni, profondita: stato.profondita, etichette: stato.etichette, tema }); legendaColori(); };
    $("c-rappr").addEventListener("change", (e) => { stato.rappresentazione = e.target.value; opzioniMolecola(); });
    $("c-colore").addEventListener("change", (e) => { stato.colore = e.target.value; opzioniMolecola(); });
    $("c-idrogeni").addEventListener("change", (e) => { stato.idrogeni = e.target.checked; opzioniMolecola(); });
    $("c-profondita").addEventListener("change", (e) => { stato.profondita = e.target.checked; opzioniMolecola(); });
    $("c-etichette").addEventListener("change", (e) => { stato.etichette = e.target.checked; opzioniMolecola(); });
    $("c-centra").addEventListener("click", () => molecola.centra());
    $("c-residuo").addEventListener("change", async (e) => {
      stato.residuo = Number(e.target.value);
      preparaCumulate();
      await disegnaRama();
      vai(i, true);
    });
    $("c-scia").addEventListener("input", (e) => { stato.scia = Number(e.target.value); $("v-scia").textContent = stato.scia; vai(i); });
    $("c-regioni").addEventListener("change", async (e) => { stato.regioni = e.target.checked; await Promise.all([disegnaRama(), disegnaDmPiani()]); vai(i); });
    $("c-vista-g").addEventListener("change", (e) => { stato.vistaG = e.target.value; Plotly.purge("g-superficie"); disegnaEnergia(true); });
    $("c-riferimento").addEventListener("change", (e) => { stato.riferimento = e.target.checked; disegnaEnergia(true); });
    $("c-ev-residuo").addEventListener("change", (e) => { stato.evResiduo = e.target.value; elencaEventi(); });
    $("c-ev-verso").addEventListener("change", (e) => { stato.evVerso = e.target.value; elencaEventi(); });
    $("c-margine").addEventListener("change", (e) => { stato.margine = Number(e.target.value); });
    // strutture per energia libera
    $("c-fascia").addEventListener("change", (e) => { stato.fascia = Number(e.target.value); disegnaStati(); });
    $("c-quante").addEventListener("change", (e) => { stato.quante = e.target.value; disegnaStati(); });
    // diffusion map
    $("c-dm-colore").addEventListener("change", (e) => { stato.dmColore = e.target.value; disegnaDm(); });
    $("c-dm-sola").addEventListener("change", async (e) => { stato.dmSola = e.target.checked; disegnaDm(); await disegnaDmPiani(); vai(i); });
    $("c-dm-coord").options[1].textContent = NOME2 || "DC₂";
    $("c-dm-coord").addEventListener("change", async (e) => { stato.dmCoord = e.target.value; await disegnaDmPiani(); vai(i); });
    // termalizzazione
    document.querySelectorAll("[data-grandezza]").forEach((x) => x.addEventListener("change", async () => {
      const scelte = [...document.querySelectorAll("[data-grandezza]")].filter((y) => y.checked).map((y) => y.dataset.grandezza);
      if (!scelte.length) { x.checked = true; return; } // almeno una
      stato.grandezze = scelte;
      Plotly.purge("g-term");
      await disegnaTerm();
      vai(i);
    }));
    const termDiNuovo = async () => { await disegnaTerm(); vai(i); };
    $("c-term-prod").addEventListener("change", (e) => { stato.termProd = e.target.value; termDiNuovo(); });
    $("c-term-media").addEventListener("change", (e) => { stato.termMedia = Number(e.target.value); termDiNuovo(); });
    $("c-term-scala").addEventListener("change", (e) => { stato.termScala = e.target.checked; Plotly.purge("g-term"); termDiNuovo(); });
    // i riquadri «i»
    document.querySelectorAll("button.info").forEach((b) => b.addEventListener("click", () => {
      const box = $(b.getAttribute("aria-controls"));
      box.hidden = !box.hidden;
      b.setAttribute("aria-expanded", String(!box.hidden));
    }));
    $("c-isola").addEventListener("click", isola);
    $("c-eventi").addEventListener("dblclick", isola);
    $("c-torna").addEventListener("click", torna);
    $("c-ripristina").addEventListener("click", async () => {
      const replicaPrima = stato.replica;
      stato = predefinito();
      sincronizza();
      document.querySelectorAll("[data-pannello]").forEach((x) => { x.checked = true; $(x.dataset.pannello).hidden = false; });
      molecola.centra();
      if (replicaPrima !== stato.replica) await caricaEMostra(); else { elencaEventi(); await mostraSerie(serieReplica(stato.passo)); }
      disegnaStati();
    });
    document.querySelectorAll("[data-pannello]").forEach((x) => x.addEventListener("change", () => {
      $(x.dataset.pannello).hidden = !x.checked;
      if (x.checked) ridisegnaTutto();
    }));
    // barra
    $("b-play").addEventListener("click", () => (inPlay ? ferma() : play()));
    $("b-stop").addEventListener("click", () => { ferma(); vai(0, true); });
    $("b-indietro").addEventListener("click", () => { ferma(); vai(i - 1, true); });
    $("b-avanti").addEventListener("click", () => { ferma(); vai(i + 1, true); });
    $("b-fine").addEventListener("click", () => { ferma(); vai(serie.indici.length - 1, true); });
    $("b-frame").addEventListener("input", (e) => { if (inPlay) ferma(); vai(Number(e.target.value)); });
    $("b-frame").addEventListener("change", () => disegnaEnergia(true));
    // clic sulla linea del tempo: salta all'istante
    clic("g-tempo", (valore) => {
      let migliore = 0;
      serie.indici.forEach((k, j) => { if (Math.abs(tempo(k) - valore) < Math.abs(tempo(serie.indici[migliore]) - valore)) migliore = j; });
      ferma(); vai(migliore, true);
    });
    // clic su G(R_g): il frame con quel R_g più vicino nel tempo
    clic("g-rg", vaiARg);
    // clic sulla produzione nella termalizzazione: quell'istante della replica
    clic("g-term", vaiATempo, () => righeTerm().map((_, r) => assiTerm(r, 2).map((a, q) => (q ? "yaxis" : "xaxis") + a.slice(1))));
    // tasti
    document.addEventListener("keydown", (e) => {
      // con il fuoco su un comando, i tasti restano a lui (niente doppio passo)
      if (!serie || e.target.closest("select, input, textarea, button, summary")) return;
      if (e.key === " ") { e.preventDefault(); inPlay ? ferma() : play(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); ferma(); vai(i + 1, true); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); ferma(); vai(i - 1, true); }
      else if (e.key === "Home") { e.preventDefault(); ferma(); vai(0, true); }
      else if (e.key === "End") { e.preventDefault(); ferma(); vai(serie.indici.length - 1, true); }
    });
    $("tema").addEventListener("click", () => {
      impostaTema(tema === "scuro" ? "chiaro" : "scuro");
      $("tema").textContent = tema === "scuro" ? "Tema chiaro" : "Tema scuro";
      $("tema").setAttribute("aria-pressed", String(tema === "scuro"));
    });
    $("stampa").addEventListener("click", stampa);
    // stampa con Ctrl/Cmd+P: almeno il tema chiaro (i grafici in WebGL possono mancare sulla carta)
    const mq = window.matchMedia("print");
    if (mq.addEventListener) mq.addEventListener("change", (e) => (e.matches ? entraStampa() : esciStampa()));
    window.addEventListener("beforeprint", entraStampa);
    window.addEventListener("afterprint", esciStampa);
    // i grafici seguono la larghezza delle loro schede (non l'altezza, che cambia con i testi)
    let attesa = null, larghezza = 0;
    const centro = document.querySelector(".centro");
    new ResizeObserver(() => {
      if (centro.clientWidth === larghezza) return;
      larghezza = centro.clientWidth;
      clearTimeout(attesa);
      attesa = setTimeout(() => { if (serie) ridisegnaTutto(); }, 150);
    }).observe(centro);
  }
  const GRAFICI = ["g-rama", "g-tempo", "g-superficie", "g-rg", "g-dm", "g-dmpiani", "g-term"];
  // un clic (non un trascinamento) dentro uno dei due pannelli di un grafico: il valore sull'asse x
  // (un doppio clic, che in Plotly riporta lo zoom all'inizio, non fa saltare: il primo clic aspetta
  // 0,3 s e un secondo clic in quel tempo lo annulla)
  function clic(id, fn, aree = () => [["xaxis", "yaxis"], ["xaxis", "yaxis2"]]) {
    const gd = $(id);
    let giu = null, attesa = null;
    gd.addEventListener("pointerdown", (e) => { giu = [e.clientX, e.clientY]; }, true);
    gd.addEventListener("click", (e) => {
      if (!serie || !gd._fullLayout || (giu && Math.hypot(e.clientX - giu[0], e.clientY - giu[1]) > 4)) return;
      const b = gd.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      const fl = gd._fullLayout;
      const area = aree().find(([ax, ay]) => fl[ax] && fl[ay] && inArea(gd, ax, ay, x, y));
      if (!area) return;
      const a = fl[area[0]], valore = a.p2l(x - a._offset);
      if (attesa) { clearTimeout(attesa); attesa = null; return; }
      attesa = setTimeout(() => { attesa = null; fn(valore); }, 300);
    });
  }
  function vaiARg(rg) {
    const b = I.bordi.rg;
    let bin = -1;
    for (let q = 0; q < b.length - 1; q++) if (rg >= b[q] && rg < b[q + 1]) { bin = q; break; }
    const adesso = tempo(kDi(i));
    let migliore = -1;
    serie.indici.forEach((k, j) => {
      if (R.brg[k] === bin && (migliore < 0 || Math.abs(tempo(k) - adesso) < Math.abs(tempo(serie.indici[migliore]) - adesso))) migliore = j;
    });
    let nota;
    if (migliore >= 0) {
      nota = `Clic a R<sub>g</sub> = ${it(rg, 3)} nm: il frame più vicino nel tempo con R<sub>g</sub> da ${it(b[bin], 3)} a ${it(b[bin + 1], 3)} nm.`;
    } else {
      serie.indici.forEach((k, j) => { if (migliore < 0 || Math.abs(R.rg[k] - rg) < Math.abs(R.rg[serie.indici[migliore]] - rg)) migliore = j; });
      nota = `Clic a R<sub>g</sub> = ${it(rg, 3)} nm: nessun frame di questa serie in quel bin, il più vicino ha R<sub>g</sub> = ${it(R.rg[serie.indici[migliore]], 3)} nm.`;
    }
    ferma();
    vai(migliore, true);
    $("n-clic-rg").innerHTML = nota;
  }
  // un istante della replica (clic sulla produzione): il frame più vicino della replica intera
  async function vaiATempo(t) {
    const fuori = serie.evento || serie.attorno;
    const s = fuori ? serieReplica(stato.passo) : serie;
    let migliore = 0;
    s.indici.forEach((k, j) => { if (Math.abs(tempo(k) - t) < Math.abs(tempo(s.indici[migliore]) - t)) migliore = j; });
    ferma();
    if (fuori) await mostraSerie(s, migliore); else vai(migliore, true);
  }
  // un punto della diffusion map: il suo frame, nella sua replica
  function vaiAPunto(j) {
    const M = I.mappa;
    vaiAFrame(I.repliche[M.replica[j]], M.tempo[j] - 1, `il punto della mappa DC₁ = ${it(M.dc1[j], 2)}, ${NOME2} = ${it(M.dc2[j], 2)}`);
  }
  let clicDm = false;
  function collegaDm() {
    const gd = $("g-dm");
    if (clicDm || !gd.on) return;
    clicDm = true;
    let attesa = null; // come clic(): un doppio clic riporta lo zoom e non salta
    gd.on("plotly_click", (ev) => {
      const pt = ev.points && ev.points[0];
      if (!pt || pt.customdata === undefined) return;
      if (attesa) { clearTimeout(attesa); attesa = null; return; }
      attesa = setTimeout(() => { attesa = null; vaiAPunto(pt.customdata); }, 300);
    });
  }
  async function ridisegnaTutto() {
    if (!serie) return;
    await Promise.all([disegnaRama(), disegnaTempo(), disegnaDm(), disegnaDmPiani(), disegnaTerm()]);
    disegnaStati();
    await vai(i, true);
    // dopo un cambio di larghezza: i grafici prendono la misura della scheda, poi i canvas sopra
    await Promise.all(GRAFICI.filter((id) => visibile(id) && $(id)._fullLayout).map((id) => Plotly.Plots.resize(id)));
    await vai(i, true);
  }
  function impostaTema(nuovo) {
    tema = nuovo;
    document.documentElement.dataset.tema = tema;
    molecola.aggiorna({ tema });
    legendaColori();
    return ridisegnaTutto();
  }

  // ------------------------------------------------------------------ stampa
  // Per la stampa ogni grafico diventa un'immagine (Plotly.toImage) con sopra il suo canvas (scia,
  // punto, cursori), nel tema chiaro: i grafici in WebGL non sempre arrivano sulla carta.
  let temaSalvato = null;
  function entraStampa() {
    if (temaSalvato !== null) return;
    temaSalvato = tema;
    if (tema !== "chiaro") impostaTema("chiaro");
  }
  function esciStampa() {
    document.body.classList.remove("stampa-immagini");
    document.querySelectorAll("img.per-stampa").forEach((x) => x.remove());
    if (temaSalvato === null) return;
    const scelto = temaSalvato;
    temaSalvato = null;
    if (scelto !== tema) impostaTema(scelto);
  }
  function immagine(url) {
    return new Promise((ok, ko) => { const x = new Image(); x.onload = () => ok(x); x.onerror = ko; x.src = url; });
  }
  async function stampa() {
    ferma();
    entraStampa();
    await ridisegnaTutto();
    document.querySelectorAll("img.per-stampa").forEach((x) => x.remove());
    for (const id of GRAFICI) {
      const gd = $(id);
      if (!visibile(id) || !gd._fullLayout) continue;
      const w = gd._fullLayout.width, h = gd._fullLayout.height;
      const foto = await immagine(await Plotly.toImage(gd, { format: "png", width: w, height: h, scale: 2 }));
      const c = document.createElement("canvas");
      c.width = 2 * w; c.height = 2 * h;
      const ctx = c.getContext("2d");
      ctx.drawImage(foto, 0, 0, 2 * w, 2 * h);
      const sopra = sovrapposte[id];
      if (sopra && sopra.width) ctx.drawImage(sopra, 0, 0, 2 * parseFloat(sopra.style.width), 2 * parseFloat(sopra.style.height));
      const img = document.createElement("img");
      img.className = "per-stampa"; img.alt = ""; img.src = c.toDataURL("image/png");
      img.style.aspectRatio = `${w} / ${h}`;
      gd.parentElement.appendChild(img);
    }
    document.body.classList.add("stampa-immagini");
    window.print();
  }

  function piede() {
    $("v-kt").textContent = it(I.kT, 2);
    const c = I.controlli;
    const righe = I.repliche.map((r) => `${r}: ${it(c[r].frame)} frame, ${it(c[r].eventi)} eventi, errore coordinate ${it(c[r].errore_coordinate_nm * 1000, 2)} pm`).join("; ");
    if (PUBBLICO) {
      $("piede").innerHTML = `Quattro repliche valide di PR1 (${righe}). Regioni: ${I.regioni.fonte}. Grafici con plotly.js ${I.plotly.js}; vista 3D su canvas. Nessuna risorsa esterna.`;
      return;
    }
    $("piede").innerHTML = `Dati da <code>${I.prodotto_da}</code> (traiettorie di PR1, ${I.mappa ? `mappa <code>${I.mappa.fonte}</code>` : "senza mappa"}): ${righe}. ` +
      `G dal vivo controllata contro <code>analisi.esplora.pmf_fino_a</code>. Regioni: ${I.regioni.fonte}. Grafici con plotly.js ${I.plotly.js} locale; vista 3D su canvas. Nessuna risorsa esterna.`;
  }

  // ------------------------------------------------------------------ avvio
  window.CR = {
    stato: () => JSON.parse(JSON.stringify(stato)),
    frame: () => i,
    serie: () => (serie ? { n: serie.indici.length, k: Array.from(serie.indici.slice(0, 5)), evento: serie.evento ? serie.evento.k : null,
      attorno: serie.attorno ? serie.attorno.k : null } : null),
    k: () => (serie ? kDi(i) : null),
    replica: () => R,
    vai: (j) => vai(j, true),
    etichette: () => molecola.etichetteDisegnate.map((e) => ({ ...e })),
    statoAttuale: () => codiceAttuale,
    medianeDm: () => medianeDm(),
    coordStato: (c) => { const j = perCodice.get(c), m = I.topologia.atomi.length * 3; return Array.from(coordStati.subarray(j * m, (j + 1) * m)); },
    pronto: false,
  };
  async function preparaStati() {
    const q = await scompatta(S.coord);
    coordStati = Float32Array.from(q, (v) => v * S.coord.risoluzione_nm);
  }
  costruisciGuida();
  costruisciFasi();
  riempiInfo();
  collega();
  const ancora = leggiAncora();
  if (ancora) stato.replica = ancora.nome; // si carica subito la replica giusta
  sincronizza();
  piede();
  Promise.all([preparaStati(), preparaAngoliDm(), caricaEMostra()]).then(async () => {
    disegnaStati();
    await disegnaDmPiani();
    collegaDmPiani();
    if (ancora) await vaiAFrame(ancora.nome, ancora.t - 1, ancora.etichetta);
    else vai(i, true);
    window.CR.pronto = true;
  });
  window.addEventListener("hashchange", () => {
    const a = leggiAncora();
    if (a && window.CR.pronto) vaiAFrame(a.nome, a.t - 1, a.etichetta);
  });
})();
