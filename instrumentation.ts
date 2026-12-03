// Runs once when a Next.js server instance starts (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md).
// Loads each backend's /api/info/Get into the API registry, independent of any login (Hamid, 2026-12-02).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { loadApiRegistry } = await import('@/src/server/backend/api-registry');
  await loadApiRegistry();
}
