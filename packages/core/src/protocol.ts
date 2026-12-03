import { z } from 'zod';

export const ChannelSchema = z.enum([
  'fs',
  'term',
  'search',
  'lsp',
  'git',
  'config',
  'sys',
  'runner',
]);

export type Channel = z.infer<typeof ChannelSchema>;

export const RpcRequestSchema = z.object({
  id: z.string(),
  channel: ChannelSchema,
  method: z.string(),
  params: z.unknown().optional(),
});

export type RpcRequest = z.infer<typeof RpcRequestSchema>;

export interface RpcResponse {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

export interface RpcEvent {
  channel: Channel;
  event: string;
  data: unknown;
}
