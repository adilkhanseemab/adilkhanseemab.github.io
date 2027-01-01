/* Author page. Saves books straight into the GitHub repository that hosts the website.
   Every save is one commit, so the site never shows a half-uploaded book.
   On your own computer the same requests go to "preview.py", which writes to this folder. */
(function () {
  "use strict";
  const { el, isUrdu, textAttrs, cover } = window.BookSite;
  const $ = (id) => document.getElementById(id);
  const LOCAL = ["127.0.0.1", "localhost"].includes(location.hostname);
  const API = LOCAL ? location.origin + "/_api" : "https://api.github.com";
  const MAX = 25 * 1024 * 1024;
  const KEY = "book-site-login";

  let login = null;   // { owner, repo, token }
  let branch = "main";
  let data = { site: {}, books: [] };
  let editing = null; // id of the book being edited
  let coverWork = null; // { base64, tone } once a cover is chosen
  let busy = false;

  /* ---------- talking to GitHub ---------- */
  function api(method, path, body, onProgress) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open(method, API + "/repos/" + encodeURIComponent(login.owner) + "/" + encodeURIComponent(login.repo) + path);
      x.setRequestHeader("Accept", "application/vnd.github+json");
      if (login.token) x.setRequestHeader("Authorization", "Bearer " + login.token);
      if (body) x.setRequestHeader("Content-Type", "application/json");
      if (onProgress) x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      x.onload = () => {
        let out = null;
        try { out = JSON.parse(x.responseText); } catch (e) { /* empty reply */ }
        if (x.status >= 200 && x.status < 300) return resolve(out);
        const why = {
          401: "GitHub did not accept the access key. It may be mistyped or expired.",
          403: "This access key is not allowed to change the website. It needs Contents set to Read and write.",
          404: "The website repository was not found. Check the names, and that the key was given access to it.",
          409: "The website changed while you were saving. Please press the button again.",
          413: "This file is too large for GitHub. Try a smaller PDF.",
          422: "GitHub could not save this. Please press the button again."
        }[x.status];
        const err = new Error(why || "GitHub had a problem (code " + x.status + "). Please try again in a minute.");
        err.status = x.status;
        reject(err);
      };
      x.onerror = () => reject(new Error("The connection failed. Nothing was changed. Check your internet and try again."));
      x.send(body ? JSON.stringify(body) : null);
    });
  }
  const fromBase64 = (b) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

  async function latest() {
    const ref = await api("GET", "/git/ref/heads/" + encodeURIComponent(branch) + "?t=" + Date.now());
    const sha = ref.object.sha;
    const file = await api("GET", "/contents/books.json?ref=" + sha);
    return { sha, data: JSON.parse(fromBase64(file.content)) };
  }

  // change(data) edits the newest books.json. uploads: [{path, base64}]. It returns the paths to delete.
  async function save(message, uploads, change) {
    const blobs = [];
    const total = uploads.reduce((n, u) => n + u.base64.length, 0) || 1;
    let sent = 0;
    for (const u of uploads) {
      const b = await api("POST", "/git/blobs", { content: u.base64, encoding: "base64" },
        (p) => progress(((sent + p * u.base64.length) / total) * 90));
      sent += u.base64.length;
      blobs.push({ path: u.path, mode: "100644", type: "blob", sha: b.sha });
    }
    const now = await latest();
    const remove = change(now.data) || [];
    const tree = [
      ...blobs,
      ...remove.map((path) => ({ path, mode: "100644", type: "blob", sha: null })),
      { path: "books.json", mode: "100644", type: "blob", content: JSON.stringify(now.data, null, 2) + "\n" },
      ...now.data.books.map((b) => ({ path: "books/" + b.id + "/index.html", mode: "100644", type: "blob", content: bookPage(b, now.data.site) }))
    ];
    const parent = await api("GET", "/git/commits/" + now.sha);
    const made = await api("POST", "/git/trees", { base_tree: parent.tree.sha, tree });
    const who = { name: now.data.site.name || login.owner, email: login.owner + "@users.noreply.github.com" };
    const commit = await api("POST", "/git/commits", { message, tree: made.sha, parents: [now.sha], author: who });
    await api("PATCH", "/git/refs/heads/" + encodeURIComponent(branch), { sha: commit.sha });
    data = now.data;
    progress(100);
  }

  /* A real page for each book, so WhatsApp and Facebook show its cover and title. */
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  function bookPage(b, site) {
    const home = new URL(".", location.href).href;
    const name = esc(b.title) + ", " + esc(b.author || site.name);
    const words = esc((b.description || b.subtitle || "").replace(/\s+/g, " ").slice(0, 200));
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base href="../../">
<title>${name}</title>
<meta name="description" content="${words}">
<meta property="og:type" content="book">
<meta property="og:title" content="${name}">
<meta property="og:description" content="${words}">
<meta property="og:url" content="${esc(home + "books/" + b.id + "/")}">
${b.cover ? `<meta property="og:image" content="${esc(home + b.cover)}">\n` : ""}<link rel="icon" href="assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Alegreya+Sans:wght@400;500;700&amp;family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&amp;family=Noto+Nastaliq+Urdu:wght@400;600&amp;display=swap">
<link rel="stylesheet" href="assets/style.css">
</head>
<body data-page="book" data-id="${esc(b.id)}">
<header id="top"></header>
<main id="main"><noscript><div class="wrap note"><h1>${esc(b.title)}</h1><p>${esc(b.description)}</p></div></noscript></main>
<footer id="foot"></footer>
<script src="assets/app.js"></script>
</body>
</html>
`;
  }

  /* ---------- files ---------- */
  const readBase64 = (blob) => new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.split(",")[1]);
    r.onerror = () => no(new Error("That file could not be read. Close it in other programs and choose it again."));
    r.readAsDataURL(blob);
  });

  async function prepareCover(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode().catch(() => { throw new Error("That cover picture could not be opened. Use a JPG or PNG."); });
      const w = Math.min(900, img.naturalWidth), h = Math.round(w * img.naturalHeight / img.naturalWidth);
      const c = el("canvas", { width: w, height: h });
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
      g.drawImage(img, 0, 0, w, h);
      // The room colour is the average of a thin strip along the top edge of the cover.
      const px = g.getImageData(0, 0, w, Math.max(1, Math.round(h * 0.04))).data;
      const sum = [0, 0, 0];
      for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += px[i + k];
      const tone = "#" + sum.map((s) => Math.round(s / (px.length / 4)).toString(16).padStart(2, "0")).join("");
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
      return { base64: await readBase64(blob), tone, blob };
    } finally { URL.revokeObjectURL(url); }
  }

  async function checkBook(file) {
    const ext = (file.name.match(/\.(pdf|epub)$/i) || [])[1];
    if (!ext) throw new Error("The book must be a PDF or EPUB. In Word, use File, Save As, and choose PDF.");
    if (file.size > MAX) throw new Error("This file is " + size(file.size) + ". The limit is 25 MB. In Word, save the PDF again with Minimum size.");
    const head = new TextDecoder("latin1").decode(await file.slice(0, 1024).arrayBuffer());
    if (ext.toLowerCase() === "pdf" ? !head.includes("%PDF-") : !head.startsWith("PK")) throw new Error("This file seems to be damaged or is not really a " + ext.toUpperCase() + ".");
    return ext.toLowerCase();
  }
  const size = (n) => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1048576).toFixed(1) + " MB");
  const slug = (s) => (s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");

  /* ---------- screen ---------- */
  function say(text, kind, id) { const s = $(id || "status"); s.textContent = text; s.className = "status " + (kind || ""); }
  function progress(p) { $("bar").hidden = false; $("bar").value = p; }
  function setBusy(on) {
    busy = on;
    document.querySelectorAll("#desk button").forEach((b) => { b.disabled = on; });
    if (!on) $("bar").hidden = true;
  }
  const DONE = LOCAL ? "Saved in the website folder." : "Saved. It will be visible to everyone in about two minutes.";

  function showList() {
    $("list").replaceChildren(...(data.books.length ? data.books.map((b) => el("li", {},
      cover(b, ""),
      el("span", { class: "name" }, el("a", { ...textAttrs(b.title), href: "books/" + b.id + "/" }, b.title)),
      el("button", { class: "btn", type: "button", "aria-label": "Edit " + b.title, onclick: () => startEdit(b) }, "Edit"),
      el("button", { class: "btn danger", type: "button", "aria-label": "Remove " + b.title, onclick: () => remove(b) }, "Remove")
    )) : [el("li", {}, "No books yet. Add your first one above.")]));
  }
  function showSite() {
    for (const [id, k] of [["sName", "name"], ["sNameUrdu", "nameUrdu"], ["sTagline", "tagline"], ["sAbout", "about"], ["sEmail", "email"], ["sWorkEmail", "workEmail"], ["sPhone", "phone"]]) $(id).value = data.site[k] || "";
  }
  const FIELDS = ["title", "subtitle", "description", "author", "language", "kind", "year", "buy"];

  function preview(src) { $("coverPreview").hidden = !src; if (src) $("coverPreview").src = src; else $("coverPreview").removeAttribute("src"); }
  function resetForm() {
    editing = null; coverWork = null;
    $("bookForm").reset(); preview(null);
    $("author").value = data.site.name || "";
    $("year").value = new Date().getFullYear();
    $("formTitle").textContent = "Add a book";
    $("publish").textContent = "Publish this book";
    $("cancel").hidden = true; $("idField").hidden = false;
    delete $("bookId").dataset.typed;
  }
  function startEdit(b) {
    resetForm();
    editing = b.id;
    for (const f of FIELDS) $(f).value = b[f] || "";
    $("sample").checked = !!b.sample; $("featured").checked = !!b.featured;
    preview(b.cover);
    $("formTitle").textContent = "Edit this book";
    $("publish").textContent = "Save changes";
    $("cancel").hidden = false; $("idField").hidden = true;
    say(b.file ? "Leave the book file empty to keep the one already on the website." : "");
    $("bookForm").scrollIntoView(); $("title").focus({ preventScroll: true });
  }

  $("title").addEventListener("input", () => {
    if (!$("bookId").dataset.typed) $("bookId").value = slug($("title").value);
    if (isUrdu($("title").value) && !$("language").value) $("language").value = "Urdu";
  });
  $("bookId").addEventListener("input", () => { $("bookId").dataset.typed = "1"; });
  $("cancel").addEventListener("click", () => { resetForm(); say(""); });
  $("cover").addEventListener("change", async () => {
    coverWork = null;
    const f = $("cover").files[0];
    if (!f) return preview(editing ? (data.books.find((b) => b.id === editing) || {}).cover : null);
    try {
      const work = await prepareCover(f);
      if ($("cover").files[0] !== f) return;
      coverWork = work;
      preview("data:image/jpeg;base64," + work.base64);
      say("");
    } catch (e) { $("cover").value = ""; preview(null); say(e.message, "bad"); }
  });

  $("bookForm").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const v = {};
    for (const f of FIELDS) v[f] = $(f).value.trim();
    const stop = (msg, id) => { say(msg, "bad"); $(id).focus(); };
    if (!v.title) return stop("Please type the title.", "title");
    if (v.year && !/^\d{4}$/.test(v.year)) return stop("Please type the year as four digits.", "year");
    if (v.buy && !/^https?:\/\/\S+$/i.test(v.buy)) return stop("The link to buy must start with https://", "buy");
    if ($("cover").files[0] && !coverWork) return stop("The cover is still being prepared. Please press the button again.", "cover");
    const id = editing || $("bookId").value.trim();
    if (!editing) {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) return stop("Please type a web address name in small English letters, for example my-first-novel.", "bookId");
      if (data.books.some((b) => b.id === id)) return stop("Another book already uses that web address name.", "bookId");
    }
    const wasEditing = editing;
    setBusy(true);
    try {
      const file = $("file").files[0], uploads = [], fresh = {}, rev = Date.now().toString(36);
      if (file) {
        const ext = await checkBook(file);
        fresh.file = "books/" + id + "/" + id + "-" + rev + "." + ext;
        fresh.size = size(file.size);
        uploads.push({ path: fresh.file, base64: await readBase64(file) });
      }
      if (coverWork) {
        fresh.cover = "books/" + id + "/cover-" + rev + ".jpg";
        fresh.tone = coverWork.tone;
        uploads.push({ path: fresh.cover, base64: coverWork.base64 });
      }
      say("Uploading. Please keep this page open."); progress(2);
      const wantSample = $("sample").checked, wantFirst = $("featured").checked;
      await save((wasEditing ? "Update " : "Add ") + id, uploads, (d) => {
        const old = d.books.find((b) => b.id === id);
        if (wasEditing && !old) throw new Error("This book was removed from another computer. Refresh the page.");
        if (!wasEditing && old) throw new Error("Another book already uses that web address name.");
        const book = { ...(old || { id }), ...v, ...fresh, sample: wantSample, featured: wantFirst };
        if (wantFirst) d.books.forEach((b) => { b.featured = false; });
        if (old) d.books[d.books.indexOf(old)] = book; else d.books.unshift(book);
        return old ? ["file", "cover"].filter((k) => fresh[k] && old[k]).map((k) => old[k]) : [];
      });
      resetForm(); showList();
      say(DONE, "good");
    } catch (e) { say(e.message, "bad"); }
    setBusy(false);
  });

  async function remove(b) {
    if (busy || !window.confirm("Remove \"" + b.title + "\" from the website?\n\nReaders will no longer see it here. Keep your own copy of the file.")) return;
    setBusy(true); say("Removing."); progress(20);
    try {
      await save("Remove " + b.id, [], (d) => {
        const old = d.books.find((x) => x.id === b.id);
        if (!old) return [];
        d.books = d.books.filter((x) => x !== old);
        return [old.file, old.cover, "books/" + old.id + "/index.html"].filter(Boolean);
      });
      if (editing === b.id) resetForm();
      showList(); say(LOCAL ? "Removed." : "Removed. It will disappear from the website in about two minutes.", "good");
    } catch (e) { say(e.message, "bad"); }
    setBusy(false);
  }

  $("siteForm").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const name = $("sName").value.trim(), email = $("sEmail").value.trim(), workEmail = $("sWorkEmail").value.trim(), phone = $("sPhone").value.trim();
    if (!name) { say("Please type a website name.", "bad", "siteStatus"); return $("sName").focus(); }
    for (const [id, v] of [["sWorkEmail", workEmail], ["sEmail", email]]) {
      if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { say("Please check the email address.", "bad", "siteStatus"); return $(id).focus(); }
    }
    if (/[^\d\s,+()-]/.test(phone)) { say("Please use only digits, spaces and + in phone numbers.", "bad", "siteStatus"); return $("sPhone").focus(); }
    const next = { name, nameUrdu: $("sNameUrdu").value.trim(), tagline: $("sTagline").value.trim(), about: $("sAbout").value.trim(), email, workEmail, phone };
    setBusy(true); say("Saving.", "", "siteStatus");
    try {
      await save("Update website details", [], (d) => { d.site = next; });
      showList(); say(DONE, "good", "siteStatus");
    } catch (e) { say(e.message, "bad", "siteStatus"); }
    setBusy(false);
  });

  /* ---------- sign in ---------- */
  async function open() {
    const repo = await api("GET", "");
    if (repo.permissions && !repo.permissions.push) throw new Error("This GitHub account cannot change this website.");
    branch = repo.default_branch;
    data = (await latest()).data;
    $("signin").hidden = true; $("desk").hidden = false;
    $("signoutRow").hidden = LOCAL;
    resetForm(); showList(); showSite();
  }
  function guess() {
    const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    if (!m) return null;
    const parts = location.pathname.split("/").filter(Boolean);
    return { owner: m[1], repo: parts.length > 1 ? parts[0] : location.hostname };
  }
  function askSignIn(msg) {
    $("signin").hidden = false; $("desk").hidden = true;
    const g = guess();
    if (g) { $("owner").value = g.owner; $("repo").value = g.repo; $("repoFields").hidden = true; }
    if (msg) say(msg, "bad", "signinStatus");
  }
  $("signin").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    login = { owner: $("owner").value.trim(), repo: $("repo").value.trim(), token: $("token").value.trim() };
    say("Checking.", "", "signinStatus");
    try {
      await open();
      ($("remember").checked ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(login));
      $("token").value = ""; say("", "", "signinStatus");
    } catch (e) { $("repoFields").hidden = e.status !== 404 && !!guess(); say(e.message, "bad", "signinStatus"); }
  });
  $("signout").addEventListener("click", () => { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); location.reload(); });
  window.addEventListener("beforeunload", (e) => { if (busy) e.preventDefault(); });

  if (LOCAL) {
    $("practice").hidden = false;
    login = { owner: "local", repo: "site", token: "" };
    open().catch(() => { $("practice").textContent = "Open this page with the file \"Open my website on this computer\"."; });
  } else {
    const kept = sessionStorage.getItem(KEY) || localStorage.getItem(KEY);
    if (kept) { login = JSON.parse(kept); open().catch((e) => askSignIn(e.message)); } else askSignIn();
  }
})();
