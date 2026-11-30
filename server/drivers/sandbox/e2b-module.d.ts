// Optional dependency: the E2B desktop SDK is only needed when E2B sandboxes
// are configured. These ambient declarations keep the server typecheck green
// without making the package a hard dependency; at runtime the lazy import
// rejects cleanly when the package is absent.
declare module "@e2b/desktop" {
  export interface SandboxProcessExecResult {
    stdout: string;
    stderr: string;
    exitCode: number;
  }
  export class SandboxProcess {
    exec(argv: string[], opts?: { cwd?: string; timeout?: number }): Promise<SandboxProcessExecResult>;
  }
  export class Sandbox {
    /** The sandbox's id (also available as `sandboxId` on a created instance). */
    sandboxId: string;
    static create(template: string, opts?: { apiKey?: string }): Promise<Sandbox>;
    static connect(id: string, opts?: { apiKey?: string }): Promise<Sandbox>;
    static getInfo(id: string, opts?: { apiKey?: string }): Promise<{ state: string }>;
    static kill(id: string, opts?: { apiKey?: string }): Promise<void>;
    static pause(id: string, opts?: { apiKey?: string }): Promise<void>;
    readonly process: SandboxProcess;
  }
}
