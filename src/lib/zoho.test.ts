import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { submitLeadToZoho } from "@/lib/zoho";
import type { LeadFormData } from "@/lib/validation";

const ZAPIKEY = "env-zapikey-value-999";
const EXECUTE_URL = `https://www.zohoapis.com/crm/v7/functions/example/actions/execute?auth_type=apikey&zapikey=${ZAPIKEY}`;

const lead: LeadFormData = {
  firstName: "Ava",
  lastName: "Nguyen",
  businessName: "Northwind Logistics",
  phone: "(949) 555-0134",
  email: "ava@northwind.example",
  timeInBusiness: "2–5 years",
  monthlyRevenue: "$50,000–$100,000",
  fundingAmount: "$100,000–$250,000",
  useOfFunds: "Equipment",
  consent: true,
  fundingPositions: [],
  noOpenPositions: true,
  previouslyDefaulted: "no",
  homeowner: "yes",
};

const originalFetch = globalThis.fetch;
const originalEnv = process.env.ZOHO_CRM_FUNCTION_EXECUTE_URL;

function captureConsole(method: "info" | "error") {
  const calls: unknown[][] = [];
  const original = console[method];
  console[method] = (...args: unknown[]) => {
    calls.push(args);
  };
  return {
    calls,
    restore() {
      console[method] = original;
    },
  };
}

function loggedText(calls: unknown[][]): string {
  return calls
    .map((call) => call.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg))).join(" "))
    .join("\n");
}

function assertNoSecrets(text: string) {
  assert.equal(text.includes(ZAPIKEY), false);
  assert.equal(text.includes("body-zapikey-value-888"), false);
  assert.equal(text.includes("echo-secret"), false);
  assert.equal(text.includes("zapikey="), false);
  assert.equal(text.includes("auth_type="), false);
  assert.equal(text.includes(EXECUTE_URL), false);
}

async function execute(status: number, body: string) {
  let requestUrl = "";
  let requestBody = "";
  globalThis.fetch = async (input, init) => {
    requestUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    requestBody = String(init?.body ?? "");
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  };
  const info = captureConsole("info");
  const errors = captureConsole("error");
  try {
    const result = await submitLeadToZoho(lead);
    const logs = `${loggedText(info.calls)}\n${loggedText(errors.calls)}`;
    assertNoSecrets(logs);
    return { result, info: info.calls, errors: errors.calls, logs, requestUrl, requestBody };
  } finally {
    info.restore();
    errors.restore();
  }
}

beforeEach(() => {
  process.env.ZOHO_CRM_FUNCTION_EXECUTE_URL = EXECUTE_URL;
  globalThis.fetch = async () => {
    throw new Error("live network is not allowed in tests");
  };
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalEnv === undefined) delete process.env.ZOHO_CRM_FUNCTION_EXECUTE_URL;
  else process.env.ZOHO_CRM_FUNCTION_EXECUTE_URL = originalEnv;
});

describe("Zoho execute success rule", () => {
  it("accepts the documented wrapper with top-level code success", async () => {
    const body = JSON.stringify({
      code: "success",
      details: { output: "created", output_type: "string", id: "103353000000065018" },
      message: "function executed successfully",
    });
    const { result, info, requestUrl, requestBody } = await execute(200, body);
    assert.equal(result.ok, true);
    assert.equal(requestUrl, EXECUTE_URL);
    assert.match(requestBody, /First_Name/);
    assert.match(requestBody, /Ava/);
    assert.match(loggedText(info), /Execute succeeded/);
    assert.match(loggedText(info), /function executed successfully/);
  });

  it("accepts a details.output wrapper that parses to a custom success map", async () => {
    const body = JSON.stringify({
      code: "success",
      details: { output: JSON.stringify({ leadId: "99", status: "created" }), output_type: "string" },
      message: "function executed successfully",
    });
    const { result, info } = await execute(200, body);
    assert.equal(result.ok, true);
    assert.match(loggedText(info), /leadId/);
  });

  it("rejects a details.output wrapper that parses to an error", async () => {
    const body = JSON.stringify({
      code: "success",
      details: { output: JSON.stringify({ status: "error", message: "duplicate" }) },
      message: "function executed successfully",
    });
    const { result, errors } = await execute(200, body);
    assert.equal(result.ok, false);
    assert.equal(result.error, "duplicate");
    assert.match(loggedText(errors), /Execute failed/);
    assert.match(loggedText(errors), /duplicate/);
  });

  it("accepts a plain custom map with no top-level code", async () => {
    const body = JSON.stringify({ leadId: "2448000000001", campaign: "Growth Spark" });
    const { result, info } = await execute(200, body);
    assert.equal(result.ok, true);
    assert.match(loggedText(info), /2448000000001/);
    assert.match(loggedText(info), /Execute succeeded/);
  });

  it("accepts a CRM create-record body whose success code is nested under data", async () => {
    const body = JSON.stringify({
      data: [
        {
          code: "SUCCESS",
          details: { id: "554023000000049003" },
          message: "record added",
          status: "success",
        },
      ],
    });
    const { result } = await execute(200, body);
    assert.equal(result.ok, true);
  });

  it("accepts an empty 200 body", async () => {
    const { result, info } = await execute(200, "");
    assert.equal(result.ok, true);
    assert.match(loggedText(info), /Execute succeeded/);
  });

  it("accepts a plain text 200 body", async () => {
    const { result } = await execute(200, "Lead created");
    assert.equal(result.ok, true);
  });

  it("rejects explicit error bodies", async () => {
    const bodies: Array<{ body: unknown; message: string }> = [
      { body: { code: "error", message: "down" }, message: "down" },
      { body: { code: "failure" }, message: "CRM submission failed." },
      { body: { status: "Error", message: "bad request" }, message: "bad request" },
      { body: { status: "failed" }, message: "CRM submission failed." },
      { body: { error: "bad arguments" }, message: "bad arguments" },
      { body: { errors: [{ message: "no" }] }, message: "CRM submission failed." },
      {
        body: { code: "PATTERN_NOT_MATCHED", status: "error", message: "pattern not matched" },
        message: "pattern not matched",
      },
      {
        body: { data: [{ code: "INVALID_DATA", status: "error", message: "invalid email" }] },
        message: "invalid email",
      },
    ];

    for (const entry of bodies) {
      const { result, errors } = await execute(200, JSON.stringify(entry.body));
      assert.equal(result.ok, false, JSON.stringify(entry.body));
      assert.equal(result.error, entry.message, JSON.stringify(entry.body));
      assert.match(loggedText(errors), /Execute failed/);
    }
  });

  it("does not treat an empty error field or a success word in the message as failure", async () => {
    const { result: emptyError } = await execute(200, JSON.stringify({ code: "success", error: null, errors: [] }));
    assert.equal(emptyError.ok, true);
    const { result: message } = await execute(200, JSON.stringify({ id: "1", message: "no error occurred" }));
    assert.equal(message.ok, true);
  });

  it("rejects the word error as a whole 200 body", async () => {
    const { result } = await execute(200, " failure ");
    assert.equal(result.ok, false);
  });

  it("rejects non-2xx responses even when the body says success", async () => {
    const successBody = JSON.stringify({
      code: "success",
      details: { output: "created" },
      message: "function executed successfully",
    });
    const { result, errors } = await execute(500, successBody);
    assert.equal(result.ok, false);
    assert.equal(result.error, "CRM submission failed.");
    assert.match(loggedText(errors), /Execute failed/);
    assert.match(loggedText(errors), /"status":500/);

    const { result: unauthorized } = await execute(
      401,
      JSON.stringify({ code: "AUTHENTICATION_FAILURE", status: "error", message: "Authentication failed" }),
    );
    assert.equal(unauthorized.ok, false);
    assert.equal(unauthorized.error, "Authentication failed");

    const { result: empty } = await execute(400, "");
    assert.equal(empty.ok, false);
  });

  it("logs a sanitized body and truncates it to about 1 KB", async () => {
    const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";
    const padding = "a".repeat(1800);
    const body = JSON.stringify({
      leadId: "55",
      note: `see https://crm.example/hook?zapikey=echo-secret&auth_type=apikey ${padding}`,
      api_key: "abcd-token",
      echo: EXECUTE_URL,
      access_token: jwt,
    });
    const { result, info } = await execute(200, body);
    assert.equal(result.ok, true);
    const text = loggedText(info);
    assertNoSecrets(text);
    assert.equal(text.includes("abcd-token"), false);
    assert.equal(text.includes(jwt), false);
    assert.match(text, /\[redacted\]/);
    assert.match(text, /55/);
    const loggedBody = info[0]?.[1] as { body: string };
    assert.equal(loggedBody.body.length, 1025);
    assert.equal(loggedBody.body.endsWith("…"), true);
  });

  it("sanitizes a network error that includes the execute URL", async () => {
    globalThis.fetch = async () => {
      throw new Error(`connect failed for ${EXECUTE_URL}`);
    };
    const errors = captureConsole("error");
    try {
      const result = await submitLeadToZoho(lead);
      assert.equal(result.ok, false);
      assert.equal(result.error, "Unable to reach CRM.");
      const text = loggedText(errors.calls);
      assert.match(text, /Request error/);
      assertNoSecrets(text);
    } finally {
      errors.restore();
    }
  });

  it("still fails when the execute URL is missing, without logging a URL", async () => {
    delete process.env.ZOHO_CRM_FUNCTION_EXECUTE_URL;
    const errors = captureConsole("error");
    try {
      const result = await submitLeadToZoho(lead);
      assert.equal(result.ok, false);
      assert.equal(result.error, "CRM integration is not configured.");
      assert.match(loggedText(errors.calls), /Missing ZOHO_CRM_FUNCTION_EXECUTE_URL/);
      assert.equal(loggedText(errors.calls).includes("zapikey"), false);
    } finally {
      errors.restore();
    }
  });
});
