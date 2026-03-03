// ===============================
// ENV
// ===============================
import dotenv from "dotenv";
dotenv.config();

// ===============================
// CORE
// ===============================
import express from "express";
import rateLimit from "express-rate-limit";
import crypto from "crypto";
import qrcodeTerminal from "qrcode-terminal";
import axios from "axios";

// ===============================
// WPPCONNECT
// ===============================
import { create } from "@wppconnect-team/wppconnect";

// ===============================
// APP CONFIG
// ===============================
const app = express();
const PORT = process.env.PORT || 3000;
const DEFAULT_CC = process.env.DEFAULT_CC || "62";
const ADMIN_KEY = process.env.ADMIN_KEY || null;
const WPP_SESSION = process.env.WPP_SESSION || "wa-bot";

const RATE_WINDOW_MS = Number(process.env.RATE_WINDOW_MS || 60_000);
const RATE_MAX = Number(process.env.RATE_MAX || 60);

const SEND_MIN_INTERVAL_MS = Number(process.env.SEND_MIN_INTERVAL_MS || 1500);
const SEND_MAX_INTERVAL_MS = Number(process.env.SEND_MAX_INTERVAL_MS || 4000);
const SEND_PER_JID_COOLDOWN_MS = Number(
  process.env.SEND_PER_JID_COOLDOWN_MS || 20_000,
);
const SEND_MAX_PER_MINUTE = Number(process.env.SEND_MAX_PER_MINUTE || 30);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const apiLimiter = rateLimit({
  windowMs: RATE_WINDOW_MS,
  max: RATE_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      status: false,
      message: "Rate limit exceeded",
    });
  },
});

app.use(apiLimiter);

// ===============================
// TOKEN SYSTEM
// ===============================
let currentToken = null;
let tokenExpiry = null;

function generateToken() {
  currentToken = crypto.randomBytes(16).toString("hex");
  tokenExpiry = Date.now() + 5 * 60 * 1000;
  console.log("Token:", currentToken);
}

generateToken();
setInterval(generateToken, 5 * 60 * 1000);

app.get("/generate-token", (_req, res) => {
  if (ADMIN_KEY) {
    const adminKey = _req.headers["x-admin-key"];
    if (!adminKey || adminKey !== ADMIN_KEY) {
      return res.status(401).json({
        status: false,
        message: "Unauthorized",
      });
    }
  } else {
    console.warn("ADMIN_KEY not set; /generate-token is not protected");
  }

  res.json({
    status: true,
    token: currentToken,
    expiresAt: new Date(tokenExpiry).toISOString(),
  });
});

function verifyToken(req, res, next) {
  const token = req.headers["x-api-token"] || req.headers["x-api-key"];

  if (!token || token !== currentToken || Date.now() > tokenExpiry) {
    return res.status(401).json({
      status: false,
      message: "Unauthorized",
    });
  }
  next();
}

// ===============================
// WPPCONNECT CONNECTION
// ===============================
let client = null;
let isReady = false;
let reconnectAttempts = 0;
const RECONNECT_BASE_MS = 2000;
const RECONNECT_MAX_MS = 60_000;

const READY_STATUSES = new Set(["isLogged", "qrReadSuccess"]);
const NOT_READY_STATUSES = new Set([
  "notLogged",
  "browserClose",
  "serverClose",
  "autocloseCalled",
  "desconnectedMobile",
  "qrReadFail",
]);

function getReconnectDelayMs() {
  const exp = Math.min(reconnectAttempts, 6);
  const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** exp);
  return delay;
}

async function startWA() {
  try {
    client = await create({
      session: WPP_SESSION,
      autoClose: 0,
      logQR: true,
      catchQR: (_base64Qr, asciiQR, _attempts, urlCode) => {
        if (asciiQR) {
          console.log(asciiQR);
        }
        if (urlCode) {
          qrcodeTerminal.generate(urlCode, { small: true });
        }
      },
      statusFind: (statusSession) => {
        if (READY_STATUSES.has(statusSession)) {
          isReady = true;
          reconnectAttempts = 0;
          console.log("WPPConnect connected:", statusSession);
          return;
        }

        if (NOT_READY_STATUSES.has(statusSession)) {
          isReady = false;
          console.log("WPPConnect status:", statusSession);
        }
      },
    });

    isReady = true;
  } catch (err) {
    isReady = false;
    reconnectAttempts += 1;
    const delay = getReconnectDelayMs();
    console.log("WPPConnect init failed:", err?.message || err);
    console.log(`Reconnecting in ${delay}ms (attempt ${reconnectAttempts})`);
    setTimeout(() => startWA(), delay);
  }
}

startWA();

// ===============================
// HEALTH
// ===============================
app.get("/health", (_req, res) => {
  res.json({ status: true, isReady });
});

// ===============================
// NORMALIZE JID
// ===============================
function normalizeJid(num) {
  if (num.endsWith("@g.us")) return num;

  let digits = num.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = DEFAULT_CC + digits.slice(1);

  return digits + "@c.us";
}

function normalizeGroupJid(id) {
  if (id.endsWith("@g.us")) return id;
  return id + "@g.us";
}

// ===============================
// SEND QUEUE + THROTTLE
// ===============================
const sendQueue = [];
let isSending = false;
const lastSentAtByJid = new Map();
let sendWindow = [];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function canSendNow(jid) {
  const now = Date.now();
  const lastAt = lastSentAtByJid.get(jid) || 0;
  if (now - lastAt < SEND_PER_JID_COOLDOWN_MS) return false;

  sendWindow = sendWindow.filter((t) => now - t < 60_000);
  if (sendWindow.length >= SEND_MAX_PER_MINUTE) return false;

  return true;
}

async function processSendQueue() {
  if (isSending) return;
  isSending = true;

  while (sendQueue.length > 0) {
    const job = sendQueue.shift();
    const { jid, run, resolve, reject } = job;

    while (!canSendNow(jid)) {
      await sleep(1000);
    }

    try {
      await run();
      const now = Date.now();
      lastSentAtByJid.set(jid, now);
      sendWindow.push(now);
      const delay = randomInt(SEND_MIN_INTERVAL_MS, SEND_MAX_INTERVAL_MS);
      await sleep(delay);
      resolve();
    } catch (err) {
      reject(err);
    }
  }

  isSending = false;
}

function enqueueSend(jid, run) {
  return new Promise((resolve, reject) => {
    sendQueue.push({ jid, run, resolve, reject });
    processSendQueue().catch(reject);
  });
}

// ===============================
// CHECK NUMBER
// ===============================
app.post("/check-number", verifyToken, async (req, res) => {
  const { number } = req.body;

  if (!number) {
    return res.status(400).json({
      status: false,
      message: "Missing number",
    });
  }

  if (!isReady || !client) {
    return res.status(503).json({
      status: false,
      message: "WhatsApp not connected",
    });
  }

  try {
    const jid = normalizeJid(number);
    const profile = await client.checkNumberStatus(jid);
    const registered = Boolean(
      profile?.canReceiveMessage ?? profile?.numberExists ?? false,
    );

    res.json({
      status: true,
      number,
      jid,
      registered,
      profile,
    });
  } catch (err) {
    res.status(500).json({
      status: false,
      message: err.message,
    });
  }
});

// ===============================
// CHECK GROUP
// ===============================
app.post("/check-group", verifyToken, async (req, res) => {
  const { groupId } = req.body;

  if (!groupId) {
    return res.status(400).json({
      status: false,
      message: "Missing groupId",
    });
  }

  if (!isReady || !client) {
    return res.status(503).json({
      status: false,
      message: "WhatsApp not connected",
    });
  }

  try {
    const jid = normalizeGroupJid(groupId);
    const groups = await client.getAllGroups();
    const group = Array.isArray(groups)
      ? groups.find((g) => g?.id?._serialized === jid || g?.id === jid)
      : null;

    if (!group) {
      return res.status(404).json({
        status: false,
        message: "Group not found or bot is not a member",
      });
    }

    const members = await client.getGroupMembers(jid);

    res.json({
      status: true,
      group: {
        id: group?.id?._serialized || group?.id || jid,
        subject: group?.name || group?.subject || group?.formattedTitle || null,
        owner: group?.owner || null,
        participants: Array.isArray(members) ? members.length : 0,
      },
    });
  } catch (err) {
    res.status(404).json({
      status: false,
      message: "Group not found or bot is not a member",
      error: err.message,
    });
  }
});

// ===============================
// LIST GROUPS
// ===============================
app.get("/list-groups", verifyToken, async (_req, res) => {
  if (!isReady || !client) {
    return res.status(503).json({
      status: false,
      message: "WhatsApp not connected",
    });
  }

  try {
    const groups = await client.getAllGroups();
    const result = Array.isArray(groups)
      ? groups.map((g) => ({
          id: g?.id?._serialized || g?.id || null,
          subject: g?.name || g?.subject || g?.formattedTitle || null,
        }))
      : [];

    res.json({
      status: true,
      total: result.length,
      groups: result,
    });
  } catch (err) {
    res.status(500).json({
      status: false,
      message: err.message,
    });
  }
});

// ===============================
// SEND MESSAGE
// ===============================
app.post("/send-message", verifyToken, async (req, res) => {
  const { number, message, imageUrl } = req.body;

  if (!number) {
    return res.status(400).json({
      status: false,
      message: "Missing number",
    });
  }

  if (!isReady || !client) {
    return res.status(503).json({
      status: false,
      message: "WhatsApp not connected",
    });
  }

  try {
    const jid = normalizeJid(number);

    if (imageUrl) {
      await enqueueSend(jid, async () => {
        const response = await axios.get(imageUrl, {
          responseType: "arraybuffer",
        });

        const contentType =
          response.headers["content-type"] || "image/jpeg";
        const base64 = Buffer.from(response.data).toString("base64");
        const dataUrl = `data:${contentType};base64,${base64}`;

        await client.sendImage(jid, dataUrl, "image", message || "");
      });

      return res.json({
        status: true,
        message: "Image message sent",
        to: jid,
      });
    }

    if (!message) {
      return res.status(400).json({
        status: false,
        message: "Missing message",
      });
    }

    await enqueueSend(jid, async () => {
      await client.sendText(jid, message);
    });

    res.json({
      status: true,
      message: "Text message sent",
      to: jid,
    });
  } catch (err) {
    res.status(500).json({
      status: false,
      message: err.message,
    });
  }
});

// ===============================
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});