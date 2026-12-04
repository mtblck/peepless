// Just enough of each host's globals to typecheck the starters (tsconfig.starters.json).
declare const process: { env: Record<string, string | undefined> }
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Response | Promise<Response>): unknown }
declare module '$env/dynamic/private' {
  export const env: Record<string, string | undefined>
}
