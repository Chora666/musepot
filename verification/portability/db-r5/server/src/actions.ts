// R5 isolated DB probe. One disposable singleton, no migration or external dispatch.
// Only a typed manual close can terminate a run without its transient credential.
import { target } from "./target";
import { defineAction, z, type ActionsModule, type Ctx, type SpaceDb } from "@hatch/space-sdk";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

type Db = SpaceDb<typeof schema>;
type Row = Record<string, unknown>;

const SDK_VERSION_DECLARED = "0.21.1"; // expected, verify independently
const RUN_WINDOW_MS = 120_000;
const LARGE_BYTES = 524_288; // 512 KiB, R3 maxBytes
const START_PHRASE = "启动一次数据库验证";
const CLOSE_PHRASE = "关闭测试权限";

// R3 store.mjs: const now = "(CAST(strftime('%s','now') AS INTEGER)*1000
//   + CAST(substr(strftime('%f','now'),4,3) AS INTEGER))"
// Fresh SQL fragment per use; contains no parameters.
const nowSql = () =>
  sql`(CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))`;

// R3 store.mjs: const valid = `id=1 AND scope=? AND revoked IS NULL
//   AND expires>${now} AND attempts=0`
const validSql = (scope: string) =>
  sql`id=1 AND scope=${scope} AND revoked IS NULL AND expires>${nowSql()} AND attempts=0`;

// Fixed fictional bodies. The initial body carries Chinese, a single quote,
// a double quote and SQL-looking punctuation to prove real parameter binding.
const initialBody = () =>
  JSON.stringify({ records: [], steps: [], pending: null, probe: "中文'单引号\"双引号;-- 绑定值" });
const markerBody = (marker: "A" | "B") =>
  JSON.stringify({ marker, probe: marker === "A" ? "甲'A 中文标记" : "乙'B 中文标记" });
const lateBody = () => JSON.stringify({ marker: "late", probe: "迟到'更新不应生效" });

// Exactly 524288 UTF-8 bytes of valid JSON, deterministic so an independent
// call can recompute the expected digest without storing it anywhere else.
function largeBody(): string {
  const head = `{"probe":${JSON.stringify("中文'五百一十二KiB正文\"虚构")},"filler":"`;
  const tail = `"}`;
  const fixed = new TextEncoder().encode(head + tail).length;
  return head + "a".repeat(LARGE_BYTES - fixed) + tail;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const utf8Bytes = (text: string) => new TextEncoder().encode(text).length;
const callAlias = async (ctx: Ctx) => ctx.invocationId ? (await sha256Hex(ctx.invocationId)).slice(0, 24) : "";
function namespace(ctx: Ctx) {
  const viewer = ctx.viewer;
  if (viewer?.source !== "local" || ownerState(ctx) !== "owner") throw Error("owner-required");
  return sha256Hex(JSON.stringify(["r5", ctx.slug, target.build, viewer.ownerUserId]));
}
const aliasOf = (scope: string) => sha256Hex("run|" + scope);
const startContext = async (ctx: Ctx) => sha256Hex("start|" + await namespace(ctx));
const proofSchema = z.object({ publicKey: z.string().max(130), signature: z.string().max(128) });

function decodeHex(hex: string, size: number) {
  if (hex.length !== size * 2 || !/^[0-9a-f]+$/.test(hex)) throw Error("invalid-proof");
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = parseInt(hex.slice(i*2, i*2+2), 16);
  return bytes;
}

// Derive the operation from the handler. SQL guards each transition even
// when the exact same signed request is delivered more than once.
async function runScope(ctx: Ctx, proof: {publicKey: string; signature: string} | undefined, operation: string) {
  if (!proof?.publicKey.startsWith("04")) throw Error("missing-proof");
  const { publicKey, signature } = proof;
  const scope = (await namespace(ctx)) + "." + (await sha256Hex(publicKey));
  const binding = operation === "startInsert" ? await startContext(ctx) : await aliasOf(scope);
  const bytes = new TextEncoder().encode(JSON.stringify(["r5", binding, operation, publicKey]));
  const key = await crypto.subtle.importKey("raw", decodeHex(publicKey, 65),
    {name: "ECDSA", namedCurve: "P-256"}, false, ["verify"]);
  if (!await crypto.subtle.verify({name: "ECDSA", hash: "SHA-256"}, key, decodeHex(signature, 64), bytes))
    throw Error("invalid-proof");
  return scope;
}

// An owner may inspect or manually close after the originating page is gone.
// A foreign or malformed row must never be treated as an empty database.
async function existingScope(ctx: Ctx, db: Db) {
  const rows = await db.all<Row>(sql`SELECT id,scope FROM mp_r3_db_probe_test LIMIT 2`);
  if (rows.length === 0) return null;
  if (rows.length !== 1 || num(rows[0],"id") !== 1) throw Error("unexpected-table");
  const scope = str(rows[0],"scope");
  if (!scope || !/^[0-9a-f]{64}\.[0-9a-f]{64}$/.test(scope) ||
      !scope.startsWith((await namespace(ctx))+".")) throw Error("scope-mismatch");
  return scope;
}

// Real owner identity from the host-verified LocalViewer (SDK
// server-contract: local daemon authenticated identity with userId,
// ownerUserId, isOwner, delegate, onBehalfOf). Delegates (agent/schedule),
// peers, share tokens, and missing viewers are all denied. No identifier
// is returned to the client.
function ownerState(ctx: Ctx): string {
  if (!target.slug.trim() || !target.build.trim() || !ctx.invocationId?.trim()) return "target-unverified";
  const v = ctx.viewer;
  if (!v) return "viewer-missing";
  if (v.source !== "local" || v.authenticated !== true) return "viewer-not-authenticated-local";
  if (ctx.slug !== target.slug || v.spaceSlug !== target.slug) return "slug-mismatch";
  if (v.delegate || v.onBehalfOf) return "delegate-denied";
  if (!v.isOwner || !v.userId?.trim() || !v.ownerUserId?.trim() || v.userId !== v.ownerUserId) return "owner-required";
  return "owner";
}

const num = (row: Row | undefined, key: string): number | null => {
  const value = row?.[key];
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (typeof value === "bigint" && value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(value);
  return null;
};
const str = (row: Row | undefined, key: string): string | null => {
  const value = row?.[key];
  return typeof value === "string" ? value : null;
};
// Actual driver return shape: row count, enumerable keys, and value types.
const shapeOf = (rows: Row[]) => ({
  rows: rows.length,
  keys: rows[0] ? Object.keys(rows[0]) : [],
  types: rows[0]
    ? Object.entries(rows[0]).map(([k, v]) => `${k}:${v === null ? "null" : typeof v}`)
    : [],
});

const shapeSchema = z.object({
  rows: z.number(),
  keys: z.array(z.string()),
  types: z.array(z.string()),
});
const emptyShape = { rows: 0, keys: [] as string[], types: [] as string[] };

async function dbNowMs(db: Db): Promise<number | null> {
  const rows = await db.all<Row>(sql`SELECT ${nowSql()} AS ms`);
  return num(rows[0], "ms");
}
async function readRow(db: Db, scope: string): Promise<Row | null> {
  const rows = await db.all<Row>(
    sql`SELECT scope,seq,expires,revoked,closed_call,reason,attempts,body,(expires<=${nowSql()}) AS expired FROM mp_r3_db_probe_test WHERE id=1 AND scope=${scope}`,
  );
  return rows[0] ?? null;
}

const stateSchema = z.object({
  tableState: z.string(), // not-read | empty | present | closed
  seq: z.number().nullable(),
  expires: z.number().nullable(),
  revoked: z.number().nullable(),
  reason: z.string().nullable(),
  attempts: z.number().nullable(),
  expired: z.boolean().nullable(),
  closedCallAlias: z.string().nullable(),
  runAlias: z.string().nullable(),
  bodyBytes: z.number().nullable(),
  bodySha256: z.string().nullable(),
  bodyJsonValid: z.boolean().nullable(),
  persisted: z.string().nullable(), // initial | A | B | large | tombstone | other
});
type State = z.infer<typeof stateSchema>;
const notRead: State = {
  tableState: "not-read", seq: null, expires: null, revoked: null, reason: null,
  attempts: null, expired: null, closedCallAlias: null, runAlias: null, bodyBytes: null,
  bodySha256: null, bodyJsonValid: null, persisted: null,
};

async function stateOf(row: Row | null): Promise<State> {
  if (!row) return { ...notRead, tableState: "empty" };
  const closedCallAlias = str(row, "closed_call");
  if (closedCallAlias !== null && !/^[0-9a-f]{24}$/.test(closedCallAlias)) throw Error("bad-alias");
  const body = str(row, "body") ?? "";
  let jsonValid = true;
  try {
    JSON.parse(body);
  } catch {
    jsonValid = false;
  }
  const persisted =
    body === initialBody() ? "initial"
    : body === markerBody("A") ? "A"
    : body === markerBody("B") ? "B"
    : body === largeBody() ? "large"
    : body === JSON.stringify({ tombstone: true }) ? "tombstone"
    : "other";
  return {
    tableState: num(row, "revoked") === null ? "present" : "closed",
    seq: num(row, "seq"),
    expires: num(row, "expires"),
    revoked: num(row, "revoked"),
    reason: str(row, "reason"),
    attempts: num(row, "attempts"),
    expired: num(row, "expired") === null ? null : num(row, "expired") === 1,
    closedCallAlias, runAlias: await aliasOf(String(row.scope)),
    bodyBytes: utf8Bytes(body),
    bodySha256: await sha256Hex(body),
    bodyJsonValid: jsonValid,
    persisted,
  };
}

// Every handler returns fixed codes instead of throwing host text.
async function guard<T extends { ok: boolean; code: string }>(
  fallback: T,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch {
    return { ...fallback, ok: false, code: "host-error" };
  }
}

export const Actions = {
  inspect: defineAction({
    description:
      "Read-only gate inspection: identity state and, only for the verified owner, the disposable test table state. Writes nothing.",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      code: z.string(),
      entryReady: z.literal(false),
      casVerified: z.null(),
      approved: z.null(),
      dispatchCount: z.null(),
      startContext: z.string().nullable(),
      identity: z.string(),
      viewerSource: z.string().nullable(),
      sdkVersionDeclared: z.string(),
      runWindowSeconds: z.number(),
      dbNowMs: z.number().nullable(),
      callAlias: z.string(),
      state: stateSchema,
    }),
    async handler(ctx) {
      const identity = ownerState(ctx);
      const base = {
        ok: true, code: "inspect", entryReady: false as const, casVerified: null,
        approved: null, dispatchCount: null, identity, startContext: null as string | null,
        viewerSource: ctx.viewer?.source ?? null, sdkVersionDeclared: SDK_VERSION_DECLARED, runWindowSeconds: RUN_WINDOW_MS / 1000,
        dbNowMs: null as number | null, callAlias: await callAlias(ctx), state: notRead,
      };
      // Without the verified owner, the database is not touched at all.
      if (identity !== "owner") return base;
      return guard(base, async () => {
        const db = ctx.db<typeof schema>();
        const scope = await existingScope(ctx, db);
        return {
          ...base,
          startContext: await startContext(ctx),
          dbNowMs: await dbNowMs(db),
          state: await stateOf(scope ? await readRow(db, scope) : null),
        };
      });
    },
  }),

  startInsert: defineAction({
    description:
      "Owner-only, phrase-gated first step of the single run: database millisecond time, conditional INSERT RETURNING with Chinese/quote bound values, and a duplicate insert expected to return zero rows.",
    request: z.object({ phrase: z.string().max(64), proof: proofSchema }),
    response: z.object({
      ok: z.boolean(),
      code: z.string(),
      callAlias: z.string(),
      dbNowMs: z.number().nullable(),
      expires: z.number().nullable(),
      runAlias: z.string().nullable(),
      insert: shapeSchema,
      insertSeq: z.number().nullable(),
      duplicate: shapeSchema,
      bodyExact: z.boolean().nullable(),
      bodyBytes: z.number().nullable(),
      bodySha256: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const base = {
        ok: false, code: "denied", callAlias: await callAlias(ctx),
        dbNowMs: null as number | null, expires: null as number | null,
        runAlias: null as string | null,
        insert: emptyShape, insertSeq: null as number | null, duplicate: emptyShape,
        bodyExact: null as boolean | null, bodyBytes: null as number | null,
        bodySha256: null as string | null,
      };
      const identity = ownerState(ctx);
      if (identity !== "owner") return { ...base, code: identity };
      if (args.phrase !== START_PHRASE) return { ...base, code: "phrase-mismatch" };
      return guard(base, async () => {
        const db = ctx.db<typeof schema>();
        const scope = await runScope(ctx, args.proof, "startInsert");
        if (await existingScope(ctx, db)) return { ...base, code: "already-used" };
        const ms = await dbNowMs(db);
        if (ms === null) return { ...base, code: "db-time-unreadable" };
        const expires = ms + RUN_WINDOW_MS;
        const body = initialBody();
        // R3 store.mjs start(), table renamed only:
        // INSERT INTO t(id,scope,seq,expires,attempts,body)
        //   SELECT 1,?,0,?,0,? WHERE ?>now AND ?<=now+86400000
        //   ON CONFLICT(id) DO NOTHING RETURNING seq
        const insertOnce = () =>
          db.all<Row>(
            sql`INSERT INTO mp_r3_db_probe_test(id,scope,seq,expires,attempts,body) SELECT 1,${scope},0,${expires},0,${body} WHERE ${expires}>${nowSql()} AND ${expires}<=${nowSql()}+86400000 ON CONFLICT(id) DO NOTHING RETURNING seq`,
          );
        const inserted = await insertOnce();
        const duplicate = await insertOnce();
        const row = await readRow(db, scope);
        const readBody = row ? str(row, "body") : null;
        const ok =
          inserted.length === 1 && num(inserted[0], "seq") === 0 &&
          duplicate.length === 0 && readBody === body;
        return {
          ...base,
          ok,
          runAlias: ok ? await aliasOf(scope) : null,
          code: ok ? "insert-observed" : "insert-unexpected",
          dbNowMs: ms,
          expires,
          insert: shapeOf(inserted),
          insertSeq: num(inserted[0], "seq"),
          duplicate: shapeOf(duplicate),
          bodyExact: readBody === null ? null : readBody === body,
          bodyBytes: readBody === null ? null : utf8Bytes(readBody),
          bodySha256: readBody === null ? null : await sha256Hex(readBody),
        };
      });
    },
  }),

  casUpdate: defineAction({
    description:
      "Owner-only conditional UPDATE RETURNING from the fixed old sequence 0 with a fixed A or B marker; the client dispatches both calls concurrently.",
    request: z.object({ proof: proofSchema, marker: z.enum(["A", "B"]) }),
    response: z.object({
      ok: z.boolean(),
      code: z.string(),
      marker: z.string(),
      callAlias: z.string(),
      serverStartMs: z.number(),
      serverEndMs: z.number(),
      update: shapeSchema,
      seq: z.number().nullable(),
    }),
    async handler(ctx, args) {
      const serverStartMs = Date.now();
      const base = {
        ok: false, code: "denied", marker: args.marker, callAlias: await callAlias(ctx),
        serverStartMs, serverEndMs: serverStartMs, update: emptyShape,
        seq: null as number | null,
      };
      const identity = ownerState(ctx);
      if (identity !== "owner") return { ...base, code: identity, serverEndMs: Date.now() };
      return guard(base, async () => {
        const db = ctx.db<typeof schema>();
        const scope = await runScope(ctx, args.proof, "cas:" + args.marker);
        if (await existingScope(ctx,db) !== scope) return {...base,code:"wrong-run"};
        // R3 commit() shape at the fixed old sequence: one statement,
        // UPDATE t SET seq=seq+1,body=? WHERE valid AND seq=? RETURNING seq
        const rows = await db.all<Row>(
          sql`UPDATE mp_r3_db_probe_test SET seq=seq+1,body=${markerBody(args.marker)} WHERE ${validSql(scope)} AND seq=${0} RETURNING seq`,
        );
        return {
          ...base,
          ok: true, // the call ran; win/lose is read from row count by the client
          code: rows.length === 1 ? "cas-won" : rows.length === 0 ? "cas-zero-rows" : "cas-unexpected",
          serverEndMs: Date.now(),
          update: shapeOf(rows),
          seq: num(rows[0], "seq"),
        };
      });
    },
  }),

  readState: defineAction({
    description:
      "Owner-only independent read of the disposable record: sequence, expiry, revocation, body bytes and digest, never the body itself.",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      code: z.string(),
      callAlias: z.string(),
      dbNowMs: z.number().nullable(),
      state: stateSchema,
    }),
    async handler(ctx) {
      const base = {
        ok: false, code: "denied", callAlias: await callAlias(ctx),
        dbNowMs: null as number | null, state: notRead,
      };
      const identity = ownerState(ctx);
      if (identity !== "owner") return { ...base, code: identity };
      return guard(base, async () => {
        const db = ctx.db<typeof schema>();
        const scope = await existingScope(ctx, db);
        return {
          ...base, ok: true, code: "read",
          dbNowMs: await dbNowMs(db),
          state: await stateOf(scope ? await readRow(db, scope) : null),
        };
      });
    },
  }),

  writeLarge: defineAction({
    description:
      "Owner-only conditional update writing the fixed fictional 524288-byte UTF-8 JSON body at sequence 1, RETURNING the new sequence.",
    request: z.object({ proof: proofSchema }),
    response: z.object({
      ok: z.boolean(),
      code: z.string(),
      callAlias: z.string(),
      update: shapeSchema,
      seq: z.number().nullable(),
      expectedBytes: z.number(),
      expectedSha256: z.string(),
    }),
    async handler(ctx, args) {
      const body = largeBody();
      const base = {
        ok: false, code: "denied", callAlias: await callAlias(ctx), update: emptyShape,
        seq: null as number | null, expectedBytes: utf8Bytes(body),
        expectedSha256: await sha256Hex(body),
      };
      const identity = ownerState(ctx);
      if (identity !== "owner") return { ...base, code: identity };
      return guard(base, async () => {
        const db = ctx.db<typeof schema>();
        const scope = await runScope(ctx, args.proof, "writeLarge");
        const rows = await db.all<Row>(
          sql`UPDATE mp_r3_db_probe_test SET seq=seq+1,body=${body} WHERE ${validSql(scope)} AND seq=${1} RETURNING seq`,
        );
        const ok = rows.length === 1 && num(rows[0], "seq") === 2;
        return {
          ...base, ok, code: ok ? "large-written" : "large-unexpected",
          update: shapeOf(rows), seq: num(rows[0], "seq"),
        };
      });
    },
  }),

  expiredUpdate: defineAction({
    description:
      "Owner-only conditional update attempted after the real expiry; the valid-condition expiry check is expected to return zero rows.",
    request: z.object({ proof: proofSchema }),
    response: z.object({
      ok: z.boolean(),
      code: z.string(),
      callAlias: z.string(),
      dbNowMs: z.number().nullable(),
      expires: z.number().nullable(),
      update: shapeSchema,
    }),
    async handler(ctx, args) {
      const base = {
        ok: false, code: "denied", callAlias: await callAlias(ctx),
        dbNowMs: null as number | null, expires: null as number | null, update: emptyShape,
      };
      const identity = ownerState(ctx);
      if (identity !== "owner") return { ...base, code: identity };
      return guard(base, async () => {
        const db = ctx.db<typeof schema>();
        const scope = await runScope(ctx, args.proof, "expiredUpdate");
        const before = await readRow(db, scope);
        const ms = await dbNowMs(db);
        const expires = before ? num(before, "expires") : null;
        if (!before || before.revoked !== null || num(before,"attempts") !== 0 ||
            num(before,"seq") !== 2 || before.body !== largeBody()) return {...base,code:"stage-mismatch"};
        if (ms === null || expires === null || ms <= expires) {
          return { ...base, code: "not-yet-expired", dbNowMs: ms, expires };
        }
        const rows = await db.all<Row>(
          sql`UPDATE mp_r3_db_probe_test SET seq=seq+1,body=${lateBody()} WHERE ${validSql(scope)} AND seq=${2} RETURNING seq`,
        );
        const after = await readRow(db, scope);
        if (!after || after.revoked !== null || num(after,"attempts") !== 0 ||
            num(after,"seq") !== 2 || num(after,"expires") !== expires || after.body !== before.body)
          return {...base,code:"expiry-inconclusive"};
        return {
          ...base, ok: rows.length === 0,
          code: rows.length === 0 ? "expiry-zero-rows" : "expiry-unexpected",
          dbNowMs: ms, expires, update: shapeOf(rows),
        };
      });
    },
  }),

  closeProbe: defineAction({
    description:
      "Owner-only permanent closure: one statement sets revocation time, closing call, reason and sequence together, or writes a closed tombstone if no record exists.",
    request: z.object({
      reason: z.enum(["finished", "failed", "owner-closed"]),
      proof: proofSchema.optional(),
      phrase: z.string().max(64).optional(),
      expectedRun: z.string().nullable().optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      code: z.string(),
      callAlias: z.string(),
      mode: z.string(), runAlias: z.string().nullable(),
      close: shapeSchema, seq: z.number().nullable(), revoked: z.number().nullable(),
      reason: z.string().nullable(), bodyBytes: z.number().nullable(), bodySha256: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const alias = await callAlias(ctx);
      const base = {
        ok:false, code:"denied", callAlias:alias, mode:"none", close:emptyShape,
        seq:null as number|null, revoked:null as number|null, reason:null as string|null,
        runAlias:null as string|null, bodyBytes:null as number|null, bodySha256:null as string|null,
      };
      if (ownerState(ctx) !== "owner") return base;
      const manual = args.reason === "owner-closed";
      if (manual ? args.phrase !== CLOSE_PHRASE || args.proof !== undefined : args.reason !== "finished" || !args.proof)
        return {...base,code:"close-denied"};
      return guard(base, async () => {
        const db = ctx.db<typeof schema>();
        const scope = manual ? await existingScope(ctx,db) : await runScope(ctx, args.proof, "close:finished");
        if (manual && args.expectedRun !== (scope ? await aliasOf(scope) : null)) return {...base,code:"stale-inspection"};
        if (!manual && (!scope || scope !== await existingScope(ctx,db))) return {...base,code:"wrong-run"};
        const key = scope ?? (await namespace(ctx)) + "." + (await sha256Hex("tombstone|" + base.callAlias));
        const row = scope ? await readRow(db,key) : null;
        if (scope && (!row || row.revoked !== null)) return {...base,code:"not-active"};
        const body = row ? str(row,"body") : JSON.stringify({tombstone:true});
        const seq = row ? num(row,"seq") : -1;
        if (!body || seq === null || (!manual && (seq !== 2 || body !== largeBody())))
          return {...base,code:"stage-mismatch"};
        const stage = manual ? sql`1=1` : sql`seq=2 AND attempts=0 AND expires<=${nowSql()}`;
        const rows = row
          ? await db.all<Row>(sql`UPDATE mp_r3_db_probe_test
              SET revoked=${nowSql()},closed_call=${alias},reason=${args.reason},seq=seq+1
              WHERE id=1 AND scope=${key} AND revoked IS NULL AND seq=${seq} AND body=${body}
              AND ${stage} RETURNING seq,revoked,reason,closed_call`)
          : await db.all<Row>(sql`INSERT INTO mp_r3_db_probe_test(id,scope,seq,expires,revoked,closed_call,reason,attempts,body)
              SELECT 1,${key},0,${nowSql()},${nowSql()},${alias},${args.reason},0,${body}
              ON CONFLICT(id) DO NOTHING RETURNING seq,revoked,reason,closed_call`);
        const revoked = num(rows[0],"revoked");
        const ok = rows.length===1 && num(rows[0],"seq")===seq+1 && revoked!==null &&
          rows[0].reason===args.reason && rows[0].closed_call===alias;
        return {...base,ok,code:ok?"closed":"close-unproven",mode:row?"update":"tombstone",
          close:shapeOf(rows),seq:num(rows[0],"seq"),revoked,reason:str(rows[0],"reason"),
          runAlias:await aliasOf(key),bodyBytes:utf8Bytes(body),bodySha256:await sha256Hex(body)};
      });
    },
  }),

  lateUpdate: defineAction({
    description:
      "Owner-only late conditional update after closure, expected to return zero rows at any sequence.",
    request: z.object({ proof: proofSchema }),
    response: z.object({
      ok: z.boolean(),
      code: z.string(),
      callAlias: z.string(),
      update: shapeSchema,
    }),
    async handler(ctx, args) {
      const base = {
        ok: false, code: "denied", callAlias: await callAlias(ctx), update: emptyShape,
      };
      const identity = ownerState(ctx);
      if (identity !== "owner") return { ...base, code: identity };
      return guard(base, async () => {
        const db = ctx.db<typeof schema>();
        const scope = await runScope(ctx, args.proof, "lateUpdate");
        const existing = await readRow(db, scope);
        if (!existing || num(existing, "revoked") === null) return { ...base, code: "not-closed" };
        const rows = await db.all<Row>(
          sql`UPDATE mp_r3_db_probe_test SET seq=seq+1,body=${lateBody()} WHERE ${validSql(scope)} RETURNING seq`,
        );
        return {
          ...base, ok: rows.length === 0,
          code: rows.length === 0 ? "late-zero-rows" : "late-unexpected",
          update: shapeOf(rows),
        };
      });
    },
  }),
} satisfies ActionsModule;
