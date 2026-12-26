import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { transaction, type Database } from './db.js';

export const SESSION_MS = 12 * 60 * 60 * 1000;
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const dummyHash = `${Buffer.alloc(16).toString('hex')}:${Buffer.alloc(64).toString('hex')}`;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, scryptOptions, (error, key) => error ? reject(error) : resolve(key));
  });
}

export function emailAddress(email: string) {
  return email.trim().toLowerCase();
}

export async function provisionAccount(pool: Database, email: string, password: string, legacyWorkspace?: string) {
  email = emailAddress(email);
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Invalid email');
  if (password.length < 12 || password.length > 256) throw new Error('Password must contain 12 to 256 characters');
  const id = randomUUID();
  const salt = randomBytes(16);
  const hash = `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
  return transaction(pool, async (client) => {
    await client.query('INSERT INTO story_users (id, email, password_hash) VALUES ($1, $2, $3)', [id, email, hash]);
    if (legacyWorkspace) {
      const claimed = await client.query(
        'UPDATE story_workspaces SET owner_id = $1 WHERE id = $2 AND owner_id IS NULL', [id, legacyWorkspace],
      );
      if (!claimed.rowCount) throw new Error('Legacy workspace is missing or already claimed');
      await client.query("INSERT INTO story_workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')", [legacyWorkspace, id]);
      return legacyWorkspace;
    }
    const workspace = randomUUID();
    await client.query('INSERT INTO story_workspaces (id, owner_id, name) VALUES ($1, $2, $3)', [workspace, id, 'Personal workspace']);
    await client.query("INSERT INTO story_workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')", [workspace, id]);
    return workspace;
  });
}

export async function startSession(pool: Database, email: string, password: string) {
  const result = await pool.query('SELECT id, password_hash FROM story_users WHERE email = $1', [emailAddress(email)]);
  const user = result.rows[0];
  const [salt, hash] = (user?.password_hash ?? dummyHash).split(':');
  const key = await derive(password, Buffer.from(salt, 'hex'));
  if (!timingSafeEqual(key, Buffer.from(hash, 'hex')) || !user) return null;
  const token = randomBytes(32).toString('base64url');
  await transaction(pool, async (client) => {
    await client.query('DELETE FROM story_sessions WHERE expires_at <= now()');
    await client.query(`INSERT INTO story_sessions (token_digest, user_id, expires_at, workspace_id)
      SELECT $1, $2, $3, id FROM story_workspaces WHERE owner_id = $2`, [digestToken(token), user.id, new Date(Date.now() + SESSION_MS)]);
  });
  return token;
}

function digestToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export type WorkspaceRole = 'owner' | 'editor' | 'reviewer' | 'viewer';
export type Identity = { id: string; email: string; workspace_id: string; role: WorkspaceRole };

export async function sessionIdentity(pool: Database, token?: string): Promise<Identity | undefined> {
  if (!token) return undefined;
  const result = await pool.query<Identity>(`SELECT u.id, u.email, s.workspace_id, m.role
    FROM story_sessions s JOIN story_users u ON u.id = s.user_id
    JOIN story_workspace_members m ON m.workspace_id = s.workspace_id AND m.user_id = s.user_id
    WHERE s.token_digest = $1 AND s.expires_at > now() AND m.active`, [digestToken(token)]);
  return result.rows[0];
}

export async function endSession(pool: Database, token?: string) {
  if (token) await pool.query('DELETE FROM story_sessions WHERE token_digest = $1', [digestToken(token)]);
}

export async function selectWorkspace(pool: Database, token: string, workspace: string) {
  const result = await pool.query(`UPDATE story_sessions s SET workspace_id = $2 WHERE token_digest = $1 AND expires_at > now()
    AND EXISTS (SELECT 1 FROM story_workspace_members m WHERE m.workspace_id = $2 AND m.user_id = s.user_id AND m.active)`, [digestToken(token), workspace]);
  return Boolean(result.rowCount);
}

/** 修改账号邮箱：先校验当前密码，再更新 story_users.email；不改动会话与工作区归属。 */
export async function changeEmail(pool: Database, identity: Identity, currentPassword: string, newEmail: string): Promise<string> {
  const email = emailAddress(newEmail);
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Invalid email');
  const { rows: [user] } = await pool.query('SELECT id, password_hash FROM story_users WHERE id = $1', [identity.id]);
  if (!user) throw new Error('Account is missing');
  const [salt, hash] = (user.password_hash ?? dummyHash).split(':');
  const key = await derive(currentPassword, Buffer.from(salt, 'hex'));
  if (!timingSafeEqual(key, Buffer.from(hash, 'hex'))) throw new Error('Password does not match');
  const duplicate = await pool.query('SELECT 1 FROM story_users WHERE email = $1 AND id <> $2', [email, identity.id]);
  if (duplicate.rowCount) throw new Error('Email is already in use');
  await pool.query('UPDATE story_users SET email = $2 WHERE id = $1', [identity.id, email]);
  return email;
}
