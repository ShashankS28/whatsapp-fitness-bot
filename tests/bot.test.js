import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { handleIncomingMessage } from '../src/bot.js';
import { createAppServer } from '../src/server.js';
import { UserStore } from '../src/store.js';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'fitpulse-test-'));
}

test('full onboarding and daily fitness commands flow', async (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const store = new UserStore(dir);
  const phone = '15550009999';

  const r1 = await handleIncomingMessage({ store, phone, text: 'hi' });
  assert.equal(r1.meta.onboardingStep, 'ask_name');

  const r2 = await handleIncomingMessage({ store, phone, text: 'Alex' });
  assert.equal(r2.meta.onboardingStep, 'ask_goal');
  assert.equal(r2.buttons.length, 3);

  const r3 = await handleIncomingMessage({ store, phone, text: 'Lose Weight', buttonId: 'goal_lose_weight' });
  assert.equal(r3.meta.onboardingStep, 'ask_level');

  const r4 = await handleIncomingMessage({ store, phone, text: 'Intermediate', buttonId: 'level_intermediate' });
  assert.equal(r4.meta.onboardingStep, 'ask_equipment');

  const r5 = await handleIncomingMessage({ store, phone, text: 'Dumbbells', buttonId: 'eq_dumbbells' });
  assert.equal(r5.meta.onboardingStep, 'ask_stats');

  const r6 = await handleIncomingMessage({ store, phone, text: '29 178 82 male' });
  assert.equal(r6.meta.onboardingStep, 'ready');
  assert.match(r6.text, /Setup complete/i);

  const todayReply = await handleIncomingMessage({ store, phone, text: 'today' });
  assert.equal(todayReply.meta.intent, 'today_workout');
  assert.match(todayReply.text, /Dumbbell/i);

  const doneReply = await handleIncomingMessage({ store, phone, text: 'done' });
  assert.equal(doneReply.meta.intent, 'log_workout');
  assert.equal(doneReply.user.streakDays, 1);

  const waterReply = await handleIncomingMessage({ store, phone, text: 'water 500' });
  assert.equal(waterReply.meta.intent, 'log_water');
  assert.match(waterReply.text, /500/);

  const weightReply = await handleIncomingMessage({ store, phone, text: 'weight 80.5' });
  assert.equal(weightReply.meta.intent, 'log_weight');
  assert.equal(weightReply.user.profile.weightKg, 80.5);

  const formReply = await handleIncomingMessage({ store, phone, text: 'how to plank' });
  assert.equal(formReply.meta.intent, 'exercise_guide');
  assert.match(formReply.text, /Plank/);
});

test('HTTP server handles health, webhook verification, HMAC signature, and simulator API', async (t) => {
  const dir = makeTempDir();
  const appSecret = 'test_secret_123';
  const verifyToken = 'verify_me_token';

  const { server } = createAppServer({
    port: 0,
    dataDir: dir,
    whatsapp: {
      verifyToken,
      accessToken: '',
      phoneNumberId: '',
      appSecret,
      apiVersion: 'v21.0',
    },
    gemini: {
      apiKey: '',
      model: 'gemini-2.5-flash',
    },
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  // 1. Health endpoint
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);

  // 2. Webhook info & verification (bare, invalid, valid)
  const bareWebhook = await fetch(`${baseUrl}/webhook`);
  assert.equal(bareWebhook.status, 200);
  const bareInfo = await bareWebhook.json();
  assert.equal(bareInfo.endpoint, '/webhook');

  const badVerify = await fetch(`${baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123`);
  assert.equal(badVerify.status, 403);

  const goodVerify = await fetch(`${baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=98765`);
  assert.equal(goodVerify.status, 200);
  assert.equal(await goodVerify.text(), '98765');

  // 3. POST /webhook signature check + message processing
  const webhookBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA_1',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              contacts: [{ profile: { name: 'Sam' }, wa_id: '15551234567' }],
              messages: [
                {
                  from: '15551234567',
                  id: 'wamid.1',
                  timestamp: '1700000000',
                  type: 'text',
                  text: { body: 'hi' },
                },
              ],
            },
          },
        ],
      },
    ],
  });

  const badSigRes = await fetch(`${baseUrl}/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Hub-Signature-256': 'sha256=deadbeef',
    },
    body: webhookBody,
  });
  assert.equal(badSigRes.status, 401);

  const sig = crypto.createHmac('sha256', appSecret).update(webhookBody).digest('hex');
  const goodWebhookRes = await fetch(`${baseUrl}/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Hub-Signature-256': `sha256=${sig}`,
    },
    body: webhookBody,
  });
  assert.equal(goodWebhookRes.status, 200);
  const webhookJson = await goodWebhookRes.json();
  assert.equal(webhookJson.count, 1);
  assert.equal(webhookJson.processed[0].intent, 'onboarding_goal');

  // 4. Simulator endpoint + static UI
  const simRes = await fetch(`${baseUrl}/api/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: '15551234567', buttonId: 'goal_build_muscle', text: 'Build Muscle' }),
  });
  assert.equal(simRes.status, 200);
  const simData = await simRes.json();
  assert.equal(simData.user.profile.goal, 'build_muscle');
  assert.equal(simData.outgoingPayload.type, 'interactive');

  const uiRes = await fetch(`${baseUrl}/`);
  assert.equal(uiRes.status, 200);
  const html = await uiRes.text();
  assert.match(html, /FitPulse/);
});
