/** "Relish 0.1.0", so people can tell support which version they have. */
export function version_line(version: string | null | undefined): string {
  return version ? `Relish ${version}` : "Relish";
}
