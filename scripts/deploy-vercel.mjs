/**
 * npm run deploy
 *
 * Puts the site on Vercel: sign in, link a project, add a Neon database, save the
 * settings, deploy. Safe to run again: finished steps are skipped, so later runs
 * just publish the current files. Secrets go straight to Vercel and are not printed.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

const win = process.platform === "win32";
/** Every argument below is a fixed string, so the shell Windows needs for npx.cmd is safe here. */
const vercel = (args, opts = {}) => spawnSync("npx", ["--yes", "vercel@latest", ...args], { stdio: "inherit", shell: win, encoding: "utf8", ...opts });
const step = (text) => console.log(`\n=== ${text} ===`);
function must(result, what) {
  if (result.error || result.status !== 0) {
    console.error(`\nStopped: ${what} did not finish. Fix the message above, then run "npm run deploy" again.`);
    process.exit(1);
  }
}

step("1 of 5: Vercel account");
if (vercel(["whoami"], { stdio: "ignore" }).status !== 0) must(vercel(["login"]), "sign-in");
else console.log("Already signed in.");

step("2 of 5: Project");
if (existsSync(".vercel/project.json")) console.log("Already linked.");
else must(vercel(["link"]), "linking the project");

const list = vercel(["env", "ls", "production"], { stdio: ["ignore", "pipe", "pipe"] });
must(list, "reading the project settings");
const has = (name) => new RegExp(`\\b${name}\\b`).test(`${list.stdout}${list.stderr}`);

step("3 of 5: Database");
if (has("DATABASE_URL")) console.log("Already connected.");
else {
  console.log("Choose the Singapore region and the free plan.");
  must(vercel(["integration", "add", "neon", "--environment", "production", "--no-env-pull"]), "adding the database");
}

step("4 of 5: Settings");
const secret = () => randomBytes(32).toString("base64url");
const wanted = { DEMO_MODE: "true", BETTER_AUTH_SECRET: secret(), LINK_SIGNING_SECRET: secret(), CRON_SECRET: secret() };
const local = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
const groq = /^GROQ_API_KEY=["']?([^"'\r\n]+)/m.exec(local)?.[1]?.trim();
if (groq) wanted.GROQ_API_KEY = groq;
const missing = Object.entries(wanted).filter(([name]) => !has(name));
if (!missing.length) console.log("Already saved.");
else {
  const input = missing.map(([name, value]) => `${name}=${value}`).join("\n") + "\n";
  must(vercel(["env", "set", "--file", "-", "--environment", "production", "--type", "secret"], { input, stdio: ["pipe", "inherit", "inherit"] }), "saving the settings");
  console.log(`Saved: ${missing.map(([name]) => name).join(", ")}`);
}

step("5 of 5: Deploy (takes a few minutes)");
must(vercel(["deploy", "--prod"]), "the deployment");
console.log("\nDone. Your site is live at the Production address above.");
