import { EventEmitter } from 'events';
import https from 'https';
import { SpeedTestProgress, SpeedTestResult, SpeedTestTarget } from '../../src/types/starlink';
import { StarlinkGrpcClient } from './grpcClient';

export class SpeedTestRunner extends EventEmitter {
  private abortController: AbortController | null = null;
  private running = false;

  public cancel(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.running = false;
  }

  private emitProgress(progress: SpeedTestProgress): void {
    this.emit('progress', progress);
  }

  public async run(
    target: SpeedTestTarget,
    mode: 'live' | 'demo',
    routerAddress = '192.168.1.1:9000'
  ): Promise<SpeedTestResult> {
    if (this.running) {
      throw new Error('A speed test is already running');
    }

    this.running = true;
    this.abortController = new AbortController();
    const signal = this.abortController.signal;

    try {
      if (mode === 'demo') {
        return await this.runDemo(target, signal);
      }
      if (target === 'router') {
        return await this.runRouter(routerAddress, signal);
      }
      return await this.runDevice(signal);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.emitProgress({
        running: false,
        target,
        phase: 'error',
        progressPct: 0,
        currentMbps: 0,
        latencyMs: null,
        downloadMbps: null,
        uploadMbps: null,
        error: msg,
      });
      throw err;
    } finally {
      this.running = false;
      this.abortController = null;
    }
  }

  private async runDemo(target: SpeedTestTarget, signal: AbortSignal): Promise<SpeedTestResult> {
    const latencyMs = 31 + Math.random() * 7;
    this.emitProgress({
      running: true,
      target,
      phase: 'latency',
      progressPct: 12,
      currentMbps: 0,
      latencyMs,
      downloadMbps: null,
      uploadMbps: null,
    });
    await this.sleep(500, signal);

    let dl = 0;
    for (let i = 1; i <= 12; i++) {
      if (signal.aborted) throw new Error('Speed test cancelled');
      dl = 110 + Math.sin(i * 0.4) * 28 + Math.random() * 14;
      this.emitProgress({
        running: true,
        target,
        phase: 'download',
        progressPct: 15 + (i / 12) * 42,
        currentMbps: dl,
        latencyMs,
        downloadMbps: dl,
        uploadMbps: null,
      });
      await this.sleep(200, signal);
    }

    let ul = 0;
    for (let i = 1; i <= 10; i++) {
      if (signal.aborted) throw new Error('Speed test cancelled');
      ul = 17 + Math.cos(i * 0.5) * 4 + Math.random() * 3;
      this.emitProgress({
        running: true,
        target,
        phase: 'upload',
        progressPct: 58 + (i / 10) * 40,
        currentMbps: ul,
        latencyMs,
        downloadMbps: dl,
        uploadMbps: ul,
      });
      await this.sleep(200, signal);
    }

    const result: SpeedTestResult = {
      id: `${Date.now()}`,
      timestamp: Date.now(),
      target,
      latencyMs,
      downloadMbps: dl,
      uploadMbps: ul,
      mode: 'demo',
    };

    this.emitProgress({
      running: false,
      target,
      phase: 'complete',
      progressPct: 100,
      currentMbps: 0,
      latencyMs,
      downloadMbps: dl,
      uploadMbps: ul,
    });

    return result;
  }

  private async runRouter(routerAddress: string, signal: AbortSignal): Promise<SpeedTestResult> {
    this.emitProgress({
      running: true,
      target: 'router',
      phase: 'download',
      progressPct: 20,
      currentMbps: 0,
      latencyMs: null,
      downloadMbps: null,
      uploadMbps: null,
    });

    const client = new StarlinkGrpcClient(routerAddress);
    const ticker = setInterval(() => {
      if (!signal.aborted) {
        this.emitProgress({
          running: true,
          target: 'router',
          phase: 'download',
          progressPct: 55,
          currentMbps: 0,
          latencyMs: null,
          downloadMbps: null,
          uploadMbps: null,
        });
      }
    }, 1000);

    try {
      const res = await client.runRouterSpeedTest();
      if (signal.aborted) throw new Error('Speed test cancelled');

      const result: SpeedTestResult = {
        id: `${Date.now()}`,
        timestamp: Date.now(),
        target: 'router',
        latencyMs: res.latencyMs,
        downloadMbps: res.downloadMbps,
        uploadMbps: res.uploadMbps,
        mode: 'live',
      };

      this.emitProgress({
        running: false,
        target: 'router',
        phase: 'complete',
        progressPct: 100,
        currentMbps: 0,
        latencyMs: res.latencyMs,
        downloadMbps: res.downloadMbps,
        uploadMbps: res.uploadMbps,
      });
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Router speed test unavailable (${msg}). Try "Device (This PC)" mode instead.`
      );
    } finally {
      clearInterval(ticker);
      client.close();
    }
  }

  private async runDevice(signal: AbortSignal): Promise<SpeedTestResult> {
    // 1. Latency probes
    this.emitProgress({
      running: true,
      target: 'device',
      phase: 'latency',
      progressPct: 5,
      currentMbps: 0,
      latencyMs: null,
      downloadMbps: null,
      uploadMbps: null,
    });

    const rtts: number[] = [];
    for (let i = 0; i < 4; i++) {
      if (signal.aborted) throw new Error('Speed test cancelled');
      const start = performance.now();
      await this.httpProbe('https://speed.cloudflare.com/__down?bytes=0', signal);
      rtts.push(performance.now() - start);
    }
    rtts.sort((a, b) => a - b);
    const latencyMs = rtts[Math.floor(rtts.length / 2)] ?? 0;

    // 2. Download phase (~6 seconds across 3 parallel streams)
    const downloadMbps = await this.measureDownload(latencyMs, signal);

    // 3. Upload phase (~5 seconds across 2 parallel streams)
    const uploadMbps = await this.measureUpload(latencyMs, downloadMbps, signal);

    const result: SpeedTestResult = {
      id: `${Date.now()}`,
      timestamp: Date.now(),
      target: 'device',
      latencyMs,
      downloadMbps,
      uploadMbps,
      mode: 'live',
    };

    this.emitProgress({
      running: false,
      target: 'device',
      phase: 'complete',
      progressPct: 100,
      currentMbps: 0,
      latencyMs,
      downloadMbps,
      uploadMbps,
    });

    return result;
  }

  private httpProbe(url: string, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const req = https.get(url, { signal, timeout: 4000 }, (res) => {
        res.on('data', () => {});
        res.on('end', () => resolve());
      });
      req.on('error', reject);
    });
  }

  private async measureDownload(latencyMs: number, signal: AbortSignal): Promise<number> {
    const durationMs = 8000;
    const warmupMs = 1500;
    const start = performance.now();
    let totalBytes = 0;
    let steadyBytes = 0;
    let steadyStart: number | null = null;

    const progressTimer = setInterval(() => {
      const now = performance.now();
      const elapsedTotal = now - start;
      let mbps = 0;
      if (steadyStart !== null && now > steadyStart + 100) {
        mbps = (steadyBytes * 8) / ((now - steadyStart) / 1000) / 1_000_000;
      } else {
        mbps = (totalBytes * 8) / Math.max(0.1, elapsedTotal / 1000) / 1_000_000;
      }
      const pct = Math.min(55, 12 + (elapsedTotal / durationMs) * 43);
      this.emitProgress({
        running: true,
        target: 'device',
        phase: 'download',
        progressPct: pct,
        currentMbps: mbps,
        latencyMs,
        downloadMbps: mbps,
        uploadMbps: null,
      });
    }, 200);

    const worker = () =>
      new Promise<void>((resolve) => {
        const fetchChunk = () => {
          if (signal.aborted || performance.now() - start >= durationMs) {
            resolve();
            return;
          }
          const req = https.get(
            'https://speed.cloudflare.com/__down?bytes=50000000',
            { signal, timeout: 10000 },
            (res) => {
              res.on('data', (chunk: Buffer) => {
                const now = performance.now();
                totalBytes += chunk.length;
                if (now - start >= warmupMs) {
                  if (steadyStart === null) steadyStart = now;
                  steadyBytes += chunk.length;
                }
                if (now - start >= durationMs) {
                  req.destroy();
                }
              });
              res.on('end', () => fetchChunk());
              res.on('error', () => resolve());
            }
          );
          req.on('error', () => resolve());
        };
        fetchChunk();
      });

    try {
      await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
      if (signal.aborted) throw new Error('Speed test cancelled');
      const now = performance.now();
      if (steadyStart !== null && now > steadyStart + 500) {
        return (steadyBytes * 8) / ((now - steadyStart) / 1000) / 1_000_000;
      }
      const elapsed = Math.max(0.1, (now - start) / 1000);
      return (totalBytes * 8) / elapsed / 1_000_000;
    } finally {
      clearInterval(progressTimer);
    }
  }

  private async measureUpload(
    latencyMs: number,
    downloadMbps: number,
    signal: AbortSignal
  ): Promise<number> {
    const durationMs = 7000;
    const warmupMs = 1500;
    const start = performance.now();
    let totalBytes = 0;
    let steadyBytes = 0;
    let steadyStart: number | null = null;
    const payload = Buffer.alloc(1024 * 1024, 0x61); // 1 MB chunk

    const progressTimer = setInterval(() => {
      const now = performance.now();
      const elapsedTotal = now - start;
      let mbps = 0;
      if (steadyStart !== null && now > steadyStart + 100) {
        mbps = (steadyBytes * 8) / ((now - steadyStart) / 1000) / 1_000_000;
      } else {
        mbps = (totalBytes * 8) / Math.max(0.1, elapsedTotal / 1000) / 1_000_000;
      }
      const pct = Math.min(98, 56 + (elapsedTotal / durationMs) * 42);
      this.emitProgress({
        running: true,
        target: 'device',
        phase: 'upload',
        progressPct: pct,
        currentMbps: mbps,
        latencyMs,
        downloadMbps,
        uploadMbps: mbps,
      });
    }, 200);

    const worker = () =>
      new Promise<void>((resolve) => {
        const sendChunk = () => {
          if (signal.aborted || performance.now() - start >= durationMs) {
            resolve();
            return;
          }
          const req = https.request(
            'https://speed.cloudflare.com/__up',
            {
              method: 'POST',
              signal,
              timeout: 10000,
              headers: {
                'Content-Type': 'application/octet-stream',
                'Content-Length': payload.length,
              },
            },
            (res) => {
              res.on('data', () => {});
              res.on('end', () => {
                const now = performance.now();
                totalBytes += payload.length;
                if (now - start >= warmupMs) {
                  if (steadyStart === null) steadyStart = now;
                  steadyBytes += payload.length;
                }
                sendChunk();
              });
              res.on('error', () => resolve());
            }
          );
          req.on('error', () => resolve());
          req.write(payload);
          req.end();
        };
        sendChunk();
      });

    try {
      await Promise.all([worker(), worker(), worker(), worker()]);
      if (signal.aborted) throw new Error('Speed test cancelled');
      const now = performance.now();
      if (steadyStart !== null && now > steadyStart + 500) {
        return (steadyBytes * 8) / ((now - steadyStart) / 1000) / 1_000_000;
      }
      const elapsed = Math.max(0.1, (now - start) / 1000);
      return (totalBytes * 8) / elapsed / 1_000_000;
    } finally {
      clearInterval(progressTimer);
    }
  }

  private sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error('Speed test cancelled'));
        return;
      }
      const t = setTimeout(resolve, ms);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          reject(new Error('Speed test cancelled'));
        },
        { once: true }
      );
    });
  }
}
