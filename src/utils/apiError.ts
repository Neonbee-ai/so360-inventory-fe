/** Typed access to errors thrown by `inventoryService.request` (message + HTTP status). */

export function errorMessage(e: unknown, fallback: string): string {
    return e instanceof Error && e.message ? e.message : fallback;
}

export function errorStatus(e: unknown): number | undefined {
    if (typeof e === 'object' && e !== null && 'status' in e) {
        const status = (e as { status: unknown }).status;
        return typeof status === 'number' ? status : undefined;
    }
    return undefined;
}
