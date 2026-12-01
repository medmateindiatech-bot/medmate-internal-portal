import { createHash, randomBytes, randomInt } from "crypto";

/** A pending sign-in code. The code itself is never stored: only a salted hash of it. */
export type Otp = { hash: string; salt: string; exp: number; sentAt: number; tries: number };

export const CODE_LENGTH = 4;
export const MAX_TRIES = 5;
export const CODE_TTL_MS = 5 * 60_000;

export const newCode = () => String(randomInt(10 ** (CODE_LENGTH - 1), 10 ** CODE_LENGTH));
export const newSalt = () => randomBytes(16).toString("hex");
export const hashCode = (salt: string, phone: string, code: string) => createHash("sha256").update(`${salt}:${phone}:${code}`).digest("hex");
export const validPhone = (p: unknown): p is string => typeof p === "string" && /^[6-9]\d{9}$/.test(p);
