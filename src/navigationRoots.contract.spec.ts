// BDD contract (Pulse 155bf15e, 905ab823): this MFE runs inside the Shell's BrowserRouter,
// mounted at /inventory/*, /procurement/* and /vendors/*. An absolute navigate('/x') that is
// not under one of the Shell's mounts lands on the Shell's "Page Not Found" screen (that is how
// New ASN and New Transfer broke). Every absolute navigate target must start with a Shell root.
import { describe, it, expect } from 'vitest';

const sources = import.meta.glob(['./**/*.tsx', './**/*.ts', '!./**/*.test.*', '!./**/*.spec.*'], {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>;

const SHELL_ROOTS = ['/inventory', '/procurement', '/vendors', '/org/billing'];
const ABSOLUTE_NAVIGATE = /navigate\(\s*['`](\/[^'`$]*)/g;

function offenders(): string[] {
  const out: string[] = [];
  for (const [file, src] of Object.entries(sources)) {
    for (const m of src.matchAll(ABSOLUTE_NAVIGATE)) {
      const target = m[1];
      const ok = SHELL_ROOTS.some((root) => target === root || target.startsWith(`${root}/`) || target.startsWith(`${root}?`));
      if (!ok) out.push(`${file}: ${target}`);
    }
  }
  return out;
}

describe('Absolute navigation stays inside a Shell mount', () => {
  it('Given every page and component, When it navigates to an absolute path, Then the path starts with a Shell-mounted root', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    expect(offenders()).toEqual([]);
  });

  it('Given the New ASN and New Transfer actions, Then they target the Inventory mount', () => {
    const asn = sources['./pages/client-inbound/ClientAsnListPage.tsx'];
    const transfers = sources['./pages/transfers/TransferListPage.tsx'];
    expect(asn).toContain("navigate('/inventory/client-inbound/new')");
    expect(transfers).toContain("navigate('/inventory/transfers/new')");
  });
});
