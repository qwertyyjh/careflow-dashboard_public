import "dotenv/config";
import express from "express";
import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import net from "node:net";

const app = express();
const port = Number(process.env.PORT || 8090);
const relayToken = process.env.RELAY_API_TOKEN || "";
const provider = process.env.RELAY_PROVIDER || "mac";
const publicBaseUrl = String(process.env.RELAY_PUBLIC_BASE_URL || "").replace(/\/$/, "");
const outputDir = path.resolve(process.env.RELAY_OUTPUT_DIR || ".relay-output");
const allowedHosts = new Set(String(process.env.RELAY_ALLOWED_HOSTS || "192.168.219.125").split(",").map((value) => value.trim()).filter(Boolean));
let active = null;

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.use("/hls", express.static(outputDir, { fallthrough: false }));

const authorized = (req) => relayToken && req.get("authorization") === `Bearer ${relayToken}`;
const allowedRtspHost = (hostname) => allowedHosts.has(hostname) && net.isIP(hostname) === 4;

app.get("/health", (_req, res) => res.json({ ok: true, provider, active: Boolean(active) }));

app.post("/v1/sessions", async (req, res) => {
  if (!authorized(req)) return res.status(401).json({ ok: false, error: "Relay authentication required" });
  const rtspUrl = String(req.body?.rtspUrl || "").trim();
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  let parsed;
  try { parsed = new URL(rtspUrl); } catch { parsed = null; }
  if (!parsed || parsed.protocol !== "rtsp:" || !allowedRtspHost(parsed.hostname) || !username || !password || !publicBaseUrl) {
    return res.status(400).json({ ok: false, error: "Invalid relay configuration" });
  }
  try {
    parsed.username = username;
    parsed.password = password;
    const source = parsed.toString();
    if (active) active.kill("SIGTERM");
    await mkdir(outputDir, { recursive: true });
    await rm(outputDir, { recursive: true, force: true });
    await mkdir(outputDir, { recursive: true });
    const output = path.join(outputDir, "aqara.m3u8");
    const child = spawn(process.env.FFMPEG_BIN || "ffmpeg", [
      "-hide_banner", "-loglevel", "warning", "-rtsp_transport", "tcp", "-i", source,
      "-map", "0:v:0", "-an", "-c:v", "copy", "-f", "hls", "-hls_time", "2",
      "-hls_list_size", "3", "-hls_flags", "delete_segments+independent_segments", output,
    ], { stdio: ["ignore", "ignore", "pipe"] });
    child.stderr.on("data", (chunk) => process.stderr.write(`[ffmpeg] ${String(chunk).replace(/rtsp:\/\/[^\s]+/gi, "rtsp://[redacted]")}`));
    child.on("close", () => { if (active?.pid === child.pid) active = null; });
    active = child;
    return res.json({ ok: true, protocol: "hls", playbackUrl: `${publicBaseUrl}/hls/aqara.m3u8` });
  } catch {
    return res.status(502).json({ ok: false, error: "Unable to start RTSP relay" });
  }
});

app.post("/v1/stop", (req, res) => {
  if (!authorized(req)) return res.status(401).json({ ok: false, error: "Relay authentication required" });
  if (active) active.kill("SIGTERM");
  active = null;
  return res.json({ ok: true });
});

app.listen(port, "0.0.0.0", () => console.log(`CareFlow ${provider} camera relay listening on ${port}`));
