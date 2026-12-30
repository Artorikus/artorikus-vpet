"use strict";
const $ = s => document.querySelector(s);
const STAGE = ["Egg", "Baby I", "Baby II", "Rookie", "Champion", "Ultimate", "Mega", "Mega+"];
const BOX = [48, 56, 64, 80, 96, 108, 120, 120];           // grandezza per stadio, come nel DigiParco
const WET = { coast: "#73deef", volcano: "#f6822c", dunes: "#de9e5c" };
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const pick = a => a[Math.floor(Math.random() * a.length)];
const cache = {};
function img(src) {
  if (!cache[src]) { cache[src] = new Image(); cache[src].src = "assets/" + src; }
  return cache[src];
}
const ok = i => i.complete && i.naturalWidth > 0;
let D;

function pose(id, kind) {
  const p = D.poses[id];
  return img(`pose/${id}/${p[kind] ? kind : "idle1"}.png`);
}
function walkPose(id, t) {
  return D.poses[id].walk1 ? "walk" + (Math.floor(t * 8) % 4 + 1) : Math.floor(t * 6) % 2 ? "idle2" : "idle1";
}
// Digimon con i piedi in (x, y); box = larghezza della posa a riposo
function drawMon(c, id, kind, x, y, box, flip, lift = 0) {
  const k = box / D.poses[id].idle1[0];
  for (const [im, up] of [[D.poses[id].shadow ? pose(id, "shadow") : null, 0], [pose(id, kind), lift]]) {
    if (!im || !ok(im)) continue;
    const w = im.naturalWidth * k, h = im.naturalHeight * k;
    c.save();
    c.translate(Math.round(x), Math.round(y - up));
    if (flip) c.scale(-1, 1);
    c.drawImage(im, -w / 2, -h, w, h);
    c.restore();
  }
}
function stageOf(id) { return D.mons[id] ? D.mons[id].s : 0; }

/* ---------- La mappa del gioco ---------- */
const World = {
  zone: "park", mons: [], cam: [0, 0], z: 3, seen: true,
  start() {
    this.cv = $("#map"); this.c = this.cv.getContext("2d");
    new ResizeObserver(() => this.fit()).observe(this.cv);
    new IntersectionObserver(e => { this.seen = e[0].isIntersecting; }).observe(this.cv);
    this.cv.addEventListener("click", e => this.tap(e));
    this.cv.addEventListener("keydown", e => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d) return;
      e.preventDefault();
      const m = this.mons[0], t = this.tile(m.x, m.y);
      this.go(m, t[0] + d[0], t[1] + d[1]);
    });
    document.querySelectorAll(".places button").forEach(b => b.onclick = () => {
      document.querySelectorAll(".places button").forEach(o => o.setAttribute("aria-pressed", o === b));
      this.open(b.dataset.zone);
    });
    this.fit(); this.open("park");
    let last = performance.now();
    const loop = now => {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      if (this.seen && !document.hidden) { this.step(dt); this.draw(now / 1000); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },
  fit() {
    const r = this.cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    this.W = r.width; this.H = r.height; this.dpr = dpr;
    this.cv.width = Math.round(r.width * dpr); this.cv.height = Math.round(r.height * dpr);
    if (this.map) this.zoom();
  },
  zoom() { this.z = Math.max(3, Math.ceil(this.W / (this.map.w * 16))); },
  open(zone) {
    this.zone = zone; this.map = D.maps[zone]; this.zoom();
    const free = [];
    this.map.walk.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== "#") free.push([x, y]); }));
    const s = this.map.spawn, sy = zone === "park" ? s[1] : s[1] - 150;   // nei biomi si parte vicino alla riva
    const near = free.filter(([x, y]) => Math.hypot(x * 16 - s[0], y * 16 - sy) < 210);
    this.mons = this.map.mons.map((id, i) => {
      const t = i ? pick(near) : near.reduce((a, b) => Math.hypot(b[0] * 16 - s[0], b[1] * 16 - sy) < Math.hypot(a[0] * 16 - s[0], a[1] * 16 - sy) ? b : a);
      return { id, x: t[0] * 16 + 8, y: t[1] * 16 + 8, path: [], wait: Math.random() * 3 + (i ? 0 : 2), left: i % 2 === 1, t: Math.random() * 9, emote: "", et: 0 };
    });
    this.cam = this.aim();
  },
  tile(x, y) { return [Math.floor(x / 16), Math.floor(y / 16)]; },
  at(x, y) { return (this.map.walk[y] || "")[x] || "#"; },
  // strada più corta sulla griglia della mappa
  go(m, tx, ty) {
    if (this.at(tx, ty) === "#") return false;
    const w = this.map.w, [sx, sy] = this.tile(m.x, m.y), from = new Map([[sy * w + sx, -1]]), q = [[sx, sy]];
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i];
      if (x === tx && y === ty) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = (y + dy) * w + x + dx;
        if (from.has(n) || this.at(x + dx, y + dy) === "#") continue;
        from.set(n, y * w + x); q.push([x + dx, y + dy]);
      }
    }
    let k = ty * w + tx;
    if (!from.has(k)) return false;
    const path = [];
    while (k !== -1) { path.unshift([(k % w) * 16 + 8, Math.floor(k / w) * 16 + 8]); k = from.get(k); }
    m.path = path.slice(1);
    return true;
  },
  tap(e) {
    const r = this.cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    const hit = this.mons.slice().sort((a, b) => b.y - a.y).find(m => {
      const [x, y] = this.screen(m), b = BOX[stageOf(m.id)] * this.z / 3;
      return Math.abs(sx - x) < b * .45 && sy < y + 6 && sy > y - b;
    });
    $("#hint").classList.add("gone");
    if (hit) { hit.emote = pick(["happy", "love", "music", "play", "surprise"]); hit.et = 2.5; return; }
    const [tx, ty] = this.tile((sx + this.cam[0]) / this.z, (sy + this.cam[1]) / this.z), m = this.mons[0];
    if (!this.go(m, tx, ty)) { m.emote = "surprise"; m.et = 1.2; } else m.wait = 6;
  },
  step(dt) {
    this.mons.forEach((m, i) => {
      m.t += dt; m.et -= dt;
      if (m.path.length) {
        const [px, py] = m.path[0], dx = px - m.x, dy = py - m.y, d = Math.hypot(dx, dy), s = (i ? 22 : 46) * dt;
        if (Math.abs(dx) > .5) m.left = dx < 0;
        if (d <= s) { m.x = px; m.y = py; m.path.shift(); } else { m.x += dx / d * s; m.y += dy / d * s; }
      } else if (!calm && (m.wait -= dt) < 0) {
        m.wait = 2 + Math.random() * 5;
        const [x, y] = this.tile(m.x, m.y);
        this.go(m, x + Math.round(Math.random() * 8 - 4), y + Math.round(Math.random() * 6 - 3));
        if (m.path.length > 14) m.path = [];
        if (Math.random() < .25) { m.emote = pick(["happy", "love", "music", "play"]); m.et = 2.5; }
      }
    });
    const a = this.aim(), k = calm ? 1 : 1 - Math.exp(-dt * 4);
    this.cam = this.cam.map((v, i) => v + (a[i] - v) * k);
  },
  // su schermo largo il riquadro copre la sinistra: il proprio Digimon sta più a destra
  aim() {
    const m = this.mons[0], wide = innerWidth > 700, mw = this.map.w * 16 * this.z, mh = this.map.h * 16 * this.z;
    const lim = (v, max) => Math.max(0, Math.min(Math.max(0, max), v));
    return [lim(m.x * this.z - this.W * (wide ? .64 : .5), mw - this.W), lim(m.y * this.z - this.H * .52, mh - this.H)];
  },
  screen(m) { return [m.x * this.z - this.cam[0], m.y * this.z - this.cam[1]]; },
  draw(t) {
    const { c, z, map, dpr } = this, dir = `map/${this.zone}/`, [cx, cy] = this.cam.map(Math.round);
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.imageSmoothingEnabled = false;
    c.fillStyle = "#0d1f30"; c.fillRect(0, 0, this.W, this.H);
    const g = img(dir + "ground.png");
    if (ok(g)) c.drawImage(g, -cx, -cy, map.w * 16 * z, map.h * 16 * z);
    const list = map.props.map(p => ({ y: p[2], p })).concat(this.mons.map(m => ({ y: m.y + 4, m }))).sort((a, b) => a.y - b.y);
    for (const o of list) {
      if (o.p) {
        const im = img(dir + map.tex[o.p[0]] + ".png");
        if (!ok(im)) continue;
        const w = im.naturalWidth * z, h = im.naturalHeight * z, x = Math.round(o.p[1] * z - w / 2 - cx), y = Math.round(o.p[2] * z - h - cy);
        if (x < this.W && y < this.H && x + w > 0 && y + h > 0) c.drawImage(im, x, y, w, h);
      } else this.mon(o.m, t);
    }
    for (const m of this.mons) if (m.et > 0) this.bubble(m);
    const [mx, my] = this.screen(this.mons[0]), top = my - BOX[stageOf(this.mons[0].id)] * z / 3 - 10;
    if (this.mons[0].et <= 0) {
      c.fillStyle = "#e0a646"; c.strokeStyle = "#0a1420"; c.lineWidth = 2;
      c.beginPath(); c.moveTo(mx - 9, top - 8); c.lineTo(mx + 9, top - 8); c.lineTo(mx, top + 2); c.closePath(); c.fill(); c.stroke();
    }
  },
  mon(m, t) {
    const [x, y] = this.screen(m), box = BOX[stageOf(m.id)] * this.z / 3, c = this.c, tl = this.tile(m.x, m.y);
    const wet = this.at(...tl) === "w" ? WET[this.zone] : null, busy = m.path.length > 0;
    const kind = busy ? walkPose(m.id, m.t) : m.et > 1.2 && m.emote !== "surprise" ? "happy" : Math.floor(m.t * 2) % 2 ? "idle2" : "idle1";
    if (!wet) return drawMon(c, m.id, kind, x, y, box, m.left);
    c.save(); c.beginPath(); c.rect(x - box, y - box * 2, box * 2, box * 2 - box * .16); c.clip();   // immerso fino ai piedi
    drawMon(c, m.id, kind, x, y + Math.sin(t * 2 + m.x) * 2, box, m.left);
    c.restore();
    c.strokeStyle = "rgba(255,255,255,.65)"; c.lineWidth = 3;
    c.beginPath(); c.ellipse(x, y - box * .16, box * (.36 + .03 * Math.sin(t * 3)), box * .09, 0, 0, Math.PI); c.stroke();
  },
  bubble(m) {
    const im = img(`ui/emote_${m.emote}.png`);
    if (!ok(im)) return;
    const [x, y] = this.screen(m), s = 40, X = Math.round(x - s / 2), Y = Math.round(y - BOX[stageOf(m.id)] * this.z / 3 - s - 8), c = this.c;
    c.fillStyle = "#0a1420"; c.fillRect(X - 2, Y - 2, s + 4, s + 4);
    c.fillStyle = "#fff"; c.fillRect(X, Y, s, s);
    c.drawImage(im, X + 4, Y + 4, s - 8, s - 8);
  }
};

/* ---------- La prova: dall'uovo al Mega ---------- */
const NEED = 3;   // cure per ogni evoluzione
const Raise = {
  line: 0, step: 0, care: 0, act: "", at: 0, flash: 0,
  start() {
    this.cv = $("#lcd"); this.c = this.cv.getContext("2d");
    D.lines.forEach((l, i) => {
      const b = document.createElement("button");
      const baby = D.mons[l[1]].n;
      b.setAttribute("aria-label", baby + " egg"); b.title = baby;
      b.innerHTML = `<img src="assets/pose/${l[0]}/idle1.png" alt="">`;
      b.onclick = () => this.egg(i);
      $("#egglist").append(b);
    });
    $("#acts").addEventListener("click", e => { const b = e.target.closest("button"); if (b) this.do(b.dataset.act); });
    this.egg(0);
    let seen = false;
    new IntersectionObserver(e => { seen = e[0].isIntersecting; }).observe(this.cv);
    const loop = now => { if (seen) this.draw(now / 1000); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  },
  get id() { return D.lines[this.line][this.step]; },
  egg(i) {
    this.line = i; this.step = 0; this.care = 0; this.act = "";
    [...$("#egglist").children].forEach((b, k) => b.setAttribute("aria-pressed", k === i));
    this.show("Tap Warm to hatch it.");
  },
  show(text) {
    const egg = this.step === 0, end = this.step === D.lines[this.line].length - 1;
    $("#pet-name").textContent = egg ? "Digitama" : D.mons[this.id].n;
    $("#pet-stage").textContent = STAGE[stageOf(this.id)];
    $("#say").textContent = text;
    $("#grow").style.width = (end ? 100 : this.care / NEED * 100) + "%";
    const [a, b, c] = $("#acts").children;
    a.querySelector("span").textContent = egg ? "Warm" : "Feed";
    a.querySelector("img").hidden = egg;
    a.dataset.act = egg ? "warm" : "eat";
    b.hidden = c.hidden = egg;
    $("#acts").classList.toggle("one", egg);
  },
  do(act) {
    const now = performance.now() / 1000;
    if (this.flash > now) return;
    this.act = act; this.at = now;
    const last = this.step === D.lines[this.line].length - 1;
    const n = this.step ? D.mons[this.id].n : "";
    const said = { warm: "Something moved.", eat: `${n} eats everything.`, happy: `${n} trains hard.`, sleep: `Lights off. ${n} sleeps.` }[act];
    if (last) return this.show(`${n} is as strong as it gets here. Now raise a real one.`);
    if (++this.care < NEED) return this.show(said);
    this.care = 0; this.flash = now + (calm ? 0 : 1.2);
    setTimeout(() => {
      this.step++; this.act = "happy"; this.at = performance.now() / 1000;
      const m = D.mons[this.id].n;
      this.show(this.step === 1 ? `It hatched! Meet ${m}.` : `It evolved into ${m}!`);
    }, calm ? 0 : 900);
    $("#say").textContent = this.step ? `${n} is evolving...` : "The egg is cracking...";
    $("#grow").style.width = "100%";
  },
  draw(t) {
    const c = this.c, W = 320, H = 220, floor = 184, now = performance.now() / 1000, age = now - this.at, id = this.id;
    const dark = this.act === "sleep" && age < 2.5, hop = this.act === "happy" && age < 1 ? Math.abs(Math.sin(age * 9)) * 16 : 0;
    c.imageSmoothingEnabled = false;
    c.fillStyle = "#cfe8cf"; c.fillRect(0, 0, W, H);
    c.fillStyle = "#b5d6b5"; c.fillRect(0, floor - 14, W, H);
    let kind = Math.floor(t * 2) % 2 && !calm ? "idle2" : "idle1", x = W / 2;
    if (this.act === "eat" && age < 1.6) kind = Math.floor(age * 5) % 2 ? "eat" : "idle1";
    if (this.act === "happy" && age < 1) kind = "happy";
    if (dark) kind = "sleep";
    if (this.act === "warm" && age < .6) x += Math.sin(age * 40) * 5;
    const box = D.poses[id].idle1[0] * (this.step && D.poses[id].idle1[0] > 80 ? 1.5 : 2);
    const shine = this.flash > now;
    c.filter = shine ? `brightness(${1 + (1.2 - (this.flash - now)) * 6})` : "none";
    drawMon(c, id, kind, x, floor, box, false, hop);
    c.filter = "none";
    if (this.act === "eat" && age < 1.6 && ok(img("ui/meat.png"))) c.drawImage(img("ui/meat.png"), W / 2 + 60, floor - 62, 50 * (1 - age / 2.4), 50 * (1 - age / 2.4));
    if (dark) {
      c.fillStyle = "rgba(10,20,32,.55)"; c.fillRect(0, 0, W, H);
      if (ok(img("ui/zzz.png"))) c.drawImage(img("ui/zzz.png"), W / 2 + 50, 40 - age * 6, 40, 40);
    }
    if (shine && this.flash - now < .45) { c.fillStyle = `rgba(255,255,255,${(this.flash - now) / .45})`; c.fillRect(0, 0, W, H); }
  }
};

/* ---------- Elenco dei Digimon ---------- */
const Chart = {
  stage: 3, sel: "agumon",
  start() {
    this.from = {};
    const add = (a, b, w) => (this.from[b] = this.from[b] || []).push([a, w]);
    for (const [id, m] of Object.entries(D.mons)) m.e.forEach(e => add(id, e, ""));
    this.into = {};
    for (const [a, b, r] of D.fusions) for (const [p, q] of [[a, b], [b, a]]) {
      add(p, r, "with " + D.mons[q].n);
      (this.into[p] = this.into[p] || []).push([r, "with " + D.mons[q].n]);
    }
    [["All", 0], ...STAGE.slice(1).map((s, i) => [s, i + 1])].forEach(([n, s]) => {
      const b = document.createElement("button");
      b.textContent = n; b.dataset.s = s;
      b.onclick = () => { this.stage = s; $("#q").value = ""; this.list(); };
      $("#stages").append(b);
    });
    $("#count").textContent = Object.keys(D.mons).length;
    $("#q").addEventListener("input", () => this.list());
    $("#grid").addEventListener("click", e => { const b = e.target.closest("button"); if (b) this.show(b.dataset.id, innerWidth <= 900); });
    $("#card").addEventListener("click", e => { const b = e.target.closest("button"); if (b) this.show(b.dataset.id); });
    this.list(); this.show(this.sel);
  },
  pic(id) { return `<img src="assets/mon/${D.mons[id].f}.png" alt="" loading="lazy">`; },
  list() {
    const q = $("#q").value.trim().toLowerCase(), s = q ? 0 : this.stage;
    const ids = Object.keys(D.mons).filter(id => (!s || D.mons[id].s === s) && D.mons[id].n.toLowerCase().includes(q));
    ids.sort((a, b) => D.mons[a].s - D.mons[b].s || D.mons[a].n.localeCompare(D.mons[b].n));
    $("#grid").innerHTML = ids.map(id => `<button data-id="${id}" title="${D.mons[id].n}" aria-label="${D.mons[id].n}" aria-pressed="${id === this.sel}">${this.pic(id)}</button>`).join("")
      || `<p class="none">No Digimon with that name yet.</p>`;
    $("#grid").scrollTop = 0;
    document.querySelectorAll("#stages button").forEach(b => b.setAttribute("aria-pressed", +b.dataset.s === s));
  },
  show(id, scroll) {
    this.sel = id;
    const m = D.mons[id];
    const links = (title, a) => a.length ? `<h4>${title}</h4><div class="links">` + a.map(([x, w]) =>
      `<button data-id="${x}">${this.pic(x)}<span>${D.mons[x].n}${w ? ` <span class="small">${w}</span>` : ""}</span></button>`).join("") + "</div>" : "";
    const secret = m.n === "???", far = x => Math.abs(D.mons[x].s - m.s - 1);   // prima le evoluzioni dello stadio dopo
    $("#card").innerHTML = `<div class="pic">${this.pic(id)}</div><h3>${m.n}</h3>`
      + `<p class="small">${STAGE[m.s]}${secret ? "" : ", " + m.a}</p>`
      + (secret ? "<p>Nobody evolves into this one by training alone.</p>" : "")
      + links("Evolves into", m.e.map(e => [e, ""]).concat(this.into[id] || []).sort((x, y) => far(x[0]) - far(y[0])))
      + links("Evolves from", this.from[id] || []);
    $("#card").scrollTop = 0;
    document.querySelectorAll("#grid button").forEach(b => b.setAttribute("aria-pressed", b.dataset.id === id));
    if (scroll) $("#card").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "nearest" });
  }
};

/* ---------- Video: partono solo quando si vedono ---------- */
document.querySelectorAll("video").forEach(v => {
  if (calm) { v.controls = true; return; }
  new IntersectionObserver(e => { e[0].isIntersecting ? v.play().catch(() => { v.controls = true; }) : v.pause(); }, { threshold: .4 }).observe(v);
});

fetch("data.json").then(r => r.json()).then(d => {
  D = d;
  $("#eggs").textContent = d.eggs;
  World.start(); Raise.start(); Chart.start();
});
