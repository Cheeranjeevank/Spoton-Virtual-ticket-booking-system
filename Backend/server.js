import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import cors from "cors";
import morgan from "morgan";
import dotenv from "dotenv";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { Server } from "socket.io";
import QRCode from "qrcode";
import sequelize from "./config/db.js";
import { DataTypes, Op } from "sequelize";

dotenv.config();
const app = express();

/* ====================== MIDDLEWARE ====================== */
app.use(express.json());
app.use(cors({ origin: true, credentials: true }));
app.use(morgan("dev"));

const JWT_SECRET = process.env.JWT_SECRET || "spoton_dev_secret_key";

/* ====================== MODELS ====================== */
const Theatre = sequelize.define("Theatre", {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  venue: { type: DataTypes.TEXT, unique: true },
  location: DataTypes.TEXT,
  city: { type: DataTypes.TEXT, allowNull: true },
  latitude: { type: DataTypes.DOUBLE, allowNull: true },
  longitude: { type: DataTypes.DOUBLE, allowNull: true },
  source: { type: DataTypes.TEXT, defaultValue: "SEED" },
  image: DataTypes.TEXT
}, { tableName: "theatres", timestamps: false });

const Movie = sequelize.define("Movie", {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  title: { type: DataTypes.TEXT, unique: true },
  poster: DataTypes.TEXT,
  rating: { type: DataTypes.TEXT, defaultValue: "8.0" },
  duration: { type: DataTypes.TEXT, defaultValue: "2h 15m" },
  genres: { type: DataTypes.ARRAY(DataTypes.TEXT), defaultValue: ["Drama"] },
  language: { type: DataTypes.TEXT, defaultValue: "English" },
  certificate: { type: DataTypes.TEXT, defaultValue: "U/A" },
  release_year: { type: DataTypes.TEXT, defaultValue: "2026" },
  director: { type: DataTypes.TEXT, defaultValue: "Featured Director" },
  synopsis: DataTypes.TEXT,
  full_synopsis: DataTypes.TEXT,
  trailer_url: DataTypes.TEXT,
  cast_json: { type: DataTypes.TEXT, defaultValue: "[]" },
  source: { type: DataTypes.TEXT, defaultValue: "SEED" },
  is_active: { type: DataTypes.BOOLEAN, defaultValue: true }
}, { tableName: "movies", timestamps: true, updatedAt: false });

const Screen = sequelize.define("Screen", {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  name: DataTypes.TEXT,
  tags: DataTypes.ARRAY(DataTypes.TEXT),
  timings: DataTypes.ARRAY(DataTypes.TEXT),
  seats_per_row: { type: DataTypes.INTEGER, defaultValue: 10 }
}, { tableName: "screens", timestamps: false });

const SeatCategory = sequelize.define("SeatCategory", {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  row_name: DataTypes.TEXT,
  category: DataTypes.TEXT,
  price: DataTypes.INTEGER
}, { tableName: "seat_categories", timestamps: false });

const Show = sequelize.define("Show", {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  theatre_id: DataTypes.UUID,
  screen_id: DataTypes.UUID,
  movie_title: DataTypes.TEXT,
  show_date: DataTypes.TEXT,
  timings: { type: DataTypes.ARRAY(DataTypes.TEXT), defaultValue: [] },
  price_multiplier: { type: DataTypes.FLOAT, defaultValue: 1.0 },
  is_active: { type: DataTypes.BOOLEAN, defaultValue: true }
}, { tableName: "shows", timestamps: false });

Theatre.hasMany(Screen, { foreignKey: "theatre_id" });
Screen.belongsTo(Theatre, { foreignKey: "theatre_id" });

Screen.hasMany(SeatCategory, { foreignKey: "screen_id" });
SeatCategory.belongsTo(Screen, { foreignKey: "screen_id" });

Theatre.hasMany(Show, { foreignKey: "theatre_id" });
Show.belongsTo(Theatre, { foreignKey: "theatre_id" });
Screen.hasMany(Show, { foreignKey: "screen_id" });
Show.belongsTo(Screen, { foreignKey: "screen_id" });

const User = sequelize.define("User", {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  name: DataTypes.TEXT,
  email: { type: DataTypes.TEXT, unique: true },
  password: DataTypes.TEXT,
  dob: { type: DataTypes.DATE, allowNull: false },
  role: { type: DataTypes.TEXT, defaultValue: "user" }
}, { tableName: "users", timestamps: false });

const Booking = sequelize.define("Booking", {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  seat: DataTypes.TEXT,
  show: DataTypes.TEXT,
  amount: { type: DataTypes.INTEGER, defaultValue: 0 },
  status: { type: DataTypes.TEXT, defaultValue: "PENDING" }
}, { tableName: "bookings", timestamps: true, updatedAt: false });

User.hasMany(Booking, { foreignKey: "user_id" });
Booking.belongsTo(User, { foreignKey: "user_id" });

const SeatLock = sequelize.define("SeatLock", {
  show: DataTypes.TEXT,
  seat: DataTypes.TEXT,
  user_id: { type: DataTypes.UUID, allowNull: true },
  expires_at: DataTypes.DATE
}, { tableName: "seat_locks", timestamps: false });

const Message = sequelize.define("Message", {
  name: DataTypes.TEXT,
  email: DataTypes.TEXT,
  message: DataTypes.TEXT
}, { tableName: "messages", timestamps: true, createdAt: "created_at", updatedAt: false });

const Payment = sequelize.define("Payment", {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  booking_id: DataTypes.UUID,
  razorpay_payment_id: DataTypes.TEXT,
  razorpay_order_id: DataTypes.TEXT,
  amount: DataTypes.INTEGER,
  status: { type: DataTypes.TEXT, defaultValue: "PAID" }
}, {
  tableName: "payments",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: false
});

const SnackOrder = sequelize.define("SnackOrder", {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  booking_id: { type: DataTypes.UUID, allowNull: true },
  user_id: DataTypes.UUID,
  show: DataTypes.TEXT,
  items_json: DataTypes.TEXT,
  total_amount: { type: DataTypes.INTEGER, defaultValue: 0 },
  status: { type: DataTypes.TEXT, defaultValue: "ORDERED" }
}, { tableName: "snack_orders", timestamps: true, updatedAt: false });

const WaitlistAlert = sequelize.define("WaitlistAlert", {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  show: DataTypes.TEXT,
  user_id: { type: DataTypes.UUID, allowNull: true },
  email: DataTypes.TEXT,
  notified: { type: DataTypes.BOOLEAN, defaultValue: false }
}, { tableName: "waitlist_alerts", timestamps: true, updatedAt: false });

const SplitShare = sequelize.define("SplitShare", {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  token: { type: DataTypes.TEXT, unique: true },
  host_user_id: DataTypes.UUID,
  host_name: DataTypes.TEXT,
  show: DataTypes.TEXT,
  seats_json: DataTypes.TEXT,
  snacks_json: DataTypes.TEXT,
  total_amount: DataTypes.INTEGER,
  per_share_amount: DataTypes.INTEGER,
  share_count: DataTypes.INTEGER,
  paid_count: { type: DataTypes.INTEGER, defaultValue: 0 },
  paid_members_json: { type: DataTypes.TEXT, defaultValue: "[]" },
  status: { type: DataTypes.TEXT, defaultValue: "OPEN" },
  expires_at: DataTypes.DATE
}, { tableName: "split_shares", timestamps: true, updatedAt: false });

/* ====================== HELPERS ====================== */
let io = null;

function signTicketPayload(bookingId, userId, show) {
  return crypto
    .createHmac("sha256", JWT_SECRET)
    .update(`${bookingId}|${userId}|${show}`)
    .digest("hex")
    .slice(0, 24);
}

function verifyTicketSignature(bookingId, userId, show, sig) {
  if (!sig || typeof sig !== "string") return false;
  const expected = signTicketPayload(bookingId, userId, show);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function emitShow(show, event, payload, alsoLobby = false, includeStatsEvent = true) {
  if (!io) return;
  io.to(`show:${show}`).emit(event, payload);
  if (alsoLobby) io.to("lobby").emit(event, payload);
  if (includeStatsEvent) io.emit("showStatsUpdated", { show });
}

async function notifyWaitlistForShow(show, seat) {
  try {
    const waiting = await WaitlistAlert.findAll({
      where: { show, notified: false }
    });
    if (!waiting.length) return;
    await WaitlistAlert.update(
      { notified: true },
      { where: { id: waiting.map(w => w.id) } }
    );
    if (io) {
      const notifiedUserIds = new Set();
      waiting.forEach(w => {
        if (w.user_id && !notifiedUserIds.has(w.user_id)) {
          notifiedUserIds.add(w.user_id);
          io.to(`user:${w.user_id}`).emit("seatAvailableAlert", {
            show,
            seat,
            email: w.email
          });
        }
      });
    }
  } catch (err) {
    console.error("Waitlist notify error:", err);
  }
}

function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isShowtimeLapsed(dateStr, timeSlot) {
  if (!dateStr || !timeSlot) return false;
  const todayIso = getLocalTodayIso();
  if (dateStr < todayIso) return true;
  if (dateStr > todayIso) return false;

  const m = String(timeSlot).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return false;
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const ap = m[3].toUpperCase();
  if (ap === "PM" && hh !== 12) hh += 12;
  if (ap === "AM" && hh === 12) hh = 0;

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return hh * 60 + mm <= nowMinutes + 5;
}

async function resolveShowScreenConfig(showId) {
  let rows = ["A", "B", "C", "D", "E"];
  let seatsPerRow = 8;
  let rowToCategory = { A: "VIP", B: "VIP", C: "Premium", D: "Normal", E: "Normal" };
  let prices = { VIP: 350, Premium: 220, Normal: 150 };
  let screenTags = ["Dolby"];

  const parts = String(showId || "").split(" | ");
  if (parts.length >= 3) {
    const movieTitle = parts[0].trim();
    const venueName = parts[1].trim();
    const screenName = parts[2].trim();
    const dateStr = (parts[3] || "").trim();
    const theatre = await Theatre.findOne({ where: { venue: venueName } });
    if (theatre) {
      const screen = await Screen.findOne({ where: { theatre_id: theatre.id, name: screenName } });
      if (screen) {
        screenTags = Array.isArray(screen.tags) && screen.tags.length ? screen.tags : ["Dolby"];
        let priceMultiplier = 1.0;
        if (movieTitle && dateStr) {
          const customShow = await Show.findOne({
            where: { theatre_id: theatre.id, screen_id: screen.id, movie_title: movieTitle, show_date: dateStr, is_active: true }
          });
          if (customShow && customShow.price_multiplier) priceMultiplier = customShow.price_multiplier;
        }
        const seatCategories = await SeatCategory.findAll({ where: { screen_id: screen.id } });
        if (seatCategories && seatCategories.length > 0) {
          seatsPerRow = screen.seats_per_row || 10;
          rows = [...new Set(seatCategories.map(sc => sc.row_name))].sort();
          rowToCategory = {};
          prices = {};
          seatCategories.forEach(sc => {
            rowToCategory[sc.row_name] = sc.category;
            prices[sc.category] = Math.round(sc.price * priceMultiplier);
          });
        }
      }
    }
  }
  return { rows, seatsPerRow, rowToCategory, prices, screenTags };
}

async function ensureScreensForTheatre(theatreId, venueName) {
  const existingCount = await Screen.count({ where: { theatre_id: theatreId } });
  if (existingCount > 0) return existingCount;

  const upper = String(venueName || "").toUpperCase();
  const hasImax = upper.includes("IMAX") || upper.includes("LUXE") || upper.includes("PVR") || upper.includes("BROADWAY");

  const screen1 = await Screen.create({
    theatre_id: theatreId,
    name: "Audi 1 - Dolby Atmos",
    tags: ["Dolby", "4K"],
    timings: ["10:30 AM", "01:45 PM", "05:00 PM", "08:15 PM", "11:00 PM"],
    seats_per_row: 10
  });
  const rows1 = [
    ["A", "VIP", 360],
    ["B", "VIP", 360],
    ["C", "Premium", 230],
    ["D", "Normal", 160],
    ["E", "Normal", 160]
  ];
  await SeatCategory.bulkCreate(rows1.map(([row_name, category, price]) => ({
    screen_id: screen1.id, row_name, category, price
  })));

  if (hasImax) {
    const screen2 = await Screen.create({
      theatre_id: theatreId,
      name: "Audi 2 - IMAX Laser",
      tags: ["IMAX", "4K"],
      timings: ["11:15 AM", "02:30 PM", "06:15 PM", "09:45 PM"],
      seats_per_row: 12
    });
    const rows2 = [
      ["A", "VIP", 440],
      ["B", "Premium", 280],
      ["C", "Normal", 180],
      ["D", "Normal", 180]
    ];
    await SeatCategory.bulkCreate(rows2.map(([row_name, category, price]) => ({
      screen_id: screen2.id, row_name, category, price
    })));
    return 2;
  }
  return 1;
}

const DEFAULT_MOVIES_SEED = [
  {
    title: "Interstellar",
    poster: "assets/images/interstellar.jpg",
    rating: "8.7",
    duration: "2h 49m",
    genres: ["Sci-Fi", "Adventure"],
    language: "English",
    certificate: "U/A",
    release_year: "2014",
    director: "Christopher Nolan",
    synopsis: "A team of explorers travels through a wormhole in space in an attempt to ensure humanity's survival.",
    full_synopsis: "In Earth's future, a global crop blight and second Dust Bowl are slowly rendering the planet uninhabitable. NASA physicist Professor Brand entrusts former pilot Cooper and a team of researchers to travel through a wormhole to find a habitable home for humanity.",
    trailer_url: "https://www.youtube.com/embed/zSWdZVtXT7E?autoplay=1",
    cast: [
      { name: "Matthew McConaughey", char: "Cooper", emoji: "👨‍🚀" },
      { name: "Anne Hathaway", char: "Brand", emoji: "👩‍🔬" },
      { name: "Jessica Chastain", char: "Murph", emoji: "🧑‍💻" },
      { name: "Michael Caine", char: "Prof. Brand", emoji: "👴" }
    ]
  },
  {
    title: "Inception",
    poster: "assets/images/inception.jpg",
    rating: "8.8",
    duration: "2h 28m",
    genres: ["Sci-Fi", "Thriller"],
    language: "English",
    certificate: "U/A",
    release_year: "2010",
    director: "Christopher Nolan",
    synopsis: "A thief who steals corporate secrets through dream-sharing technology is given the inverse task of planting an idea.",
    full_synopsis: "Dom Cobb is a skilled thief who commits corporate espionage by infiltrating the subconscious of his targets. He is offered a chance at redemption if he can accomplish the impossible: inception, planting an original idea into a target's mind.",
    trailer_url: "https://www.youtube.com/embed/YoHD9XEInc0?autoplay=1",
    cast: [
      { name: "Leonardo DiCaprio", char: "Cobb", emoji: "🕴️" },
      { name: "Joseph G-Levitt", char: "Arthur", emoji: "🎭" },
      { name: "Tom Hardy", char: "Eames", emoji: "🎲" }
    ]
  },
  {
    title: "Oppenheimer",
    poster: "assets/images/oppenheimer.jpg",
    rating: "8.3",
    duration: "3h 0m",
    genres: ["Thriller", "Drama"],
    language: "English",
    certificate: "U/A",
    release_year: "2023",
    director: "Christopher Nolan",
    synopsis: "The story of American scientist J. Robert Oppenheimer and his role in the development of the atomic bomb.",
    full_synopsis: "Written and directed by Christopher Nolan, Oppenheimer is an IMAX epic thriller that chronicles J. Robert Oppenheimer leading the Manhattan Project and confronting the moral consequences of the atomic age.",
    trailer_url: "https://www.youtube.com/embed/uYPbbksJxIg?autoplay=1",
    cast: [
      { name: "Cillian Murphy", char: "Oppenheimer", emoji: "⚛️" },
      { name: "Emily Blunt", char: "Kitty", emoji: "👩‍🔬" },
      { name: "Robert D. Jr.", char: "Strauss", emoji: "🏛️" }
    ]
  },
  {
    title: "Avatar",
    poster: "assets/images/avatar.jpg",
    rating: "7.9",
    duration: "2h 42m",
    genres: ["Sci-Fi", "Adventure"],
    language: "English",
    certificate: "U/A",
    release_year: "2009",
    director: "James Cameron",
    synopsis: "A paraplegic Marine dispatched to the moon Pandora becomes torn between following orders and protecting his new home.",
    full_synopsis: "On the lush alien world of Pandora, Jake Sully bonds with the Na'vi clan through his genetically engineered avatar body and must choose sides in an escalating battle for survival.",
    trailer_url: "https://www.youtube.com/embed/5PSNL1qE6VY?autoplay=1",
    cast: [
      { name: "Sam Worthington", char: "Jake Sully", emoji: "💙" },
      { name: "Zoe Saldana", char: "Neytiri", emoji: "🌿" }
    ]
  },
  {
    title: "Avengers: Endgame",
    poster: "assets/images/endgame.jpg",
    rating: "8.4",
    duration: "3h 1m",
    genres: ["Action", "Adventure"],
    language: "English",
    certificate: "U/A",
    release_year: "2019",
    director: "Anthony & Joe Russo",
    synopsis: "After the devastating events of Infinity War, the remaining Avengers assemble once more to restore balance to the universe.",
    full_synopsis: "Adrift after Thanos' snap, the surviving Avengers devise a daring quantum time-heist to recover the Infinity Stones and bring back half of all life across the cosmos.",
    trailer_url: "https://www.youtube.com/embed/TcMBFSGVi1c?autoplay=1",
    cast: [
      { name: "Robert D. Jr.", char: "Iron Man", emoji: "🦾" },
      { name: "Chris Evans", char: "Captain America", emoji: "🛡️" },
      { name: "Scarlett J.", char: "Black Widow", emoji: "🕷️" }
    ]
  },
  {
    title: "Titanic",
    poster: "assets/images/titanic.jpg",
    rating: "7.9",
    duration: "3h 14m",
    genres: ["Romance", "Drama"],
    language: "English",
    certificate: "U/A",
    release_year: "1997",
    director: "James Cameron",
    synopsis: "A seventeen-year-old aristocrat falls in love with a kind but poor artist aboard the ill-fated R.M.S. Titanic.",
    full_synopsis: "Aboard the maiden voyage of R.M.S. Titanic in 1912, upper-class Rose and free-spirited artist Jack discover an unforgettable romance before disaster strikes in the North Atlantic.",
    trailer_url: "https://www.youtube.com/embed/2e-eXJ6HgkQ?autoplay=1",
    cast: [
      { name: "Leonardo DiCaprio", char: "Jack Dawson", emoji: "🎨" },
      { name: "Kate Winslet", char: "Rose", emoji: "💎" }
    ]
  },
  {
    title: "Jurassic Park",
    poster: "assets/images/jurassicpark.jpg",
    rating: "8.2",
    duration: "2h 7m",
    genres: ["Adventure", "Sci-Fi"],
    language: "English",
    certificate: "U",
    release_year: "1993",
    director: "Steven Spielberg",
    synopsis: "A pragmatic paleontologist visiting a cloned dinosaur island theme park must survive when security systems fail.",
    full_synopsis: "Entrepreneur John Hammond invites scientists to preview a revolutionary wildlife park populated with cloned dinosaurs — until sabotage knocks out every electric fence on Isla Nublar.",
    trailer_url: "https://www.youtube.com/embed/QWBKEmWWL38?autoplay=1",
    cast: [
      { name: "Sam Neill", char: "Dr. Grant", emoji: "🦖" },
      { name: "Laura Dern", char: "Dr. Sattler", emoji: "🌿" },
      { name: "Jeff Goldblum", char: "Malcolm", emoji: "🔬" }
    ]
  },
  {
    title: "The Dark Knight",
    poster: "assets/images/darkknight.jpg",
    rating: "9.0",
    duration: "2h 32m",
    genres: ["Action", "Thriller"],
    language: "English",
    certificate: "U/A",
    release_year: "2008",
    director: "Christopher Nolan",
    synopsis: "When the Joker wreaks chaos on Gotham, Batman faces one of the greatest psychological tests of his mission.",
    full_synopsis: "With Lt. Jim Gordon and DA Harvey Dent, Batman pushes back organized crime in Gotham — until an anarchic criminal mastermind known as the Joker turns the city upside down.",
    trailer_url: "https://www.youtube.com/embed/EXeTwQWrcwY?autoplay=1",
    cast: [
      { name: "Christian Bale", char: "Batman", emoji: "🦇" },
      { name: "Heath Ledger", char: "Joker", emoji: "🃏" },
      { name: "Gary Oldman", char: "Gordon", emoji: "🚔" }
    ]
  },
  {
    title: "Spider-Man: No Way Home",
    poster: "assets/images/spiderman.jpg",
    rating: "8.2",
    duration: "2h 28m",
    genres: ["Action", "Adventure"],
    language: "English",
    certificate: "U/A",
    release_year: "2021",
    director: "Jon Watts",
    synopsis: "With Spider-Man's identity revealed, a fractured spell pulls dangerous foes from across the multiverse into New York.",
    full_synopsis: "After Mysterio exposes Peter Parker's identity, Peter seeks help from Doctor Strange. When the spell breaks open the multiverse, Peter must confront villains from alternate realities.",
    trailer_url: "https://www.youtube.com/embed/JfVOs4VSpmA?autoplay=1",
    cast: [
      { name: "Tom Holland", char: "Peter Parker", emoji: "🕷️" },
      { name: "Zendaya", char: "MJ", emoji: "💜" },
      { name: "Benedict Cumberbatch", char: "Dr. Strange", emoji: "✨" }
    ]
  },
  {
    title: "Dune",
    poster: "assets/images/dune.jpg",
    rating: "8.0",
    duration: "2h 35m",
    genres: ["Sci-Fi", "Adventure"],
    language: "English",
    certificate: "U/A",
    release_year: "2021",
    director: "Denis Villeneuve",
    synopsis: "Paul Atreides must travel to the dangerous desert planet Arrakis to protect the future of his family and people.",
    full_synopsis: "Awarded stewardship of the desert planet Arrakis — the only source of the universe's most precious spice — House Atreides is drawn into a fierce political and ecological struggle.",
    trailer_url: "https://www.youtube.com/embed/8g18jFHCLXk?autoplay=1",
    cast: [
      { name: "Timothée Chalamet", char: "Paul", emoji: "🏜️" },
      { name: "Rebecca Ferguson", char: "Lady Jessica", emoji: "🌙" },
      { name: "Zendaya", char: "Chani", emoji: "⚔️" }
    ]
  }
];

async function ensureDefaultMoviesSeeded() {
  const count = await Movie.count();
  if (count > 0) return;
  for (const m of DEFAULT_MOVIES_SEED) {
    const { cast, ...fields } = m;
    await Movie.findOrCreate({
      where: { title: m.title },
      defaults: {
        ...fields,
        cast_json: JSON.stringify(cast || []),
        source: "SEED",
        is_active: true
      }
    });
  }
}

/* ====================== EXPORT USERS (STAFF/ADMIN ONLY) ====================== */
app.get("/api/export/users", auth, staffOnly, async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: ["id", "name", "email", "dob", "role"],
      order: [["name", "ASC"]]
    });
    res.json(users);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to export users" });
  }
});

/* ====================== AUTH MIDDLEWARE ====================== */
function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ message: "Token missing" });

  try {
    const tok = header.split(" ")[1];
    const decoded = jwt.verify(tok, JWT_SECRET);
    req.user = decoded.id;
    req.userRole = decoded.role;
    req.userName = decoded.name;
    req.userEmail = decoded.email;
    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Token expired" });
    }
    res.status(403).json({ message: "Invalid token" });
  }
}

function optionalAuth(req) {
  const header = req.headers.authorization;
  if (!header) return null;
  try {
    const tok = header.split(" ")[1];
    return jwt.verify(tok, JWT_SECRET);
  } catch {
    return null;
  }
}

function staffOnly(req, res, next) {
  if (!["staff", "admin"].includes(req.userRole))
    return res.status(403).json({ message: "Staff/Admin only" });
  next();
}

/* ====================== AUTH ====================== */
app.post("/api/signup", async (req, res) => {
  const { name, email, password, dob } = req.body;

  function calculateAge(dobVal) {
    const birth = new Date(dobVal);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return age;
  }

  if (!dob || calculateAge(dob) < 18) {
    return res.status(400).json({
      message: "You must be at least 18 years old to register."
    });
  }

  if (!password || password.length < 6)
    return res.status(400).json({ message: "Password too short" });

  if (await User.findOne({ where: { email } }))
    return res.status(400).json({ message: "Email exists" });

  const hashed = await bcrypt.hash(password, 10);
  await User.create({ name, email, password: hashed, dob });

  res.json({ message: "Signup successful" });
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ where: { email } });
  if (!user) return res.status(400).json({ message: "User not found" });

  const ok = await bcrypt.compare(password, user.password);
  if (!ok) return res.status(400).json({ message: "Invalid password" });

  const token = jwt.sign(
    { id: user.id, role: user.role, name: user.name, email: user.email },
    JWT_SECRET,
    { expiresIn: "12h" }
  );

  res.json({ token, user: { name: user.name, role: user.role, email: user.email } });
});

app.post("/api/auth/refresh", auth, async (req, res) => {
  const user = await User.findByPk(req.user, { attributes: ["id", "name", "email", "role"] });
  if (!user) return res.status(404).json({ message: "User not found" });
  const token = jwt.sign(
    { id: user.id, role: user.role, name: user.name, email: user.email },
    JWT_SECRET,
    { expiresIn: "12h" }
  );
  res.json({ token, user: { name: user.name, role: user.role, email: user.email } });
});

/* ====================== ADMIN / STAFF MGMT ====================== */
app.post("/api/admin/promote", auth, staffOnly, async (req, res) => {
  const { email, role } = req.body;
  try {
    const user = await User.findOne({ where: { email } });
    if (!user) return res.status(404).json({ message: "User not found" });

    user.role = role || "staff";
    await user.save();

    res.json({ message: `User ${email} promoted to ${user.role}` });
  } catch {
    res.status(500).json({ message: "Promotion failed" });
  }
});

app.get("/api/admin/bookings", auth, staffOnly, async (req, res) => {
  try {
    const bookings = await Booking.findAll({ order: [["createdAt", "DESC"]] });
    const userIds = [...new Set(bookings.map(b => b.user_id).filter(Boolean))];
    const users = userIds.length ? await User.findAll({ where: { id: userIds } }) : [];
    const userMap = Object.fromEntries(users.map(u => [u.id, u.email]));
    res.json(bookings.map(b => ({ ...b.toJSON(), user_email: userMap[b.user_id] || "—" })));
  } catch {
    res.status(500).json({ message: "Failed to fetch bookings" });
  }
});

app.get("/api/admin/users", auth, staffOnly, async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: ["id", "name", "email", "role"],
      order: [["name", "ASC"]]
    });
    res.json(users);
  } catch (err) {
    console.error("Admin users error:", err);
    res.status(500).json({ message: "Failed to fetch users" });
  }
});

async function cancelBookingRecord(booking) {
  booking.status = "CANCELLED";
  await booking.save();
  emitShow(booking.show, "seatUnlocked", { show: booking.show, seat: booking.seat }, true);
  await notifyWaitlistForShow(booking.show, booking.seat);
}

app.post("/api/admin/bookings/:id/cancel", auth, staffOnly, async (req, res) => {
  try {
    const booking = await Booking.findByPk(req.params.id);
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    await cancelBookingRecord(booking);
    res.json({ message: "Booking cancelled" });
  } catch {
    res.status(500).json({ message: "Cancel failed" });
  }
});

/* User self-cancel endpoint (ownership enforced) */
app.post("/api/bookings/:id/cancel", auth, async (req, res) => {
  try {
    const booking = await Booking.findByPk(req.params.id);
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    if (booking.user_id !== req.user && !["staff", "admin"].includes(req.userRole)) {
      return res.status(403).json({ message: "Not allowed to cancel this booking" });
    }
    if (booking.status === "USED") {
      return res.status(400).json({ message: "Used tickets cannot be cancelled" });
    }
    await cancelBookingRecord(booking);
    res.json({ message: "Booking cancelled" });
  } catch {
    res.status(500).json({ message: "Cancel failed" });
  }
});

/* Admin / Staff: Live Snack Kitchen Orders */
app.get("/api/admin/snacks", auth, staffOnly, async (req, res) => {
  try {
    const orders = await SnackOrder.findAll({ order: [["createdAt", "DESC"]], limit: 50 });
    res.json(orders.map(o => ({
      ...o.toJSON(),
      items: JSON.parse(o.items_json || "[]")
    })));
  } catch {
    res.status(500).json({ message: "Failed to fetch snack orders" });
  }
});

app.post("/api/admin/snacks/:id/status", auth, staffOnly, async (req, res) => {
  try {
    const order = await SnackOrder.findByPk(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found" });
    order.status = req.body.status || "READY";
    await order.save();
    if (io) io.to("staff").emit("kitchenOrderUpdated", order.toJSON());
    res.json({ message: "Updated", order: order.toJSON() });
  } catch {
    res.status(500).json({ message: "Failed to update snack status" });
  }
});

/* ====================== BOOKINGS ====================== */
app.get("/api/bookings", auth, async (req, res) => {
  try {
    const bookings = await Booking.findAll({
      where: { user_id: req.user },
      order: [["createdAt", "DESC"]]
    });
    const ids = bookings.map(b => b.id);
    const payments = ids.length
      ? await Payment.findAll({ where: { booking_id: { [Op.in]: ids } } })
      : [];
    const payByBooking = new Map(payments.map(p => [p.booking_id, p.amount || 0]));

    res.json(bookings.map(b => {
      const json = b.toJSON();
      return {
        ...json,
        amount: json.amount > 0 ? json.amount : (payByBooking.get(json.id) || 0)
      };
    }));
  } catch (err) {
    console.error("Load bookings error:", err);
    res.status(500).json({ message: "Failed to fetch bookings" });
  }
});

/* ====================== SEAT LOCK (FIXED: expiry + ownership + concurrency) ====================== */
app.post("/api/seats/lock", auth, async (req, res) => {
  const { show, seat } = req.body;
  if (!show || !seat) return res.status(400).json({ message: "Missing show or seat" });

  const now = new Date();
  const expires = new Date(now.getTime() + 5 * 60 * 1000);
  const t = await sequelize.transaction();

  try {
    /* 1. Clear expired locks on this seat before checking */
    await SeatLock.destroy({
      where: { show, seat, expires_at: { [Op.lte]: now } },
      transaction: t
    });

    /* 2. Reject if actively booked (excluding CANCELLED) */
    const booked = await Booking.findOne({
      where: { show, seat, status: { [Op.ne]: "CANCELLED" } },
      transaction: t
    });
    if (booked) {
      await t.rollback();
      return res.status(400).json({ message: "Seat already booked" });
    }

    /* 3. Check active lock */
    const activeLock = await SeatLock.findOne({
      where: { show, seat, expires_at: { [Op.gt]: now } },
      transaction: t
    });

    if (activeLock) {
      if (activeLock.user_id && activeLock.user_id === req.user) {
        activeLock.expires_at = expires;
        await activeLock.save({ transaction: t });
        await t.commit();
        return res.json({ message: "Seat lock extended", expires });
      }
      await t.rollback();
      return res.status(400).json({ message: "Seat unavailable" });
    }

    /* 4. Create user-bound lock (protected by unique (show, seat) index) */
    await SeatLock.create({ show, seat, user_id: req.user, expires_at: expires }, { transaction: t });
    await t.commit();

    emitShow(show, "seatLocked", { show, seat, userId: req.user });
    res.json({ message: "Seat locked", expires });
  } catch (err) {
    await t.rollback();
    if (err.name === "SequelizeUniqueConstraintError") {
      return res.status(400).json({ message: "Seat unavailable" });
    }
    console.error("Lock error:", err);
    res.status(500).json({ message: "Failed to lock seat" });
  }
});

app.delete("/api/seats/unlock", auth, async (req, res) => {
  const { show, seat } = req.body;
  if (!show || !seat) return res.status(400).json({ message: "Missing show or seat" });

  const existing = await SeatLock.findOne({ where: { show, seat } });
  if (existing && existing.user_id && existing.user_id !== req.user) {
    return res.status(403).json({ message: "Cannot unlock another user's seat" });
  }

  await SeatLock.destroy({ where: { show, seat } });
  emitShow(show, "seatUnlocked", { show, seat });
  await notifyWaitlistForShow(show, seat);
  res.json({ message: "Seat unlocked" });
});

/* ====================== MULTI-SEAT BOOKING (+ SNACKS PERSISTENCE) ====================== */
app.post("/api/bookings/multi", auth, async (req, res) => {
  const { show, seats, snacks } = req.body;
  if (!show || !Array.isArray(seats) || seats.length === 0) {
    return res.status(400).json({ message: "Show and seats required" });
  }

  const now = new Date();
  const t = await sequelize.transaction();

  try {
    /* Purge expired locks first */
    await SeatLock.destroy({
      where: { show, seat: { [Op.in]: seats }, expires_at: { [Op.lte]: now } },
      transaction: t
    });

    /* Check active non-cancelled bookings */
    const conflict = await Booking.findOne({
      where: {
        show,
        seat: { [Op.in]: seats },
        status: { [Op.ne]: "CANCELLED" }
      },
      transaction: t
    });
    if (conflict) throw new Error(`Seat ${conflict.seat} already booked`);

    /* Check if another user actively holds a lock */
    const otherLock = await SeatLock.findOne({
      where: {
        show,
        seat: { [Op.in]: seats },
        expires_at: { [Op.gt]: now },
        user_id: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: req.user }] }
      },
      transaction: t
    });
    if (otherLock) throw new Error(`Seat ${otherLock.seat} is temporarily locked by another viewer`);

    const cfg = await resolveShowScreenConfig(show);
    const createdBookings = await Booking.bulkCreate(
      seats.map(s => {
        const rowMatch = String(s).match(/^([A-Za-z]+)/);
        const cat = rowMatch ? (cfg.rowToCategory[rowMatch[1]] || "Normal") : "Normal";
        const unitPrice = (cfg.prices[cat] || 150) + 30;
        return { show, seat: s, user_id: req.user, amount: unitPrice };
      }),
      { transaction: t, returning: true }
    );

    let snackOrder = null;
    if (Array.isArray(snacks) && snacks.length > 0 && createdBookings[0]) {
      const snackTotal = snacks.reduce((sum, item) => sum + (Number(item.price) * Number(item.qty || 1)), 0);
      snackOrder = await SnackOrder.create({
        booking_id: createdBookings[0].id,
        user_id: req.user,
        show,
        items_json: JSON.stringify(snacks),
        total_amount: snackTotal,
        status: "ORDERED"
      }, { transaction: t });
    }

    await SeatLock.destroy({ where: { show, seat: { [Op.in]: seats } }, transaction: t });
    await t.commit();

    seats.forEach((seat, idx) =>
      emitShow(show, "bookingCreated", { show, seat }, true, idx === seats.length - 1)
    );
    res.json({ message: "Booking successful", booking: createdBookings, snackOrder });
  } catch (err) {
    await t.rollback();
    res.status(400).json({ message: err.message });
  }
});

/* ====================== PAYMENT ====================== */
app.post("/api/payment/mock", auth, async (req, res) => {
  const { bookingIds } = req.body;

  await Booking.update(
    { status: "PAID" },
    { where: { id: bookingIds, user_id: req.user } }
  );

  res.json({ message: "Payment successful" });
});

app.post("/api/payment/store", auth, async (req, res) => {
  const { bookingIds, razorpay_payment_id, razorpay_order_id, amount } = req.body;
  if (!Array.isArray(bookingIds) || bookingIds.length === 0) {
    return res.status(400).json({ message: "bookingIds required" });
  }

  try {
    const perBookingAmt = Math.round(Number(amount || 0) / bookingIds.length);
    const payments = await Promise.all(
      bookingIds.map(bid =>
        Payment.create({
          booking_id: bid,
          razorpay_payment_id: razorpay_payment_id || `pay_spoton_${crypto.randomBytes(4).toString("hex")}`,
          razorpay_order_id: razorpay_order_id || `order_spoton_${Date.now()}`,
          amount: perBookingAmt,
          status: "PAID"
        })
      )
    );

    const updateFields = { status: "PAID" };
    if (perBookingAmt > 0) updateFields.amount = perBookingAmt;

    await Booking.update(
      updateFields,
      { where: { id: bookingIds, user_id: req.user } }
    );

    res.json({ message: "Payment verified & stored", payments });
  } catch (err) {
    console.error("Payment store error:", err);
    res.status(500).json({ message: "Failed to store payment" });
  }
});

/* ====================== REAL-TIME SPLIT-PAY WITH FRIENDS ====================== */
app.post("/api/split/create", auth, async (req, res) => {
  const { show, seats, snacks, totalAmount, shareCount } = req.body;
  if (!show || !Array.isArray(seats) || seats.length === 0) {
    return res.status(400).json({ message: "Show and seats required" });
  }

  const count = Math.max(2, Math.min(8, Number(shareCount || seats.length || 2)));
  const perShare = Math.ceil(Number(totalAmount || 0) / count);
  const splitToken = crypto.randomBytes(6).toString("hex").toUpperCase();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  try {
    /* Extend seat locks cleanly for 10 min while friends split-pay */
    for (const s of seats) {
      const existing = await SeatLock.findOne({ where: { show, seat: s } });
      if (existing) {
        if (existing.user_id && existing.user_id !== req.user && existing.expires_at > new Date()) {
          return res.status(400).json({ message: `Seat ${s} is held by another user` });
        }
        existing.user_id = req.user;
        existing.expires_at = expiresAt;
        await existing.save();
      } else {
        await SeatLock.create({ show, seat: s, user_id: req.user, expires_at: expiresAt });
      }
      emitShow(show, "seatLocked", { show, seat: s, userId: req.user });
    }

    const split = await SplitShare.create({
      token: splitToken,
      host_user_id: req.user,
      host_name: req.userName || "Host",
      show,
      seats_json: JSON.stringify(seats),
      snacks_json: JSON.stringify(snacks || []),
      total_amount: Number(totalAmount || 0),
      per_share_amount: perShare,
      share_count: count,
      paid_count: 0,
      paid_members_json: "[]",
      status: "OPEN",
      expires_at: expiresAt
    });

    res.json({
      token: split.token,
      perShareAmount: split.per_share_amount,
      shareCount: split.share_count,
      expiresAt: split.expires_at
    });
  } catch (err) {
    console.error("Split create error:", err);
    res.status(500).json({ message: "Failed to create split session" });
  }
});

app.get("/api/split/:token", async (req, res) => {
  try {
    const split = await SplitShare.findOne({ where: { token: req.params.token } });
    if (!split) return res.status(404).json({ message: "Split link not found" });

    const expired = split.status === "OPEN" && split.expires_at && new Date(split.expires_at) <= new Date();
    res.json({
      token: split.token,
      hostName: split.host_name,
      show: split.show,
      seats: JSON.parse(split.seats_json || "[]"),
      snacks: JSON.parse(split.snacks_json || "[]"),
      totalAmount: split.total_amount,
      perShareAmount: split.per_share_amount,
      shareCount: split.share_count,
      paidCount: split.paid_count,
      paidMembers: JSON.parse(split.paid_members_json || "[]"),
      status: expired ? "EXPIRED" : split.status,
      expiresAt: split.expires_at
    });
  } catch {
    res.status(500).json({ message: "Failed to load split session" });
  }
});

app.post("/api/split/:token/pay", async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const split = await SplitShare.findOne({
      where: { token: req.params.token },
      transaction: t,
      lock: t.LOCK.UPDATE
    });
    if (!split) {
      await t.rollback();
      return res.status(404).json({ message: "Split link not found" });
    }
    if (split.status === "COMPLETED") {
      await t.rollback();
      return res.json({ message: "Split already completed!", status: "COMPLETED" });
    }
    if (split.expires_at && new Date(split.expires_at) <= new Date()) {
      split.status = "EXPIRED";
      await split.save({ transaction: t });
      await t.commit();
      return res.status(400).json({ message: "Split link expired — seats were released." });
    }

    const seats = JSON.parse(split.seats_json || "[]");
    const snacks = JSON.parse(split.snacks_json || "[]");

    /* Verify seats are still free BEFORE accepting ANY share payment */
    const conflict = await Booking.findOne({
      where: { show: split.show, seat: { [Op.in]: seats }, status: { [Op.ne]: "CANCELLED" } },
      transaction: t
    });
    if (conflict) {
      await t.rollback();
      return res.status(400).json({ message: `Seat ${conflict.seat} already booked` });
    }
    const otherLock = await SeatLock.findOne({
      where: {
        show: split.show,
        seat: { [Op.in]: seats },
        expires_at: { [Op.gt]: new Date() },
        user_id: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: split.host_user_id }] }
      },
      transaction: t
    });
    if (otherLock) {
      await t.rollback();
      return res.status(400).json({ message: `Seat ${otherLock.seat} is held by another viewer` });
    }

    const caller = optionalAuth(req);
    const payerName = (req.body?.memberName || caller?.name || `Friend #${split.paid_count + 1}`).trim();
    const members = JSON.parse(split.paid_members_json || "[]");

    members.push({
      name: payerName,
      amount: split.per_share_amount,
      paidAt: new Date().toISOString()
    });

    split.paid_count += 1;
    split.paid_members_json = JSON.stringify(members);

    let createdBookings = [];
    if (split.paid_count >= split.share_count) {
      split.status = "COMPLETED";
      const perSeatAmt = seats.length > 0 ? Math.round((split.total_amount || 0) / seats.length) : 0;

      createdBookings = await Booking.bulkCreate(
        seats.map(seat => ({
          show: split.show,
          seat,
          user_id: split.host_user_id,
          amount: perSeatAmt,
          status: "PAID"
        })),
        { transaction: t, returning: true }
      );

      await Promise.all(
        createdBookings.map(b =>
          Payment.create({
            booking_id: b.id,
            razorpay_payment_id: `split_${split.token}_${crypto.randomBytes(3).toString("hex")}`,
            razorpay_order_id: `order_split_${split.token}`,
            amount: perSeatAmt,
            status: "PAID"
          }, { transaction: t })
        )
      );

      if (snacks.length > 0 && createdBookings[0]) {
        const snackTotal = snacks.reduce((sum, i) => sum + Number(i.price) * Number(i.qty || 1), 0);
        await SnackOrder.create({
          booking_id: createdBookings[0].id,
          user_id: split.host_user_id,
          show: split.show,
          items_json: JSON.stringify(snacks),
          total_amount: snackTotal,
          status: "ORDERED"
        }, { transaction: t });
      }

      await SeatLock.destroy({ where: { show: split.show, seat: { [Op.in]: seats } }, transaction: t });
    }

    await split.save({ transaction: t });
    await t.commit();

    if (split.status === "COMPLETED") {
      seats.forEach((seat, idx) =>
        emitShow(split.show, "bookingCreated", { show: split.show, seat }, true, idx === seats.length - 1)
      );
    }
    if (io) {
      io.to(`split:${split.token}`).emit("splitUpdated", {
        token: split.token,
        paidCount: split.paid_count,
        shareCount: split.share_count,
        paidMembers: members,
        status: split.status,
        booking: createdBookings
      });
    }

    res.json({
      message: split.status === "COMPLETED" ? "All shares paid — tickets confirmed!" : "Share paid!",
      paidCount: split.paid_count,
      shareCount: split.share_count,
      paidMembers: members,
      status: split.status,
      booking: createdBookings
    });
  } catch (err) {
    await t.rollback();
    console.error("Split pay error:", err);
    res.status(500).json({ message: "Split payment failed" });
  }
});

/* ====================== WAITLIST ALERTS ====================== */
app.post("/api/waitlist", auth, async (req, res) => {
  const { show } = req.body;
  if (!show) return res.status(400).json({ message: "Show required" });
  try {
    const existing = await WaitlistAlert.findOne({
      where: { show, user_id: req.user, notified: false }
    });
    if (!existing) {
      await WaitlistAlert.create({
        show,
        user_id: req.user,
        email: req.userEmail || "user@spoton.site"
      });
    }
    res.json({ message: "You will be notified immediately if a seat opens!" });
  } catch {
    res.status(500).json({ message: "Failed to join waitlist" });
  }
});

/* ====================== HMAC-SIGNED QR TICKET ====================== */
app.get("/api/ticket/:id", auth, async (req, res) => {
  try {
    const booking = await Booking.findByPk(req.params.id);
    if (!booking || booking.user_id !== req.user)
      return res.status(403).json({ message: "Not allowed" });

    if (!["PAID", "USED"].includes(booking.status))
      return res.status(400).json({ message: "Ticket not paid" });

    const windowStart = new Date(new Date(booking.createdAt).getTime() - 30000);
    const windowEnd   = new Date(new Date(booking.createdAt).getTime() + 30000);

    const related = await Booking.findAll({
      where: {
        user_id: req.user,
        show: booking.show,
        status: { [Op.ne]: "CANCELLED" },
        createdAt: { [Op.between]: [windowStart, windowEnd] }
      }
    });

    const snackOrder = await SnackOrder.findOne({
      where: {
        user_id: req.user,
        show: booking.show,
        [Op.or]: [
          { booking_id: { [Op.in]: related.map(r => r.id) } },
          { createdAt: { [Op.between]: [windowStart, windowEnd] } }
        ]
      }
    });

    const snacks = snackOrder ? JSON.parse(snackOrder.items_json || "[]") : [];
    const showParts = booking.show.split(" | ");
    const movie  = showParts[0] || "SpotOn Movie";
    const venue  = showParts[1] || "";
    const screen = showParts[2] || "";
    const date   = showParts[3] || "";
    const time   = showParts[4] || "";
    const seats  = related.map(b => b.seat);

    const user = await User.findByPk(req.user, { attributes: ["name", "email"] });
    const sig  = signTicketPayload(booking.id, booking.user_id, booking.show);

    const ticketPayload = {
      spoton: true,
      bookingId: booking.id,
      sig,
      movie,
      venue,
      screen,
      date,
      time,
      seats,
      snacks,
      snackStatus: snackOrder?.status || null,
      status: booking.status,
      bookedAt: new Date(booking.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
      passenger: user?.name || "Guest"
    };

    const qr = await QRCode.toDataURL(JSON.stringify(ticketPayload), {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 320,
      color: { dark: "#0f172a", light: "#ffffff" }
    });

    res.json({
      qr,
      ticket: ticketPayload,
      seatCount: seats.length,
      snacks
    });
  } catch (err) {
    console.error("QR Error:", err);
    res.status(500).json({ message: "QR generation failed" });
  }
});

/* ====================== PUBLIC TICKET VIEW ====================== */
app.get("/api/ticket/public/:id", async (req, res) => {
  try {
    const booking = await Booking.findByPk(req.params.id);
    if (!booking) return res.status(404).json({ message: "Ticket not found" });

    const windowStart = new Date(new Date(booking.createdAt).getTime() - 30000);
    const windowEnd = new Date(new Date(booking.createdAt).getTime() + 30000);

    const related = await Booking.findAll({
      where: {
        user_id: booking.user_id,
        show: booking.show,
        status: { [Op.ne]: "CANCELLED" },
        createdAt: { [Op.between]: [windowStart, windowEnd] }
      }
    });

    const showParts = booking.show.split(" | ");
    res.json({
      id: booking.id,
      movie: showParts[0] || "SpotOn Movie",
      venue: showParts[1] || "",
      screen: showParts[2] || "",
      date: showParts[3] || "",
      time: showParts[4] || "",
      seats: related.map(b => b.seat).join(", "),
      status: booking.status
    });
  } catch (err) {
    console.error("Public Ticket Error:", err);
    res.status(500).json({ message: "Failed to load ticket details" });
  }
});

/* ====================== STAFF VERIFY (+ HMAC SIG & KITCHEN PREP ALERT) ====================== */
app.post("/api/ticket/verify", auth, staffOnly, async (req, res) => {
  try {
    const { bookingId, sig } = req.body;
    const target = await Booking.findByPk(bookingId);

    if (!target) return res.status(404).json({ message: "Invalid ticket" });
    if (sig && !verifyTicketSignature(target.id, target.user_id, target.show, sig)) {
      return res.status(400).json({ message: "Tampered or invalid QR signature" });
    }
    if (target.status !== "PAID" && target.status !== "USED")
      return res.status(400).json({ message: "Ticket not valid" });

    const windowStart = new Date(new Date(target.createdAt).getTime() - 30000);
    const windowEnd = new Date(new Date(target.createdAt).getTime() + 30000);

    const related = await Booking.findAll({
      where: {
        user_id: target.user_id,
        show: target.show,
        status: { [Op.ne]: "CANCELLED" },
        createdAt: { [Op.between]: [windowStart, windowEnd] }
      }
    });

    await Booking.update(
      { status: "USED" },
      { where: { id: related.map(r => r.id) } }
    );

    const snackOrder = await SnackOrder.findOne({
      where: {
        user_id: target.user_id,
        show: target.show,
        [Op.or]: [
          { booking_id: { [Op.in]: related.map(r => r.id) } },
          { createdAt: { [Op.between]: [windowStart, windowEnd] } }
        ]
      }
    });

    let snacks = [];
    if (snackOrder) {
      snacks = JSON.parse(snackOrder.items_json || "[]");
      if (snackOrder.status === "ORDERED") {
        snackOrder.status = "PREPARING";
        await snackOrder.save();
        if (io) {
          io.to("staff").emit("kitchenOrder", {
            id: snackOrder.id,
            show: target.show,
            seats: related.map(r => r.seat).join(", "),
            items: snacks,
            status: "PREPARING"
          });
        }
      }
    }

    res.json({
      message: "Ticket Verified Successfully",
      movie: target.show.split(" | ")[0],
      seats: related.map(r => r.seat).join(", "),
      count: related.length,
      status: "USED",
      verifiedSig: Boolean(sig),
      snacks
    });
  } catch (err) {
    console.error("Verify Error:", err);
    res.status(500).json({ message: "Verification failed" });
  }
});

/* ====================== HEALTHCHECK & CONTACT ====================== */
let isDbReady = false;

app.get("/api/health", async (req, res) => {
  try {
    await sequelize.authenticate();
    if (!isDbReady) {
      return res.status(503).json({ status: "starting", db: "migrating" });
    }
    res.json({
      status: "ok",
      db: "connected",
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(503).json({ status: "error", db: "disconnected" });
  }
});

app.post("/api/contact", async (req, res) => {
  const { name, email, message } = req.body;
  await Message.create({ name, email, message });
  res.json({ message: "Message received" });
});

/* ====================== STATIC ====================== */
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
app.use(express.static(path.join(__dirname, "../frontend")));

/* ====================== DYNAMIC MOVIES & TMDB LIVE SYNC ====================== */
app.get("/api/movies", async (req, res) => {
  try {
    await ensureDefaultMoviesSeeded();
    const movies = await Movie.findAll({
      where: { is_active: true },
      order: [["createdAt", "ASC"]]
    });
    res.json(movies.map(m => ({
      id: m.id,
      title: m.title,
      poster: m.poster,
      rating: m.rating,
      duration: m.duration,
      genres: m.genres || [],
      lang: m.language || "English",
      cert: m.certificate || "U/A",
      year: m.release_year || "2026",
      director: m.director || "—",
      synopsis: m.synopsis || "",
      full: m.full_synopsis || m.synopsis || "",
      trailer: m.trailer_url || "",
      cast: JSON.parse(m.cast_json || "[]"),
      source: m.source
    })));
  } catch (err) {
    console.error("Movies API error:", err);
    res.status(500).json({ message: "Failed to load movies" });
  }
});

app.post("/api/admin/movies", auth, staffOnly, async (req, res) => {
  const { title, poster, rating, duration, genres, language, certificate, release_year, director, synopsis, trailer_url } = req.body;
  if (!title) return res.status(400).json({ message: "Movie title required" });
  try {
    const genreArr = Array.isArray(genres)
      ? genres
      : String(genres || "Drama").split(",").map(s => s.trim()).filter(Boolean);
    const [movie] = await Movie.upsert({
      title: title.trim(),
      poster: poster || "assets/images/interstellar.jpg",
      rating: String(rating || "8.0"),
      duration: duration || "2h 15m",
      genres: genreArr,
      language: language || "English",
      certificate: certificate || "U/A",
      release_year: String(release_year || new Date().getFullYear()),
      director: director || "Featured Director",
      synopsis: synopsis || `${title} — Now showing in theatres near you.`,
      full_synopsis: synopsis || `${title} — Experience it in IMAX and Dolby Atmos.`,
      trailer_url: trailer_url || "",
      source: "ADMIN",
      is_active: true
    }, { returning: true });
    if (io) io.emit("moviesUpdated", { title: movie.title });
    res.json({ message: "Movie saved", movie });
  } catch (err) {
    console.error("Admin add movie error:", err);
    res.status(500).json({ message: "Failed to save movie" });
  }
});

app.post("/api/admin/movies/sync-tmdb", auth, staffOnly, async (req, res) => {
  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) {
    return res.status(400).json({
      hasApiKey: false,
      message: "Set TMDB_API_KEY in Backend/.env to pull live Now Playing releases from TMDB."
    });
  }
  try {
    const region = encodeURIComponent(req.body?.region || "IN");
    const r = await fetch(`https://api.themoviedb.org/3/movie/now_playing?api_key=${apiKey}&region=${region}&page=1`, {
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) throw new Error(`TMDB HTTP ${r.status}`);
    const payload = await r.json();
    const list = (payload.results || []).slice(0, 8);
    let synced = 0;
    for (const item of list) {
      await Movie.upsert({
        title: item.title,
        poster: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : "assets/images/interstellar.jpg",
        rating: Number(item.vote_average || 7.5).toFixed(1),
        duration: "2h 20m",
        genres: ["Now Playing"],
        language: (item.original_language || "en").toUpperCase(),
        certificate: item.adult ? "A" : "U/A",
        release_year: String(item.release_date || "").slice(0, 4) || String(new Date().getFullYear()),
        director: "Theatrical Release",
        synopsis: item.overview || item.title,
        full_synopsis: item.overview || item.title,
        trailer_url: "",
        source: "TMDB",
        is_active: true
      });
      synced++;
    }
    if (io) io.emit("moviesUpdated", { synced });
    res.json({ hasApiKey: true, synced, message: `Synced ${synced} live movies from TMDB` });
  } catch (err) {
    console.error("TMDB sync error:", err);
    res.status(502).json({ message: "TMDB sync failed: " + err.message });
  }
});

/* ====================== REAL THEATRE DISCOVERY (OPENSTREETMAP OVERPASS + DIRECTORY) ====================== */
const CITY_COORDS_FALLBACK = {
  coimbatore: { lat: 11.0168, lon: 76.9558, label: "Coimbatore" },
  chennai:    { lat: 13.0827, lon: 80.2707, label: "Chennai" },
  bengaluru:  { lat: 12.9716, lon: 77.5946, label: "Bengaluru" },
  bangalore:  { lat: 12.9716, lon: 77.5946, label: "Bengaluru" },
  mumbai:     { lat: 19.0760, lon: 72.8777, label: "Mumbai" },
  hyderabad:  { lat: 17.3850, lon: 78.4867, label: "Hyderabad" },
  madurai:    { lat: 9.9252,  lon: 78.1198, label: "Madurai" },
  kochi:      { lat: 9.9312,  lon: 76.2673, label: "Kochi" },
  delhi:      { lat: 28.6139, lon: 77.2090, label: "Delhi" }
};

const CURATED_REAL_THEATRES = {
  coimbatore: [
    { venue: "Broadway Cinemas", location: "Avinashi Road, Coimbatore", city: "Coimbatore", latitude: 11.0285, longitude: 77.0268, image: "IMAX.jpeg" },
    { venue: "INOX Prozone Mall", location: "Sathy Road, Coimbatore", city: "Coimbatore", latitude: 11.0558, longitude: 76.9936, image: "INOX.jpeg" },
    { venue: "PVR Brookefields", location: "Krishnasamy Mudaliar Rd, Coimbatore", city: "Coimbatore", latitude: 11.0085, longitude: 76.9598, image: "PVR.jpg" },
    { venue: "KG Cinemas", location: "Race Course, Coimbatore", city: "Coimbatore", latitude: 11.0012, longitude: 76.9688, image: "SATHYAM.png" }
  ],
  chennai: [
    { venue: "SPI Sathyam Cinemas", location: "Royapettah, Chennai", city: "Chennai", latitude: 13.0551, longitude: 80.2581, image: "SATHYAM.png" },
    { venue: "PVR IMAX Palazzo", location: "Vadapalani, Chennai", city: "Chennai", latitude: 13.0500, longitude: 80.2089, image: "IMAX.jpeg" },
    { venue: "Luxe Cinemas", location: "Velachery, Chennai", city: "Chennai", latitude: 12.9906, longitude: 80.2175, image: "PVR.jpg" }
  ],
  bengaluru: [
    { venue: "PVR IMAX Vega City", location: "Bannerghatta Rd, Bengaluru", city: "Bengaluru", latitude: 12.9073, longitude: 77.6010, image: "IMAX.jpeg" },
    { venue: "INOX Garuda Mall", location: "Magrath Rd, Bengaluru", city: "Bengaluru", latitude: 12.9702, longitude: 77.6098, image: "INOX.jpeg" },
    { venue: "Cinepolis Orion Mall", location: "Rajajinagar, Bengaluru", city: "Bengaluru", latitude: 13.0110, longitude: 77.5550, image: "PVR.jpg" }
  ],
  mumbai: [
    { venue: "PVR ICON Phoenix Palladium", location: "Lower Parel, Mumbai", city: "Mumbai", latitude: 18.9949, longitude: 72.8245, image: "PVR.jpg" },
    { venue: "INOX Insignia Atria", location: "Worli, Mumbai", city: "Mumbai", latitude: 18.9956, longitude: 72.8154, image: "INOX.jpeg" },
    { venue: "Cinepolis IMAX Viviana", location: "Thane West, Mumbai", city: "Mumbai", latitude: 19.2089, longitude: 72.9715, image: "IMAX.jpeg" }
  ],
  hyderabad: [
    { venue: "AMB Cinemas", location: "Gachibowli, Hyderabad", city: "Hyderabad", latitude: 17.4562, longitude: 78.3639, image: "IMAX.jpeg" },
    { venue: "Prasads Multiplex", location: "Necklace Road, Hyderabad", city: "Hyderabad", latitude: 17.4128, longitude: 78.4659, image: "SATHYAM.png" },
    { venue: "PVR Next Galleria", location: "Panjagutta, Hyderabad", city: "Hyderabad", latitude: 17.4258, longitude: 78.4486, image: "PVR.jpg" }
  ],
  madurai: [
    { venue: "Vetri Cinemas", location: "Mattuthavani, Madurai", city: "Madurai", latitude: 9.9410, longitude: 78.1556, image: "SATHYAM.png" },
    { venue: "INOX Vishaal De Mall", location: "Chinna Chokikulam, Madurai", city: "Madurai", latitude: 9.9367, longitude: 78.1337, image: "INOX.jpeg" }
  ],
  kochi: [
    { venue: "PVR Lulu Mall", location: "Edappally, Kochi", city: "Kochi", latitude: 10.0266, longitude: 76.3085, image: "PVR.jpg" },
    { venue: "Cinepolis Centre Square", location: "MG Road, Kochi", city: "Kochi", latitude: 9.9746, longitude: 76.2837, image: "IMAX.jpeg" }
  ],
  delhi: [
    { venue: "PVR Director's Cut Ambience", location: "Vasant Kunj, Delhi", city: "Delhi", latitude: 28.5416, longitude: 77.1552, image: "PVR.jpg" },
    { venue: "INOX Insignia Nehru Place", location: "Nehru Place, Delhi", city: "Delhi", latitude: 28.5494, longitude: 77.2517, image: "INOX.jpeg" }
  ]
};

function pickVenueImage(name) {
  const upper = String(name || "").toUpperCase();
  if (upper.includes("INOX")) return "INOX.jpeg";
  if (upper.includes("IMAX") || upper.includes("LUXE") || upper.includes("BROADWAY")) return "IMAX.jpeg";
  if (upper.includes("SATHYAM") || upper.includes("KG") || upper.includes("VETRI")) return "SATHYAM.png";
  return "PVR.jpg";
}

/* ====================== THEATRES & SHOWDATA (WITH OPTIONAL LIVE HEAT STATS) ====================== */
app.get("/api/theatres", async (req, res) => {
  try {
    const cityFilter = String(req.query.city || "").trim();
    let where = {};
    if (cityFilter && cityFilter.toLowerCase() !== "all") {
      where = {
        [Op.or]: [
          { city: { [Op.iLike]: `%${cityFilter}%` } },
          { location: { [Op.iLike]: `%${cityFilter}%` } }
        ]
      };
    }

    let theatres = await Theatre.findAll({
      where,
      attributes: ["id", "venue", "location", "city", "latitude", "longitude", "source", "image"]
    });
    if (theatres.length === 0 && cityFilter && req.query.fallbackAll !== "0") {
      theatres = await Theatre.findAll({
        attributes: ["id", "venue", "location", "city", "latitude", "longitude", "source", "image"]
      });
    }

    const screenCounts = await Promise.all(
      theatres.map(t => Screen.count({ where: { theatre_id: t.id } }))
    );

    res.json(theatres.map((t, i) => ({
      id: t.id,
      name: t.venue,
      location: t.location,
      city: t.city || t.location,
      latitude: t.latitude,
      longitude: t.longitude,
      source: t.source || "SEED",
      screenCount: screenCounts[i] || 0,
      image: t.image
    })));
  } catch (err) {
    console.error("Error fetching theatres:", err);
    res.status(500).json({ message: "Failed to load theatres" });
  }
});

app.post("/api/theatres/discover", auth, async (req, res) => {
  try {
    let { city, lat, lon, radiusMeters } = req.body || {};
    const radius = Math.min(35000, Math.max(3000, Number(radiusMeters || 18000)));
    const cityKey = String(city || "").trim().toLowerCase();

    /* Step 1: Resolve coordinates via Nominatim if only city is provided */
    let resolvedCity = String(city || "").trim();
    if ((!lat || !lon) && resolvedCity) {
      try {
        const nomRes = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(resolvedCity)}`,
          { headers: { "User-Agent": "SpotOnCinemaApp/1.0" }, signal: AbortSignal.timeout(5000) }
        );
        if (nomRes.ok) {
          const nomJson = await nomRes.json();
          if (Array.isArray(nomJson) && nomJson[0]) {
            lat = parseFloat(nomJson[0].lat);
            lon = parseFloat(nomJson[0].lon);
          }
        }
      } catch {
        /* fallback to static coords below */
      }
      if ((!lat || !lon) && CITY_COORDS_FALLBACK[cityKey]) {
        lat = CITY_COORDS_FALLBACK[cityKey].lat;
        lon = CITY_COORDS_FALLBACK[cityKey].lon;
        resolvedCity = CITY_COORDS_FALLBACK[cityKey].label;
      }
    }

    if (!resolvedCity && CITY_COORDS_FALLBACK[cityKey]) {
      resolvedCity = CITY_COORDS_FALLBACK[cityKey].label;
    }

    /* Step 2: Query OpenStreetMap Overpass API for real physical amenity=cinema venues */
    let discovered = [];
    let dataSource = "openstreetmap-live";

    if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))) {
      try {
        const query = `[out:json][timeout:10];(node["amenity"="cinema"](around:${radius},${lat},${lon});way["amenity"="cinema"](around:${radius},${lat},${lon}););out center tags 20;`;
        const ovRes = await fetch("https://overpass-api.de/api/interpreter", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "SpotOnCinemaApp/1.0" },
          body: "data=" + encodeURIComponent(query),
          signal: AbortSignal.timeout(8000)
        });
        if (ovRes.ok) {
          const ovJson = await ovRes.json();
          const els = Array.isArray(ovJson.elements) ? ovJson.elements : [];
          const seenNames = new Set();
          for (const el of els) {
            const name = el.tags?.name?.trim();
            if (!name || seenNames.has(name.toLowerCase())) continue;
            seenNames.add(name.toLowerCase());
            const elLat = el.lat ?? el.center?.lat ?? null;
            const elLon = el.lon ?? el.center?.lon ?? null;
            const area = el.tags?.["addr:suburb"] || el.tags?.["addr:street"] || el.tags?.["addr:city"] || resolvedCity || "Nearby";
            const elCity = el.tags?.["addr:city"] || resolvedCity || area;
            discovered.push({
              venue: name,
              location: area === elCity ? elCity : `${area}, ${elCity}`,
              city: elCity,
              latitude: elLat,
              longitude: elLon,
              image: pickVenueImage(name),
              source: "OSM"
            });
          }
        }
      } catch {
        /* Overpass unreachable or timed out -> fall through cleanly to city directory */
      }
    }

    /* Step 3: Graceful curated directory fallback when Overpass is unreachable or returns 0 hits */
    if (discovered.length === 0) {
      dataSource = "curated-city-directory";
      const lookupKey = cityKey === "bangalore" ? "bengaluru" : cityKey;
      const list = CURATED_REAL_THEATRES[lookupKey] || [
        ...(CURATED_REAL_THEATRES.coimbatore || []),
        ...(CURATED_REAL_THEATRES.chennai || [])
      ];
      discovered = list.map(t => ({ ...t, source: "DIRECTORY" }));
    }

    /* Step 4: Upsert discovered theatres into PostgreSQL + attach screens & seat layouts */
    const saved = [];
    for (const item of discovered.slice(0, 12)) {
      const [theatre, created] = await Theatre.findOrCreate({
        where: { venue: item.venue },
        defaults: {
          venue: item.venue,
          location: item.location,
          city: item.city,
          latitude: item.latitude,
          longitude: item.longitude,
          source: item.source,
          image: item.image
        }
      });
      if (!created && (!theatre.latitude || !theatre.city)) {
        theatre.city = theatre.city || item.city;
        theatre.latitude = theatre.latitude || item.latitude;
        theatre.longitude = theatre.longitude || item.longitude;
        await theatre.save();
      }
      await ensureScreensForTheatre(theatre.id, theatre.venue);
      saved.push({
        name: theatre.venue,
        location: theatre.location,
        city: theatre.city,
        latitude: theatre.latitude,
        longitude: theatre.longitude,
        source: theatre.source,
        image: theatre.image
      });
    }

    if (io) io.emit("showStatsUpdated", { discovered: saved.length });
    res.json({
      source: dataSource,
      count: saved.length,
      theatres: saved,
      message: dataSource === "openstreetmap-live"
        ? `Synced ${saved.length} real theatres from OpenStreetMap!`
        : `Loaded ${saved.length} real cinema halls for ${resolvedCity || "your region"}!`
    });
  } catch (err) {
    console.error("Theatre discovery error:", err);
    res.status(500).json({ message: "Failed to discover real theatres" });
  }
});

app.post("/api/admin/theatres", auth, staffOnly, async (req, res) => {
  const { name, location, city, screenName, tags, timings, seatsPerRow } = req.body;
  if (!name || !location) return res.status(400).json({ message: "Theatre name and location required" });
  try {
    const [theatre] = await Theatre.findOrCreate({
      where: { venue: name.trim() },
      defaults: {
        venue: name.trim(),
        location: location.trim(),
        city: (city || location).trim(),
        source: "ADMIN",
        image: pickVenueImage(name)
      }
    });
    if (screenName) {
      const scr = await Screen.create({
        theatre_id: theatre.id,
        name: screenName.trim(),
        tags: Array.isArray(tags) ? tags : String(tags || "Dolby").split(",").map(s => s.trim()).filter(Boolean),
        timings: Array.isArray(timings) ? timings : String(timings || "10:30 AM, 02:15 PM, 06:30 PM, 09:45 PM").split(",").map(s => s.trim()).filter(Boolean),
        seats_per_row: Number(seatsPerRow || 10)
      });
      await SeatCategory.bulkCreate([
        { screen_id: scr.id, row_name: "A", category: "VIP", price: 360 },
        { screen_id: scr.id, row_name: "B", category: "VIP", price: 360 },
        { screen_id: scr.id, row_name: "C", category: "Premium", price: 240 },
        { screen_id: scr.id, row_name: "D", category: "Normal", price: 160 },
        { screen_id: scr.id, row_name: "E", category: "Normal", price: 160 }
      ]);
    } else {
      await ensureScreensForTheatre(theatre.id, theatre.venue);
    }
    res.json({ message: "Theatre & screen saved", theatre });
  } catch (err) {
    console.error("Admin add theatre error:", err);
    res.status(500).json({ message: "Failed to create theatre" });
  }
});

app.post("/api/admin/shows", auth, staffOnly, async (req, res) => {
  const { theatreName, screenName, movieTitle, showDate, timings, priceMultiplier } = req.body;
  if (!theatreName || !movieTitle || !showDate) {
    return res.status(400).json({ message: "theatreName, movieTitle, and showDate required" });
  }
  try {
    const theatre = await Theatre.findOne({ where: { venue: theatreName.trim() } });
    if (!theatre) return res.status(404).json({ message: "Theatre not found" });
    const screen = screenName
      ? await Screen.findOne({ where: { theatre_id: theatre.id, name: screenName.trim() } })
      : await Screen.findOne({ where: { theatre_id: theatre.id } });
    if (!screen) return res.status(404).json({ message: "Screen not found" });

    const timingArr = Array.isArray(timings)
      ? timings
      : String(timings || "").split(",").map(s => s.trim()).filter(Boolean);

    const existing = await Show.findOne({
      where: { theatre_id: theatre.id, screen_id: screen.id, movie_title: movieTitle.trim(), show_date: showDate.trim() }
    });
    if (existing) {
      existing.timings = timingArr.length ? timingArr : screen.timings;
      existing.price_multiplier = Number(priceMultiplier || 1.0);
      existing.is_active = true;
      await existing.save();
    } else {
      await Show.create({
        theatre_id: theatre.id,
        screen_id: screen.id,
        movie_title: movieTitle.trim(),
        show_date: showDate.trim(),
        timings: timingArr.length ? timingArr : screen.timings,
        price_multiplier: Number(priceMultiplier || 1.0),
        is_active: true
      });
    }
    if (io) io.emit("showStatsUpdated", { theatre: theatreName, movie: movieTitle, date: showDate });
    res.json({ message: "Show schedule published!" });
  } catch (err) {
    console.error("Admin show error:", err);
    res.status(500).json({ message: "Failed to publish show" });
  }
});

app.get("/api/showdata/:venue", async (req, res) => {
  try {
    const venueName = decodeURIComponent(req.params.venue || "").trim();
    const includeStats = req.query.includeStats === "1";
    const movieQuery = (req.query.movie || "").trim();
    const dateQuery = (req.query.date || "").trim();

    const theatre = await Theatre.findOne({ where: { venue: venueName } });
    if (!theatre) return res.json(includeStats ? { screens: {} } : {});

    const screens = await Screen.findAll({
      where: { theatre_id: theatre.id },
      attributes: ["id", "name", "tags", "timings", "seats_per_row"]
    });

    if (!includeStats) {
      const result = {};
      screens.forEach(s => { result[s.name] = s.timings || []; });
      return res.json(result);
    }

    const now = new Date();
    const out = {};

    for (const scr of screens) {
      const catCount = await SeatCategory.count({ where: { screen_id: scr.id } });
      const rowCount = Math.max(catCount, 4);
      const perRow = scr.seats_per_row || 10;
      const totalCapacity = rowCount * perRow;

      let customShow = null;
      if (movieQuery && dateQuery) {
        customShow = await Show.findOne({
          where: {
            theatre_id: theatre.id,
            screen_id: scr.id,
            movie_title: movieQuery,
            show_date: dateQuery,
            is_active: true
          }
        });
      }

      const times = (customShow && Array.isArray(customShow.timings) && customShow.timings.length)
        ? customShow.timings
        : (scr.timings || []);
      const statsByTime = {};

      if (movieQuery && dateQuery) {
        for (const t of times) {
          const sId = `${movieQuery} | ${venueName} | ${scr.name} | ${dateQuery} | ${t}`;
          const lapsed = isShowtimeLapsed(dateQuery, t);
          const bookedCount = await Booking.count({
            where: { show: sId, status: { [Op.ne]: "CANCELLED" } }
          });
          const lockedCount = await SeatLock.count({
            where: { show: sId, expires_at: { [Op.gt]: now } }
          });
          const occupied = Math.min(totalCapacity, bookedCount + lockedCount);
          const pct = totalCapacity > 0 ? Math.round((occupied / totalCapacity) * 100) : 0;
          let status = "Available";
          if (lapsed) status = "Show Passed";
          else if (pct >= 100) status = "Sold Out";
          else if (pct >= 75) status = "Almost Full";
          else if (pct >= 40) status = "Fast Filling";
          statsByTime[t] = { booked: bookedCount, locked: lockedCount, occupied, totalCapacity, pct, status, lapsed };
        }
      }

      out[scr.name] = {
        times,
        tags: scr.tags || ["Dolby"],
        totalCapacity,
        priceMultiplier: customShow?.price_multiplier || 1.0,
        scheduledForMovie: Boolean(customShow),
        statsByTime
      };
    }

    res.json({ screens: out, theatreSource: theatre.source || "SEED" });
  } catch (err) {
    console.error("Showdata error:", err);
    res.status(500).json({ message: "Failed to load show timings" });
  }
});

/* ====================== SEAT MAP ====================== */
app.get("/api/seats/:showId", async (req, res) => {
  try {
    const showId = decodeURIComponent(req.params.showId);
    const caller = optionalAuth(req);
    const now = new Date();

    const bookedRows = await Booking.findAll({
      where: { show: showId, status: { [Op.ne]: "CANCELLED" } },
      attributes: ["seat"]
    });

    const lockedRows = await SeatLock.findAll({
      where: {
        show: showId,
        expires_at: { [Op.gt]: now }
      },
      attributes: ["seat", "user_id", "expires_at"]
    });

    const booked = bookedRows.map(b => b.seat);
    const locked = [];
    const myLocked = [];
    let minMyExpiresAt = null;
    lockedRows.forEach(l => {
      if (caller && l.user_id && l.user_id === caller.id) {
        myLocked.push(l.seat);
        const ts = l.expires_at ? new Date(l.expires_at).getTime() : null;
        if (ts && (!minMyExpiresAt || ts < minMyExpiresAt)) minMyExpiresAt = ts;
      } else {
        locked.push(l.seat);
      }
    });

    const { rows, seatsPerRow, rowToCategory, prices, screenTags } = await resolveShowScreenConfig(showId);

    const seats = [];
    rows.forEach(r => {
      for (let i = 1; i <= seatsPerRow; i++) {
        seats.push(`${r}${i}`);
      }
    });

    res.json({
      seats,
      booked,
      locked,
      myLocked,
      myLockExpiresAt: minMyExpiresAt,
      seatConfig: {
        rows,
        seatsPerRow,
        rowToCategory,
        prices,
        screenTags,
        legendOrder: ["VIP", "Premium", "Normal"],
        maxSeats: 6
      }
    });
  } catch (err) {
    console.error("Seat map error:", err);
    res.status(500).json({ message: "Failed to load seats" });
  }
});

/* ====================== START SERVER + SOCKET ROOMS + EXPIRY SWEEP ====================== */
const PORT = process.env.PORT || 5507;
const server = app.listen(PORT, async () => {
  try {
    await sequelize.authenticate();
    await sequelize.sync();
    /* Safe additive column migrations for existing DB */
    await sequelize.query(`ALTER TABLE seat_locks ADD COLUMN IF NOT EXISTS user_id UUID;`);
    await sequelize.query(`ALTER TABLE theatres ADD COLUMN IF NOT EXISTS city TEXT;`);
    await sequelize.query(`ALTER TABLE theatres ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;`);
    await sequelize.query(`ALTER TABLE theatres ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;`);
    await sequelize.query(`ALTER TABLE theatres ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'SEED';`);
    await sequelize.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS amount INTEGER DEFAULT 0;`);
    /* Clean any duplicate (show, seat) rows before enforcing unique lock index */
    await sequelize.query(`
      DELETE FROM seat_locks a USING seat_locks b
      WHERE a.ctid < b.ctid AND a.show = b.show AND a.seat = b.seat;
    `);
    await sequelize.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_seat_locks_show_seat ON seat_locks (show, seat);`);
    await sequelize.query(`UPDATE theatres SET city = location WHERE city IS NULL AND location IS NOT NULL;`);
    await ensureDefaultMoviesSeeded();
    isDbReady = true;
    console.log(`🚀 Server running on http://localhost:${PORT}`);
  } catch (err) {
    console.error("❌ Server initialization failed:", err);
    process.exit(1);
  }
});

io = new Server(server, { cors: { origin: true } });

io.on("connection", socket => {
  socket.join("lobby");

  socket.on("authenticate", tok => {
    try {
      if (!tok) return;
      const decoded = jwt.verify(tok, JWT_SECRET);
      if (decoded?.id) socket.join(`user:${decoded.id}`);
    } catch { /* ignore invalid socket auth */ }
  });

  socket.on("joinShow", showId => {
    for (const room of socket.rooms) {
      if (room.startsWith("show:")) socket.leave(room);
    }
    if (showId) {
      socket.leave("lobby");
      socket.join(`show:${showId}`);
    }
  });

  socket.on("joinGroup", ({ roomId, name }) => {
    if (!roomId) return;
    const roomKey = `group:${roomId}`;
    socket.join(roomKey);
    const size = io.sockets.adapter.rooms.get(roomKey)?.size || 1;
    io.to(roomKey).emit("groupPresence", { count: size, latestMember: name || "Friend" });
  });

  socket.on("groupHover", ({ roomId, seat, name }) => {
    if (!roomId) return;
    socket.to(`group:${roomId}`).emit("peerHover", { id: socket.id, seat, name: name || "Friend" });
  });

  socket.on("groupSelect", ({ roomId, seats, name }) => {
    if (!roomId) return;
    socket.to(`group:${roomId}`).emit("peerSeats", { id: socket.id, seats: seats || [], name: name || "Friend" });
  });

  socket.on("joinSplit", splitToken => {
    if (splitToken) socket.join(`split:${splitToken}`);
  });

  socket.on("joinStaff", () => {
    socket.join("staff");
  });

  socket.on("disconnecting", () => {
    for (const room of socket.rooms) {
      if (room.startsWith("group:")) {
        const currentSize = io.sockets.adapter.rooms.get(room)?.size || 1;
        socket.to(room).emit("groupPresence", { count: Math.max(0, currentSize - 1) });
      }
    }
  });
});

/* Sweep expired seat locks + abandoned PENDING checkouts every 10s */
const sweepInterval = setInterval(async () => {
  try {
    const now = new Date();
    const expired = await SeatLock.findAll({
      where: { expires_at: { [Op.lte]: now } }
    });
    if (expired.length) {
      await SeatLock.destroy({ where: { expires_at: { [Op.lte]: now } } });
      for (let i = 0; i < expired.length; i++) {
        const row = expired[i];
        emitShow(row.show, "seatUnlocked", { show: row.show, seat: row.seat }, false, i === expired.length - 1);
        await notifyWaitlistForShow(row.show, row.seat);
      }
    }

    /* Release abandoned PENDING bookings older than 10 minutes */
    const tenMinAgo = new Date(now.getTime() - 10 * 60 * 1000);
    const abandoned = await Booking.findAll({
      where: { status: "PENDING", createdAt: { [Op.lte]: tenMinAgo } }
    });
    if (abandoned.length) {
      await Booking.update(
        { status: "CANCELLED" },
        { where: { id: abandoned.map(b => b.id) } }
      );
      for (let i = 0; i < abandoned.length; i++) {
        const row = abandoned[i];
        emitShow(row.show, "seatUnlocked", { show: row.show, seat: row.seat }, true, i === abandoned.length - 1);
        await notifyWaitlistForShow(row.show, row.seat);
      }
    }
  } catch (err) {
    console.error("Lock sweep error:", err);
  }
}, 10000);

if (sweepInterval.unref) sweepInterval.unref();

async function gracefulShutdown(signal) {
  console.log(`Shutting down (${signal})...`);
  clearInterval(sweepInterval);
  server.close(async () => {
    try { await sequelize.close(); } catch { /* ignore */ }
    process.exit(0);
  });
}

process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
