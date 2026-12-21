# FitPulse — WhatsApp Fitness Chatbot

A hybrid WhatsApp fitness & nutrition coach built with Node.js (zero external npm dependencies), supporting **Meta's WhatsApp Cloud API**, **optional Gemini AI coaching**, and an interactive **local WhatsApp Web Simulator** ready for Chrome DevTools inspection.

## Features

- **Guided WhatsApp Onboarding:** Collects name, fitness goal (`lose_weight`, `build_muscle`, `stay_fit`, `endurance`), experience level, equipment (`bodyweight`, `dumbbells`, `gym`), and body stats (`age`, `height`, `weight`).
- **Personalized Fitness Engine (Works 100% Offline):**
  - 7-day structured workout splits tailored to goal, level, and equipment (`today`, `plan`).
  - Mifflin-St Jeor BMR/TDEE, BMI, macro split (protein/carbs/fat), and daily hydration targets (`macros`, `stats`).
  - Workout completion & streak tracking (`done`), weight logging (`weight 74.5`), water logging (`water 500`), and exercise form cues (`how to squat`).
- **Optional Gemini AI Coaching:** Set `GEMINI_API_KEY` in `.env` to answer open-ended fitness/nutrition questions with full user profile context.
- **Meta WhatsApp Cloud API Ready:** `GET /webhook` verification, `POST /webhook` with `X-Hub-Signature-256` HMAC verification, interactive reply buttons, and Graph API message sending.
- **Local WhatsApp Web Simulator (`http://localhost:3000`):** Test multi-user chats, interactive buttons, profile/macro updates, and live webhook JSON payloads in Chrome.

## Quick Start

```powershell
cd C:\Users\ASUS\.gemini\antigravity\scratch\whatsapp-fitness-bot
npm test
npm start
```

Then open `http://localhost:3000` in Chrome.

## Environment Configuration (Optional)

Copy `.env.example` to `.env` if you want to connect Meta WhatsApp Cloud API or Gemini AI:

- `WHATSAPP_VERIFY_TOKEN` — Token configured in Meta App Dashboard -> WhatsApp -> Configuration.
- `WHATSAPP_ACCESS_TOKEN` & `WHATSAPP_PHONE_NUMBER_ID` — Required to send live replies via Graph API.
- `WHATSAPP_APP_SECRET` — Enables `X-Hub-Signature-256` verification on `POST /webhook`.
- `GEMINI_API_KEY` — Enables Gemini conversational coaching for open-ended questions.

## Testing & Inspecting with Chrome DevTools

1. Start the server (`npm start`) and open `http://localhost:3000` in Chrome.
2. Open Chrome DevTools (`F12`):
   - **Network tab:** Watch `POST /api/simulate`, `POST /webhook` (via the **Test Webhook** button), and `X-Response-Time` headers.
   - **Console tab:** View `[FitPulse Simulator]` debug objects containing intents and outgoing WhatsApp Cloud API payloads.
   - **Performance tab:** Inspect `bot-roundtrip` user timing marks.
3. To expose your local webhook to Meta WhatsApp Cloud API during development, run a tunnel such as `ngrok http 3000` or `cloudflared tunnel --url http://localhost:3000` and point Meta's webhook callback URL to `https://<your-tunnel>/webhook`.
