// Optional dependency: the Daytona SDK is only needed when Daytona sandboxes
// are configured. These ambient declarations keep the server typecheck green
// without making the package a hard dependency; at runtime the lazy import
// rejects cleanly when the package is absent.
declare module "@daytona/sdk" {
  export interface SandboxProcess {
    executeCommand(command: string, opts?: { cwd?: string; timeout?: number }): Promise<{ output: string; exitCode: number }>;
  }
  export interface Sandbox {
    process: SandboxProcess;
    state(): Promise<string>;
    start(): Promise<void>;
    stop(): Promise<void>;
    delete(): Promise<void>;
  }
  export const Daytona: {
    create(params: unknown, opts?: { apiKey?: string; apiUrl?: string }): Promise<Sandbox>;
    get(idOrName: string, opts?: { apiKey?: string; apiUrl?: string }): Promise<Sandbox>;
  };
}
