import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateBMI,
  calculateNutritionTargets,
  generateWeeklyPlan,
  getTodayWorkout,
  lookupExercise,
} from '../src/fitness.js';

test('calculateBMI returns accurate BMI and classification', () => {
  const normal = calculateBMI(70, 175);
  assert.equal(normal.bmi, 22.9);
  assert.equal(normal.category, 'Normal weight');

  const over = calculateBMI(85, 175);
  assert.equal(over.category, 'Overweight');

  assert.equal(calculateBMI(0, 175), null);
});

test('calculateNutritionTargets adjusts calories and macros by goal', () => {
  const cut = calculateNutritionTargets({
    weightKg: 80,
    heightCm: 180,
    age: 30,
    sex: 'male',
    activityLevel: 'moderate',
    goal: 'lose_weight',
  });

  const bulk = calculateNutritionTargets({
    weightKg: 80,
    heightCm: 180,
    age: 30,
    sex: 'male',
    activityLevel: 'moderate',
    goal: 'build_muscle',
  });

  assert.ok(cut.targetCalories < cut.tdee);
  assert.ok(bulk.targetCalories > bulk.tdee);
  assert.equal(cut.macros.proteinG, 160);
  assert.equal(cut.waterMl, 2800);
});

test('generateWeeklyPlan customizes 7 days by equipment and experience level', () => {
  const beginnerBw = generateWeeklyPlan({
    goal: 'stay_fit',
    level: 'beginner',
    equipment: 'bodyweight',
  });
  const advGym = generateWeeklyPlan({
    goal: 'build_muscle',
    level: 'advanced',
    equipment: 'gym',
  });

  assert.equal(beginnerBw.days.length, 7);
  assert.equal(advGym.days.length, 7);
  assert.ok(advGym.days[0].exercises[0].sets > beginnerBw.days[0].exercises[0].sets);
  assert.match(advGym.days[0].exercises[0].name, /Squat|Leg Press/i);
});

test('getTodayWorkout and lookupExercise return expected structures', () => {
  const monday = new Date('2026-12-14T10:00:00Z'); // Monday
  const { today } = getTodayWorkout({ goal: 'lose_weight', level: 'beginner', equipment: 'dumbbells' }, monday);
  assert.equal(today.day, 'Monday');
  assert.ok(today.exercises.length >= 4);

  const guide = lookupExercise('how do I do a goblet squat?');
  assert.equal(guide.name, 'Squat');
  assert.ok(guide.cues.length >= 3);
});
