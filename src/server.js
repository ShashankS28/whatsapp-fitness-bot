import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { handleIncomingMessage } from './bot.js';
import { getConfig, PROJECT_ROOT } from './config.js';
import { calculateBMI, calculateNutritionTargets, getTodayWorkout } from './fitness.js';
import { UserStore } from './store.js';
import {
  buildWhatsAppOutgoingPayload,
  extractIncomingMessages,
  sendWhatsAppMessage,
  verifyWebhookSignature,
} from './whatsapp.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function readRawBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function enrichUserView(user) {
  const bmi = calculateBMI(user.profile.weightKg, user.profile.heightCm);
  const nutrition = calculateNutritionTargets(user.profile);
  const { today } = getTodayWorkout(user.profile);
  return { user, bmi, nutrition, todayWorkout: today };
}

export function createAppServer(customConfig = getConfig()) {
  const config = customConfig;
  const store = new UserStore(config.dataDir);
  const publicDir = path.join(PROJECT_ROOT, 'public');
  const recentEvents = [];

  const pushEvent = (evt) => {
    recentEvents.unshift({ id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`, ...evt });
    if (recentEvents.length > 25) recentEvents.length = 25;
  };

  const server = http.createServer(async (req, res) => {
    const startNs = process.hrtime.bigint();
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const method = (req.method || 'GET').toUpperCase();

    const timingHeader = () => {
      const ms = Number(process.hrtime.bigint() - startNs) / 1e6;
      return { 'X-Response-Time': `${ms.toFixed(2)}ms` };
    };

    try {
      // Health check
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(
          res,
          200,
          {
            ok: true,
            service: 'whatsapp-fitness-bot',
            whatsappConfigured: Boolean(config.whatsapp.accessToken && config.whatsapp.phoneNumberId),
            geminiConfigured: Boolean(config.gemini.apiKey),
            geminiModel: config.gemini.model,
          },
          timingHeader()
        );
      }

      // Meta WhatsApp Cloud API webhook verification
      if (method === 'GET' && pathname === '/webhook') {
        const mode = url.searchParams.get('hub.mode');
        const token = url.searchParams.get('hub.verify_token');
        const challenge = url.searchParams.get('hub.challenge') || '';

        if (!mode && !token) {
          return sendJson(
            res,
            200,
            {
              ok: true,
              endpoint: '/webhook',
              message:
                'Meta WhatsApp Cloud API webhook endpoint. Open the root URL (/) in your browser for the WhatsApp Chat Simulator, or pass ?hub.mode=subscribe&hub.verify_token=...&hub.challenge=12345 to verify.',
            },
            timingHeader()
          );
        }

        if (mode === 'subscribe' && token === config.whatsapp.verifyToken) {
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', ...timingHeader() });
          res.end(challenge);
          return;
        }
        return sendJson(res, 403, { error: 'Webhook verification failed' }, timingHeader());
      }

      // Meta WhatsApp Cloud API incoming webhook
      if (method === 'POST' && pathname === '/webhook') {
        const rawBody = await readRawBody(req);
        const signature = req.headers['x-hub-signature-256'];
        if (!verifyWebhookSignature(rawBody, signature, config.whatsapp.appSecret)) {
          return sendJson(res, 401, { error: 'Invalid webhook signature' }, timingHeader());
        }

        const payload = rawBody ? JSON.parse(rawBody) : {};
        const incoming = extractIncomingMessages(payload);
        const processed = [];

        for (const msg of incoming) {
          const reply = await handleIncomingMessage({
            store,
            phone: msg.from,
            text: msg.text,
            buttonId: msg.buttonId,
            senderName: msg.senderName,
            geminiConfig: config.gemini,
          });
          const delivery = await sendWhatsAppMessage(msg.from, reply, config.whatsapp);
          if (!delivery.simulated) {
            console.log(
              `[WhatsApp] from=${msg.from} text=${JSON.stringify(msg.text)} sent=${delivery.sent} status=${delivery.status}`,
              delivery.sent ? '' : JSON.stringify(delivery.response)
            );
          }
          pushEvent({
            source: 'whatsapp_webhook',
            timestamp: new Date().toISOString(),
            from: msg.from,
            incomingText: msg.text,
            intent: reply.meta.intent,
            engine: reply.meta.engine,
            outgoingPayload: delivery.payload,
            delivered: delivery.sent,
            simulated: delivery.simulated,
            deliveryStatus: delivery.status,
            deliveryError: delivery.sent ? undefined : delivery.response,
          });
          processed.push({
            from: msg.from,
            intent: reply.meta.intent,
            engine: reply.meta.engine,
            outgoingPayload: delivery.payload,
            simulated: delivery.simulated,
          });
        }

        return sendJson(res, 200, { ok: true, count: processed.length, processed }, timingHeader());
      }

      // Local Web Simulator endpoint
      if (method === 'POST' && pathname === '/api/simulate') {
        const rawBody = await readRawBody(req);
        const body = rawBody ? JSON.parse(rawBody) : {};
        const phone = String(body.phone || '15550101001');
        const text = String(body.text || '');
        const buttonId = String(body.buttonId || '');
        const senderName = String(body.senderName || '');

        if (!text && !buttonId) {
          return sendJson(res, 400, { error: 'Provide text or buttonId' }, timingHeader());
        }

        const reply = await handleIncomingMessage({
          store,
          phone,
          text,
          buttonId,
          senderName,
          geminiConfig: config.gemini,
        });

        const outgoingPayload = buildWhatsAppOutgoingPayload(phone, reply);
        pushEvent({
          source: 'simulator',
          timestamp: new Date().toISOString(),
          from: phone,
          incomingText: text || buttonId,
          intent: reply.meta.intent,
          engine: reply.meta.engine,
          outgoingPayload,
          simulated: true,
        });

        return sendJson(
          res,
          200,
          {
            reply: {
              text: reply.text,
              buttons: reply.buttons,
              meta: reply.meta,
            },
            outgoingPayload,
            ...enrichUserView(reply.user),
          },
          timingHeader()
        );
      }

      // List known users
      if (method === 'GET' && pathname === '/api/users') {
        return sendJson(res, 200, { users: store.listUsers() }, timingHeader());
      }

      // User state or reset
      const userMatch = pathname.match(/^\/api\/users\/([^/]+?)(?:\/(reset))?$/);
      if (userMatch) {
        const phone = decodeURIComponent(userMatch[1]);
        const action = userMatch[2];
        if (method === 'GET' && !action) {
          const user = store.getUser(phone);
          return sendJson(res, 200, enrichUserView(user), timingHeader());
        }
        if (method === 'POST' && action === 'reset') {
          const user = store.resetUser(phone);
          return sendJson(res, 200, enrichUserView(user), timingHeader());
        }
      }

      // Webhook / simulator payload log
      if (method === 'GET' && pathname === '/api/webhook-events') {
        return sendJson(res, 200, { events: recentEvents }, timingHeader());
      }

      // Static frontend files
      if (method === 'GET') {
        const reqPath = pathname === '/' ? '/index.html' : pathname;
        const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
        const fullPath = path.resolve(publicDir, `.${safePath}`);
        if (fullPath.startsWith(publicDir) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          const ext = path.extname(fullPath);
          const contentType = MIME_TYPES[ext] || 'application/octet-stream';
          res.writeHead(200, { 'Content-Type': contentType, ...timingHeader() });
          fs.createReadStream(fullPath).pipe(res);
          return;
        }
      }

      sendJson(res, 404, { error: 'Not found' }, timingHeader());
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Internal server error' }, timingHeader());
    }
  });

  return { server, store, config };
}

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  const config = getConfig();
  const { server } = createAppServer(config);
  server.listen(config.port, () => {
    console.log(`FitPulse WhatsApp Chatbot listening on http://localhost:${config.port}`);
    console.log(`Webhook URL: http://localhost:${config.port}/webhook`);
    console.log(`Gemini AI: ${config.gemini.apiKey ? `enabled (${config.gemini.model})` : 'disabled (using built-in fitness engine)'}`);
  });
}
