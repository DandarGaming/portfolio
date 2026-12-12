/* Dither engine and page visuals: section bands, project canvases, dither lab, QQI meter, email copy, Spotify card. */
(() => {
  const RM = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hex = h => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
  const INK = hex("#141212"), RED = hex("#e5322d"), PAPER = hex("#ece6df"), GREY = hex("#6f6866");

  // Bayer matrices, normalised to (0,1)
  function bayer(n) {
    let m = [[0]];
    for (let s = 1; s < n; s *= 2) {
      const r = [];
      for (let y = 0; y < s * 2; y++) { r.push([]); for (let x = 0; x < s * 2; x++) {
        const q = m[y % s][x % s] * 4; r[y].push(q + [[0,2],[3,1]][(y / s) | 0][(x / s) | 0]); } }
      m = r;
    }
    const N = n * n; return m.map(row => row.map(v => (v + .5) / N));
  }
  const B4 = bayer(4), B8 = bayer(8);

  // Dither a luminance buffer (0..1) into palette indices. levels = palette length.
  function dither(lum, w, h, alg, levels) {
    const out = new Uint8Array(w * h), L = levels - 1;
    if (alg === "fs" || alg === "atk") {
      const buf = Float32Array.from(lum);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, v = Math.min(1, Math.max(0, buf[i]));
        const q = Math.round(v * L); out[i] = q; const e = v - q / L;
        if (alg === "fs") {
          if (x + 1 < w) buf[i + 1] += e * 7 / 16;
          if (y + 1 < h) { if (x > 0) buf[i + w - 1] += e * 3 / 16; buf[i + w] += e * 5 / 16; if (x + 1 < w) buf[i + w + 1] += e / 16; }
        } else {
          const f = e / 8;
          if (x + 1 < w) buf[i + 1] += f; if (x + 2 < w) buf[i + 2] += f;
          if (y + 1 < h) { if (x > 0) buf[i + w - 1] += f; buf[i + w] += f; if (x + 1 < w) buf[i + w + 1] += f; }
          if (y + 2 < h) buf[i + 2 * w] += f;
        }
      }
    } else {
      const M = alg === "b8" ? B8 : alg === "b4" ? B4 : null, n = M ? M.length : 1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, t = M ? M[y % n][x % n] : .5;
        const v = Math.min(1, Math.max(0, lum[i])) * L;
        out[i] = Math.min(L, Math.floor(v) + (v - Math.floor(v) > t ? 1 : 0));
      }
    }
    return out;
  }
  function paint(ctx, idx, w, h, pal) {
    const img = ctx.createImageData(w, h), d = img.data;
    for (let i = 0; i < idx.length; i++) { const c = pal[idx[i]]; d[i*4] = c[0]; d[i*4+1] = c[1]; d[i*4+2] = c[2]; d[i*4+3] = 255; }
    ctx.putImageData(img, 0, 0);
  }

  // value noise
  const P = new Uint8Array(512); { const p = [...Array(256).keys()]; let s = 7;
    for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
  const sm = t => t * t * (3 - 2 * t);
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
    const a = P[P[X] + Y] / 255, b = P[P[X + 1] + Y] / 255, c = P[P[X] + Y + 1] / 255, d = P[P[X + 1] + Y + 1] / 255;
    const u = sm(xf), v = sm(yf); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const fbm = (x, y) => { let s = 0, a = .5, f = 1; for (let o = 0; o < 4; o++) { s += a * noise(x * f, y * f); a *= .5; f *= 2; } return s; };

  // barcode
  { const svg = document.getElementById("barcode"); let x = 0, s = 11, html = "";
    while (x < 108) { s = (s * 16807) % 2147483647; const w = 1 + (s % 3); if ((s >> 3) & 1) html += `<rect x="${x}" y="0" width="${w}" height="34" fill="currentColor"/>`; x += w + 1; }
    svg.innerHTML = html; }

  // ---------- dithered transitions between plates (they dissolve as you scroll) ----------
  const bands = [...document.querySelectorAll("canvas.band")];
  const bandPx = () => innerWidth >= 900 ? 8 : 6;
  function drawBand(c) {
    const P = bandPx(), w = Math.ceil(c.clientWidth / P), h = Math.max(8, Math.round(c.clientHeight / P));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const r = c.getBoundingClientRect(), phase = RM ? 0 : (r.top / innerHeight) * 2.5, lum = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const t = (y + .5) / h;
      for (let x = 0; x < w; x++) {
        const wave = (Math.sin(x * .09 + phase) * .06 + Math.sin(x * .023 - phase * .6) * .08) * (1 - Math.abs(t - .5) * 2);
        lum[y * w + x] = t * 1.2 - .1 + wave;            // solid "from" colour at the top, solid "to" at the bottom
      }
    }
    paint(c.getContext("2d"), dither(lum, w, h, "b8", 2), w, h, [hex(c.dataset.from), hex(c.dataset.to)]);
  }
  function drawBands() { bands.forEach(drawBand); }
  drawBands();
  if (!RM) {
    let queued = false;
    addEventListener("scroll", () => {
      if (queued) return; queued = true;
      requestAnimationFrame(() => { queued = false;
        bands.forEach(c => { const r = c.getBoundingClientRect(); if (r.bottom > -50 && r.top < innerHeight + 50) drawBand(c); }); });
    }, { passive: true });
  }

  // ---------- dithered shading inside each plate ----------
  const SHADE = { red: [RED, hex("#c42723")], black: [INK, hex("#272121")] };
  function drawPlates() {
    document.querySelectorAll(".plate-red, .plate-black").forEach((sec, k) => {
      let c = sec.querySelector(":scope > canvas.dither-bg");
      if (!c) { c = document.createElement("canvas"); c.className = "dither-bg"; c.setAttribute("aria-hidden", "true"); sec.prepend(c); }
      const P = 4, w = Math.ceil(sec.clientWidth / P), h = Math.ceil(sec.clientHeight / P);
      c.width = w; c.height = h; c.style.width = (w * P) + "px"; c.style.height = (h * P) + "px";
      const right = k % 2 === 1, lum = new Float32Array(w * h), R = Math.min(w, h * 1.6) * .75;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = (right ? w - x : x) / R, dy = (y - h * .5) / R;                 // shade pools mid-way down a side edge
        const d = Math.sqrt(dx * dx + dy * dy * 1.4);
        lum[y * w + x] = Math.max(0, .62 - d * .75) + (fbm(x * .03, y * .03) - .5) * .12;
      }
      paint(c.getContext("2d"), dither(lum, w, h, "b8", 2), w, h, sec.classList.contains("plate-red") ? SHADE.red : SHADE.black);
    });
  }
  drawPlates();

  // ---------- crisp 1-bit canvases: whole-number pixel sizes only ----------
  function fitCanvas(cv, px) {
    const box = cv.parentElement.getBoundingClientRect();
    const w = Math.max(40, Math.floor(box.width / px)), h = Math.max(30, Math.floor(box.height / px));
    cv.width = w; cv.height = h; cv.style.width = (w * px) + "px"; cv.style.height = (h * px) + "px";
    return [w, h];
  }

  // ---------- MIZO: a scan line sweeps the frame and picks up hand keypoints ----------
  const mz = document.getElementById("mizo-canvas"), mctx = mz.getContext("2d");
  const mzLabel = document.getElementById("mizo-label");
  const off = document.createElement("canvas"); let octx, MW = 0, MH = 0;
  function sizeMizo() { [MW, MH] = fitCanvas(mz, 2); off.width = MW; off.height = MH; octx = off.getContext("2d", { willReadFrequently: true }); }
  // 21 MediaPipe-style landmarks for an open right hand (x, y in a unit square)
  const HAND = [[.50,.94],[.36,.86],[.25,.75],[.17,.64],[.09,.55],[.36,.52],[.33,.34],[.315,.23],[.30,.13],
    [.49,.50],[.49,.30],[.49,.18],[.49,.07],[.62,.52],[.64,.34],[.65,.23],[.66,.14],[.74,.58],[.79,.45],[.82,.37],[.85,.29]];
  const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];
  let lastCount = -1;
  function drawMizo(t) {
    const W = MW, H = MH, S = H * .86, ox = (W - S) / 2, oy = H * .05;
    octx.fillStyle = "#000"; octx.fillRect(0, 0, W, H);
    // faint grid
    octx.fillStyle = "#2a2a2a";
    for (let y = 4; y < H; y += 8) for (let x = 4; x < W; x += 8) octx.fillRect(x, y, 1, 1);
    // corner brackets around the tracking box
    const bx = ox - 6, by = oy - 2, bw = S + 12, bh = S + 4, k = Math.round(S * .12);
    octx.strokeStyle = "#9a9a9a"; octx.lineWidth = 1.5; octx.beginPath();
    [[bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1]].forEach(([x, y, sx, sy]) => {
      octx.moveTo(x + sx * k, y); octx.lineTo(x, y); octx.lineTo(x, y + sy * k); });
    octx.stroke();
    // sweep: 0..1 scanning, then a short hold with everything tracked
    const cycle = 4.2, ph = (t % cycle) / cycle, sweep = Math.min(1, ph / .72), scanY = by + sweep * bh;
    const pts = HAND.map(([x, y], i) => [ox + S * (x + Math.sin(t * 1.4 + i * .5) * .004 * (i % 4)), oy + S * (y + Math.cos(t * 1.2 + i) * .004 * (i % 4))]);
    const seen = pts.map(p => p[1] <= scanY + 1 || sweep >= 1);
    octx.lineCap = "round";
    BONES.forEach(([a, b]) => {
      const on = seen[a] && seen[b];
      octx.strokeStyle = on ? "#fff" : "#3c3c3c"; octx.lineWidth = on ? 2.2 : 1.2;
      octx.beginPath(); octx.moveTo(...pts[a]); octx.lineTo(...pts[b]); octx.stroke();
    });
    pts.forEach(([x, y], i) => {
      octx.fillStyle = seen[i] ? "#fff" : "#555"; octx.beginPath(); octx.arc(x, y, seen[i] ? 2.6 : 1.6, 0, 7); octx.fill();
      if (seen[i]) { octx.strokeStyle = "#fff"; octx.lineWidth = 1; octx.strokeRect(x - 4.5, y - 4.5, 9, 9); }
    });
    if (sweep < 1) {
      octx.fillStyle = "#fff"; octx.fillRect(bx, scanY - 1, bw, 2);
      octx.fillStyle = "#8a8a8a"; octx.fillRect(bx, scanY - 6, bw, 1);
      octx.fillStyle = "#5a5a5a"; octx.fillRect(bx, scanY - 12, bw, 1);
    }
    // LSTM input sequence: one frame per completed scan, 30 frames per window
    const n = 30, frames = Math.floor(t / cycle) % n;
    for (let i = 0; i < n; i++) { octx.fillStyle = i <= frames ? "#ddd" : "#333"; octx.fillRect(bx + i * (bw / n), H - 4, bw / n - 1, 3); }
    const d = octx.getImageData(0, 0, W, H).data, lum = new Float32Array(W * H);
    for (let i = 0; i < lum.length; i++) lum[i] = d[i * 4] / 255;
    paint(mctx, dither(lum, W, H, "atk", 2), W, H, [INK, RED]);
    const count = seen.filter(Boolean).length;
    if (count !== lastCount) { mzLabel.textContent = (count === 21 ? "TRACKED " : "SCANNING ") + String(count).padStart(2, "0") + " / 21 KEYPOINTS"; lastCount = count; }
  }
  sizeMizo(); drawMizo(RM ? 99 : 0);
  let mlast = 0, mVisible = true;
  new IntersectionObserver(es => { mVisible = es[0].isIntersecting; }).observe(mz);
  const mloop = now => { if (mVisible && now - mlast > 60) { drawMizo(now / 1000); mlast = now; } requestAnimationFrame(mloop); };
  if (!RM) requestAnimationFrame(mloop);

  // ---------- NARCOPOLO: a CFAR window sweeps a speckled radar scene and flags small boats ----------
  const sar = document.getElementById("sar-canvas"), sctx = sar.getContext("2d"), sarLabel = document.getElementById("sar-label");
  let SW = 0, SH = 0, sLast = -1;
  // targets in unit coords. small: a few-pixel blob; large: an elongated hull with a wake; ghost: a dim copy of a ship along azimuth
  const SAR_T = [
    { x: .18, y: .26, kind: "small", tag: "Small · 3 px" },
    { x: .76, y: .20, kind: "small", tag: "Small · 2 px" },
    { x: .36, y: .80, kind: "small", tag: "Small · 4 px" },
    { x: .88, y: .78, kind: "small", tag: "Small · 3 px" },
    { x: .52, y: .52, kind: "large", len: .20, wid: .022, ang: .45, tag: "Large · cargo ship" },
    { x: .20, y: .58, kind: "large", len: .12, wid: .016, ang: -.25, tag: "Large · trawler" },
    { x: .52, y: .12, kind: "ghost", len: .20, wid: .022, ang: .45, tag: "Ghost · rejected" },
  ];
  const sarTags = document.getElementById("sar-tags");
  SAR_T.forEach(o => { const s = document.createElement("span"); s.className = "sar-tag " + (o.kind === "large" ? "big" : o.kind === "ghost" ? "ghost" : ""); s.textContent = o.tag; s.hidden = true; sarTags.appendChild(s); o.el = s; });
  function boxOf(o) {                        // half-size of the box around a target, in canvas pixels
    if (o.kind === "small") return [4, 4];
    const L = o.len * SW / 2, w = o.wid * SW;
    return [Math.ceil(Math.abs(Math.cos(o.ang)) * L + w + 3), Math.ceil(Math.abs(Math.sin(o.ang)) * L + w + 3)];
  }
  function sizeSar() {
    [SW, SH] = fitCanvas(sar, 3);
    Object.assign(sarTags.style, { left: sar.offsetLeft + "px", top: sar.offsetTop + "px", width: sar.offsetWidth + "px", height: sar.offsetHeight + "px" });
    SAR_T.forEach(o => { const [, ky] = boxOf(o), below = o.kind === "ghost"; o.el.style.left = (o.x * 100) + "%"; o.el.style.transform = below ? "translate(-50%, 0)" : ""; o.el.style.top = ((o.y * SH + (below ? ky + 2 : -ky - 1)) / SH * 100) + "%"; });
  }
  const hash2 = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  function drawSar(t) {
    const W = SW, H = SH, lum = new Float32Array(W * H), seed = Math.floor(t * 2.5);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const sea = .12 + (fbm(x * .05 + t * .1, y * .05) - .5) * .12;
      lum[y * W + x] = sea * (-Math.log(1 - hash2(x, y, seed) * .98)) * .9;   // exponential speckle
    }
    const add = (x, y, v) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) lum[y * W + x] += v; };
    SAR_T.forEach(o => {
      const cx = o.x * W, cy = o.y * H;
      if (o.kind === "small") {
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) add(cx + dx, cy + dy, 1.3 * Math.exp(-(dx * dx + dy * dy) / 1.1));
        return;
      }
      const L = o.len * W / 2, w = o.wid * W, c = Math.cos(o.ang), s = Math.sin(o.ang), b = o.kind === "ghost" ? .45 : 1.6;
      for (let y = Math.floor(cy - L - w * 3); y <= cy + L + w * 3; y++) for (let x = Math.floor(cx - L - w * 3); x <= cx + L + w * 3; x++) {
        const px = (x - cx) * c + (y - cy) * s, py = -(x - cx) * s + (y - cy) * c;
        const u = Math.abs(px) / L, d = py / w;
        if (u < 1) add(x, y, b * Math.exp(-d * d) * (1 - Math.pow(u, 6)) * (o.kind === "ghost" ? 1 : .8 + .4 * hash2(x, y, 3)));
        if (o.kind === "large" && px < -L && px > -L * 3) {           // fading V-shaped wake behind the hull
          const k = (-px - L) / (L * 2), spread = w * (1 + k * 6);
          if (Math.abs(Math.abs(py) - spread) < 1) add(x, y, .5 * (1 - k));
        }
      }
    });
    // sweep: the window moves row by row
    const cycle = 7, ph = (t % cycle) / cycle, sweep = Math.min(1, ph / .75), sy = sweep * H;
    const out = dither(lum, W, H, "b4", 2); paint(sctx, out, W, H, [INK, PAPER]);
    sctx.lineWidth = 1;
    let nS = 0, nL = 0;
    const RC = "rgb(" + RED + ")", PC = "rgb(" + PAPER + ")", GC = "rgb(" + GREY + ")";
    SAR_T.forEach(o => {
      const cx = Math.round(o.x * W), cy = Math.round(o.y * H), [kx, ky] = boxOf(o);
      const seen = sweep >= 1 || cy + ky <= sy;
      if (o.el.hidden === seen) o.el.hidden = !seen;
      if (!seen) return;
      if (o.kind === "small") { nS++; sctx.strokeStyle = RC; sctx.strokeRect(cx - kx + .5, cy - ky + .5, kx * 2, ky * 2); }
      else if (o.kind === "large") {
        nL++; sctx.fillStyle = PC; const a = 4, x0 = cx - kx, y0 = cy - ky, x1 = cx + kx, y1 = cy + ky;   // corner brackets
        [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]].forEach(([x, y, sx, sy2]) => {
          sctx.fillRect(sx > 0 ? x : x - a + 1, y, a, 1); sctx.fillRect(x, sy2 > 0 ? y : y - a + 1, 1, a); });
      } else { sctx.strokeStyle = GC; sctx.setLineDash([2, 2]); sctx.strokeRect(cx - kx + .5, cy - ky + .5, kx * 2, ky * 2); sctx.setLineDash([]); }
    });
    if (sweep < 1) {
      const wx = Math.round((Math.sin(t * 1.7) * .4 + .5) * W), o = 10, g = 3;   // 41x41 ring, 11x11 guard (scaled)
      sctx.fillStyle = "rgb(" + RED + ")"; sctx.fillRect(0, Math.round(sy), W, 1);
      sctx.strokeStyle = "rgb(" + RED + ")"; sctx.strokeRect(wx - o + .5, Math.round(sy) - o + .5, o * 2, o * 2);
      sctx.strokeRect(wx - g + .5, Math.round(sy) - g + .5, g * 2, g * 2);
    }
    const key = nS * 10 + nL;
    if (key !== sLast) { sarLabel.textContent = "SMALL " + String(nS).padStart(2, "0") + " · LARGE " + String(nL).padStart(2, "0"); sLast = key; }
  }
  sizeSar(); drawSar(RM ? 99 : 0);
  let slast = 0, sVisible = true;
  new IntersectionObserver(es => { sVisible = es[0].isIntersecting; }).observe(sar);
  const sloop = now => { if (sVisible && now - slast > 90) { drawSar(now / 1000); slast = now; } requestAnimationFrame(sloop); };
  if (!RM) requestAnimationFrame(sloop);

  // ---------- SLEER lab ----------
  const lab = document.getElementById("lab-canvas"), lctx = lab.getContext("2d");
  let LW = 0, LH = 0, px = 3, srcImg = null, base = null, alg = "fs", pal = "mono";
  const NAMES = { fs: "FLOYD–STEINBERG", atk: "ATKINSON", b4: "BAYER 4×4", b8: "BAYER 8×8", th: "THRESHOLD" };
  function sampleLum() {                       // a lit sphere on a soft ground, with a grey ramp along the bottom
    const out = new Float32Array(LW * LH), cx = LW * .5, cy = LH * .44, R = LH * .34, L = [-.5, -.6, .62], ramp = Math.max(4, Math.round(LH * .09));
    for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) {
      const i = y * LW + x, dx = (x - cx) / R, dy = (y - cy) / R, r2 = dx * dx + dy * dy;
      let v = .18 + (x / LW) * .4 + (fbm(x * 12 / LW, y * 12 / LW) - .5) * .12;
      if (r2 < 1) { const z = Math.sqrt(1 - r2); const diff = Math.max(0, dx * L[0] + dy * L[1] + z * L[2]);
        const spec = Math.pow(Math.max(0, z * .9 - dx * .3 - dy * .35), 18); v = .06 + diff * .85 + spec * .5; }
      else { const sh = ((x - cx - R * .25) / (R * 1.1)) ** 2 + ((y - cy - R * .95) / (R * .25)) ** 2; if (sh < 1) v *= .45 + sh * .55; }
      if (y >= LH - ramp) v = x / (LW - 1);
      out[i] = v;
    }
    return out;
  }
  function imageLum(img) {
    const c = document.createElement("canvas"); c.width = LW; c.height = LH; const x = c.getContext("2d");
    const s = Math.max(LW / img.width, LH / img.height), w = img.width * s, h = img.height * s;
    x.drawImage(img, (LW - w) / 2, (LH - h) / 2, w, h);
    const d = x.getImageData(0, 0, LW, LH).data, out = new Float32Array(LW * LH);
    for (let i = 0; i < out.length; i++) out[i] = (d[i*4] * .2126 + d[i*4+1] * .7152 + d[i*4+2] * .0722) / 255;
    return out;
  }
  function sizeLab() { [LW, LH] = fitCanvas(lab, px); base = srcImg ? imageLum(srcImg) : sampleLum(); }
  function render() {
    const k = parseFloat(document.getElementById("lab-contrast").value);
    const lum = new Float32Array(base.length); for (let i = 0; i < base.length; i++) lum[i] = (base[i] - .5) * k + .5;
    const palette = pal === "red" ? [INK, RED] : pal === "mono" ? [INK, PAPER] : [INK, RED, PAPER];
    paint(lctx, dither(lum, LW, LH, alg, palette.length), LW, LH, palette);
    document.getElementById("lab-label").textContent = NAMES[alg] + " · " + LW + "×" + LH;
  }
  const group = (attr, set) => document.querySelectorAll("[" + attr + "]").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll("[" + attr + "]").forEach(o => o.setAttribute("aria-pressed", o === b)); set(b.getAttribute(attr)); }));
  group("data-alg", v => { alg = v; render(); });
  group("data-pal", v => { pal = v; render(); });
  group("data-px", v => { px = +v; sizeLab(); render(); });
  document.getElementById("lab-contrast").addEventListener("input", render);
  document.getElementById("lab-file").addEventListener("change", e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { srcImg = im; sizeLab(); render(); }; im.src = r.result; }; r.readAsDataURL(f);
  });
  sizeLab(); render();

  // ---------- copy email ----------
  const btn = document.getElementById("copy-email"), lbl = btn.querySelector(".mono");
  btn.addEventListener("click", () => {
    const text = document.getElementById("email-text").textContent;
    const done = msg => { lbl.textContent = msg; setTimeout(() => lbl.textContent = "Email · click to copy", 1800); };
    const select = () => { const r = document.createRange(); r.selectNodeContents(document.getElementById("email-text")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); done("Selected · press Ctrl+C"); };
    try { navigator.clipboard.writeText(text).then(() => done("Copied"), select); } catch { select(); }
  });

  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { drawBands(); drawPlates(); sizeMizo(); drawMizo(performance.now() / 1000); sizeSar(); drawSar(performance.now() / 1000); sizeLab(); render(); }, 150); });

  // ---------- Spotify now playing (via Lanyard, which reads your Discord presence) ----------
  // To make it live: join the Lanyard Discord server (discord.gg/lanyard), connect Spotify in
  // Discord (Settings > Connections, "Display on profile"), then paste your Discord user ID here.
  const SPOTIFY_DISCORD_ID = "570513146301644802";
  {
    const card = document.getElementById("sp"), art = document.getElementById("sp-art"), actx = art.getContext("2d");
    const $ = id => document.getElementById(id);
    const fmt = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
    const AW = art.width, AH = art.height;
    let track = null, artUrl = null;
    function ditherArt(lum, pal) { paint(actx, dither(lum, AW, AH, "atk", pal.length), AW, AH, pal); }
    function vinyl() {                                          // idle artwork: a dithered record
      const lum = new Float32Array(AW * AH), c = (AW - 1) / 2;
      for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
        const d = Math.hypot(x - c, y - c) / c;
        lum[y * AW + x] = d > 1 ? .08 : d < .18 ? .9 : d < .32 ? .55 : .14 + .1 * Math.sin(d * 40) + .25 * Math.max(0, 1 - Math.hypot(x - c * .6, y - c * .6) / c);
      }
      ditherArt(lum, [INK, GREY, PAPER]);
    }
    function paintCover(im) {                          // the cover keeps its own colours; a light ink screen sits over the shadows
      const c = document.createElement("canvas"); c.width = AW; c.height = AH;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(im, 0, 0, AW, AH);
      const src = x.getImageData(0, 0, AW, AH).data, img = actx.createImageData(AW, AH), out = img.data, CELL = 2, K = .3;
      for (let y = 0; y < AH; y++) for (let xx = 0; xx < AW; xx++) {
        const i = (y * AW + xx) * 4, lum = (src[i] * .2126 + src[i + 1] * .7152 + src[i + 2] * .0722) / 255;
        const thr = B4[(y / CELL | 0) & 3][(xx / CELL | 0) & 3];
        const k = (1 - lum) * .55 > thr ? K : 0;        // dots land in the dark half only, so highlights stay clean
        out[i] = src[i] * (1 - k) + INK[0] * k;
        out[i + 1] = src[i + 1] * (1 - k) + INK[1] * k;
        out[i + 2] = src[i + 2] * (1 - k) + INK[2] * k;
        out[i + 3] = 255;
      }
      actx.putImageData(img, 0, 0);
    }
    function drawCover(im) {
      actx.clearRect(0, 0, AW, AH);
      actx.imageSmoothingQuality = "high";
      try { paintCover(im); } catch (e) { actx.clearRect(0, 0, AW, AH); actx.drawImage(im, 0, 0, AW, AH); }  // no CORS: plain art
    }
    function loadArt(url) {
      if (!url || url === artUrl) return; artUrl = url;
      const attempt = cors => {                        // read the pixels with CORS, retry without it, else the record
        const im = new Image();
        if (cors) im.crossOrigin = "anonymous";
        im.onload = () => drawCover(im);
        im.onerror = () => cors ? attempt(false) : vinyl();
        im.src = url;
      };
      attempt(true);
    }
    function idle(label) {
      track = null; artUrl = null; card.classList.remove("playing"); card.removeAttribute("href");
      $("sp-label").textContent = label || "Spotify"; $("sp-title").textContent = "Not listening right now"; $("sp-artist").textContent = "—";
      $("sp-progress").style.width = "0%"; $("sp-elapsed").textContent = "0:00"; $("sp-duration").textContent = "0:00";
      vinyl();
    }
    function tick() {
      if (!track) return;
      const dur = track.end - track.start, el = Math.min(Date.now() - track.start, dur);
      $("sp-progress").style.width = (el / dur * 100) + "%"; $("sp-elapsed").textContent = fmt(el); $("sp-duration").textContent = fmt(dur);
    }
    async function poll() {
      if (!SPOTIFY_DISCORD_ID) return;
      try {
        const res = await fetch("https://api.lanyard.rest/v1/users/" + SPOTIFY_DISCORD_ID);
        const data = (await res.json()).data, s = data && data.listening_to_spotify && data.spotify;
        if (!s) { if (track || card.classList.contains("playing")) idle(); return; }
        track = { start: s.timestamps.start, end: s.timestamps.end };
        card.classList.add("playing"); card.href = "https://open.spotify.com/track/" + s.track_id;
        $("sp-label").textContent = "Now playing";
        $("sp-title").textContent = s.song; $("sp-artist").textContent = s.artist.replace(/; /g, ", ");
        card.setAttribute("aria-label", "Now playing on Spotify: " + s.song + " by " + s.artist.replace(/; /g, ", "));
        loadArt(s.album_art_url); tick();
      } catch (e) { idle(); }
    }
    idle();
    poll();
    setInterval(() => { if (!document.hidden) poll(); }, 15000);
    setInterval(tick, 1000);
  }

  // ---------- QQI score: count up and fill the bar when it scrolls into view ----------
  const bar = document.getElementById("qqi-bar"), num = document.getElementById("qqi-num"), pct = document.getElementById("qqi-pct");
  const FINAL = 374, MAX = 390;
  function setScore(v) {
    const p = v / MAX * 100, steps = 60;                    // fill in chunky steps, like a progress readout
    bar.style.width = (Math.round(p / 100 * steps) / steps * 100) + "%";
    num.textContent = Math.round(v); pct.textContent = p.toFixed(1) + "%";
  }
  if (!RM && "IntersectionObserver" in window) {
    const meter = bar.parentElement, r = meter.getBoundingClientRect();
    if (r.top > innerHeight) {                              // only reset if it starts off-screen
      setScore(0);
      const io = new IntersectionObserver(es => {
        if (!es[0].isIntersecting) return; io.disconnect();
        meter.classList.add("run");
        const t0 = performance.now(), D = 1800;
        const step = now => { const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3);
          setScore(FINAL * e); if (k < 1) requestAnimationFrame(step); else { setScore(FINAL); meter.classList.remove("run"); } };
        requestAnimationFrame(step);
      }, { threshold: .6 });
      io.observe(meter);
    }
  }
})();
