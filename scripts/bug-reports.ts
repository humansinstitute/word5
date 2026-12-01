#!/usr/bin/env bun
import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const HELP = `Private Word5 support reports (Rick/Pete reviewer identity)
  bun scripts/bug-reports.ts list [--all] [--status open] [--limit 50] [--cursor value]
  bun scripts/bug-reports.ts get <report-id>
  bun scripts/bug-reports.ts reply <report-id> --body-file <text-file> [--request-id <uuid>]
  bun scripts/bug-reports.ts update <report-id> --status investigating --revision <n>
      [--body-file <text-file>] [--request-id <uuid>]
Options: --base <canonical HTTPS base ending /> --dry-run
The server enforces reviewer access. Reports and replies remain private HTTP data.
Uses the current session's Autopilot capability broker; no raw keys or relay posts.
Retry mutations with the same --request-id after uncertain delivery.
`;

export async function buildRequest(args: string[]) {
  const [operation, ...rest] = args;
  if (!['list', 'get', 'reply', 'update'].includes(operation)) throw new Error(HELP);
  const flags = new Map<string, string | boolean>();
  const positionals: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith('--')) { positionals.push(arg); continue; }
    if (flags.has(arg)) throw new Error(`Duplicate option ${arg}`);
    if (['--all', '--dry-run'].includes(arg)) flags.set(arg, true);
    else {
      if (!['--status', '--limit', '--cursor', '--body-file', '--request-id', '--base', '--revision'].includes(arg)) throw new Error(`Unknown option ${arg}`);
      const value = rest[++i];
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${arg}`);
      flags.set(arg, value);
    }
  }
  const allowed = new Set(['--base', '--dry-run', ...(operation === 'list' ? ['--all', '--status', '--limit', '--cursor'] : operation === 'get' ? [] : operation === 'reply' ? ['--body-file', '--request-id'] : ['--status', '--revision', '--body-file', '--request-id'])]);
  for (const flag of flags.keys()) if (!allowed.has(flag)) throw new Error(`${flag} is not valid for ${operation}`);
  if (positionals.length !== (operation === 'list' ? 0 : 1)) throw new Error('Expected exactly one report ID, or none for list');
  const base = String(flags.get('--base') || 'https://otherstuff.ai/word5/');
  const parsed = new URL(base);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash || !parsed.pathname.endsWith('/') || parsed.href !== base) throw new Error('Use a canonical HTTPS base ending in /');
  const body: Record<string, unknown> = operation === 'list' ? { scope: flags.has('--all') ? 'all' : 'mine' } : { reportId: positionals[0] };
  if (operation === 'list') {
    if (flags.has('--limit')) {
      const text = String(flags.get('--limit'));
      if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 50) throw new Error('limit must be 1–50');
      body.limit = Number(text);
    }
    if (flags.has('--cursor')) body.cursor = flags.get('--cursor');
  }
  if (flags.has('--status')) {
    const status = flags.get('--status');
    if (!['open', 'investigating', 'needs_info', 'fixed', 'closed'].includes(String(status))) throw new Error('Invalid report status');
    body.status = status;
  }
  if (operation === 'reply' || operation === 'update') {
    const requestId = String(flags.get('--request-id') || randomUUID());
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) throw new Error('request-id must be a UUID');
    body.clientRequestId = requestId;
    if (flags.has('--body-file')) {
      const file = Bun.file(String(flags.get('--body-file')));
      if (file.size > 16000) throw new Error('Reply file is too large');
      const text = (await file.text()).trim();
      if (!text || text.length > 4000) throw new Error('Reply must contain 1–4000 characters');
      body.body = text;
    } else if (operation === 'reply') throw new Error('reply requires --body-file');
    if (operation === 'update') {
      const revision = String(flags.get('--revision') || '');
      if (!body.status || !/^\d+$/.test(revision) || !Number.isSafeInteger(Number(revision))) throw new Error('update requires --status and --revision');
      body.expectedRevision = Number(revision);
    }
  }
  return { operation, url: base + 'api/bug-reports/' + operation, body, dryRun: flags.has('--dry-run') };
}

async function main() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes('--help')) { console.log(HELP); return; }
  const request = await buildRequest(args);
  if (request.dryRun) { console.log(JSON.stringify(request, null, 2)); return; }
  const body = JSON.stringify(request.body);
  const checkout = process.env.AUTOPILOT_REPO || join(homedir(), 'code/wm/autopilot');
  const { callCapabilityBroker } = await import(pathToFileURL(join(checkout, 'src/mcp/capability-client.ts')).href);
  const auth = await callCapabilityBroker('/api/mcp/capabilities/nip98', {
    url: request.url, method: 'POST', bodyHash: createHash('sha256').update(body).digest('hex'),
  });
  // Keep the idempotency identity available if an HTTP acknowledgement is lost.
  if (request.body.clientRequestId) console.error(`Request ID: ${request.body.clientRequestId}`);
  const response = await fetch(request.url, { method: 'POST', redirect: 'error',
    headers: { authorization: auth.token, 'content-type': 'application/json' }, body,
    signal: AbortSignal.timeout(30000) });
  const result = await response.json();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${result.error || 'Support request rejected'}`);
  console.log(JSON.stringify(result, null, 2));
}
if (import.meta.main) main().catch(error => { console.error(error.message); process.exitCode = 1; });
