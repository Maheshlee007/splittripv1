import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CategoryPicker } from "@/components/CategoryPicker";
import { useApp } from "@/store/AppStore";
import { usePersonal } from "@/store/PersonalStore";
import { deriveMonthKey } from "@/lib/personal-utils";
import { fmtMoney } from "@/lib/format";
import { isNative } from "@/lib/native";
import { PaymentListener, type PendingPayment } from "@/lib/payment-listener";
import { toast } from "sonner";

/** Native only: "₹250 paid to Swiggy — add it?" for each payment the Android side queued, newest first. */
export function PaymentPrompt() {
  const [queue, setQueue] = useState<PendingPayment[]>([]);

  useEffect(() => {
    if (!isNative) return;
    const refresh = () => PaymentListener.getPending().then((r) => setQueue(r.items.reverse())).catch(() => {});
    refresh();
    const listener = PaymentListener.addListener("pending", refresh);
    // The app may have been frozen in the background when the event fired.
    const onVis = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { document.removeEventListener("visibilitychange", onVis); void listener.then((l) => l.remove()); };
  }, []);

  if (!queue.length) return null;
  const done = async () => {
    const { id } = queue[0];
    await PaymentListener.remove({ id }).catch(() => {});
    setQueue((q) => q.filter((p) => p.id !== id));
  };
  // Dismissing only hides the prompt; the payments are still queued and come back next time the app is opened.
  return <PromptDialog key={queue[0].id} payment={queue[0]} more={queue.length - 1} onDone={done} onLater={() => setQueue([])} />;
}

function PromptDialog({ payment, more, onDone, onLater }: { payment: PendingPayment; more: number; onDone: () => Promise<void>; onLater: () => void }) {
  const { groups, profile, myRole, addExpense: addTripExpense, submitRequest } = useApp();
  const { expenses, addExpense } = usePersonal();
  const currency = profile.defaultCurrency || "INR";
  const [name, setName] = useState(payment.payee);
  // Same shop as before -> same category as before.
  const [category, setCategory] = useState(() => expenses.find((e) => e.description.toLowerCase() === payment.payee.toLowerCase())?.category ?? "misc");
  const [tripId, setTripId] = useState("");
  const [busy, setBusy] = useState(false);
  const trips = groups.filter((g) => !g.archived && g.currency === currency);
  const description = name.trim() || payment.payee;

  const run = (save: () => Promise<string>) => async () => {
    setBusy(true);
    try { const msg = await save(); await onDone(); toast.success(msg); }
    catch { setBusy(false); /* the storage layer has already told the user; the payment stays queued */ }
  };
  const addPersonal = run(async () => {
    const now = Date.now();
    await addExpense({
      id: payment.id, description, amount: payment.amount, currency, category, paymentMethod: "upi",
      date: payment.at, monthKey: deriveMonthKey(payment.at), createdAt: now, updatedAt: now,
    });
    return "Added to personal expenses";
  });
  const addToTrip = run(async () => {
    const g = trips.find((x) => x.id === tripId)!;
    const expense = {
      description, amount: payment.amount, currency, paidBy: profile.id, category, splitMode: "equal" as const,
      splits: g.members.filter((m) => m.status !== "pending").map((m) => ({ memberId: m.id, value: 1 })),
      date: payment.at, expenseKind: "general" as const,
    };
    // Same rule as the trip screen: members ask, owner and admins add.
    if (myRole(g.id) === "member") { submitRequest(g.id, expense); return "Request sent to admin"; }
    addTripExpense(g.id, expense);
    return `Added to ${g.name}`;
  });
  const source = payment.source === "sms" ? "a bank SMS" : payment.source.startsWith("test:") ? "your test message" : "a payment app";

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onLater(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-sm" onOpenAutoFocus={(e) => e.preventDefault() /* no keyboard until the name is tapped */}>
        <DialogHeader>
          <DialogTitle>Add {fmtMoney(payment.amount, currency)}?</DialogTitle>
          <DialogDescription>Detected from {source}.{more > 0 && ` ${more} more waiting.`}</DialogDescription>
        </DialogHeader>
        <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Description" />
        <CategoryPicker value={category} onChange={setCategory} allowAdd={false} />
        {trips.length > 0 && (
          <div className="flex gap-2">
            <select aria-label="Trip" value={tripId} onChange={(e) => setTripId(e.target.value)} className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm">
              <option value="">Or choose a trip…</option>
              {trips.map((g) => <option key={g.id} value={g.id}>{g.emoji} {g.name}</option>)}
            </select>
            <Button size="sm" className="h-9" variant="secondary" disabled={!tripId || busy} onClick={addToTrip}>Add to trip</Button>
          </div>
        )}
        <DialogFooter className="flex-row justify-end gap-2 sm:gap-2">
          <Button variant="ghost" disabled={busy} onClick={onDone}>Not an expense</Button>
          <Button disabled={busy} onClick={addPersonal}>Add expense</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
