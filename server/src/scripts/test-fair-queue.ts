import assert from "node:assert/strict";
import { FairQueue, QueueFullError } from "../fairQueue.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const order: string[] = [];
  const q = new FairQueue<number>({ running: 1, perUser: 1, waiting: 5, waitingPerUser: 2 });

  // Queue 3 jobs for User 1, then 1 job for User 2.
  const jobs = [
    q.run(1, async () => { order.push("u1-1"); await sleep(15); }),
    q.run(1, async () => { order.push("u1-2"); await sleep(15); }),
    q.run(1, async () => { order.push("u1-3"); await sleep(15); }),
    q.run(2, async () => { order.push("u2-1"); await sleep(15); }),
  ];

  // Exceeding waitingPerUser rejects loudly with QueueFullError
  await assert.rejects(
    () => q.run(1, async () => { order.push("u1-overflow"); }),
    QueueFullError,
  );

  await Promise.all(jobs);
  assert.equal(order[0], "u1-1");
  assert.equal(order[1], "u2-1", `User 2 should go second instead of starving behind User 1! Got: ${order.join(",")}`);
  assert.equal(q.stats().running, 0);
  assert.equal(q.stats().waiting, 0);

  console.log(`PASS: FairQueue served fairly (${order.join(" -> ")}) and rejected overflow with QueueFullError.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
