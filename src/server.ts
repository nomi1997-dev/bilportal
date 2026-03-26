import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import express, { type Request, type Response } from "express";
import session from "express-session";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import { networkInterfaces } from "node:os";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import sharp from "sharp";
import { testFikenConnection } from "./fikenClient";
import { mapExpenseToFikenPayload } from "./fikenMapping";
import { enqueueExpenseSync, processExpenseSync, retryFailedSyncJobs } from "./fikenSync";
import { saveUploadedFile, deleteStoredFile as deleteStoredFileFromProvider } from "./storage";

type UserRole = "superuser" | "admin" | "staff";
type VehicleStatus = "Klargjøres" | "Til salgs" | "Solgt";
type ExpenseScope = "vehicle" | "fixed" | "operations" | "marketing" | "admin";

interface StoredUser {
  id: string;
  name: string;
  username: string;
  passwordHash: string;
  role: UserRole;
  active: number;
}

interface Vehicle {
  id: string;
  title: string;
  plate: string;
  vin: string;
  purchaseDate: string;
  purchasePrice: number;
  askingPrice: number;
  status: VehicleStatus;
  assignedUserId: string;
  notes: string;
  saleDate: string | null;
  salePrice: number | null;
  buyerName: string | null;
  saleNotes: string | null;
  desiredMargin: number;
  minAcceptPrice: number;
}

interface Expense {
  id: string;
  scope: ExpenseScope;
  vehicleId: string | null;
  category: string;
  amount: number;
  date: string;
  description: string;
  recurring: string;
  vendorName: string;
  voucherType: string;
  vatCode: string;
  ledgerAccount: string;
  paymentMethod: string;
  receiptOriginalName: string;
  receiptStoredName: string;
  syncStatus: "not_synced" | "pending" | "synced" | "failed";
  syncError: string;
  syncedAt: string | null;
  externalRef: string;
  createdByUserId: string;
}

interface VehicleDocument {
  id: string;
  vehicleId: string;
  originalName: string;
  storedName: string;
  label: string;
  notes: string;
  uploadedByUserId: string;
  uploadedAt: string;
}

interface VehicleTask {
  id: string;
  vehicleId: string;
  title: string;
  dueDate: string;
  status: "open" | "done";
  notes: string;
  createdByUserId: string;
  createdAt: string;
}

interface LegacyPortalState {
  users?: Array<{
    id: string;
    name: string;
    username: string;
    passwordHash?: string;
    password?: string;
    role: UserRole;
    active: boolean;
  }>;
  vehicles?: Vehicle[];
  expenses?: Expense[];
}

interface SessionRequest extends Request {
  session: Request["session"] & { userId?: string };
}

interface IntegrationStatus {
  configured: boolean;
  source: "database" | "environment" | "none";
  apiBase: string;
  pending: number;
  failed: number;
  synced: number;
  lastSyncedAt: string | null;
}

const rootDir = path.resolve(__dirname, "..");
const dataDir = path.join(rootDir, "data");
const uploadsDir = path.join(rootDir, "uploads");
const dbFile = path.join(dataDir, "portal.sqlite");
const legacyJsonFile = path.join(dataDir, "portal.json");
const host = String(process.env.HOST || "0.0.0.0").trim() || "0.0.0.0";
const port = Number(process.env.PORT || 3000);

fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(uploadsDir, { recursive: true });

const db = new Database(dbFile);
db.pragma("journal_mode = WAL");
initializeDatabase();

const maxUploadSizeBytes = 15 * 1024 * 1024;
const allowedUploadExtensions = new Set([".pdf", ".jpg", ".jpeg", ".png", ".webp", ".heic"]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_request, _file, callback) => callback(null, uploadsDir),
    filename: (_request, file, callback) => callback(null, `${createId()}-${sanitizeFilename(file.originalname)}`)
  }),
  limits: { fileSize: maxUploadSizeBytes },
  fileFilter: (_request, file, callback) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!allowedUploadExtensions.has(ext)) {
      callback(new Error("Ugyldig filtype. Bruk PDF, JPG, JPEG, PNG, WEBP eller HEIC."));
      return;
    }
    callback(null, true);
  }
});

export function createApp() {
  const app = express();

  app.use((request, response, next) => {
    if (request.path.startsWith("/uploads/")) {
      next();
      return;
    }
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  app.use(express.json());
  app.use((error: unknown, _request: Request, response: Response, next: express.NextFunction) => {
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      response.status(400).json({ error: "Filen er for stor. Maks tillatt størrelse er 15 MB." });
      return;
    }
    if (error instanceof Error && error.message.includes("Ugyldig filtype")) {
      response.status(400).json({ error: error.message });
      return;
    }
    next(error);
  });
  app.use(
    session({
      secret: process.env.SESSION_SECRET || "bilportal-super-secret",
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 1000 * 60 * 60 * 12
      }
    })
  );

  app.use("/dist", express.static(path.join(rootDir, "dist")));
  app.use("/uploads", express.static(uploadsDir));
  app.use(express.static(rootDir, { index: false }));

  app.get("/api/bootstrap", (request, response) => {
    const user = getCurrentUser(request as SessionRequest);
    if (!user) {
      response.status(401).json({ error: "Ikke logget inn." });
      return;
    }
    response.json(buildBootstrapPayload(user));
  });

  app.post("/api/login", (request, response) => {
    const username = String(request.body?.username || "").trim().toLowerCase();
    const password = String(request.body?.password || "").trim();
    const user = db.prepare("SELECT * FROM users WHERE username = ? AND active = 1").get(username) as StoredUser | undefined;

    if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
      response.status(401).json({ error: "Feil brukernavn eller passord." });
      return;
    }

    (request as SessionRequest).session.userId = user.id;
    response.json(buildBootstrapPayload(user));
  });

  app.post("/api/logout", (request, response) => {
    (request as SessionRequest).session.destroy(() => {
      response.json({ ok: true });
    });
  });

  app.post("/api/users", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser"]);
    if (!currentUser) {
      return;
    }

    const username = String(request.body?.username || "").trim().toLowerCase();
    const password = String(request.body?.password || "").trim();
    const name = String(request.body?.name || "").trim();
    const role = String(request.body?.role || "") as UserRole;

    if (!name || !username || !password || !["admin", "staff"].includes(role)) {
      response.status(400).json({ error: "Ugyldige brukerdata." });
      return;
    }

    if (db.prepare("SELECT 1 FROM users WHERE username = ?").get(username)) {
      response.status(409).json({ error: "Brukernavnet finnes allerede." });
      return;
    }

    db.prepare(
      "INSERT INTO users (id, name, username, passwordHash, role, active) VALUES (?, ?, ?, ?, ?, 1)"
    ).run(createId(), name, username, bcrypt.hashSync(password, 10), role);

    response.json(buildBootstrapPayload(currentUser));
  });

  app.patch("/api/users/:id", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser"]);
    if (!currentUser) {
      return;
    }

    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(request.params.id) as StoredUser | undefined;
    if (!user) {
      response.status(404).json({ error: "Fant ikke brukeren." });
      return;
    }
    if (user.role === "superuser") {
      response.status(400).json({ error: "Superbruker kan ikke endres her." });
      return;
    }

    const nextRole = String(request.body?.role || user.role) as UserRole;
    const nextActive = request.body?.active === undefined ? Boolean(user.active) : Boolean(request.body.active);
    const nextPassword = String(request.body?.password || "").trim();

    if (!["admin", "staff"].includes(nextRole)) {
      response.status(400).json({ error: "Ugyldig rolle." });
      return;
    }

    db.prepare("UPDATE users SET role = ?, active = ? WHERE id = ?").run(nextRole, nextActive ? 1 : 0, user.id);

    if (nextPassword) {
      if (nextPassword.length < 6) {
        response.status(400).json({ error: "Passord må være minst 6 tegn." });
        return;
      }
      db.prepare("UPDATE users SET passwordHash = ? WHERE id = ?").run(bcrypt.hashSync(nextPassword, 10), user.id);
    }

    response.json(buildBootstrapPayload(currentUser));
  });

  app.post("/api/password", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      return;
    }

    const currentPassword = String(request.body?.currentPassword || "").trim();
    const newPassword = String(request.body?.newPassword || "").trim();

    if (!bcrypt.compareSync(currentPassword, currentUser.passwordHash)) {
      response.status(400).json({ error: "Nåværende passord er feil." });
      return;
    }

    if (newPassword.length < 6) {
      response.status(400).json({ error: "Nytt passord må være minst 6 tegn." });
      return;
    }

    db.prepare("UPDATE users SET passwordHash = ? WHERE id = ?").run(bcrypt.hashSync(newPassword, 10), currentUser.id);
    response.json({ ok: true });
  });

  app.post("/api/vehicles", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      return;
    }

    const vehicle = normalizeVehiclePayload(request.body, currentUser.id);
    if (!vehicle.title || !vehicle.plate || !vehicle.purchaseDate || vehicle.purchasePrice <= 0) {
      response.status(400).json({ error: "Ufullstendige bildata." });
      return;
    }

    db.prepare(`
      INSERT INTO vehicles (
        id, title, plate, vin, purchaseDate, purchasePrice, askingPrice, status,
        assignedUserId, notes, saleDate, salePrice, buyerName, saleNotes, desiredMargin, minAcceptPrice
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?)
    `).run(
      createId(),
      vehicle.title,
      vehicle.plate,
      vehicle.vin,
      vehicle.purchaseDate,
      vehicle.purchasePrice,
      vehicle.askingPrice,
      "Klargjøres",
      vehicle.assignedUserId,
      vehicle.notes,
      vehicle.desiredMargin,
      vehicle.minAcceptPrice
    );

    response.json({ ok: true });
  });

  app.put("/api/vehicles/:id", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      return;
    }

    const vehicle = getVehicleById(String(request.params.id));
    if (!vehicle) {
      response.status(404).json({ error: "Fant ikke bilen." });
      return;
    }
    if (!canManageVehicle(currentUser, vehicle)) {
      response.status(403).json({ error: "Du har ikke tilgang til å redigere denne bilen." });
      return;
    }

    const nextVehicle = normalizeVehiclePayload(request.body, vehicle.assignedUserId);
    if (!nextVehicle.title || !nextVehicle.plate || !nextVehicle.purchaseDate || nextVehicle.purchasePrice <= 0) {
      response.status(400).json({ error: "Ufullstendige bildata." });
      return;
    }

    db.prepare(`
      UPDATE vehicles SET
        title = ?, plate = ?, vin = ?, purchaseDate = ?, purchasePrice = ?,
        askingPrice = ?, assignedUserId = ?, notes = ?, status = ?, desiredMargin = ?, minAcceptPrice = ?
      WHERE id = ?
    `).run(
      nextVehicle.title,
      nextVehicle.plate,
      nextVehicle.vin,
      nextVehicle.purchaseDate,
      nextVehicle.purchasePrice,
      nextVehicle.askingPrice,
      nextVehicle.assignedUserId,
      nextVehicle.notes,
      String((request.body as Record<string, unknown>)?.status || vehicle.status),
      nextVehicle.desiredMargin,
      nextVehicle.minAcceptPrice,
      vehicle.id
    );

    response.json({ ok: true });
  });

  app.delete("/api/vehicles/:id", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin"]);
    if (!currentUser) {
      return;
    }

    const vehicle = getVehicleById(String(request.params.id));
    if (!vehicle) {
      response.status(404).json({ error: "Fant ikke bilen." });
      return;
    }

    const documents = listDocumentsForVehicle(vehicle.id);
    db.transaction(() => {
      db.prepare("DELETE FROM expenses WHERE vehicleId = ?").run(vehicle.id);
      db.prepare("DELETE FROM documents WHERE vehicleId = ?").run(vehicle.id);
      db.prepare("DELETE FROM tasks WHERE vehicleId = ?").run(vehicle.id);
      db.prepare("DELETE FROM vehicles WHERE id = ?").run(vehicle.id);
    })();

    documents.forEach((document) => removeStoredFile(document.storedName));
    response.json({ ok: true });
  });

  app.post("/api/expenses", upload.single("receipt"), async (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      removeMaybeUploadedFile(request.file?.filename);
      return;
    }

    const expense = normalizeExpensePayload(request.body, currentUser.id);
    if (!isValidExpense(expense)) {
      removeMaybeUploadedFile(request.file?.filename);
      response.status(400).json({ error: "Ugyldig kostnad." });
      return;
    }
    if (expense.scope === "vehicle" && !expense.vehicleId) {
      removeMaybeUploadedFile(request.file?.filename);
      response.status(400).json({ error: "Velg en bil for bilkostnad." });
      return;
    }
    const optimizedReceiptStoredName = request.file?.filename ? await optimizeUploadedImage(request.file.filename) : "";

    const expenseId = createId();
    db.prepare(`
      INSERT INTO expenses (
        id, scope, vehicleId, category, amount, date, description, recurring,
        vendorName, voucherType, vatCode, ledgerAccount, paymentMethod,
        receiptOriginalName, receiptStoredName,
        syncStatus, syncError, syncedAt, externalRef, createdByUserId
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_synced', '', NULL, '', ?)
    `).run(
      expenseId,
      expense.scope,
      expense.vehicleId,
      expense.category,
      expense.amount,
      expense.date,
      expense.description,
      expense.recurring,
      expense.vendorName,
      expense.voucherType,
      expense.vatCode,
      expense.ledgerAccount,
      expense.paymentMethod,
      request.file?.originalname || "",
      request.file?.filename ? await saveUploadedFile(optimizedReceiptStoredName, uploadsDir) : "",
      currentUser.id
    );
    enqueueExpenseSync(db, expenseId, "expense.create");

    response.json({ ok: true });
  });

  app.put("/api/expenses/:id", upload.single("receipt"), async (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      removeMaybeUploadedFile(request.file?.filename);
      return;
    }

    const expense = getExpenseById(String(request.params.id));
    if (!expense) {
      removeMaybeUploadedFile(request.file?.filename);
      response.status(404).json({ error: "Fant ikke kostnaden." });
      return;
    }
    if (!canManageExpense(currentUser, expense)) {
      removeMaybeUploadedFile(request.file?.filename);
      response.status(403).json({ error: "Du har ikke tilgang til å redigere denne kostnaden." });
      return;
    }

    const nextExpense = normalizeExpensePayload(request.body, expense.createdByUserId);
    if (!isValidExpense(nextExpense)) {
      removeMaybeUploadedFile(request.file?.filename);
      response.status(400).json({ error: "Ugyldig kostnad." });
      return;
    }
    const optimizedReceiptStoredName = request.file?.filename ? await optimizeUploadedImage(request.file.filename) : "";
    const nextReceiptOriginalName = request.file?.originalname || expense.receiptOriginalName || "";
    const nextReceiptStoredName = optimizedReceiptStoredName
      ? await saveUploadedFile(optimizedReceiptStoredName, uploadsDir)
      : expense.receiptStoredName || "";
    if (request.file?.filename && expense.receiptStoredName) {
      removeStoredFile(expense.receiptStoredName);
    }

    db.prepare(`
      UPDATE expenses SET
        scope = ?, vehicleId = ?, category = ?, amount = ?, date = ?, description = ?, recurring = ?,
        vendorName = ?, voucherType = ?, vatCode = ?, ledgerAccount = ?, paymentMethod = ?,
        receiptOriginalName = ?, receiptStoredName = ?,
        syncStatus = 'not_synced', syncError = '', syncedAt = NULL, externalRef = ''
      WHERE id = ?
    `).run(
      nextExpense.scope,
      nextExpense.vehicleId,
      nextExpense.category,
      nextExpense.amount,
      nextExpense.date,
      nextExpense.description,
      nextExpense.recurring,
      nextExpense.vendorName,
      nextExpense.voucherType,
      nextExpense.vatCode,
      nextExpense.ledgerAccount,
      nextExpense.paymentMethod,
      nextReceiptOriginalName,
      nextReceiptStoredName,
      expense.id
    );
    enqueueExpenseSync(db, expense.id, "expense.update");

    response.json({ ok: true });
  });

  app.delete("/api/expenses/:id", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      return;
    }

    const expense = getExpenseById(String(request.params.id));
    if (!expense) {
      response.status(404).json({ error: "Fant ikke kostnaden." });
      return;
    }
    if (!canManageExpense(currentUser, expense)) {
      response.status(403).json({ error: "Du har ikke tilgang til å slette denne kostnaden." });
      return;
    }

    db.prepare("DELETE FROM expenses WHERE id = ?").run(expense.id);
    if (expense.receiptStoredName) {
      removeStoredFile(expense.receiptStoredName);
    }
    db.prepare("DELETE FROM sync_outbox WHERE entityType = 'expense' AND entityId = ?").run(expense.id);
    response.json({ ok: true });
  });

  app.post("/api/fiken/test-connection", async (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin"]);
    if (!currentUser) {
      return;
    }
    try {
      const envSettings = readFikenSettings();
      const result = await testFikenConnection({
        apiBase: String(request.body?.apiBase || "").trim() || envSettings.apiBase,
        token: String(request.body?.token || "").trim() || envSettings.token
      });
      response.json(result);
    } catch (error) {
      response.status(400).json({ error: getErrorMessage(error, "Kunne ikke teste Fiken-tilkobling.") });
    }
  });

  app.post("/api/fiken/settings", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin"]);
    if (!currentUser) {
      return;
    }
    const apiBase = String(request.body?.apiBase || "").trim();
    const token = String(request.body?.token || "").trim();
    if (!apiBase || !token) {
      response.status(400).json({ error: "apiBase og token er påkrevd for lagring." });
      return;
    }
    try {
      saveFikenSettingsToDatabase(apiBase, token);
      response.json({ ok: true });
    } catch (error) {
      response.status(400).json({ error: getErrorMessage(error, "Kunne ikke lagre Fiken-innstillinger.") });
    }
  });

  app.post("/api/fiken/sync/:expenseId", async (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      return;
    }
    const expense = getExpenseById(request.params.expenseId);
    if (!expense) {
      response.status(404).json({ error: "Fant ikke kostnaden." });
      return;
    }
    if (!canManageExpense(currentUser, expense)) {
      response.status(403).json({ error: "Du har ikke tilgang til å synke denne kostnaden." });
      return;
    }
    const settings = readFikenSettings();
    if (!settings.apiBase || !settings.token) {
      response.status(400).json({ error: "Fiken er ikke konfigurert i miljøvariabler (FIKEN_API_BASE/FIKEN_API_TOKEN)." });
      return;
    }
    try {
      mapExpenseToFikenPayload(expense);
      enqueueExpenseSync(db, expense.id, "expense.manual_sync");
      await processExpenseSync(db, settings, expense.id);
      response.json({ ok: true });
    } catch (error) {
      response.status(400).json({ error: getErrorMessage(error, "Kunne ikke synke kostnaden til Fiken.") });
    }
  });

  app.post("/api/fiken/retry-failed", async (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin"]);
    if (!currentUser) {
      return;
    }
    const settings = readFikenSettings();
    if (!settings.apiBase || !settings.token) {
      response.status(400).json({ error: "Fiken er ikke konfigurert i miljøvariabler (FIKEN_API_BASE/FIKEN_API_TOKEN)." });
      return;
    }
    try {
      const retried = await retryFailedSyncJobs(db, settings);
      response.json({ ok: true, retried });
    } catch (error) {
      response.status(400).json({ error: getErrorMessage(error, "Kunne ikke retrye feilede synk-jobber.") });
    }
  });

  app.post("/api/sales", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      return;
    }

    const vehicle = getVehicleById(String(request.body?.vehicleId || "").trim());
    const saleDate = String(request.body?.saleDate || "").trim();
    const salePrice = Number(request.body?.salePrice || 0);

    if (!vehicle || !saleDate || salePrice <= 0) {
      response.status(400).json({ error: "Ugyldige salgsdata." });
      return;
    }
    if (!canManageVehicle(currentUser, vehicle)) {
      response.status(403).json({ error: "Du har ikke tilgang til å selge denne bilen." });
      return;
    }

    db.prepare(`
      UPDATE vehicles SET status = 'Solgt', saleDate = ?, salePrice = ?, buyerName = ?, saleNotes = ?
      WHERE id = ?
    `).run(
      saleDate,
      salePrice,
      String(request.body?.buyerName || "").trim(),
      String(request.body?.saleNotes || "").trim(),
      vehicle.id
    );

    response.json({ ok: true });
  });

  app.post("/api/documents", upload.single("document"), async (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      removeMaybeUploadedFile(request.file?.filename);
      return;
    }

    const vehicleId = String(request.body?.vehicleId || "").trim();
    const label = String(request.body?.label || "").trim();
    const notes = String(request.body?.notes || "").trim();
    const vehicle = getVehicleById(vehicleId);

    if (!request.file || !vehicle || !canManageVehicle(currentUser, vehicle)) {
      removeMaybeUploadedFile(request.file?.filename);
      response.status(400).json({ error: "Ugyldig dokumentopplasting." });
      return;
    }
    const optimizedDocumentStoredName = await optimizeUploadedImage(request.file.filename);

    db.prepare(`
      INSERT INTO documents (id, vehicleId, originalName, storedName, label, notes, uploadedByUserId, uploadedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      createId(),
      vehicle.id,
      request.file.originalname,
      await saveUploadedFile(optimizedDocumentStoredName, uploadsDir),
      label || request.file.originalname,
      notes,
      currentUser.id,
      isoDateToday()
    );

    response.json({ ok: true });
  });

  app.delete("/api/documents/:id", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      return;
    }

    const document = getDocumentById(String(request.params.id));
    if (!document) {
      response.status(404).json({ error: "Fant ikke dokumentet." });
      return;
    }
    const vehicle = getVehicleById(document.vehicleId);
    if (!vehicle || !canManageVehicle(currentUser, vehicle)) {
      response.status(403).json({ error: "Du har ikke tilgang til dette dokumentet." });
      return;
    }

    db.prepare("DELETE FROM documents WHERE id = ?").run(document.id);
    removeStoredFile(document.storedName);
    response.json({ ok: true });
  });

  app.post("/api/tasks", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      return;
    }
    const vehicleId = String(request.body?.vehicleId || "").trim();
    const title = String(request.body?.title || "").trim();
    const dueDate = String(request.body?.dueDate || "").trim();
    const notes = String(request.body?.notes || "").trim();
    const vehicle = getVehicleById(vehicleId);
    if (!vehicle || !canManageVehicle(currentUser, vehicle) || !title || !dueDate) {
      response.status(400).json({ error: "Ugyldig oppgave." });
      return;
    }
    db.prepare(`
      INSERT INTO tasks (id, vehicleId, title, dueDate, status, notes, createdByUserId, createdAt)
      VALUES (?, ?, ?, ?, 'open', ?, ?, ?)
    `).run(createId(), vehicleId, title, dueDate, notes, currentUser.id, isoDateToday());
    response.json({ ok: true });
  });

  app.patch("/api/tasks/:id", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      return;
    }
    const task = getTaskById(String(request.params.id));
    if (!task) {
      response.status(404).json({ error: "Fant ikke oppgaven." });
      return;
    }
    const vehicle = getVehicleById(task.vehicleId);
    if (!vehicle || !canManageVehicle(currentUser, vehicle)) {
      response.status(403).json({ error: "Du har ikke tilgang til denne oppgaven." });
      return;
    }
    const nextTitle = String(request.body?.title || task.title).trim();
    const nextDueDate = String(request.body?.dueDate || task.dueDate).trim();
    const nextNotes = String(request.body?.notes ?? task.notes).trim();
    const nextStatus = String(request.body?.status || task.status) === "done" ? "done" : "open";
    if (!nextTitle || !nextDueDate) {
      response.status(400).json({ error: "Oppgaven må ha tittel og frist." });
      return;
    }
    db.prepare("UPDATE tasks SET title = ?, dueDate = ?, status = ?, notes = ? WHERE id = ?")
      .run(nextTitle, nextDueDate, nextStatus, nextNotes, task.id);
    response.json({ ok: true });
  });

  app.delete("/api/tasks/:id", (request, response) => {
    const currentUser = requireRole(request as SessionRequest, response, ["superuser", "admin", "staff"]);
    if (!currentUser) {
      return;
    }
    const task = getTaskById(String(request.params.id));
    if (!task) {
      response.status(404).json({ error: "Fant ikke oppgaven." });
      return;
    }
    const vehicle = getVehicleById(task.vehicleId);
    if (!vehicle || !canManageVehicle(currentUser, vehicle)) {
      response.status(403).json({ error: "Du har ikke tilgang til denne oppgaven." });
      return;
    }
    db.prepare("DELETE FROM tasks WHERE id = ?").run(task.id);
    response.json({ ok: true });
  });

  app.use((_request, response) => {
    response.sendFile(path.join(rootDir, "index.html"));
  });

  return app;
}

export function startServer() {
  const app = createApp();
  const server = app.listen(port, host, () => {
    const localHost = host === "0.0.0.0" ? "localhost" : host;
    console.log(`Bilportal kjører på http://${localHost}:${port}`);
    if (host === "0.0.0.0") {
      const urls = getLanUrls(port);
      urls.forEach((url) => console.log(`LAN: ${url}`));
    }
  });
  const retryEveryMs = Number(process.env.FIKEN_RETRY_INTERVAL_MS || 0);
  if (retryEveryMs > 0) {
    setInterval(async () => {
      try {
        const settings = readFikenSettings();
        if (!settings.apiBase || !settings.token) {
          return;
        }
        const retried = await retryFailedSyncJobs(db, settings);
        if (retried > 0) {
          console.log(`[Fiken] Retry kjørte, synket ${retried} jobber.`);
        }
      } catch (error) {
        console.error("[Fiken] Retry-feil:", getErrorMessage(error, "ukjent"));
      }
    }, retryEveryMs);
  }
  return server;
}

function getLanUrls(portNumber: number): string[] {
  const nets = networkInterfaces();
  const urls: string[] = [];
  for (const list of Object.values(nets)) {
    if (!list) {
      continue;
    }
    for (const item of list) {
      if (item.family === "IPv4" && !item.internal) {
        urls.push(`http://${item.address}:${portNumber}`);
      }
    }
  }
  return urls;
}

if (require.main === module) {
  startServer();
}

function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      passwordHash TEXT NOT NULL,
      role TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      plate TEXT NOT NULL,
      vin TEXT NOT NULL DEFAULT '',
      purchaseDate TEXT NOT NULL,
      purchasePrice REAL NOT NULL,
      askingPrice REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      assignedUserId TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      saleDate TEXT,
      salePrice REAL,
      buyerName TEXT,
      saleNotes TEXT,
      desiredMargin REAL NOT NULL DEFAULT 0,
      minAcceptPrice REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      vehicleId TEXT,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      recurring TEXT NOT NULL DEFAULT 'Nei',
      vendorName TEXT NOT NULL DEFAULT '',
      voucherType TEXT NOT NULL DEFAULT '',
      vatCode TEXT NOT NULL DEFAULT '',
      ledgerAccount TEXT NOT NULL DEFAULT '',
      paymentMethod TEXT NOT NULL DEFAULT '',
      receiptOriginalName TEXT NOT NULL DEFAULT '',
      receiptStoredName TEXT NOT NULL DEFAULT '',
      syncStatus TEXT NOT NULL DEFAULT 'not_synced',
      syncError TEXT NOT NULL DEFAULT '',
      syncedAt TEXT,
      externalRef TEXT NOT NULL DEFAULT '',
      createdByUserId TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      vehicleId TEXT NOT NULL,
      originalName TEXT NOT NULL,
      storedName TEXT NOT NULL,
      label TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      uploadedByUserId TEXT NOT NULL,
      uploadedAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      vehicleId TEXT NOT NULL,
      title TEXT NOT NULL,
      dueDate TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      notes TEXT NOT NULL DEFAULT '',
      createdByUserId TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_outbox (
      id TEXT PRIMARY KEY,
      entityType TEXT NOT NULL,
      entityId TEXT NOT NULL,
      action TEXT NOT NULL,
      payload TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      lastError TEXT NOT NULL DEFAULT '',
      nextRetryAt TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS fiken_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      apiBase TEXT NOT NULL,
      encryptedToken TEXT NOT NULL,
      iv TEXT NOT NULL,
      authTag TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );
  `);

  ensureColumnExists("vehicles", "desiredMargin", "REAL NOT NULL DEFAULT 0");
  ensureColumnExists("vehicles", "minAcceptPrice", "REAL NOT NULL DEFAULT 0");
  ensureColumnExists("expenses", "vendorName", "TEXT NOT NULL DEFAULT ''");
  ensureColumnExists("expenses", "voucherType", "TEXT NOT NULL DEFAULT ''");
  ensureColumnExists("expenses", "vatCode", "TEXT NOT NULL DEFAULT ''");
  ensureColumnExists("expenses", "ledgerAccount", "TEXT NOT NULL DEFAULT ''");
  ensureColumnExists("expenses", "paymentMethod", "TEXT NOT NULL DEFAULT ''");
  ensureColumnExists("expenses", "receiptOriginalName", "TEXT NOT NULL DEFAULT ''");
  ensureColumnExists("expenses", "receiptStoredName", "TEXT NOT NULL DEFAULT ''");
  ensureColumnExists("expenses", "syncStatus", "TEXT NOT NULL DEFAULT 'not_synced'");
  ensureColumnExists("expenses", "syncError", "TEXT NOT NULL DEFAULT ''");
  ensureColumnExists("expenses", "syncedAt", "TEXT");
  ensureColumnExists("expenses", "externalRef", "TEXT NOT NULL DEFAULT ''");

  const existingUsers = db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
  if (existingUsers.count > 0) {
    return;
  }

  if (fs.existsSync(legacyJsonFile)) {
    migrateLegacyJson();
    return;
  }

  seedDatabase();
}

function seedDatabase(): void {
  const superUserId = createId();
  const adminId = createId();
  const vehicleId = createId();

  db.transaction(() => {
    db.prepare("INSERT INTO users (id, name, username, passwordHash, role, active) VALUES (?, ?, ?, ?, ?, 1)")
      .run(superUserId, "Hovedbruker", "hovedbruker", bcrypt.hashSync("super123", 10), "superuser");
    db.prepare("INSERT INTO users (id, name, username, passwordHash, role, active) VALUES (?, ?, ?, ?, ?, 1)")
      .run(adminId, "Nauman", "nauman", bcrypt.hashSync("admin123", 10), "admin");
    db.prepare(`
      INSERT INTO vehicles (id, title, plate, vin, purchaseDate, purchasePrice, askingPrice, status, assignedUserId, notes, desiredMargin, minAcceptPrice)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(vehicleId, "BMW 320D", "AB12345", "", isoDateToday(), 98000, 129000, "Til salgs", adminId, "Klargjøres for fotografering og annonse.", 18000, 120000);
    db.prepare(`
      INSERT INTO expenses (id, scope, vehicleId, category, amount, date, description, recurring, createdByUserId)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(createId(), "vehicle", vehicleId, "Service", 6500, isoDateToday(), "Olje, filter og gjennomgang før salg.", "Nei", adminId);
    db.prepare(`
      INSERT INTO expenses (id, scope, vehicleId, category, amount, date, description, recurring, createdByUserId)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(createId(), "fixed", null, "Lokalleie", 12000, isoDateToday(), "Månedlig leie av lagerplass.", "Månedlig", superUserId);
  })();
}

function migrateLegacyJson(): void {
  const legacy = JSON.parse(fs.readFileSync(legacyJsonFile, "utf8")) as LegacyPortalState;

  db.transaction(() => {
    (legacy.users || []).forEach((user) => {
      db.prepare("INSERT INTO users (id, name, username, passwordHash, role, active) VALUES (?, ?, ?, ?, ?, ?)")
        .run(
          user.id,
          user.name,
          user.username.toLowerCase(),
          user.passwordHash || bcrypt.hashSync(user.password || "changeme123", 10),
          user.role,
          user.active ? 1 : 0
        );
    });
    (legacy.vehicles || []).forEach((vehicle) => {
      db.prepare(`
        INSERT INTO vehicles (id, title, plate, vin, purchaseDate, purchasePrice, askingPrice, status, assignedUserId, notes, saleDate, salePrice, buyerName, saleNotes, desiredMargin, minAcceptPrice)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        vehicle.id,
        vehicle.title,
        vehicle.plate,
        vehicle.vin || "",
        vehicle.purchaseDate,
        vehicle.purchasePrice,
        vehicle.askingPrice || 0,
        vehicle.status,
        vehicle.assignedUserId,
        vehicle.notes || "",
        vehicle.saleDate || null,
        vehicle.salePrice || null,
        vehicle.buyerName || null,
        vehicle.saleNotes || null,
        vehicle.desiredMargin || 0,
        vehicle.minAcceptPrice || 0
      );
    });
    (legacy.expenses || []).forEach((expense) => {
      db.prepare(`
        INSERT INTO expenses (id, scope, vehicleId, category, amount, date, description, recurring, createdByUserId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        expense.id,
        expense.scope,
        expense.vehicleId || null,
        expense.category,
        expense.amount,
        expense.date,
        expense.description || "",
        expense.recurring || "Nei",
        expense.createdByUserId
      );
    });
  })();
}

function buildBootstrapPayload(user: StoredUser) {
  return {
    currentUser: sanitizeUser(user),
    users: listUsers().map(sanitizeUser),
    vehicles: listVehicles(),
    expenses: listExpenses(),
    documents: listDocuments(),
    tasks: listTasks(),
    integrationStatus: getIntegrationStatus()
  };
}

function listUsers(): StoredUser[] {
  return db.prepare("SELECT * FROM users ORDER BY name ASC").all() as StoredUser[];
}

function listVehicles(): Vehicle[] {
  return db.prepare("SELECT * FROM vehicles ORDER BY purchaseDate DESC").all() as Vehicle[];
}

function listExpenses(): Expense[] {
  return db.prepare("SELECT * FROM expenses ORDER BY date DESC").all() as Expense[];
}

function listDocuments(): VehicleDocument[] {
  return db.prepare("SELECT * FROM documents ORDER BY uploadedAt DESC").all() as VehicleDocument[];
}

function listDocumentsForVehicle(vehicleId: string): VehicleDocument[] {
  return db.prepare("SELECT * FROM documents WHERE vehicleId = ?").all(vehicleId) as VehicleDocument[];
}

function listTasks(): VehicleTask[] {
  return db.prepare("SELECT * FROM tasks ORDER BY status ASC, dueDate ASC").all() as VehicleTask[];
}

function getCurrentUser(request: SessionRequest): StoredUser | undefined {
  const userId = request.session.userId;
  return userId ? (db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(userId) as StoredUser | undefined) : undefined;
}

function requireRole(request: SessionRequest, response: Response, roles: UserRole[]): StoredUser | undefined {
  const user = getCurrentUser(request);
  if (!user) {
    response.status(401).json({ error: "Ikke logget inn." });
    return undefined;
  }
  if (!roles.includes(user.role)) {
    response.status(403).json({ error: "Du har ikke tilgang." });
    return undefined;
  }
  return user;
}

function getVehicleById(id: string): Vehicle | undefined {
  return db.prepare("SELECT * FROM vehicles WHERE id = ?").get(id) as Vehicle | undefined;
}

function getExpenseById(id: string): Expense | undefined {
  return db.prepare("SELECT * FROM expenses WHERE id = ?").get(id) as Expense | undefined;
}

function getDocumentById(id: string): VehicleDocument | undefined {
  return db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as VehicleDocument | undefined;
}

function getTaskById(id: string): VehicleTask | undefined {
  return db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as VehicleTask | undefined;
}

function normalizeVehiclePayload(body: unknown, fallbackAssignedUserId: string) {
  const input = body as Record<string, unknown>;
  return {
    title: String(input?.title || "").trim(),
    plate: String(input?.plate || "").trim().toUpperCase(),
    vin: String(input?.vin || "").trim(),
    purchaseDate: String(input?.purchaseDate || "").trim(),
    purchasePrice: Number(input?.purchasePrice || 0),
    askingPrice: Number(input?.askingPrice || 0),
    desiredMargin: Number(input?.desiredMargin || 0),
    minAcceptPrice: Number(input?.minAcceptPrice || 0),
    assignedUserId: String(input?.assignedUserId || fallbackAssignedUserId).trim(),
    notes: String(input?.notes || "").trim()
  };
}

function normalizeExpensePayload(body: unknown, createdByUserId: string) {
  const input = body as Record<string, unknown>;
  return {
    scope: String(input?.scope || "") as ExpenseScope,
    vehicleId: String(input?.vehicleId || "").trim() || null,
    category: String(input?.category || "").trim(),
    amount: Number(input?.amount || 0),
    date: String(input?.date || "").trim(),
    description: String(input?.description || "").trim(),
    recurring: String(input?.recurring || "Nei").trim(),
    vendorName: String(input?.vendorName || "").trim(),
    voucherType: String(input?.voucherType || "").trim(),
    vatCode: String(input?.vatCode || "").trim(),
    ledgerAccount: String(input?.ledgerAccount || "").trim(),
    paymentMethod: String(input?.paymentMethod || "").trim(),
    syncStatus: "not_synced" as const,
    syncError: "",
    syncedAt: null,
    externalRef: "",
    createdByUserId
  };
}

function isValidExpense(expense: ReturnType<typeof normalizeExpensePayload>): boolean {
  return (
    ["vehicle", "fixed", "operations", "marketing", "admin"].includes(expense.scope) &&
    Boolean(expense.category) &&
    expense.amount > 0 &&
    Boolean(expense.date) &&
    Boolean(expense.vendorName) &&
    Boolean(expense.voucherType) &&
    Boolean(expense.vatCode) &&
    Boolean(expense.ledgerAccount) &&
    Boolean(expense.paymentMethod)
  );
}

function canManageVehicle(user: StoredUser, vehicle: Vehicle): boolean {
  return user.role === "superuser" || user.role === "admin" || vehicle.assignedUserId === user.id;
}

function canManageExpense(user: StoredUser, expense: Expense): boolean {
  if (user.role === "superuser" || user.role === "admin") {
    return true;
  }
  if (expense.createdByUserId === user.id) {
    return true;
  }
  if (expense.vehicleId) {
    const vehicle = getVehicleById(expense.vehicleId);
    return Boolean(vehicle && vehicle.assignedUserId === user.id);
  }
  return false;
}

function sanitizeUser(user: StoredUser) {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    role: user.role,
    active: Boolean(user.active)
  };
}

function removeMaybeUploadedFile(storedName?: string): void {
  if (storedName) {
    const filePath = path.join(uploadsDir, storedName);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
}

function removeStoredFile(storedName: string): void {
  void deleteStoredFileFromProvider(storedName, uploadsDir).catch((error) => {
    console.warn("[Bilportal] Kunne ikke slette fil:", getErrorMessage(error, "ukjent"));
  });
}

async function optimizeUploadedImage(storedName: string): Promise<string> {
  if (!isCompressibleImage(storedName)) {
    return storedName;
  }
  const filePath = path.join(uploadsDir, storedName);
  if (!fs.existsSync(filePath)) {
    return storedName;
  }
  try {
    const ext = path.extname(storedName).toLowerCase();
    const baseName = path.basename(storedName, ext);
    const pipeline = sharp(filePath).rotate().resize({ width: 2200, withoutEnlargement: true });
    let output: Buffer;
    let outputExtension = ext;
    if (ext === ".heic") {
      output = await pipeline.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
      outputExtension = ".jpg";
    } else if (ext === ".png") {
      output = await pipeline.png({ compressionLevel: 9 }).toBuffer();
    } else if (ext === ".webp") {
      output = await pipeline.webp({ quality: 82 }).toBuffer();
    } else {
      output = await pipeline.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    }
    const originalSize = fs.statSync(filePath).size;
    if (outputExtension !== ext) {
      const newStoredName = `${baseName}${outputExtension}`;
      fs.writeFileSync(path.join(uploadsDir, newStoredName), output);
      removeStoredFile(storedName);
      return newStoredName;
    }
    if (output.length < originalSize) {
      fs.writeFileSync(filePath, output);
    }
    return storedName;
  } catch (error) {
    console.warn("[Bilportal] Kunne ikke komprimere bilde:", getErrorMessage(error, "ukjent"));
    return storedName;
  }
}

function isCompressibleImage(filename: string): boolean {
  const ext = path.extname(filename).toLowerCase();
  return ext === ".jpg" || ext === ".jpeg" || ext === ".png" || ext === ".webp" || ext === ".heic";
}

function sanitizeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function createId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function isoDateToday(): string {
  return new Date().toISOString().split("T")[0];
}

function ensureColumnExists(tableName: string, columnName: string, sqlType: string): void {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  if (!columns.some((column) => column.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${sqlType}`);
  }
}

function readFikenSettings(): { apiBase: string; token: string; source: "database" | "environment" | "none" } {
  const fromDb = readFikenSettingsFromDatabase();
  if (fromDb) {
    return { ...fromDb, source: "database" };
  }
  const apiBase = String(process.env.FIKEN_API_BASE || "").trim();
  const token = String(process.env.FIKEN_API_TOKEN || "").trim();
  if (apiBase && token) {
    return { apiBase, token, source: "environment" };
  }
  return { apiBase: "", token: "", source: "none" };
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function getIntegrationStatus(): IntegrationStatus {
  const settings = readFikenSettings();
  const pending = (db.prepare("SELECT COUNT(*) AS count FROM expenses WHERE syncStatus = 'pending'").get() as { count: number }).count;
  const failed = (db.prepare("SELECT COUNT(*) AS count FROM expenses WHERE syncStatus = 'failed'").get() as { count: number }).count;
  const synced = (db.prepare("SELECT COUNT(*) AS count FROM expenses WHERE syncStatus = 'synced'").get() as { count: number }).count;
  const lastSyncedAt = (db.prepare("SELECT MAX(syncedAt) AS value FROM expenses WHERE syncedAt IS NOT NULL").get() as { value: string | null }).value;
  return {
    configured: Boolean(settings.apiBase && settings.token),
    source: settings.source,
    apiBase: settings.apiBase || "",
    pending,
    failed,
    synced,
    lastSyncedAt
  };
}

function saveFikenSettingsToDatabase(apiBase: string, token: string): void {
  const key = getFikenSettingsKey();
  if (!key) {
    throw new Error("Mangler FIKEN_SETTINGS_KEY for kryptert lagring.");
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  db.prepare(`
    INSERT INTO fiken_settings (id, apiBase, encryptedToken, iv, authTag, updatedAt)
    VALUES (1, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      apiBase = excluded.apiBase,
      encryptedToken = excluded.encryptedToken,
      iv = excluded.iv,
      authTag = excluded.authTag,
      updatedAt = excluded.updatedAt
  `).run(apiBase, encrypted.toString("base64"), iv.toString("base64"), authTag.toString("base64"), new Date().toISOString());
}

function readFikenSettingsFromDatabase(): { apiBase: string; token: string } | null {
  const row = db.prepare("SELECT apiBase, encryptedToken, iv, authTag FROM fiken_settings WHERE id = 1").get() as
    | { apiBase: string; encryptedToken: string; iv: string; authTag: string }
    | undefined;
  if (!row) {
    return null;
  }
  const key = getFikenSettingsKey(false);
  if (!key) {
    return null;
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(row.iv, "base64"));
    decipher.setAuthTag(Buffer.from(row.authTag, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(row.encryptedToken, "base64")),
      decipher.final()
    ]).toString("utf8");
    return { apiBase: row.apiBase, token: decrypted };
  } catch {
    return null;
  }
}

function getFikenSettingsKey(required = true): Buffer | null {
  const rawKey = String(process.env.FIKEN_SETTINGS_KEY || "").trim();
  if (!rawKey) {
    if (required) {
      throw new Error("Mangler FIKEN_SETTINGS_KEY for kryptert lagring.");
    }
    return null;
  }
  return createHash("sha256").update(rawKey).digest();
}
