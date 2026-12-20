/* Indice della pagina dell'analisi: segna la sezione che si sta leggendo e, sugli schermi stretti,
   parte chiuso e si richiude dopo un clic. Senza JavaScript l'indice resta aperto e funziona. */
(() => {
  "use strict";
  const indice = document.getElementById("indice");
  if (!indice) return;
  const contenitore = indice.closest(".indice");
  const stretto = window.matchMedia("(max-width: 900px)");
  if (stretto.matches) indice.open = false;

  indice.addEventListener("click", (e) => {
    if (e.target.closest("a") && stretto.matches) indice.open = false;
  });
  const su = document.querySelector(".su");
  if (su) su.addEventListener("click", () => { indice.open = true; });

  const voci = new Map();
  for (const a of indice.querySelectorAll('a[href^="#"]')) voci.set(a.getAttribute("href").slice(1), a);
  const titoli = Array.from(document.querySelectorAll(".testo h2[id], .testo h3[id]"));
  let attuale = null;

  function segna(id) {
    if (id === attuale) return;
    if (attuale && voci.has(attuale)) voci.get(attuale).removeAttribute("aria-current");
    attuale = id;
    const a = id && voci.get(id);
    if (!a) return;
    a.setAttribute("aria-current", "true");
    // la voce resta in vista nella colonna dell'indice, senza muovere la pagina
    if (!stretto.matches && contenitore) {
      const r = a.getBoundingClientRect();
      const c = contenitore.getBoundingClientRect();
      if (r.top < c.top || r.bottom > c.bottom) contenitore.scrollTop += r.top - c.top - c.height / 3;
    }
  }

  function aggiorna() {
    const soglia = window.innerHeight * 0.25;
    let id = null;
    for (const h of titoli) {
      if (h.getBoundingClientRect().top <= soglia) id = h.id;
      else break;
    }
    segna(id);
  }

  let inAttesa = false;
  window.addEventListener("scroll", () => {
    if (inAttesa) return;
    inAttesa = true;
    requestAnimationFrame(() => { inAttesa = false; aggiorna(); });
  }, { passive: true });
  window.addEventListener("resize", aggiorna);
  aggiorna();
})();
