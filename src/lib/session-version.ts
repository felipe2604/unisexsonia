export function isSessionVersionCurrent(tokenVersion: unknown, currentVersion: number): boolean {
  return typeof tokenVersion === "number"
    && Number.isSafeInteger(tokenVersion)
    && tokenVersion === currentVersion;
}
