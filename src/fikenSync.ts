import { mapExpenseToFikenPayload } from "./fikenMapping";
import { postExpenseToFiken, type FikenSettings } from "./fikenClient";

type SqliteDb = {
  prepare: (sql: string) => {
    run: (...args: any[]) => unknown;
    get: (...args: any[]) => unknown;
    all: (...args: any[]) => unknown[];
  };
};

interface ExpenseRow {
  id: string;
  vendorName: string;
  voucherType: string;
  vatCode: string;
  ledgerAccount: string;
  paymentMethod: string;
  category: string;
  amount: number;
  date: string;
  description: string;
}

interface OutboxRow {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  status: string;
}

export function enqueueExpenseSync(db: SqliteDb, expenseId: string, action: string): void {
  const now = isoNow();
  db.prepare(`
    INSERT INTO sync_outbox (id, entityType, entityId, action, payload, status, attempts, lastError, nextRetryAt, createdAt, updatedAt)
    VALUES (?, 'expense', ?, ?, '', 'pending', 0, '', ?, ?, ?)
  `).run(createId(), expenseId, action, now, now, now);
  db.prepare("UPDATE expenses SET syncStatus = 'pending', syncError = '' WHERE id = ?").run(expenseId);
}

export async function processExpenseSync(db: SqliteDb, settings: FikenSettings, expenseId: string): Promise<void> {
  const expense = db.prepare("SELECT * FROM expenses WHERE id = ?").get(expenseId) as ExpenseRow | undefined;
  if (!expense) {
    throw new Error("Fant ikke kostnaden som skulle synkes.");
  }
  const payload = mapExpenseToFikenPayload(expense);
  try {
    const result = await postExpenseToFiken(settings, payload);
    db.prepare(
      "UPDATE expenses SET syncStatus = 'synced', syncError = '', syncedAt = ?, externalRef = ? WHERE id = ?"
    ).run(isoNow(), result.externalRef, expenseId);
    db.prepare(
      "UPDATE sync_outbox SET status = 'synced', updatedAt = ?, lastError = '' WHERE entityType = 'expense' AND entityId = ? AND status IN ('pending','failed')"
    ).run(isoNow(), expenseId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ukjent sync-feil.";
    db.prepare("UPDATE expenses SET syncStatus = 'failed', syncError = ? WHERE id = ?").run(message, expenseId);
    db.prepare(`
      UPDATE sync_outbox
      SET status = 'failed', attempts = attempts + 1, lastError = ?, nextRetryAt = ?, updatedAt = ?
      WHERE entityType = 'expense' AND entityId = ? AND status IN ('pending', 'failed')
    `).run(message, isoNowPlusMinutes(15), isoNow(), expenseId);
    throw error;
  }
}

export async function retryFailedSyncJobs(db: SqliteDb, settings: FikenSettings): Promise<number> {
  const jobs = db.prepare(`
    SELECT id, entityType, entityId, action, status
    FROM sync_outbox
    WHERE status = 'failed' AND entityType = 'expense' AND nextRetryAt <= ?
    ORDER BY updatedAt ASC
    LIMIT 50
  `).all(isoNow()) as OutboxRow[];

  let retried = 0;
  for (const job of jobs) {
    try {
      await processExpenseSync(db, settings, job.entityId);
      retried += 1;
    } catch {
      // Keep failed state and continue with remaining jobs.
    }
  }
  return retried;
}

function createId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function isoNow(): string {
  return new Date().toISOString();
}

function isoNowPlusMinutes(minutes: number): string {
  const date = new Date();
  date.setMinutes(date.getMinutes() + minutes);
  return date.toISOString();
}
