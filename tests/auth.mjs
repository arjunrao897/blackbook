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
const book = { ...b, name: "Test workspace" };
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
await call("disconnect");
console.log("Wallet sign-in, isolation, concurrency and reconnect passed.");
