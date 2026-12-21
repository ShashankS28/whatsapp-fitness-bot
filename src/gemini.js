import { calculateBMI, calculateNutritionTargets, GOALS, EQUIPMENT_TYPES, LEVELS } from './fitness.js';

/**
 * Calls the Gemini API for natural-language fitness coaching when GEMINI_API_KEY is configured.
 * Returns null if no API key is present or if the request fails, allowing safe rule-based fallback.
 */
export async function generateGeminiFitnessReply({ user, messageText, geminiConfig, fetchImpl = fetch }) {
  const apiKey = geminiConfig?.apiKey;
  if (!apiKey) return null;

  const model = geminiConfig?.model || 'gemini-2.5-flash';
  const profile = user.profile || {};
  const bmi = calculateBMI(profile.weightKg, profile.heightCm);
  const nutrition = calculateNutritionTargets(profile);

  const systemPrompt = [
    'You are FitPulse, a concise, motivating WhatsApp personal fitness & nutrition coach.',
    'Format replies for WhatsApp: short paragraphs, bullet points, *bold* for key numbers/exercises, and max ~160 words.',
    'Never diagnose medical conditions; remind users to consult a healthcare professional for injuries or medical concerns.',
    `User context: Name=${user.name || 'Friend'}, Goal=${GOALS[profile.goal]?.label || profile.goal}, Level=${LEVELS[profile.level]?.label || profile.level}, Equipment=${EQUIPMENT_TYPES[profile.equipment]?.label || profile.equipment}, Weight=${profile.weightKg}kg, Height=${profile.heightCm}cm, BMI=${bmi?.bmi ?? 'n/a'}, TargetCalories=${nutrition.targetCalories}kcal (${nutrition.macros.proteinG}g P / ${nutrition.macros.carbsG}g C / ${nutrition.macros.fatG}g F), Streak=${user.streakDays || 0} days.`,
    'You can also remind them of quick commands when helpful: today, plan, macros, weight <kg>, water <ml>, done.',
  ].join('\n');

  const recentTurns = (user.history || []).slice(-6).map((h) => ({
    role: h.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: h.text }],
  }));

  const contents = [
    ...recentTurns,
    { role: 'user', parts: [{ text: messageText }] },
  ];

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.65,
          maxOutputTokens: 350,
        },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return null;
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text)
      .filter(Boolean)
      .join('\n')
      .trim();

    return text || null;
  } catch {
    return null;
  }
}
