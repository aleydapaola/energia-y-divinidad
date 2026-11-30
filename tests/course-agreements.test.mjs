import assert from "node:assert/strict";
import { test } from "node:test";

import { Prisma } from "@prisma/client";

import { loadMembership as load } from "./helpers/membership-loader.mjs";
class AgreementError extends Error {}
const { agreementSchedule, agreementMoney } = load("lib/services/course-agreements.ts", {
  "@/lib/prisma": {},
  "@/sanity/lib/client": {},
  "./installment-error": { InstallmentError: AgreementError },
});
function schedule(amounts, paid = "0", total = "200", currency = "USD") {
  return agreementSchedule(
    { currency, total, installments: amounts.map((amount) => ({ amount, dueDate: "2026-12-10" })) },
    new Prisma.Decimal(paid)
  );
}
test("independent equal, unequal and single installment agreements preserve the agreed total", () => {
  for (const amounts of [
    ["50", "50", "50", "50"],
    ["100", "100"],
    ["80", "40", "40", "40"],
    ["200"],
  ]) {
    assert.equal(schedule(amounts).total.toString(), "200");
  }
});
test("renegotiation includes immutable paid amounts in its balance", () => {
  assert.equal(schedule(["40", "80"], "80").rows.length, 2);
  assert.throws(() => schedule(["40", "90"], "80"), /coincidir/);
  assert.equal(schedule([], "200").rows.length, 0);
});
test("money is exact and rejects rounding, exponent notation, negatives and unsupported precision", () => {
  assert.equal(schedule(["0.10", "0.20"], "0", "0.30").total.toString(), "0.3");
  for (const amount of ["0", "-1", "1e2", "1.001", "100000000"]) {
    assert.throws(() => agreementMoney(amount, "USD"));
  }
  assert.throws(() => agreementMoney("1.50", "COP"));
});
test("due dates use the end of the business day and reject calendar overflow", () => {
  assert.equal(schedule(["200"]).rows[0].dueDate.toISOString(), "2026-12-11T04:59:59.999Z");
  assert.throws(
    () =>
      agreementSchedule(
        { currency: "USD", total: "1", installments: [{ amount: "1", dueDate: "2026-02-30" }] },
        new Prisma.Decimal(0)
      ),
    /Fecha/
  );
});
