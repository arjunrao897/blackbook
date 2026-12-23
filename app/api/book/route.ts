import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { getAddress, verifyMessage } from "ethers";
import postgres from "postgres";
import { blank } from "../../../lib/ledger";

type Run = (
  sql: string,
  ...args: (string | number)[]
) => Promise<Record<string, unknown>[]>;
let store: Promise<Run> | undefined;
async function setup() {
  let run: Run;
  if (process.env.DATABASE_URL) {
    const db = postgres(process.env.DATABASE_URL, {
      max: 3,
      connect_timeout: 8,
      idle_timeout: 15,
      prepare: false,
      ssl: "verify-full",
    });
    run = async (sql, ...args) => db.unsafe(sql, args);
  } else {
    if (process.env.VERCEL) throw Error("Set DATABASE_URL");
    const { DatabaseSync } = await import("node:sqlite");
    mkdirSync(".data", { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(".data/books.sqlite");
    run = async (sql, ...args) =>
      db.prepare(sql.replace(/\$\d/g, "?")).all(...args);
  }
  await run(
    "CREATE TABLE IF NOT EXISTS bb_sessions (id TEXT PRIMARY KEY, owner TEXT NOT NULL, expires BIGINT NOT NULL)",
  );
  await run(
    "CREATE TABLE IF NOT EXISTS bb_books (owner TEXT PRIMARY KEY, revision INTEGER NOT NULL, content TEXT NOT NULL)",
  );
  return run;
}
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
    await run("SELECT 1 FROM bb_books, bb_sessions WHERE 1=0");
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
    const { op, owner, signature, book } = JSON.parse(raw);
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
      await run("DELETE FROM bb_sessions WHERE id=$1", key);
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
      await run("DELETE FROM bb_sessions WHERE expires < $1", now);
      await run(
        "INSERT INTO bb_sessions VALUES ($1,$2,$3)",
        digest(id),
        msg,
        now + 180000,
      );
      return respond({ msg }, id, 180);
    }
    if (op === "login") {
      const [row] = await run(
        "DELETE FROM bb_sessions WHERE id=$1 AND expires>$2 RETURNING owner",
        key,
        now,
      );
      const msg = String(row?.owner);
      const wallet = getAddress(owner);
      if (
        !msg.startsWith(
          "Sign in to Blackbook at " + host + "\nWallet: " + wallet + "\n",
        ) ||
        verifyMessage(msg, signature) !== wallet
      )
        return fail();
      const id = random();
      await run(
        "INSERT INTO bb_sessions VALUES ($1,$2,$3)",
        digest(id),
        wallet,
        now + 3600000,
      );
      await run(
        "INSERT INTO bb_books VALUES ($1,0,$2) ON CONFLICT(owner) DO NOTHING",
        wallet,
        JSON.stringify(blank()),
      );
      const [b] = await run(
        "SELECT content FROM bb_books WHERE owner=$1",
        wallet,
      );
      return respond(JSON.parse(String(b.content)), id, 3600);
    }
    const [s] = await run(
      "SELECT owner FROM bb_sessions WHERE id=$1 AND expires>$2",
      key,
      now,
    );
    if (!s || s.owner !== owner || op !== "save") return fail();
    if (
      !Number.isSafeInteger(book.version) ||
      !["entries", "events", "partners", "invoices"].every((k) =>
        Array.isArray(book[k]),
      )
    )
      return fail(400);
    const [saved] = await run(
      "UPDATE bb_books SET revision=revision+1,content=$1 WHERE owner=$2 AND revision=$3 RETURNING revision",
      JSON.stringify({ ...book, version: book.version + 1 }),
      owner,
      book.version,
    );
    return saved ? NextResponse.json({ version: saved.revision }) : fail(409);
  } catch {
    return fail(400);
  }
}
