import { expect } from 'vitest';

/**
 * Hrefs of the breadcrumb links rendered by the Design System PageTrail stub
 * (`nav[aria-label="Breadcrumb"] a`). Fails loudly when the nav is missing, so a
 * selector or stub change cannot make a trail assertion pass silently.
 */
export const trailHrefs = (container: ParentNode = document): string[] => {
    const nav = container.querySelector('nav[aria-label="Breadcrumb"]');
    expect(nav, 'breadcrumb <nav aria-label="Breadcrumb"> was not rendered').not.toBeNull();
    const links = Array.from(nav!.querySelectorAll('a'));
    expect(links.length, 'breadcrumb nav has no links').toBeGreaterThan(0);
    return links.map((a) => a.getAttribute('href') ?? '');
};
