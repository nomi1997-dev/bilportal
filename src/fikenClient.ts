export interface FikenSettings {
  apiBase: string;
  token: string;
}

export interface FikenConnectionResult {
  ok: boolean;
  status: number;
}

export async function testFikenConnection(settings: FikenSettings): Promise<FikenConnectionResult> {
  if (!settings.apiBase || !settings.token) {
    throw new Error("Mangler Fiken apiBase eller token.");
  }
  const response = await fetch(`${settings.apiBase.replace(/\/+$/, "")}/companies`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${settings.token}`,
      Accept: "application/json"
    }
  });
  if (!response.ok) {
    throw new Error(`Fiken svarte med ${response.status}.`);
  }
  return { ok: true, status: response.status };
}

export async function postExpenseToFiken(settings: FikenSettings, payload: unknown): Promise<{ externalRef: string }> {
  if (!settings.apiBase || !settings.token) {
    throw new Error("Mangler Fiken apiBase eller token.");
  }
  const response = await fetch(`${settings.apiBase.replace(/\/+$/, "")}/general-journal-entries`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${settings.token}`,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fiken sync feilet (${response.status}): ${text || "ukjent feil"}`);
  }
  const body = (await response.json()) as { journalEntryNumber?: number; id?: string };
  return { externalRef: String(body.journalEntryNumber || body.id || "") };
}
