export function setupPanel({ closeRoom, resizeMap }) {
  const $ = (selector) => document.querySelector(selector);
  // the room panel opens in the middle of the screen (half the screen wide) or docked to the right edge; either way it follows the window as it is resized.
  // Drag its edge(s) for another share of the screen (double-click resets); the share and the placement are remembered.
  (() => {
    const P = $("#panel"),
      R = document.documentElement,
      MIN = 320,
      SMALL = 700;
    const get = (k) => {
        try {
          return localStorage.getItem(k);
        } catch (e) {
          return null;
        }
      },
      put = (k, v) => {
        try {
          v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
        } catch (e) {}
      };
    const mkGrip = (id, label) => {
      const g = document.createElement("div");
      g.className = "pgrip";
      g.id = id;
      g.tabIndex = 0;
      g.setAttribute("role", "separator");
      g.setAttribute("aria-orientation", "vertical");
      g.setAttribute("aria-label", label);
      g.title = "Drag to resize (double-click to reset)";
      P.append(g);
      return g;
    };
    const GL = mkGrip("pgrip", "Resize the panel"),
      GR = mkGrip("pgripR", "Resize the panel");
    const back = document.createElement("div");
    back.id = "pback";
    P.before(back);
    back.addEventListener("click", () => closeRoom());
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "x pm";
    $(".ph").insertBefore(btn, $("#close"));
    let ratio = +get("pwr") || null;
    if (ratio && (ratio <= 0 || ratio >= 1)) ratio = null;
    let mode = get("pmode") === "dock" ? "dock" : "mid";
    const isMid = () => mode === "mid" && innerWidth >= SMALL,
      maxR = () => (isMid() ? 0.96 : 0.85);
    const clampR = (r) => Math.max(Math.min(MIN / innerWidth, maxR()), Math.min(maxR(), r));
    function layout() {
      const m = isMid();
      P.classList.toggle("mid", m);
      document.body.classList.toggle("pmid", m);
      btn.textContent = m ? "⇥" : "▣";
      btn.title = m ? "Dock to the side" : "Open in the middle";
      btn.setAttribute("aria-label", btn.title);
      btn.style.display = innerWidth >= SMALL ? "" : "none";
      if (ratio == null) R.style.removeProperty("--pw");
      else R.style.setProperty("--pw", (clampR(ratio) * 100).toFixed(2) + "vw");
    }
    function save() {
      put("pwr", ratio == null ? null : ratio.toFixed(4));
    }
    btn.onclick = () => {
      mode = mode === "mid" ? "dock" : "mid";
      put("pmode", mode);
      layout();
    };
    layout();
    addEventListener("resize", layout);
    new ResizeObserver(() => {
      resizeMap();
    }).observe(P); // the map inside redraws as the panel changes size
    const cur = () => P.getBoundingClientRect().width / innerWidth;
    function wire(g, fromX) {
      g.addEventListener("pointerdown", (e) => {
        if (innerWidth < SMALL) return;
        g.setPointerCapture(e.pointerId);
        g.classList.add("drag");
        P.classList.add("sizing");
        e.preventDefault();
      });
      g.addEventListener("pointermove", (e) => {
        if (g.hasPointerCapture(e.pointerId)) {
          ratio = clampR(fromX(e.clientX));
          layout();
        }
      });
      const end = (e) => {
        if (!g.hasPointerCapture(e.pointerId)) return;
        g.releasePointerCapture(e.pointerId);
        g.classList.remove("drag");
        P.classList.remove("sizing");
        save();
      };
      g.addEventListener("pointerup", end);
      g.addEventListener("pointercancel", end);
      g.addEventListener("dblclick", () => {
        ratio = null;
        save();
        layout();
      });
      g.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const widen = (g === GL) === (e.key === "ArrowLeft");
        ratio = clampR(cur() + (widen ? 0.03 : -0.03));
        save();
        layout();
      });
    }
    wire(GL, (x) =>
      isMid() ? (2 * (innerWidth / 2 - x)) / innerWidth : (innerWidth - x) / innerWidth,
    ); // left edge: docked = distance to the right edge; centered = both edges move together
    wire(GR, (x) => (2 * (x - innerWidth / 2)) / innerWidth);
  })();
  (() => {
    const H = $("#panel .ph");
    let s = null;
    H.addEventListener("pointerdown", (e) => {
      if (innerWidth < 700 && e.pointerType === "touch" && !e.target.closest("button"))
        s = { y: e.clientY, x: e.clientX };
    });
    H.addEventListener("pointerup", (e) => {
      if (s && e.clientY - s.y > 60 && Math.abs(e.clientX - s.x) < 80) closeRoom();
      s = null;
    });
    H.addEventListener("pointercancel", () => {
      s = null;
    });
  })();
}
