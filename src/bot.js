import {
  calculateBMI,
  calculateNutritionTargets,
  EQUIPMENT_TYPES,
  formatDayWorkoutText,
  formatExerciseGuide,
  formatWeeklyOverviewText,
  generateWeeklyPlan,
  getTodayWorkout,
  GOALS,
  LEVELS,
  lookupExercise,
} from './fitness.js';
import { generateGeminiFitnessReply } from './gemini.js';

const GOAL_BUTTONS = [
  { id: 'goal_lose_weight', title: 'Lose Weight' },
  { id: 'goal_build_muscle', title: 'Build Muscle' },
  { id: 'goal_stay_fit', title: 'Stay Fit' },
];

const LEVEL_BUTTONS = [
  { id: 'level_beginner', title: 'Beginner' },
  { id: 'level_intermediate', title: 'Intermediate' },
  { id: 'level_advanced', title: 'Advanced' },
];

const EQUIPMENT_BUTTONS = [
  { id: 'eq_bodyweight', title: 'No Equipment' },
  { id: 'eq_dumbbells', title: 'Dumbbells' },
  { id: 'eq_gym', title: 'Full Gym' },
];

const MAIN_MENU_BUTTONS = [
  { id: 'action_today', title: "Today's Workout" },
  { id: 'action_nutrition', title: 'Calories & Macros' },
  { id: 'action_done', title: 'Log Workout Done' },
];

function todayIsoDate(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function yesterdayIsoDate(date = new Date()) {
  const d = new Date(date);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function parseGoalInput(raw) {
  const s = raw.toLowerCase();
  if (s === 'goal_lose_weight' || s === '1' || /\b(lose|fat|weight|cut|lean)\b/.test(s)) return 'lose_weight';
  if (s === 'goal_build_muscle' || s === '2' || /\b(muscle|bulk|strength|gain|hypertrophy)\b/.test(s)) return 'build_muscle';
  if (s === 'goal_stay_fit' || s === '3' || /\b(fit|tone|health|mobility|maintain)\b/.test(s)) return 'stay_fit';
  if (s === 'goal_endurance' || s === '4' || /\b(endurance|stamina|run|cardio)\b/.test(s)) return 'endurance';
  return null;
}

function parseLevelInput(raw) {
  const s = raw.toLowerCase();
  if (s === 'level_beginner' || s === '1' || /\b(beginner|new|start)\b/.test(s)) return 'beginner';
  if (s === 'level_intermediate' || s === '2' || /\b(intermediate|mid|some)\b/.test(s)) return 'intermediate';
  if (s === 'level_advanced' || s === '3' || /\b(advanced|pro|experienced)\b/.test(s)) return 'advanced';
  return null;
}

function parseEquipmentInput(raw) {
  const s = raw.toLowerCase();
  if (s === 'eq_bodyweight' || s === '1' || /\b(no|none|bodyweight|home)\b/.test(s)) return 'bodyweight';
  if (s === 'eq_dumbbells' || s === '2' || /\b(dumbbell|dumbbells|db)\b/.test(s)) return 'dumbbells';
  if (s === 'eq_gym' || s === '3' || /\b(gym|barbell|machine|machines)\b/.test(s)) return 'gym';
  return null;
}

function parseStatsTriplet(raw) {
  // Matches e.g. "28 175 74", "stats 28 175 74", or "28, 175cm, 74kg"
  const nums = raw.match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 3) return null;
  const age = Math.round(Number(nums[0]));
  const heightCm = Math.round(Number(nums[1]));
  const weightKg = Number(nums[2]);
  if (age < 13 || age > 100 || heightCm < 110 || heightCm > 240 || weightKg < 30 || weightKg > 300) {
    return null;
  }
  const lower = raw.toLowerCase();
  let sex;
  if (/\b(male|man|m)\b/.test(lower)) sex = 'male';
  else if (/\b(female|woman|f)\b/.test(lower)) sex = 'female';
  return { age, heightCm, weightKg, ...(sex ? { sex } : {}) };
}

function formatHelpMenu(user) {
  const namePart = user.name ? `, *${user.name}*` : '';
  return [
    `💪 *FitPulse Coach Menu*${namePart}`,
    '',
    'Try any of these commands:',
    '• *today* — Get today’s workout',
    '• *plan* — View your 7-day split',
    '• *macros* — Calories, protein & water target',
    '• *done* — Log today’s workout & grow streak',
    '• *weight 74.5* — Log your body weight (kg)',
    '• *water 500* — Log water intake (ml)',
    '• *stats* — Progress, BMI & streak summary',
    '• *how to squat* — Exercise form cues',
    '• *reset* — Restart onboarding profile',
  ].join('\n');
}

function formatNutritionReply(user) {
  const p = user.profile;
  const bmi = calculateBMI(p.weightKg, p.heightCm);
  const t = calculateNutritionTargets(p);
  const dateKey = todayIsoDate();
  const loggedWater = user.logs.waterMlByDate[dateKey] || 0;

  return [
    `🥗 *Daily Nutrition & Hydration*`,
    `Goal: _${t.goalLabel}_`,
    bmi ? `BMI: *${bmi.bmi}* (${bmi.category})` : '',
    '',
    `🔥 Target Calories: *${t.targetCalories} kcal/day* (TDEE ~${t.tdee})`,
    `🥩 Protein: *${t.macros.proteinG}g*`,
    `🍚 Carbs: *${t.macros.carbsG}g*`,
    `🥑 Healthy Fats: *${t.macros.fatG}g*`,
    `💧 Water: *${loggedWater} / ${t.waterMl} ml* today`,
    '',
    `Update stats anytime: \`stats 28 175 74\` or \`weight 73.8\``,
  ]
    .filter(Boolean)
    .join('\n');
}

function formatProgressReply(user) {
  const p = user.profile;
  const bmi = calculateBMI(p.weightKg, p.heightCm);
  const t = calculateNutritionTargets(p);
  const dateKey = todayIsoDate();
  const waterToday = user.logs.waterMlByDate[dateKey] || 0;
  const recentWeights = user.logs.weights.slice(-3);
  const weightLine =
    recentWeights.length > 0
      ? recentWeights.map((w) => `${w.weightKg}kg (${w.date})`).join(' → ')
      : `${p.weightKg}kg (starting)`;

  return [
    `📊 *Fitness Stats for ${user.name || user.phone}*`,
    `Goal: *${GOALS[p.goal]?.label || p.goal}*`,
    `Level: *${LEVELS[p.level]?.label || p.level}* | Equipment: *${EQUIPMENT_TYPES[p.equipment]?.label || p.equipment}*`,
    `🔥 Workout Streak: *${user.streakDays || 0} day(s)*`,
    `🏋️ Total Workouts Logged: *${user.logs.workouts.length}*`,
    `⚖️ Weight Trend: ${weightLine}`,
    bmi ? `📏 BMI: *${bmi.bmi}* (${bmi.category})` : '',
    `💧 Today's Water: *${waterToday} / ${t.waterMl} ml*`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Processes one incoming WhatsApp/simulator message and updates persisted user state.
 */
export async function handleIncomingMessage({
  store,
  phone,
  text,
  buttonId = '',
  senderName = '',
  geminiConfig = {},
  now = new Date(),
}) {
  const user = store.getUser(phone);
  if (senderName && !user.name) {
    user.name = senderName.trim();
  }

  const rawInput = String(buttonId || text || '').trim();
  const lower = rawInput.toLowerCase();

  user.history.push({
    role: 'user',
    text: String(text || buttonId || '').trim(),
    timestamp: now.toISOString(),
  });

  const finalize = (replyText, buttons = [], intent = 'general', engine = 'rule') => {
    user.history.push({
      role: 'assistant',
      text: replyText,
      buttons,
      timestamp: new Date().toISOString(),
    });
    store.saveUser(user);
    return {
      text: replyText,
      buttons,
      meta: { engine, intent, onboardingStep: user.onboardingStep },
      user,
    };
  };

  // Global reset command
  if (lower === 'reset' || lower === '/reset' || lower === 'restart') {
    const fresh = store.resetUser(phone);
    fresh.onboardingStep = 'ask_name';
    const msg =
      `🔄 Profile reset! Let's start fresh.\n\nWhat's your *first name*?`;
    fresh.history.push({ role: 'assistant', text: msg, timestamp: now.toISOString() });
    store.saveUser(fresh);
    return {
      text: msg,
      buttons: [],
      meta: { engine: 'rule', intent: 'reset', onboardingStep: fresh.onboardingStep },
      user: fresh,
    };
  }

  // Allow explicit menu/help anytime
  if (/^(menu|help|\?|commands|start)$/i.test(lower) && user.onboardingStep === 'ready') {
    return finalize(formatHelpMenu(user), MAIN_MENU_BUTTONS, 'menu');
  }

  // Onboarding state machine
  if (user.onboardingStep === 'new') {
    user.onboardingStep = 'ask_name';
    if (user.name) {
      user.onboardingStep = 'ask_goal';
      return finalize(
        `👋 Hey *${user.name}*! I'm *FitPulse*, your WhatsApp fitness & nutrition coach.\n\nWhat's your primary goal right now?\n1. Lose Weight\n2. Build Muscle\n3. Stay Fit\n4. Endurance`,
        GOAL_BUTTONS,
        'onboarding_goal'
      );
    }
    return finalize(
      `👋 Welcome to *FitPulse* — your personal WhatsApp fitness & nutrition coach!\n\nBefore we build your plan, what's your *first name*?`,
      [],
      'onboarding_name'
    );
  }

  if (user.onboardingStep === 'ask_name') {
    // If user jumped straight to a goal or greeting, handle cleanly
    const maybeGoal = parseGoalInput(rawInput);
    if (maybeGoal) {
      user.profile.goal = maybeGoal;
      user.onboardingStep = 'ask_level';
      return finalize(
        `Awesome choice — *${GOALS[maybeGoal].label}*! 💪\n\nWhat's your current fitness level?`,
        LEVEL_BUTTONS,
        'onboarding_level'
      );
    }

    const cleanedName = rawInput.replace(/^(hi|hello|hey|i'm|im|my name is)\s+/i, '').trim();
    user.name = cleanedName && cleanedName.length <= 40 ? cleanedName : 'Athlete';
    user.onboardingStep = 'ask_goal';
    return finalize(
      `Nice to meet you, *${user.name}*! 🙌\n\nWhat's your main fitness goal?\n1. Lose Weight\n2. Build Muscle\n3. Stay Fit\n4. Endurance`,
      GOAL_BUTTONS,
      'onboarding_goal'
    );
  }

  if (user.onboardingStep === 'ask_goal') {
    const goal = parseGoalInput(rawInput);
    if (!goal) {
      return finalize(
        `Pick a goal to customize your workouts & macros:\n1. Lose Weight\n2. Build Muscle\n3. Stay Fit\n4. Endurance`,
        GOAL_BUTTONS,
        'onboarding_goal_retry'
      );
    }
    user.profile.goal = goal;
    user.onboardingStep = 'ask_level';
    return finalize(
      `Got it: *${GOALS[goal].label}* 🎯\n\nHow would you describe your fitness experience?`,
      LEVEL_BUTTONS,
      'onboarding_level'
    );
  }

  if (user.onboardingStep === 'ask_level') {
    const level = parseLevelInput(rawInput);
    if (!level) {
      return finalize(
        `Choose your fitness level:\n1. Beginner\n2. Intermediate\n3. Advanced`,
        LEVEL_BUTTONS,
        'onboarding_level_retry'
      );
    }
    user.profile.level = level;
    user.onboardingStep = 'ask_equipment';
    return finalize(
      `Great, *${LEVELS[level].label}* level selected.\n\nWhat equipment do you have access to?`,
      EQUIPMENT_BUTTONS,
      'onboarding_equipment'
    );
  }

  if (user.onboardingStep === 'ask_equipment') {
    const eq = parseEquipmentInput(rawInput);
    if (!eq) {
      return finalize(
        `Where will you train?\n1. No Equipment (Bodyweight)\n2. Home Dumbbells\n3. Full Gym`,
        EQUIPMENT_BUTTONS,
        'onboarding_equipment_retry'
      );
    }
    user.profile.equipment = eq;
    user.onboardingStep = 'ask_stats';
    return finalize(
      `Perfect — *${EQUIPMENT_TYPES[eq].label}*! 🏋️\n\nLast step for personalized calories & BMI: reply with your *age, height (cm), and weight (kg)* (for example: \`28 175 74 male\`), or reply *skip*.`,
      [{ id: 'skip_stats', title: 'Skip for now' }],
      'onboarding_stats'
    );
  }

  if (user.onboardingStep === 'ask_stats') {
    if (lower === 'skip' || lower === 'skip_stats') {
      user.onboardingStep = 'ready';
      return finalize(
        `✅ You're all set, *${user.name || 'Athlete'}*! (Using default stats — update anytime with \`stats 28 175 74\`).\n\nWhat would you like to see first?`,
        MAIN_MENU_BUTTONS,
        'onboarding_complete'
      );
    }
    const parsed = parseStatsTriplet(rawInput);
    if (!parsed) {
      return finalize(
        `Please send *age height_cm weight_kg* (e.g. \`29 178 76\`), or tap *Skip for now*.`,
        [{ id: 'skip_stats', title: 'Skip for now' }],
        'onboarding_stats_retry'
      );
    }
    Object.assign(user.profile, parsed);
    user.logs.weights.push({ date: todayIsoDate(now), weightKg: parsed.weightKg });
    user.onboardingStep = 'ready';
    const nutrition = calculateNutritionTargets(user.profile);
    return finalize(
      `✅ Setup complete, *${user.name || 'Athlete'}*!\n\nYour daily target is *${nutrition.targetCalories} kcal* (${nutrition.macros.proteinG}g protein) and *${nutrition.waterMl} ml* water.\n\nTap below to start:`,
      MAIN_MENU_BUTTONS,
      'onboarding_complete'
    );
  }

  // --- READY STATE COMMANDS & INTENTS ---

  // 1. Today's workout
  if (rawInput === 'action_today' || /^(today|workout|wod|today's workout)$/i.test(lower)) {
    const { plan, today } = getTodayWorkout(user.profile, now);
    return finalize(
      formatDayWorkoutText(today, plan),
      [
        { id: 'action_done', title: 'Mark Workout Done' },
        { id: 'action_plan', title: 'Full Week Plan' },
        { id: 'action_nutrition', title: 'Calories & Macros' },
      ],
      'today_workout'
    );
  }

  // 2. Full 7-day plan
  if (rawInput === 'action_plan' || /^(plan|week|weekly plan|schedule|split)$/i.test(lower)) {
    const plan = generateWeeklyPlan(user.profile);
    return finalize(
      formatWeeklyOverviewText(plan),
      MAIN_MENU_BUTTONS,
      'weekly_plan'
    );
  }

  // 3. Nutrition / Macros / BMI
  if (
    rawInput === 'action_nutrition' ||
    /^(macros|calories|nutrition|diet|bmi|tdee|calories & macros)$/i.test(lower)
  ) {
    return finalize(
      formatNutritionReply(user),
      [
        { id: 'action_water', title: '+250ml Water' },
        { id: 'action_today', title: "Today's Workout" },
      ],
      'nutrition'
    );
  }

  // 4. Log workout done
  if (
    rawInput === 'action_done' ||
    /^(done|finished|completed|log workout|log workout done|mark workout done)$/i.test(lower)
  ) {
    const todayKey = todayIsoDate(now);
    const yesterdayKey = yesterdayIsoDate(now);
    const { today } = getTodayWorkout(user.profile, now);

    if (user.lastWorkoutDate === todayKey) {
      return finalize(
        `👏 You already logged today's *${today.focus}* session! Current streak: *${user.streakDays} day(s)*.\n\nStay hydrated and recover well!`,
        [
          { id: 'action_water', title: '+250ml Water' },
          { id: 'action_nutrition', title: 'Calories & Macros' },
        ],
        'log_workout_duplicate'
      );
    }

    if (user.lastWorkoutDate === yesterdayKey) {
      user.streakDays = (user.streakDays || 0) + 1;
    } else {
      user.streakDays = 1;
    }
    user.lastWorkoutDate = todayKey;
    user.logs.workouts.push({
      date: todayKey,
      focus: today.focus,
      durationMin: today.durationMin,
    });

    return finalize(
      `🎉 *Workout Logged!* (${today.focus})\n🔥 Streak: *${user.streakDays} day(s)*\n🏋️ Total sessions: *${user.logs.workouts.length}*\n\nRefuel with protein and log your water!`,
      [
        { id: 'action_water', title: '+250ml Water' },
        { id: 'action_nutrition', title: 'Calories & Macros' },
      ],
      'log_workout'
    );
  }

  // 5. Log water (+250ml button or "water 500")
  if (rawInput === 'action_water' || /^water(?:\s+(\d+))?$/i.test(lower)) {
    const match = lower.match(/^water(?:\s+(\d+))?$/);
    const addMl = match && match[1] ? Number(match[1]) : 250;
    const clampedMl = Math.min(5000, Math.max(50, addMl));
    const dateKey = todayIsoDate(now);
    const prev = user.logs.waterMlByDate[dateKey] || 0;
    const next = prev + clampedMl;
    user.logs.waterMlByDate[dateKey] = next;
    const target = calculateNutritionTargets(user.profile).waterMl;
    const pct = Math.min(100, Math.round((next / target) * 100));

    return finalize(
      `💧 Added *${clampedMl} ml* water!\nToday's total: *${next} / ${target} ml* (${pct}%).`,
      [
        { id: 'action_water', title: '+250ml Water' },
        { id: 'action_today', title: "Today's Workout" },
      ],
      'log_water'
    );
  }

  // 6. Log weight ("weight 73.5" or "log weight 73.5kg")
  const weightMatch = lower.match(/^(?:log\s+)?weight\s+(\d+(?:\.\d+)?)\s*(?:kg)?$/i);
  if (weightMatch) {
    const kg = Number(weightMatch[1]);
    if (kg < 30 || kg > 300) {
      return finalize(`Please enter a valid weight in kg between 30 and 300 (e.g. \`weight 73.5\`).`, [], 'weight_invalid');
    }
    const prevWeight = user.profile.weightKg;
    user.profile.weightKg = kg;
    user.logs.weights.push({ date: todayIsoDate(now), weightKg: kg });
    const diff = Number((kg - prevWeight).toFixed(1));
    const diffStr = diff === 0 ? 'no change' : diff > 0 ? `+${diff} kg` : `${diff} kg`;
    const bmi = calculateBMI(kg, user.profile.heightCm);

    return finalize(
      `⚖️ Logged weight: *${kg} kg* (${diffStr} vs previous).\nUpdated BMI: *${bmi?.bmi}* (${bmi?.category}).`,
      [{ id: 'action_nutrition', title: 'Updated Macros' }],
      'log_weight'
    );
  }

  // 7. Update full stats ("stats 29 178 76") or view stats
  if (/^stats$/i.test(lower) || /^(progress|profile|summary)$/i.test(lower)) {
    return finalize(formatProgressReply(user), MAIN_MENU_BUTTONS, 'stats');
  }
  if (/^stats\s+/i.test(lower)) {
    const parsed = parseStatsTriplet(rawInput);
    if (!parsed) {
      return finalize(`Format: \`stats <age> <height_cm> <weight_kg>\` (e.g. \`stats 29 178 76\`).`, [], 'stats_invalid');
    }
    Object.assign(user.profile, parsed);
    user.logs.weights.push({ date: todayIsoDate(now), weightKg: parsed.weightKg });
    return finalize(
      `✅ Stats updated!\n\n${formatNutritionReply(user)}`,
      MAIN_MENU_BUTTONS,
      'stats_updated'
    );
  }

  // 8. Quick profile switches (goal / equipment / level)
  if (/^(goal|level|equipment)\s+/i.test(lower)) {
    if (lower.startsWith('goal ')) {
      const g = parseGoalInput(lower.slice(5));
      if (g) {
        user.profile.goal = g;
        return finalize(`🎯 Goal updated to *${GOALS[g].label}*!`, MAIN_MENU_BUTTONS, 'update_goal');
      }
    }
    if (lower.startsWith('level ')) {
      const l = parseLevelInput(lower.slice(6));
      if (l) {
        user.profile.level = l;
        return finalize(`📈 Level updated to *${LEVELS[l].label}*!`, MAIN_MENU_BUTTONS, 'update_level');
      }
    }
    if (lower.startsWith('equipment ')) {
      const e = parseEquipmentInput(lower.slice(10));
      if (e) {
        user.profile.equipment = e;
        return finalize(`🏋️ Equipment updated to *${EQUIPMENT_TYPES[e].label}*!`, MAIN_MENU_BUTTONS, 'update_equipment');
      }
    }
  }

  // 9. Optional Gemini AI coaching for open-ended fitness/nutrition questions
  const aiReply = await generateGeminiFitnessReply({
    user,
    messageText: rawInput,
    geminiConfig,
  });
  if (aiReply) {
    return finalize(aiReply, MAIN_MENU_BUTTONS, 'ai_coaching', 'gemini');
  }

  // 10. Built-in offline exercise form guide fallback
  const exercise = lookupExercise(rawInput);
  if (exercise) {
    return finalize(
      formatExerciseGuide(exercise),
      [{ id: 'action_today', title: "Today's Workout" }],
      'exercise_guide'
    );
  }

  // 11. Friendly fallback greeting / menu
  if (/^(hi|hello|hey|yo|good morning|good evening)/i.test(lower)) {
    return finalize(
      `👋 Hey *${user.name || 'Athlete'}*! Ready to crush your *${GOALS[user.profile.goal]?.label}* goal today?\n\nPick an action below or ask me a fitness question!`,
      MAIN_MENU_BUTTONS,
      'greeting'
    );
  }

  return finalize(
    `I'm your FitPulse coach! Ask about an exercise (e.g. _"how to squat"_), log progress (\`weight 74\`, \`water 500\`), or pick an option below:\n\n${formatHelpMenu(user)}`,
    MAIN_MENU_BUTTONS,
    'fallback_help'
  );
}
