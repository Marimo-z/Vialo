import http from "node:http"
import fs from "node:fs"
import path from "node:path"

const root = path.resolve(process.env.SERVE_ROOT || "")
const port = Number(process.env.SERVE_PORT || 8765)
if (!root || !fs.existsSync(root)) throw new Error(`SERVE_ROOT missing: ${root}`)

function candidates(urlPath) {
  let cleaned = decodeURIComponent((urlPath || "/").split("?")[0])
  const out = new Set()
  const variants = [
    cleaned,
    cleaned.replace(/^\/+/, ""),
    cleaned.replace(/^\/+https?:\/\//i, ""),
    cleaned.replace(/^\/+/, "").replace(/^https?:\/\/github\.com\//i, ""),
    cleaned.replace(/^\/+github\.com\//i, ""),
  ]
  for (const v of variants) {
    const rel = v.replace(/^\/+/, "").replace(/^https?:\/\/github\.com\//i, "")
    if (!rel || rel.includes("..")) continue
    out.add(path.resolve(root, rel))
    // also try basename-only fallbacks
    const base = path.basename(rel)
    if (base.endsWith(".zip")) {
      out.add(path.resolve(root, "_files", base))
    }
  }
  return [...out]
}

const server = http.createServer((req, res) => {
  try {
    console.log("REQ", req.method, req.url)
    const paths = candidates(req.url)
    const filePath = paths.find((p) => fs.existsSync(p) && fs.statSync(p).isFile())
    if (!filePath) {
      console.log("MISS", paths)
      res.writeHead(404)
      res.end(`missing ${req.url}`)
      return
    }
    console.log("HIT", filePath)
    const body = fs.readFileSync(filePath)
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": body.length,
      "Connection": "close",
    })
    res.end(body)
  } catch (error) {
    console.error(error)
    res.writeHead(500)
    res.end(String(error))
  }
})

server.listen(port, "127.0.0.1", () => {
  console.log(`mirror ready http://127.0.0.1:${port} root=${root}`)
})
