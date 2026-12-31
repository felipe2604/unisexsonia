import assert from "node:assert/strict";
import test from "node:test";
import { isSameOriginRequest, isUuid, safeRedirectPath } from "./request-security.ts";

test("isSameOriginRequest accepts matching origin and rejects invalid, foreign, or cross-site origins", () => {
  const request = (origin?: string, site?: string) =>
    new Request("https://salon.example/api/clients", {
      headers: {
        ...(origin ? { Origin: origin } : {}),
        ...(site ? { "Sec-Fetch-Site": site } : {}),
      },
    });

  assert.equal(isSameOriginRequest(request("https://salon.example")), true);
  assert.equal(isSameOriginRequest(request("https://salon.example", "same-origin")), true);

  for (const badOrigin of [
    undefined,
    "",
    "null",
    "not-a-url",
    "https://evil.example",
    "http://salon.example",
    "https://salon.example/path",
    "https://salon.example/",
  ]) {
    assert.equal(isSameOriginRequest(request(badOrigin)), false);
  }

  assert.equal(isSameOriginRequest(request("https://salon.example", "cross-site")), false);
});

test("safeRedirectPath allows internal paths and blocks open redirects", () => {
  assert.equal(safeRedirectPath("/"), "/");
  assert.equal(safeRedirectPath("/citas?nueva=1#hoy"), "/citas?nueva=1#hoy");
  assert.equal(safeRedirectPath(null), "/");
  assert.equal(safeRedirectPath(""), "/");
  assert.equal(safeRedirectPath("https://evil.example"), "/");
  assert.equal(safeRedirectPath("//evil.example"), "/");
  assert.equal(safeRedirectPath("/\\evil.example"), "/");
  assert.equal(safeRedirectPath("///evil.example"), "/");
  assert.equal(safeRedirectPath("/citas\r\nLocation: https://evil.example"), "/");
  assert.equal(safeRedirectPath("javascript:alert(1)"), "/");
});

test("isUuid validates standard UUID format", () => {
  assert.equal(isUuid("00000000-0000-0000-0000-000000000001"), true);
  assert.equal(isUuid("550E8400-E29B-41D4-A716-446655440000"), true);
  assert.equal(isUuid("not-a-uuid"), false);
  assert.equal(isUuid("00000000-0000-0000-0000-000000000001 "), false);
});
