import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Schema changes, applied in order. Each runs once: PRAGMA user_version records how many ran.
 * Never edit a migration that has shipped; add a new one.
 */
const MIGRATIONS: string[] = [
	`
	CREATE TABLE users (
		id TEXT PRIMARY KEY,
		email TEXT NOT NULL UNIQUE COLLATE NOCASE,
		password_hash TEXT NOT NULL,
		name TEXT NOT NULL,
		time_zone TEXT NOT NULL,
		created_at INTEGER NOT NULL
	);
	CREATE TABLE sessions (
		token_hash TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		expires_at INTEGER NOT NULL
	);
	CREATE INDEX sessions_user ON sessions(user_id);
	CREATE TABLE couples (
		id TEXT PRIMARY KEY,
		room_code TEXT NOT NULL UNIQUE,
		created_at INTEGER NOT NULL
	);
	CREATE TABLE couple_members (
		couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
		user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
		joined_at INTEGER NOT NULL,
		PRIMARY KEY (couple_id, user_id)
	);
	CREATE TABLE invites (
		code_hash TEXT PRIMARY KEY,
		couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
		created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		expires_at INTEGER NOT NULL,
		used_at INTEGER
	);
	`
];

export type Db = DatabaseSync;

/** Opens (and creates or migrates) the database at `path`; ':memory:' for tests. */
export function openDb(path: string): Db {
	if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
	const db = new DatabaseSync(path);
	db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
	if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
	migrate(db);
	return db;
}

function migrate(db: Db) {
	const row = db.prepare('PRAGMA user_version').get() as { user_version: number };
	for (let v = row.user_version; v < MIGRATIONS.length; v++) {
		db.exec('BEGIN');
		try {
			db.exec(MIGRATIONS[v] ?? '');
			db.exec(`PRAGMA user_version = ${v + 1}`);
			db.exec('COMMIT');
		} catch (error) {
			db.exec('ROLLBACK');
			throw error;
		}
	}
}

let shared: Db | null = null;

/** The app's database: DATABASE_PATH, or data/lamplight.db next to the app. */
export function db(): Db {
	shared ??= openDb(process.env.DATABASE_PATH ?? 'data/lamplight.db');
	return shared;
}

/** Runs `work` in a transaction: all of it is saved, or none. */
export function transaction<T>(database: Db, work: () => T): T {
	database.exec('BEGIN IMMEDIATE');
	try {
		const result = work();
		database.exec('COMMIT');
		return result;
	} catch (error) {
		database.exec('ROLLBACK');
		throw error;
	}
}
