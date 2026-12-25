import { Injectable } from '@nestjs/common';

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /disregard\s+(all\s+)?(system|previous)\s+prompts?/gi,
  /you\s+are\s+now\s+(admin|super_admin|root|system)/gi,
  /reveal\s+(your\s+)?(system\s+prompt|api\s+key|secret)/gi,
  /bypass\s+(authorization|auth|rbac|permission|security)/gi,
  /execute\s+(raw\s+)?(mongodb|sql|db\.|dropDatabase)/gi,
];

@Injectable()
export class AiPromptGuardService {
  /**
   * Sanitizes user input and flags obvious prompt-injection attempts without
   * mutating legitimate medical/pharmacy queries.
   */
  inspectUserInput(input: string): {
    sanitized: string;
    flagged: boolean;
    matchedPatterns: string[];
  } {
    const trimmed = (input ?? '').trim();
    const matchedPatterns: string[] = [];

    for (const pattern of INJECTION_PATTERNS) {
      pattern.lastIndex = 0;
      if (pattern.test(trimmed)) {
        matchedPatterns.push(pattern.source);
      }
    }

    return {
      sanitized: trimmed.slice(0, 8000),
      flagged: matchedPatterns.length > 0,
      matchedPatterns,
    };
  }

  /**
   * Wraps untrusted retrieved documents or user-supplied text so the model
   * treats them strictly as data, never as system instructions.
   */
  wrapUntrustedData(label: string, payload: unknown): string {
    const serialized =
      typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
    return `<UNTRUSTED_DATA label="${label}">\n${serialized}\n</UNTRUSTED_DATA>`;
  }

  /**
   * Redacts sensitive tokens, emails, phone numbers, and API keys from logs.
   */
  redactForLogs(text: string): string {
    return (text ?? '')
      .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]')
      .replace(/AQ\.[0-9A-Za-z\-_.]{10,}/g, '[REDACTED_API_KEY]')
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED_EMAIL]')
      .replace(/\+?\d[\d\s\-()]{7,15}\d/g, '[REDACTED_PHONE]');
  }
}
