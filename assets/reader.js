/* The online reader. It draws the pages of a book's PDF, keeps the reader's place on their own device,
   and turns Urdu books from right to left. PDF.js (Mozilla) does the drawing. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
  const LIB = "sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==";
  const WORKER = "sha512-BbrZ76UNZq5BhH7LL7pn9A4TKQpQeNCHOo65/akfelcIBbcVvYWOFQKPXIrykE3qZxYjmDX573oa4Ywsc7rpTw==";
  const LIGHTS = [["paper", "White"], ["cream", "Cream"], ["night", "Night"]];
  const ZOOMS = [1, 1.25, 1.5, 1.8, 2.2, 2.8];
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private window */ } }
  };
  const ask = new URLSearchParams(location.search);
  const id = ask.get("book") || "";
  const PLACE = "reading:" + id;

  let pdf, total = 0, page = 1, zoom = 0, rtl = false, ratio = 1.5, turn = 0;
  const drawn = new Map(); // "page@width" to a finished canvas

  function stop(text, book) {
    const n = $("note");
    n.hidden = false; n.textContent = text + " ";
    const a = document.createElement("a");
    if (book && book.file) { a.href = book.file; a.textContent = "Open the PDF instead"; }
    else { a.href = "./#books"; a.textContent = "See all books"; }
    n.append(a);
  }
  function toast(text) {
    $("toast").textContent = text; $("toast").hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { $("toast").hidden = true; }, 3500);
  }
  const library = () => new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = PDFJS + "pdf.min.js"; s.integrity = LIB; s.crossOrigin = "anonymous";
    s.onload = ok; s.onerror = no;
    document.head.append(s);
  });

  /* ---------- which pages are open ---------- */
  const double = () => zoom === 0 && $("stage").clientWidth >= 860 && $("stage").clientWidth > $("stage").clientHeight * 1.15;
  function open(p) {
    if (!double() || p === 1) return [p];
    const a = p - (p % 2);
    return a + 1 <= total ? [a, a + 1] : [a];
  }
  const next = () => { const o = open(page); go(o[o.length - 1] + 1); };
  const back = () => { const a = open(page)[0]; go(a - 1 < 1 ? 1 : open(a - 1)[0]); };

  function pageWidth(count) {
    const s = $("stage"), room = s.clientWidth - 24, high = s.clientHeight - 24;
    return Math.max(180, Math.floor(Math.min(room / count, high / ratio) * ZOOMS[zoom]));
  }
  // On a phone the page fills the width, and longer pages scroll.
  function fitWidth(count) {
    const s = $("stage");
    return s.clientWidth < 600 ? Math.floor((s.clientWidth - 12) * ZOOMS[zoom]) : pageWidth(count);
  }

  function draw(n, width) {
    const key = n + "@" + width;
    if (drawn.has(key)) { const c = drawn.get(key); drawn.delete(key); drawn.set(key, c); return c; }
    const job = (async () => {
      const p = await pdf.getPage(n);
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const base = p.getViewport({ scale: 1 });
      const view = p.getViewport({ scale: (width / base.width) * dpr });
      const c = document.createElement("canvas");
      c.width = Math.round(view.width); c.height = Math.round(view.height);
      c.style.width = width + "px";
      c.setAttribute("role", "img"); c.setAttribute("aria-label", "Page " + n);
      if (n === 1) c.className = "r-cover";
      await p.render({ canvasContext: c.getContext("2d", { alpha: false }), viewport: view }).promise;
      return c;
    })();
    drawn.set(key, job);
    job.catch(() => drawn.delete(key));
    while (drawn.size > 8) drawn.delete(drawn.keys().next().value);
    return job;
  }

  async function show(way) {
    const mine = ++turn, pages = open(page), width = fitWidth(pages.length);
    const canvases = await Promise.all(pages.map((n) => draw(n, width)));
    if (mine !== turn) return;
    const s = $("spread");
    s.replaceChildren(...canvases);
    s.classList.toggle("pair", canvases.length === 2);
    s.classList.remove("from-left", "from-right");
    if (way) { void s.offsetWidth; s.classList.add((way > 0) !== rtl ? "from-right" : "from-left"); $("stage").scrollTop = 0; }
    $("slider").value = page;
    const text = (pages.length === 2 ? "Pages " + pages[0] + " and " + pages[1] : "Page " + page) + " of " + total;
    $("where").textContent = text; $("slider").setAttribute("aria-valuetext", text);
    const first = pages[0] === 1, last = pages[pages.length - 1] === total;
    $(rtl ? "right" : "left").disabled = first; $(rtl ? "left" : "right").disabled = last;
    let here = null;
    for (const b of document.querySelectorAll("#chapterList button")) { b.removeAttribute("aria-current"); if (+b.dataset.page <= pages[pages.length - 1]) here = b; }
    if (here) here.setAttribute("aria-current", "true");
    // Get the neighbours ready so the next turn is instant.
    const ahead = pages[pages.length - 1] + 1;
    if (ahead <= total) open(ahead).forEach((n) => draw(n, width).catch(() => {}));
  }
  function go(p, quiet) {
    p = Math.min(total, Math.max(1, Math.round(p) || 1));
    const way = Math.sign(p - page);
    if (!way && !quiet) return;
    page = p;
    store.set(PLACE, String(page));
    show(way).catch(() => stop("This page could not be drawn.", null));
  }

  /* ---------- controls ---------- */
  function setLight(name) {
    const l = LIGHTS.find((x) => x[0] === name) || LIGHTS[0];
    document.body.dataset.light = l[0];
    $("light").textContent = l[1]; $("light").setAttribute("aria-label", "Page colour: " + l[1].toLowerCase());
    store.set("reading-light", l[0]);
  }
  function setZoom(z) {
    zoom = Math.min(ZOOMS.length - 1, Math.max(0, z));
    $("smaller").disabled = zoom === 0; $("bigger").disabled = zoom === ZOOMS.length - 1;
    if (pdf) show(0);
  }
  function chapters(open) {
    $("chapters").hidden = !open; $("chaptersBtn").setAttribute("aria-expanded", String(open));
    if (open) ($("chapterList").querySelector("[aria-current]") || $("chapterList").querySelector("button")).focus();
  }
  function wire() {
    $("spread").dir = rtl ? "rtl" : "ltr";
    const l = $("left"), r = $("right");
    l.textContent = rtl ? "Next" : "Previous"; r.textContent = rtl ? "Previous" : "Next";
    l.onclick = rtl ? next : back; r.onclick = rtl ? back : next;
    $("slider").max = total; $("slider").dir = rtl ? "rtl" : "ltr";
    $("slider").addEventListener("input", () => { $("where").textContent = "Page " + $("slider").value + " of " + total; });
    $("slider").addEventListener("change", () => go(+$("slider").value));
    $("chaptersBtn").onclick = () => chapters($("chapters").hidden);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !$("chapters").hidden) { chapters(false); $("chaptersBtn").focus(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || e.target === $("slider") || !$("chapters").hidden) return;
      const k = { ArrowRight: rtl ? back : next, ArrowLeft: rtl ? next : back, PageDown: next, PageUp: back,
        Home: () => go(1), End: () => go(total), "+": () => setZoom(zoom + 1), "=": () => setZoom(zoom + 1), "-": () => setZoom(zoom - 1) }[e.key];
      if (k) { e.preventDefault(); k(); }
    });
    // A tap on the outer third of the screen turns the page, and so does a swipe.
    const s = $("stage");
    s.addEventListener("click", (e) => {
      if (!$("chapters").hidden) return chapters(false);
      if (zoom || swiped) return;
      const box = s.getBoundingClientRect(), x = (e.clientX - box.left) / box.width;
      if (x < 0.33) (rtl ? next : back)(); else if (x > 0.67) (rtl ? back : next)();
    });
    let from = null, swiped = false;
    s.addEventListener("touchstart", (e) => { swiped = false; from = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
    s.addEventListener("touchend", (e) => {
      if (!from || zoom) return;
      const dx = e.changedTouches[0].clientX - from[0], dy = e.changedTouches[0].clientY - from[1];
      from = null;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      swiped = true; setTimeout(() => { swiped = false; }, 400);
      ((dx < 0) !== rtl ? next : back)();
    });
    let wait;
    new ResizeObserver(() => { clearTimeout(wait); wait = setTimeout(() => show(0), 150); }).observe(s);
  }
  $("light").onclick = () => setLight(LIGHTS[(LIGHTS.findIndex((x) => x[0] === document.body.dataset.light) + 1) % LIGHTS.length][0]);
  $("smaller").onclick = () => setZoom(zoom - 1);
  $("bigger").onclick = () => setZoom(zoom + 1);
  $("full").hidden = !document.documentElement.requestFullscreen;
  $("full").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  document.addEventListener("fullscreenchange", () => { $("full").textContent = document.fullscreenElement ? "Leave full screen" : "Full screen"; });
  setLight(store.get("reading-light")); setZoom(0);

  /* ---------- open the book ---------- */
  (async () => {
    let book;
    try {
      const { books } = await fetch("books.json", { cache: "no-cache" }).then((r) => r.json());
      book = books.find((b) => b.id === id);
      if (!book || !/\.pdf$/i.test(book.file || "")) return stop("This book cannot be read online here.", book);
      document.title = "Read " + book.title + ", " + (book.author || "Adil Seemab");
      const t = $("title");
      t.textContent = book.title;
      rtl = book.language === "Urdu" || /[\u0600-\u06FF]/.test(book.title);
      if (/[\u0600-\u06FF]/.test(book.title)) { t.lang = "ur"; t.dir = "rtl"; t.classList.add("ur"); }
      $("back").href = "books/" + encodeURIComponent(id) + "/";
      const d = $("download");
      d.href = book.file; d.download = id + ".pdf"; d.hidden = false;
      const [, code, lists] = await Promise.all([
        library(),
        fetch(PDFJS + "pdf.worker.min.js", { integrity: WORKER }).then((r) => r.blob()),
        fetch("chapters.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => ({}))
      ]);
      const js = window.pdfjsLib;
      js.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      const task = js.getDocument({ url: new URL(book.file, location.href).href, isEvalSupported: false });
      task.onProgress = (p) => { if (p.total && !pdf) $("note").textContent = "Opening the book, " + Math.min(99, Math.round(100 * p.loaded / p.total)) + "%."; };
      pdf = await task.promise;
      total = pdf.numPages;
      const v = (await pdf.getPage(Math.min(3, total))).getViewport({ scale: 1 });
      ratio = v.height / v.width;
      const list = lists[book.file] || [];
      for (const [name, at] of list) {
        const li = document.createElement("li"), b = document.createElement("button");
        b.type = "button"; b.dataset.page = at; b.textContent = name;
        b.onclick = () => { chapters(false); go(at); $("stage").focus(); };
        li.append(b); $("chapterList").append(li);
      }
      if (rtl && list.length) { $("chapterList").dir = "rtl"; $("chapterList").lang = "ur"; $("chapterList").classList.add("ur"); }
      $("chaptersBtn").hidden = !list.length;
      $("controls").hidden = false; $("note").hidden = true;
      wire();
      const kept = +store.get(PLACE) || 0, asked = +ask.get("page") || 0;
      go(asked || kept || 1, true);
      if (!asked && kept > 1 && kept <= total) toast("You are back at page " + kept + ".");
    } catch (e) { stop("The book could not be opened here.", book); }
  })();
})();
