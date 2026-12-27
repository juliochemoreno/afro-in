import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { POST } from "../src/pages/api/confirmar.ts";

// The real migrations, behind the few D1 calls the endpoint makes.
function database() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(dir).sort()) db.exec(readFileSync(new URL(file, dir), "utf8"));
  db.exec("DELETE FROM donors;");
  const prepare = (sql: string) => {
    let args: any[] = [];
    const statement = {
      bind: (...values: any[]) => ((args = values), statement),
      run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
      first: async () => db.prepare(sql).get(...args) ?? null,
    };
    return statement;
  };
  return { db, D1: { prepare } };
}

test("only a pending PayPal contribution can be confirmed", async () => {
  const { db, D1 } = database();
  const add = (id: number, provider: string, status: string) =>
    db
      .prepare(
        `INSERT INTO donors (id, name, email, amount, status, provider) VALUES (?, 'Ana', 'ana@example.com', 5, ?, ?)`
      )
      .run(id, status, provider);
  add(1, "bold", "pending");
  add(2, "bold", "rejected");
  add(3, "paypal", "pending");

  const confirm = async (id: number) => {
    const request = new Request("https://afroin.org/api/confirmar", {
      method: "POST",
      body: JSON.stringify({ id }),
    });
    const res = await POST({ request, locals: { runtime: { env: { DB: D1 } } } } as any);
    const row = db.prepare("SELECT status, completed_at FROM donors WHERE id = ?").get(id) as any;
    return [res.status, row?.status, Boolean(row?.completed_at)];
  };

  assert.deepEqual(await confirm(1), [404, "pending", false]);
  assert.deepEqual(await confirm(2), [404, "rejected", false]);
  assert.deepEqual(await confirm(3), [200, "completed", true]);
  assert.deepEqual(await confirm(3), [404, "completed", true]);
});
