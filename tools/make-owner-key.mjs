// Makes the owner "verifier" for the relay. Run it on YOUR computer:   node tools/make-owner-key.mjs
//
// How owner login works now:
//   token    = PBKDF2-SHA256(your owner password, salt "pbadmin-v2", 100000 rounds)   <- made in your browser when you unlock, never written anywhere in the repo
//   verifier = SHA-256("pbv:" + token)                                                 <- the only thing the server stores
// The verifier lives in a Worker secret named ADMIN_VERIFIER, NOT in the code and NOT on GitHub.
// The page downloads it from the Worker when it starts and uses it to check owner tokens.
import { pbkdf2Sync, createHash } from "node:crypto";
import readline from "node:readline";

function ask(q) {
  return new Promise((res) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(q)) rl.output.write(s); else rl.output.write("*".repeat(Math.max(0, s.length))); };   // hide what you type
    rl.question(q, (a) => { rl.close(); console.log(""); res(a); });
  });
}

const pw = await ask("New owner password (long and unique, 12+ characters): ");
if (pw.length < 8) { console.error("Too short (got " + pw.length + " characters). The verifier is downloadable from your site, so a short password can be guessed. Use 12+ characters or a few random words."); process.exit(1); }
const again = await ask("Type it again: ");
if (again !== pw) { console.error("They don't match."); process.exit(1); }

const token = pbkdf2Sync(pw, "pbadmin-v2", 100000, 32, "sha256").toString("hex");
const verifier = createHash("sha256").update("pbv:" + token).digest("hex");

console.log("\nYour verifier:\n\n  " + verifier + "\n");
console.log("Put it on the Worker (one time):\n\n  npx wrangler secret put ADMIN_VERIFIER\n\nand paste the line above when it asks.");
console.log("For local testing (npx wrangler dev) put this in a file called .dev.vars (it is already ignored by git if you add it to .gitignore):\n\n  ADMIN_VERIFIER=" + verifier + "\n");
