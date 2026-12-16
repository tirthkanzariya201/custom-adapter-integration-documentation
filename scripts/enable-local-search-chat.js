/**
 * Enable Search + Ask AI in local `jamdesk dev`.
 * Jamdesk CLI disables both by default (no search-data.json, DevOnlyNotice gates).
 * Run before `jamdesk dev`. Safe to re-run (idempotent).
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'node_modules', 'jamdesk');
const vendored = path.join(root, 'vendored');

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function write(file, content) {
  fs.writeFileSync(file, content, 'utf8');
  console.log('patched', path.relative(root, file));
}

function replaceOnce(file, find, replace) {
  const full = path.isAbsolute(file) ? file : path.join(root, file);
  if (!fs.existsSync(full)) {
    console.warn('skip missing', full);
    return;
  }
  let src = read(full);
  if (src.includes(find) === false && src.includes(replace)) {
    console.log('already patched', path.relative(root, full));
    return;
  }
  if (!src.includes(find)) {
    // Prefer replace-target check: prior partial patches may already contain MARK elsewhere
    if (replace.includes('tapmind-local-ai') && src.includes(replace.trim())) {
      console.log('already patched', path.relative(root, full));
      return;
    }
    console.warn('pattern not found in', path.relative(root, full));
    return;
  }
  write(full, src.replace(find, replace));
}

// Mark so re-runs are no-ops when already applied
const MARK = '/* tapmind-local-ai */';

// 1) Allow Search modal open in local dev
replaceOnce(
  path.join(vendored, 'hooks', 'useSearchOpenHandler.tsx'),
  `  const isDevMode = process.env.NODE_ENV !== 'production';

  const onSearchOpen = useCallback(() => {
    if (isDevMode) {
      showNotice(DEV_FEATURE.SEARCH);
      return;
    }
    setIsSearchOpen(true);
  }, [isDevMode, showNotice, setIsSearchOpen]);`,
  `  const isDevMode = false; ${MARK}

  const onSearchOpen = useCallback(() => {
    setIsSearchOpen(true);
  }, [setIsSearchOpen]);`,
);

// 2) Allow Ask AI panel + shortcuts in local dev
replaceOnce(
  path.join(vendored, 'hooks', 'useChatPanel.tsx'),
  `  const isDevMode = process.env.NODE_ENV !== 'production';
  useEffect(() => {
    if (!chatEnabled || isDevMode) return;`,
  `  const isDevMode = false; ${MARK}
  useEffect(() => {
    if (!chatEnabled || isDevMode) return;`,
);

replaceOnce(
  path.join(vendored, 'hooks', 'useChatPanel.tsx'),
  `  const isDevMode = process.env.NODE_ENV !== 'production';

  // Stable identity prevents Header/Sidebar keydown effects from
  // re-binding their listener on every render.
  const openChat = useCallback(() => {
    if (isDevMode) { showNotice(DEV_FEATURE.AI_CHAT); return; }
    setIsChatOpen(true);
  }, [isDevMode, showNotice, setIsChatOpen]);`,
  `  const isDevMode = false; ${MARK}

  // Stable identity prevents Header/Sidebar keydown effects from
  // re-binding their listener on every render.
  const openChat = useCallback(() => {
    setIsChatOpen(true);
  }, [setIsChatOpen]);`,
);

// 3) Mount SearchModal in local chrome
for (const rel of [
  path.join('components', 'navigation', 'Header.tsx'),
  path.join('components', 'navigation', 'Sidebar.tsx'),
  path.join('components', 'errors', 'NotFoundContent.tsx'),
]) {
  const full = path.join(vendored, rel);
  if (!fs.existsSync(full)) continue;
  let src = read(full);
  if (src.includes(MARK)) {
    console.log('already patched', path.relative(root, full));
    continue;
  }
  if (!src.includes('{!isDevMode && (')) {
    console.warn('SearchModal gate not found in', rel);
    continue;
  }
  write(full, src.replace('{!isDevMode && (', `{true && ( ${MARK}`));
}

// 4) Local Ask AI → same-origin proxy → production chat
replaceOnce(
  path.join(vendored, 'components', 'layout', 'LayoutWrapper.tsx'),
  `  // In local dev (no ISR_MODE), middleware doesn't rewrite /_chat, so use the direct API path
  const chatEndpoint = process.env.NEXT_PUBLIC_PROJECT_SLUG
    ? \`/api/chat/\${process.env.NEXT_PUBLIC_PROJECT_SLUG}\`
    : \`\${linkPrefix}/_chat\`;`,
  `  // Local CLI: proxy Ask AI through /api/local-chat (avoids CORS to production).
  const chatEndpoint = process.env.NODE_ENV !== 'production'
    ? '/api/local-chat'
    : process.env.NEXT_PUBLIC_PROJECT_SLUG
      ? \`/api/chat/\${process.env.NEXT_PUBLIC_PROJECT_SLUG}\`
      : \`\${linkPrefix}/_chat\`; ${MARK}`,
);

// 5) Proxy route (synced into jamdesk workspace on next `jamdesk dev`)
const proxyDir = path.join(vendored, 'app', 'api', 'local-chat');
const proxyFile = path.join(proxyDir, 'route.ts');
fs.mkdirSync(proxyDir, { recursive: true });
if (!fs.existsSync(proxyFile) || !read(proxyFile).includes(MARK)) {
  write(
    proxyFile,
    `${MARK}
import { NextRequest } from 'next/server';

const PROD_CHAT = process.env.TAPMIND_PROD_CHAT_URL
  || 'https://custom-adapter-integration.jamdesk.app/_chat';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<Response> {
  const body = await request.text();
  const upstream = await fetch(PROD_CHAT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'Content-Type': upstream.headers.get('Content-Type') || 'text/event-stream',
      'Cache-Control': 'no-cache',
    },
  });
}
`,
  );
}

// 6) Build search-data.json during local jamdesk startup
const devJs = path.join(root, 'dist', 'commands', 'dev.js');
if (fs.existsSync(devJs)) {
  let src = read(devJs);
  if (!src.includes(MARK)) {
    const find =
      "const result = await runBuildScripts(['enhance-navigation.cjs', 'compile-snippets.cjs'], scriptOpts);";
    const replace =
      `const result = await runBuildScripts(['enhance-navigation.cjs', 'compile-snippets.cjs', 'build-search-index.cjs'], scriptOpts); ${MARK}`;
    if (src.includes(find)) {
      write(devJs, src.replace(find, replace));
    } else {
      console.warn('dev.js build-scripts pattern not found — search index may need a manual build');
    }
  } else {
    console.log('already patched', path.relative(root, devJs));
  }
}

// 7) Apply docs.json redirects + rewrites in local jamdesk dev
const nextConfigPath = path.join(vendored, 'next.config.js');
if (fs.existsSync(nextConfigPath)) {
  let src = read(nextConfigPath);
  if (!src.includes('function docsRewrites')) {
    // Prefer upgrading an existing redirects-only patch.
    if (src.includes('function docsRedirects') && !src.includes('function docsRewrites')) {
      const oldHelpers = `/** Local jamdesk dev does not apply docs.json redirects. Read workspace or project docs.json. */
function docsRedirects() {
  try {
    const candidates = [
      path.join(process.cwd(), 'public', 'docs.json'),
      path.join(process.cwd(), 'docs.json'),
    ];
    const docsPath = candidates.find((p) => fs.existsSync(p));
    if (!docsPath) return [];
    const docs = JSON.parse(fs.readFileSync(docsPath, 'utf8'));
    const seen = new Set();
    const rules = [];
    for (const rule of docs.redirects || []) {
      if (!rule || typeof rule.source !== 'string' || typeof rule.destination !== 'string') continue;
      let source = rule.source.startsWith('/') ? rule.source : \`/\${rule.source}\`;
      let destination = rule.destination.startsWith('/') ? rule.destination : \`/\${rule.destination}\`;
      destination = destination.split('#')[0];
      if (!destination || destination === source) continue;
      if (source.endsWith('/*')) source = \`\${source.slice(0, -2)}/:path*\`;
      else if (source.endsWith('*')) source = \`\${source.slice(0, -1)}:path*\`;
      if (destination.endsWith('/*')) destination = \`\${destination.slice(0, -2)}/:path*\`;
      else if (destination.endsWith('*')) destination = \`\${destination.slice(0, -1)}:path*\`;
      if (/[+()?]/.test(source) || /[+()?]/.test(destination)) continue;
      if (seen.has(source)) continue;
      seen.add(source);
      rules.push({
        source,
        destination,
        permanent: rule.permanent !== false,
      });
    }
    return rules;
  } catch {
    return [];
  }
}`;
      const newHelpers = `/** Local jamdesk dev does not apply docs.json redirects/rewrites. Read workspace or project docs.json. */
function loadDocsJson() {
  const candidates = [
    path.join(process.cwd(), 'public', 'docs.json'),
    path.join(process.cwd(), 'docs.json'),
  ];
  const docsPath = candidates.find((p) => fs.existsSync(p));
  if (!docsPath) return null;
  return JSON.parse(fs.readFileSync(docsPath, 'utf8'));
}

function normalizeRouteRule(rule) {
  if (!rule || typeof rule.source !== 'string' || typeof rule.destination !== 'string') return null;
  let source = rule.source.startsWith('/') ? rule.source : \`/\${rule.source}\`;
  let destination = rule.destination.startsWith('/') ? rule.destination : \`/\${rule.destination}\`;
  destination = destination.split('#')[0];
  if (!destination || destination === source) return null;
  if (source.endsWith('/*')) source = \`\${source.slice(0, -2)}/:path*\`;
  else if (source.endsWith('*')) source = \`\${source.slice(0, -1)}:path*\`;
  if (destination.endsWith('/*')) destination = \`\${destination.slice(0, -2)}/:path*\`;
  else if (destination.endsWith('*')) destination = \`\${destination.slice(0, -1)}:path*\`;
  if (/[+()?]/.test(source) || /[+()?]/.test(destination)) return null;
  return { source, destination };
}

// Turbopack strips trailing /index from the browser URL. A docs.json redirect
// of /admob -> /admob/index then loops with that strip. Use a rewrite instead.
function isIndexParentRule(rule) {
  return Boolean(rule && rule.destination === \`\${rule.source}/index\`);
}

function docsRedirects() {
  try {
    const docs = loadDocsJson();
    if (!docs) return [];
    const seen = new Set();
    const rules = [];
    for (const rule of docs.redirects || []) {
      const normalized = normalizeRouteRule(rule);
      if (!normalized || seen.has(normalized.source) || isIndexParentRule(normalized)) continue;
      seen.add(normalized.source);
      rules.push({
        ...normalized,
        permanent: rule.permanent !== false,
      });
    }
    return rules;
  } catch {
    return [];
  }
}

function docsRewrites() {
  try {
    const docs = loadDocsJson();
    if (!docs) return [];
    const fromRewrites = [];
    const fromIndexParents = [];
    for (const rule of docs.rewrites || []) {
      const normalized = normalizeRouteRule(rule);
      if (normalized) fromRewrites.push(normalized);
    }
    for (const rule of docs.redirects || []) {
      const normalized = normalizeRouteRule(rule);
      if (normalized && isIndexParentRule(normalized)) fromIndexParents.push(normalized);
    }
    const out = [];
    const seen = new Set();
    for (const normalized of [...fromRewrites, ...fromIndexParents]) {
      if (seen.has(normalized.source)) continue;
      seen.add(normalized.source);
      out.push(normalized);
    }
    return out;
  } catch {
    return [];
  }
}`;
      if (src.includes(oldHelpers)) {
        src = src.replace(oldHelpers, newHelpers);
      }
      if (src.includes(`async rewrites() {
    return [
      { source: '/images/:path*', destination: '/_jd/images/:path*' },`)) {
        src = src.replace(
          `async rewrites() {
    return [
      { source: '/images/:path*', destination: '/_jd/images/:path*' },`,
          `async rewrites() {
    return [
      ...docsRewrites(),
      { source: '/images/:path*', destination: '/_jd/images/:path*' },`,
        );
      }
      write(nextConfigPath, src);
    } else {
      console.warn('next.config.js redirects patch shape changed — rewrites not upgraded');
    }
  } else {
    console.log('already patched', path.relative(root, nextConfigPath));
  }
}

// 8) Copy page: reject Jamdesk "Building Your Site" HTML so we never clipboard
// the compile splash as if it were markdown (local `jamdesk dev` only).
replaceOnce(
  path.join(vendored, 'components', 'AIActionsMenu.tsx'),
  `      if (supportsClipboardItem) {
        const blobPromise = fetch(mdRelativePath)
          .then(res => {
            if (!res.ok) throw new Error(\`Failed to fetch: \${res.status}\`);
            return res.text();
          })
          .then(text => new Blob([text], { type: 'text/plain' }));

        await navigator.clipboard.write([
          new ClipboardItem({ 'text/plain': blobPromise }),
        ]);
      } else {
        const res = await fetch(mdRelativePath);
        if (!res.ok) throw new Error(\`Failed to fetch: \${res.status}\`);
        const text = await res.text();
        await navigator.clipboard.writeText(text);
      }`,
  `      const assertMarkdownExport = (text: string, contentType: string | null) => {
        const ct = (contentType || '').toLowerCase();
        const head = text.trimStart().slice(0, 32).toLowerCase();
        if (ct.includes('text/html') || head.startsWith('<!doctype') || head.startsWith('<html')) {
          throw new Error('Markdown export unavailable');
        }
        return text;
      }; ${MARK}

      if (supportsClipboardItem) {
        const blobPromise = fetch(mdRelativePath)
          .then(async res => {
            if (!res.ok) throw new Error(\`Failed to fetch: \${res.status}\`);
            const text = assertMarkdownExport(await res.text(), res.headers.get('content-type'));
            return new Blob([text], { type: 'text/plain' });
          });

        await navigator.clipboard.write([
          new ClipboardItem({ 'text/plain': blobPromise }),
        ]);
      } else {
        const res = await fetch(mdRelativePath);
        if (!res.ok) throw new Error(\`Failed to fetch: \${res.status}\`);
        const text = assertMarkdownExport(await res.text(), res.headers.get('content-type'));
        await navigator.clipboard.writeText(text);
      }`,
);

// 8b/8c) Sidebar + tab active matching for URL-only AdMob child pages are
// maintained in vendored Sidebar.tsx / navigation-resolver.ts (copied into the
// jamdesk workspace on `npm run dev`). Keep those files in sync when changing
// active-state behavior for /admob/liftoff.

console.log('Local Search + Ask AI patches applied.');
