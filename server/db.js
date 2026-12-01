import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id      INTEGER PRIMARY KEY,
  name    TEXT    NOT NULL,
  phone   TEXT    NOT NULL UNIQUE,
  color   INTEGER NOT NULL DEFAULT 0,
  active  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS login_codes (
  phone      TEXT    PRIMARY KEY,
  code_hash  TEXT    NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  sent_at    INTEGER NOT NULL
);

-- Слот: «я свободен для тренировки в это время». Партнёр подтверждает или отклоняет.
CREATE TABLE IF NOT EXISTS slots (
  id            INTEGER PRIMARY KEY,
  owner_id      INTEGER NOT NULL REFERENCES users(id),
  date          TEXT    NOT NULL,
  start_time    TEXT    NOT NULL,
  end_time      TEXT    NOT NULL,
  note          TEXT    NOT NULL DEFAULT '',
  status        TEXT    NOT NULL DEFAULT 'free',   -- free | confirmed | declined
  responder_id  INTEGER REFERENCES users(id),
  response_note TEXT    NOT NULL DEFAULT '',
  reminded      INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS slots_by_date ON slots(date, start_time);

CREATE TABLE IF NOT EXISTS history (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  action     TEXT    NOT NULL,                   -- created | updated | confirmed | declined | deleted
  slot_id    INTEGER,
  data       TEXT    NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  return db;
}

export function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Синхронизирует таблицу users со списком из USERS (по номеру телефона). */
export function syncUsers(db, users) {
  transaction(db, () => {
    db.prepare('UPDATE users SET active = 0').run();
    const find = db.prepare('SELECT id FROM users WHERE phone = ?');
    const insert = db.prepare('INSERT INTO users (name, phone, color, active) VALUES (?, ?, ?, 1)');
    const update = db.prepare('UPDATE users SET name = ?, color = ?, active = 1 WHERE id = ?');
    users.forEach((u, i) => {
      const row = find.get(u.phone);
      if (row) update.run(u.name, i, row.id);
      else insert.run(u.name, u.phone, i);
    });
  });
}

/** Секрет для подписи сессий и ссылок: из SESSION_SECRET или сгенерированный и сохранённый в БД. */
export function getSecret(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'secret'").get();
  if (row) return row.value;
  const value = crypto.randomBytes(32).toString('hex');
  db.prepare("INSERT INTO settings (key, value) VALUES ('secret', ?)").run(value);
  return value;
}
