type UserRole = "superuser" | "admin" | "staff";
type VehicleStatus = "Klargjøres" | "Til salgs" | "Solgt";
type ExpenseScope = "vehicle" | "fixed" | "operations" | "marketing" | "admin";

interface UserAccount {
  id: string;
  name: string;
  username: string;
  role: UserRole;
  active: boolean;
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

interface IntegrationStatus {
  configured: boolean;
  source: "database" | "environment" | "none";
  apiBase: string;
  pending: number;
  failed: number;
  synced: number;
  lastSyncedAt: string | null;
}

interface ClientState {
  currentUser: UserAccount | null;
  users: UserAccount[];
  vehicles: Vehicle[];
  expenses: Expense[];
  documents: VehicleDocument[];
  tasks: VehicleTask[];
}

interface BootstrapPayload extends ClientState {
  integrationStatus: IntegrationStatus;
}

interface Refs {
  loginView: HTMLElement;
  appView: HTMLElement;
  portalNav: HTMLElement;
  loginForm: HTMLFormElement;
  loginError: HTMLElement;
  currentUserName: HTMLElement;
  currentUserRole: HTMLElement;
  logoutButton: HTMLButtonElement;
  vehicleForm: HTMLFormElement;
  vehicleFormTitle: HTMLElement;
  vehicleId: HTMLInputElement;
  vehicleStatus: HTMLSelectElement;
  vehicleOwner: HTMLSelectElement;
  vehicleCancel: HTMLButtonElement;
  expenseForm: HTMLFormElement;
  expenseFormTitle: HTMLElement;
  expenseId: HTMLInputElement;
  expenseScope: HTMLSelectElement;
  expenseVehicle: HTMLSelectElement;
  expenseDate: HTMLInputElement;
  expenseCancel: HTMLButtonElement;
  detailExpenseForm: HTMLFormElement;
  detailExpenseDate: HTMLInputElement;
  saleForm: HTMLFormElement;
  saleVehicle: HTMLSelectElement;
  saleDate: HTMLInputElement;
  detailSaleForm: HTMLFormElement;
  detailSaleDate: HTMLInputElement;
  documentForm: HTMLFormElement;
  documentVehicle: HTMLSelectElement;
  detailDocumentForm: HTMLFormElement;
  passwordForm: HTMLFormElement;
  passwordMessage: HTMLElement;
  exportForm: HTMLFormElement;
  exportStart: HTMLInputElement;
  exportEnd: HTMLInputElement;
  exportMessage: HTMLElement;
  vehicleFilterForm: HTMLFormElement;
  filterVehicleStatus: HTMLSelectElement;
  filterVehicleOwner: HTMLSelectElement;
  filterVehicleSearch: HTMLInputElement;
  expenseFilterForm: HTMLFormElement;
  filterExpenseScope: HTMLSelectElement;
  filterExpensePeriod: HTMLSelectElement;
  filterExpenseSearch: HTMLInputElement;
  expenseFilterReset: HTMLButtonElement;
  userAdminPanel: HTMLElement;
  userForm: HTMLFormElement;
  userMessage: HTMLElement;
  usersTable: HTMLTableSectionElement;
  vehicleList: HTMLDivElement;
  dashboardVehicleList: HTMLDivElement;
  vehicleDebug: HTMLElement;
  topbarEyebrow: HTMLElement;
  topbarMainTitle: HTMLElement;
  topbarContext: HTMLElement;
  vehicleDetailEyebrow: HTMLElement;
  vehicleDetailTitle: HTMLElement;
  vehicleDetailSub: HTMLElement;
  vehicleDetailContent: HTMLDivElement;
  breadcrumbVehicleLabel: HTMLElement;
  vehicleBreadcrumbBack: HTMLButtonElement;
  detailActiveVehicleLabel: HTMLElement;
  detailActiveVehicleLabelDoc: HTMLElement;
  detailActiveVehicleLabelSale: HTMLElement;
  expensesTable: HTMLTableSectionElement;
  dashboardMonthlyReport: HTMLDivElement;
  reportsMonthlyReport: HTMLDivElement;
  vehicleReportTable: HTMLTableSectionElement;
  toolsList: HTMLDivElement;
  metricActiveVehicles: HTMLElement;
  metricInvested: HTMLElement;
  metricFixedCosts: HTMLElement;
  metricRealizedProfit: HTMLElement;
  fikenSettingsForm: HTMLFormElement;
  fikenApiBase: HTMLInputElement;
  fikenApiToken: HTMLInputElement;
  fikenMessage: HTMLElement;
  integrationConfigured: HTMLElement;
  integrationSource: HTMLElement;
  integrationPending: HTMLElement;
  integrationFailed: HTMLElement;
  integrationSynced: HTMLElement;
  integrationLastSynced: HTMLElement;
  integrationOpenFailed: HTMLButtonElement;
}

const state: ClientState = {
  currentUser: null,
  users: [],
  vehicles: [],
  expenses: [],
  documents: [],
  tasks: []
};

const pagePaths: Record<string, string> = {
  dashboard: "/",
  vehicles: "/biler",
  vehicleDetail: "/biler",
  expenses: "/kostnader",
  reports: "/rapporter",
  documents: "/dokumenter",
  users: "/brukere",
  settings: "/innstillinger"
};

let currentPage = pageFromPath(window.location.pathname);
let currentVehicleId = vehicleIdFromPath(window.location.pathname);
let integrationStatus: IntegrationStatus = {
  configured: false,
  source: "none",
  apiBase: "",
  pending: 0,
  failed: 0,
  synced: 0,
  lastSyncedAt: null
};

let refs!: Refs;

initializeApp();

function initializeApp(): void {
  try {
    refs = getRefs();
    wireEvents();
    void bootstrap();
  } catch (error) {
    console.error("[Bilportal] Oppstartsfeil:", error);
    hideLoadingOverlay();
    showToast("Kunne ikke starte portalen riktig. Last siden på nytt.", "error");
  }
}

function wireEvents(): void {
  refs.loginForm.addEventListener("submit", handleLogin);
  refs.logoutButton.addEventListener("click", handleLogout);
  refs.vehicleForm.addEventListener("submit", handleVehicleSubmit);
  refs.vehicleCancel.addEventListener("click", resetVehicleForm);
  refs.expenseForm.addEventListener("submit", handleExpenseSubmit);
  refs.expenseCancel.addEventListener("click", resetExpenseForm);
  refs.detailExpenseForm.addEventListener("submit", handleDetailExpenseSubmit);
  refs.saleForm.addEventListener("submit", handleSaleSubmit);
  refs.detailSaleForm.addEventListener("submit", handleDetailSaleSubmit);
  refs.documentForm.addEventListener("submit", handleDocumentSubmit);
  refs.detailDocumentForm.addEventListener("submit", handleDetailDocumentSubmit);
  refs.passwordForm.addEventListener("submit", handlePasswordSubmit);
  refs.fikenSettingsForm.addEventListener("submit", handleFikenConnectionTest);
  refs.exportForm.addEventListener("submit", handleExportSubmit);
  refs.userForm.addEventListener("submit", handleUserSubmit);
  refs.expenseScope.addEventListener("change", renderExpenseVehicleOptions);
  refs.vehicleList.addEventListener("click", handleVehicleListClick);
  refs.dashboardVehicleList.addEventListener("click", handleVehicleListClick);
  refs.expensesTable.addEventListener("click", handleExpenseTableClick);
  refs.usersTable.addEventListener("click", handleUserTableClick);
  refs.vehicleDetailContent.addEventListener("submit", handleVehicleDetailSubmit);
  refs.vehicleDetailContent.addEventListener("click", handleVehicleDetailClick);
  refs.vehicleFilterForm.addEventListener("input", render);
  refs.expenseFilterForm.addEventListener("input", render);
  refs.expenseFilterReset.addEventListener("click", resetExpenseFilters);
  refs.portalNav.addEventListener("click", handlePortalNavClick);
  refs.vehicleBreadcrumbBack.addEventListener("click", () => navigateToPage("vehicles"));
  refs.integrationOpenFailed.addEventListener("click", openFailedExpenses);
  window.addEventListener("keydown", handleGlobalKeydown);
  window.addEventListener("popstate", handlePopState);
}

async function bootstrap(): Promise<void> {
  try {
    try {
      hydrateState(await api<BootstrapPayload>("/api/bootstrap"));
    } catch {
      hydrateState({
        currentUser: null,
        users: [],
        vehicles: [],
        expenses: [],
        documents: [],
        tasks: [],
        integrationStatus: {
          configured: false,
          source: "none",
          apiBase: "",
          pending: 0,
          failed: 0,
          synced: 0,
          lastSyncedAt: null
        }
      });
      integrationStatus = {
        configured: false,
        source: "none",
        apiBase: "",
        pending: 0,
        failed: 0,
        synced: 0,
        lastSyncedAt: null
      };
    }
    render();
  } finally {
    hideLoadingOverlay();
  }
}

function hideLoadingOverlay(): void {
  const loading = document.getElementById("app-loading");
  loading?.classList.add("hidden");
  loading?.setAttribute("aria-busy", "false");
}

async function refreshState(): Promise<void> {
  hydrateState(await api<BootstrapPayload>("/api/bootstrap"));
  render();
}

function hydrateState(payload: BootstrapPayload): void {
  state.currentUser = payload.currentUser;
  state.users = payload.users;
  state.vehicles = payload.vehicles;
  state.expenses = payload.expenses;
  state.documents = payload.documents;
  state.tasks = payload.tasks;
  integrationStatus = payload.integrationStatus;
}

async function handleLogin(event: SubmitEvent): Promise<void> {
  await handleFormSubmit(
    event,
    async () => {
      const formData = new FormData(refs.loginForm);
      hydrateState(await api<BootstrapPayload>("/api/login", {
        method: "POST",
        body: JSON.stringify({
          username: readString(formData, "username"),
          password: readString(formData, "password")
        })
      }));
      const path = normalizePathname(window.location.pathname);
      const deepVehicleId = vehicleIdFromPath(path);
      if (deepVehicleId && pageFromPath(path) === "vehicleDetail") {
        currentPage = "vehicleDetail";
        currentVehicleId = deepVehicleId;
        window.history.replaceState({}, "", `/biler/${encodeURIComponent(deepVehicleId)}`);
      } else {
        currentPage = "vehicles";
        currentVehicleId = null;
        window.history.replaceState({}, "", "/biler");
      }
      refs.loginError.classList.add("hidden");
      refs.loginForm.reset();
      render();
    },
    {
      pending: "Logger inn …",
      success: "Velkommen til portalen.",
      errorFallback: "Feil brukernavn eller passord.",
      skipErrorToast: true,
      onError: (message) => {
        refs.loginError.textContent = message;
        refs.loginError.classList.remove("hidden");
      }
    }
  );
}

async function handleLogout(): Promise<void> {
  const btn = refs.logoutButton;
  const prev = btn.textContent;
  try {
    btn.disabled = true;
    btn.textContent = "Logger ut …";
    await api("/api/logout", { method: "POST" });
    hydrateState({
      currentUser: null,
      users: [],
      vehicles: [],
      expenses: [],
      documents: [],
      tasks: [],
      integrationStatus: {
        configured: false,
        source: "none",
        apiBase: "",
        pending: 0,
        failed: 0,
        synced: 0,
        lastSyncedAt: null
      }
    });
    render();
    showToast("Du er logget ut.", "info");
  } catch (error) {
    showToast(getErrorMessage(error, "Kunne ikke logge ut."), "error");
  } finally {
    btn.disabled = false;
    btn.textContent = prev || "Logg ut";
  }
}

async function handleVehicleSubmit(event: SubmitEvent): Promise<void> {
  const existingVehicleId = refs.vehicleId.value;
  await handleFormSubmit(
    event,
    async () => {
      const formData = new FormData(refs.vehicleForm);
      const payload = {
        title: readString(formData, "title"),
        plate: readString(formData, "plate"),
        vin: readString(formData, "vin"),
        purchaseDate: readString(formData, "purchaseDate"),
        purchasePrice: readNumber(formData, "purchasePrice"),
        askingPrice: readNumber(formData, "askingPrice"),
        desiredMargin: readNumber(formData, "desiredMargin"),
        minAcceptPrice: readNumber(formData, "minAcceptPrice"),
        status: readString(formData, "status"),
        assignedUserId: readString(formData, "assignedUserId"),
        notes: readString(formData, "notes")
      };

      if (existingVehicleId) {
        await api(`/api/vehicles/${existingVehicleId}`, { method: "PUT", body: JSON.stringify(payload) });
      } else {
        await api("/api/vehicles", { method: "POST", body: JSON.stringify(payload) });
      }

      resetVehicleForm();
      currentPage = "vehicles";
      currentVehicleId = existingVehicleId || null;
      await refreshState();
    },
    {
      pending: existingVehicleId ? "Lagrer endringer …" : "Registrerer bil …",
      success: existingVehicleId ? "Endringene er lagret." : "Bilen er lagt til i porteføljen.",
      errorFallback: "Kunne ikke lagre bilen."
    }
  );
}

async function handleExpenseSubmit(event: SubmitEvent): Promise<void> {
  const editingId = refs.expenseId.value;
  await handleFormSubmit(
    event,
    async () => {
      const formData = new FormData(refs.expenseForm);
      const scope = readString(formData, "scope") as ExpenseScope;
      if (scope !== "vehicle") {
        formData.set("vehicleId", "");
      }
      if (!readString(formData, "vendorName") || !readString(formData, "voucherType") || !readString(formData, "vatCode") || !readString(formData, "ledgerAccount") || !readString(formData, "paymentMethod")) {
        throw new Error("Fyll ut leverandør, bilagstype, MVA-kode, konto og betalingsmetode.");
      }

      if (editingId) {
        await api(`/api/expenses/${editingId}`, { method: "PUT", body: formData }, false);
      } else {
        await api("/api/expenses", { method: "POST", body: formData }, false);
      }

      resetExpenseForm();
      await refreshState();
    },
    {
      pending: editingId ? "Oppdaterer kostnad …" : "Registrerer kostnad …",
      success: editingId ? "Kostnaden er oppdatert." : "Kostnaden er registrert.",
      errorFallback: "Kunne ikke lagre kostnaden."
    }
  );
}

async function handleSaleSubmit(event: SubmitEvent): Promise<void> {
  await handleFormSubmit(
    event,
    async () => {
      const formData = new FormData(refs.saleForm);
      await api("/api/sales", {
        method: "POST",
        body: JSON.stringify({
          vehicleId: readString(formData, "vehicleId"),
          saleDate: readString(formData, "saleDate"),
          salePrice: readNumber(formData, "salePrice"),
          buyerName: readString(formData, "buyerName"),
          saleNotes: readString(formData, "saleNotes")
        })
      });
      refs.saleForm.reset();
      refs.saleDate.value = isoDateToday();
      await refreshState();
    },
    {
      pending: "Registrerer salg …",
      success: "Salget er registrert. Bilen er markert som solgt.",
      errorFallback: "Kunne ikke registrere salget."
    }
  );
}

async function handleDetailExpenseSubmit(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const vehicleId = currentVehicleId;
  if (!vehicleId) {
    showToast("Velg en bil først.", "error");
    return;
  }
  const submitter = event.submitter instanceof HTMLButtonElement ? event.submitter : refs.detailExpenseForm.querySelector("button[type=\"submit\"]");
  await runFormAction(
    refs.detailExpenseForm,
    submitter instanceof HTMLButtonElement ? submitter : null,
    async () => {
      const formData = new FormData(refs.detailExpenseForm);
      formData.set("scope", "vehicle");
      formData.set("vehicleId", vehicleId);
      formData.set("vendorName", readString(formData, "vendorName") || "Bilportal");
      formData.set("voucherType", "receipt");
      formData.set("vatCode", "high");
      formData.set("ledgerAccount", "6550");
      formData.set("paymentMethod", "bank");
      await api("/api/expenses", { method: "POST", body: formData }, false);
      refs.detailExpenseForm.reset();
      refs.detailExpenseDate.value = isoDateToday();
      await refreshState();
    },
    {
      pending: "Lagrer kostnad …",
      success: "Kostnaden er lagt til på bilen.",
      errorFallback: "Kunne ikke lagre kostnaden."
    }
  );
}

async function handleDocumentSubmit(event: SubmitEvent): Promise<void> {
  await handleFormSubmit(
    event,
    async () => {
      const formData = new FormData(refs.documentForm);
      await api("/api/documents", { method: "POST", body: formData }, false);
      refs.documentForm.reset();
      await refreshState();
    },
    {
      pending: "Laster opp …",
      success: "Dokumentet er lagret.",
      errorFallback: "Kunne ikke laste opp dokumentet."
    }
  );
}

async function handleDetailDocumentSubmit(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const vehicleId = currentVehicleId;
  if (!vehicleId) {
    showToast("Velg en bil først.", "error");
    return;
  }
  const submitter = event.submitter instanceof HTMLButtonElement ? event.submitter : refs.detailDocumentForm.querySelector("button[type=\"submit\"]");
  await runFormAction(
    refs.detailDocumentForm,
    submitter instanceof HTMLButtonElement ? submitter : null,
    async () => {
      const formData = new FormData(refs.detailDocumentForm);
      formData.append("vehicleId", vehicleId);
      await api("/api/documents", { method: "POST", body: formData }, false);
      refs.detailDocumentForm.reset();
      await refreshState();
    },
    {
      pending: "Laster opp …",
      success: "Dokumentet er knyttet til bilen.",
      errorFallback: "Kunne ikke laste opp dokumentet."
    }
  );
}

async function handleDetailSaleSubmit(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const vehicleId = currentVehicleId;
  if (!vehicleId) {
    showToast("Velg en bil først.", "error");
    return;
  }
  const submitter = event.submitter instanceof HTMLButtonElement ? event.submitter : refs.detailSaleForm.querySelector("button[type=\"submit\"]");
  await runFormAction(
    refs.detailSaleForm,
    submitter instanceof HTMLButtonElement ? submitter : null,
    async () => {
      const formData = new FormData(refs.detailSaleForm);
      await api("/api/sales", {
        method: "POST",
        body: JSON.stringify({
          vehicleId,
          saleDate: readString(formData, "saleDate"),
          salePrice: readNumber(formData, "salePrice"),
          buyerName: readString(formData, "buyerName"),
          saleNotes: readString(formData, "saleNotes")
        })
      });
      refs.detailSaleForm.reset();
      refs.detailSaleDate.value = isoDateToday();
      await refreshState();
    },
    {
      pending: "Registrerer salg …",
      success: "Salget er registrert.",
      errorFallback: "Kunne ikke registrere salget."
    }
  );
}

async function handleVehicleDetailSubmit(event: Event): Promise<void> {
  const submitEvent = event as SubmitEvent;
  const form = submitEvent.target;
  if (!(form instanceof HTMLFormElement) || form.id !== "detail-task-form") {
    return;
  }
  submitEvent.preventDefault();
  const vehicleId = currentVehicleId;
  if (!vehicleId) {
    showToast("Velg en bil først.", "error");
    return;
  }
  const submitter = submitEvent.submitter instanceof HTMLButtonElement ? submitEvent.submitter : form.querySelector<HTMLButtonElement>("button[type=\"submit\"]");
  await runFormAction(
    form,
    submitter || null,
    async () => {
      const formData = new FormData(form);
      await api("/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          vehicleId,
          title: readString(formData, "title"),
          dueDate: readString(formData, "dueDate"),
          notes: readString(formData, "notes")
        })
      });
      form.reset();
      const dueDateField = form.elements.namedItem("dueDate");
      if (dueDateField instanceof HTMLInputElement) {
        dueDateField.value = isoDateToday();
      }
      await refreshState();
    },
    {
      pending: "Lagrer oppgave …",
      success: "Oppgaven er lagt til.",
      errorFallback: "Kunne ikke lagre oppgaven."
    }
  );
}

async function handleVehicleDetailClick(event: Event): Promise<void> {
  const target = event.target as HTMLElement;
  const actionElement = target.closest<HTMLElement>("[data-task-action][data-task-id]");
  const action = actionElement?.dataset.taskAction;
  const taskId = actionElement?.dataset.taskId;
  if (!action || !taskId) {
    return;
  }
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task) {
    return;
  }
  try {
    if (action === "toggle") {
      await api(`/api/tasks/${taskId}`, { method: "PATCH", body: JSON.stringify({ status: task.status === "done" ? "open" : "done" }) });
      await refreshState();
      return;
    }
    if (action === "delete") {
      await api(`/api/tasks/${taskId}`, { method: "DELETE" });
      await refreshState();
    }
  } catch (error) {
    showToast(getErrorMessage(error, "Kunne ikke oppdatere oppgaven."), "error");
  }
}

async function handlePasswordSubmit(event: SubmitEvent): Promise<void> {
  await handleFormSubmit(
    event,
    async () => {
      const formData = new FormData(refs.passwordForm);
      await api("/api/password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: readString(formData, "currentPassword"),
          newPassword: readString(formData, "newPassword")
        })
      });
      refs.passwordMessage.textContent = "";
      refs.passwordMessage.classList.add("hidden");
      refs.passwordMessage.classList.remove("form-message--error");
      refs.passwordForm.reset();
    },
    {
      pending: "Oppdaterer passord …",
      success: "Passordet er oppdatert.",
      errorFallback: "Kunne ikke endre passord.",
      skipErrorToast: true,
      onError: (message) => {
        refs.passwordMessage.textContent = message;
        refs.passwordMessage.classList.remove("hidden");
        refs.passwordMessage.classList.remove("form-message--success");
        refs.passwordMessage.classList.add("form-message--error");
      }
    }
  );
}

async function handleFikenConnectionTest(event: SubmitEvent): Promise<void> {
  const action = event.submitter instanceof HTMLButtonElement ? event.submitter.value : "test";
  await handleFormSubmit(
    event,
    async () => {
      const formData = new FormData(refs.fikenSettingsForm);
      const apiBase = readString(formData, "apiBase");
      const token = readString(formData, "token");
      if (action === "save") {
        await api("/api/fiken/settings", {
          method: "POST",
          body: JSON.stringify({ apiBase, token })
        });
        refs.fikenMessage.textContent = "Fiken-innstillinger lagret kryptert i databasen.";
        await refreshState();
      } else if (action === "retry") {
        const retried = await api<{ ok: boolean; retried: number }>("/api/fiken/retry-failed", { method: "POST" });
        refs.fikenMessage.textContent = `Retry fullført. Jobber synket: ${retried.retried}.`;
        await refreshState();
      } else {
        const result = await api<{ ok: boolean; status: number }>("/api/fiken/test-connection", {
          method: "POST",
          body: JSON.stringify({ apiBase, token })
        });
        refs.fikenMessage.textContent = result.ok ? `Tilkobling OK (status ${result.status}).` : "Tilkobling feilet.";
      }
      refs.fikenMessage.classList.remove("hidden");
      refs.fikenMessage.classList.remove("form-message--error");
      refs.fikenMessage.classList.add("form-message--success");
    },
    {
      pending: action === "save" ? "Lagrer kryptert …" : action === "retry" ? "Retryer feilede synk …" : "Tester Fiken …",
      success: action === "save" ? "Innstillinger lagret." : action === "retry" ? "Retry fullført." : "Fiken-tilkobling er verifisert.",
      errorFallback:
        action === "save"
          ? "Kunne ikke lagre Fiken-innstillinger."
          : action === "retry"
            ? "Kunne ikke retrye feilede synk-jobber."
            : "Kunne ikke teste Fiken-tilkobling.",
      skipErrorToast: true,
      onError: (message) => {
        refs.fikenMessage.textContent = message;
        refs.fikenMessage.classList.remove("hidden");
        refs.fikenMessage.classList.remove("form-message--success");
        refs.fikenMessage.classList.add("form-message--error");
      }
    }
  );
}

function renderIntegrationStatus(): void {
  refs.integrationConfigured.textContent = integrationStatus.configured ? "Konfigurert" : "Ikke konfigurert";
  refs.integrationSource.textContent = `Kilde: ${integrationStatus.source}`;
  refs.integrationPending.textContent = `Venter: ${integrationStatus.pending}`;
  refs.integrationFailed.textContent = `Feilet: ${integrationStatus.failed}`;
  refs.integrationSynced.textContent = `Synket: ${integrationStatus.synced}`;
  refs.integrationLastSynced.textContent = `Sist synket: ${integrationStatus.lastSyncedAt ? formatDate(integrationStatus.lastSyncedAt) : "aldri"}`;
}

function openFailedExpenses(): void {
  currentPage = "expenses";
  refs.filterExpenseScope.value = "all";
  refs.filterExpenseSearch.value = "__sync_failed__";
  render();
}

function resetExpenseFilters(): void {
  refs.filterExpenseScope.value = "all";
  refs.filterExpensePeriod.value = "all";
  refs.filterExpenseSearch.value = "";
  render();
}

function handleGlobalKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || currentPage !== "expenses") {
    return;
  }
  if (
    refs.filterExpenseScope.value === "all" &&
    refs.filterExpensePeriod.value === "all" &&
    refs.filterExpenseSearch.value.trim() === ""
  ) {
    return;
  }
  resetExpenseFilters();
  showToast("Kostnadsfilter er ryddet.", "info", 2200);
}

async function handleUserSubmit(event: SubmitEvent): Promise<void> {
  await handleFormSubmit(
    event,
    async () => {
      const formData = new FormData(refs.userForm);
      await api("/api/users", {
        method: "POST",
        body: JSON.stringify({
          name: readString(formData, "name"),
          username: readString(formData, "username"),
          password: readString(formData, "password"),
          role: readString(formData, "role")
        })
      });
      refs.userMessage.textContent = "";
      refs.userMessage.classList.add("hidden");
      refs.userMessage.classList.remove("form-message--error");
      refs.userForm.reset();
      await refreshState();
    },
    {
      pending: "Oppretter bruker …",
      success: "Brukeren er opprettet og kan logge inn.",
      errorFallback: "Kunne ikke opprette brukeren.",
      skipErrorToast: true,
      onError: (message) => {
        refs.userMessage.textContent = message;
        refs.userMessage.classList.remove("hidden");
        refs.userMessage.classList.add("form-message--error");
      }
    }
  );
}

async function handleUserTableClick(event: Event): Promise<void> {
  const target = event.target as HTMLElement;
  const action = target.dataset.action;
  const id = target.dataset.id;
  if (!action || !id) {
    return;
  }

  const user = state.users.find((item) => item.id === id);
  if (!user) {
    return;
  }

  if (action === "toggle-user") {
    try {
      await api(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify({ active: !user.active, role: user.role }) });
      await refreshState();
      showToast(user.active ? "Brukeren er deaktivert." : "Brukeren er aktivert.", "success");
    } catch (error) {
      showToast(getErrorMessage(error, "Kunne ikke oppdatere brukeren."), "error");
    }
    return;
  }

  if (action === "toggle-role") {
    try {
      await api(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify({ active: user.active, role: user.role === "admin" ? "staff" : "admin" }) });
      await refreshState();
      showToast("Rollen er oppdatert.", "success");
    } catch (error) {
      showToast(getErrorMessage(error, "Kunne ikke endre rollen."), "error");
    }
    return;
  }

  if (action === "reset-user-password") {
    const password = window.prompt(`Nytt midlertidig passord for ${user.name}`);
    if (!password) {
      return;
    }
    try {
      await api(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify({ active: user.active, role: user.role, password }) });
      refs.userMessage.textContent = "";
      refs.userMessage.classList.add("hidden");
      await refreshState();
      showToast(`Nytt passord er satt for ${user.name}.`, "success");
    } catch (error) {
      showToast(getErrorMessage(error, "Kunne ikke oppdatere passordet."), "error");
    }
  }
}

function handleExportSubmit(event: SubmitEvent): void {
  event.preventDefault();
  const formData = new FormData(refs.exportForm);
  const startDate = readString(formData, "startDate");
  const endDate = readString(formData, "endDate");
  const exportType = readString(formData, "exportType");
  const filename = readString(formData, "filename") || "bilhandel-rapport";

  if (!startDate || !endDate || startDate > endDate) {
    refs.exportMessage.textContent = "Velg et gyldig datointervall.";
    refs.exportMessage.classList.remove("hidden");
    refs.exportMessage.classList.add("form-message--error");
    showToast("Velg et gyldig datointervall.", "error");
    return;
  }

  const rows = buildExportRows(startDate, endDate, exportType);
  if (rows.length === 1) {
    refs.exportMessage.textContent = "Ingen data i valgt periode.";
    refs.exportMessage.classList.remove("hidden");
    refs.exportMessage.classList.add("form-message--error");
    showToast("Ingen data i valgt periode.", "info");
    return;
  }

  downloadCsv(`${filename}-${startDate}-til-${endDate}.csv`, rows);
  refs.exportMessage.textContent = "CSV-filen er lastet ned. Du kan åpne den i Excel.";
  refs.exportMessage.classList.remove("hidden");
  refs.exportMessage.classList.remove("form-message--error");
  refs.exportMessage.classList.add("form-message--success");
  showToast("Eksporten er klar (CSV lastet ned).", "success");
}

async function handleVehicleListClick(event: Event): Promise<void> {
  const target = event.target as HTMLElement;
  const actionElement = target.closest<HTMLElement>("[data-action][data-id]");
  const action = actionElement?.dataset.action;
  const id = actionElement?.dataset.id;
  if (!action || !id) {
    return;
  }

  if (action === "edit-vehicle") {
    const vehicle = state.vehicles.find((item) => item.id === id);
    if (vehicle) {
      populateVehicleForm(vehicle);
    }
    return;
  }

  if (action === "delete-vehicle" && window.confirm("Slette bilen og alle tilhørende kostnader og dokumenter?")) {
    try {
      await api(`/api/vehicles/${id}`, { method: "DELETE" });
      if (currentVehicleId === id) {
        currentVehicleId = null;
        currentPage = "vehicles";
        renderCurrentPage(true);
      }
      await refreshState();
      showToast("Bilen og tilhørende data er slettet.", "success");
    } catch (error) {
      showToast(getErrorMessage(error, "Kunne ikke slette bilen."), "error");
    }
    return;
  }

  if (action === "delete-document" && window.confirm("Slette dokumentet?")) {
    try {
      await api(`/api/documents/${id}`, { method: "DELETE" });
      await refreshState();
      showToast("Dokumentet er slettet.", "success");
    } catch (error) {
      showToast(getErrorMessage(error, "Kunne ikke slette dokumentet."), "error");
    }
  }
}

async function handleExpenseTableClick(event: Event): Promise<void> {
  const target = event.target as HTMLElement;
  const action = target.dataset.action;
  const id = target.dataset.id;
  if (!action || !id) {
    return;
  }

  if (action === "edit-expense") {
    const expense = state.expenses.find((item) => item.id === id);
    if (expense) {
      populateExpenseForm(expense);
    }
    return;
  }

  if (action === "delete-expense" && window.confirm("Slette kostnaden?")) {
    try {
      await api(`/api/expenses/${id}`, { method: "DELETE" });
      await refreshState();
      showToast("Kostnaden er slettet.", "success");
    } catch (error) {
      showToast(getErrorMessage(error, "Kunne ikke slette kostnaden."), "error");
    }
    return;
  }

  if (action === "sync-expense") {
    try {
      await api(`/api/fiken/sync/${id}`, { method: "POST" });
      await refreshState();
      showToast("Kostnaden er synket til Fiken.", "success");
    } catch (error) {
      showToast(getErrorMessage(error, "Kunne ikke synke kostnaden."), "error");
    }
    return;
  }

  if (action === "retry-expense-sync") {
    try {
      await api(`/api/fiken/sync/${id}`, { method: "POST" });
      await refreshState();
      showToast("Ny synk ble utført.", "success");
    } catch (error) {
      showToast(getErrorMessage(error, "Kunne ikke retrye synk."), "error");
    }
  }
}

function render(): void {
  const loggedIn = Boolean(state.currentUser);
  refs.loginView.classList.toggle("hidden", loggedIn);
  refs.appView.classList.toggle("hidden", !loggedIn);

  if (!state.currentUser) {
    return;
  }

  refs.currentUserName.textContent = state.currentUser.name;
  refs.currentUserRole.textContent = roleLabel(state.currentUser.role);
  refs.userAdminPanel.classList.toggle("hidden", state.currentUser.role !== "superuser");

  try {
    renderCurrentPage();
    renderVehicleDetail();
    renderTopbarContext();
  } catch (error) {
    console.error("[Bilportal] Kunne ikke vise aktiv side eller bilside:", error);
    showToast("Kunne ikke vise siden riktig. Prøv å laste på nytt (Cmd+R / Ctrl+R).", "error");
  }

  runRenderStep("renderDefaults", renderDefaults);
  runRenderStep("renderVehicleOwnerOptions", renderVehicleOwnerOptions);
  runRenderStep("renderExpenseVehicleOptions", renderExpenseVehicleOptions);
  runRenderStep("renderSaleVehicleOptions", renderSaleVehicleOptions);
  runRenderStep("renderDocumentVehicleOptions", renderDocumentVehicleOptions);
  runRenderStep("renderMetrics", renderMetrics);
  runRenderStep("renderVehicles", renderVehicles);
  runRenderStep("renderDashboardVehicles", renderDashboardVehicles);
  runRenderStep("renderExpenses", renderExpenses);
  runRenderStep("renderUsers", renderUsers);
  runRenderStep("renderReports", renderReports);
  runRenderStep("renderTools", renderTools);
  runRenderStep("renderIntegrationStatus", renderIntegrationStatus);
}

function runRenderStep(label: string, fn: () => void): void {
  try {
    fn();
  } catch (error) {
    console.error(`[Bilportal] ${label} feilet:`, error);
  }
}

function handlePortalNavClick(event: Event): void {
  const target = event.target as HTMLElement;
  const page = target.closest<HTMLElement>("[data-page]")?.dataset.page;
  if (!page || page === "vehicleDetail") {
    return;
  }
  navigateToPage(page);
}

function handlePopState(): void {
  currentPage = pageFromPath(window.location.pathname);
  currentVehicleId = vehicleIdFromPath(window.location.pathname);
  render();
}

function renderCurrentPage(updateHistory = true): void {
  if (currentPage === "vehicleDetail") {
    const effectiveVehicleId = currentVehicleId || vehicleIdFromPath(window.location.pathname);
    if (!effectiveVehicleId) {
      currentPage = "vehicles";
      currentVehicleId = null;
    } else {
      currentVehicleId = effectiveVehicleId;
    }
  }

  if (updateHistory) {
    const nextPath =
      currentPage === "vehicleDetail" && currentVehicleId
        ? `/biler/${currentVehicleId}`
        : pagePaths[currentPage] || "/";
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, "", nextPath);
    }
  }

  const activePageId = portalPageDomId(currentPage);
  document.querySelectorAll<HTMLElement>(".portal-page").forEach((element) => {
    element.classList.toggle("hidden", element.id !== activePageId);
  });

  refs.portalNav.querySelectorAll<HTMLElement>(".nav-link").forEach((element) => {
    const isActiveVehicles = currentPage === "vehicleDetail" && element.dataset.page === "vehicles";
    element.classList.toggle("is-active", element.dataset.page === currentPage || isActiveVehicles);
  });
}

function navigateToPage(page: string): void {
  if (!(page in pagePaths)) {
    return;
  }
  currentPage = page;
  if (page !== "vehicleDetail") {
    currentVehicleId = null;
  }
  render();
}

function topbarTitleForPage(page: string): string {
  const map: Record<string, string> = {
    dashboard: "Driftsoversikt",
    vehicles: "Biler",
    vehicleDetail: "Bilside",
    expenses: "Kostnader",
    reports: "Rapporter",
    documents: "Dokumenter",
    users: "Brukere",
    settings: "Innstillinger"
  };
  return map[page] || "Driftsoversikt";
}

function renderTopbarContext(): void {
  if (!state.currentUser) {
    return;
  }
  const topbarVehicleId = currentPage === "vehicleDetail" ? currentVehicleId || vehicleIdFromPath(window.location.pathname) : null;
  if (currentPage === "vehicleDetail" && topbarVehicleId) {
    const vehicle = state.vehicles.find((item) => item.id === topbarVehicleId);
    if (vehicle) {
      refs.topbarEyebrow.textContent = "Aktiv bil";
      refs.topbarMainTitle.textContent = vehicle.title;
      refs.topbarContext.textContent = `Reg.nr ${vehicle.plate} · ${vehicle.status}`;
      refs.topbarContext.classList.remove("hidden");
      document.title = `${vehicle.title} (${vehicle.plate}) · Bilhandel Portal`;
      return;
    }
    refs.topbarEyebrow.textContent = "Bilhandel Portal";
    refs.topbarMainTitle.textContent = "Fant ikke bil";
    refs.topbarContext.textContent = `Denne bilen finnes ikke (ID: ${topbarVehicleId}).`;
    refs.topbarContext.classList.remove("hidden");
    document.title = "Bilhandel Portal";
    return;
  }
  refs.topbarEyebrow.textContent = "Bilhandel Portal";
  refs.topbarMainTitle.textContent = topbarTitleForPage(currentPage);
  refs.topbarContext.textContent = "";
  refs.topbarContext.classList.add("hidden");
  document.title = "Bilhandel Portal";
}

function renderDefaults(): void {
  refs.filterVehicleStatus.value = refs.filterVehicleStatus.value || "all";
  refs.filterVehicleOwner.value = refs.filterVehicleOwner.value || "all";
  refs.filterExpenseScope.value = refs.filterExpenseScope.value || "all";
  refs.filterExpensePeriod.value = refs.filterExpensePeriod.value || "all";
  refs.expenseDate.value = refs.expenseDate.value || isoDateToday();
  refs.saleDate.value = refs.saleDate.value || isoDateToday();
  refs.detailExpenseDate.value = refs.detailExpenseDate.value || isoDateToday();
  refs.detailSaleDate.value = refs.detailSaleDate.value || isoDateToday();
  refs.exportStart.value = refs.exportStart.value || startOfMonth();
  refs.exportEnd.value = refs.exportEnd.value || isoDateToday();
}

function renderVehicleOwnerOptions(): void {
  const users = activeUsers();
  const selectedVehicleOwner = refs.vehicleOwner.value;
  const selectedFilterOwner = refs.filterVehicleOwner.value;
  const options = users.map((user) => `<option value="${user.id}">${escapeHtml(user.name)} (${roleLabel(user.role)})</option>`).join("");
  refs.vehicleOwner.innerHTML = options || '<option value="">Ingen aktive brukere</option>';
  refs.filterVehicleOwner.innerHTML = `<option value="all">Alle</option>${options || '<option value="">—</option>'}`;
  if (users.length) {
    const preferred = users.some((u) => u.id === selectedVehicleOwner) ? selectedVehicleOwner : users[0].id;
    refs.vehicleOwner.value = preferred;
  } else {
    refs.vehicleOwner.value = "";
  }
  refs.filterVehicleOwner.value = selectedFilterOwner && selectedFilterOwner !== "" ? selectedFilterOwner : "all";
}

function renderExpenseVehicleOptions(): void {
  const needsVehicle = refs.expenseScope.value === "vehicle";
  refs.expenseVehicle.disabled = !needsVehicle;
  if (!needsVehicle) {
    refs.expenseVehicle.innerHTML = '<option value="">Ikke relevant for fast utgift</option>';
    return;
  }
  refs.expenseVehicle.innerHTML = activeVehicles().map((vehicle) => `<option value="${vehicle.id}">${escapeHtml(vehicle.title)} (${escapeHtml(vehicle.plate)})</option>`).join("") || '<option value="">Ingen aktive biler</option>';
}

function renderSaleVehicleOptions(): void {
  const options = activeVehicles().map((vehicle) => `<option value="${vehicle.id}">${escapeHtml(vehicle.title)} (${escapeHtml(vehicle.plate)})</option>`).join("");
  refs.saleVehicle.innerHTML = options || '<option value="">Ingen biler klare for salg</option>';
  refs.saleVehicle.disabled = !options;
}

function renderDocumentVehicleOptions(): void {
  refs.documentVehicle.innerHTML = state.vehicles.map((vehicle) => `<option value="${vehicle.id}">${escapeHtml(vehicle.title)} (${escapeHtml(vehicle.plate)})</option>`).join("");
}

function renderMetrics(): void {
  const active = activeVehicles();
  const invested = active.reduce((sum, vehicle) => sum + vehicle.purchasePrice + vehicleExpenseTotal(vehicle.id), 0);
  const fixedCosts = state.expenses.filter((expense) => expense.scope !== "vehicle").reduce((sum, expense) => sum + expense.amount, 0);
  const realizedProfit = state.vehicles.filter((vehicle) => vehicle.status === "Solgt").reduce((sum, vehicle) => sum + vehicleProfit(vehicle), 0);
  refs.metricActiveVehicles.textContent = String(active.length);
  refs.metricInvested.textContent = formatCurrency(invested);
  refs.metricFixedCosts.textContent = formatCurrency(fixedCosts);
  refs.metricRealizedProfit.textContent = formatCurrency(realizedProfit);
  refs.metricRealizedProfit.className = realizedProfit >= 0 ? "type-income" : "type-expense";
}

function renderVehicles(): void {
  const vehicles = filteredVehicles();
  refs.vehicleDebug.textContent =
    state.vehicles.length === 0
      ? "Ingen biler registrert ennå."
      : `Viser ${vehicles.length} av ${state.vehicles.length} bil(er) ut fra filter og søk.`;
  if (!vehicles.length) {
    refs.vehicleList.innerHTML = '<p class="empty-state">Ingen biler matcher filteret.</p>';
    return;
  }

  try {
    refs.vehicleList.innerHTML = buildVehicleCards(vehicles);
  } catch (error) {
    refs.vehicleDebug.textContent += ` Kunne ikke vise alle felt. Enkel visning brukes. (${getErrorMessage(error, "ukjent feil")})`;
    refs.vehicleList.innerHTML = buildSimpleVehicleCards(vehicles);
  }
}

function renderDashboardVehicles(): void {
  if (!state.vehicles.length) {
    refs.dashboardVehicleList.innerHTML = '<p class="empty-state">Ingen biler registrert ennå.</p>';
    return;
  }

  try {
    refs.dashboardVehicleList.innerHTML = buildVehicleCards(state.vehicles.slice(0, 6));
  } catch {
    refs.dashboardVehicleList.innerHTML = buildSimpleVehicleCards(state.vehicles.slice(0, 6));
  }
}

function buildVehicleCards(vehicles: Vehicle[]): string {
  return vehicles.map((vehicle) => {
    const canManage = canManageVehicle(vehicle);

    return `
      <article class="vehicle-card">
        <div class="vehicle-card-header">
          <div>
            <h3>${escapeHtml(vehicle.title)}</h3>
            <p>${escapeHtml(vehicle.plate)}</p>
          </div>
          <div class="action-stack">
            <div class="inline-actions">
              <a class="mini-button-link" href="/biler/${encodeURIComponent(vehicle.id)}">Åpne bilside</a>
              <a class="mini-button-link" href="/biler/${encodeURIComponent(vehicle.id)}" target="_blank" rel="noreferrer">Åpne i ny fane</a>
              ${canManage ? `<button class="mini-button" data-action="edit-vehicle" data-id="${vehicle.id}" type="button">Rediger</button><button class="mini-button mini-button--danger" data-action="delete-vehicle" data-id="${vehicle.id}" type="button">Slett</button>` : ""}
            </div>
          </div>
        </div>
      </article>
    `;
  }).join("");
}

function buildSimpleVehicleCards(vehicles: Vehicle[]): string {
  return vehicles.map((vehicle) => {
    const canManage = canManageVehicle(vehicle);

    return `
      <article class="vehicle-card">
        <h3>${escapeHtml(safeText(vehicle.title))}</h3>
        <p>Reg.nr: ${escapeHtml(safeText(vehicle.plate))}</p>
        <div class="inline-actions">
          <a class="mini-button-link" href="/biler/${encodeURIComponent(vehicle.id)}">Åpne bilside</a>
          <a class="mini-button-link" href="/biler/${encodeURIComponent(vehicle.id)}" target="_blank" rel="noreferrer">Åpne i ny fane</a>
          ${canManage ? `<button class="mini-button" data-action="edit-vehicle" data-id="${vehicle.id}" type="button">Rediger</button>` : ""}
        </div>
      </article>
    `;
  }).join("");
}

function renderVehicleDetail(): void {
  const labelWhenUnknown = "Velg bil i listen";
  if (currentPage !== "vehicleDetail") {
    refs.vehicleDetailEyebrow.textContent = "Bilside";
    refs.vehicleDetailTitle.textContent = "Biloversikt";
    refs.vehicleDetailSub.textContent = "";
    refs.vehicleDetailSub.classList.add("hidden");
    refs.breadcrumbVehicleLabel.textContent = "";
    refs.vehicleDetailContent.innerHTML = "";
    refs.detailActiveVehicleLabel.textContent = labelWhenUnknown;
    refs.detailActiveVehicleLabelDoc.textContent = labelWhenUnknown;
    refs.detailActiveVehicleLabelSale.textContent = labelWhenUnknown;
    return;
  }

  const activeVehicleId = currentVehicleId || vehicleIdFromPath(window.location.pathname);
  if (!activeVehicleId) {
    refs.vehicleDetailEyebrow.textContent = "Bilside";
    refs.vehicleDetailTitle.textContent = "Biloversikt";
    refs.vehicleDetailSub.textContent = "Velg en bil fra listen, eller åpne en bil fra kortet «Åpne bilside».";
    refs.vehicleDetailSub.classList.remove("hidden");
    refs.breadcrumbVehicleLabel.textContent = "";
    refs.vehicleDetailContent.innerHTML = "";
    refs.detailActiveVehicleLabel.textContent = labelWhenUnknown;
    refs.detailActiveVehicleLabelDoc.textContent = labelWhenUnknown;
    refs.detailActiveVehicleLabelSale.textContent = labelWhenUnknown;
    return;
  }

  if (currentVehicleId !== activeVehicleId) {
    currentVehicleId = activeVehicleId;
  }

  const vehicle = state.vehicles.find((item) => item.id === activeVehicleId);
  if (!vehicle) {
    refs.vehicleDetailEyebrow.textContent = "Bilside";
    refs.vehicleDetailTitle.textContent = "Fant ikke bil";
    refs.vehicleDetailSub.textContent = `Ingen bil med denne ID-en i databasen: ${escapeHtml(activeVehicleId)}`;
    refs.vehicleDetailSub.classList.remove("hidden");
    refs.breadcrumbVehicleLabel.textContent = `ID: ${escapeHtml(activeVehicleId)}`;
    refs.vehicleDetailContent.innerHTML =
      '<p class="empty-state">Bilen finnes ikke (slettet eller feil lenke). Gå tilbake til biler og velg på nytt.</p>';
    const missingLabel = `Ukjent bil (${activeVehicleId})`;
    refs.detailActiveVehicleLabel.textContent = missingLabel;
    refs.detailActiveVehicleLabelDoc.textContent = missingLabel;
    refs.detailActiveVehicleLabelSale.textContent = missingLabel;
    return;
  }

  const owner = state.users.find((user) => user.id === vehicle.assignedUserId);
  const expenses = state.expenses.filter((item) => item.vehicleId === vehicle.id);
  const documents = state.documents.filter((item) => item.vehicleId === vehicle.id);
  const tasks = state.tasks.filter((item) => item.vehicleId === vehicle.id);
  const totalExpenses = vehicleExpenseTotal(vehicle.id);
  const totalCost = vehicle.purchasePrice + totalExpenses;
  const value = vehicle.salePrice ?? vehicle.askingPrice;
  const margin = vehicle.status === "Solgt" ? vehicleProfit(vehicle) : value - totalCost;

  refs.vehicleDetailEyebrow.textContent = "Du ser på";
  refs.vehicleDetailTitle.textContent = vehicle.title;
  refs.vehicleDetailSub.textContent = `Reg.nr ${vehicle.plate} · ${vehicle.status} · Ansvarlig: ${owner?.name || "—"}`;
  refs.vehicleDetailSub.classList.remove("hidden");
  refs.breadcrumbVehicleLabel.textContent = `${vehicle.title} · ${vehicle.plate}`;
  const activeLabel = `${vehicle.title} (${vehicle.plate})`;
  refs.detailActiveVehicleLabel.textContent = activeLabel;
  refs.detailActiveVehicleLabelDoc.textContent = activeLabel;
  refs.detailActiveVehicleLabelSale.textContent = activeLabel;
  refs.vehicleDetailContent.innerHTML = `
    <div class="detail-grid">
      <article class="detail-card">
        <h3>Nøkkeltall</h3>
        <p>Status: ${escapeHtml(vehicle.status)}</p>
        <p>Ansvarlig: ${escapeHtml(owner?.name || "Ikke valgt")}</p>
        <p>Innkjøpsdato: ${formatDate(vehicle.purchaseDate)}</p>
        <p>Lagerdager: ${stockDays(vehicle)}</p>
        <p>Total kostpris: ${formatCurrency(totalCost)}</p>
        <p class="${margin >= 0 ? "type-income" : "type-expense"}">Margin: ${formatCurrency(margin)}</p>
      </article>
      <article class="detail-card">
        <h3>Salg og prisvurdering</h3>
        <p>Innkjøp: ${formatCurrency(vehicle.purchasePrice)}</p>
        <p>Kostnader: ${formatCurrency(totalExpenses)}</p>
        <p>${vehicle.status === "Solgt" ? "Salgspris" : "Målpris"}: ${formatCurrency(value)}</p>
        <p>Ønsket margin: ${formatCurrency(vehicle.desiredMargin || 0)}</p>
        <p>Laveste akseptable pris: ${formatCurrency(vehicle.minAcceptPrice || 0)}</p>
        <p>Kjøper: ${escapeHtml(vehicle.buyerName || "-")}</p>
        <p>Notat: ${escapeHtml(vehicle.saleNotes || vehicle.notes || "-")}</p>
      </article>
    </div>
    <section class="detail-section">
      <h3>Oppgaver og frister</h3>
      <form id="detail-task-form" class="form-grid">
        <label>
          Oppgave
          <input name="title" type="text" placeholder="EU-kontroll, verksted, vask ..." required />
        </label>
        <label>
          Frist
          <input name="dueDate" type="date" value="${isoDateToday()}" required />
        </label>
        <label class="full-width">
          Notat
          <textarea name="notes" rows="2" placeholder="Detaljer om oppgaven"></textarea>
        </label>
        <button class="primary-button" type="submit">Legg til oppgave</button>
      </form>
      <div class="document-box">
        ${tasks.length
          ? tasks
            .map((task) => `<div class="document-row"><div><strong>${escapeHtml(task.title)}</strong><p>Frist: ${formatDate(task.dueDate)}${task.notes ? ` · ${escapeHtml(task.notes)}` : ""}</p></div><div class="inline-actions"><button class="mini-button" data-task-action="toggle" data-task-id="${task.id}" type="button">${task.status === "done" ? "Åpne igjen" : "Fullfør"}</button><button class="mini-button mini-button--danger" data-task-action="delete" data-task-id="${task.id}" type="button">Slett</button></div></div>`)
            .join("")
          : '<p class="empty-state">Ingen oppgaver registrert for denne bilen.</p>'}
      </div>
    </section>
    <section class="detail-section">
      <h3>Dokumenter</h3>
      ${documents.length ? documents.map((document) => `<div class="document-row"><div><a href="${escapeHtml(storedFileHref(document.storedName))}" target="_blank" rel="noreferrer">${escapeHtml(document.label)}</a><p>${escapeHtml(document.notes || document.originalName)}</p></div></div>`).join("") : '<p class="empty-state">Ingen dokumenter registrert.</p>'}
    </section>
    <section class="detail-section">
      <h3>Kostnadshistorikk</h3>
      ${expenses.length ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Dato</th>
                <th>Kategori</th>
                <th>Beløp</th>
                <th>Beskrivelse</th>
              </tr>
            </thead>
            <tbody>
              ${expenses.map((expense) => `<tr><td>${formatDate(expense.date)}</td><td>${escapeHtml(expense.category)}</td><td>${formatCurrency(expense.amount)}</td><td>${escapeHtml(expense.description || "-")}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      ` : '<p class="empty-state">Ingen kostnader registrert for denne bilen.</p>'}
    </section>
  `;
}

function renderExpenses(): void {
  try {
    const expenses = filteredExpenses();
    if (!expenses.length) {
      refs.expensesTable.innerHTML = '<tr><td colspan="9" class="empty-state">Ingen kostnader matcher filteret.</td></tr>';
      return;
    }

    refs.expensesTable.innerHTML = expenses.map((expense) => {
      const vehicle = expense.vehicleId ? state.vehicles.find((item) => item.id === expense.vehicleId) : undefined;
      const user = state.users.find((item) => item.id === expense.createdByUserId);
      const canManage = canManageExpense(expense);
      const expenseId = safeText(expense.id);
      const recurring = safeText(expense.recurring);
      const category = safeText(expense.category);
      const syncStatus = safeText(expense.syncStatus);
      const amount = Number.isFinite(expense.amount) ? expense.amount : 0;
      return `
        <tr>
          <td>${formatDate(safeText(expense.date))}</td>
          <td>${expenseScopeLabel(expense.scope)}</td>
          <td>${escapeHtml(vehicle ? `${vehicle.title} (${vehicle.plate})` : "-")}</td>
          <td>${escapeHtml(category)}${recurring && recurring !== "Nei" ? ` · ${escapeHtml(recurring)}` : ""}</td>
          <td class="type-expense">${formatCurrency(amount)}</td>
          <td>${escapeHtml(user?.name || "Ukjent")}</td>
          <td>${expense.receiptStoredName ? `<a class="mini-button-link" href="${escapeHtml(storedFileHref(expense.receiptStoredName))}" target="_blank" rel="noreferrer">${escapeHtml(expense.receiptOriginalName || "Åpne")}</a>` : "-"}</td>
          <td>${renderExpenseSyncState(expense)}</td>
          <td>${canManage ? `<div class="inline-actions"><button class="mini-button" data-action="edit-expense" data-id="${expenseId}" type="button">Rediger</button><button class="mini-button mini-button--danger" data-action="delete-expense" data-id="${expenseId}" type="button">Slett</button><button class="mini-button" data-action="${syncStatus === "failed" ? "retry-expense-sync" : "sync-expense"}" data-id="${expenseId}" type="button">${syncStatus === "failed" ? "Prøv igjen" : "Synk nå"}</button></div>` : ""}</td>
        </tr>
      `;
    }).join("");
  } catch (error) {
    console.error("[Bilportal] renderExpenses feilet:", error);
    refs.expensesTable.innerHTML = '<tr><td colspan="9" class="empty-state">Kunne ikke vise kostnader. Prøv å laste siden på nytt.</td></tr>';
  }
}

function renderUsers(): void {
  if (state.currentUser?.role !== "superuser") {
    refs.usersTable.innerHTML = "";
    return;
  }

  refs.usersTable.innerHTML = state.users.map((user) => `
    <tr>
      <td>${escapeHtml(user.name)}</td>
      <td>${escapeHtml(user.username)}</td>
      <td>${roleLabel(user.role)}</td>
      <td>${user.active ? "Aktiv" : "Inaktiv"}</td>
      <td>
        ${user.role !== "superuser" ? `
          <div class="inline-actions">
            <button class="mini-button" data-action="toggle-role" data-id="${user.id}" type="button">${user.role === "admin" ? "Gjør til medarbeider" : "Gjør til admin"}</button>
            <button class="mini-button" data-action="reset-user-password" data-id="${user.id}" type="button">Nytt passord</button>
            <button class="mini-button mini-button--danger" data-action="toggle-user" data-id="${user.id}" type="button">${user.active ? "Deaktiver" : "Aktiver"}</button>
          </div>
        ` : ""}
      </td>
    </tr>
  `).join("");
}

function renderReports(): void {
  const months = lastSixMonths();
  const monthlyHtml = months.map((month) => {
    const start = `${month}-01`;
    const end = monthEnd(month);
    const expenses = state.expenses.filter((item) => item.date >= start && item.date <= end);
    const vehicleCosts = expenses.filter((item) => item.scope === "vehicle").reduce((sum, item) => sum + item.amount, 0);
    const fixedCosts = expenses.filter((item) => item.scope === "fixed").reduce((sum, item) => sum + item.amount, 0);
    const sales = state.vehicles.filter((item) => item.saleDate && item.saleDate >= start && item.saleDate <= end);
    const salesTotal = sales.reduce((sum, item) => sum + (item.salePrice || 0), 0);
    const realized = sales.reduce((sum, item) => sum + vehicleProfit(item), 0);
    return `
      <article class="report-card">
        <strong>${formatMonth(month)}</strong>
        <p>Salg: ${formatCurrency(salesTotal)}</p>
        <p>Bilkostnader: ${formatCurrency(vehicleCosts)}</p>
        <p>Faste kostnader: ${formatCurrency(fixedCosts)}</p>
        <p class="${realized >= 0 ? "type-income" : "type-expense"}">Resultat: ${formatCurrency(realized)}</p>
      </article>
    `;
  }).join("");
  refs.dashboardMonthlyReport.innerHTML = monthlyHtml;
  refs.reportsMonthlyReport.innerHTML = monthlyHtml;

  refs.vehicleReportTable.innerHTML = state.vehicles
    .slice()
    .sort((left, right) => vehicleProfit(right) - vehicleProfit(left))
    .map((vehicle) => {
      const totalCost = vehicle.purchasePrice + vehicleExpenseTotal(vehicle.id);
      const value = vehicle.salePrice ?? vehicle.askingPrice;
      const margin = vehicle.status === "Solgt" ? vehicleProfit(vehicle) : value - totalCost;
      return `
        <tr>
          <td>${escapeHtml(vehicle.title)} (${escapeHtml(vehicle.plate)})</td>
          <td>${escapeHtml(vehicle.status)}</td>
          <td>${formatCurrency(totalCost)}</td>
          <td>${formatCurrency(value)}</td>
          <td class="${margin >= 0 ? "type-income" : "type-expense"}">${formatCurrency(margin)}</td>
          <td>${stockDays(vehicle)}</td>
        </tr>
      `;
    })
    .join("");
}

function renderTools(): void {
  const tips = [
    ["Dokumenter per bil", "Lagre kjøpekontrakt, servicehistorikk, bilder, annonser og vognkort på hver bil."],
    ["Oppgaver og frister", "Følg klargjøring, EU-kontroll, verksted, rengjøring og publisering av annonse."],
    ["Prisvurdering", "Noter ønsket margin, markedspris og laveste akseptable salgspris."],
    ["Lagerdager", "Se hvor lenge bilen har stått og hvor mye kapital den binder over tid."]
  ];
  refs.toolsList.innerHTML = tips.map(([title, copy]) => `<article class="tip-card"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(copy)}</p></article>`).join("");
}

function populateVehicleForm(vehicle: Vehicle): void {
  refs.vehicleFormTitle.textContent = "Rediger bil";
  refs.vehicleId.value = vehicle.id;
  setField(refs.vehicleForm, "title", vehicle.title);
  setField(refs.vehicleForm, "plate", vehicle.plate);
  setField(refs.vehicleForm, "vin", vehicle.vin);
  setField(refs.vehicleForm, "purchaseDate", vehicle.purchaseDate);
  setField(refs.vehicleForm, "purchasePrice", String(vehicle.purchasePrice));
  setField(refs.vehicleForm, "askingPrice", String(vehicle.askingPrice || ""));
  setField(refs.vehicleForm, "desiredMargin", String(vehicle.desiredMargin || ""));
  setField(refs.vehicleForm, "minAcceptPrice", String(vehicle.minAcceptPrice || ""));
  refs.vehicleStatus.value = vehicle.status;
  refs.vehicleOwner.value = vehicle.assignedUserId;
  setField(refs.vehicleForm, "notes", vehicle.notes);
  showToast(`Klargjør redigering: ${vehicle.title} (${vehicle.plate}).`, "info");
}

function resetVehicleForm(): void {
  refs.vehicleForm.reset();
  refs.vehicleId.value = "";
  refs.vehicleFormTitle.textContent = "Legg til bil";
  refs.vehicleStatus.value = "Klargjøres";
  setField(refs.vehicleForm, "desiredMargin", "");
  setField(refs.vehicleForm, "minAcceptPrice", "");
}

function populateExpenseForm(expense: Expense): void {
  refs.expenseFormTitle.textContent = "Rediger kostnad";
  refs.expenseId.value = expense.id;
  refs.expenseScope.value = expense.scope;
  renderExpenseVehicleOptions();
  refs.expenseVehicle.value = expense.vehicleId || "";
  setField(refs.expenseForm, "category", expense.category);
  setField(refs.expenseForm, "amount", String(expense.amount));
  setField(refs.expenseForm, "date", expense.date);
  setField(refs.expenseForm, "description", expense.description);
  setField(refs.expenseForm, "recurring", expense.recurring);
  setField(refs.expenseForm, "vendorName", expense.vendorName);
  setField(refs.expenseForm, "voucherType", expense.voucherType || "receipt");
  setField(refs.expenseForm, "vatCode", expense.vatCode || "high");
  setField(refs.expenseForm, "ledgerAccount", expense.ledgerAccount);
  setField(refs.expenseForm, "paymentMethod", expense.paymentMethod || "bank");
  showToast(`Klargjør redigering: ${expense.category}.`, "info");
}

function resetExpenseForm(): void {
  refs.expenseForm.reset();
  refs.expenseId.value = "";
  refs.expenseFormTitle.textContent = "Før bilkostnad eller fast utgift";
  refs.expenseScope.value = "vehicle";
  renderExpenseVehicleOptions();
  refs.expenseDate.value = isoDateToday();
  setField(refs.expenseForm, "voucherType", "receipt");
  setField(refs.expenseForm, "vatCode", "high");
  setField(refs.expenseForm, "paymentMethod", "bank");
}

function buildExportRows(startDate: string, endDate: string, exportType: string): string[][] {
  const rows: string[][] = [["Dato", "Posttype", "Bil", "Registrering", "Kategori", "Belop", "Ansvarlig", "Beskrivelse"]];
  if (exportType === "all" || exportType === "vehicles" || exportType === "fixed") {
    state.expenses
      .filter((expense) => expense.date >= startDate && expense.date <= endDate)
      .filter((expense) => exportType === "all" || (exportType === "vehicles" ? expense.scope === "vehicle" : expense.scope === "fixed"))
      .forEach((expense) => {
        const vehicle = expense.vehicleId ? state.vehicles.find((item) => item.id === expense.vehicleId) : undefined;
        const user = state.users.find((item) => item.id === expense.createdByUserId);
        rows.push([expense.date, expenseScopeLabel(expense.scope), vehicle?.title || "", vehicle?.plate || "", expense.category, String(expense.amount), user?.name || "", expense.description]);
      });
  }
  if (exportType === "all" || exportType === "sales") {
    state.vehicles.filter((vehicle) => vehicle.saleDate && vehicle.saleDate >= startDate && vehicle.saleDate <= endDate).forEach((vehicle) => {
      const user = state.users.find((item) => item.id === vehicle.assignedUserId);
      rows.push([vehicle.saleDate || "", "Salg", vehicle.title, vehicle.plate, "Salgspris", String(vehicle.salePrice || 0), user?.name || "", vehicle.buyerName || vehicle.saleNotes || ""]);
    });
  }
  return rows;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, "\"\"")}"`).join(";")).join("\n");
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function activeUsers(): UserAccount[] {
  return state.users.filter((user) => user.active);
}

function activeVehicles(): Vehicle[] {
  return state.vehicles.filter((vehicle) => vehicle.status !== "Solgt");
}

function filteredVehicles(): Vehicle[] {
  const status = refs.filterVehicleStatus.value || "all";
  const owner = refs.filterVehicleOwner.value || "all";
  const search = refs.filterVehicleSearch.value.trim().toLowerCase();
  return state.vehicles.filter((vehicle) => {
    const matchesStatus = status === "all" || vehicle.status === status;
    const matchesOwner = owner === "all" || vehicle.assignedUserId === owner;
    const haystack = [vehicle.title, vehicle.plate, vehicle.vin].join(" ").toLowerCase();
    return matchesStatus && matchesOwner && (!search || haystack.includes(search));
  });
}

function expenseScopeLabel(scope: ExpenseScope): string {
  if (scope === "vehicle") {
    return "Bilkostnad";
  }
  if (scope === "fixed") {
    return "Fast utgift";
  }
  if (scope === "operations") {
    return "Drift/verksted";
  }
  if (scope === "marketing") {
    return "Markedsføring/annonse";
  }
  return "Administrasjon";
}

function renderExpenseSyncState(expense: Expense): string {
  if (expense.syncStatus === "synced") {
    const syncedAt = expense.syncedAt ? formatDate(expense.syncedAt) : "ukjent dato";
    return `<span class="type-income">Synket (${syncedAt})</span>`;
  }
  if (expense.syncStatus === "pending") {
    return '<span>Venter på synk</span>';
  }
  if (expense.syncStatus === "failed") {
    return `<span class="type-expense">Feilet${expense.syncError ? `: ${escapeHtml(expense.syncError)}` : ""}</span>`;
  }
  return "<span>Ikke synket</span>";
}

function filteredExpenses(): Expense[] {
  const scope = refs.filterExpenseScope.value;
  const period = refs.filterExpensePeriod.value;
  const search = refs.filterExpenseSearch.value.trim().toLowerCase();
  const cutoff = periodStart(period);
  return state.expenses.filter((expense) => {
    if (search === "__sync_failed__") {
      const matchesScope = scope === "all" || expense.scope === scope;
      const matchesPeriod = !cutoff || safeText(expense.date) >= cutoff;
      return matchesScope && matchesPeriod && expense.syncStatus === "failed";
    }
    const vehicle = expense.vehicleId ? state.vehicles.find((item) => item.id === expense.vehicleId) : undefined;
    const haystack = [safeText(expense.category), safeText(expense.description), vehicle?.title || "", vehicle?.plate || "", safeText(expense.syncStatus), safeText(expense.syncError)].join(" ").toLowerCase();
    const matchesScope = scope === "all" || expense.scope === scope;
    const matchesPeriod = !cutoff || safeText(expense.date) >= cutoff;
    return matchesScope && matchesPeriod && (!search || haystack.includes(search));
  });
}

function vehicleExpenseTotal(vehicleId: string): number {
  return state.expenses.filter((expense) => expense.scope === "vehicle" && expense.vehicleId === vehicleId).reduce((sum, expense) => sum + expense.amount, 0);
}

function vehicleProfit(vehicle: Vehicle): number {
  return (vehicle.salePrice || 0) - vehicle.purchasePrice - vehicleExpenseTotal(vehicle.id);
}

function stockDays(vehicle: Vehicle): number {
  const start = new Date(vehicle.purchaseDate).getTime();
  const end = new Date(vehicle.saleDate || isoDateToday()).getTime();
  return Math.max(0, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));
}

function canManageVehicle(vehicle: Vehicle): boolean {
  if (!state.currentUser) {
    return false;
  }
  return state.currentUser.role === "superuser" || state.currentUser.role === "admin" || vehicle.assignedUserId === state.currentUser.id;
}

function canManageExpense(expense: Expense): boolean {
  if (!state.currentUser) {
    return false;
  }
  if (state.currentUser.role === "superuser" || state.currentUser.role === "admin") {
    return true;
  }
  if (expense.createdByUserId === state.currentUser.id) {
    return true;
  }
  const vehicle = expense.vehicleId ? state.vehicles.find((item) => item.id === expense.vehicleId) : undefined;
  return Boolean(vehicle && vehicle.assignedUserId === state.currentUser.id);
}

async function api<T = void>(url: string, init?: RequestInit, json = true): Promise<T> {
  const headers: HeadersInit = json ? { "Content-Type": "application/json" } : {};
  const response = await fetch(url, { credentials: "same-origin", headers, ...init });
  const text = await response.text();
  const payload = text ? (JSON.parse(text) as { error?: string } & T) : undefined;
  if (!response.ok) {
    throw new Error(payload && "error" in payload && payload.error ? payload.error : "Noe gikk galt.");
  }
  return payload as T;
}

function getRefs(): Refs {
  return {
    loginView: requireElement("#login-view"),
    appView: requireElement("#app-view"),
    portalNav: requireElement("#portal-nav"),
    loginForm: requireElement("#login-form"),
    loginError: requireElement("#login-error"),
    currentUserName: requireElement("#current-user-name"),
    currentUserRole: requireElement("#current-user-role"),
    logoutButton: requireElement("#logout-button"),
    vehicleForm: requireElement("#vehicle-form"),
    vehicleFormTitle: requireElement("#vehicle-form-title"),
    vehicleId: requireElement("#vehicle-id"),
    vehicleStatus: requireElement("#vehicle-status"),
    vehicleOwner: requireElement("#vehicle-owner"),
    vehicleCancel: requireElement("#vehicle-cancel"),
    expenseForm: requireElement("#expense-form"),
    expenseFormTitle: requireElement("#expense-form-title"),
    expenseId: requireElement("#expense-id"),
    expenseScope: requireElement("#expense-scope"),
    expenseVehicle: requireElement("#expense-vehicle"),
    expenseDate: requireElement("#expense-date"),
    expenseCancel: requireElement("#expense-cancel"),
    detailExpenseForm: requireElement("#detail-expense-form"),
    detailExpenseDate: requireElement("#detail-expense-date"),
    saleForm: requireElement("#sale-form"),
    saleVehicle: requireElement("#sale-vehicle"),
    saleDate: requireElement("#sale-date"),
    detailSaleForm: requireElement("#detail-sale-form"),
    detailSaleDate: requireElement("#detail-sale-date"),
    documentForm: requireElement("#document-form"),
    documentVehicle: requireElement("#document-vehicle"),
    detailDocumentForm: requireElement("#detail-document-form"),
    passwordForm: requireElement("#password-form"),
    passwordMessage: requireElement("#password-message"),
    exportForm: requireElement("#export-form"),
    exportStart: requireElement("#export-start"),
    exportEnd: requireElement("#export-end"),
    exportMessage: requireElement("#export-message"),
    vehicleFilterForm: requireElement("#vehicle-filter-form"),
    filterVehicleStatus: requireElement("#filter-vehicle-status"),
    filterVehicleOwner: requireElement("#filter-vehicle-owner"),
    filterVehicleSearch: requireElement("#filter-vehicle-search"),
    expenseFilterForm: requireElement("#expense-filter-form"),
    filterExpenseScope: requireElement("#filter-expense-scope"),
    filterExpensePeriod: requireElement("#filter-expense-period"),
    filterExpenseSearch: requireElement("#filter-expense-search"),
    expenseFilterReset: requireElement("#expense-filter-reset"),
    userAdminPanel: requireElement("#user-admin-panel"),
    userForm: requireElement("#user-form"),
    userMessage: requireElement("#user-message"),
    usersTable: requireElement("#users-table"),
    vehicleList: requireElement("#vehicle-list"),
    dashboardVehicleList: requireElement("#dashboard-vehicle-list"),
    vehicleDebug: requireElement("#vehicle-debug"),
    topbarEyebrow: requireElement("#topbar-eyebrow"),
    topbarMainTitle: requireElement("#topbar-main-title"),
    topbarContext: requireElement("#topbar-context"),
    vehicleDetailEyebrow: requireElement("#vehicle-detail-eyebrow"),
    vehicleDetailTitle: requireElement("#vehicle-detail-title"),
    vehicleDetailSub: requireElement("#vehicle-detail-sub"),
    vehicleDetailContent: requireElement("#vehicle-detail-content"),
    breadcrumbVehicleLabel: requireElement("#breadcrumb-vehicle-label"),
    vehicleBreadcrumbBack: requireElement("#vehicle-breadcrumb-back"),
    detailActiveVehicleLabel: requireElement("#detail-active-vehicle-label"),
    detailActiveVehicleLabelDoc: requireElement("#detail-active-vehicle-label-doc"),
    detailActiveVehicleLabelSale: requireElement("#detail-active-vehicle-label-sale"),
    expensesTable: requireElement("#expenses-table"),
    dashboardMonthlyReport: requireElement("#dashboard-monthly-report"),
    reportsMonthlyReport: requireElement("#reports-monthly-report"),
    vehicleReportTable: requireElement("#vehicle-report-table"),
    toolsList: requireElement("#tools-list"),
    metricActiveVehicles: requireElement("#metric-active-vehicles"),
    metricInvested: requireElement("#metric-invested"),
    metricFixedCosts: requireElement("#metric-fixed-costs"),
    metricRealizedProfit: requireElement("#metric-realized-profit"),
    fikenSettingsForm: requireElement("#fiken-settings-form"),
    fikenApiBase: requireElement("#fiken-api-base"),
    fikenApiToken: requireElement("#fiken-api-token"),
    fikenMessage: requireElement("#fiken-message"),
    integrationConfigured: requireElement("#integration-configured"),
    integrationSource: requireElement("#integration-source"),
    integrationPending: requireElement("#integration-pending"),
    integrationFailed: requireElement("#integration-failed"),
    integrationSynced: requireElement("#integration-synced"),
    integrationLastSynced: requireElement("#integration-last-synced"),
    integrationOpenFailed: requireElement("#integration-open-failed")
  };
}

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Fant ikke element: ${selector}`);
  }
  return element;
}

function setField(form: HTMLFormElement, name: string, value: string): void {
  const field = form.elements.namedItem(name);
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) {
    field.value = value;
  }
}

function readString(formData: FormData, key: string): string {
  return String(formData.get(key) || "").trim();
}

function readNumber(formData: FormData, key: string): number {
  const raw = String(formData.get(key) || "").trim();
  return raw ? Number(raw) : 0;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

type ToastVariant = "success" | "error" | "info";

function showToast(message: string, variant: ToastVariant = "info", durationMs = 4400): void {
  const region = document.getElementById("toast-region");
  if (!region || !message.trim()) {
    return;
  }
  const toast = document.createElement("div");
  toast.className = `toast toast--${variant}`;
  toast.setAttribute("role", variant === "error" ? "alert" : "status");
  const icons: Record<ToastVariant, string> = { success: "✓", error: "!", info: "i" };
  const icon = document.createElement("span");
  icon.className = "toast__icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = icons[variant];
  const text = document.createElement("span");
  text.className = "toast__text";
  text.textContent = message;
  toast.append(icon, text);
  region.appendChild(toast);
  window.setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(8px)";
    toast.style.transition = "opacity 200ms ease, transform 200ms ease";
    window.setTimeout(() => toast.remove(), 220);
  }, durationMs);
}

async function runFormAction(
  form: HTMLFormElement,
  submitter: HTMLButtonElement | null,
  action: () => Promise<void>,
  messages: {
    pending: string;
    success: string;
    errorFallback?: string;
    onError?: (message: string) => void;
    skipErrorToast?: boolean;
  }
): Promise<void> {
  const btn = submitter ?? form.querySelector<HTMLButtonElement>("button[type=\"submit\"]");
  const prev = btn?.textContent ?? "";
  try {
    if (btn) {
      btn.disabled = true;
      btn.textContent = messages.pending;
    }
    form.classList.add("is-submitting");
    await action();
    if (messages.success.trim()) {
      showToast(messages.success, "success");
    }
  } catch (error) {
    const msg = getErrorMessage(error, messages.errorFallback || "Noe gikk galt.");
    if (!messages.skipErrorToast) {
      showToast(msg, "error");
    }
    messages.onError?.(msg);
  } finally {
    form.classList.remove("is-submitting");
    if (btn) {
      btn.disabled = false;
      btn.textContent = prev;
    }
  }
}

async function handleFormSubmit(
  event: SubmitEvent,
  action: () => Promise<void>,
  messages: {
    pending: string;
    success: string;
    errorFallback?: string;
    onError?: (message: string) => void;
    skipErrorToast?: boolean;
  }
): Promise<void> {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const submitter = event.submitter instanceof HTMLButtonElement ? event.submitter : form.querySelector<HTMLButtonElement>("button[type=\"submit\"]");
  await runFormAction(form, submitter, action, messages);
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("nb-NO", { style: "currency", currency: "NOK", maximumFractionDigits: 0 }).format(value);
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat("nb-NO", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function formatMonth(value: string): string {
  const date = new Date(`${value}-01`);
  if (Number.isNaN(date.getTime())) {
    return "Ukjent måned";
  }
  return new Intl.DateTimeFormat("nb-NO", { month: "long", year: "numeric" }).format(date);
}

function roleLabel(role: UserRole): string {
  if (role === "superuser") {
    return "Superbruker";
  }
  if (role === "admin") {
    return "Admin";
  }
  return "Medarbeider";
}

function isoDateToday(): string {
  return new Date().toISOString().split("T")[0];
}

function startOfMonth(): string {
  const date = new Date();
  date.setDate(1);
  return date.toISOString().split("T")[0];
}

function periodStart(period: string): string | null {
  if (period === "thisMonth") {
    return startOfMonth();
  }
  if (period === "last30") {
    const date = new Date();
    date.setDate(date.getDate() - 30);
    return date.toISOString().split("T")[0];
  }
  return null;
}

function lastSixMonths(): string[] {
  const months: string[] = [];
  const date = new Date();
  date.setDate(1);
  for (let index = 0; index < 6; index += 1) {
    months.unshift(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
    date.setMonth(date.getMonth() - 1);
  }
  return months;
}

function monthEnd(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber, 0);
  return date.toISOString().split("T")[0];
}

function normalizePathname(pathname: string): string {
  if (!pathname || pathname === "/") {
    return "/";
  }
  return pathname.replace(/\/+$/, "") || "/";
}

function pageFromPath(pathname: string): string {
  const normalized = normalizePathname(pathname);
  if (/^\/biler\/[^/]+$/.test(normalized)) {
    return "vehicleDetail";
  }
  const entry = Object.entries(pagePaths).find(([, path]) => path === normalized);
  return entry ? entry[0] : "dashboard";
}

function vehicleIdFromPath(pathname: string): string | null {
  const normalized = normalizePathname(pathname);
  const match = normalized.match(/^\/biler\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

function portalPageDomId(page: string): string {
  if (page === "vehicleDetail") {
    return "page-vehicle-detail";
  }
  return `page-${page}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function safeText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function storedFileHref(storedName: string): string {
  const value = safeText(storedName);
  if (/^https?:\/\//i.test(value)) {
    return value;
  }
  return `/uploads/${encodeURIComponent(value)}`;
}
