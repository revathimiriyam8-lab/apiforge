import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface LocalAuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

interface StoredUserRecord extends LocalAuthUser {
  passwordHash: string;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_DKLEN = 32;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const sessions = new Map<string, { userId: string; expiresAt: number }>();

function getUsersFilePath(): string {
  const root = path.resolve(process.env.APIFORGE_PROJECTS_DIR || path.join(process.cwd(), 'APIForgeProjects'));
  const authDir = path.resolve(root, 'auth');
  if (!authDir.startsWith(root)) {
    throw new Error('Path traversal blocked.');
  }
  if (!fs.existsSync(authDir)) {
    fs.mkdirSync(authDir, { recursive: true });
  }
  return path.join(authDir, 'users.json');
}

function loadUsers(): StoredUserRecord[] {
  const filePath = getUsersFilePath();
  if (!fs.existsSync(filePath)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (Array.isArray(raw)) {
      return raw.filter(
        (u): u is StoredUserRecord =>
          Boolean(u && typeof u.email === 'string' && typeof u.passwordHash === 'string')
      );
    }
  } catch {
    // Ignore corrupt file and fall back to empty list
  }
  return [];
}

function saveUsers(users: StoredUserRecord[]): void {
  const filePath = getUsersFilePath();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(users, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, SCRYPT_DKLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  try {
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    const derived = crypto.scryptSync(password, salt, expected.length, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
    });
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function publicUser(record: StoredUserRecord): LocalAuthUser {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    createdAt: record.createdAt,
  };
}

function issueSession(userId: string): string {
  const now = Date.now();
  for (const [tok, meta] of sessions.entries()) {
    if (meta.expiresAt <= now) sessions.delete(tok);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, { userId, expiresAt: now + SESSION_TTL_MS });
  return token;
}

export function registerLocalUser(name: string, email: string, password: string): {
  user: LocalAuthUser;
  token: string;
} {
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (cleanName.length < 2 || cleanName.length > 60) {
    throw new Error('Display name must be between 2 and 60 characters.');
  }
  if (!cleanEmail || cleanEmail.length > 120 || !EMAIL_RE.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (password.length < 6 || password.length > 128) {
    throw new Error('Password must be between 6 and 128 characters.');
  }

  const users = loadUsers();
  if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
    const err = new Error('An account with this email already exists.') as Error & { status?: number };
    err.status = 409;
    throw err;
  }

  const record: StoredUserRecord = {
    id: `usr-${crypto.randomBytes(6).toString('hex')}`,
    name: cleanName,
    email: cleanEmail,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  };
  users.push(record);
  saveUsers(users);
  const token = issueSession(record.id);
  return { user: publicUser(record), token };
}

export function authenticateLocalUser(email: string, password: string): {
  user: LocalAuthUser;
  token: string;
} | null {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) return null;
  const users = loadUsers();
  const match = users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!match) return null;
  if (!verifyPassword(password, match.passwordHash)) return null;
  const token = issueSession(match.id);
  return { user: publicUser(match), token };
}

export function getLocalAuthStatus(token: string | null): {
  authenticated: boolean;
  hasUsers: boolean;
  user: LocalAuthUser | null;
} {
  const users = loadUsers();
  const hasUsers = users.length > 0;
  const now = Date.now();
  if (token) {
    const meta = sessions.get(token);
    if (meta && meta.expiresAt > now) {
      const user = users.find((u) => u.id === meta.userId);
      if (user) {
        meta.expiresAt = now + SESSION_TTL_MS;
        return { authenticated: true, hasUsers, user: publicUser(user) };
      }
    }
    sessions.delete(token);
  }
  return { authenticated: false, hasUsers, user: null };
}

export function revokeLocalSession(token: string | null): boolean {
  if (!token) return false;
  return sessions.delete(token);
}
