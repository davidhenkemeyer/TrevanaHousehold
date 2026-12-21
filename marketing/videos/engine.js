/**
 * The marketing videos' engine: turns a video's description (its theme,
 * title, setting, feature beats, pricing, and closing card) into a
 * 1920×1080 page whose whole timeline is Web Animations. The title, the
 * setting, and the closing card can run stock footage behind them
 * (footage.mjs); the videos are kept in step with the timeline.
 *
 * Opened normally, it plays (Space pauses, ←/→ seek 2 s, Home restarts).
 * With ?render, it pauses everything and exposes window.__seek(ms) and
 * window.__duration, so render.mjs can capture any frame exactly
 * (__seek returns a promise that settles once every visible clip has
 * reached that frame).
 *
 * Classic script (not a module) so the pages also work from file://.
 */
(function () {
  const EASE = "cubic-bezier(.2,.8,.2,1)";
  const GLASS = 6400;
  const TITLE = 3800;
  const SCENE = 7600;
  const BEAT = 6200;
  const PRICING = 9500;
  const CTA = 5600;
  const OVERLAP = 500;

  const el = (tag, cls, html) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html !== undefined) node.innerHTML = html;
    return node;
  };

  /** Every footage clip: its <video>, the span it shows in, and where it starts. */
  const clips = [];

  function build(cfg) {
    const stage = document.getElementById("stage");
    for (const [k, v] of Object.entries(cfg.theme)) stage.style.setProperty(`--${k}`, v);

    // The timeline: each segment overlaps the next by a crossfade.
    const segs = [];
    let t = 0;
    const add = (len) => {
      const span = [t, t + len];
      t += len - OVERLAP;
      segs.push(span);
      return span;
    };
    const tGlass = cfg.glass ? add(GLASS) : null;
    const tTitle = add(TITLE);
    const tScene = add(SCENE);
    const tBeats = cfg.beats.map((b) => add(b.duration ?? BEAT));
    const tPricing = add(PRICING);
    const tCta = add(CTA);
    const D = tCta[1];

    const o = (ms) => Math.min(1, Math.max(0, ms / D));
    const play = (node, frames) =>
      node.animate(frames, { duration: D, fill: "both", easing: "linear" });

    /** Shown from start to end: fades in moving from `from`, out moving to `to`. */
    function show(node, start, end, opts = {}) {
      const {
        from = "translateY(36px)",
        to = "translateY(-24px)",
        fadeIn = 650,
        fadeOut = 450,
      } = opts;
      const k = [
        { offset: 0, opacity: 0, transform: from },
        { offset: o(start), opacity: 0, transform: from, easing: EASE },
        { offset: o(start + fadeIn), opacity: 1, transform: "none" },
      ];
      if (end >= D) k.push({ offset: 1, opacity: 1, transform: "none" });
      else
        k.push(
          { offset: o(end - fadeOut), opacity: 1, transform: "none", easing: "ease-in" },
          { offset: o(end), opacity: 0, transform: to },
          { offset: 1, opacity: 0, transform: to },
        );
      play(node, k);
    }
    /** A slow push-in over [start, end]. */
    function drift(node, start, end, fromScale, toScale, extra = "") {
      play(node, [
        { offset: 0, transform: `scale(${fromScale}) ${extra}` },
        { offset: o(start), transform: `scale(${fromScale}) ${extra}` },
        { offset: o(end), transform: `scale(${toScale}) ${extra}` },
        { offset: 1, transform: `scale(${toScale}) ${extra}` },
      ]);
    }
    /** Stock footage behind a segment, playing at real speed from `from` seconds. */
    function footage(s, v, span, shade) {
      const wrap = el("div", "zoom footage");
      const video = el("video");
      video.src = v.src;
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      wrap.append(video);
      // First in the segment, so the shade sits above the footage and below the content.
      s.prepend(wrap, el("div", `shade ${shade}`));
      drift(wrap, span[0], span[1], 1.0, 1.06);
      clips.push({ video, start: span[0], end: span[1], from: v.from ?? 0 });
    }
    const segment = (cls, span) => {
      const node = el("div", `seg ${cls}`);
      stage.append(node);
      show(node, span[0], span[1], { from: "none", to: "none", fadeIn: OVERLAP, fadeOut: OVERLAP });
      return node;
    };

    // 0. Cold open, "before and after": the job as people meet it today (a
    // sticky note, an email thread, a napkin), then the same job in the app,
    // then a plain line that answers the mess.
    if (tGlass) {
      const g = cfg.glass;
      const [g0] = tGlass;
      const s = segment(`glass ${g.kind}`, tGlass);
      // The plain world, then the app's own background fades in at the turn.
      const plain = el("div", "plain");
      const themed = el("div", "themed");
      themed.append(blobLayer(cfg));
      s.append(plain, themed);
      play(themed, [
        { offset: 0, opacity: 0 },
        { offset: o(g0 + 2500), opacity: 0, easing: "ease-in-out" },
        { offset: o(g0 + 3400), opacity: 1 },
        { offset: 1, opacity: 1 },
      ]);

      // The object: centred and big, then it moves to the top left and shrinks.
      // It's laid out at its final place; the transform carries it there.
      const obj = el("div", "obj", g.html);
      s.append(obj);
      const W = 680;
      const H = 560;
      const LEFT = 150;
      const TOP = 96;
      const center = `translate(${960 - W / 2 - LEFT}px, ${540 - H / 2 - TOP}px)`;
      play(obj, [
        { offset: 0, opacity: 0, transform: `${center} scale(.92) rotate(-2deg)` },
        {
          offset: o(g0 + 150),
          opacity: 0,
          transform: `${center} scale(.92) rotate(-2deg)`,
          easing: EASE,
        },
        { offset: o(g0 + 800), opacity: 1, transform: `${center} scale(1) rotate(-3deg)` },
        {
          offset: o(g0 + 2500),
          opacity: 1,
          transform: `${center} scale(1.03) rotate(-3deg)`,
          easing: EASE,
        },
        { offset: o(g0 + 3500), opacity: 1, transform: "scale(.5) rotate(-6deg)" },
        { offset: 1, opacity: 1, transform: "scale(.5) rotate(-6deg)" },
      ]);

      // The same job in the app slides in from the right.
      const slot = el("div", "device-slot");
      const device = phone(g);
      slot.append(device.node);
      s.append(slot);
      show(device.node, g0 + 2600, D, { from: "translateX(700px) rotate(4deg)", fadeIn: 900 });
      drift(slot, g0 + 2600, tGlass[1], 1.0, 1.03);

      // The line.
      const line = el("div", "line");
      const h = el("div", "h", g.line.map((l, i) => `<span class="l${i}">${l}</span>`).join(""));
      line.append(h);
      if (g.small) line.append(el("p", "", g.small));
      s.append(line);
      show(h, g0 + 3500, D, { from: "translateY(40px)" });
      if (g.small) show(line.lastChild, g0 + 4200, D);
    }

    // 1. Title
    {
      const s = segment("card-bg title", tTitle);
      if (cfg.titleVideo) footage(s, cfg.titleVideo, tTitle, "tint");
      else glows(s, cfg);
      const icon = el("img", "icon");
      icon.src = cfg.icon;
      const name = el("div", "h name", cfg.name);
      const tag = el("div", "tagline", cfg.tagline);
      s.append(icon, name, tag);
      show(icon, tTitle[0], D, { from: "scale(.6)", fadeIn: 800 });
      show(name, tTitle[0] + 250, D);
      show(tag, tTitle[0] + 650, D);
    }

    // 2. The scene
    {
      const s = segment("scene", tScene);
      if (cfg.scene.video) footage(s, cfg.scene.video, tScene, "lower");
      else {
        const zoom = el("div", "zoom", cfg.scene.svg);
        s.append(zoom);
        drift(zoom, tScene[0], tScene[1], 1.0, 1.07);
      }
      const cap = el(
        "div",
        `caption ${cfg.scene.video ? "lower" : (cfg.scene.captionAt ?? "")}`,
        `<div class="kicker">${cfg.scene.kicker}</div><div class="h">${cfg.scene.title}</div>` +
          (cfg.scene.body ? `<p>${cfg.scene.body}</p>` : ""),
      );
      s.append(cap);
      show(cap, tScene[0] + 900, D, { from: "translateY(50px)" });
    }

    // 3. Feature beats
    cfg.beats.forEach((b, i) => {
      const span = tBeats[i];
      const side = b.side ?? (i % 2 === 0 ? "left" : "right");
      const s = segment(`beat ${side} ${b.device === "laptop" ? "wide" : ""}`, span);
      const back = el("div", "backdrop");
      const [b1, b2] = cfg.blobs;
      back.style.opacity = cfg.blobOpacity;
      back.append(blob(b1, side === "left" ? 1350 : 560, 540, 760));
      back.append(blob(b2, side === "left" ? 1560 : 360, 860, 520));
      s.append(back);

      const copy = el("div", "copy");
      const step = el("div", "step", b.kicker);
      const h = el("div", "h", b.title);
      const p = el("p", "", b.body);
      copy.append(step, h, p);
      if (b.chips) {
        const chips = el("div", "chips");
        for (const c of b.chips) chips.append(el("span", "chip", c));
        copy.append(chips);
        show(chips, span[0] + 900, D);
      }
      s.append(copy);
      show(step, span[0] + 150, D, { from: "translateX(-30px)" });
      show(h, span[0] + 300, D);
      show(p, span[0] + 550, D);

      const slot = el("div", "device-slot");
      const device = b.device === "laptop" ? laptop(b) : phone(b);
      slot.append(device.node);
      s.append(slot);
      show(device.node, span[0] + 200, D, { from: "translateY(80px) scale(.96)", fadeIn: 900 });
      drift(slot, span[0], span[1], 1.0, 1.035);

      if (b.tap) {
        const at = span[0] + b.tap.at;
        const k = device.scale;
        const ripple = el("div", "ripple");
        ripple.style.left = `${b.tap.x * k}px`;
        ripple.style.top = `${b.tap.y * k}px`;
        device.screen.append(ripple);
        play(ripple, [
          { offset: 0, opacity: 0, transform: "scale(.4)" },
          { offset: o(at - 350), opacity: 0, transform: "scale(.4)", easing: "ease-out" },
          { offset: o(at), opacity: 1, transform: "scale(.7)", easing: "ease-out" },
          { offset: o(at + 450), opacity: 0, transform: "scale(1.5)" },
          { offset: 1, opacity: 0, transform: "scale(1.5)" },
        ]);
        if (b.tap.then) {
          const next = el("img");
          next.src = b.tap.then;
          device.screen.append(next);
          play(next, [
            { offset: 0, opacity: 0 },
            { offset: o(at + 150), opacity: 0 },
            { offset: o(at + 350), opacity: 1 },
            { offset: 1, opacity: 1 },
          ]);
        }
      }
    });

    // 4. Pricing
    {
      const s = segment("pricing", tPricing);
      s.append(blobLayer(cfg));
      const h = el("div", "h", cfg.pricing.title);
      const plans = el("div", `plans ${cfg.pricing.plans.length === 3 ? "three" : ""}`);
      cfg.pricing.plans.forEach((p, i) => {
        const card = el("div", `plan ${p.featured ? "featured" : ""}`);
        card.innerHTML =
          (p.badge ? `<div class="badge">${p.badge}</div>` : "") +
          `<div class="h pname">${p.name}</div>` +
          `<div class="price"><b>${p.price}</b><span>${p.per ?? ""}</span></div>` +
          `<div class="alt">${p.alt ?? ""}</div>` +
          `<ul>${p.features
            .map((f) =>
              f.startsWith("~") ? `<li class="soon">${f.slice(1)}</li>` : `<li>${f}</li>`,
            )
            .join("")}</ul>`;
        plans.append(card);
        show(card, tPricing[0] + 350 + i * 220, D, { from: "translateY(60px)" });
      });
      const note = el("div", "note", cfg.pricing.note);
      s.append(h, plans, note);
      show(h, tPricing[0] + 100, D);
      show(note, tPricing[0] + 1300, D);
    }

    // 5. Closing card
    {
      const s = segment("card-bg cta", tCta);
      if (cfg.cta.video) footage(s, cfg.cta.video, tCta, "tint strong");
      else glows(s, cfg);
      const icon = el("img", "icon");
      icon.src = cfg.icon;
      const h = el("div", "h", cfg.cta.title);
      const url = el("div", "url", cfg.cta.url);
      const p = el("p", "", cfg.cta.body);
      const suite = el("div", "suite", "TREVANA · FAMILY · TEAM · FOCUS");
      s.append(icon, h, url, p, suite);
      show(icon, tCta[0] + 100, D, { from: "scale(.7)" });
      show(h, tCta[0] + 300, D);
      show(url, tCta[0] + 650, D, { from: "scale(.9)" });
      show(p, tCta[0] + 950, D);
      show(suite, tCta[0] + 1200, D, { from: "none" });
    }

    start(D);
  }

  // ---------------------------------------------------------- pieces

  function blob(color, x, y, size) {
    const b = el("div", "glow");
    Object.assign(b.style, {
      left: `${x - size / 2}px`,
      top: `${y - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
      background: color,
    });
    return b;
  }
  function blobLayer(cfg) {
    const back = el("div", "backdrop");
    back.style.cssText = "position:absolute;inset:0;overflow:hidden";
    back.style.opacity = cfg.blobOpacity;
    back.append(blob(cfg.blobs[0], 260, 180, 700), blob(cfg.blobs[1], 1700, 940, 700));
    return back;
  }
  function glows(s, cfg) {
    s.append(blob("#ffffff", 1640, 160, 520), blob(cfg.theme.g2, 240, 980, 640));
    for (const g of s.querySelectorAll(".glow")) g.style.opacity = ".22";
  }

  function phone(b) {
    const node = el("div", "phone");
    const screen = el("div", "screen");
    const img = el("img");
    img.src = b.shot;
    screen.append(img);
    node.append(el("div", "notch"), screen);
    return { node, screen, scale: 400 / 390 };
  }
  function laptop(b) {
    const node = el("div", "laptop");
    const lid = el("div", "lid");
    const screen = el("div", "screen");
    const img = el("img");
    img.src = b.shot;
    screen.append(img);
    lid.append(screen);
    node.append(lid, el("div", "base"));
    return { node, screen, scale: 960 / 1440 };
  }

  // ---------------------------------------------------------- playback

  function fit() {
    const stage = document.getElementById("stage");
    const s = Math.min(innerWidth / 1920, innerHeight / 1080);
    stage.style.transform = `scale(${s})`;
    stage.style.left = `${(innerWidth - 1920 * s) / 2}px`;
    stage.style.top = `${(innerHeight - 1080 * s) / 2}px`;
  }

  async function start(D) {
    const render = new URLSearchParams(location.search).has("render");
    const all = () => document.getAnimations();
    window.__duration = D;
    window.__seek = async (ms) => {
      for (const a of all()) {
        a.pause();
        a.currentTime = ms;
      }
      const moving = [];
      for (const c of clips) {
        const t = clipTime(c, ms);
        if (t === null || Math.abs(c.video.currentTime - t) < 0.001) continue;
        moving.push(
          new Promise((resolve) => {
            const done = () => resolve();
            c.video.addEventListener("seeked", done, { once: true });
            setTimeout(done, 3000);
          }),
        );
        c.video.currentTime = t;
      }
      await Promise.all(moving);
      if (moving.length) await new Promise((r) => requestAnimationFrame(() => r()));
    };
    await document.fonts.ready;
    await Promise.all(clips.map((c) => loaded(c.video)));
    await Promise.all([...document.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
    if (render) {
      window.__seek(0);
      window.__ready = true;
      return;
    }
    fit();
    addEventListener("resize", fit);
    const hud = el("div");
    hud.id = "hud";
    document.body.append(hud);
    let paused = false;
    const at = () => all()[0]?.currentTime ?? 0;
    const seek = (ms) => {
      for (const a of all()) {
        a.currentTime = Math.max(0, Math.min(D - 1, ms));
        if (!paused) a.play();
      }
    };
    addEventListener("keydown", (e) => {
      if (e.code === "Space") {
        paused = !paused;
        for (const a of all()) paused ? a.pause() : a.play();
      } else if (e.code === "ArrowRight") seek(at() + 2000);
      else if (e.code === "ArrowLeft") seek(at() - 2000);
      else if (e.code === "Home") seek(0);
      else return;
      e.preventDefault();
    });
    const tick = () => {
      const now = at();
      for (const c of clips) {
        const t = clipTime(c, now);
        if (t === null || paused) {
          c.video.pause();
          if (t !== null && Math.abs(c.video.currentTime - t) > 0.05) c.video.currentTime = t;
          continue;
        }
        if (Math.abs(c.video.currentTime - t) > 0.3) c.video.currentTime = t;
        if (c.video.paused) c.video.play().catch(() => {});
      }
      if (now >= D - 20 && !paused) seek(0); // loop
      hud.textContent = `${(now / 1000).toFixed(1)} / ${(D / 1000).toFixed(1)} s · Space pause · ←/→ seek`;
      requestAnimationFrame(tick);
    };
    tick();
  }

  /** Where clip c should be at timeline time ms, or null when its segment isn't showing. */
  function clipTime(c, ms) {
    if (ms < c.start || ms > c.end) return null;
    const max = (c.video.duration || Infinity) - 0.05;
    return Math.min(max, c.from + (ms - c.start) / 1000);
  }
  function loaded(video) {
    if (video.readyState >= 2) return Promise.resolve();
    return new Promise((resolve) => {
      video.addEventListener("loadeddata", () => resolve(), { once: true });
      video.addEventListener("error", () => resolve(), { once: true });
    });
  }

  window.Video = { build };
})();
