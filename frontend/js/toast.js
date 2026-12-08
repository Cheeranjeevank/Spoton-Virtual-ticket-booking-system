/* =============================================
   SpotOn — Toast Notification System
   Usage:  showToast("Message", "success")
   Types:  success | error | warn | info
   ============================================= */

(function () {
  /* ── Inject container once ─────────────────── */
  function ensureContainer() {
    let c = document.getElementById("sp-toast-container");
    if (!c) {
      c = document.createElement("div");
      c.id = "sp-toast-container";
      Object.assign(c.style, {
        position: "fixed",
        bottom: "80px",
        right: "1.2rem",
        zIndex: "9999",
        display: "flex",
        flexDirection: "column",
        gap: ".55rem",
        pointerEvents: "none"
      });
      document.body.appendChild(c);
    }
    return c;
  }

  /* ── Icon map ──────────────────────────────── */
  const ICONS = {
    success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="18" height="18"><path d="M20 6 9 17l-5-5"/></svg>`,
    error:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="18" height="18"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
    warn:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="18" height="18"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/></svg>`,
    info:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="18" height="18"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4m0-4h.01"/></svg>`
  };

  /* ── Color map ─────────────────────────────── */
  const COLORS = {
    success: { bg: "rgba(16,185,129,.18)", border: "rgba(16,185,129,.45)", icon: "#34d399" },
    error:   { bg: "rgba(239,68,68,.18)",  border: "rgba(239,68,68,.45)",  icon: "#f87171" },
    warn:    { bg: "rgba(245,158,11,.18)", border: "rgba(245,158,11,.45)", icon: "#fbbf24" },
    info:    { bg: "rgba(248,68,100,.18)", border: "rgba(248,68,100,.45)", icon: "#FF6B88" }
  };

  /* ── Core function ─────────────────────────── */
  window.showToast = function (message, type = "info", duration = 3500) {
    const container = ensureContainer();
    const cfg       = COLORS[type] || COLORS.info;
    const icon      = ICONS[type]  || ICONS.info;

    const toast = document.createElement("div");
    toast.setAttribute("role", "alert");
    Object.assign(toast.style, {
      display:        "flex",
      alignItems:     "center",
      gap:            ".65rem",
      padding:        ".7rem 1.1rem",
      borderRadius:   "12px",
      border:         `1px solid ${cfg.border}`,
      background:     cfg.bg,
      backdropFilter: "blur(16px)",
      color:          "#e5e7eb",
      fontSize:       ".88rem",
      fontWeight:     "500",
      fontFamily:     "Inter, system-ui, sans-serif",
      boxShadow:      "0 8px 24px rgba(0,0,0,.35)",
      pointerEvents:  "auto",
      cursor:         "pointer",
      maxWidth:       "320px",
      minWidth:       "220px",
      opacity:        "0",
      transform:      "translateX(30px)",
      transition:     "opacity .25s ease, transform .25s ease"
    });

    toast.innerHTML = `
      <span style="color:${cfg.icon};flex-shrink:0">${icon}</span>
      <span style="flex:1;line-height:1.4">${message}</span>
      <span style="color:rgba(255,255,255,.4);font-size:1rem;flex-shrink:0">×</span>
    `;

    toast.onclick = () => dismiss(toast);
    container.appendChild(toast);

    /* Animate in */
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        toast.style.opacity   = "1";
        toast.style.transform = "translateX(0)";
      });
    });

    /* Auto-dismiss */
    const timer = setTimeout(() => dismiss(toast), duration);

    function dismiss(el) {
      clearTimeout(timer);
      el.style.opacity   = "0";
      el.style.transform = "translateX(30px)";
      setTimeout(() => el.remove(), 260);
    }

    return toast;
  };

})();
