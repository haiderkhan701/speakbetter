const { createServer } = require("http");
const https = require("https");
const { parse } = require("url");
const next = require("next");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");
const speech = require("@google-cloud/speech");

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT || 4173);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

let env = {};
try {
  const envFile = fs.readFileSync(path.join(__dirname, ".env.local"), "utf8");
  envFile.split("\n").forEach((line) => {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) env[match[1].trim()] = match[2].trim();
  });
} catch (e) {
  console.log("No .env.local found");
}
const GEMINI_API_KEY = env.GEMINI_API_KEY || process.env.GEMINI_API_KEY;
const GEMINI_MODEL = env.GEMINI_MODEL || process.env.GEMINI_MODEL || "gemini-3.5-flash";

if (env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  let credPath = env.GOOGLE_APPLICATION_CREDENTIALS.replace(/^"|"$/g, '');
  if (!path.isAbsolute(credPath)) {
    credPath = path.join(__dirname, credPath);
  }
  process.env.GOOGLE_APPLICATION_CREDENTIALS = credPath;
}

let speechClient = null;
try {
  speechClient = new speech.SpeechClient();
} catch (e) {
  console.warn("Google Cloud Speech client failed to initialize:", e.message);
}

const rooms = new Map();

function broadcast(room, message) {
  const clients = rooms.get(room);
  if (!clients) return;
  const payload = `data: ${JSON.stringify(message)}\n\n`;
  clients.forEach((response, id) => {
    if (id !== message.from) response.write(payload);
  });
}

function extractGeminiText(data) {
  return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
}

function parseJsonFeedback(rawText) {
  const cleaned = String(rawText || "")
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch (error) {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw error;
  }
}

function normalizeFeedback(feedback, originalText) {
  const original = String(originalText || "").trim();
  const languageDetected =
    typeof feedback.languageDetected === "string" ? feedback.languageDetected : "English";
  const transcript =
    typeof feedback.transcript === "string" && feedback.transcript.trim()
      ? feedback.transcript.trim()
      : original;
  const corrected =
    typeof feedback.corrected === "string" && feedback.corrected.trim()
      ? feedback.corrected.trim()
      : original;
  const type =
    typeof feedback.type === "string" && feedback.type.trim()
      ? feedback.type.trim()
      : languageDetected === "English"
        ? "Grammar"
        : "Translation";
  const alternatives = Array.isArray(feedback.alternatives)
    ? feedback.alternatives
        .filter((item) => typeof item === "string" && item.trim())
        .slice(0, 3)
    : [];
  const translatedOrMixed = ["Hindi", "Hinglish", "Mixed"].includes(languageDetected);
  const changedText = corrected.toLowerCase() !== original.toLowerCase();

  return {
    needsCorrection: Boolean(feedback.needsCorrection) || translatedOrMixed || changedText,
    languageDetected,
    transcript,
    corrected,
    explanation:
      typeof feedback.explanation === "string" && feedback.explanation.trim()
        ? feedback.explanation.trim()
        : "This is the clearest natural English version.",
    type,
    alternatives,
    confidence: Number.isFinite(Number(feedback.confidence))
      ? Math.max(0, Math.min(100, Number(feedback.confidence)))
      : 80,
  };
}

app.prepare().then(() => {
  const handler = async (req, res) => {
    try {
      const parsedUrl = parse(req.url, true);
      const { pathname, query } = parsedUrl;

      if (req.method === "GET" && pathname === "/api/events") {
        const room = query.room;
        const id = query.id;
        if (!room || !id) {
          res.statusCode = 400;
          res.end("Missing room or id");
          return;
        }
        res.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
        });
        res.write(": connected\n\n");
        if (!rooms.has(room)) rooms.set(room, new Map());
        rooms.get(room).set(id, res);
        
        const pingInterval = setInterval(() => {
          res.write(": ping\n\n");
        }, 15000);

        req.on("close", () => {
          clearInterval(pingInterval);
          const roomMap = rooms.get(room);
          if (roomMap && roomMap.get(id) === res) {
            roomMap.delete(id);
            setTimeout(() => {
              const currentMap = rooms.get(room);
              if (!currentMap || !currentMap.has(id)) {
                if (currentMap && currentMap.size === 0) rooms.delete(room);
                broadcast(room, { type: "leave", from: id });
              }
            }, 10000);
          }
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/signal") {
        let body = "";
        req.on("data", (chunk) => {
          if (body.length < 1_000_000) body += chunk;
        });
        req.on("end", () => {
          try {
            const message = JSON.parse(body);
            broadcast(message.room, message);
            res.statusCode = 204;
            res.end();
          } catch (_) {
            res.statusCode = 400;
            res.end("Invalid message");
          }
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/analyze") {
        let body = "";
        req.on("data", (chunk) => {
          if (body.length < 1_000_000) body += chunk;
        });
        req.on("end", async () => {
          try {
            const { text, speechLanguage } = JSON.parse(body);
            const trimmedText = typeof text === "string" ? text.trim() : "";
            if (!trimmedText) {
              res.statusCode = 400;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ error: "Missing text" }));
              return;
            }
            if (!GEMINI_API_KEY) {
              res.statusCode = 500;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ error: "Missing GEMINI_API_KEY" }));
              return;
            }

            const systemPrompt = `You are SpeakBetter, an expert English speaking coach for Indian learners.
Analyze the user's spoken sentence using real language understanding, not fixed examples.
Handle English, Hindi, Hinglish, and mixed Hindi-English.
If the utterance is Hindi in Devanagari, convert the transcript to Hinglish in Latin script, then produce natural English.
If the utterance is Hinglish, understand the intended meaning and produce natural English.
If the utterance is English with grammar, tense, article, preposition, sentence-structure, or naturalness issues, correct it.
If the utterance is already natural English, keep the corrected sentence the same and set needsCorrection to false.
Preserve names, places, numbers, and the user's intended meaning.
Keep the explanation short, simple, and encouraging.
Return only valid JSON with these fields:
needsCorrection boolean,
languageDetected one of English, Hindi, Hinglish, Mixed, Other,
transcript string,
corrected string,
explanation string,
type one of Translation, Grammar, Vocabulary, Fluency, Natural English,
alternatives array of up to 3 natural English alternatives,
confidence number from 0 to 100.`;

            const userPrompt = `Speech recognition language setting: ${speechLanguage || "auto"}
Spoken text: ${trimmedText}`;

            const fetchRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                systemInstruction: {
                  parts: [{ text: systemPrompt }]
                },
                contents: [{
                  role: "user",
                  parts: [{ text: userPrompt }]
                }],
                generationConfig: {
                  responseMimeType: "application/json",
                }
              }),
            });

            if (!fetchRes.ok) {
              const errorText = await fetchRes.text();
              console.error("Gemini analysis failed", fetchRes.status, errorText.slice(0, 1000));
              let message = "AI analysis failed. Check the server logs.";
              let code = "gemini_error";
              try {
                const parsedError = JSON.parse(errorText);
                code = parsedError?.error?.code || parsedError?.error?.status || code;
                if (fetchRes.status === 401 || fetchRes.status === 403) {
                  message = "Gemini API key was rejected or invalid. Check your API key.";
                } else if (fetchRes.status === 429) {
                  message = "Gemini API quota exceeded. Try again later.";
                }
              } catch (_) {
                // Keep the generic message if Gemini returned non-JSON text.
              }
              res.statusCode = 502;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ error: message, code }));
              return;
            }

            const data = await fetchRes.json();
            const rawFeedback = extractGeminiText(data);
            const parsedFeedback = parseJsonFeedback(rawFeedback);
            const feedback = normalizeFeedback(parsedFeedback, trimmedText);

            res.writeHead(200, {
              "Content-Type": "application/json",
              "Cache-Control": "no-store",
            });
            res.end(JSON.stringify(feedback));
          } catch (err) {
            console.error(err);
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "Internal error" }));
          }
        });
        return;
      }

      await handle(req, res, parsedUrl);
    } catch (err) {
      console.error("Error occurred handling", req.url, err);
      res.statusCode = 500;
      res.end("internal server error");
    }
  };

  let server;
  if (dev && fs.existsSync('cert.pem') && fs.existsSync('key.pem')) {
    server = https.createServer({
      key: fs.readFileSync('key.pem'),
      cert: fs.readFileSync('cert.pem')
    }, handler);
    console.log("Using HTTPS");
  } else {
    server = createServer(handler);
    console.log("Using HTTP");
  }

  const wss = new WebSocketServer({ noServer: true });
  
  server.on('upgrade', (request, socket, head) => {
    const parsedUrl = parse(request.url, true);
    if (parsedUrl.pathname === '/api/speech') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws, request) => {
    let recognizeStream = null;
    ws.on('error', (err) => console.error("WebSocket error:", err));

    ws.on('message', (message, isBinary) => {
      if (!isBinary) {
        try {
          const text = message.toString();
          const data = JSON.parse(text);
          if (data.type === 'start') {
            if (!speechClient) {
              ws.send(JSON.stringify({ error: "Speech client not configured on server" }));
              return;
            }
            if (recognizeStream) {
              try { recognizeStream.end(); } catch(e) {}
            }
            recognizeStream = speechClient
              .streamingRecognize({
                config: {
                  encoding: 'WEBM_OPUS',
                  sampleRateHertz: data.sampleRate || 48000,
                  languageCode: data.lang || 'en-IN',
                },
                interimResults: true,
              })
              .on('error', (err) => {
                console.error('Speech recognition error:', err);
                if (ws.readyState === 1 && !err.message.includes('Cannot call write')) {
                  ws.send(JSON.stringify({ error: err.message }));
                }
                recognizeStream = null;
              })
              .on('data', (data) => {
                if (data.results[0] && data.results[0].alternatives[0]) {
                  ws.send(JSON.stringify({
                    text: data.results[0].alternatives[0].transcript,
                    isFinal: data.results[0].isFinal
                  }));
                }
              });
          } else if (data.type === 'stop') {
            if (recognizeStream) {
              try { recognizeStream.end(); } catch(e) {}
              recognizeStream = null;
            }
          }
        } catch (e) {
          console.error("WebSocket JSON error:", e);
        }
      } else {
        // binary data
        if (recognizeStream) {
          try {
            recognizeStream.write(message);
          } catch (e) {
            console.error("Error writing to speech stream:", e);
          }
        }
      }
    });

    ws.on('close', () => {
      if (recognizeStream) {
        try { recognizeStream.end(); } catch(e) {}
        recognizeStream = null;
      }
    });
  });

  server.once("error", (err) => {
      console.error(err);
      process.exit(1);
    })
    .listen(port, () => {
      console.log(`> Ready on http://${hostname}:${port}`);
    });
});
