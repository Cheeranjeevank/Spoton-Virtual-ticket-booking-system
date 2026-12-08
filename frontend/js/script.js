/* ===========================================================
   SpotOn — Global Script
   =========================================================== */

/* ---------- AUTO API DETECTION ---------- */
function getApiBase() {
  const origin = window.location.origin;

  // If served through DevTunnel
  if (origin.includes(".devtunnels.ms")) {
    return origin + "/api";
  }

  // Localhost backend during development
  if (origin.includes("localhost") || origin.includes("127.0.0.1")) {
    return "http://localhost:5507/api";
  }

  // Default (static hosting)
  return origin + "/api";
}

window.API_BASE = getApiBase();
console.log("🌍 API Base:", window.API_BASE);


/* ---------- SOCKET.IO (GLOBAL) ---------- */
function spotonParseJwt(tok) {
  try {
    if (!tok || typeof tok !== "string" || tok.split(".").length < 2) return null;
    const base64 = tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(base64));
  } catch {
    return null;
  }
}

function spotonIsTokenExpired(tok) {
  const payload = spotonParseJwt(tok);
  if (!payload) return true;
  if (typeof payload.exp === "number" && payload.exp * 1000 <= Date.now()) return true;
  return false;
}

function spotonGetValidToken() {
  const tok = localStorage.getItem("token");
  if (!tok || spotonIsTokenExpired(tok)) {
    localStorage.removeItem("token");
    return null;
  }
  return tok;
}

function spotonRedirectToLogin(targetUrl) {
  const fallbackNext = (location.pathname.split("/").pop() || "movies.html") + (location.search || "");
  const rawNext = typeof targetUrl === "string" && targetUrl ? targetUrl : fallbackNext;
  const safe = /^[a-zA-Z0-9_-]+\.html(\?.*)?$/.test(rawNext) ? rawNext : "movies.html";
  location.replace(`login.html?next=${encodeURIComponent(safe)}`);
}

function spotonClearSession() {
  [
    "token", "user", "selectedMovie", "selectedVenue", "selectedScreen",
    "selectedDate", "selectedTime", "selectedSeats", "selectedSnacks", "lastBooking"
  ].forEach(k => localStorage.removeItem(k));
}

window.spotonParseJwt = spotonParseJwt;
window.spotonIsTokenExpired = spotonIsTokenExpired;
window.spotonGetValidToken = spotonGetValidToken;
window.spotonRedirectToLogin = spotonRedirectToLogin;
window.spotonClearSession = spotonClearSession;

let socket = null;
try {
  if (typeof io !== "undefined") {
    socket = io(window.API_BASE.replace("/api", ""), {
      transports: ["websocket", "polling"]
    });
    socket.on("connect", () => {
      const validTok = spotonGetValidToken();
      if (validTok) socket.emit("authenticate", validTok);
    });
  }
} catch (err) {
  console.warn("Socket.IO not available on this page");
}


/* ===========================================================
   AUTH HELPERS
=========================================================== */

function requireAuth() {
  const token = spotonGetValidToken();
  if (!token) {
    spotonRedirectToLogin();
    return null;
  }
  return token;
}

function logout() {
  spotonClearSession();
  location.replace("login.html?switch=1");
}

window.requireAuth = requireAuth;
window.logout = logout;

const logoutBtn = document.getElementById("logoutBtn");
if (logoutBtn && !logoutBtn.dataset.spBound) {
  logoutBtn.dataset.spBound = "1";
  logoutBtn.addEventListener("click", (e) => {
    e.preventDefault();
    logout();
  });
}


/* ===========================================================
   MOBILE NAV MENU (Main HTML)
=========================================================== */
const menuBtn = document.getElementById("menuBtn");
const primaryNav = document.getElementById("primaryNav");

if (menuBtn && primaryNav) {
  menuBtn.addEventListener("click", () => {
    primaryNav.classList.toggle("open");
    menuBtn.setAttribute(
      "aria-expanded",
      primaryNav.classList.contains("open") ? "true" : "false"
    );
  });
}


/* ===========================================================
   THEME TOGGLE
=========================================================== */
function setTheme(light) {
  document.documentElement.classList.toggle("light", light);
  localStorage.setItem("spoton-theme", light ? "light" : "dark");

  // Update theme button emoji if present
  const btns = document.querySelectorAll(".theme");
  btns.forEach(btn => {
    btn.textContent = light ? "☀️" : "🌙";
  });
}

// Load saved theme
(function () {
  const saved = localStorage.getItem("spoton-theme");
  if (saved) document.documentElement.classList.toggle("light", saved === "light");
})();

const themeBtn = document.getElementById("themeBtn");
if (themeBtn) {
  themeBtn.addEventListener("click", () => {
    setTheme(!document.documentElement.classList.contains("light"));
  });
}

const dashThemeBtn = document.getElementById("dashThemeBtn");
if (dashThemeBtn) {
  dashThemeBtn.addEventListener("click", () => {
    setTheme(!document.documentElement.classList.contains("light"));
  });
}


/* ===========================================================
   CONTACT FORM
=========================================================== */
const contactForm = document.getElementById("contactForm");
const formMsg = document.getElementById("formMsg");

if (contactForm && formMsg) {
  contactForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    formMsg.textContent = "Sending...";

    try {
      const res = await fetch(`${window.API_BASE}/contact`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: contactForm.name.value,
          email: contactForm.email.value,
          message: contactForm.message.value
        })
      });

      let data = {};
      try {
        data = await res.json();
      } catch {
        formMsg.textContent = "❌ Invalid server response";
        return;
      }

      formMsg.textContent = res.ok ? "Message sent ✔" : (data.message || "Failed to send");
      if (res.ok) contactForm.reset();
    } catch (err) {
      formMsg.textContent = "Server unreachable";
    }
  });
}


/* ===========================================================
   YEAR FOOTER
=========================================================== */
const yearEl = document.getElementById("year");
if (yearEl) yearEl.textContent = new Date().getFullYear();


/* ===========================================================
   DASHBOARD — USER BOOKINGS
=========================================================== */
async function loadDashboardBookings() {
  const bookingTable = document.getElementById("bookingTable");
  if (!bookingTable) return;

  const token = requireAuth();
  if (!token) return;

  try {
    const res = await fetch(`${window.API_BASE}/bookings`, {
      headers: { Authorization: "Bearer " + token }
    });

    const data = await res.json();
    bookingTable.innerHTML = "";

    if (!data.length) {
      bookingTable.innerHTML = "<p class='muted'>No bookings found.</p>";
      return;
    }

    data.forEach((b) => {
      bookingTable.innerHTML += `
        <tr>
          <td>${b.seat}</td>
          <td>${b.show}</td>
          <td>${new Date(b.createdAt).toLocaleString()}</td>
        </tr>
      `;
    });
  } catch (err) {
    bookingTable.innerHTML = "<p class='muted'>Failed to load bookings</p>";
  }
}

/* Auto-refresh dashboard bookings via Socket.IO */
if (socket) {
  socket.on("bookingCreated", () => {
    if (document.getElementById("bookingTable")) {
      loadDashboardBookings();
    }
  });
}

// Only run if dashboard element exists
if (document.getElementById("bookingTable")) {
  loadDashboardBookings();
}

/* ===========================================================
   GLOBAL THEME INIT (apply on every page load)
=========================================================== */
(function () {
  const saved = localStorage.getItem("spoton-theme");
  if (saved === "light") document.documentElement.classList.add("light");

  // Wire any theme toggle button present on the page
  const toggle = document.getElementById("themeToggle");
  if (toggle) {
    toggle.textContent = document.documentElement.classList.contains("light") ? "☀️" : "🌙";
    toggle.addEventListener("click", () => {
      const isLight = document.documentElement.classList.toggle("light");
      localStorage.setItem("spoton-theme", isLight ? "light" : "dark");
      toggle.textContent = isLight ? "☀️" : "🌙";
    });
  }
})();


/* ===========================================================
   TOAST LOADER — lazy-load toast.js on any page
=========================================================== */
(function () {
  if (typeof window.showToast !== "undefined") return; // already loaded
  const s = document.createElement("script");
  s.src = "js/toast.js";
  document.head.appendChild(s);
})();


/* ===========================================================
   MOBILE BOTTOM NAV INJECTION
=========================================================== */
(function () {
  // Don't inject on login/signup pages
  const noNav = ["login.html", "register.html", "check.html", "verify.html"];
  const page = location.pathname.split("/").pop() || "index.html";
  if (noNav.includes(page)) return;

  // Determine active tab
  function isActive(href) {
    return page === href ? "active" : "";
  }

  const nav = document.createElement("nav");
  nav.className = "sp-mob-nav";
  nav.setAttribute("aria-label", "Mobile navigation");
  nav.innerHTML = `
    <a href="main.html" class="${isActive("main.html")}" id="mn-home">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>
        <polyline points="9 22 9 12 15 12 15 22"/>
      </svg>
      Home
    </a>
    <a href="movies.html" class="${isActive("movies.html")}" id="mn-movies">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect width="20" height="15" x="2" y="4.5" rx="2"/>
        <path d="m10 8 6 4-6 4Z"/>
      </svg>
      Movies
    </a>
    <a href="dashboard.html" class="${isActive("dashboard.html")}" id="mn-bookings">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/>
        <path d="M13 5v2M13 17v2M13 11v2"/>
      </svg>
      Bookings
    </a>
    <a href="dashboard.html#profile" class="" id="mn-profile">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="8" r="5"/>
        <path d="M20 21a8 8 0 0 0-16 0"/>
      </svg>
      Profile
    </a>
  `;
  document.body.appendChild(nav);
})();


/* ===========================================================
   PAGE TRANSITION HELPER
   Usage: spNavigate("target.html")
=========================================================== */
window.spNavigate = function (href) {
  if (document.startViewTransition) {
    document.startViewTransition(() => { location.href = href; });
  } else {
    location.href = href;
  }
};


// End of script