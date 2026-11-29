export const USER_NAME_MAX_LENGTH = 160;
export const USER_NAME_PART_MAX_LENGTH = 80;
export const USER_NAME_ERROR =
  "Introduce un nombre válido (entre 1 y 160 caracteres, sin saltos de línea).";
export const USER_FULL_NAME_PARTS_ERROR =
  "Introduce tu nombre y apellidos (hasta 80 caracteres por campo).";

const FORBIDDEN_NAME_CHARS = /[\p{Cc}\p{Zl}\p{Zp}]/u;

export function normalizeUserName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function isValidUserName(value: string): boolean {
  if (FORBIDDEN_NAME_CHARS.test(value)) {
    return false;
  }
  const normalized = normalizeUserName(value);
  return normalized.length >= 1 && normalized.length <= USER_NAME_MAX_LENGTH;
}

export function isValidUserNamePart(value: string): boolean {
  if (FORBIDDEN_NAME_CHARS.test(value)) {
    return false;
  }
  const normalized = normalizeUserName(value);
  return normalized.length >= 1 && normalized.length <= USER_NAME_PART_MAX_LENGTH;
}

export function composeUserFullName(firstName: string, lastName: string): string | null {
  if (!isValidUserNamePart(firstName) || !isValidUserNamePart(lastName)) {
    return null;
  }
  return `${normalizeUserName(firstName)} ${normalizeUserName(lastName)}`;
}

export function hasMissingUserName(name: string | null | undefined): boolean {
  return !name || normalizeUserName(name).length === 0;
}
