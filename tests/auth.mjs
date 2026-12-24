import { Wallet } from "ethers";
import assert from "node:assert/strict";
const base = new URL(
  process.env.BLACKBOOK_TEST_ORIGIN || "http://localhost:3000",
).origin;
let cookie = "";
const call = async (op, values = {}) => {
  const r = await fetch(base + "/api/book", {
    method: "POST",
    headers: { cookie, origin: base, "content-type": "application/json" },
    body: JSON.stringify({ op, ...values }),
  });
  if (r.headers.get("set-cookie"))
    cookie = r.headers.get("set-cookie").split(";")[0];
  return r;
};
const user = Wallet.createRandom(),
  owner = user.address;
async function login() {
  const { msg } = await (await call("challenge", { owner })).json();
  assert.ok(
    msg?.startsWith(
      "Sign in to Blackbook at " +
        new URL(base).host +
        "\nWallet: " +
        owner +
        "\n",
    ),
  );
  const r = await call("login", {
    signature: await user.signMessage(msg),
    owner,
  });
  assert.equal(r.status, 200);
  return r.json();
}
const b = await login();
assert.equal(b.version, 0);
// Exercise conditional writes after Blob starts compressing GET responses.
// Tiny, empty workspaces can pass while existing transaction ledgers fail.
const book = {
  ...b,
  name: "Test workspace",
  entries: Array.from({ length: 16 }, (_, index) => ({
    id: crypto.randomUUID(),
    kind: "Deposit",
    status: "Failed",
    name: "Synthetic workspace test",
    amount: 100 + index,
    fee: 0,
    at: Date.now(),
    address: owner,
  })),
};
assert.equal((await call("save", { owner: "another", book })).status, 401);
assert.equal((await call("save", { owner, book })).status, 200);
assert.equal((await call("save", { owner, book })).status, 409);
await call("disconnect");
assert.equal((await call("save", { owner, book })).status, 401);
const restored = await login();
assert.equal(restored.name, book.name);
assert.equal(restored.version, 1);
const competitors = ["Save A", "Save B"];
const attempts = await Promise.all(
  competitors.map((name) =>
    call("save", { owner, book: { ...restored, name } }),
  ),
);
assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
await call("disconnect");
const final = await login();
assert.equal(
  final.name,
  competitors[attempts.findIndex((r) => r.status === 200)],
);
assert.equal(final.version, 2);
assert.deepEqual(final.entries, book.entries);
let current = final;
for (let version = 3; version <= 8; version++) {
  const next = { ...current, name: "Revision " + version };
  const response = await call("save", { owner, book: next });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { version });
  current = { ...next, version };
}
await call("disconnect");
const afterReconnect = await login();
assert.deepEqual(afterReconnect, current);
const changed = { ...afterReconnect, name: "Saved after reconnect" };
const saved = await call("save", { owner, book: changed });
assert.equal(saved.status, 200);
assert.deepEqual(await saved.json(), { version: 9 });
assert.equal((await call("save", { owner, book: afterReconnect })).status, 409);
await call("disconnect");
assert.deepEqual(await login(), { ...changed, version: 9 });
await call("disconnect");
console.log(
  "Large workspace, isolation, concurrent writers, reconnect at version 8 and durable save to 9 passed.",
);
