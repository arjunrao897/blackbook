import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import postgres from "postgres";
import {
  get,
  head,
  put,
  del,
  list,
  BlobPreconditionFailedError,
} from "@vercel/blob";
import { blank, type Book } from "./ledger";

export type WorkspaceStore = {
  check(): Promise<void>;
  issue(key: string, owner: string, expires: number): Promise<void>;
  session(key: string, consume?: boolean): Promise<string | undefined>;
  revoke(key: string): Promise<void>;
  load(owner: string): Promise<Book>;
  save(owner: string, book: Book): Promise<boolean>;
};

const folder = "blackbook/v1/";
const pathFor = (wallet: string) =>
  folder +
  "books/" +
  createHash("sha256").update(wallet).digest("hex") +
  ".json";
const sessionPath = (key: string) => folder + "sessions/" + key + ".json";
const options = {
  access: "private" as const,
  addRandomSuffix: false,
  contentType: "application/json",
};
async function read<T>(path: string) {
  const result = await get(path, { access: "private", useCache: false });
  if (!result) return;
  if (result.statusCode !== 200) throw Error("Unexpected storage response");
  return {
    etag: result.blob.etag,
    data: JSON.parse(await new Response(result.stream).text()) as T,
  };
}

function blobStore(): WorkspaceStore {
  return {
    async check() {
      await list({ prefix: folder + "health/", limit: 1 });
    },
    async issue(key, owner, expires) {
      await put(sessionPath(key), JSON.stringify({ owner, expires }), options);
    },
    async session(key, consume = false) {
      const path = sessionPath(key);
      const record = await read<{ owner: string; expires: number }>(path);
      if (!record) return;
      if (consume || record.data.expires <= Date.now()) {
        try {
          await del(path, { ifMatch: record.etag });
        } catch (err) {
          if (err instanceof BlobPreconditionFailedError) return;
          throw err;
        }
      }
      if (record.data.expires > Date.now()) return record.data.owner;
    },
    async revoke(key) {
      await del(sessionPath(key));
    },
    async load(owner) {
      return (await read<Book>(pathFor(owner)))?.data ?? blank();
    },
    async save(owner, book) {
      const path = pathFor(owner);
      // A compressed GET can have a different ETag from the stored object.
      // Pin the storage ETag BEFORE reading the revision. Any concurrent write
      // after this point invalidates ifMatch, even between HEAD and GET.
      let etag: string | undefined;
      if (book.version !== 0) {
        etag = (await head(path)).etag;
        if (!etag || etag.startsWith("W/"))
          throw Error("Missing strong Blob ETag");
        const current = await read<Book>(path);
        if (!current || current.data.version !== book.version) return false;
      }
      try {
        await put(
          path,
          JSON.stringify({ ...book, version: book.version + 1 }),
          {
            ...options,
            ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
          },
        );
        return true;
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError) return false;
        if (!etag && (await read<Book>(path))) return false;
        throw error;
      }
    },
  };
}

type Run = (
  sql: string,
  ...args: (string | number)[]
) => Promise<Record<string, unknown>[]>;
export async function setup(): Promise<WorkspaceStore> {
  let run: Run;
  if (process.env.BLOB_STORE_ID && process.env.DATABASE_URL)
    throw Error(
      "Choose one Blackbook storage backend and migrate before switching.",
    );
  if (process.env.BLOB_STORE_ID) return blobStore();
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
    if (process.env.VERCEL) throw Error("Workspace storage is not configured.");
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
  return {
    async check() {
      await run("SELECT 1 FROM bb_books, bb_sessions WHERE 1=0");
    },
    async issue(key, owner, expires) {
      await run("DELETE FROM bb_sessions WHERE expires<$1", Date.now());
      await run(
        "INSERT INTO bb_sessions VALUES ($1,$2,$3)",
        key,
        owner,
        expires,
      );
    },
    async session(key, consume = false) {
      const [row] = await run(
        consume
          ? "DELETE FROM bb_sessions WHERE id=$1 AND expires>$2 RETURNING owner"
          : "SELECT owner FROM bb_sessions WHERE id=$1 AND expires>$2",
        key,
        Date.now(),
      );
      return row?.owner as string | undefined;
    },
    async revoke(key) {
      await run("DELETE FROM bb_sessions WHERE id=$1", key);
    },
    async load(owner) {
      await run(
        "INSERT INTO bb_books VALUES ($1,0,$2) ON CONFLICT(owner) DO NOTHING",
        owner,
        JSON.stringify(blank()),
      );
      const [row] = await run(
        "SELECT content FROM bb_books WHERE owner=$1",
        owner,
      );
      return JSON.parse(String(row.content));
    },
    async save(owner, book) {
      const [row] = await run(
        "UPDATE bb_books SET revision=revision+1,content=$1 WHERE owner=$2 AND revision=$3 RETURNING revision",
        JSON.stringify({ ...book, version: book.version + 1 }),
        owner,
        book.version,
      );
      return !!row;
    },
  };
}
