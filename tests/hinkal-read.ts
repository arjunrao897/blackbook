// Opt-in public API smoke test. Ephemeral, unfunded address. No transaction permissions.
import { Wallet } from "ethers";
import { Hinkal } from "../lib/wallet";
async function check() {
  const wallet = Wallet.createRandom();
  const h = new Hinkal(wallet, wallet.address);
  await h.open();
  console.log("Read session created");
  console.log("Private USDT balance (cents)", await h.balance());
  console.log("Fee estimate", await h.quote());
}
check().catch((e) => {
  console.error(e.message, e.cause?.message);
  process.exitCode = 1;
});
