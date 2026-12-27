import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  claimTempSpace,
  clearAllTempClaims,
  getTempSpaceStats,
  releaseTempSpace,
} from "../diskSpace.js";

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sl-disk-"));
  clearAllTempClaims();
  try {
    // 1. User cap blocks over-commit
    const r1 = await claimTempSpace("u1-a", 1, 600, tmp, {
      perUserBytes: 1000,
      totalBytes: 1500,
      reserveBytes: 0,
    });
    assert.equal(r1, null);

    const r2 = await claimTempSpace("u1-b", 1, 500, tmp, {
      perUserBytes: 1000,
      totalBytes: 1500,
      reserveBytes: 0,
    });
    assert.equal(r2, "user");

    // 2. Server total cap blocks a second user
    const r3 = await claimTempSpace("u2-a", 2, 1000, tmp, {
      perUserBytes: 1000,
      totalBytes: 1500,
      reserveBytes: 0,
    });
    assert.equal(r3, "server");

    // 3. Release restores capacity immediately
    releaseTempSpace("u1-a");
    assert.equal(getTempSpaceStats().activeClaims, 0);
    const r4 = await claimTempSpace("u2-a", 2, 1000, tmp, {
      perUserBytes: 1000,
      totalBytes: 1500,
      reserveBytes: 0,
    });
    assert.equal(r4, null);
    assert.equal(getTempSpaceStats().totalBytes, 1000);

    // 4. OS reserve limit blocks when reserve > free disk
    const r5 = await claimTempSpace("u3-a", 3, 10, tmp, {
      perUserBytes: 1000,
      totalBytes: 2000,
      reserveBytes: Number.MAX_SAFE_INTEGER,
    });
    assert.equal(r5, "server");

    console.log("PASS: diskSpace enforces per-user cap, global cap, OS reserve margin, and clean release.");
  } finally {
    clearAllTempClaims();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
