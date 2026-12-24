import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";

const FIELDS = actionFields<typeof Actions>();

// Default-closed, single-run database contract probe. This page never
// writes on load: the only load call is a read-only inspection, and the
// run starts only when the verified owner types the exact phrase and
// presses the button. No statement text, scope, sequence, or body exists
// in the client; every step is a fixed server action.

const START_PHRASE = "启动一次数据库验证";
const CLOSE_PHRASE = "关闭测试权限";

type StepStatus = "wait" | "run" | "pass" | "fail" | "skip";
type Step = { id: string; label: string; status: StepStatus; detail: string };

const INITIAL_STEPS: Step[] = [
  { id: "insert", label: "1 · 数据库毫秒时间、中文与引号绑定、条件插入返回序号、重复插入零行", status: "wait", detail: "" },
  { id: "cas", label: "2 · 两次独立调用并发提交同一旧序号：一笔返回新序号、一笔零行", status: "wait", detail: "" },
  { id: "casRead", label: "3 · 独立只读调用核对持久标记与胜方一致", status: "wait", detail: "" },
  { id: "large", label: "4 · 524288 字节完整 JSON 正文写入", status: "wait", detail: "" },
  { id: "largeRead", label: "5 · 独立读回大正文，比较字节数与摘要", status: "wait", detail: "" },
  { id: "expiry", label: "6 · 等待真实到期后，条件更新被拒绝（零行）", status: "wait", detail: "" },
  { id: "close", label: "7 · 撤权与关闭同条语句生效", status: "wait", detail: "" },
  { id: "late", label: "8 · 迟到更新零行", status: "wait", detail: "" },
  { id: "final", label: "9 · 新调用复读持久终态", status: "wait", detail: "" },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function App() {
  const queryClient = useQueryClient();
  const inspect = useQuery({ queryKey: ["inspect"], queryFn: () => api.inspect({}) });
  const [phrase, setPhrase] = useState("");
  const [phraseError, setPhraseError] = useState("");
  const [steps, setSteps] = useState<Step[]>(INITIAL_STEPS);
  const [running, setRunning] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [report, setReport] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const startedRef = useRef(false);

  const data = inspect.data;
  const isOwner = data?.ok === true && data.identity === "owner";
  const tableState = data?.state.tableState;

  const setStep = (id: string, status: StepStatus, detail = "") =>
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, status, detail } : s)));

  function confirmed(
    close: Awaited<ReturnType<typeof api.closeProbe>> | null,
    final: Awaited<ReturnType<typeof api.readState>> | null,
    reason: "finished" | "owner-closed",
  ) {
    if (!close?.ok || !final?.ok || !close.callAlias || !final.callAlias ||
        close.callAlias === final.callAlias || close.reason !== reason ||
        !close.runAlias || !close.revoked || !Number.isSafeInteger(close.seq) ||
        !close.bodySha256 || !close.bodyBytes || close.close?.rows !== 1 || !final.state) return false;
    const state = final.state;
    return state.tableState === "closed" && state.reason === reason &&
      state.runAlias === close.runAlias && state.closedCallAlias === close.callAlias &&
      state.seq === close.seq && state.revoked === close.revoked &&
      state.bodyJsonValid === true && state.bodyBytes === close.bodyBytes &&
      state.bodySha256 === close.bodySha256;
  }

  async function run() {
    if (startedRef.current || running) return;
    if (phrase !== START_PHRASE) {
      setPhraseError(`启动需要完整输入：${START_PHRASE}`);
      return;
    }
    startedRef.current = true;
    setPhraseError("");
    setCopyStatus("");
    setRunning(true);
    setNotice("运行中。请保持本页打开；到期核对需要等待约两分钟。");

    const evidence: Record<string, unknown> = {
      kind: "musepot-v1.0.23-r5-db-probe-run",
      entryReady: false,
      casVerified: null,
      approved: null,
      dispatchCount: null,
      dispatchNote:
        "平台派发计量不可读，保持未知；接线源码无外发调用点，attempts 列不作为派发证明。",
      autocommitNote:
        "每笔写为单条语句、无事务与批处理；后续独立调用读到持久值与自动提交一致，但宿主保证仍未知。",
      unknowns: [
        "宿主单语句自动提交的正式保证",
        "宿主是否在服务端串行化并发动作",
        "平台派发计数",
        "R3 后台、媒体与完整安装（本探针不判定）",
      ],
      inspectBefore: data
        ? {
            identity: data.identity, viewerSource: data.viewerSource,
            sdkVersionDeclared: data.sdkVersionDeclared,
            tableState: data.state.tableState,
          }
        : null,
      steps: {} as Record<string, unknown>,
      firstBlocker: null as string | null,
    };
    const log = evidence.steps as Record<string, unknown>;
    evidence.unexpiredRevocation = null;
    let current = "insert";

    const fail = async (stepId: string, code: string) => {
      if (!evidence.firstBlocker) evidence.firstBlocker = `${stepId}:${code}`;
      setStep(stepId, "fail", code);
      setSteps((prev) => prev.map((s) => (s.status === "wait" && s.id !== "final" ? { ...s, status: "skip" } : s)));
      // A failure gives no authority to close a different page's test.
      const observed = await api.readState({}).catch(() => null);
      log.failureRead = observed;
      evidence.result = observed?.ok && observed.state?.expired === true &&
        observed.state.revoked === null ? "expired-not-revoked" : "close-unproven";
      setStep("final", "fail", String(evidence.result));
      finish(evidence, evidence.result === "expired-not-revoked"
        ? "验证已中止。测试已到期，尚未撤权。"
        : "验证已中止，关闭未证实。请保留报告。");
    };

    const finish = (ev: Record<string, unknown>, message: string) => {
      setReport(JSON.stringify(ev, null, 2));
      setNotice(message);
      setRunning(false);
      setCountdown(null);
      void queryClient.invalidateQueries({ queryKey: ["inspect"] });
    };

    try {
      // 1 · insert
      current = "insert"; setStep("insert", "run");
      if (!data?.startContext) return await fail("insert", "missing-context");
      // The private key never leaves this invocation of run().
      const pair = await crypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, false, ["sign", "verify"]);
      if (pair.privateKey.extractable) return await fail("insert", "unsafe-key");
      const hex = (buffer: ArrayBuffer) => [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, "0")).join("");
      const publicKey = hex(await crypto.subtle.exportKey("raw", pair.publicKey));
      const sign = async (binding: string, operation: string) => {
        const bytes = new TextEncoder().encode(JSON.stringify(["r5", binding, operation, publicKey]));
        const signature = hex(await crypto.subtle.sign({name: "ECDSA", hash: "SHA-256"}, pair.privateKey, bytes));
        return {publicKey, signature};
      };
      const startProof = await sign(data.startContext, "startInsert");
      const t0 = Date.now();
      const insert = await api.startInsert({ phrase, proof: startProof });
      log.insert = insert;
      if (!insert.ok || !insert.runAlias || insert.expires === null || insert.dbNowMs === null)
        return await fail("insert", insert.ok ? "missing-run" : insert.code);
      setStep("insert", "pass", `插入 ${insert.insert.rows} 行 · 序号 ${insert.insertSeq} · 重复 ${insert.duplicate.rows} 行 · 绑定正文一致 ${String(insert.bodyExact)}`);
      const clockOffset = insert.dbNowMs - t0; // db time minus client time, approx.

      // 2 · concurrent CAS: both calls dispatched before either resolves
      current = "cas"; setStep("cas", "run");
      const runAlias = insert.runAlias;
      const prove = (operation: string) => sign(runAlias, operation);
      const [proofA, proofB] = await Promise.all([prove("cas:A"), prove("cas:B")]);
      const dispatchA = Date.now();
      const promiseA = api.casUpdate({ proof: proofA, marker: "A" });
      const dispatchB = Date.now();
      const promiseB = api.casUpdate({ proof: proofB, marker: "B" });
      const [a, b] = await Promise.all([promiseA, promiseB]);
      const winner = a.update.rows === 1 ? a : b.update.rows === 1 ? b : null;
      const loser = winner === a ? b : a;
      evidence.concurrency = {
        mode: "client-concurrent-dispatch",
        hostSerialization: "unknown",
        clientDispatchMs: { A: dispatchA, B: dispatchB },
        serverWindows: {
          A: [a.serverStartMs, a.serverEndMs],
          B: [b.serverStartMs, b.serverEndMs],
        },
        serverWindowsOverlap: a.serverStartMs <= b.serverEndMs && b.serverStartMs <= a.serverEndMs,
        distinctCalls: a.callAlias !== b.callAlias,
      };
      log.cas = { A: a, B: b };
      if (!a.ok || !b.ok || a.marker !== "A" || b.marker !== "B" ||
          !a.callAlias || !b.callAlias || a.callAlias === b.callAlias ||
          !winner || winner.seq !== 1 || loser.update.rows !== 0 || loser.seq !== null) return await fail("cas", "cas-unexpected");
      setStep("cas", "pass", `胜方 ${winner.marker} · 新序号 ${winner.seq} · 另一笔 0 行 · 两次调用独立 ${String(a.callAlias !== b.callAlias)}`);

      // 3 · independent read
      current = "casRead"; setStep("casRead", "run");
      const casRead = await api.readState({});
      log.casRead = casRead;
      if (!casRead.ok || !casRead.callAlias || [a.callAlias,b.callAlias].includes(casRead.callAlias) ||
          casRead.state.runAlias !== insert.runAlias || casRead.state.persisted !== winner.marker || casRead.state.seq !== 1) {
        return await fail("casRead", "persisted-marker-mismatch");
      }
      setStep("casRead", "pass", `持久标记 ${casRead.state.persisted} · 序号 ${casRead.state.seq}`);

      // 4-5 · large body write + independent read-back
      current = "large"; setStep("large", "run");
      const large = await api.writeLarge({proof: await prove("writeLarge")});
      log.large = large;
      if (!large.ok) return await fail("large", large.code);
      setStep("large", "pass", `${large.expectedBytes} 字节 · 序号 ${large.seq}`);

      current = "largeRead"; setStep("largeRead", "run");
      const largeRead = await api.readState({});
      log.largeRead = largeRead;
      if (
        !largeRead.ok || !large.callAlias || !largeRead.callAlias || largeRead.callAlias === large.callAlias ||
        largeRead.state.runAlias !== insert.runAlias || largeRead.state.bodyBytes !== 524288 ||
        largeRead.state.bodySha256 !== large.expectedSha256 ||
        largeRead.state.bodyJsonValid !== true || largeRead.state.seq !== 2
      ) return await fail("largeRead", "large-readback-mismatch");
      setStep("largeRead", "pass", `读回 ${largeRead.state.bodyBytes} 字节 · 摘要一致 · JSON 完整`);

      // 6 · real expiry
      current = "expiry"; setStep("expiry", "run");
      const targetClientMs = insert.expires - clockOffset + 3000;
      while (Date.now() < targetClientMs) {
        setCountdown(Math.max(0, Math.ceil((targetClientMs - Date.now()) / 1000)));
        await sleep(500);
      }
      setCountdown(null);
      let expiry = await api.expiredUpdate({proof: await prove("expiredUpdate")});
      for (let i = 0; expiry.code === "not-yet-expired" && i < 6; i += 1) {
        await sleep(5000);
        expiry = await api.expiredUpdate({proof: await prove("expiredUpdate")});
      }
      log.expiry = expiry;
      if (!expiry.ok || expiry.update.rows !== 0 || expiry.expires !== insert.expires)
        return await fail("expiry", expiry.ok ? "expiry-inconclusive" : expiry.code);
      setStep("expiry", "pass", `到期后更新 ${expiry.update.rows} 行`);

      // 7-9 · close, late update, fresh final read
      current = "close"; setStep("close", "run");
      const close = await api.closeProbe({ reason: "finished", proof: await prove("close:finished") });
      log.close = close;
      if (!close.ok || close.runAlias !== insert.runAlias || close.reason !== "finished" ||
          close.seq !== 3 || !close.callAlias || !close.revoked)
        return await fail("close", close.ok ? "close-unproven" : close.code);
      setStep("close", "pass", `同条语句返回序号 ${close.seq} · 撤权时间已写 · 原因 ${close.reason}`);

      current = "late"; setStep("late", "run");
      const late = await api.lateUpdate({proof: await prove("lateUpdate")});
      log.late = late;
      if (!late.ok || late.update.rows !== 0) return await fail("late", late.ok ? "late-unexpected" : late.code);
      setStep("late", "pass", `迟到更新 ${late.update.rows} 行`);

      current = "final"; setStep("final", "run");
      const final = await api.readState({});
      log.final = final;
      const finalOk = confirmed(close, final, "finished") && close.mode === "update" &&
        close.runAlias === insert.runAlias && close.seq === 3 &&
        close.revoked !== null && close.revoked >= insert.expires &&
        final.state.expires === insert.expires && final.state.attempts === 0 &&
        final.state.bodyBytes === 524288 && final.state.bodySha256 === large.expectedSha256 &&
        final.state.expired === true;
      if (!finalOk) return await fail("final", "final-state-unexpected");
      setStep("final", "pass", `已关闭 · 序号 ${final.state.seq} · 正文仍为大正文摘要`);
      evidence.result = "database-contract-observations-complete";
      finish(evidence, "运行完成，测试权限已永久关闭。请复制下方报告回传；本结果不判定 R3 后台、媒体或完整安装。");
    } catch {
      await fail(current, "client-call-failed");
    }
  }

  async function closeWithoutRun() {
    if (phrase !== CLOSE_PHRASE) {
      setPhraseError(`关闭需要完整输入：${CLOSE_PHRASE}`);
      return;
    }
    setPhraseError("");
    setCopyStatus("");
    setRunning(true);
    if (!data?.ok || data.identity !== "owner") { setRunning(false); return; }
    const close = await api.closeProbe({ reason: "owner-closed", phrase, expectedRun: data.state.runAlias }).catch(() => null);
    const final = await api.readState({}).catch(() => null);
    const ok = confirmed(close, final, "owner-closed") &&
      (close?.mode === "tombstone" ? close.seq === 0 && !data?.state.runAlias :
        close?.mode === "update" && (!data?.state.runAlias || data.state.runAlias === close.runAlias));
    const previous = report ? JSON.parse(report) : null;
    setReport(JSON.stringify({
      kind:"musepot-v1.0.23-r5-db-probe-owner-close", entryReady:false,
      casVerified:null, approved:null, dispatchCount:null, close, final,
      result:ok ? "closed" : "close-unproven",
      previousReport:previous?.kind === "musepot-v1.0.23-r5-db-probe-run"
        ? previous : previous?.previousReport ?? null,
    }, null, 2));
    setNotice(ok ? "已复读确认手动关闭。" : "关闭未证实，请保留报告。");
    setRunning(false);
    void queryClient.invalidateQueries({ queryKey: ["inspect"] });
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-3xl px-4 pb-10 pt-6">
        <p className="font-mono text-xs text-[var(--dim)]">MusePot v1.0.23 R5 · 隔离数据库验证 · 唯一一次</p>
        <h1 className="mt-2 text-2xl font-semibold leading-snug">隔离数据库验证</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--dim)]">
          只验证 R3 所需的数据库契约：毫秒时间与绑定值、条件插入与重复零行、并发条件更新、
          512 KiB 正文、真实到期、单语句撤权关闭与迟到更新。无正式控制行、无业务数据、
          不调用外部服务。结果不判定 R3 后台、媒体或完整安装。
        </p>

        <section aria-label="门禁状态" className="mt-6 rounded-[var(--radius)] bg-[var(--surface)] p-4">
          {inspect.isPending && <p className="text-sm">只读检查中…</p>}
          {inspect.isError && <p className="text-sm text-[#e05c4c]">本次只读检查失败，请保留已有报告。</p>}
          {data && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 font-mono text-sm sm:grid-cols-3">
              <Readout label="业务入口" value="entryReady=false" tone="amber" />
              <Readout label="身份" value={data.identity} tone={isOwner ? "teal" : "red"} />
              <Readout label="测试表" value={tableState === "closed" ? "已记录撤权" : tableState ?? "—"} tone={tableState === "empty" || tableState === "closed" ? "amber" : "red"} />
              <Readout label="casVerified" value="null" />
              <Readout label="approved" value="null" />
              <Readout label="派发计数" value="null（未知）" />
              <Readout label="预期 SDK" value={data.sdkVersionDeclared} />
              <Readout label="运行窗口" value={`${data.runWindowSeconds} 秒`} />
              <Readout label="序号" value={data.state.seq === null ? "—" : String(data.state.seq)} />
            </dl>
          )}
          {data && data.identity !== "owner" && (
            <p className="mt-4 text-sm leading-6 text-[var(--dim)]">
              当前无法确认测试目标或所有者身份（{data.identity}）。未读数据库，启动已禁用。
            </p>
          )}
          {data && !data.ok && <p role="alert">无法核对当前记录，写入已停止。</p>}
          {data && isOwner && tableState === "closed" && (
            <p className="mt-4 text-sm leading-6 text-[var(--dim)]">
              只读观察到撤权记录（{data.state.reason ?? "—"}）。完整关闭结论以本次独立复读为准。
            </p>
          )}
          {data && isOwner && tableState === "present" && !running && (
            <p className="mt-4 text-sm leading-6 text-[#e0a63c]">
              {data.state.expired ? "已到期，尚未撤权。" : "已有未关闭的测试记录。"}不能重新启动。可在下方输入关闭短语永久关闭。
            </p>
          )}
        </section>

        {isOwner && tableState !== "closed" && (
          <section aria-label="启动或关闭" className="mt-6">
            <label htmlFor="phrase" className="text-sm font-medium">
              确认短语
            </label>
            <p className="mt-1 text-sm leading-6 text-[var(--dim)]">
              复核回传的接线源码并另行确认后，输入「{START_PHRASE}」启动唯一一次运行（约两分钟，
              含真实到期等待）；或输入「{CLOSE_PHRASE}」手动关闭。空表也会写入永久关闭记录。失败时只读复核，不自动关闭。
            </p>
            <input
              {...FIELDS.startInsert.phrase}
              id="phrase"
              aria-label="确认短语"
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              disabled={running}
              autoComplete="off"
              className="mt-3 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-base"
              placeholder="完整输入确认短语"
            />
            {phraseError && <p role="alert" className="mt-2 text-sm text-[#e05c4c]">{phraseError}</p>}
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void run()}
                disabled={running || startedRef.current || tableState !== "empty"}
                className="rounded-[var(--radius)] bg-[var(--accent)] px-5 py-3 font-medium text-[var(--on-accent)] disabled:opacity-40"
              >
                本人启动一次
              </button>
              <button
                type="button"
                onClick={() => void closeWithoutRun()}
                disabled={running}
                className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-5 py-3 font-medium disabled:opacity-40"
              >
                永久关闭测试权限
              </button>
            </div>
          </section>
        )}

        {notice && <p role="status" className="mt-5 text-sm leading-6">{notice}</p>}
        {countdown !== null && (
          <p className="mt-2 font-mono text-3xl" aria-label="到期倒计时">{countdown}s</p>
        )}

        <section aria-label="验证步骤" className="mt-6">
          <ol style={{listStyle:"none", padding:0}} className="space-y-2">
            {steps.map((s) => (
              <li key={s.id} className="flex gap-3 rounded-[var(--radius)] bg-[var(--surface)] p-3">
                <span aria-hidden className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${dot(s.status)}`} />
                <span className="min-w-0">
                  <span className="block text-sm leading-6">{s.label}</span>
                  <span style={{display:"block",marginBottom:8}} className="block font-mono text-xs text-[var(--dim)]">
                    {statusText(s.status)}{s.detail ? ` · ${s.detail}` : ""}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        {report && (
          <section aria-label="脱敏报告" className="mt-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">脱敏报告（仅保留别名与摘要）</h2>
              <button
                type="button"
                className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(report);
                    setCopyStatus("报告已复制。");
                  } catch {
                    setCopyStatus("请手动复制下方报告。");
                  }
                }}
              >
                复制报告
              </button>
            </div>
            {copyStatus && <p aria-live="polite">{copyStatus}</p>}
            <pre className="mt-3 max-h-[480px] overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius)] bg-[var(--surface)] p-3 font-mono text-xs leading-5">{report}</pre>
          </section>
        )}
      </main>
    </div>
  );
}

function Readout({ label, value, tone }: { label: string; value: string; tone?: "amber" | "teal" | "red" }) {
  const color = tone === "amber" ? "text-[#e0a63c]" : tone === "teal" ? "text-[#3ec6a7]" : tone === "red" ? "text-[#e05c4c]" : "";
  return (
    <div>
      <dt className="text-xs text-[var(--dim)]">{label}</dt>
      <dd className={`mt-0.5 break-all ${color}`}>{value}</dd>
    </div>
  );
}
const dot = (s: StepStatus) =>
  s === "pass" ? "bg-[#3ec6a7]" : s === "fail" ? "bg-[#e05c4c]" : s === "run" ? "bg-[#e0a63c]" : "bg-[var(--border)]";
const statusText = (s: StepStatus) =>
  s === "pass" ? "观察通过" : s === "fail" ? "失败" : s === "run" ? "运行中" : s === "skip" ? "未执行" : "待启动";
