# AGENTS.md â€” Unified Agent Platform Guidelines

## Core Architecture (Single Source of Truth)
- **Foundation:** Built on OpenMausBot (`E:\Agents_Bot\app`). Do NOT merge git histories or run multiple backend servers.
- **Process Model:** Keep the two-process architecture:
  1. Harness Server (`server/`): Node/TypeScript HTTP + SSE server on `127.0.0.1:8799` owning all agent child processes, permissions, and NDJSON event logs.
  2. Desktop/Web Client (`src/` + `electron/`): React 19 + Vite + Tailwind UI on `127.0.0.1:5199` with zero client-side transports (all state folded from the single SSE stream).
- **Driver SPI (`server/contracts.ts` & `server/drivers/`):** Every new LLM CLI or sandbox engine must implement the canonical driver contract and degrade gracefully to `"unavailable"` if its binary/key is missing.

## Platform & Legal Rules
- **Windows 11 Compatibility:** Use cross-platform path handling (`path.join`), Windows-safe process spawning (`child_process`), and ensure `pnpm package:win` builds cleanly.
- **Voice & Computer Control:** Preserve OpenMausBot's bundled Cua driver for Windows local desktop control and Fish Audio / ElevenLabs / Grok TTS/STT integrations.
- **License Compliance:** Preserve all Apache-2.0 and MIT `LICENSE` and `NOTICE` files from upstream repos. Do NOT copy LimeZu pixel-art assets from `references/munder-difflin` without attribution.

## Verification Gate
Before finishing any phase or task, run and pass:
- `pnpm typecheck`
- `pnpm test`
- `pnpm build`
