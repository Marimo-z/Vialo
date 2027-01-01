// Run after the NSIS build. Publish latest.json alongside the exact installer it signs.
import { readFileSync, writeFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { homedir } from "node:os"
import { join, resolve } from "node:path"

const config = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"))
const version = config.version
const key = process.env.TAURI_SIGNING_PRIVATE_KEY_PATH || join(homedir(), ".tauri", "vialo", "updater.key")
if (readFileSync(key + ".pub", "utf8").trim() !== config.plugins.updater.pubkey) {
  throw new Error("The signing key does not match Vialo's updater public key.")
}
const dir = resolve("src-tauri/target/release/bundle/nsis")
const name = `Vialo_${version}_x64-setup.exe`
const installer = join(dir, name)
const args = ["node_modules/@tauri-apps/cli/tauri.js", "signer", "sign", "--app-version", version, "-f", key]
if (!process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD) args.push("-p", "")
execFileSync(process.execPath, [...args, installer], { stdio: ["ignore", "ignore", "inherit"] })
const signature = readFileSync(installer + ".sig", "utf8").trim()
const url = `https://github.com/Marimo-z/Vialo/releases/download/v${version}/${name}`
const manifest = { version, platforms: { "windows-x86_64": { url, signature } } }
writeFileSync(join(dir, "latest.json"), JSON.stringify(manifest, null, 2) + "\n")
execFileSync("cargo", ["test", "--manifest-path", "src-tauri/Cargo.toml", "--locked", "--lib",
  "signed_windows_installer", "--", "--ignored"], { stdio: "inherit" })
console.log("Publish", installer, "and", join(dir, "latest.json"))
