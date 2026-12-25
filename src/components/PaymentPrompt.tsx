import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useApp } from "@/store/AppStore";
import { savePersonalExpense } from "@/lib/storage";
import { deriveMonthKey } from "@/lib/personal-utils";
import { fmtMoney } from "@/lib/format";
import { isNative } from "@/lib/native";
import { PaymentListener, type PendingPayment } from "@/lib/payment-listener";
import { toast } from "sonner";

/** Native only: "₹250 paid to Swiggy — add it?" for each payment the Android side queued. */
export function PaymentPrompt() {
  const { groups, profile, addExpense } = useApp();
  const [queue, setQueue] = useState<PendingPayment[]>([]);
  const [tripId, setTripId] = useState("");
  const current = queue[0];
  const trips = groups.filter((g) => !g.archived);

  useEffect(() => {
    if (!isNative) return;
    const refresh = () => PaymentListener.getPending().then((r) => setQueue(r.items)).catch(() => {});
    refresh();
    const onVis = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  if (!current) return null;

  const done = async () => {
    await PaymentListener.remove({ id: current.id }).catch(() => {});
    setQueue((q) => q.slice(1));
  };
  const addPersonal = async () => {
    const now = Date.now();
    // ponytail: writes straight to storage; the Personal screen re-reads on mount, so an already-open personal list refreshes on next visit.
    await savePersonalExpense({
      id: crypto.randomUUID(), description: current.payee, amount: current.amount,
      currency: profile.defaultCurrency || "INR", category: "misc", paymentMethod: "upi",
      date: current.at, monthKey: deriveMonthKey(current.at), createdAt: now, updatedAt: now,
    });
    await done();
    toast.success("Added to personal expenses");
  };
  const addToTrip = async () => {
    const g = trips.find((x) => x.id === tripId);
    if (!g) return;
    const members = g.members.filter((m) => m.status !== "pending");
    addExpense(g.id, {
      description: current.payee, amount: current.amount, currency: g.currency, paidBy: profile.id,
      category: "misc", splitMode: "equal", splits: members.map((m) => ({ memberId: m.id, value: 1 })),
      date: current.at, expenseKind: "general",
    });
    await done();
    toast.success(`Added to ${g.name}`);
  };
  const source = current.source.startsWith("sms:") ? "SMS" : current.source === "test" ? "test message" : "a payment app";

  return (
    <Dialog open onOpenChange={(o) => { if (!o) done(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{fmtMoney(current.amount, profile.defaultCurrency || "INR")} paid to {current.payee}</DialogTitle>
          <DialogDescription>Detected from {source}. Add it as an expense? You can edit the category later.</DialogDescription>
        </DialogHeader>
        {trips.length > 0 && (
          <select value={tripId} onChange={(e) => setTripId(e.target.value)} className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm">
            <option value="">Choose a trip…</option>
            {trips.map((g) => <option key={g.id} value={g.id}>{g.emoji} {g.name}</option>)}
          </select>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={done}>Skip</Button>
          {trips.length > 0 && <Button variant="secondary" disabled={!tripId} onClick={addToTrip}>Add to trip</Button>}
          <Button onClick={addPersonal}>Personal expense</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
