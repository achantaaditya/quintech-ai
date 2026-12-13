#!/usr/bin/env node
/**
 * One-time server script to bootstrap the first QUINTECH AI administrator.
 * Usage:
 *   node scripts/bootstrap-admin.mjs --email owner@example.com [--role super_admin]
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadLocalEnv() {
  for (const name of [".env.local", ".env"]) {
    const filePath = path.resolve(process.cwd(), name);
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

loadLocalEnv();

const args = process.argv.slice(2);
const emailIdx = args.indexOf("--email");
const roleIdx = args.indexOf("--role");

const email = emailIdx !== -1 ? args[emailIdx + 1]?.trim().toLowerCase() : null;
const role =
  roleIdx !== -1 && args[roleIdx + 1] === "admin" ? "admin" : "super_admin";

if (!email) {
  console.error("Usage: node scripts/bootstrap-admin.mjs --email <email> [--role super_admin|admin]");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("Error: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data: listData, error: listErr } = await supabase.auth.admin.listUsers({
  page: 1,
  perPage: 1000,
});

if (listErr || !listData) {
  console.error("Failed to list Supabase users:", listErr?.message);
  process.exit(1);
}

const target = listData.users.find(
  (u) => (u.email || "").toLowerCase() === email
);
if (!target) {
  console.error(`No user found in auth.users with email: ${email}`);
  process.exit(1);
}

const { error: insertErr } = await supabase.from("admin_users").upsert(
  {
    user_id: target.id,
    role,
    granted_by: target.id,
  },
  { onConflict: "user_id" }
);

if (insertErr) {
  console.error("Failed to promote admin user:", insertErr.message);
  process.exit(1);
}

await supabase.from("admin_audit_log").insert({
  admin_id: target.id,
  action: "BOOTSTRAP_ADMIN",
  target_user_id: target.id,
  details: { role, via: "bootstrap-admin.mjs" },
});

console.log(`Promoted ${email} (${target.id}) as ${role} in public.admin_users.`);
