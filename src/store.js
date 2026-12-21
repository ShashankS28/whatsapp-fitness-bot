import fs from 'node:fs';
import path from 'node:path';

/**
 * Lightweight atomic JSON persistence per WhatsApp user (phone number).
 */
export class UserStore {
  /**
   * @param {string} dataDir
   */
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.usersDir = path.join(dataDir, 'users');
    fs.mkdirSync(this.usersDir, { recursive: true });
  }

  _sanitizePhone(phone) {
    const cleaned = String(phone || 'demo_user').replace(/[^a-zA-Z0-9_-]/g, '');
    return cleaned || 'demo_user';
  }

  _userFile(phone) {
    return path.join(this.usersDir, `${this._sanitizePhone(phone)}.json`);
  }

  _createDefaultUser(phone) {
    const now = new Date().toISOString();
    return {
      phone: this._sanitizePhone(phone),
      name: '',
      createdAt: now,
      updatedAt: now,
      onboardingStep: 'new',
      profile: {
        goal: 'stay_fit',
        level: 'beginner',
        equipment: 'bodyweight',
        age: 28,
        sex: 'other',
        heightCm: 172,
        weightKg: 72,
        activityLevel: 'moderate',
      },
      logs: {
        workouts: [],
        weights: [],
        waterMlByDate: {},
      },
      streakDays: 0,
      lastWorkoutDate: null,
      history: [],
    };
  }

  getUser(phone) {
    const filePath = this._userFile(phone);
    if (!fs.existsSync(filePath)) {
      const user = this._createDefaultUser(phone);
      this.saveUser(user);
      return user;
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  }

  saveUser(user) {
    user.updatedAt = new Date().toISOString();
    if (Array.isArray(user.history) && user.history.length > 60) {
      user.history = user.history.slice(-60);
    }
    const filePath = this._userFile(user.phone);
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(user, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
    return user;
  }

  resetUser(phone) {
    const user = this._createDefaultUser(phone);
    return this.saveUser(user);
  }

  listUsers() {
    if (!fs.existsSync(this.usersDir)) return [];
    const files = fs.readdirSync(this.usersDir).filter((f) => f.endsWith('.json'));
    return files
      .map((file) => {
        try {
          const u = JSON.parse(fs.readFileSync(path.join(this.usersDir, file), 'utf8'));
          return {
            phone: u.phone,
            name: u.name || u.phone,
            goal: u.profile?.goal,
            streakDays: u.streakDays || 0,
            updatedAt: u.updatedAt,
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }
}
