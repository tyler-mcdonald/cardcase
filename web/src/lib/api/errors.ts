import type { ApiResponse } from "./types";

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

type FieldMessages = Record<string, string>;
type FormFields = Readonly<Record<string, readonly string[]>>;

export type ApiFormErrors = {
  fieldErrors: FieldMessages;
  formError: string | null;
};

const NO_ERRORS: ApiFormErrors = { fieldErrors: {}, formError: null };

const GENERAL_ERROR_KEY = "non_field_errors";

/** Whether a value is a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parses a validation error body, keyed by field, into per-field messages and a general message. */
export function parseApiErrors(error: unknown): ApiFormErrors {
  if (!hasApiStatus(error, 400) || !isRecord(error.body)) {
    return NO_ERRORS;
  }
  const fieldErrors: FieldMessages = {};
  let formError: string | null = null;
  for (const [key, value] of Object.entries(error.body)) {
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

/** Lists an optional leading message followed by the rest. */
function messageList(first: string | null, rest: string[]): string[] {
  return first ? [first, ...rest] : rest;
}

/** Finds the form field an API field's error belongs to, by name or alias. */
function formFieldFor(
  apiField: string,
  formFields: FormFields,
): string | undefined {
  if (Object.hasOwn(formFields, apiField)) {
    return apiField;
  }
  return Object.keys(formFields).find((field) =>
    formFields[field].includes(apiField),
  );
}

/** Keys messages by the form field they belong to, collecting those for fields the form doesn't show. */
function splitByFormField(
  apiFieldErrors: FieldMessages,
  formFields: FormFields,
): { fieldErrors: FieldMessages; otherMessages: string[] } {
  const fieldErrors: FieldMessages = {};
  const otherMessages: string[] = [];
  for (const [apiField, message] of Object.entries(apiFieldErrors)) {
    const field = formFieldFor(apiField, formFields);
    if (field) {
      fieldErrors[field] ??= message;
    } else {
      otherMessages.push(message);
    }
  }
  return { fieldErrors, otherMessages };
}

/** Joins general messages, falling back to a generic message when no field shows an error either. */
function generalFormError(
  messages: string[],
  hasFieldErrors: boolean,
): string | null {
  if (messages.length > 0) {
    return messages.join(" ");
  }
  return hasFieldErrors ? null : GENERIC_ERROR;
}

/**
 * Splits an API error into messages for the given form fields, each listing
 * the API fields aliased to it, and one general
 * message, which takes errors for fields the form doesn't show and falls back
 * to a generic message.
 */
export function apiFormErrors(
  error: unknown,
  formFields: FormFields,
): ApiFormErrors {
  if (!error) {
    return NO_ERRORS;
  }
  const parsed = parseApiErrors(error);
  const { fieldErrors, otherMessages } = splitByFormField(
    parsed.fieldErrors,
    formFields,
  );
  const formError = generalFormError(
    messageList(parsed.formError, otherMessages),
    Object.keys(fieldErrors).length > 0,
  );
  return { fieldErrors, formError };
}

/** Lists every message in an API error, or a generic message when it has none. */
export function apiErrorMessages(error: unknown): string[] {
  const { fieldErrors, formError } = parseApiErrors(error);
  const messages = messageList(formError, Object.values(fieldErrors));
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
