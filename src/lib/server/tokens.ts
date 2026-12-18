import { createHash, randomBytes } from 'node:crypto';

/** An unguessable token for a cookie or a link (256 bits, URL-safe). */
export function newToken(bytes = 32): string {
	return randomBytes(bytes).toString('base64url');
}

/** Only hashes of tokens are stored, so a copy of the database can't be used to sign in. */
export function hashToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

export function newId(): string {
	return randomBytes(12).toString('base64url');
}
