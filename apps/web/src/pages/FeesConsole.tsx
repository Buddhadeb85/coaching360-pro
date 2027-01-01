import React, { useEffect, useMemo, useState } from "react";
import {
  createFeePlan,
  FeePlan,
  fetchFeePlans,
  fetchReceipts,
  fetchStudents,
  fetchJournalEntries,
  fetchTrialBalance,
  PaymentMode,
  ReceiptRow,
  recordFeePayment,
  reverseFeePayment,
  StudentSummary,
  JournalEntryRow,
  TrialBalanceResponse,
} from "../api/feesApi";

interface Props {
  token: string;
}

type Tab = "trial-balance" | "receipts" | "plans" | "audit";


const escapeCsv = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const inr = (v: number | string) =>
  "?" + Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const FeesConsole: React.FC<Props> = ({ token }) => {
  const [tab, setTab] = useState<Tab>("trial-balance");
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [plans, setPlans] = useState<FeePlan[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRow[]>([]);
  const [tb, setTb] = useState<TrialBalanceResponse | null>(null);
  const [journals, setJournals] = useState<JournalEntryRow[]>([]);
  const [auditFilter, setAuditFilter] = useState<"ALL" | "FEE_PAYMENT" | "FEE_PAYMENT_REVERSAL">("ALL");
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptRow | null>(null);

  // Reverse modal state
  const [reversalTarget, setReversalTarget] = useState<ReceiptRow | null>(null);
  const [reversalReason, setReversalReason] = useState("Duplicate UPI entry ? refund issued");
  const [reversing, setReversing] = useState(false);

  const [q, setQ] = useState("");
  const [studentId, setStudentId] = useState("");
  const [feePlanId, setFeePlanId] = useState("");
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<PaymentMode>("UPI");
  const [refNo, setRefNo] = useState("");
  const [notes, setNotes] = useState("");
  const [planName, setPlanName] = useState("");
  const [planTotal, setPlanTotal] = useState("");
  const [planInst, setPlanInst] = useState("4");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    if (!token) return [] as ReceiptRow[];
    setErr(null);
    try {
      const [s, p, r, t, j] = await Promise.all([
        fetchStudents(token).catch(() => []),
        fetchFeePlans(token),
        fetchReceipts(token),
        fetchTrialBalance(token),
        fetchJournalEntries(token).catch(() => []),
      ]);
      setStudents(s);
      setPlans(p);
      setReceipts(r);
      setTb(t);
      setJournals(j);
      if (!studentId && s[0]) setStudentId(s[0].id);
      return r;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Load failed");
      return [] as ReceiptRow[];
    }
  };

  useEffect(() => {
    load();
  }, [token]);

  const filtered = useMemo(() => {
    const k = q.trim().toLowerCase();
    return !k
      ? students
      : students.filter((s) =>
          [s.fullName, s.studentCode, s.standard ?? ""].join(" ").toLowerCase().includes(k)
        );
  }, [students, q]);

  const onPay = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const res = await recordFeePayment(token, {
        studentId,
        feePlanId: feePlanId || undefined,
        amount: Number(amount),
        mode,
        referenceNo: refNo || undefined,
        notes: notes || undefined,
      });
      const recNo = res.receipt?.receiptNumber ?? "";
      setMsg("Posted receipt " + recNo);
      setAmount("");
      setRefNo("");
      setNotes("");
      const updated = await load();
      const found = updated?.find((x) => x.receiptNumber === recNo);
      if (found) setSelectedReceipt(found);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Payment failed");
    }
  };

  const onPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const p = await createFeePlan(token, {
        name: planName.trim(),
        totalAmount: Number(planTotal),
        installments: Number(planInst) || 1,
      });
      setMsg("Created plan " + p.name);
      setPlanName("");
      setPlanTotal("");
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Plan failed");
    }
  };


  const exportAuditCsv = () => {
    const filteredJournals = journals.filter(
      (j) => auditFilter === "ALL" || j.sourceType === auditFilter
    );
    const headers = [
      "Entry No",
      "Source Type",
      "Source ID",
      "Created At",
      "Account Code",
      "Account Name",
      "Account Type",
      "Debit (INR)",
      "Credit (INR)",
      "Memo",
    ];
    const rows = filteredJournals.flatMap((j) =>
      j.lines.map((l) => [
        j.entryNo,
        j.sourceType,
        j.sourceId,
        j.createdAt,
        l.account.code,
        l.account.name,
        l.account.type,
        Number(l.debit || 0).toFixed(2),
        Number(l.credit || 0).toFixed(2),
        j.memo,
      ])
    );

    const csv = [headers, ...rows]
      .map((r) => r.map(escapeCsv).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `coaching360-audit-${auditFilter.toLowerCase()}-${stamp}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openReversalModal = (receipt: ReceiptRow) => {
    setErr(null);
    setReversalReason("Duplicate UPI entry ? refund issued");
    setReversalTarget(receipt);
  };

  const onConfirmReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversalTarget) return;
    const trimmed = reversalReason.trim();
    if (!trimmed) {
      setErr("Please enter a reversal/refund reason for the audit log.");
      return;
    }

    setReversing(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await reverseFeePayment(token, reversalTarget.payment.id, trimmed);
      const revNo = res.reversalJournalEntry?.entryNo ?? "";
      setMsg(
        `Reversed receipt ${reversalTarget.receiptNumber} (${res.payment?.status ?? "REVERSED"})${
          revNo ? ` ? journal ${revNo}` : ""
        }.`
      );
      setReversalTarget(null);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to reverse payment.");
    } finally {
      setReversing(false);
    }
  };

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: 24, fontFamily: "system-ui, sans-serif" }}>
      <style>{`@media print { body * { visibility: hidden; } .c360-slip, .c360-slip * { visibility: visible; } .c360-slip { position: fixed; inset: 0; background: #fff; padding: 24px; } .no-print { display: none; } }`}</style>
      <h2>COACHING360 PRO ? Fees &amp; Ledger</h2>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <button onClick={() => setTab("trial-balance")}>Trial Balance</button>
        <button onClick={() => setTab("receipts")}>Receipts ({receipts.length})</button>
        <button onClick={() => setTab("plans")}>Fee Plans ({plans.length})</button>
        <button onClick={() => setTab("audit")}>Journal Audit Trail ({journals.length})</button>
        <button onClick={() => load()}>Refresh</button>
      </div>
      {err && <div style={{ color: "#dc2626", background: "#fef2f2", border: "1px solid #fecaca", padding: 10, borderRadius: 6, marginBottom: 12 }}>{err}</div>}
      {msg && <div style={{ color: "#16a34a", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: 10, borderRadius: 6, marginBottom: 12 }}>{msg}</div>}

      {tab === "trial-balance" && tb && (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", padding: 8 }}>Code</th>
              <th style={{ textAlign: "left", padding: 8 }}>Account</th>
              <th style={{ textAlign: "left", padding: 8 }}>Type</th>
              <th style={{ textAlign: "right", padding: 8 }}>Debit</th>
              <th style={{ textAlign: "right", padding: 8 }}>Credit</th>
              <th style={{ textAlign: "right", padding: 8 }}>Net</th>
            </tr>
          </thead>
          <tbody>
            {tb.accounts.map((a) => (
              <tr key={a.code} style={{ borderTop: "1px solid #e2e8f0" }}>
                <td style={{ padding: 8, fontFamily: "monospace" }}>{a.code}</td>
                <td style={{ padding: 8 }}>{a.name}</td>
                <td style={{ padding: 8 }}>{a.type}</td>
                <td style={{ padding: 8, textAlign: "right" }}>{inr(a.debit)}</td>
                <td style={{ padding: 8, textAlign: "right" }}>{inr(a.credit)}</td>
                <td style={{ padding: 8, textAlign: "right" }}>{inr(a.netBalance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {tab === "receipts" && (
        <>
          <form onSubmit={onPay} style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
            <input placeholder="Search student" value={q} onChange={(e) => setQ(e.target.value)} />
            <select value={studentId} onChange={(e) => setStudentId(e.target.value)} required>
              <option value="">Student</option>
              {filtered.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.studentCode})
                </option>
              ))}
            </select>
            <select value={feePlanId} onChange={(e) => setFeePlanId(e.target.value)}>
              <option value="">Plan (optional)</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input type="number" step="0.01" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            <select value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)}>
              <option value="UPI">UPI</option>
              <option value="CASH">CASH</option>
              <option value="BANK_TRANSFER">BANK_TRANSFER</option>
            </select>
            <input placeholder="UPI Ref" value={refNo} onChange={(e) => setRefNo(e.target.value)} />
            <input placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button type="submit">Collect &amp; Issue</button>
          </form>

          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left", padding: 8 }}>Receipt</th>
                <th style={{ textAlign: "left", padding: 8 }}>Student</th>
                <th style={{ textAlign: "left", padding: 8 }}>Mode</th>
                <th style={{ textAlign: "left", padding: 8 }}>Ref</th>
                <th style={{ textAlign: "right", padding: 8 }}>Amount</th>
                <th style={{ textAlign: "left", padding: 8 }}>Status</th>
                <th style={{ textAlign: "right", padding: 8 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map((r) => {
                const status = r.payment.status || "PAID";
                const isReversed = status === "REVERSED" || status === "REFUNDED";
                return (
                  <tr key={r.id} style={{ borderTop: "1px solid #e2e8f0" }}>
                    <td style={{ padding: 8, fontFamily: "monospace" }}>{r.receiptNumber}</td>
                    <td style={{ padding: 8 }}>{r.payment.student.fullName}</td>
                    <td style={{ padding: 8 }}>{r.payment.mode}</td>
                    <td style={{ padding: 8 }}>{r.payment.referenceNo || "-"}</td>
                    <td style={{ padding: 8, textAlign: "right" }}>{inr(r.payment.amount)}</td>
                    <td style={{ padding: 8 }}>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 600,
                          background: isReversed ? "#fee2e2" : "#dcfce7",
                          color: isReversed ? "#dc2626" : "#16a34a",
                        }}
                      >
                        {status}
                      </span>
                    </td>
                    <td style={{ padding: 8, textAlign: "right", display: "flex", gap: 6, justifyContent: "flex-end" }}>
                      <button type="button" onClick={() => setSelectedReceipt(r)}>
                        Print
                      </button>
                      <button
                        type="button"
                        disabled={isReversed}
                        onClick={() => openReversalModal(r)}
                        style={{
                          color: isReversed ? "#94a3b8" : "#dc2626",
                          cursor: isReversed ? "not-allowed" : "pointer",
                        }}
                      >
                        {isReversed ? "Reversed" : "Reverse"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      {tab === "plans" && (
        <>
          <form onSubmit={onPlan} style={{ display: "flex", gap: 8, marginBottom: 16 }}>
            <input placeholder="Plan name" value={planName} onChange={(e) => setPlanName(e.target.value)} required />
            <input type="number" placeholder="Total" value={planTotal} onChange={(e) => setPlanTotal(e.target.value)} required />
            <input type="number" min={1} value={planInst} onChange={(e) => setPlanInst(e.target.value)} required />
            <button type="submit">Add Plan</button>
          </form>
          <ul>
            {plans.map((p) => (
              <li key={p.id}>
                {p.name} ? {inr(p.totalAmount)} ({p.installments}x)
              </li>
            ))}
          </ul>
        </>
      )}


      {tab === "audit" && (
        <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 16, background: "#fff" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
            <h3 style={{ margin: 0 }}>Journal Audit Trail</h3>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={exportAuditCsv}
                disabled={journals.filter((j) => auditFilter === "ALL" || j.sourceType === auditFilter).length === 0}
                style={{
                  background: "#0f172a",
                  color: "#fff",
                  border: "1px solid #0f172a",
                  borderRadius: 6,
                  padding: "4px 10px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Export CSV
              </button>
              {(["ALL", "FEE_PAYMENT", "FEE_PAYMENT_REVERSAL"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setAuditFilter(f)}
                  style={{
                    fontWeight: auditFilter === f ? 700 : 400,
                    background: auditFilter === f ? "#2563eb" : "#f8fafc",
                    color: auditFilter === f ? "#fff" : "#0f172a",
                    border: "1px solid #cbd5e1",
                    borderRadius: 6,
                    padding: "4px 10px",
                    cursor: "pointer",
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {journals.filter((j) => auditFilter === "ALL" || j.sourceType === auditFilter).length === 0 ? (
            <div style={{ color: "#64748b", fontSize: 14 }}>No journal entries match this filter.</div>
          ) : (
            journals
              .filter((j) => auditFilter === "ALL" || j.sourceType === auditFilter)
              .map((j) => {
                const totalDr = j.lines.reduce((acc, l) => acc + Number(l.debit || 0), 0);
                const totalCr = j.lines.reduce((acc, l) => acc + Number(l.credit || 0), 0);
                const isReversal = j.sourceType === "FEE_PAYMENT_REVERSAL";
                const isBalanced = Math.abs(totalDr - totalCr) < 0.005;

                return (
                  <div
                    key={j.id}
                    style={{
                      border: "1px solid #e2e8f0",
                      borderLeft: `4px solid ${isReversal ? "#dc2626" : "#16a34a"}`,
                      borderRadius: 6,
                      padding: 12,
                      marginBottom: 12,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <div>
                        <strong style={{ fontFamily: "monospace" }}>{j.entryNo}</strong>{" "}
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                            background: isReversal ? "#fee2e2" : "#dcfce7",
                            color: isReversal ? "#dc2626" : "#16a34a",
                          }}
                        >
                          {j.sourceType}
                        </span>
                        <div style={{ fontSize: 13, color: "#334155", marginTop: 4 }}>{j.memo}</div>
                      </div>
                      <div style={{ textAlign: "right", fontSize: 12, color: "#64748b" }}>
                        <div>{new Date(j.createdAt).toLocaleString("en-IN")}</div>
                        <div style={{ color: isBalanced ? "#16a34a" : "#dc2626", fontWeight: 700 }}>
                          {isBalanced ? "Balanced" : "Mismatch"}
                        </div>
                      </div>
                    </div>

                    <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 10, fontSize: 13 }}>
                      <thead>
                        <tr style={{ color: "#64748b", borderBottom: "1px solid #e2e8f0" }}>
                          <th style={{ textAlign: "left", padding: 4 }}>Account</th>
                          <th style={{ textAlign: "right", padding: 4 }}>Debit</th>
                          <th style={{ textAlign: "right", padding: 4 }}>Credit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {j.lines.map((l) => (
                          <tr key={l.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                            <td style={{ padding: 4 }}>
                              <span style={{ fontFamily: "monospace" }}>{l.account.code}</span> ? {l.account.name}
                            </td>
                            <td style={{ padding: 4, textAlign: "right" }}>{inr(l.debit)}</td>
                            <td style={{ padding: 4, textAlign: "right" }}>{inr(l.credit)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })
          )}
        </div>
      )}

      {/* Reversal Reason Modal */}
      {reversalTarget && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 1100,
          }}
          onClick={() => !reversing && setReversalTarget(null)}
        >
          <form
            onSubmit={onConfirmReversal}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 460,
              background: "#fff",
              borderRadius: 10,
              padding: 22,
              boxShadow: "0 20px 45px rgba(0,0,0,0.25)",
              display: "grid",
              gap: 12,
            }}
          >
            <h3 style={{ margin: 0, color: "#dc2626" }}>Reverse Payment ? {reversalTarget.receiptNumber}</h3>
            <div style={{ fontSize: 13, color: "#475569" }}>
              Student: <strong>{reversalTarget.payment.student.fullName}</strong> ? Amount:{" "}
              <strong>{inr(reversalTarget.payment.amount)}</strong>
              <br />
              Posts an offsetting double-entry reversal journal without deleting the receipt.
            </div>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Reason (include &ldquo;refund&rdquo; for REFUNDED status)
              <input
                type="text"
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                required
                style={{ width: "100%", marginTop: 6, padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", boxSizing: "border-box" }}
              />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button type="button" disabled={reversing} onClick={() => setReversalTarget(null)}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={reversing}
                style={{ background: "#dc2626", color: "#fff", border: "none", padding: "8px 14px", borderRadius: 6, fontWeight: 600, cursor: "pointer" }}
              >
                {reversing ? "Reversing..." : "Confirm Reversal"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Single-Receipt Print Slip */}
      {selectedReceipt && (
        <div
          className="c360-slip"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div style={{ background: "#fff", padding: 24, borderRadius: 8, minWidth: 360 }}>
            <h3>Receipt {selectedReceipt.receiptNumber}</h3>
            <p>
              Student: {selectedReceipt.payment.student.fullName} ({selectedReceipt.payment.student.studentCode})
            </p>
            <p>
              Mode: {selectedReceipt.payment.mode} | Ref: {selectedReceipt.payment.referenceNo || "-"}
            </p>
            <p>
              Amount: <strong>{inr(selectedReceipt.payment.amount)}</strong>
            </p>
            <p>Notes: {selectedReceipt.notes || "-"}</p>
            <div className="no-print" style={{ display: "flex", gap: 8 }}>
              <button onClick={() => window.print()}>Print Receipt</button>
              <button onClick={() => setSelectedReceipt(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
