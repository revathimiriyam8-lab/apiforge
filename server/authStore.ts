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
