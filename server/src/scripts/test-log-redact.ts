import assert from "node:assert/strict";
import { redactSecrets } from "../logRedact.js";

const fakeBotToken = "123456789:AAFakeTestTokenValueForUnitTestOnly12345";
const fakeEnvSecret = "abcdef0123456789abcdef0123456789abcdef01";
process.env.SESSION_SECRET = fakeEnvSecret;

// 1. Bot token in URL and bare
assert.ok(!redactSecrets(`GET https://api.telegram.org/bot${fakeBotToken}/getMe`).includes(fakeBotToken));
assert.ok(!redactSecrets(`token leak: ${fakeBotToken}`).includes(fakeBotToken));

// 2. Authorization / Bearer headers
assert.ok(!redactSecrets("Authorization: Bearer supersecretvalue12345").includes("supersecretvalue12345"));

// 3. SkyLocker session cookies
assert.ok(!redactSecrets("Cookie: sl_session=mysecretrandomcookie999; other=1").includes("mysecretrandomcookie999"));
assert.ok(redactSecrets("Cookie: sl_session=mysecretrandomcookie999; other=1").includes("other=1"));

// 4. Query string tokens / invite codes
assert.ok(!redactSecrets("/api/shares/abc?token=secret12345&ok=true").includes("secret12345"));
assert.ok(redactSecrets("/api/shares/abc?token=secret12345&ok=true").includes("ok=true"));

// 5. Loaded env secret value printed raw
assert.ok(!redactSecrets(`oops ${fakeEnvSecret} printed`).includes(fakeEnvSecret));

// 6. Normal log messages remain completely intact
const normal = "SkyLocker server listening on http://localhost:3000";
assert.equal(redactSecrets(normal), normal);

console.log("PASS: logRedact scrubs bot tokens, Bearer headers, cookies, query secrets, and env secrets.");
