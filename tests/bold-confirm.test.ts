import { test } from "node:test";
import assert from "node:assert/strict";
import { mapBoldStatus, replaceableStatuses } from "../src/lib/bold.ts";

test("an approval replaces a pending or an earlier rejected attempt", () => {
  // Order #21 (2026-12-16): rejected, then approved on a retry with the same order id.
  assert.deepEqual(replaceableStatuses(mapBoldStatus("APPROVED")), ["pending", "rejected"]);
});

test("a rejection never undoes a payment", () => {
  assert.deepEqual(replaceableStatuses(mapBoldStatus("REJECTED")), ["pending"]);
  assert.ok(!replaceableStatuses("rejected").includes("completed"));
  assert.ok(!replaceableStatuses("completed").includes("completed"));
});

test("a non-final status changes nothing", () => {
  assert.deepEqual(replaceableStatuses(mapBoldStatus("PROCESSING")), []);
  assert.deepEqual(replaceableStatuses(mapBoldStatus("NO_TRANSACTION_FOUND")), []);
});
