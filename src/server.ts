import { Anniversary, ANNIVERSARY_BUILD } from "./anniversary";
import { anniversaryReleaseResponse, anniversaryAvailability } from "./anniversary-release";
import { PublicReader, READER_BUILD, READER_PATH } from "./public-reader";
import { existsSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { NativeBackup, backupRequest, BackupError } from "./native-backup";
import { BugReports, ReportError, BUG_REPORTS_BUILD, REVIEWERS } from "./bug-reports";
import { DailyChat } from "./chat";
import { ReconciliationOperator, activateReviewedMigration, operatorConfig } from "./reconciliation-operator";
import { CONTRACT, comparisonBoard } from "./reconciliation";
import { Word5Service } from "./word5";
import { VisitTracker } from "./visits";
import { VisitAnnouncer } from "./visit-announcements";
import { ScoreAnnouncer, startScoreAnnouncements } from "./score-announcements";
import { PublicDataPublisher, startPublicDataPublisher } from "./public-data";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const anniversary = new Anniversary(await Bun.file(join(ROOT,"assets","word5-anniversary-2026.json")).json());
const PORT = Number(process.env.PORT || 41005);
const RELAYS = String(process.env.WORD5_RELAYS || "wss://relay.damus.io,wss://nos.lol,wss://relay.snort.social,wss://relay.primal.net")
  .split(",")
  .map((relay) => relay.trim())
  .filter(Boolean);
const GAMESTR_RELAYS = String(process.env.GAMESTR_RELAYS || "wss://main.relay.gamestr.io")
  .split(",")
  .map((relay) => relay.trim())
  .filter(Boolean);

const DB_PATH=process.env.WORD5_DB_PATH || join(ROOT,"data","word5.sqlite");
const migrationConfig=operatorConfig(DB_PATH,'active');
if(process.env.WORD5_RECONCILIATION_REQUIRE_REVIEW==='1'&&!process.env.WORD5_RECONCILIATION_ACTIVATE_BATCH)throw new Error('Reviewed migration batch required before canonical activation');
if(process.env.WORD5_RECONCILIATION_ACTIVATE_BATCH)activateReviewedMigration(DB_PATH,migrationConfig,process.env.WORD5_RECONCILIATION_ACTIVATE_BATCH);
const service = new Word5Service({
  rootDir: ROOT,
  dbPath: DB_PATH,
  word5Nsec: process.env.WORD5_NSEC,
  relays: RELAYS,
  gamestrRelays: GAMESTR_RELAYS,
});
console.log(`Word5 social-history seed: ${service.bootstrapResult.imported} imported, ${service.bootstrapResult.existing} existing, ${service.bootstrapResult.rejected} rejected`);
let socialHistoryCatchUp: Record<string, unknown> = { status: "pending" };
let socialHistoryCatchUpRunning = false;
async function catchUpSocialHistory() {
  if (socialHistoryCatchUpRunning) return;
  socialHistoryCatchUpRunning = true;
  try {
    socialHistoryCatchUp = { status: "ok", ...(await service.socialHistory.catchUp(RELAYS)), checkedAt: new Date().toISOString() };
  } catch (error) {
    socialHistoryCatchUp = { status: "error", error: error instanceof Error ? error.message : String(error), checkedAt: new Date().toISOString() };
    console.warn("Word5 social-history catch-up failed:", socialHistoryCatchUp.error);
  } finally { socialHistoryCatchUpRunning = false; }
}
setTimeout(() => void catchUpSocialHistory(), 1_000);
setInterval(() => void catchUpSocialHistory(), 15 * 60 * 1000);
const nativeBackup = service.secretKey ? new NativeBackup(service.db, service.secretKey, (pubkey) => service.playerHistory(pubkey, Date.now(), true)) : null;
const reconciliationOperator=new ReconciliationOperator(service.db,migrationConfig);
const publicReader = new PublicReader(service.db, process.env.WORD5_READER_PUBLIC_BASE || process.env.WORD5_PUBLIC_BASE || "https://otherstuff.ai/word5/");
const bugReports = new BugReports(service.db, process.env.WORD5_BUG_REPORT_PUBLIC_BASE || process.env.WORD5_PUBLIC_BASE || "https://otherstuff.ai/word5/", process.env.WORD5_BUG_REPORT_REVIEWERS === undefined ? REVIEWERS : process.env.WORD5_BUG_REPORT_REVIEWERS.split(",").map(p=>p.trim()).filter(Boolean));
const chat = new DailyChat(service);
// Purge expired room material at its retention deadline even without app traffic.
setInterval(() => chat.prune(), 1000).unref();
const visits = new VisitTracker(service.db, process.env.WORD5_DB_PATH || join(ROOT, "data", "word5.sqlite"));
const scoreAnnouncer = new ScoreAnnouncer(service.db, service.secretKey, RELAYS);
startScoreAnnouncements(scoreAnnouncer);
const publicDataPublisher = new PublicDataPublisher(service.db, service.secretKey, RELAYS,
  service.socialHistory, service.relayOutbox);
startPublicDataPublisher(publicDataPublisher);
const visitAnnouncer = new VisitAnnouncer(service.db, service.secretKey, RELAYS);
async function announceCompletedGame() {
  try {
    const result = await visitAnnouncer.announceYesterday();
    if (result === "published") console.log("Published yesterday's Word5 player count");
  } catch (error) {
    console.error("Word5 visit announcement failed:", error instanceof Error ? error.message : String(error));
  }
}
async function announceLiveMilestone() {
  try {
    const result = await visitAnnouncer.announceCurrentMilestone();
    if (result === "published") console.log("Published a Word5 daily player milestone");
  } catch (error) {
    console.error("Word5 milestone announcement failed:", error instanceof Error ? error.message : String(error));
  }
}
void announceCompletedGame();
void announceLiveMilestone();
setInterval(announceCompletedGame, 5 * 60 * 1000);
setInterval(announceLiveMilestone, 5 * 60 * 1000);

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function json(data: unknown, init: ResponseInit = {}) {
  return Response.json(data, {
    ...init,
    headers: {
      "cache-control": "no-store",
      ...(init.headers || {}),
    },
  });
}

async function readJson(req: Request) {
  try {
    return await req.json();
  } catch {
    throw new Error("Request body must be JSON");
  }
}

function staticResponse(pathname: string): Response {
  const safePath = pathname === "/" ? "/index.html" : /^\/anniversary(?:\/[^/]+)?\/?$/.test(pathname) ? "/anniversary.html" : pathname;
  if (!/^\/(?:index\.html|anniversary\.html|social\.html|chat\.html|manifest\.webmanifest|assets\/[a-zA-Z0-9][a-zA-Z0-9._-]*|js\/[a-zA-Z0-9][a-zA-Z0-9._-]*)$/.test(safePath)) {
    return new Response("Not found", { status: 404 });
  }
  const filePath = normalize(join(ROOT, safePath));
  if (!filePath.startsWith(ROOT) || !existsSync(filePath)) {
    return new Response("Not found", { status: 404 });
  }
  const ext = extname(filePath);
  return new Response(Bun.file(filePath), {
    headers: {
      "content-type": MIME_TYPES[ext] || "application/octet-stream",
      "cache-control": ext === ".html" ? "no-store" : "public, max-age=300",
    },
  });
}

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    // URL percent aliases must receive the same gate as canonical static routes.
    try { url.pathname = decodeURIComponent(url.pathname); } catch { return new Response("Bad path", {status:400}); }
    const releaseResponse = anniversaryReleaseResponse(url.pathname);
    if (releaseResponse) return releaseResponse;
    try {
      if (url.pathname.startsWith('/api/bug-reports/')) {
        try { return json(await bugReports.handle(req,url.pathname.split('/').at(-1)!), {headers:{vary:'Authorization'}}); }
        catch(error) { return json({ok:false,error:error instanceof ReportError?error.message:'Report request rejected'},{status:error instanceof ReportError?error.status:400,headers:{vary:'Authorization'}}); }
      }
      if (url.pathname === READER_PATH || url.pathname.startsWith(READER_PATH + "/")) return publicReader.handle(req);
      // Page loads and API access also discard expired rooms for anonymous visitors.
      if (url.pathname === "/" || url.pathname.endsWith(".html") || url.pathname.startsWith("/api/")) chat.prune();
      if (url.pathname === "/api/health") {
        return json({ ok: true, app: "word5-server", anniversary: {build:ANNIVERSARY_BUILD,...anniversaryAvailability(),players:anniversary.players.size,cutoff:anniversary.snapshot.cutoff}, bugReports: BUG_REPORTS_BUILD, calculationContract:CONTRACT,reconciliationBuild:"20261116-1", time: new Date().toISOString(), dailyChat: "word5.chat.v1", dailyChatBuild: "20261116-1", scoreRecap: scoreAnnouncer.status(),
          publicReader: { build: READER_BUILD, path: READER_PATH }, publicData: publicDataPublisher.status(),
          socialHistory: { seed: service.bootstrapResult, catchUp: socialHistoryCatchUp } });
      }
      if ((url.pathname === "/api/native-backup/read" || url.pathname === "/api/native-backup/write") && req.method === "POST") {
        if (!nativeBackup) return json({error: "Encrypted backup unavailable"}, {status: 503});
        try { return json({ event: await backupRequest(req, nativeBackup, process.env.WORD5_PUBLIC_BASE || "https://otherstuff.ai/word5/") }); }
        catch (error) { return json({ error: error instanceof BackupError ? error.message : "Backup request rejected" }, {status: error instanceof BackupError ? error.status : 400}); }
      }
      if(url.pathname.startsWith('/api/reconciliation/')&&req.method==='POST') {
        try{return await reconciliationOperator.handle(req);}catch(error){return json({ok:false,error:error instanceof Error?error.message:'Operator request rejected'},{status:403});}
      }
      if (url.pathname === "/api/day") {
        return json(service.getDay());
      }
      if (url.pathname === "/api/visit" && req.method === "POST") {
        const body = await readJson(req);
        const result = visits.record(body?.sessionPubkey);
        void announceLiveMilestone();
        return json(result);
      }
      if ((url.pathname === "/api/visits/last-completed-game" || url.pathname === "/api/visits/yesterday") && req.method === "GET") {
        return json(visits.yesterday());
      }
      if (url.pathname === "/api/visits/current-game" && req.method === "GET") {
        return json({ ...visits.recentGames(new Date(), 1)[0], timezone: "UTC" });
      }
      if (url.pathname === "/api/visits/recent-games" && req.method === "GET") {
        return json({ games: visits.recentGames(), timezone: "UTC" });
      }
      if (/^\/api\/chat\/(rooms|read|send)$/.test(url.pathname) && req.method === "POST") {
        if (Number(req.headers.get("content-length") || 0) > 8000) throw new Error("Chat request too large");
        const reader = req.body?.getReader();
        if (!reader) throw new Error("Missing chat request");
        const chunks: Uint8Array[] = [];
        let length = 0;
        while (true) {
          const {done, value} = await reader.read();
          if (done) break;
          length += value.length;
          if (length > 8000) { await reader.cancel(); throw new Error("Chat request too large"); }
          chunks.push(value);
        }
        const text = Buffer.concat(chunks).toString("utf8");
        return json(chat.request(JSON.parse(text)?.event, url.pathname.split("/").at(-1)!));
      }
      if (url.pathname === "/api/completion" && req.method === "POST") {
        return json(service.complete((await readJson(req))?.event));
      }
      if (url.pathname === "/api/completion/status" && req.method === "POST") {
        return json(service.completionStatus((await readJson(req))?.event));
      }
      if (url.pathname === "/api/publication" && req.method === "POST") {
        return json(await service.markPublished((await readJson(req))?.event));
      }
      if (url.pathname === "/api/scores" && req.method === "GET") {
        const days = Number(url.searchParams.get("days") || 7);
        if (days !== 1 && days !== 7 && days !== 21) throw new Error("days must be 1, 7 or 21");
        return json(service.scores(days, url.searchParams.get("published") === "true", Number(url.searchParams.get("limit") || 50)));
      }
      if (url.pathname === "/api/social-history" && req.method === "GET") {
        const authorsText = url.searchParams.get("authors") || "";
        const authors = authorsText ? authorsText.split(",").filter(Boolean) : [];
        const parseInteger = (name: string) => {
          const value = url.searchParams.get(name);
          if (value === null) return undefined;
          if (!/^\d+$/.test(value)) throw new Error(`${name} must be a non-negative integer`);
          return Number(value);
        };
        return json(service.socialHistory.history({ authors, since: parseInteger("since"), until: parseInteger("until"), limit: parseInteger("limit") }));
      }
      if (url.pathname === "/api/anniversary/roster" && req.method === "GET") return json({players:anniversary.roster,cutoff:anniversary.snapshot.cutoff});
      if (url.pathname === "/api/anniversary" && req.method === "GET") return json(anniversary.recap(url.searchParams.get("player") || ""));
      if (url.pathname === "/api/anniversary/compare" && req.method === "GET") return json(anniversary.comparison(url.searchParams.get("player") || "",url.searchParams.get("friend") || ""));
      if (url.pathname === "/api/player-history" && req.method === "GET") {
        return json(service.publicPlayerHistory(url.searchParams.get("pubkey") || ""));
      }
      if (url.pathname === "/api/player-history" && req.method === "POST") {
        return json(service.authenticatedHistory((await readJson(req))?.event));
      }
      if (url.pathname === "/api/comparison" && req.method === "GET") {
        const authors=(url.searchParams.get("authors")||"").split(",").filter(Boolean);
        if(authors.length>100||authors.some(a=>!/^[0-9a-f]{64}$/.test(a)))throw new Error("Invalid authors");
        return json(comparisonBoard(service.db,authors));
      }
      if (url.pathname === "/api/top-streaks" && req.method === "GET") {
        const limitText = url.searchParams.get("limit") || "50";
        if (!/^\d+$/.test(limitText)) throw new Error("limit must be an integer");
        return json(service.socialHistory.topStreaks(Number(limitText)));
      }
      if (url.pathname === "/api/leaderboard") {
        return json(service.leaderboard(Number(url.searchParams.get("limit") || 50)));
      }
      if (url.pathname.startsWith("/api/")) {
        return json({ ok: false, error: "Not found" }, { status: 404 });
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      return staticResponse(url.pathname);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return json({ ok: false, error: message }, { status: 400 });
    }
  },
});

console.log(`Word5 server listening on ${server.url}`);
