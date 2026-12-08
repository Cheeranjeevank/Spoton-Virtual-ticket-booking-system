import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import cp from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sequelize from "../config/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, "..");

const TEST_PORT = Number(process.env.TEST_PORT || 5599);
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
const userAEmail = `ci_a_${runId}@spoton.test`;
const userBEmail = `ci_b_${runId}@spoton.test`;
const testShow = `CI Smoke Movie ${runId} | CI Cinema Hall | Screen 1 | 2099-12-31 | 07:30 PM`;

let serverProc = null;
let serverLogs = "";
let tokenA = "";
let tokenB = "";
let bookingIdA = "";

async function waitForHealth(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (serverProc && serverProc.exitCode !== null) {
      throw new Error(`Server exited prematurely (${serverProc.exitCode}):\n${serverLogs}`);
    }
    try {
      const r = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(1500) });
      if (r.ok) return await r.json();
    } catch {
      /* waiting for listen */
    }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for /api/health:\n${serverLogs}`);
}

async function api(pathname, options = {}) {
  const res = await fetch(`${BASE_URL}${pathname}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, body };
}

before(async () => {
  serverProc = cp.spawn(process.execPath, ["server.js"], {
    cwd: backendDir,
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      NODE_ENV: "test",
      JWT_SECRET: process.env.JWT_SECRET || "spoton_ci_secret_key"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  serverProc.stdout.on("data", chunk => { serverLogs += chunk.toString(); });
  serverProc.stderr.on("data", chunk => { serverLogs += chunk.toString(); });

  await waitForHealth();
});

after(async () => {
  if (serverProc && serverProc.exitCode === null) {
    serverProc.kill("SIGTERM");
    await new Promise(resolve => {
      const timer = setTimeout(() => {
        if (serverProc.exitCode === null) serverProc.kill("SIGKILL");
        resolve();
      }, 3000);
      serverProc.once("exit", () => { clearTimeout(timer); resolve(); });
    });
  }

  try {
    await sequelize.authenticate();
    await sequelize.query(`DELETE FROM seat_locks WHERE show = :show`, { replacements: { show: testShow } });
    await sequelize.query(`DELETE FROM snack_orders WHERE show = :show`, { replacements: { show: testShow } });
    await sequelize.query(
      `DELETE FROM payments WHERE booking_id IN (SELECT id FROM bookings WHERE show = :show)`,
      { replacements: { show: testShow } }
    );
    await sequelize.query(`DELETE FROM bookings WHERE show = :show`, { replacements: { show: testShow } });
    await sequelize.query(`DELETE FROM users WHERE email IN (:emails)`, {
      replacements: { emails: [userAEmail, userBEmail] }
    });
  } catch (err) {
    console.warn("Cleanup note:", err.message);
  } finally {
    await sequelize.close().catch(() => {});
  }
});

test("GET /api/health reports connected PostgreSQL database", async () => {
  const { status, body } = await api("/api/health");
  assert.equal(status, 200);
  assert.equal(body.status, "ok");
  assert.equal(body.db, "connected");
});

test("GET /api/movies returns auto-seeded active movie catalog", async () => {
  const { status, body } = await api("/api/movies");
  assert.equal(status, 200);
  assert.ok(Array.isArray(body) && body.length >= 1, "Expected seeded movies");
  assert.ok(body[0].title, "Movie should contain title");
});

test("GET /api/theatres returns theatres list without crashing", async () => {
  const { status, body } = await api("/api/theatres");
  assert.equal(status, 200);
  assert.ok(Array.isArray(body));
});

test("Signup enforces 18+ age check, registers two users, logs in, and refreshes JWT", async () => {
  const minorDob = new Date(new Date().getFullYear() - 12, 0, 1).toISOString().slice(0, 10);
  const underage = await api("/api/signup", {
    method: "POST",
    body: JSON.stringify({ name: "Minor", email: `minor_${runId}@spoton.test`, password: "secret123", dob: minorDob })
  });
  assert.equal(underage.status, 400);

  const upA = await api("/api/signup", {
    method: "POST",
    body: JSON.stringify({ name: "CI Tester A", email: userAEmail, password: "password123", dob: "1998-05-10" })
  });
  assert.equal(upA.status, 200);

  const upB = await api("/api/signup", {
    method: "POST",
    body: JSON.stringify({ name: "CI Tester B", email: userBEmail, password: "password123", dob: "1997-08-15" })
  });
  assert.equal(upB.status, 200);

  const loginA = await api("/api/login", {
    method: "POST",
    body: JSON.stringify({ email: userAEmail, password: "password123" })
  });
  assert.equal(loginA.status, 200);
  assert.ok(loginA.body.token);
  tokenA = loginA.body.token;

  const loginB = await api("/api/login", {
    method: "POST",
    body: JSON.stringify({ email: userBEmail, password: "password123" })
  });
  assert.equal(loginB.status, 200);
  tokenB = loginB.body.token;

  const ref = await api("/api/auth/refresh", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}` }
  });
  assert.equal(ref.status, 200);
  assert.ok(ref.body.token);
  tokenA = ref.body.token;
});

test("Seat lock enforces user ownership and blocks conflicting users cleanly", async () => {
  const lockA = await api("/api/seats/lock", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ show: testShow, seat: "C4" })
  });
  assert.equal(lockA.status, 200);

  /* Same user extends own lock cleanly */
  const extendA = await api("/api/seats/lock", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ show: testShow, seat: "C4" })
  });
  assert.equal(extendA.status, 200);

  /* Different user is blocked from stealing lock or unlocking it */
  const lockB = await api("/api/seats/lock", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ show: testShow, seat: "C4" })
  });
  assert.equal(lockB.status, 400);

  const stealUnlockB = await api("/api/seats/unlock", {
    method: "DELETE",
    headers: { Authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ show: testShow, seat: "C4" })
  });
  assert.equal(stealUnlockB.status, 403);
});

test("Booking, snack order, payment, signed HMAC QR ticket, and self-cancel flow end-to-end", async () => {
  const multi = await api("/api/bookings/multi", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({
      show: testShow,
      seats: ["C4"],
      snacks: [{ name: "Classic Combo", qty: 1, price: 299 }]
    })
  });
  assert.equal(multi.status, 200);
  assert.equal(multi.body.booking.length, 1);
  bookingIdA = multi.body.booking[0].id;

  const pay = await api("/api/payment/store", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ bookingIds: [bookingIdA], amount: 479 })
  });
  assert.equal(pay.status, 200);

  const ticket = await api(`/api/ticket/${bookingIdA}`, {
    headers: { Authorization: `Bearer ${tokenA}` }
  });
  assert.equal(ticket.status, 200);
  assert.ok(ticket.body.qr?.startsWith("data:image/png;base64,"));
  assert.ok(ticket.body.ticket?.sig?.length >= 16);
  assert.equal(ticket.body.snacks.length, 1);

  const listA = await api("/api/bookings", {
    headers: { Authorization: `Bearer ${tokenA}` }
  });
  assert.equal(listA.status, 200);
  assert.equal(listA.body[0].amount, 479);

  /* User cancels own booking cleanly */
  const cancelRes = await api(`/api/bookings/${bookingIdA}/cancel`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}` }
  });
  assert.equal(cancelRes.status, 200);

  const seatsAfter = await api(`/api/seats/${encodeURIComponent(testShow)}`, {
    headers: { Authorization: `Bearer ${tokenA}` }
  });
  assert.equal(seatsAfter.status, 200);
  assert.ok(!seatsAfter.body.booked.includes("C4"), "Cancelled seat should be available again");
});
