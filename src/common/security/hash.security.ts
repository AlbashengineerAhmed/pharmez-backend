import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'newpassword',
  'currentpassword',
  'token',
  'accesstoken',
  'refreshtoken',
  'tokenhash',
  'otp',
  'code',
  'codehash',
  'authorization',
  'cookie',
  'cvv',
  'cvc',
  'cardnumber',
  'pan',
  'secret',
  'secretkey',
  'apikey',
]);

@Injectable()
export class HashSecurity {
  async hashPassword(plainText: string): Promise<string> {
    return argon2.hash(plainText, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
  }

  async verifyPassword(hash: string, plainText: string): Promise<boolean> {
    if (!hash || !plainText) return false;
    try {
      return await argon2.verify(hash, plainText);
    } catch {
      return false;
    }
  }

  sha256(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
  }

  timingSafeEqualsHex(a: string, b: string): boolean {
    try {
      const bufA = Buffer.from(a, 'utf8');
      const bufB = Buffer.from(b, 'utf8');
      if (bufA.length !== bufB.length) return false;
      return crypto.timingSafeEqual(bufA, bufB);
    } catch {
      return false;
    }
  }

  generateNumericOtp(digits = 6): string {
    const max = Math.pow(10, digits);
    const min = Math.pow(10, digits - 1);
    return String(crypto.randomInt(min, max));
  }

  generateId(): string {
    return crypto.randomUUID();
  }

  redactSensitive(input: unknown, depth = 0): unknown {
    if (depth > 5 || input === null || input === undefined) return input;
    if (typeof input !== 'object') return input;
    if (Array.isArray(input)) {
      return input.slice(0, 20).map((item) => this.redactSensitive(item, depth + 1));
    }

    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = this.redactSensitive(v, depth + 1);
      }
    }
    return out;
  }
}
