/* Research Articles page: search and subject buttons. The list itself is already in the page. */
(function () {
  "use strict";
  const papers = [...document.querySelectorAll(".paper")];
  const buttons = [...document.querySelectorAll(".finder .filters button")];
  const find = document.getElementById("find"), count = document.getElementById("count");
  const plain = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").toLowerCase();
  const words = new Map(papers.map((p) => [p, plain(p.textContent)]));
  let theme = "";

  function draw() {
    const asked = plain(find.value).split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const p of papers) {
      const ok = (!theme || p.dataset.theme === theme) && asked.every((w) => words.get(p).includes(w));
      p.hidden = !ok;
      if (ok) shown++;
    }
    document.querySelectorAll(".year").forEach((y) => { y.hidden = !y.querySelector(".paper:not([hidden])"); });
    count.textContent = shown === papers.length ? ""
      : shown ? shown + (shown === 1 ? " article" : " articles") : "No article matches. Try fewer words, or choose All subjects.";
  }
  function pick(t) {
    theme = buttons.some((b) => b.dataset.theme === t) ? t : "";
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.theme === theme));
    draw();
  }
  for (const b of buttons) b.addEventListener("click", () => {
    pick(b.dataset.theme);
    history.replaceState(null, "", theme ? "#" + theme : location.pathname + location.search);
  });
  find.addEventListener("input", draw);
  window.addEventListener("hashchange", () => pick(location.hash.slice(1)));
  pick(location.hash.slice(1));
})();
