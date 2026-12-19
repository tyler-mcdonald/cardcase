import type { ApiErrorDetail, ApiResponse } from "./types";

export const GENERIC_ERROR = "Something went wrong. Please try again.";

type ApiErrorOptions = ErrorOptions & {
  status?: number;
  body?: unknown;
};

export class ApiError extends Error {
  status?: number;
  body?: unknown;

  constructor(
    message: string,
    { status, body, ...options }: ApiErrorOptions = {},
  ) {
    super(message, options);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export type ApiFormErrors = {
  fieldErrors: Record<string, string>;
  formError: string | null;
};

const NO_ERRORS: ApiFormErrors = { fieldErrors: {}, formError: null };

const GENERAL_ERROR_KEY = "non_field_errors";

/** Whether a value is a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parses an error body listing `{ message, param }` entries. */
function parseErrorList(errors: ApiErrorDetail[]): ApiFormErrors {
  const fieldErrors: Record<string, string> = {};
  let formError: string | null = null;
  for (const { message, param } of errors) {
    if (param) {
      fieldErrors[param] ??= message;
    } else {
      formError ??= message;
    }
  }
  return { fieldErrors, formError };
}

/** Parses a validation error body keyed by field, each with a message or list of messages. */
function parseFieldMap(body: Record<string, unknown>): ApiFormErrors {
  const fieldErrors: Record<string, string> = {};
  let formError: string | null = null;
  for (const [key, value] of Object.entries(body)) {
    const message = Array.isArray(value) ? value[0] : value;
    if (typeof message !== "string") {
      continue;
    }
    if (key === GENERAL_ERROR_KEY) {
      formError ??= message;
    } else {
      fieldErrors[key] = message;
    }
  }
  return { fieldErrors, formError };
}

/** Parses an API error's body into per-field messages and a general message. */
export function parseApiErrors(error: unknown): ApiFormErrors {
  if (!(error instanceof ApiError) || !isRecord(error.body)) {
    return NO_ERRORS;
  }
  const { errors } = error.body as ApiResponse;
  if (Array.isArray(errors)) {
    return parseErrorList(errors);
  }
  return error.status === 400 ? parseFieldMap(error.body) : NO_ERRORS;
}

/**
 * Splits an API error into messages for the given form fields and one general
 * message, which takes errors for fields the form doesn't show and falls back
 * to a generic message.
 */
export function apiFormErrors(
  error: unknown,
  formFields: readonly string[],
  fieldAliases: Readonly<Record<string, string>> = {},
): ApiFormErrors {
  if (!error) {
    return NO_ERRORS;
  }
  const parsed = parseApiErrors(error);
  const fieldErrors: Record<string, string> = {};
  const otherMessages: string[] = [];
  for (const [apiField, message] of Object.entries(parsed.fieldErrors)) {
    const field = fieldAliases[apiField] ?? apiField;
    if (formFields.includes(field)) {
      fieldErrors[field] ??= message;
    } else {
      otherMessages.push(message);
    }
  }
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  const generalMessages = [
    ...(parsed.formError ? [parsed.formError] : []),
    ...otherMessages,
  ];
  const formError =
    generalMessages.length > 0
      ? generalMessages.join(" ")
      : hasFieldErrors
        ? null
        : GENERIC_ERROR;
  return { fieldErrors, formError };
}

/** Lists every message in an API error, or a generic message when it has none. */
export function apiErrorMessages(error: unknown): string[] {
  const { fieldErrors, formError } = parseApiErrors(error);
  const messages = [
    ...(formError ? [formError] : []),
    ...Object.values(fieldErrors),
  ];
  return messages.length > 0 ? messages : [GENERIC_ERROR];
}

export function apiErrorMessage(
  error: unknown,
  fallback: string = GENERIC_ERROR,
): string {
  if (error instanceof ApiError) {
    const body = error.body as ApiResponse | undefined;
    const message = body?.errors?.[0]?.message;
    if (message) {
      return message;
    }
  }
  return fallback;
}

export function isClientError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status !== undefined &&
    error.status >= 400 &&
    error.status < 500
  );
}

export function hasApiStatus(
  error: unknown,
  status: number,
): error is ApiError {
  return error instanceof ApiError && error.status === status;
}

function isNotFound(error: unknown): boolean {
  if (!hasApiStatus(error, 404)) {
    return false;
  }
  const body = error.body as { detail?: unknown } | null;
  return typeof body?.detail === "string";
}

/**
 * Awaits a request, treating an API 404 as success, e.g. a delete whose
 * resource is already gone. Other errors are rethrown.
 */
export async function ignoreNotFound(request: Promise<unknown>): Promise<void> {
  try {
    await request;
  } catch (error) {
    if (!isNotFound(error)) {
      throw error;
    }
  }
}
