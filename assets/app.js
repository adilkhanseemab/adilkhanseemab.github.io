/* Public pages: the home page and one page per book. Everything shown comes from books.json. */
(function () {
  "use strict";

  // Small element builder. Text is always inserted as text, never as HTML.
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false || v === "") continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid || kid === 0) n.append(kid);
    return n;
  }

  const isUrdu = (s) => /[\u0600-\u06FF]/.test(s || "");
  const textAttrs = (s, cls) => isUrdu(s)
    ? { class: ((cls || "") + " ur").trim(), lang: "ur", dir: "rtl" }
    : { class: cls || null };

  // Black or cream lettering, whichever reads better on the cover colour.
  function onTone(hex) {
    const c = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    return lum > 0.18 ? "#14181f" : "#fff8ea";
  }
  function paint(node, book) {
    const tone = /^#[0-9a-f]{6}$/i.test(book.tone || "") ? book.tone : "#17202e";
    node.style.setProperty("--tone", tone);
    node.style.setProperty("--on", onTone(tone));
    return node;
  }
  function cover(book, alt) {
    if (book.cover) return el("img", { class: "cover", src: book.cover, alt: alt, width: 600, height: 900 });
    const a = textAttrs(book.title, "cover made");
    return paint(el("div", { ...a, "aria-hidden": alt ? null : "true" }, book.title), book);
  }
  const page = (book) => "books/" + encodeURIComponent(book.id) + "/";
  const metaLine = (book) => [book.kind, book.language, book.year].filter(Boolean).join(", ");
  const webLink = (u) => (/^https?:\/\//i.test(u || "") ? u : null);

  function room(book, isPage) {
    const urdu = isUrdu(book.title);
    const heading = el(isPage ? "h1" : "h2", textAttrs(book.title, urdu ? "big" : ""), book.title);
    const words = (book.description || "").trim();
    const short = !isPage && words.length > 320 ? words.slice(0, 300).replace(/\s+\S*$/, "") + "…" : words;
    const readLabel = book.sample ? "Read a sample" : "Read the book";
    const acts = el("div", { class: "actions" });
    if (book.file) {
      const epub = /\.epub$/i.test(book.file);
      if (!epub) acts.append(el("a", { class: "btn main", href: book.file, target: "_blank", rel: "noopener" }, readLabel));
      if (isPage || epub) acts.append(el("a", { class: "btn" + (epub ? " main" : ""), href: book.file, download: book.id + (epub ? ".epub" : ".pdf") },
        (book.sample ? "Download the sample" : "Download") + (book.size ? " (" + book.size + ")" : "")));
    }
    if (webLink(book.buy)) acts.append(el("a", { class: "btn", href: book.buy, target: "_blank", rel: "noopener" }, "Buy a copy"));
    if (!isPage) acts.append(el("a", { class: "btn", href: page(book) }, "About this book"));
    else {
      const share = el("button", { class: "btn", type: "button" }, "Share");
      share.addEventListener("click", async () => {
        const url = new URL(page(book), document.baseURI).href;
        try {
          if (navigator.share) await navigator.share({ title: book.title, url });
          else { await navigator.clipboard.writeText(url); share.textContent = "Link copied"; }
        } catch (e) {
          if (e.name !== "AbortError") window.prompt("Copy this link", url);
        }
      });
      acts.append(share);
    }
    return paint(el("section", { class: "room" },
      el("div", { class: "wrap" },
        el("div", { class: "room-text", dir: urdu ? "rtl" : null },
          heading,
          book.subtitle && el("p", textAttrs(book.subtitle, "sub"), book.subtitle),
          book.author && el("p", textAttrs(book.author, "meta"), book.author),
          el("p", { class: "meta" }, metaLine(book)),
          short && el("p", textAttrs(short, "blurb"), short),
          !book.file && isPage && el("p", { class: "meta" }, "This book is not available to read online yet."),
          acts),
        el("div", { class: "cover-box" }, cover(book, "Cover of " + book.title)))), book);
  }

  function shelf(books, title) {
    const list = el("ul", { class: "grid" });
    const draw = (lang) => list.replaceChildren(...books.filter((b) => !lang || b.language === lang).map((b) =>
      el("li", {}, el("a", { href: page(b) },
        cover(b, ""),
        el("h3", textAttrs(b.title), b.title),
        el("p", { class: "small" }, [b.kind, b.year].filter(Boolean).join(", "))))));
    draw("");
    const langs = [...new Set(books.map((b) => b.language).filter(Boolean))];
    const filters = el("div", { class: "filters", role: "group", "aria-label": "Show books by language" });
    if (langs.length > 1 && books.length > 3) {
      for (const l of ["", ...langs]) {
        filters.append(el("button", { type: "button", "aria-pressed": l === "" ? "true" : "false", onclick: (e) => {
          for (const b of filters.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
          draw(l);
        } }, l || "All"));
      }
    }
    return el("section", { class: "shelf wrap", id: "books" }, el("div", { class: "shelf-head" }, el("h2", {}, title), filters), list);
  }

  // English stands on the left and Urdu on the right. A blank line starts a new paragraph.
  function about(text) {
    const paras = text.trim().split(/\n\s*\n/);
    const side = (urdu, title) => {
      const mine = paras.filter((t) => isUrdu(t) === urdu);
      return mine.length > 0 && el("div", textAttrs(mine[0], "side"),
        el("h2", {}, title), mine.map((t) => el("p", {}, t)));
    };
    return el("section", { class: "about", id: "about" }, el("div", { class: "wrap sides" },
      side(false, "About the author"), side(true, "تعارفِ مصنف")));
  }

  function frame(site) {
    document.getElementById("top").replaceChildren(el("div", { class: "top wrap" },
      el("a", { class: "brand", href: "./" }, site.name),
      el("nav", { "aria-label": "Main" },
        el("a", { href: "./#books" }, "Books"),
        site.about && el("a", { href: "./#about" }, "About"),
        site.email && el("a", { href: "mailto:" + site.email }, "Contact")),
      site.nameUrdu && el("span", { class: "brand-ur ur", lang: "ur", dir: "rtl" }, site.nameUrdu)));
    document.getElementById("foot").replaceChildren(el("div", { class: "foot wrap" },
      el("span", {}, "© " + new Date().getFullYear() + " " + site.name + ". All rights reserved."),
      el("a", { href: "admin.html" }, "Author sign in")));
  }

  window.BookSite = { el, isUrdu, textAttrs, cover, paint, page };
  const kind = document.body.dataset.page;
  if (!kind) return;

  const main = document.getElementById("main");
  fetch("books.json", { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(({ site, books }) => {
      frame(site);
      if (kind === "book") {
        const book = books.find((b) => b.id === document.body.dataset.id);
        if (!book) {
          main.replaceChildren(el("div", { class: "wrap note" }, el("h1", {}, "This book is no longer here"),
            el("p", {}, el("a", { href: "./#books" }, "See all books"))));
          return;
        }
        document.title = book.title + ", " + (book.author || site.name);
        const others = books.filter((b) => b !== book);
        main.replaceChildren(room(book, true), ...(others.length ? [shelf(others, "More books")] : []));
        return;
      }
      document.title = site.name + ", books";
      const parts = [];
      if (books.length) {
        parts.push(room(books.find((b) => b.featured) || books[0], false), shelf(books, "Books"));
      } else {
        parts.push(el("section", { class: "empty", id: "books" }, el("div", { class: "wrap" },
          el("h1", {}, site.name), el("p", {}, site.tagline), el("p", {}, "The first book will appear here soon."))));
      }
      if (site.about) parts.push(about(site.about));
      main.replaceChildren(...parts);
      if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    })
    .catch(() => main.replaceChildren(el("p", { class: "wrap note" },
      "The books could not be loaded. Please check your connection and refresh the page.")));
})();
