import { BadRequestException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const NUL = String.fromCharCode(0);
const MAX_BODY_DEPTH = 32;
/** Above every list limit in the schemas. Checking a huge list item by item is slow enough to block the server. */
const MAX_LIST_LENGTH = 1000;
const MAX_BODY_VALUES = 20_000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Walks the body with an explicit stack, so hostile nesting cannot exhaust the call stack. */
function assertCleanBody(body: unknown): void {
  let seen = 0;
  const pending: Array<{ value: unknown; depth: number }> = [{ value: body, depth: 0 }];
  for (let next = pending.pop(); next; next = pending.pop()) {
    const { value, depth } = next;
    seen += 1;
    if (seen > MAX_BODY_VALUES || (Array.isArray(value) && value.length > MAX_LIST_LENGTH)) {
      throw new BadRequestException('The request contains too many values.');
    }
    if (typeof value === 'string' && value.includes(NUL)) {
      throw new BadRequestException('Text contains a character that is not allowed.');
    }
    if (value === null || typeof value !== 'object' || Buffer.isBuffer(value)) continue;
    if (depth >= MAX_BODY_DEPTH) throw new BadRequestException('The request body is nested too deeply.');
    for (const [key, child] of Object.entries(value)) {
      if (key.includes(NUL)) throw new BadRequestException('Text contains a character that is not allowed.');
      pending.push({ value: child, depth: depth + 1 });
    }
  }
}

function assertCleanQuery(query: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(query)) {
    if (typeof value !== 'string') {
      throw new BadRequestException(`Send the "${name}" parameter only once, as plain text.`);
    }
    if (value.includes(NUL)) {
      throw new BadRequestException(`The "${name}" parameter contains a character that is not allowed.`);
    }
  }
  const journalId = query.journalId;
  if (typeof journalId === 'string' && journalId !== '' && !UUID_REGEX.test(journalId)) {
    throw new BadRequestException('journalId must be a valid id.');
  }
}

/**
 * Rejects input that no endpoint accepts and that PostgreSQL or Prisma would otherwise turn into a
 * server error or a long stall: NUL characters, repeated query parameters, malformed journal ids,
 * extreme nesting and oversized lists.
 */
export function rejectMalformedRequest(req: Request, _res: Response, next: NextFunction): void {
  if (/%00/.test(req.path)) throw new BadRequestException('The address contains a character that is not allowed.');
  assertCleanQuery(req.query);
  assertCleanBody(req.body);
  next();
}
