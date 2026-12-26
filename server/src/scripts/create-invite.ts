import { loadConfig } from "../config.js";
import { openDatabase } from "../db.js";
import { generateInviteCode, sha256Hex } from "../auth.js";

const config = loadConfig();
const db = openDatabase(config.dataDir);

try {
  const code = generateInviteCode();
  const codeHash = sha256Hex(code);
  db.prepare("INSERT INTO invites (code_hash, created_at) VALUES (?, ?)").run(
    codeHash,
    Date.now(),
  );

  console.log("");
  console.log("New one-time invite code created:");
  console.log("");
  console.log(`  ${code}`);
  console.log("");
  console.log("Share this code with the person you want to invite.");
  console.log("Only a hash is stored in the database, so this code cannot be shown again.");
  console.log("");
} finally {
  db.close();
}
