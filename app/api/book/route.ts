import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";

import {
  pendingPayout,
  applyMatch,
  preservesMatches,
} from "../../../lib/reconciliation";
import { checkPublicReceipt } from "../../../lib/server-receipt";
import { getAddress, verifyMessage } from "ethers";
import { setup, type WorkspaceStore } from "../../../lib/workspace-store";
import {
  recoverablePayout,
  releaseUnsigned,
} from "../../../lib/payout-recovery";
let store: Promise<WorkspaceStore> | undefined;
function database() {
  if (!store)
    store = setup().catch((error) => {
      store = undefined;
      throw error;
    });
  return store;
}
// No wallet records, credentials or organization identifiers in this response.
export async function GET() {
  let storage = false;
  try {
    const run = await database();
    await run.check();
    storage = true;
  } catch {
    /* Stay in demo mode when the hosted database is unavailable. */
  }
  const embedded = Boolean(
    process.env.NEXT_PUBLIC_ORGANIZATION_ID &&
    process.env.NEXT_PUBLIC_AUTH_PROXY_CONFIG_ID,
  );
  return NextResponse.json(
    { storage, embedded },
    { status: storage ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const random = () => randomBytes(32).toString("hex");
export async function POST(req: NextRequest) {
  const host = req.headers.get("host");
  if (
    !host ||
    req.headers.get("origin")?.split("://")[1] !== host ||
    req.headers.get("content-type") !== "application/json"
  )
    return new Response(null, { status: 403 });
  const fail = (status = 401) =>
    NextResponse.json(
      {
        error:
          status === 409
            ? "Book updated elsewhere. Reconnect to reload."
            : status === 401
              ? "Session expired. Reconnect your wallet."
              : "Could not save workspace.",
      },
      { status },
    );
  try {
    const raw = await req.text();
    if (raw.length > 2000000) return fail(413);
    const { op, owner, signature, book, reference, version, hash, attested } =
      JSON.parse(raw);
    const run = await database().catch(() => null);
    if (!run)
      return NextResponse.json(
        { error: "Workspace storage unavailable. Try again later." },
        { status: 503 },
      );
    const now = Date.now();
    const key = digest(req.cookies.get("bb")?.value || "");
    const respond = (value: unknown, id: string, maxAge: number) => {
      const r = NextResponse.json(value);
      r.cookies.set("bb", id, {
        httpOnly: true,
        sameSite: "strict",
        secure: req.headers.get("origin")?.startsWith("https:"),
        maxAge,
        path: "/",
      });
      return r;
    };
    if (op === "disconnect") {
      await run.revoke(key);
      return respond({}, "", 0);
    }
    if (op === "challenge") {
      const id = random();
      const msg = [
        "Sign in to Blackbook at " + host,
        "Wallet: " + getAddress(owner),
        "Chain ID: 56",
        "Nonce: " + random(),
        "Issued at: " + new Date().toISOString(),
        "This does not authorize payments.",
      ].join("\n");
      await run.issue(digest(id), msg, now + 180000);
      return respond({ msg }, id, 180);
    }
    if (op === "login") {
      const msg = await run.session(key, true);
      if (!msg) return fail();
      const wallet = getAddress(owner);
      if (
        !msg.startsWith(
          "Sign in to Blackbook at " + host + "\nWallet: " + wallet + "\n",
        ) ||
        verifyMessage(msg, signature) !== wallet
      )
        return fail();
      const id = random();
      const book = await run.load(wallet);
      await run.issue(digest(id), wallet, now + 3600000);
      return respond(
        { ...book, recoveryId: recoverablePayout(wallet, book) },
        id,
        3600,
      );
    }
    if (!owner || (await run.session(key)) !== owner) return fail();
    if (op === "reload") return NextResponse.json(await run.load(owner));
    if (op === "checkPayout" || op === "matchPayout") {
      const current = await run.load(owner);
      if (current.version !== version) return fail(409);
      if (
        !reference ||
        typeof hash !== "string" ||
        hash.length !== 66 ||
        recoverablePayout(owner, current) === reference
      )
        return fail(400);
      const write = op === "matchPayout";
      if (write && attested !== true) return fail(400);
      const original = current.entries.find((e) => e.id === reference);
      // A saved hash may be inspected, never replaced. For a missing hash,
      // an owner must check the private credit separately before matching.
      const review =
        !write && original?.status === "Confirmed" && original.hash;
      let evidence;
      try {
        const entry = review ? original! : pendingPayout(current, reference);
        evidence = await checkPublicReceipt(current, entry, hash);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        return NextResponse.json(
          {
            error:
              message.length && message.length < 150
                ? message
                : "Receipt check failed. Do not resend.",
          },
          { status: 422 },
        );
      }
      if (!write) return NextResponse.json(evidence);
      const updated = applyMatch(current, reference, evidence, attested);
      if (!(await run.save(owner, updated))) return fail(409);
      return NextResponse.json({ ...updated, version: version + 1 });
    }
    if (op === "releaseUnsigned") {
      const current = await run.load(owner);
      if (current.version !== version) return fail(409);
      const released = releaseUnsigned(owner, current, reference);
      if (!released || !(await run.save(owner, released))) return fail(409);
      return NextResponse.json({ ...released, version: version + 1 });
    }
    if (op !== "save") return fail();
    if (
      !Number.isSafeInteger(book.version) ||
      !["entries", "events", "partners", "invoices"].every((k) =>
        Array.isArray(book[k]),
      )
    )
      return fail(400);
    const stored = await run.load(owner);
    if (stored.version !== book.version || !preservesMatches(stored, book))
      return fail(409);
    const saved = await run.save(owner, book);
    return saved ? NextResponse.json({ version: book.version + 1 }) : fail(409);
  } catch {
    return fail(400);
  }
}
