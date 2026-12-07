import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import type { BackupEntry, FontProject, ProjectSummary } from './src/types/font.ts';
import { contoursToSvgPath } from './src/engine/bezier.ts';
import {
  compileStyleToBinary,
  parseFontBinaryToProject,
  validateFontProject,
} from './src/engine/fontCompiler.ts';
import { createBlankProject, createStarterProjects } from './src/engine/starterProjects.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROJECTS_ROOT = path.resolve(__dirname, 'TypeFoundryProjects');
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const SAFE_BACKUP_RE = /^backup-[a-zA-Z0-9_.-]{1,80}\.json$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SESSION_SIGNING_KEY = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const revokedTokenIds = new Set<string>();

interface StoredStudioUser {
  id: string;
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface PublicStudioUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

interface SessionPayload {
  jti: string;
  sub: string;
  email: string;
  name: string;
  exp: number;
}

function getUsersFilePath(): string {
  ensureDir(PROJECTS_ROOT);
  return resolveInside(PROJECTS_ROOT, '.studio-users.json');
}

function readUsersFromDisk(): StoredStudioUser[] {
  const usersPath = getUsersFilePath();
  if (!fs.existsSync(usersPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(usersPath, 'utf-8'));
    return Array.isArray(parsed) ? (parsed as StoredStudioUser[]) : [];
  } catch {
    return [];
  }
}

function writeUsersToDisk(users: StoredStudioUser[]): void {
  writeJsonAtomic(getUsersFilePath(), users);
}

function toPublicUser(user: StoredStudioUser): PublicStudioUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

function hashPassword(password: string): { salt: string; passwordHash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, passwordHash };
}

function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signSessionToken(user: StoredStudioUser): string {
  const payload: SessionPayload = {
    jti: crypto.randomBytes(16).toString('hex'),
    sub: user.id,
    email: user.email,
    name: user.name,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): { payload: SessionPayload; user: StoredStudioUser } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf-8');
  const b = Buffer.from(expectedSig, 'utf-8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!payload?.jti || !payload?.sub || typeof payload.exp !== 'number') return null;
    if (payload.exp <= Date.now()) return null;
    if (revokedTokenIds.has(payload.jti)) return null;

    const users = readUsersFromDisk();
    const user = users.find((u) => u.id === payload.sub);
    if (!user) return null;
    return { payload, user };
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sign in required to perform this studio action.' });
    return;
  }
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  next();
}

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/** Strict path confinement preventing path traversal outside TypeFoundryProjects/. */
function resolveProjectDir(projectId: string): string {
  if (!SAFE_ID_RE.test(projectId)) {
    throw new Error('Invalid project identifier.');
  }
  const resolved = path.resolve(PROJECTS_ROOT, projectId);
  if (!resolved.startsWith(PROJECTS_ROOT + path.sep)) {
    throw new Error('Invalid project path.');
  }
  return resolved;
}

function resolveInside(baseDir: string, ...segments: string[]): string {
  const resolved = path.resolve(baseDir, ...segments);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Path escapes allowed workspace directory.');
  }
  return resolved;
}

function sanitizeFilename(input: string): string {
  return input.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'glyph';
}

/** Atomic JSON write to avoid partial/corrupted local project files. */
function writeJsonAtomic(filePath: string, data: unknown): void {
  const tempPath = `${filePath}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tempPath, filePath);
}

/** Write full project folder: project.json, glyphs/*.svg, exports/, and backups/. */
function persistProjectToDisk(project: FontProject, createBackup = false): void {
  ensureDir(PROJECTS_ROOT);
  const projectDir = resolveProjectDir(project.id);
  const glyphsDir = resolveInside(projectDir, 'glyphs');
  const exportsDir = resolveInside(projectDir, 'exports');
  const backupsDir = resolveInside(projectDir, 'backups');

  ensureDir(projectDir);
  ensureDir(glyphsDir);
  ensureDir(exportsDir);
  ensureDir(backupsDir);

  const projectFile = resolveInside(projectDir, 'project.json');

  // Create rolling backup of previous state before overwriting
  if (createBackup && fs.existsSync(projectFile)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = resolveInside(backupsDir, `backup-${stamp}.json`);
    fs.copyFileSync(projectFile, backupFile);
    // Prune older backups beyond 15
    const files = fs
      .readdirSync(backupsDir)
      .filter((f) => SAFE_BACKUP_RE.test(f))
      .sort()
      .reverse();
    for (const oldFile of files.slice(15)) {
      fs.unlinkSync(resolveInside(backupsDir, oldFile));
    }
  }

  writeJsonAtomic(projectFile, project);

  // Sync active style's glyphs as standalone SVG files under glyphs/
  const activeStyle =
    project.styles.find((s) => s.id === project.activeStyleId) || project.styles[0];
  if (activeStyle) {
    const upm = project.metrics.unitsPerEm || 1000;
    const asc = project.metrics.ascender || 800;
    for (const glyph of Object.values(activeStyle.glyphs)) {
      if (glyph.contours.length === 0) continue;
      const d = contoursToSvgPath(glyph.contours, asc);
      const svgContent = [
        `<?xml version="1.0" encoding="UTF-8"?>`,
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(glyph.advanceWidth, 200)} ${upm}">`,
        `  <!-- TypeFoundry Glyph: ${glyph.name} (U+${glyph.unicode.toString(16).toUpperCase().padStart(4, '0')}) -->`,
        `  <path d="${d}" fill="#29252D" fill-rule="nonzero" />`,
        `</svg>`,
      ].join('\n');
      const safeName = sanitizeFilename(`${glyph.name}_U${glyph.unicode.toString(16).toUpperCase()}`);
      const svgPath = resolveInside(glyphsDir, `${safeName}.svg`);
      fs.writeFileSync(svgPath, svgContent, 'utf-8');
    }
  }
}

function readProjectFromDisk(projectId: string): FontProject | null {
  const projectDir = resolveProjectDir(projectId);
  const projectFile = resolveInside(projectDir, 'project.json');
  if (!fs.existsSync(projectFile)) return null;
  const raw = fs.readFileSync(projectFile, 'utf-8');
  return JSON.parse(raw) as FontProject;
}

function summarizeProject(project: FontProject): ProjectSummary {
  const activeStyle =
    project.styles.find((s) => s.id === project.activeStyleId) || project.styles[0];
  const glyphCount = activeStyle ? Object.keys(activeStyle.glyphs).length : 0;
  const kerningCount = activeStyle ? activeStyle.kerning.length : 0;

  const previewChars = ['A', 'g', 'R', 'a', 'e', 'o', 'S', '2', '&'];
  const sampleGlyphs: ProjectSummary['sampleGlyphs'] = {};
  if (activeStyle) {
    for (const ch of previewChars) {
      const g = activeStyle.glyphs[String(ch.codePointAt(0))];
      if (g) {
        sampleGlyphs[ch] = { contours: g.contours, advanceWidth: g.advanceWidth };
      }
    }
  }

  return {
    id: project.id,
    name: project.name,
    slug: project.slug,
    designer: project.designer,
    foundry: project.foundry,
    version: project.version,
    classification: project.classification,
    updatedAt: project.updatedAt,
    styleCount: project.styles.length,
    glyphCount,
    kerningCount,
    previewChars,
    sampleGlyphs,
    metrics: project.metrics,
  };
}

function seedStarterProjectsIfEmpty(): void {
  ensureDir(PROJECTS_ROOT);
  const existing = fs
    .readdirSync(PROJECTS_ROOT)
    .filter((entry) => {
      if (!SAFE_ID_RE.test(entry)) return false;
      const pFile = path.join(PROJECTS_ROOT, entry, 'project.json');
      return fs.existsSync(pFile);
    });

  if (existing.length === 0) {
    const starters = createStarterProjects();
    for (const proj of starters) {
      persistProjectToDisk(proj, false);
    }
  }
}

/** Generate standalone SVG Font XML representation for SVG export option. */
function buildSvgFontXml(project: FontProject, styleId?: string): string {
  const style =
    project.styles.find((s) => s.id === (styleId || project.activeStyleId)) || project.styles[0];
  if (!style) return '';
  const m = project.metrics;
  const escXml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const glyphLines = Object.values(style.glyphs)
    .sort((a, b) => a.unicode - b.unicode)
    .map((g) => {
      const d = contoursToSvgPath(g.contours);
      return `      <glyph glyph-name="${escXml(g.name)}" unicode="&#x${g.unicode.toString(16)};" horiz-adv-x="${Math.round(g.advanceWidth)}" d="${d}" />`;
    });

  const kernLines = style.kerning.map(
    (k) =>
      `      <hkern u1="&#x${k.left.codePointAt(0)!.toString(16)};" u2="&#x${k.right.codePointAt(0)!.toString(16)};" k="${Math.round(-k.value)}" />`
  );

  return [
    `<?xml version="1.0" standalone="no"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg">`,
    `  <defs>`,
    `    <font id="${escXml(project.slug)}-${escXml(style.name.toLowerCase())}" horiz-adv-x="${Math.round(m.unitsPerEm * 0.6)}">`,
    `      <font-face font-family="${escXml(project.name)}" font-weight="${style.weightClass}" units-per-em="${m.unitsPerEm}" ascent="${m.ascender}" descent="${m.descender}" cap-height="${m.capHeight}" x-height="${m.xHeight}" />`,
    `      <missing-glyph horiz-adv-x="500" />`,
    ...glyphLines,
    ...kernLines,
    `    </font>`,
    `  </defs>`,
    `</svg>`,
  ].join('\n');
}

async function startServer() {
  seedStarterProjectsIfEmpty();

  const app = express();
  app.use(express.json({ limit: '16mb' }));

  // --- Local-First Authentication API (Filesystem JSON Store, Zero Database) ---

  app.get('/api/auth/status', (_req, res) => {
    const users = readUsersFromDisk();
    res.json({ hasUsers: users.length > 0 });
  });

  app.post('/api/auth/register', (req, res) => {
    try {
      const body = req.body as { name?: unknown; email?: unknown; password?: unknown };
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (name.length < 2 || name.length > 80) {
        res.status(400).json({ error: 'Enter your name (at least 2 characters).' });
        return;
      }
      if (!EMAIL_RE.test(email) || email.length > 160) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
        return;
      }

      const users = readUsersFromDisk();
      if (users.some((u) => u.email === email)) {
        res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
        return;
      }

      const { salt, passwordHash } = hashPassword(password);
      const user: StoredStudioUser = {
        id: `usr_${crypto.randomBytes(8).toString('hex')}`,
        name,
        email,
        salt,
        passwordHash,
        createdAt: new Date().toISOString(),
      };
      users.push(user);
      writeUsersToDisk(users);

      const token = signSessionToken(user);
      res.status(201).json({ token, user: toPublicUser(user) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const body = req.body as { email?: unknown; password?: unknown };
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!EMAIL_RE.test(email) || !password) {
        res.status(400).json({ error: 'Enter a valid email and password.' });
        return;
      }

      const users = readUsersFromDisk();
      const user = users.find((u) => u.email === email);
      if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = signSessionToken(user);
      res.json({ token, user: toPublicUser(user) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Sign-in failed.' });
    }
  });

  app.get('/api/auth/me', (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    const verified = verifySessionToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Session expired or invalid.' });
      return;
    }
    res.json({ user: toPublicUser(verified.user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      const verified = verifySessionToken(token);
      if (verified) {
        revokedTokenIds.add(verified.payload.jti);
      }
    }
    res.json({ loggedOut: true });
  });

  // --- Local-First Project REST API (Filesystem-backed, Zero Database) ---

  app.get('/api/projects', (_req, res) => {
    try {
      seedStarterProjectsIfEmpty();
      const entries = fs.readdirSync(PROJECTS_ROOT);
      const summaries: ProjectSummary[] = [];

      for (const entry of entries) {
        if (!SAFE_ID_RE.test(entry)) continue;
        try {
          const proj = readProjectFromDisk(entry);
          if (proj) summaries.push(summarizeProject(proj));
        } catch {
          // Skip unreadable folders
        }
      }

      summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      res.json({
        storageRoot: 'TypeFoundryProjects/',
        projects: summaries,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list projects.' });
    }
  });

  app.get('/api/projects/:id', (req, res) => {
    try {
      const proj = readProjectFromDisk(req.params.id);
      if (!proj) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      res.json(proj);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid request.' });
    }
  });

  app.post('/api/projects', requireAuth, (req, res) => {
    try {
      const body = req.body as {
        mode?: 'new' | 'duplicate' | 'import-json';
        sourceProjectId?: string;
        name?: string;
        designer?: string;
        foundry?: string;
        classification?: FontProject['classification'];
        unitsPerEm?: number;
        seedTemplate?: 'minimal' | 'sans' | 'serif';
        project?: FontProject;
      };

      let created: FontProject;

      if (body.mode === 'duplicate' && body.sourceProjectId) {
        const source = readProjectFromDisk(body.sourceProjectId);
        if (!source) {
          res.status(404).json({ error: 'Source project not found.' });
          return;
        }
        const now = new Date().toISOString();
        const newName = (body.name || `${source.name} Copy`).trim();
        const slug =
          newName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'copy';
        created = {
          ...source,
          id: `${slug}-${Date.now().toString(36)}`,
          name: newName,
          slug,
          createdAt: now,
          updatedAt: now,
        };
      } else if (body.mode === 'import-json' && body.project) {
        const incoming = body.project;
        if (!Array.isArray(incoming.styles) || incoming.styles.length === 0 || !incoming.metrics) {
          res.status(400).json({ error: 'Imported JSON must include valid styles and metrics.' });
          return;
        }
        const now = new Date().toISOString();
        const safeName = (incoming.name || 'Imported Typeface').trim();
        const slug =
          safeName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'imported';
        created = {
          ...incoming,
          id: `${slug}-${Date.now().toString(36)}`,
          name: safeName,
          slug,
          updatedAt: now,
        };
      } else {
        created = createBlankProject({
          name: body.name || 'Untitled Typeface',
          designer: body.designer || 'Studio Designer',
          foundry: body.foundry || 'TypeFoundry Atelier',
          classification: body.classification || 'Sans-Serif',
          unitsPerEm: body.unitsPerEm || 1000,
          seedTemplate: body.seedTemplate || 'sans',
        });
      }

      persistProjectToDisk(created, false);
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create project.' });
    }
  });

  app.put('/api/projects/:id', requireAuth, (req, res) => {
    try {
      const projectId = req.params.id;
      resolveProjectDir(projectId);
      const payload = req.body as FontProject;
      if (!payload || typeof payload !== 'object' || !Array.isArray(payload.styles)) {
        res.status(400).json({ error: 'Malformed project payload.' });
        return;
      }

      const updated: FontProject = {
        ...payload,
        id: projectId,
        updatedAt: new Date().toISOString(),
      };
      persistProjectToDisk(updated, true);
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save project.' });
    }
  });

  app.delete('/api/projects/:id', requireAuth, (req, res) => {
    try {
      const projectDir = resolveProjectDir(req.params.id);
      if (!fs.existsSync(projectDir)) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      fs.rmSync(projectDir, { recursive: true, force: true });
      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete project.' });
    }
  });

  // --- Local Backups & Recovery ---

  app.get('/api/projects/:id/backups', (req, res) => {
    try {
      const projectDir = resolveProjectDir(req.params.id);
      const backupsDir = resolveInside(projectDir, 'backups');
      if (!fs.existsSync(backupsDir)) {
        res.json({ backups: [] });
        return;
      }
      const backups: BackupEntry[] = fs
        .readdirSync(backupsDir)
        .filter((f) => SAFE_BACKUP_RE.test(f))
        .sort()
        .reverse()
        .map((filename) => {
          const stat = fs.statSync(resolveInside(backupsDir, filename));
          return {
            filename,
            timestamp: stat.mtime.toISOString(),
            sizeBytes: stat.size,
          };
        });
      res.json({ backups });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to list backups.' });
    }
  });

  app.post('/api/projects/:id/backups/:filename/restore', requireAuth, (req, res) => {
    try {
      const { id, filename } = req.params;
      if (!SAFE_BACKUP_RE.test(filename)) {
        res.status(400).json({ error: 'Invalid backup filename.' });
        return;
      }
      const projectDir = resolveProjectDir(id);
      const backupFile = resolveInside(projectDir, 'backups', filename);
      if (!fs.existsSync(backupFile)) {
        res.status(404).json({ error: 'Backup not found.' });
        return;
      }
      const restored = JSON.parse(fs.readFileSync(backupFile, 'utf-8')) as FontProject;
      if (!Array.isArray(restored.styles) || restored.styles.length === 0 || !restored.metrics) {
        res.status(400).json({ error: 'Backup snapshot is corrupted or missing styles.' });
        return;
      }
      restored.id = id;
      restored.updatedAt = new Date().toISOString();
      persistProjectToDisk(restored, true);
      res.json(restored);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to restore backup.' });
    }
  });

  // --- Real Binary Font Export (OTF, TTF, WOFF, SVG Font, UFO-compatible JSON) ---

  app.post('/api/projects/:id/export', requireAuth, (req, res) => {
    try {
      const projectId = req.params.id;
      const body = req.body as {
        format: 'otf' | 'ttf' | 'woff' | 'svg' | 'ufo-json';
        styleId?: string;
        project?: FontProject;
      };

      const project = body.project
        ? { ...body.project, id: projectId }
        : readProjectFromDisk(projectId);
      if (!project) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      const style =
        project.styles.find((s) => s.id === (body.styleId || project.activeStyleId)) ||
        project.styles[0];
      if (!style) {
        res.status(400).json({ error: 'No style variant available.' });
        return;
      }

      const projectDir = resolveProjectDir(projectId);
      const exportsDir = resolveInside(projectDir, 'exports');
      ensureDir(exportsDir);

      const baseName = sanitizeFilename(`${project.slug}-${style.name.toLowerCase()}`);

      if (body.format === 'svg') {
        const xml = buildSvgFontXml(project, style.id);
        const filename = `${baseName}.svg`;
        const outPath = resolveInside(exportsDir, filename);
        fs.writeFileSync(outPath, xml, 'utf-8');
        res.json({
          filename,
          mimeType: 'image/svg+xml',
          savedPath: `TypeFoundryProjects/${projectId}/exports/${filename}`,
          byteLength: Buffer.byteLength(xml, 'utf-8'),
          base64: Buffer.from(xml, 'utf-8').toString('base64'),
        });
        return;
      }

      if (body.format === 'ufo-json') {
        const ufoPayload = {
          format: 'TypeFoundry-UFO3-Bundle',
          fontinfo: {
            familyName: project.name,
            styleName: style.name,
            versionMajor: parseInt(project.version.split('.')[0] || '1', 10) || 1,
            versionMinor: parseInt(project.version.split('.')[1] || '0', 10) || 0,
            unitsPerEm: project.metrics.unitsPerEm,
            ascender: project.metrics.ascender,
            descender: project.metrics.descender,
            capHeight: project.metrics.capHeight,
            xHeight: project.metrics.xHeight,
            italicAngle: style.italic ? style.italicAngle : 0,
            openTypeOS2WeightClass: style.weightClass,
            openTypeNameDesigner: project.designer,
            openTypeNameManufacturer: project.foundry,
            openTypeNameLicense: project.license,
          },
          kerning: style.kerning,
          glyphs: Object.values(style.glyphs).map((g) => ({
            name: g.name,
            unicode: g.unicode,
            advanceWidth: g.advanceWidth,
            svgPath: contoursToSvgPath(g.contours),
            contours: g.contours,
          })),
        };
        const json = JSON.stringify(ufoPayload, null, 2);
        const filename = `${baseName}.ufo.json`;
        const outPath = resolveInside(exportsDir, filename);
        fs.writeFileSync(outPath, json, 'utf-8');
        res.json({
          filename,
          mimeType: 'application/json',
          savedPath: `TypeFoundryProjects/${projectId}/exports/${filename}`,
          byteLength: Buffer.byteLength(json, 'utf-8'),
          base64: Buffer.from(json, 'utf-8').toString('base64'),
        });
        return;
      }

      const fmt: 'otf' | 'ttf' | 'woff' =
        body.format === 'woff' ? 'woff' : body.format === 'ttf' ? 'ttf' : 'otf';

      const binary = compileStyleToBinary(project, style, fmt, (data) =>
        new Uint8Array(zlib.deflateSync(data))
      );

      // Run round-trip validation report
      const validation = validateFontProject(project, style.id);

      const filename = `${baseName}.${fmt}`;
      const outPath = resolveInside(exportsDir, filename);
      fs.writeFileSync(outPath, binary);

      const mimeMap: Record<'otf' | 'ttf' | 'woff', string> = {
        otf: 'font/otf',
        ttf: 'font/ttf',
        woff: 'font/woff',
      };

      res.json({
        filename,
        mimeType: mimeMap[fmt],
        savedPath: `TypeFoundryProjects/${projectId}/exports/${filename}`,
        byteLength: binary.byteLength,
        base64: Buffer.from(binary).toString('base64'),
        validation,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Font export failed.' });
    }
  });

  // --- Real Binary Font Import (TTF, OTF, WOFF) ---

  app.post('/api/import/font', requireAuth, (req, res) => {
    try {
      const body = req.body as { filename?: string; base64?: string };
      if (!body.base64 || typeof body.base64 !== 'string') {
        res.status(400).json({ error: 'Missing font binary data.' });
        return;
      }
      const rawBuf = Buffer.from(body.base64, 'base64');
      if (rawBuf.byteLength < 64) {
        res.status(400).json({ error: 'File is too small to be a valid OpenType/TrueType font.' });
        return;
      }

      const importedProject = parseFontBinaryToProject(
        new Uint8Array(rawBuf),
        body.filename || 'ImportedFont',
        (data) => new Uint8Array(zlib.inflateSync(data))
      );

      persistProjectToDisk(importedProject, false);
      res.status(201).json(importedProject);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to parse font binary.',
      });
    }
  });

  // --- Server-Side Font Validation Endpoint ---

  app.post('/api/validate', (req, res) => {
    try {
      const body = req.body as { project: FontProject; styleId?: string };
      if (!body?.project) {
        res.status(400).json({ error: 'Missing project payload.' });
        return;
      }
      const report = validateFontProject(body.project, body.styleId);
      res.json(report);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Validation failed.' });
    }
  });

  // --- Vite Middleware (Dev) or Static Dist (Prod) ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TypeFoundry Studio server listening on http://localhost:${PORT}`);
  });
}

startServer();
