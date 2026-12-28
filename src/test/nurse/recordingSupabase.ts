import { schemaProblems } from '../../../tests/support/schema';

export interface Call {
  table: string;
  operation: 'select' | 'insert' | 'update' | 'delete' | 'rpc';
  payload?: unknown;
  filters: [method: string, ...args: unknown[]][];
}

export type Reply = { data?: unknown; error?: unknown; count?: number | null };

/** A Supabase stand-in that remembers what was asked, in order, and answers from `reply`. */
export function recordingSupabase(reply: (call: Call) => Reply | undefined = () => undefined) {
  const calls: Call[] = [];
  let answer = reply;

  const run = (call: Call, single: boolean) => {
    calls.push(call);
    const { data = single ? null : [], error = null, count = null } = answer(call) ?? {};
    return Promise.resolve({ data: error ? null : data, error, count });
  };

  const builder = (call: Call) => {
    let single = false;
    const chain: Record<string, unknown> = new Proxy(
      {},
      {
        get(_, method: string) {
          if (method === 'then') {
            const sent = run(call, single);
            return sent.then.bind(sent);
          }
          return (...args: unknown[]) => {
            if (method === 'insert' || method === 'update' || method === 'upsert') {
              call.operation = method === 'update' ? 'update' : 'insert';
              call.payload = args[0];
            } else if (method === 'delete') call.operation = 'delete';
            else if (method === 'single' || method === 'maybeSingle') single = true;
            else call.filters.push([method, ...args]);
            return chain;
          };
        },
      }
    );
    return chain;
  };

  const channel = { on: () => channel, subscribe: () => channel, unsubscribe: () => undefined };

  return {
    calls,
    setReply: (next: typeof reply) => {
      answer = next;
    },
    /** Rows written to a table, in order. */
    written: (table: string, operation: 'insert' | 'update' = 'insert') =>
      calls
        .filter((call) => call.table === table && call.operation === operation)
        .flatMap((call) => call.payload as Record<string, unknown>),
    /** Every write the live database would refuse. Expect `[]`. */
    refusedWrites: () =>
      calls.flatMap((call) =>
        call.operation === 'insert' || call.operation === 'update'
          ? [call.payload as Record<string, unknown>]
              .flat()
              .flatMap((row) => schemaProblems(call.table, row, call.operation as 'insert'))
          : []
      ),
    client: {
      from: (table: string) => builder({ table, operation: 'select', filters: [] }),
      rpc: (name: string, args: unknown) =>
        builder({ table: name, operation: 'rpc', payload: args, filters: [] }),
      functions: { invoke: async () => ({ data: null, error: null }) },
      channel: () => channel,
      removeChannel: () => undefined,
    },
  };
}
