// BDD contract (Pulse 155bf15e, 905ab823): this MFE runs inside the Shell's BrowserRouter,
// mounted at /inventory/*, /procurement/* and /vendors/*. An absolute path that is not under one
// of the Shell's mounts lands on the Shell's "Page Not Found" screen (that is how New ASN and
// New Transfer broke). Every absolute path handed to navigate(), and every trail/breadcrumb
// `to:` (PageTrail renders it as a real <a href>), must start with a Shell root.
import { describe, it, expect } from 'vitest';

const sources = import.meta.glob(['./**/*.tsx', './**/*.ts', '!./**/*.test.*', '!./**/*.spec.*'], {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>;

export const SHELL_ROOTS = ['/inventory', '/procurement', '/vendors', '/org/billing'];

const LITERAL_PATH = /['"`](\/[^'"`$]*)/g;
const TRAIL_TO = /\bto(?::\s*|=\{?\s*)['"`](\/[^'"`$]*)/g;

// "/" alone is the Shell dashboard (used by the hidden-feature fallback in App.tsx).
const underShellRoot = (path: string): boolean =>
  path === '/' ||
  SHELL_ROOTS.some((root) => path === root || path.startsWith(`${root}/`) || path.startsWith(`${root}?`));

/** The text of each navigate(...) call's arguments, balanced over parentheses. */
function navigateArgs(src: string): string[] {
  const out: string[] = [];
  const re = /\bnavigate\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 1;
    let i = m.index + m[0].length;
    const start = i;
    while (i < src.length && depth > 0) {
      if (src[i] === '(') depth++;
      else if (src[i] === ')') depth--;
      i++;
    }
    out.push(src.slice(start, i - 1));
  }
  return out;
}

export function offendersIn(file: string, src: string): string[] {
  const out: string[] = [];
  for (const args of navigateArgs(src)) {
    for (const m of args.matchAll(LITERAL_PATH)) if (!underShellRoot(m[1])) out.push(`${file}: navigate ${m[1]}`);
  }
  for (const m of src.matchAll(TRAIL_TO)) if (!underShellRoot(m[1])) out.push(`${file}: to ${m[1]}`);
  return out;
}

describe('Absolute navigation stays inside a Shell mount', () => {
  it('Given every page and component, When it navigates or links to an absolute path, Then the path starts with a Shell-mounted root', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    const offenders = Object.entries(sources).flatMap(([file, src]) => offendersIn(file, src));
    expect(offenders).toEqual([]);
  });

  it('Given a conditional navigate with a bare path in either branch, Then it is reported', () => {
    expect(offendersIn('x.tsx', "navigate(id ? `/client-inbound/${id}` : '/client-inbound')")).toHaveLength(2);
  });

  it('Given a trail item whose to: is a bare path, Then it is reported', () => {
    expect(offendersIn('x.tsx', "const trail = [{ label: 'Transfers', to: '/transfers' }];")).toHaveLength(1);
  });

  it('Given double quotes or a JSX to= prop with a bare path, Then it is reported', () => {
    expect(offendersIn('x.tsx', 'navigate("/transfers/new"); <Link to="/stock-counts" />')).toHaveLength(2);
  });

  it('Given paths under the Shell roots, Then nothing is reported', () => {
    expect(offendersIn('x.tsx', "navigate(ok ? `/inventory/transfers/${id}` : '/procurement/pr'); const t = [{ to: '/vendors' }];")).toEqual([]);
  });

  it('Given the New ASN and New Transfer actions, Then they target the Inventory mount', () => {
    expect(sources['./pages/client-inbound/ClientAsnListPage.tsx']).toContain("navigate('/inventory/client-inbound/new')");
    expect(sources['./pages/transfers/TransferListPage.tsx']).toContain("navigate('/inventory/transfers/new')");
  });
});
