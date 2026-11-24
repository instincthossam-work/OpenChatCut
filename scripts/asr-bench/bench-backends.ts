// whisper.cpp backends for the local ASR benchmark, driven exactly like
// desktop/native-asr-worker.ts drives them: a persistent whisper-server first,
// and the whisper-cli spawn (one process per file, model reloaded each time)
// when the server cannot start.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import {
  whisperCliArgs, whisperServerArgs, whisperServerForm, whisperServerText,
  type WhisperDecodeOptions, type WhisperServerVerboseJson,
} from '../../desktop/native-asr-decode.ts';
import { whisperTokensToChunks, type WhisperJson } from '../../desktop/native-asr-utils.ts';

export interface BenchBackend {
  readonly name: 'server' | 'cli';
  transcribe(wavPath: string, language: string, decode: WhisperDecodeOptions): Promise<{ text: string; ms: number }>;
  stop(): void;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

export function defaultServerBinary(whisperCliPath: string): string {
  return join(dirname(whisperCliPath), `whisper-server${process.platform === 'win32' ? '.exe' : ''}`);
}

/** Resolves null when the server exits or never reports healthy (the worker then falls back to the CLI). */
export async function startServerBackend(
  binary: string, ggmlPath: string, threads: number, readyTimeoutMs: number,
): Promise<BenchBackend | null> {
  if (!existsSync(binary)) return null;
  const port = await freePort();
  const child: ChildProcess = spawn(binary, whisperServerArgs(ggmlPath, port, threads), {
    stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true,
  });
  child.stderr?.resume();
  child.once('error', () => undefined);
  const deadline = Date.now() + readyTimeoutMs;
  let ready = false;
  while (Date.now() < deadline && child.exitCode === null) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) { ready = true; break; }
    } catch {
      // still loading
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!ready) {
    if (child.exitCode !== null) console.log(`  whisper-server exited with ${child.exitCode} during start-up`);
    child.kill();
    return null;
  }
  return {
    name: 'server',
    async transcribe(wavPath, language, decode) {
      const audio = new Blob([await readFile(wavPath)], { type: 'audio/wav' });
      const started = performance.now();
      const response = await fetch(`http://127.0.0.1:${port}/inference`, {
        method: 'POST', body: whisperServerForm(audio, language, decode),
      });
      if (!response.ok) throw new Error(`whisper-server inference failed (${response.status})`);
      const text = whisperServerText(await response.json() as WhisperServerVerboseJson);
      return { text, ms: performance.now() - started };
    },
    stop() {
      child.kill();
    },
  };
}

export function cliBackend(binary: string, ggmlPath: string, threads: number): BenchBackend {
  return {
    name: 'cli',
    async transcribe(wavPath, language, decode) {
      const started = performance.now();
      await new Promise<void>((resolve, reject) => {
        const child = spawn(binary, whisperCliArgs(ggmlPath, wavPath, language, true, decode, threads), {
          stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true,
        });
        let stderr = '';
        child.stderr.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-2000); });
        child.once('error', reject);
        child.once('close', (code) => (code === 0 ? resolve() : reject(new Error(`whisper-cli failed (${code}): ${stderr.slice(-400)}`))));
      });
      const ms = performance.now() - started;
      const jsonPath = `${wavPath}.json`;
      const json = JSON.parse(await readFile(jsonPath, 'utf8')) as WhisperJson;
      await rm(jsonPath, { force: true });
      return { text: whisperTokensToChunks(json.transcription).text, ms };
    },
    stop() {
      // one process per file; nothing stays running
    },
  };
}
