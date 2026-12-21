/**
 * Pure fitness calculations, workout plan generation, and exercise coaching library.
 */

export const GOALS = {
  lose_weight: { id: 'lose_weight', label: 'Fat Loss & Conditioning', calorieDelta: -450, proteinPerKg: 2.0 },
  build_muscle: { id: 'build_muscle', label: 'Muscle & Strength', calorieDelta: 300, proteinPerKg: 2.0 },
  stay_fit: { id: 'stay_fit', label: 'General Fitness & Mobility', calorieDelta: 0, proteinPerKg: 1.6 },
  endurance: { id: 'endurance', label: 'Stamina & Endurance', calorieDelta: 150, proteinPerKg: 1.7 },
};

export const ACTIVITY_MULTIPLIERS = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  athlete: 1.9,
};

export const LEVELS = {
  beginner: { id: 'beginner', label: 'Beginner', setsMod: 0, repLabel: '10-12' },
  intermediate: { id: 'intermediate', label: 'Intermediate', setsMod: 1, repLabel: '8-12' },
  advanced: { id: 'advanced', label: 'Advanced', setsMod: 1, repLabel: '6-12' },
};

export const EQUIPMENT_TYPES = {
  bodyweight: { id: 'bodyweight', label: 'No Equipment (Bodyweight)' },
  dumbbells: { id: 'dumbbells', label: 'Home Dumbbells' },
  gym: { id: 'gym', label: 'Full Gym' },
};

const EXERCISE_LIBRARY = [
  {
    name: 'Squat',
    aliases: ['squat', 'squats', 'goblet squat', 'barbell squat'],
    muscles: 'Quads, Glutes, Core',
    cues: [
      'Feet shoulder-width apart, toes slightly turned out.',
      'Brace your core and sit hips back and down until thighs are at least parallel.',
      'Keep knees tracking over toes and drive through the mid-foot to stand.',
    ],
  },
  {
    name: 'Push-Up',
    aliases: ['pushup', 'push-up', 'pushups', 'push up'],
    muscles: 'Chest, Triceps, Front Delts, Core',
    cues: [
      'Hands just outside shoulder width; body in a straight plank from head to heels.',
      'Tuck elbows roughly 45 degrees (avoid flaring straight out).',
      'Lower chest near the floor with control, then press up fully.',
    ],
  },
  {
    name: 'Plank',
    aliases: ['plank', 'planks', 'forearm plank'],
    muscles: 'Deep Core, Shoulders, Glutes',
    cues: [
      'Elbows stacked directly under shoulders, glutes squeezed, ribs tucked down.',
      'Avoid sagging lower back or hiking hips too high.',
      'Breathe steadily through the nose while holding tension.',
    ],
  },
  {
    name: 'Deadlift / Hip Hinge',
    aliases: ['deadlift', 'rdl', 'romanian deadlift', 'hinge'],
    muscles: 'Hamstrings, Glutes, Back',
    cues: [
      'Keep a neutral spine and pull lats down ("protect your armpits").',
      'Push hips straight back while keeping the weight close to your shins/thighs.',
      'Drive hips forward to lock out without hyperextending your lower back.',
    ],
  },
  {
    name: 'Row',
    aliases: ['row', 'rows', 'dumbbell row', 'barbell row', 'inverted row'],
    muscles: 'Upper Back, Lats, Biceps',
    cues: [
      'Hinge slightly with a flat back and stable core.',
      'Pull elbows toward your hips rather than shrugging shoulders up.',
      'Pause briefly at the top and lower the weight under control.',
    ],
  },
  {
    name: 'Lunge',
    aliases: ['lunge', 'lunges', 'split squat'],
    muscles: 'Quads, Glutes, Balance',
    cues: [
      'Take a controlled step forward or backward so both knees bend ~90 degrees.',
      'Keep torso tall and front heel planted firmly.',
      'Push through the front foot to return to standing.',
    ],
  },
  {
    name: 'Burpee',
    aliases: ['burpee', 'burpees'],
    muscles: 'Full Body, Conditioning',
    cues: [
      'Squat down, place hands on the floor, and step or jump back into a solid plank.',
      'Keep your core tight—step back if your lower back starts to sag.',
      'Jump or step feet forward and stand/jump smoothly.',
    ],
  },
];

/**
 * Computes BMI and WHO-style classification.
 * @param {number} weightKg
 * @param {number} heightCm
 */
export function calculateBMI(weightKg, heightCm) {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) {
    return null;
  }
  const heightM = heightCm / 100;
  const bmi = Number((weightKg / (heightM * heightM)).toFixed(1));
  let category = 'Normal weight';
  if (bmi < 18.5) category = 'Underweight';
  else if (bmi >= 25 && bmi < 30) category = 'Overweight';
  else if (bmi >= 30) category = 'Obesity';
  return { bmi, category };
}

/**
 * Computes BMR, TDEE, daily calorie target, macro breakdown, and water target.
 * Uses the Mifflin-St Jeor equation.
 */
export function calculateNutritionTargets({
  weightKg = 70,
  heightCm = 172,
  age = 28,
  sex = 'other',
  activityLevel = 'moderate',
  goal = 'stay_fit',
}) {
  const goalCfg = GOALS[goal] || GOALS.stay_fit;
  const multiplier = ACTIVITY_MULTIPLIERS[activityLevel] || ACTIVITY_MULTIPLIERS.moderate;

  let sexOffset = -78;
  if (sex === 'male') sexOffset = 5;
  else if (sex === 'female') sexOffset = -161;

  const bmr = Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + sexOffset);
  const tdee = Math.round(bmr * multiplier);
  const minSafeCalories = sex === 'male' ? 1500 : 1200;
  const targetCalories = Math.max(minSafeCalories, tdee + goalCfg.calorieDelta);

  const proteinG = Math.round(weightKg * goalCfg.proteinPerKg);
  const fatCalories = Math.round(targetCalories * 0.27);
  const fatG = Math.round(fatCalories / 9);
  const remainingCalories = Math.max(200, targetCalories - proteinG * 4 - fatG * 9);
  const carbsG = Math.round(remainingCalories / 4);
  const waterMl = Math.round(weightKg * 35);

  return {
    bmr,
    tdee,
    targetCalories,
    macros: { proteinG, carbsG, fatG },
    waterMl,
    goalLabel: goalCfg.label,
  };
}

const WORKOUT_TEMPLATES = {
  bodyweight: {
    strengthA: [
      { name: 'Bodyweight Squat', sets: 3, reps: '12-15', rest: '60s' },
      { name: 'Push-Ups (or Incline Push-Ups)', sets: 3, reps: '8-15', rest: '60s' },
      { name: 'Reverse Lunges', sets: 3, reps: '10/leg', rest: '60s' },
      { name: 'Superman Back Extensions', sets: 3, reps: '12-15', rest: '45s' },
      { name: 'Forearm Plank', sets: 3, reps: '30-45s', rest: '45s' },
    ],
    strengthB: [
      { name: 'Glute Bridges', sets: 3, reps: '15', rest: '60s' },
      { name: 'Pike Push-Ups (or Wall Push-Ups)', sets: 3, reps: '8-12', rest: '60s' },
      { name: 'Split Squats', sets: 3, reps: '10/leg', rest: '60s' },
      { name: 'Towel / Doorway Rows', sets: 3, reps: '10-12', rest: '60s' },
      { name: 'Dead Bug', sets: 3, reps: '10/side', rest: '45s' },
    ],
    conditioning: [
      { name: 'Jumping Jacks', sets: 4, reps: '40s work / 20s rest', rest: '20s' },
      { name: 'Mountain Climbers', sets: 4, reps: '30s work / 30s rest', rest: '30s' },
      { name: 'Squat Pulses or Step-Back Burpees', sets: 4, reps: '30s work / 30s rest', rest: '30s' },
      { name: 'Shadow Boxing or High Knees', sets: 4, reps: '30s work / 30s rest', rest: '30s' },
    ],
  },
  dumbbells: {
    strengthA: [
      { name: 'Dumbbell Goblet Squat', sets: 3, reps: '10-12', rest: '75s' },
      { name: 'Dumbbell Floor / Bench Press', sets: 3, reps: '10-12', rest: '75s' },
      { name: 'One-Arm Dumbbell Row', sets: 3, reps: '10-12/side', rest: '60s' },
      { name: 'Dumbbell Overhead Press', sets: 3, reps: '8-12', rest: '60s' },
      { name: 'Weighted Plank or Russian Twists', sets: 3, reps: '30-45s', rest: '45s' },
    ],
    strengthB: [
      { name: 'Dumbbell Romanian Deadlift', sets: 3, reps: '10-12', rest: '75s' },
      { name: 'Dumbbell Walking or Reverse Lunge', sets: 3, reps: '10/leg', rest: '60s' },
      { name: 'Dumbbell Bent-Over Row', sets: 3, reps: '10-12', rest: '60s' },
      { name: 'Dumbbell Lateral Raises', sets: 3, reps: '12-15', rest: '45s' },
      { name: 'Dumbbell Bicep Curls + Overhead Tricep Ext', sets: 2, reps: '12 each', rest: '45s' },
    ],
    conditioning: [
      { name: 'Dumbbell Thrusters (light)', sets: 4, reps: '10-12', rest: '45s' },
      { name: 'Alternating Dumbbell Swings', sets: 4, reps: '15', rest: '45s' },
      { name: 'Mountain Climbers', sets: 4, reps: '30s', rest: '30s' },
      { name: 'Farmer Carry Walk', sets: 3, reps: '40s', rest: '45s' },
    ],
  },
  gym: {
    strengthA: [
      { name: 'Barbell Back Squat or Leg Press', sets: 3, reps: '8-10', rest: '90s' },
      { name: 'Barbell or Dumbbell Bench Press', sets: 3, reps: '8-10', rest: '90s' },
      { name: 'Lat Pulldown or Assisted Pull-Ups', sets: 3, reps: '8-12', rest: '75s' },
      { name: 'Seated Dumbbell Shoulder Press', sets: 3, reps: '10', rest: '60s' },
      { name: 'Cable Pallof Press or Hanging Knee Raise', sets: 3, reps: '12', rest: '45s' },
    ],
    strengthB: [
      { name: 'Romanian Deadlift or Trap-Bar Deadlift', sets: 3, reps: '8-10', rest: '90s' },
      { name: 'Seated Cable Row', sets: 3, reps: '10-12', rest: '75s' },
      { name: 'Incline Dumbbell Press', sets: 3, reps: '10', rest: '75s' },
      { name: 'Bulgarian Split Squats or Leg Curl', sets: 3, reps: '10/leg', rest: '60s' },
      { name: 'Face Pulls', sets: 3, reps: '15', rest: '45s' },
    ],
    conditioning: [
      { name: 'Rowing Machine or Bike Intervals', sets: 6, reps: '30s hard / 60s easy', rest: '60s' },
      { name: 'Kettlebell Swings', sets: 4, reps: '15', rest: '45s' },
      { name: 'Sled Push or Incline Treadmill Walk', sets: 4, reps: '45s', rest: '45s' },
      { name: 'Cable Woodchoppers', sets: 3, reps: '12/side', rest: '45s' },
    ],
  },
};

const RECOVERY_DAY = [
  { name: 'Brisk Walk or Light Cycling', sets: 1, reps: '25-35 min', rest: '-' },
  { name: 'Hip Flexor & Hamstring Stretch', sets: 2, reps: '45s/side', rest: '15s' },
  { name: 'Thoracic Spine Openers + Cat-Cow', sets: 2, reps: '10 reps', rest: '15s' },
];

/**
 * Generates a 7-day structured workout plan customized by goal, level, and equipment.
 */
export function generateWeeklyPlan({
  goal = 'stay_fit',
  level = 'beginner',
  equipment = 'bodyweight',
} = {}) {
  const eqKey = WORKOUT_TEMPLATES[equipment] ? equipment : 'bodyweight';
  const lvlCfg = LEVELS[level] || LEVELS.beginner;
  const tpl = WORKOUT_TEMPLATES[eqKey];

  const adjustSets = (items) =>
    items.map((item) => ({
      ...item,
      sets: item.sets > 1 ? Math.max(2, item.sets + lvlCfg.setsMod) : item.sets,
    }));

  const isFatLossOrEndurance = goal === 'lose_weight' || goal === 'endurance';

  const days = [
    { day: 'Monday', focus: 'Full Body Strength A', durationMin: 40, exercises: adjustSets(tpl.strengthA) },
    {
      day: 'Tuesday',
      focus: isFatLossOrEndurance ? 'HIIT & Conditioning' : 'Active Recovery & Mobility',
      durationMin: isFatLossOrEndurance ? 25 : 30,
      exercises: isFatLossOrEndurance ? tpl.conditioning : RECOVERY_DAY,
    },
    { day: 'Wednesday', focus: 'Full Body Strength B', durationMin: 40, exercises: adjustSets(tpl.strengthB) },
    { day: 'Thursday', focus: 'Active Recovery & Steps (8k-10k)', durationMin: 30, exercises: RECOVERY_DAY },
    { day: 'Friday', focus: 'Strength & Core Mix', durationMin: 40, exercises: adjustSets(tpl.strengthA) },
    {
      day: 'Saturday',
      focus: goal === 'build_muscle' ? 'Hypertrophy & Accessories (B)' : 'Cardio Conditioning Circuit',
      durationMin: 35,
      exercises: goal === 'build_muscle' ? adjustSets(tpl.strengthB) : tpl.conditioning,
    },
    { day: 'Sunday', focus: 'Rest & Mobility Reset', durationMin: 20, exercises: RECOVERY_DAY },
  ];

  return {
    goal: GOALS[goal]?.label || GOALS.stay_fit.label,
    level: lvlCfg.label,
    equipment: EQUIPMENT_TYPES[eqKey].label,
    days,
  };
}

/**
 * Returns today's workout entry (Monday = index 0 ... Sunday = index 6).
 */
export function getTodayWorkout(profile = {}, date = new Date()) {
  const plan = generateWeeklyPlan(profile);
  const jsDay = date.getDay(); // 0=Sun..6=Sat
  const idx = jsDay === 0 ? 6 : jsDay - 1;
  return {
    plan,
    today: plan.days[idx],
  };
}

export function formatDayWorkoutText(dayEntry, meta = {}) {
  const header = meta.equipment
    ? `🏋️ *${dayEntry.day}: ${dayEntry.focus}* (~${dayEntry.durationMin} min)\n_${meta.level} • ${meta.equipment}_`
    : `🏋️ *${dayEntry.day}: ${dayEntry.focus}* (~${dayEntry.durationMin} min)`;

  const lines = dayEntry.exercises.map(
    (ex, i) => `${i + 1}. *${ex.name}* — ${ex.sets} × ${ex.reps}${ex.rest !== '-' ? ` (rest ${ex.rest})` : ''}`
  );
  return `${header}\n\n${lines.join('\n')}\n\nReply *"done"* after finishing to log your session and boost your streak!`;
}

export function formatWeeklyOverviewText(plan) {
  const lines = plan.days.map((d) => `• *${d.day.slice(0, 3)}*: ${d.focus} (${d.durationMin}m)`);
  return [
    `📅 *Your 7-Day Fitness Plan*`,
    `Goal: _${plan.goal}_ | Level: _${plan.level}_`,
    `Equipment: _${plan.equipment}_`,
    '',
    ...lines,
    '',
    `Reply *"today"* for today's full exercises & sets.`,
  ].join('\n');
}

/**
 * Looks up form cues for common exercises from the built-in offline library.
 */
export function lookupExercise(text) {
  const normalized = String(text || '').toLowerCase();
  for (const ex of EXERCISE_LIBRARY) {
    if (ex.aliases.some((alias) => normalized.includes(alias))) {
      return ex;
    }
  }
  return null;
}

export function formatExerciseGuide(ex) {
  return [
    `🎯 *${ex.name}* (${ex.muscles})`,
    ...ex.cues.map((c, idx) => `${idx + 1}. ${c}`),
  ].join('\n');
}
