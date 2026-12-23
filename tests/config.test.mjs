import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  mkdirSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { configure } from "../scripts/turnkey.mjs";
test("Turnkey configuration uses the public endpoint, preserves existing settings and refuses mismatches", async (t) => {
  mkdirSync("test-results", { recursive: true });
  const dir = mkdtempSync("test-results/config-");
  t.after(() => rmSync(dir, { recursive: true }));
  const file = dir + "/.env.local",
    org = randomUUID(),
    proxy = randomUUID();
  const stub = async (url, options) => {
    assert.equal(url, "https://authproxy.turnkey.com/v1/wallet_kit_config");
    assert.equal(options.headers["X-Auth-Proxy-Config-ID"], proxy);
    assert.equal(options.body, undefined);
    return Response.json({
      organizationId: org,
      enabledProviders: ["email", "passkey"],
    });
  };
  const old = "OTHER=unchanged\nNEXT_PUBLIC_ORGANIZATION_ID=\n";
  writeFileSync(file, old);
  await assert.rejects(configure(proxy, randomUUID(), dir, stub), /mismatch/);
  await assert.rejects(configure("invalid", org, dir, stub), /UUID/);
  assert.equal(readFileSync(file, "utf8"), old);
  await configure(proxy, undefined, dir, stub);
  const after = readFileSync(file, "utf8");
  assert.equal(
    after,
    "OTHER=unchanged\nNEXT_PUBLIC_ORGANIZATION_ID=" +
      org +
      "\nNEXT_PUBLIC_AUTH_PROXY_CONFIG_ID=" +
      proxy +
      "\n",
  );
  await configure(proxy, org, dir, stub);
  assert.equal(readFileSync(file, "utf8"), after);
  await assert.rejects(configure(randomUUID(), org, dir, stub), /different/);
});
