import { SITE_URL } from "@/lib/constants";
import { isBlankPosition, type FundingPosition, type LeadFormData, type YesNoAnswer } from "@/lib/validation";

function yesNoLabel(value: YesNoAnswer | undefined): string {
  if (value === "yes") return "Yes";
  if (value === "no") return "No";
  return "";
}

function formatUsd(value: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(value));
}

/** Rows the applicant actually filled in. "None" drops every row. */
export function filledFundingPositions(data: LeadFormData): FundingPosition[] {
  if (data.noOpenPositions || !Array.isArray(data.fundingPositions)) return [];
  return data.fundingPositions.filter(
    (position) => position && typeof position.lenderName === "string" && !isBlankPosition(position),
  );
}

/**
 * Human-readable positions for Zoho. "None" when the applicant chose no open
 * positions, blank when they left the optional section empty.
 */
export function formatFundingPositions(data: LeadFormData): string {
  if (data.noOpenPositions) return "None";
  const rows = filledFundingPositions(data);
  if (rows.length === 0) return "";
  return rows
    .map(
      (position, index) =>
        `${index + 1}. ${position.lenderName.trim()} — funded ${formatUsd(position.amountFunded)}, balance ${formatUsd(position.currentBalance)}`,
    )
    .join("\n");
}

/** Block appended to the existing Description and notes arguments. */
export function fundingProfileBlock(data: LeadFormData): string {
  const positions = formatFundingPositions(data) || "Not provided";
  const defaulted = yesNoLabel(data.previouslyDefaulted) || "Not answered";
  const homeowner = yesNoLabel(data.homeowner) || "Not answered";
  return [
    "Open business funding positions:",
    positions,
    `Previously defaulted on business funding: ${defaulted}`,
    `Homeowner: ${homeowner}`,
  ].join("\n");
}

function descriptionWithProfile(data: LeadFormData): string {
  const notes = data.notes?.trim() ?? "";
  const profile = fundingProfileBlock(data);
  return notes ? `${notes}\n\n${profile}` : profile;
}

/** Maps website lead fields to Zoho function `arguments` (named + camelCase for Deluge flexibility). */
export function buildZohoLeadArguments(data: LeadFormData): Record<string, string> {
  const description = descriptionWithProfile(data);
  const openPositions = formatFundingPositions(data);
  const previouslyDefaulted = yesNoLabel(data.previouslyDefaulted);
  const homeowner = yesNoLabel(data.homeowner);

  return {
    First_Name: data.firstName.trim(),
    Last_Name: data.lastName.trim(),
    Company: data.businessName.trim(),
    Phone: data.phone.trim(),
    Email: data.email.trim(),
    Time_in_Business: data.timeInBusiness,
    Monthly_Revenue: data.monthlyRevenue,
    Funding_Amount: data.fundingAmount,
    Use_of_Funds: data.useOfFunds,
    Description: description,
    Lead_Source: "Growth Spark Co. Website",
    Website: SITE_URL,
    Consent: data.consent ? "true" : "false",
    Open_Funding_Positions: openPositions,
    Previously_Defaulted: previouslyDefaulted,
    Homeowner: homeowner,
    firstName: data.firstName.trim(),
    lastName: data.lastName.trim(),
    businessName: data.businessName.trim(),
    phone: data.phone.trim(),
    email: data.email.trim(),
    timeInBusiness: data.timeInBusiness,
    monthlyRevenue: data.monthlyRevenue,
    fundingAmount: data.fundingAmount,
    useOfFunds: data.useOfFunds,
    notes: description,
    openFundingPositions: openPositions,
    previouslyDefaulted,
    homeowner,
  };
}

const ZOHO_LOG_LIMIT = 1024;
const ERROR_TOKENS = new Set(["error", "failure", "failed"]);

function isErrorToken(value: unknown): boolean {
  return typeof value === "string" && ERROR_TOKENS.has(value.trim().toLowerCase());
}

function isPresentErrorValue(value: unknown): boolean {
  if (value == null || value === false || value === 0) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return true;
}

function unwrapJson(value: unknown): unknown {
  let current = value;
  for (let i = 0; i < 2; i += 1) {
    if (typeof current !== "string") return current;
    const trimmed = current.trim();
    if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return trimmed;
    try {
      current = JSON.parse(trimmed) as unknown;
    } catch {
      return trimmed;
    }
  }
  return current;
}

function bodySignalsError(value: unknown, depth = 0): boolean {
  if (depth > 3) return false;
  const parsed = unwrapJson(value);
  if (isErrorToken(parsed)) return true;
  if (parsed == null || typeof parsed !== "object") return false;

  if (Array.isArray(parsed)) {
    return parsed.some((item) => bodySignalsError(item, depth + 1));
  }

  const record = parsed as Record<string, unknown>;
  if (isErrorToken(record.code) || isErrorToken(record.status)) return true;
  if ("error" in record && isPresentErrorValue(record.error)) return true;
  if ("errors" in record && isPresentErrorValue(record.errors)) return true;

  const details = record.details;
  if (details && typeof details === "object" && !Array.isArray(details)) {
    const output = (details as Record<string, unknown>).output;
    if (output != null && output !== "" && bodySignalsError(output, depth + 1)) return true;
  }

  if (record.data != null && bodySignalsError(record.data, depth + 1)) return true;
  return false;
}

/**
 * HTTP 2xx is success unless the body clearly reports an error.
 * crmAPIResponse returns the function's own body, so a 200 with no top-level
 * `code` is success. An error is `code` or `status` of error, failure, or
 * failed; a present `error` or `errors` value; or `details.output` / `data`
 * that parses to one of those. Non-2xx responses and network errors are failures.
 */
function zohoExecuteSucceeded(status: number, rawText: string): boolean {
  if (status < 200 || status >= 300) return false;
  if (!rawText.trim()) return true;
  return !bodySignalsError(rawText);
}

function failureMessage(rawText: string): string {
  return messageFrom(rawText) ?? "CRM submission failed.";
}

function ownErrorMessage(record: Record<string, unknown>): string | undefined {
  const signaled =
    isErrorToken(record.code) ||
    isErrorToken(record.status) ||
    ("error" in record && isPresentErrorValue(record.error)) ||
    ("errors" in record && isPresentErrorValue(record.errors));
  if (!signaled) return undefined;
  if (typeof record.message === "string" && record.message.trim()) return record.message.trim();
  if (typeof record.error === "string" && record.error.trim()) return record.error.trim();
  return undefined;
}

function messageFrom(value: unknown, depth = 0): string | undefined {
  if (depth > 3) return undefined;
  const parsed = unwrapJson(value);
  if (parsed == null || typeof parsed !== "object") return undefined;
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      const message = messageFrom(item, depth + 1);
      if (message) return message;
    }
    return undefined;
  }

  const record = parsed as Record<string, unknown>;
  const own = ownErrorMessage(record);
  if (own) return own;

  const details = record.details;
  if (details && typeof details === "object" && !Array.isArray(details)) {
    const output = (details as Record<string, unknown>).output;
    if (output != null && output !== "") {
      const message = messageFrom(output, depth + 1);
      if (message) return message;
    }
  }

  if (record.data != null) return messageFrom(record.data, depth + 1);
  return undefined;
}

/** Drop the execute URL, its query string, and values that look like secrets. Keep about 1 KB. */
function sanitizeZohoLog(text: string, secretUrl: string): string {
  let out = text;
  if (secretUrl) {
    out = out.split(secretUrl).join("[redacted-url]");
    try {
      const url = new URL(secretUrl);
      const zapikey = url.searchParams.get("zapikey");
      if (zapikey && zapikey.length >= 8) out = out.split(zapikey).join("[redacted]");
      if (url.search) out = out.split(url.search).join("?[redacted]");
    } catch {
      // The env value is still removed by the full-string replacement above.
    }
  }

  out = out.replace(/https?:\/\/[^\s"'<>\\]+/gi, (match) => {
    const query = match.indexOf("?");
    return query === -1 ? match : `${match.slice(0, query)}?[redacted]`;
  });
  out = out.replace(
    /\b(zapikey|api[_-]?key|access[_-]?token|refresh[_-]?token|auth_type|secret|token|authorization|bearer)\b(\s*[=:]\s*)(["']?)[^\s"'&,}]+/gi,
    (_match, name: string, separator: string, quote: string) => `${name}${separator}${quote}[redacted]`,
  );
  out = out.replace(/\bBearer\s+\S+/gi, "Bearer [redacted]");
  out = out.replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted]");

  if (out.length > ZOHO_LOG_LIMIT) return `${out.slice(0, ZOHO_LOG_LIMIT)}…`;
  return out;
}

function errorText(err: unknown): string {
  if (err instanceof Error) {
    const cause = err.cause instanceof Error ? `\n${err.cause.message}` : "";
    return `${err.message}${cause}\n${err.stack ?? ""}`;
  }
  return String(err);
}

/**
 * POST lead data to the Zoho CRM function execute URL.
 * @see https://www.zoho.com/crm/developer/docs/functions/serverless-functions.html
 */
export async function submitLeadToZoho(data: LeadFormData): Promise<{
  ok: boolean;
  error?: string;
}> {
  const executeUrl = process.env.ZOHO_CRM_FUNCTION_EXECUTE_URL?.trim();

  if (!executeUrl) {
    console.error("[Zoho] Missing ZOHO_CRM_FUNCTION_EXECUTE_URL");
    return { ok: false, error: "CRM integration is not configured." };
  }

  const argumentsPayload = buildZohoLeadArguments(data);
  const formBody = new URLSearchParams();
  formBody.set("arguments", JSON.stringify(argumentsPayload));

  try {
    const response = await fetch(executeUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formBody.toString(),
      cache: "no-store",
    });

    const rawText = await response.text();
    const body = sanitizeZohoLog(rawText, executeUrl);
    if (zohoExecuteSucceeded(response.status, rawText)) {
      console.info("[Zoho] Execute succeeded", { status: response.status, body });
      return { ok: true };
    }

    console.error("[Zoho] Execute failed", { status: response.status, body });
    return { ok: false, error: failureMessage(rawText) };
  } catch (err) {
    console.error("[Zoho] Request error", sanitizeZohoLog(errorText(err), executeUrl));
    return { ok: false, error: "Unable to reach CRM." };
  }
}
