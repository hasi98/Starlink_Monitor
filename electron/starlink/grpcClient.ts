import fs from 'fs';
import path from 'path';
import * as grpc from '@grpc/grpc-js';
import * as protobuf from 'protobufjs';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const descriptor = require('protobufjs/ext/descriptor');

const HANDLE_PATH = '/SpaceX.API.Device.Device/Handle';

function toCamel(str: string): string {
  return str.replace(/_([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

function camelizeKeys(val: unknown): any {
  if (Array.isArray(val)) return val.map(camelizeKeys);
  if (val && typeof val === 'object' && !(val instanceof Buffer) && !(val instanceof Uint8Array)) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      out[toCamel(k)] = camelizeKeys(v);
    }
    return out;
  }
  return val;
}

export class StarlinkGrpcClient {
  private address: string;
  private client: grpc.Client;
  private RequestType: protobuf.Type;
  private ResponseType: protobuf.Type;

  constructor(address = '192.168.100.1:9200') {
    this.address = address;
    const fdsPath = path.join(__dirname, 'starlink_fds.pb');
    const buf = fs.readFileSync(fdsPath);
    const decoded = descriptor.FileDescriptorSet.decode(buf);
    const root: protobuf.Root = (protobuf.Root as unknown as {
      fromDescriptor: (d: unknown) => protobuf.Root;
    }).fromDescriptor(decoded);

    this.RequestType = root.lookupType('SpaceX.API.Device.Request');
    this.ResponseType = root.lookupType('SpaceX.API.Device.Response');
    this.client = new grpc.Client(this.address, grpc.credentials.createInsecure());
  }

  public setAddress(address: string): void {
    if (address !== this.address) {
      this.address = address;
      this.client.close();
      this.client = new grpc.Client(this.address, grpc.credentials.createInsecure());
    }
  }

  public close(): void {
    this.client.close();
  }

  private handle(payload: Record<string, unknown>, timeoutMs = 2500): Promise<Record<string, any>> {
    return new Promise((resolve, reject) => {
      const msg = this.RequestType.create(payload);
      const requestBytes = Buffer.from(this.RequestType.encode(msg).finish());
      const deadline = new Date(Date.now() + timeoutMs);

      this.client.makeUnaryRequest(
        HANDLE_PATH,
        (arg: Buffer) => arg,
        (arg: Buffer) => arg,
        requestBytes,
        new grpc.Metadata(),
        { deadline },
        (err, responseBytes) => {
          if (err) {
            reject(err);
            return;
          }
          if (!responseBytes) {
            reject(new Error('Empty gRPC response from dish'));
            return;
          }
          try {
            const decoded = this.ResponseType.decode(responseBytes);
            const obj = this.ResponseType.toObject(decoded, {
              enums: String,
              longs: Number,
              defaults: false,
            });
            resolve(camelizeKeys(obj));
          } catch (decodeErr) {
            reject(decodeErr);
          }
        }
      );
    });
  }

  public async getStatus(): Promise<Record<string, any>> {
    const resp = await this.handle({ get_status: {} }, 2200);
    return resp.dishGetStatus ?? {};
  }

  public async getHistory(): Promise<Record<string, any>> {
    const resp = await this.handle({ get_history: {} }, 3000);
    return resp.dishGetHistory ?? {};
  }

  public async getObstructionMap(): Promise<Record<string, any>> {
    const resp = await this.handle({ dish_get_obstruction_map: {} }, 3500);
    return resp.dishGetObstructionMap ?? {};
  }

  public async getDiagnostics(): Promise<Record<string, any>> {
    const resp = await this.handle({ get_diagnostics: {} }, 3000);
    return resp.dishGetDiagnostics ?? {};
  }

  public async getWifiStatus(): Promise<Record<string, any>> {
    const resp = await this.handle({ get_status: {} }, 2000);
    return resp.wifiGetStatus ?? {};
  }

  public async dishStow(unstow: boolean): Promise<void> {
    await this.handle({ dish_stow: { unstow } }, 5000);
  }

  public async reboot(): Promise<void> {
    await this.handle({ reboot: {} }, 5000);
  }

  public async clearObstructionMap(): Promise<void> {
    await this.handle({ dish_clear_obstruction_map: {} }, 5000);
  }

  public async runRouterSpeedTest(): Promise<{
    downloadMbps: number;
    uploadMbps: number;
    latencyMs: number;
  }> {
    const resp = await this.handle({ speed_test: {} }, 45000);
    const st = resp.speedTest ?? {};
    const rs = st.routerSpeedtest ?? {};
    const downloadMbps = Number(st.downloadMbps ?? rs.downloadMbps ?? (st.downloadBps ? st.downloadBps / 1_000_000 : 0));
    const uploadMbps = Number(st.uploadMbps ?? rs.uploadMbps ?? (st.uploadBps ? st.uploadBps / 1_000_000 : 0));
    const latencyMs = Number(st.latencyMs ?? rs.latencyMs ?? (st.latencyS ? st.latencyS * 1000 : 0));
    return { downloadMbps, uploadMbps, latencyMs };
  }

  public async setSnowMeltMode(mode: 'AUTO' | 'ALWAYS_ON' | 'ALWAYS_OFF'): Promise<void> {
    const enumMap: Record<string, number> = {
      AUTO: 0,
      ALWAYS_ON: 1,
      ALWAYS_OFF: 2,
    };
    await this.handle(
      {
        dish_set_config: {
          dish_config: {
            snow_melt_mode: enumMap[mode] ?? 0,
            apply_snow_melt_mode: true,
          },
        },
      },
      5000
    );
  }
}
