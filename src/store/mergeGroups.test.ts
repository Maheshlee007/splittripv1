import { describe, it, expect } from "vitest";
import { mergeGroups } from "./AppStore";
import { safeParseGroup } from "@/lib/schema";
import type { Group, Member } from "@/lib/types";

const owner: Member = { id: "own", name: "Asha", role: "owner", status: "active" };
const ravi: Member = { id: "ravi", name: "Ravi", role: "member", status: "pending" };
const g = (members: Member[]): Group => ({ id: "TRIP22", name: "Goa", emoji: "🏖", currency: "INR", createdAt: 1, ownerId: "own", members, expenses: [], requests: [], settlements: [] });
const by = (x: Group, id: string) => x.members.find((m) => m.id === id)!;

describe("mergeGroups on the owner's device", () => {
  const crafted = g([{ ...owner, upiId: "thief@upi", role: "member" }, { ...ravi, role: "admin", status: "active" }, { id: "x", name: "X", role: "admin", status: "active" }]);
  it("ignores self-approval, self-promotion, and a UPI ID slipped onto the owner", () => {
    const m = mergeGroups(g([owner, ravi]), crafted, "own", false);
    expect(by(m, "ravi")).toMatchObject({ role: "member", status: "pending" });
    expect(by(m, "x")).toMatchObject({ role: "member", status: "pending" });
    expect(by(m, "own").role).toBe("owner");
    expect(by(m, "own").upiId).toBeUndefined();
  });
  it("still lets an admin's approval, or the owner's on a member's phone, through", () => {
    expect(by(mergeGroups(g([owner, ravi]), g([owner, { ...ravi, status: "active" }]), "own", true), "ravi").status).toBe("active");
  });
});

it("rejects a trip id that could reach another record", () => {
  expect(safeParseGroup(g([owner])).success).toBe(true);
  for (const id of ["../meta", "a/b", "", "x".repeat(33)]) expect(safeParseGroup({ ...g([owner]), id }).success).toBe(false);
});
