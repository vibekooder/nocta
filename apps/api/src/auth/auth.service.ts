import { hash, verify } from '@node-rs/argon2';
import {
  BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, UnauthorizedException,
} from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import type pg from 'pg';
import { ENV, type Env } from '../config/env.js';
import { DbService } from '../db/db.service.js';
import { RedisService } from '../redis/redis.service.js';
import { decrypt, encrypt, randomToken, recoveryCode, sha256 } from './crypto.js';
import { MailerService } from './mailer.service.js';
import { deviceLabel, SESSION_MAX_DAYS } from './request-context.js';
import type { LoginInput, RegisterInput } from '@nocta/contracts';

export const TERMS_VERSION = 'sandbox-2026-12';
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_SECONDS = 15 * 60;
const VERIFY_HOURS = 24;
const RESET_MINUTES = 30;

export interface ClientInfo { ip: string | null; userAgent: string | undefined; deviceId: string }

function ageOn(dob: string, today = new Date()): number {
  const d = new Date(`${dob}T00:00:00Z`);
  let age = today.getUTCFullYear() - d.getUTCFullYear();
  const m = today.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < d.getUTCDate())) age--;
  return age;
}

@Injectable()
export class AuthService {
  /** Real hash of a random string, so unknown emails cost as much as wrong passwords (no timing enumeration). */
  private readonly dummyHash = hash(randomToken(), ARGON);

  constructor(
    private readonly db: DbService,
    private readonly redis: RedisService,
    private readonly mailer: MailerService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // ---------------------------------------------------------------- registration
  async register(input: RegisterInput) {
    const rule = await this.db.one<{ allowed: boolean; min_age: number }>(
      'SELECT allowed, min_age FROM jurisdiction_rule WHERE country_code = $1', [input.countryCode],
    );
    if (rule && !rule.allowed) throw new ForbiddenException({ message: 'Raika is not available in your country.', field: 'countryCode' });
    const minAge = rule?.min_age ?? 18;
    const age = ageOn(input.dateOfBirth);
    if (age > 120) throw new BadRequestException({ message: 'Enter a valid date of birth', field: 'dateOfBirth' });
    if (age < minAge) throw new ForbiddenException({ message: `You must be at least ${minAge} to use Raika.`, field: 'dateOfBirth' });

    const passwordHash = await hash(input.password, ARGON);
    try {
      return await this.db.tx(async (c) => {
        const user = (await c.query<{ id: string }>(
          `INSERT INTO app_user (email, date_of_birth, country_code, terms_version, terms_accepted_at, password_changed_at)
           VALUES ($1, $2, $3, $4, now(), now()) RETURNING id`,
          [input.email, input.dateOfBirth, input.countryCode, TERMS_VERSION],
        )).rows[0]!;
        await c.query('INSERT INTO credential (user_id, password_hash) VALUES ($1, $2)', [user.id, passwordHash]);
        await this.issueVerification(user.id, input.email, c);
        await c.query(`INSERT INTO security_event (user_id, kind) VALUES ($1, 'registered')`, [user.id]);
        return { userId: user.id };
      });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new ConflictException({ message: 'An account with this email already exists.', field: 'email' });
      throw err;
    }
  }

  private async issueVerification(userId: string, email: string, c: pg.PoolClient) {
    const token = randomToken();
    await c.query(
      `INSERT INTO email_verification (user_id, token_hash, expires_at) VALUES ($1, $2, now() + make_interval(hours => $3))`,
      [userId, sha256(token), VERIFY_HOURS],
    );
    await this.mailer.send({
      userId, to: email, template: 'verify_email', subject: 'Verify your Raika email',
      body: `Confirm this address to finish setting up your account. The link expires in ${VERIFY_HOURS} hours.`,
      actionPath: `/verify-email?token=${token}`,
    }, c);
  }

  async resendVerification(userId: string) {
    const user = await this.db.one<{ email: string; email_verified_at: Date | null }>('SELECT email, email_verified_at FROM app_user WHERE id = $1', [userId]);
    if (!user || user.email_verified_at) return;
    const key = `verify_resend:${userId}`;
    if (!(await this.redis.client.set(key, '1', 'EX', 60, 'NX'))) throw new HttpException('Wait a minute before requesting another email', HttpStatus.TOO_MANY_REQUESTS);
    await this.db.tx((c) => this.issueVerification(userId, user.email, c));
  }

  async verifyEmail(token: string) {
    const ok = await this.db.tx(async (c) => {
      const row = (await c.query<{ user_id: string }>(
        `UPDATE email_verification SET used_at = now()
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`, [sha256(token)],
      )).rows[0];
      if (!row) return false;
      await c.query('UPDATE app_user SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $1', [row.user_id]);
      await c.query(`INSERT INTO security_event (user_id, kind) VALUES ($1, 'email_verified')`, [row.user_id]);
      return true;
    });
    if (!ok) throw new BadRequestException('This link is invalid or has expired. Request a new one from your dashboard.');
  }

  // ---------------------------------------------------------------- login
  async login(input: LoginInput, client: ClientInfo): Promise<{ token: string; expiresAt: Date }> {
    const lockKey = `login_fail:${input.email}`;
    const failures = Number(await this.redis.client.get(lockKey) ?? 0);
    if (failures >= MAX_FAILED_LOGINS) {
      throw new HttpException('Too many failed attempts. Try again in 15 minutes or reset your password.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const user = await this.db.one<{ id: string; email: string; status: string; password_hash: string; totp: Buffer | null }>(
      `SELECT u.id, u.email, u.status, c.password_hash, t.secret_ciphertext AS totp
         FROM app_user u JOIN credential c ON c.user_id = u.id
         LEFT JOIN totp_secret t ON t.user_id = u.id AND t.confirmed_at IS NOT NULL
        WHERE u.email = $1`, [input.email],
    );
    const valid = await verify(user?.password_hash ?? (await this.dummyHash), input.password).catch(() => false);
    if (!user || !valid) {
      await this.redis.client.multi().incr(lockKey).expire(lockKey, LOCKOUT_SECONDS).exec();
      if (user) await this.db.query(`INSERT INTO security_event (user_id, kind, ip) VALUES ($1, 'login_failed', $2)`, [user.id, client.ip]);
      throw new UnauthorizedException('Email or password is incorrect.');
    }
    if (user.status === 'closed') throw new ForbiddenException('This account is closed.');
    if (user.status === 'suspended') throw new ForbiddenException('This account is suspended. Contact support.');

    if (user.totp) {
      if (!input.code) throw new UnauthorizedException({ message: 'Enter the code from your authenticator app.', requires2fa: true });
      const okCode = await this.checkSecondFactor(user.id, user.totp, input.code);
      if (!okCode) {
        await this.redis.client.multi().incr(lockKey).expire(lockKey, LOCKOUT_SECONDS).exec();
        throw new UnauthorizedException({ message: 'That code is not valid.', requires2fa: true });
      }
    }
    await this.redis.client.del(lockKey);
    return this.createSession(user.id, user.email, client);
  }

  private async createSession(userId: string, email: string, client: ClientInfo) {
    const token = randomToken();
    const expiresAt = new Date(Date.now() + SESSION_MAX_DAYS * 864e5);
    const newDevice = await this.db.tx(async (c) => {
      const deviceHash = sha256(client.deviceId);
      const existing = (await c.query<{ id: string }>('SELECT id FROM device WHERE user_id = $1 AND fingerprint_hash = $2', [userId, deviceHash])).rows[0];
      const priorDevices = Number((await c.query<{ n: string }>('SELECT count(*) AS n FROM device WHERE user_id = $1', [userId])).rows[0]!.n);
      const device = (await c.query<{ id: string }>(
        `INSERT INTO device (user_id, fingerprint_hash, label, user_agent, last_ip)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_id, fingerprint_hash) DO UPDATE SET last_seen_at = now(), user_agent = EXCLUDED.user_agent, last_ip = EXCLUDED.last_ip
         RETURNING id`,
        [userId, deviceHash, deviceLabel(client.userAgent), client.userAgent ?? null, client.ip],
      )).rows[0]!;
      await c.query(
        `INSERT INTO session (user_id, device_id, token_hash, ip, user_agent, expires_at) VALUES ($1, $2, $3, $4, $5, $6)`,
        [userId, device.id, sha256(token), client.ip, client.userAgent ?? null, expiresAt],
      );
      await c.query(`INSERT INTO security_event (user_id, kind, ip, metadata) VALUES ($1, 'login', $2, $3)`,
        [userId, client.ip, { device: deviceLabel(client.userAgent), newDevice: !existing }]);
      return !existing && priorDevices > 0;
    });
    if (newDevice) {
      await this.mailer.send({
        userId, to: email, template: 'new_device', subject: 'New sign-in to your Raika account',
        body: `We noticed a sign-in from ${deviceLabel(client.userAgent)}${client.ip ? ` (IP ${client.ip})` : ''}. If this wasn't you, reset your password and sign out of all sessions.`,
        actionPath: '/settings/security',
      });
    }
    return { token, expiresAt };
  }

  async logout(sessionId: string) {
    await this.db.query('UPDATE session SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [sessionId]);
  }

  // ---------------------------------------------------------------- password
  async forgotPassword(email: string) {
    const key = `reset_req:${email}`;
    if (!(await this.redis.client.set(key, '1', 'EX', 60, 'NX'))) return; // silent: same response either way
    const user = await this.db.one<{ id: string }>(`SELECT id FROM app_user WHERE email = $1 AND status <> 'closed'`, [email]);
    if (!user) return;
    const token = randomToken();
    await this.db.query(
      `INSERT INTO password_reset (user_id, token_hash, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3))`,
      [user.id, sha256(token), RESET_MINUTES],
    );
    await this.mailer.send({
      userId: user.id, to: email, template: 'password_reset', subject: 'Reset your Raika password',
      body: `Use this link to choose a new password. It expires in ${RESET_MINUTES} minutes. If you didn't ask for this, you can ignore this email.`,
      actionPath: `/reset-password?token=${token}`,
    });
  }

  async resetPassword(token: string, newPassword: string) {
    const passwordHash = await hash(newPassword, ARGON);
    const user = await this.db.tx(async (c) => {
      const row = (await c.query<{ user_id: string }>(
        `UPDATE password_reset SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`,
        [sha256(token)],
      )).rows[0];
      if (!row) return null;
      await c.query('UPDATE credential SET password_hash = $2, updated_at = now() WHERE user_id = $1', [row.user_id, passwordHash]);
      await c.query('UPDATE app_user SET password_changed_at = now(), updated_at = now() WHERE id = $1', [row.user_id]);
      await c.query('UPDATE session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [row.user_id]);
      await c.query('UPDATE password_reset SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [row.user_id]);
      await c.query(`INSERT INTO security_event (user_id, kind) VALUES ($1, 'password_reset')`, [row.user_id]);
      return (await c.query<{ id: string; email: string }>('SELECT id, email FROM app_user WHERE id = $1', [row.user_id])).rows[0]!;
    });
    if (!user) throw new BadRequestException('This link is invalid or has expired. Request a new one.');
    await this.redis.client.del(`login_fail:${user.email}`);
    await this.mailer.send({
      userId: user.id, to: user.email, template: 'password_changed', subject: 'Your Raika password was changed',
      body: 'Your password was reset and every session was signed out. If this wasn\'t you, contact support immediately.',
    });
  }

  async changePassword(userId: string, sessionId: string, current: string, next: string) {
    const row = await this.db.one<{ password_hash: string; email: string }>(
      'SELECT c.password_hash, u.email FROM credential c JOIN app_user u ON u.id = c.user_id WHERE c.user_id = $1', [userId],
    );
    if (!row || !(await verify(row.password_hash, current).catch(() => false))) {
      throw new BadRequestException({ message: 'Current password is incorrect.', field: 'currentPassword' });
    }
    if (next.toLowerCase() === row.email) throw new BadRequestException({ message: 'Password must not be your email', field: 'newPassword' });
    const passwordHash = await hash(next, ARGON);
    await this.db.tx(async (c) => {
      await c.query('UPDATE credential SET password_hash = $2, updated_at = now() WHERE user_id = $1', [userId, passwordHash]);
      await c.query('UPDATE app_user SET password_changed_at = now(), updated_at = now() WHERE id = $1', [userId]);
      await c.query('UPDATE session SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL', [userId, sessionId]);
      await c.query(`INSERT INTO security_event (user_id, kind) VALUES ($1, 'password_changed')`, [userId]);
    });
    await this.mailer.send({
      userId, to: row.email, template: 'password_changed', subject: 'Your Raika password was changed',
      body: 'Your password was changed and your other sessions were signed out. If this wasn\'t you, reset your password now.',
    });
  }

  // ---------------------------------------------------------------- two-factor
  private totp(secretBase32: string, label: string) {
    return new TOTP({ issuer: 'Raika (sandbox)', label, algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secretBase32) });
  }

  /** Validates a TOTP code (once per time step) or an unused recovery code. */
  /** For sensitive actions (withdrawals): true if 2FA is off, or the code is valid. */
  async hasSecondFactor(userId: string): Promise<boolean> {
    return Boolean(await this.db.one('SELECT 1 FROM totp_secret WHERE user_id = $1 AND confirmed_at IS NOT NULL', [userId]));
  }

  async confirmSecondFactor(userId: string, code: string | undefined): Promise<{ required: boolean; ok: boolean }> {
    const row = await this.db.one<{ secret_ciphertext: Buffer }>('SELECT secret_ciphertext FROM totp_secret WHERE user_id = $1 AND confirmed_at IS NOT NULL', [userId]);
    if (!row) return { required: false, ok: true };
    if (!code) return { required: true, ok: false };
    return { required: true, ok: await this.checkSecondFactor(userId, row.secret_ciphertext, code) };
  }

  async checkSecondFactor(userId: string, ciphertext: Buffer, code: string): Promise<boolean> {
    const clean = code.replace(/\s/g, '').toLowerCase();
    if (/^\d{6}$/.test(clean)) {
      const totp = this.totp(decrypt(ciphertext, this.env.APP_ENCRYPTION_KEY), 'x');
      const delta = totp.validate({ token: clean, window: 1 });
      if (delta === null) return false;
      const step = Math.floor(Date.now() / 30_000) + delta;
      const fresh = await this.redis.client.set(`totp_used:${userId}:${step}`, '1', 'EX', 120, 'NX');
      return fresh === 'OK';
    }
    const used = await this.db.one<{ id: string }>(
      `UPDATE recovery_code SET used_at = now() WHERE id = (
         SELECT id FROM recovery_code WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL LIMIT 1
       ) RETURNING id`, [userId, sha256(clean).toString('hex')],
    );
    if (used) await this.db.query(`INSERT INTO security_event (user_id, kind) VALUES ($1, 'recovery_code_used')`, [userId]);
    return Boolean(used);
  }

  async beginTotp(userId: string, email: string) {
    const confirmed = await this.db.one('SELECT 1 FROM totp_secret WHERE user_id = $1 AND confirmed_at IS NOT NULL', [userId]);
    if (confirmed) throw new ConflictException('Two-factor authentication is already on.');
    const secret = new Secret({ size: 20 });
    await this.db.query(
      `INSERT INTO totp_secret (user_id, secret_ciphertext) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET secret_ciphertext = EXCLUDED.secret_ciphertext, created_at = now()`,
      [userId, encrypt(secret.base32, this.env.APP_ENCRYPTION_KEY)],
    );
    return { secret: secret.base32, otpauthUri: this.totp(secret.base32, email).toString() };
  }

  async enableTotp(userId: string, email: string, code: string) {
    const row = await this.db.one<{ secret_ciphertext: Buffer; confirmed_at: Date | null }>('SELECT secret_ciphertext, confirmed_at FROM totp_secret WHERE user_id = $1', [userId]);
    if (!row) throw new BadRequestException('Start two-factor setup first.');
    if (row.confirmed_at) throw new ConflictException('Two-factor authentication is already on.');
    if (!(await this.checkSecondFactor(userId, row.secret_ciphertext, code))) throw new BadRequestException({ message: 'That code is not valid. Check your device clock and try again.', field: 'code' });
    const codes = Array.from({ length: 8 }, recoveryCode);
    await this.db.tx(async (c) => {
      await c.query('UPDATE totp_secret SET confirmed_at = now() WHERE user_id = $1', [userId]);
      await c.query('DELETE FROM recovery_code WHERE user_id = $1', [userId]);
      for (const rc of codes) await c.query('INSERT INTO recovery_code (user_id, code_hash) VALUES ($1, $2)', [userId, sha256(rc).toString('hex')]);
      await c.query(`INSERT INTO security_event (user_id, kind) VALUES ($1, '2fa_enabled')`, [userId]);
    });
    await this.mailer.send({ userId, to: email, template: '2fa_enabled', subject: 'Two-factor authentication is on', body: 'Two-factor authentication was turned on for your Raika account.' });
    return { recoveryCodes: codes };
  }

  /** Re-authentication for sensitive, irreversible actions (for example self-exclusion). */
  async checkPassword(userId: string, password: string): Promise<boolean> {
    const row = await this.db.one<{ password_hash: string }>('SELECT password_hash FROM credential WHERE user_id = $1', [userId]);
    return !!row && (await verify(row.password_hash, password).catch(() => false));
  }

  async disableTotp(userId: string, email: string, code: string, password: string) {
    const row = await this.db.one<{ password_hash: string; secret_ciphertext: Buffer | null }>(
      `SELECT c.password_hash, t.secret_ciphertext FROM credential c
         LEFT JOIN totp_secret t ON t.user_id = c.user_id AND t.confirmed_at IS NOT NULL WHERE c.user_id = $1`, [userId],
    );
    if (!row?.secret_ciphertext) throw new BadRequestException('Two-factor authentication is not on.');
    if (!(await verify(row.password_hash, password).catch(() => false))) throw new BadRequestException({ message: 'Password is incorrect.', field: 'password' });
    if (!(await this.checkSecondFactor(userId, row.secret_ciphertext, code))) throw new BadRequestException({ message: 'That code is not valid.', field: 'code' });
    await this.db.tx(async (c) => {
      await c.query('DELETE FROM totp_secret WHERE user_id = $1', [userId]);
      await c.query('DELETE FROM recovery_code WHERE user_id = $1', [userId]);
      await c.query(`INSERT INTO security_event (user_id, kind) VALUES ($1, '2fa_disabled')`, [userId]);
    });
    await this.mailer.send({ userId, to: email, template: '2fa_disabled', subject: 'Two-factor authentication was turned off', body: 'Two-factor authentication was turned off for your Raika account. If this wasn\'t you, reset your password now.' });
  }
}
