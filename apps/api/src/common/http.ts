import {
  ArgumentMetadata,
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  PipeTransform,
} from '@nestjs/common';
import type { Response } from 'express';
import { ZodSchema, ZodError } from 'zod';

export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodSchema) {}

  transform(value: unknown, metadata?: ArgumentMetadata) {
    // With @UsePipes, Nest also passes @CurrentAdmin() through here. The schema describes the request body only.
    if (metadata?.type === 'custom') return value;
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        message: 'Validation failed',
        errors: formatZodError(result.error),
      });
    }
    return result.data;
  }
}

/** Enough to fix a form; a hostile request could otherwise turn into an answer of many megabytes. */
const MAX_REPORTED_ISSUES = 20;

export function formatZodError(error: ZodError): Array<{ path: string; message: string }> {
  return error.issues.slice(0, MAX_REPORTED_ISSUES).map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

export function validateWithZod<T>(schema: ZodSchema<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new BadRequestException({
      message: 'Validation failed',
      errors: formatZodError(result.error),
    });
  }
  return result.data;
}

/** Errors raised by Express middleware, such as a request body that is too large. */
function clientErrorStatus(exception: unknown): number | null {
  if (!(exception instanceof Error) || !('status' in exception)) return null;
  const { status } = exception;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : null;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'An unexpected error occurred';
    let errors: unknown = undefined;

    const middlewareStatus = clientErrorStatus(exception);
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>;
        message =
          typeof record.message === 'string'
            ? record.message
            : Array.isArray(record.message)
              ? record.message.join('; ')
              : message;
        errors = record.errors;
      }
    } else if (middlewareStatus !== null) {
      status = middlewareStatus;
      message = middlewareStatus === 413 ? 'The request is too large.' : 'The request could not be read.';
    } else if (
      exception &&
      typeof exception === 'object' &&
      'code' in exception &&
      typeof (exception as { code: unknown }).code === 'string'
    ) {
      const code = (exception as { code: string }).code;
      if (code === 'P2002') {
        status = HttpStatus.CONFLICT;
        message = 'A record with this unique value already exists.';
      } else if (code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        message = 'The requested record was not found.';
      } else if (code === 'P2003') {
        status = HttpStatus.CONFLICT;
        message = 'Operation violates a related record constraint.';
      } else {
        this.logger.error(`Database error code ${code}`);
      }
    } else {
      this.logger.error(
        exception instanceof Error ? exception.message : 'Unhandled exception',
      );
    }

    res.status(status).json({
      statusCode: status,
      message,
      ...(errors !== undefined ? { errors } : {}),
    });
  }
}
