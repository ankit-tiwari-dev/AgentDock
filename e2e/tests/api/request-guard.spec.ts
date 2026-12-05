import { test, expect } from "../../fixtures/baseFixtures.ts";
import { rawRequest } from "../../utils/apiHelper.ts";

test.describe("backend request guard", { tag: ["@smoke", "@security"] }, () => {
  test("health answers on the loopback address", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok" });
  });

  test("a forged Host header is refused, so a DNS-rebinding page cannot read the audit log", async ({ baseURL }) => {
    const res = await rawRequest(baseURL ?? "", { path: "/api/dashboard/state", headers: { Host: "evil.example" } });
    expect(res.status).toBe(403);
    expect(res.body).not.toContain("ses_");
  });

  test("the backend is read-only: POST, PUT and DELETE are refused", async ({ baseURL }) => {
    for (const method of ["POST", "PUT", "DELETE"]) {
      const res = await rawRequest(baseURL ?? "", { method, path: "/api/dashboard/state" });
      expect.soft(res.status, method).toBe(405);
    }
  });
});
