const phoneInput = document.getElementById('phone-input');
const switchPhoneBtn = document.getElementById('switch-phone-btn');
const resetUserBtn = document.getElementById('reset-user-btn');
const simulateWebhookBtn = document.getElementById('simulate-webhook-btn');
const chatMessages = document.getElementById('chat-messages');
const chatForm = document.getElementById('chat-form');
const messageInput = document.getElementById('message-input');
const modeStatus = document.getElementById('mode-status');
const onboardingBadge = document.getElementById('onboarding-badge');
const engineBadge = document.getElementById('engine-badge');
const usersList = document.getElementById('users-list');
const payloadJson = document.getElementById('payload-json');
const eventsList = document.getElementById('events-list');

const statStreak = document.getElementById('stat-streak');
const statWorkouts = document.getElementById('stat-workouts');
const statCalories = document.getElementById('stat-calories');
const statBmi = document.getElementById('stat-bmi');
const profileDetails = document.getElementById('profile-details');
const macroDetails = document.getElementById('macro-details');
const todayFocus = document.getElementById('today-focus');

let activePhone = phoneInput.value.trim();

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatWhatsAppMarkup(text) {
  let html = escapeHtml(text);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*([^*]+)\*/g, '<strong>$1</strong>');
  html = html.replace(/_([^_]+)_/g, '<em>$1</em>');
  return html;
}

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderMessages(history = []) {
  chatMessages.innerHTML = '';

  if (history.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'msg-row assistant';
    empty.innerHTML = `
      <div class="bubble">No messages yet for <strong>${escapeHtml(activePhone)}</strong>. Send <code>hi</code> to start onboarding!</div>
    `;
    chatMessages.appendChild(empty);
    return;
  }

  history.forEach((msg, idx) => {
    const row = document.createElement('div');
    row.className = `msg-row ${msg.role === 'user' ? 'user' : 'assistant'}`;

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.innerHTML = formatWhatsAppMarkup(msg.text || '');
    row.appendChild(bubble);

    const time = document.createElement('div');
    time.className = 'msg-time';
    time.textContent = formatTime(msg.timestamp);
    row.appendChild(time);

    const isLatestAssistant = idx === history.length - 1 && msg.role === 'assistant';
    if (isLatestAssistant && Array.isArray(msg.buttons) && msg.buttons.length > 0) {
      const btnWrap = document.createElement('div');
      btnWrap.className = 'wa-buttons';
      msg.buttons.forEach((btn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'wa-reply-btn';
        b.textContent = btn.title;
        b.addEventListener('click', () => sendMessage({ text: btn.title, buttonId: btn.id }));
        btnWrap.appendChild(b);
      });
      row.appendChild(btnWrap);
    }

    chatMessages.appendChild(row);
  });

  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function renderInspector(data) {
  const { user, bmi, nutrition, todayWorkout, outgoingPayload, reply } = data;
  if (!user) return;

  onboardingBadge.textContent = `Step: ${user.onboardingStep} | Phone: ${user.phone}`;
  if (reply?.meta?.engine) {
    engineBadge.textContent = `Engine: ${reply.meta.engine === 'gemini' ? 'Gemini AI' : 'Fitness Engine'} (${reply.meta.intent})`;
  }

  statStreak.textContent = `${user.streakDays || 0} day(s)`;
  statWorkouts.textContent = String(user.logs?.workouts?.length || 0);
  statCalories.textContent = nutrition ? `${nutrition.targetCalories} kcal` : '--';
  statBmi.textContent = bmi ? `${bmi.bmi} (${bmi.category})` : '--';

  const p = user.profile || {};
  profileDetails.innerHTML = `
    <dt>Name</dt><dd>${escapeHtml(user.name || 'Not set')}</dd>
    <dt>Goal</dt><dd>${escapeHtml(p.goal)}</dd>
    <dt>Level</dt><dd>${escapeHtml(p.level)}</dd>
    <dt>Equipment</dt><dd>${escapeHtml(p.equipment)}</dd>
    <dt>Stats</dt><dd>${p.age}y / ${p.heightCm}cm / ${p.weightKg}kg</dd>
  `;

  if (nutrition) {
    const todayKey = new Date().toISOString().slice(0, 10);
    const water = user.logs?.waterMlByDate?.[todayKey] || 0;
    macroDetails.innerHTML = `
      <dt>Protein</dt><dd>${nutrition.macros.proteinG} g</dd>
      <dt>Carbs</dt><dd>${nutrition.macros.carbsG} g</dd>
      <dt>Fat</dt><dd>${nutrition.macros.fatG} g</dd>
      <dt>Water Today</dt><dd>${water} / ${nutrition.waterMl} ml</dd>
    `;
  }

  if (todayWorkout) {
    todayFocus.textContent = `${todayWorkout.day}: ${todayWorkout.focus} (~${todayWorkout.durationMin} min, ${todayWorkout.exercises.length} exercises)`;
  }

  if (outgoingPayload) {
    payloadJson.textContent = JSON.stringify(outgoingPayload, null, 2);
  }
}

async function refreshHealth() {
  const res = await fetch('/api/health');
  const h = await res.json();
  modeStatus.textContent = `WhatsApp API: ${h.whatsappConfigured ? 'Live' : 'Simulator'} • AI: ${h.geminiConfigured ? h.geminiModel : 'Built-in'}`;
}

async function refreshUsers() {
  const res = await fetch('/api/users');
  const { users } = await res.json();
  usersList.innerHTML = '';
  users.forEach((u) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = `<span>${escapeHtml(u.name || u.phone)}</span><span>🔥 ${u.streakDays || 0}</span>`;
    btn.addEventListener('click', () => {
      activePhone = u.phone;
      phoneInput.value = u.phone;
      loadUser();
    });
    li.appendChild(btn);
    usersList.appendChild(li);
  });
}

async function refreshEvents() {
  const res = await fetch('/api/webhook-events');
  const { events } = await res.json();
  eventsList.innerHTML = '';
  events.slice(0, 8).forEach((ev) => {
    const div = document.createElement('div');
    div.className = 'event-item';
    div.innerHTML = `
      <strong>[${escapeHtml(ev.source)}]</strong> ${escapeHtml(ev.from)} → <code>${escapeHtml(ev.intent)}</code> (${escapeHtml(ev.engine)})<br/>
      <span class="muted">"${escapeHtml(ev.incomingText)}"</span>
    `;
    eventsList.appendChild(div);
  });
}

async function loadUser() {
  const res = await fetch(`/api/users/${encodeURIComponent(activePhone)}`);
  const data = await res.json();
  renderMessages(data.user?.history || []);
  renderInspector(data);
  await Promise.all([refreshUsers(), refreshEvents()]);
}

async function sendMessage({ text, buttonId = '' }) {
  performance.mark('bot-request-start');
  const res = await fetch('/api/simulate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone: activePhone,
      text,
      buttonId,
    }),
  });
  const data = await res.json();
  performance.mark('bot-request-end');
  performance.measure('bot-roundtrip', 'bot-request-start', 'bot-request-end');
  console.debug('[FitPulse Simulator]', { intent: data.reply?.meta, outgoingPayload: data.outgoingPayload });

  renderMessages(data.user?.history || []);
  renderInspector(data);
  await Promise.all([refreshUsers(), refreshEvents()]);
}

chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = messageInput.value.trim();
  if (!text) return;
  messageInput.value = '';
  await sendMessage({ text });
});

switchPhoneBtn.addEventListener('click', () => {
  activePhone = phoneInput.value.trim() || '15550101001';
  loadUser();
});

resetUserBtn.addEventListener('click', async () => {
  await fetch(`/api/users/${encodeURIComponent(activePhone)}/reset`, { method: 'POST' });
  await loadUser();
});

simulateWebhookBtn.addEventListener('click', async () => {
  const text = messageInput.value.trim() || 'today';
  messageInput.value = '';
  const webhookPayload = {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'SIM_WABA_ID',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              contacts: [{ profile: { name: 'Webhook Tester' }, wa_id: activePhone }],
              messages: [
                {
                  from: activePhone,
                  id: `wamid.sim.${Date.now()}`,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  text: { body: text },
                  type: 'text',
                },
              ],
            },
          },
        ],
      },
    ],
  };

  const res = await fetch('/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(webhookPayload),
  });
  const result = await res.json();
  console.debug('[FitPulse Real Webhook Test]', result);
  await loadUser();
});

document.getElementById('command-chips').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-cmd]');
  if (!btn) return;
  sendMessage({ text: btn.dataset.cmd });
});

document.querySelectorAll('.tab-btn').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
  });
});

await refreshHealth();
await loadUser();
