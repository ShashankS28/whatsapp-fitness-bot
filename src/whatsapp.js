import crypto from 'node:crypto';

/**
 * Verifies Meta WhatsApp Cloud API X-Hub-Signature-256 header against raw request body.
 */
export function verifyWebhookSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) return true; // Signature verification disabled when no appSecret is set
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;

  const expected = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex');
  const provided = signatureHeader.slice('sha256='.length);

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Extracts normalized incoming messages from a Meta WhatsApp Cloud API webhook payload.
 */
export function extractIncomingMessages(payload) {
  const results = [];
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value;
      if (!value || !Array.isArray(value.messages)) continue;

      const contactsByWaId = new Map();
      for (const contact of value.contacts || []) {
        if (contact?.wa_id) {
          contactsByWaId.set(contact.wa_id, contact.profile?.name || '');
        }
      }

      for (const msg of value.messages) {
        const from = msg.from;
        if (!from) continue;

        let text = '';
        let buttonId = '';

        if (msg.type === 'text') {
          text = msg.text?.body || '';
        } else if (msg.type === 'interactive') {
          if (msg.interactive?.type === 'button_reply') {
            buttonId = msg.interactive.button_reply?.id || '';
            text = msg.interactive.button_reply?.title || buttonId;
          } else if (msg.interactive?.type === 'list_reply') {
            buttonId = msg.interactive.list_reply?.id || '';
            text = msg.interactive.list_reply?.title || buttonId;
          }
        } else if (msg.type === 'button') {
          buttonId = msg.button?.payload || '';
          text = msg.button?.text || buttonId;
        } else {
          text = `[Unsupported message type: ${msg.type || 'unknown'}]`;
        }

        results.push({
          messageId: msg.id || '',
          from,
          senderName: contactsByWaId.get(from) || '',
          text,
          buttonId,
          timestamp: msg.timestamp || '',
        });
      }
    }
  }

  return results;
}

/**
 * Builds a Meta WhatsApp Cloud API outgoing message payload (text or interactive reply buttons).
 */
export function buildWhatsAppOutgoingPayload(toPhone, botReply) {
  const buttons = Array.isArray(botReply?.buttons) ? botReply.buttons.slice(0, 3) : [];
  if (buttons.length > 0) {
    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toPhone,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: {
          text: String(botReply.text || '').slice(0, 1024),
        },
        action: {
          buttons: buttons.map((btn) => ({
            type: 'reply',
            reply: {
              id: String(btn.id).slice(0, 256),
              title: String(btn.title).slice(0, 20),
            },
          })),
        },
      },
    };
  }

  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toPhone,
    type: 'text',
    text: {
      preview_url: false,
      body: String(botReply.text || '').slice(0, 4096),
    },
  };
}

/**
 * Sends a reply via Meta Graph API if credentials exist; otherwise returns simulated payload.
 */
export async function sendWhatsAppMessage(toPhone, botReply, whatsappConfig, fetchImpl = fetch) {
  const payload = buildWhatsAppOutgoingPayload(toPhone, botReply);
  const { accessToken, phoneNumberId, apiVersion = 'v21.0' } = whatsappConfig || {};

  if (!accessToken || !phoneNumberId) {
    return { sent: false, simulated: true, payload };
  }

  const url = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  return {
    sent: res.ok,
    simulated: false,
    status: res.status,
    response: data,
    payload,
  };
}
