import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

const app = express();
app.use(express.json({ limit: "256kb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// ==================== LIVE MULTIPLAYER ROOM & LOBBY RELAY ====================
const ROOM_CODE_RE = /^[A-Z0-9]{4,8}$/;
const MAX_ACTIVE_ROOMS = 500;
const ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

interface StoredRoomRecord {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  state: any;
  lastTouchedAt: number;
  clients: Set<express.Response>;
}

const activeRooms = new Map<string, StoredRoomRecord>();

function pruneStaleRooms() {
  const now = Date.now();
  for (const [code, rec] of activeRooms.entries()) {
    if (now - rec.lastTouchedAt > ROOM_TTL_MS && rec.clients.size === 0) {
      activeRooms.delete(code);
    }
  }
  if (activeRooms.size > MAX_ACTIVE_ROOMS) {
    const oldest = Array.from(activeRooms.entries()).sort(
      (a, b) => a[1].lastTouchedAt - b[1].lastTouchedAt
    );
    const excess = activeRooms.size - MAX_ACTIVE_ROOMS;
    for (let i = 0; i < excess; i++) {
      activeRooms.delete(oldest[i][0]);
    }
  }
}

function broadcastRoomEvent(code: string, payload: unknown) {
  const rec = activeRooms.get(code);
  if (!rec || rec.clients.size === 0) return;
  const frame = `data: ${JSON.stringify(payload)}\n\n`;
  for (const clientRes of rec.clients) {
    try {
      clientRes.write(frame);
    } catch {
      rec.clients.delete(clientRes);
    }
  }
}

app.get("/api/rooms/:code", (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  if (!ROOM_CODE_RE.test(code)) {
    res.status(400).json({ error: "Invalid room code." });
    return;
  }
  pruneStaleRooms();
  const rec = activeRooms.get(code);
  if (!rec) {
    res.status(404).json({ error: "Room not found." });
    return;
  }
  rec.lastTouchedAt = Date.now();
  res.json({ state: rec.state });
});

app.put("/api/rooms/:code", (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  if (!ROOM_CODE_RE.test(code)) {
    res.status(400).json({ error: "Invalid room code." });
    return;
  }
  const incomingState = req.body?.state;
  const senderId = sanitizeString(req.body?.senderId, 64);
  if (!incomingState || typeof incomingState !== "object" || incomingState.roomCode !== code) {
    res.status(400).json({ error: "Invalid room state payload." });
    return;
  }

  pruneStaleRooms();
  const existing = activeRooms.get(code);
  const incomingUpdatedAt = Number(incomingState.updatedAt) || Date.now();
  const existingUpdatedAt = existing ? Number(existing.state?.updatedAt) || 0 : 0;

  if (!existing) {
    activeRooms.set(code, {
      state: incomingState,
      lastTouchedAt: Date.now(),
      clients: new Set(),
    });
  } else if (incomingUpdatedAt >= existingUpdatedAt) {
    existing.state = incomingState;
    existing.lastTouchedAt = Date.now();
  }

  const latest = activeRooms.get(code)!.state;
  broadcastRoomEvent(code, {
    type: "STATE_SYNC",
    state: latest,
    senderId,
  });
  res.json({ ok: true, state: latest });
});

app.post("/api/rooms/:code/join", (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  if (!ROOM_CODE_RE.test(code)) {
    res.status(400).json({ error: "Invalid room code." });
    return;
  }
  pruneStaleRooms();
  const rec = activeRooms.get(code);
  if (!rec || !rec.state) {
    res.status(404).json({ error: `Room "${code}" was not found. Ask the host to create it first.` });
    return;
  }

  const rawPlayer = req.body?.player;
  const playerId = sanitizeString(rawPlayer?.id, 64);
  const playerName = sanitizeString(rawPlayer?.name, 24) || "Player";
  const playerAvatar = sanitizeString(rawPlayer?.avatar, 12) || "🦊";
  if (!playerId) {
    res.status(400).json({ error: "Invalid player payload." });
    return;
  }

  const state = rec.state;
  const maxPlayers = state.mode === "couples" ? 2 : 8;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const currentPlayers: any[] = Array.isArray(state.players) ? [...state.players] : [];
  const alreadyPresent = currentPlayers.some((p) => p.id === playerId);

  if (!alreadyPresent) {
    // If host started in Pass & Play with a synthetic placeholder (p-local-*), replace it cleanly
    const placeholderIdx = currentPlayers.findIndex(
      (p) => typeof p.id === "string" && p.id.startsWith("p-local-") && !p.isHost
    );
    const joiningObj = {
      id: playerId,
      name: playerName,
      avatar: playerAvatar,
      score: 0,
      isHost: false,
      joinedAt: Date.now(),
    };

    if (placeholderIdx !== -1 && state.connectionMode === "passplay") {
      currentPlayers.splice(placeholderIdx, 1, joiningObj);
    } else if (currentPlayers.length >= maxPlayers) {
      res.status(409).json({
        error: `Room "${code}" is full (${maxPlayers}/${maxPlayers} players).`,
      });
      return;
    } else {
      currentPlayers.push(joiningObj);
    }
  }

  const nextState = {
    ...state,
    connectionMode: state.connectionMode === "passplay" ? "webrtc" : state.connectionMode,
    players: currentPlayers,
    updatedAt: Date.now(),
  };

  rec.state = nextState;
  rec.lastTouchedAt = Date.now();
  broadcastRoomEvent(code, {
    type: "STATE_SYNC",
    state: nextState,
    senderId: playerId,
  });

  res.json({ ok: true, state: nextState });
});

app.post("/api/rooms/:code/leave", (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  const playerId = sanitizeString(req.body?.playerId, 64);
  if (!ROOM_CODE_RE.test(code) || !playerId) {
    res.status(400).json({ error: "Invalid request." });
    return;
  }
  const rec = activeRooms.get(code);
  if (!rec || !rec.state) {
    res.json({ ok: true });
    return;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const currentPlayers: any[] = Array.isArray(rec.state.players) ? rec.state.players : [];
  const remaining = currentPlayers.filter((p) => p.id !== playerId);
  if (remaining.length > 0 && remaining.length !== currentPlayers.length) {
    rec.state = {
      ...rec.state,
      players: remaining,
      updatedAt: Date.now(),
    };
    rec.lastTouchedAt = Date.now();
    broadcastRoomEvent(code, {
      type: "STATE_SYNC",
      state: rec.state,
      senderId: playerId,
    });
  }
  res.json({ ok: true });
});

app.post("/api/rooms/:code/signal", (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  if (!ROOM_CODE_RE.test(code)) {
    res.status(400).json({ error: "Invalid room code." });
    return;
  }
  const msg = req.body;
  if (!msg || typeof msg !== "object" || (msg.type !== "REACTION" && msg.type !== "CHAT_MESSAGE")) {
    res.status(400).json({ error: "Invalid signal message." });
    return;
  }
  broadcastRoomEvent(code, msg);
  res.json({ ok: true });
});

app.get("/api/rooms/:code/events", (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  if (!ROOM_CODE_RE.test(code)) {
    res.status(400).end();
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  let rec = activeRooms.get(code);
  if (!rec) {
    rec = {
      state: null,
      lastTouchedAt: Date.now(),
      clients: new Set(),
    };
    activeRooms.set(code, rec);
  }
  rec.clients.add(res);
  rec.lastTouchedAt = Date.now();

  if (rec.state) {
    res.write(`data: ${JSON.stringify({ type: "STATE_SYNC", state: rec.state, senderId: "__server__" })}\n\n`);
  }

  const heartbeat = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch {
      clearInterval(heartbeat);
    }
  }, 25000);

  req.on("close", () => {
    clearInterval(heartbeat);
    rec?.clients.delete(res);
  });
});

app.post("/api/ai/quiz", async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: "Gemini API key is not configured on the server.",
      code: "API_KEY_MISSING",
    });
    return;
  }

  const mode = req.body?.mode === "couples" ? "couples" : "friends";
  const topic = sanitizeString(req.body?.topic, 80);
  const count = Math.min(8, Math.max(3, Number(req.body?.count) || 5));
  const rawNames = Array.isArray(req.body?.playerNames) ? req.body.playerNames : [];
  const playerNames = rawNames
    .map((n: unknown) => sanitizeString(n, 24))
    .filter(Boolean)
    .slice(0, 8);

  const modePrompt =
    mode === "couples"
      ? `Create a fun, warm, playful "How Well Do You Know Me?" / date-night quiz for a couple${
          playerNames.length > 0 ? ` (${playerNames.join(" & ")})` : ""
        }. Questions should be personal, sweet, and easy for the host to customize before playing (e.g., favorite comfort food, dream weekend getaway, pet peeve, secret talent). Mark a sensible placeholder correctIndex (0-3) that the host can easily adjust.`
      : `Create an energetic, funny, crowd-pleasing trivia / party quiz for a group of friends${
          playerNames.length > 0 ? ` (${playerNames.join(", ")})` : ""
        }. Questions should be crisp, clever, and genuinely fun to debate with 4 distinct options and 1 clearly correct answer.`;

  const topicClause = topic ? ` Theme / Topic focus: "${topic}".` : "";

  try {
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: `${modePrompt}${topicClause}\nGenerate a catchy quiz title and exactly ${count} multiple-choice questions. Keep question text under 120 characters and each option under 48 characters.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  prompt: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  correctIndex: { type: Type.INTEGER },
                },
                required: ["prompt", "options", "correctIndex"],
              },
            },
          },
          required: ["title", "questions"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim());
    const questions = Array.isArray(parsed.questions)
      ? parsed.questions
          .filter(
            (q: { prompt?: unknown; options?: unknown }) =>
              typeof q?.prompt === "string" && Array.isArray(q?.options) && q.options.length >= 4
          )
          .map((q: { prompt: string; options: string[]; correctIndex?: number }) => ({
            prompt: q.prompt.trim().slice(0, 160),
            options: q.options.slice(0, 4).map((o: unknown) => String(o).trim().slice(0, 80)),
            correctIndex: Math.min(3, Math.max(0, Number(q.correctIndex) || 0)),
          }))
      : [];

    if (questions.length === 0) {
      res.status(502).json({ error: "AI returned an empty quiz payload." });
      return;
    }

    res.json({
      title: sanitizeString(parsed.title, 70) || (mode === "couples" ? "Date Night Quiz" : "Party Trivia Show"),
      questions,
    });
  } catch (err) {
    console.error("[/api/ai/quiz] Gemini error:", err);
    res.status(502).json({
      error: "Could not reach Gemini to generate quiz questions right now.",
    });
  }
});

app.post("/api/ai/wyr", async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: "Gemini API key is not configured on the server.",
      code: "API_KEY_MISSING",
    });
    return;
  }

  const mode = req.body?.mode === "couples" ? "couples" : "friends";
  const count = Math.min(8, Math.max(4, Number(req.body?.count) || 6));
  const vibe = sanitizeString(req.body?.vibe, 60);

  const prompt =
    mode === "couples"
      ? `Generate ${count} fresh, engaging "Would You Rather / This or That" dilemmas for a couple on date night. Mix sweet, deep, travel, lifestyle, and playful scenarios.${
          vibe ? ` Extra vibe: "${vibe}".` : ""
        } Each option should be vivid, concise (under 75 characters), and genuinely tough to pick between.`
      : `Generate ${count} hilarious, chaotic, clever "Would You Rather / This or That" dilemmas for a group of friends at a party.${
          vibe ? ` Extra vibe: "${vibe}".` : ""
        } Keep each option punchy (under 75 characters), creative, and debate-sparking.`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            prompts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  optionA: { type: Type.STRING },
                  optionB: { type: Type.STRING },
                  category: { type: Type.STRING },
                },
                required: ["optionA", "optionB", "category"],
              },
            },
          },
          required: ["prompts"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim());
    const prompts = Array.isArray(parsed.prompts)
      ? parsed.prompts
          .filter((p: { optionA?: unknown; optionB?: unknown }) => typeof p?.optionA === "string" && typeof p?.optionB === "string")
          .map((p: { optionA: string; optionB: string; category?: string }) => ({
            optionA: p.optionA.trim().slice(0, 120),
            optionB: p.optionB.trim().slice(0, 120),
            category: sanitizeString(p.category, 28) || (mode === "couples" ? "Date Night" : "Party Debate"),
          }))
      : [];

    if (prompts.length === 0) {
      res.status(502).json({ error: "AI returned no dilemmas." });
      return;
    }

    res.json({ prompts });
  } catch (err) {
    console.error("[/api/ai/wyr] Gemini error:", err);
    res.status(502).json({
      error: "Could not reach Gemini to generate fresh dilemmas right now.",
    });
  }
});

app.post("/api/ai/tod", async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: "Gemini API key is not configured on the server.",
      code: "API_KEY_MISSING",
    });
    return;
  }

  const mode = req.body?.mode === "couples" ? "couples" : "friends";
  const intensity =
    req.body?.intensity === "chill" || req.body?.intensity === "bold" ? req.body.intensity : "fun";
  const count = Math.min(8, Math.max(4, Number(req.body?.count) || 6));

  const intensityNote =
    intensity === "chill"
      ? "Keep prompts warm, cozy, wholesome, and low-pressure."
      : intensity === "bold"
      ? "Make prompts daring, spicy-but-tasteful, high-energy, and memorable (keep PG-13 / safe for all social spaces)."
      : "Make prompts playful, witty, energetic, and laughter-inducing.";

  const modeNote =
    mode === "couples"
      ? "Tailored specifically for a couple playing together (romantic, playful, bonding)."
      : "Tailored specifically for a group of friends playing together (social, chaotic, funny).";

  try {
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: `Generate ${count} original Truth or Dare cards (half "truth", half "dare"). ${modeNote} ${intensityNote} Keep each prompt crisp, actionable, and under 130 characters.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            cards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  kind: { type: Type.STRING, description: "Either truth or dare" },
                  text: { type: Type.STRING },
                },
                required: ["kind", "text"],
              },
            },
          },
          required: ["cards"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim());
    const cards = Array.isArray(parsed.cards)
      ? parsed.cards
          .filter((c: { text?: unknown }) => typeof c?.text === "string" && c.text.trim().length > 0)
          .map((c: { kind?: string; text: string }) => ({
            kind: c.kind?.toLowerCase() === "dare" ? "dare" : "truth",
            text: c.text.trim().slice(0, 180),
            intensity,
          }))
      : [];

    if (cards.length === 0) {
      res.status(502).json({ error: "AI returned no Truth or Dare cards." });
      return;
    }

    res.json({ cards });
  } catch (err) {
    console.error("[/api/ai/tod] Gemini error:", err);
    res.status(502).json({
      error: "Could not reach Gemini to generate Truth or Dare cards right now.",
    });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build artifacts not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`BondBox server listening on http://localhost:${PORT}`);
  });
}

startServer();
