/**
 * A stand-in for the Supabase client that records what a hook asks for and answers
 * from a script. Tests check the recorded payloads against the live schema.
 */
export interface RecordedCall {
  table: string;
  operation: 'select' | 'insert' | 'update' | 'delete';
  columns?: string;
  payload?: Record<string, unknown>;
  filters: [method: string, ...args: unknown[]][];
}

type Answer = { data?: unknown; error?: unknown; count?: number | null };
type Responder = (call: RecordedCall) => Answer | undefined;

export function recordingSupabase() {
  const calls: RecordedCall[] = [];
  const rpcCalls: { name: string; args: unknown }[] = [];
  const state: { respond: Responder; rpc: (name: string, args: unknown) => Answer | undefined } = {
    respond: () => undefined,
    rpc: () => undefined,
  };

  const from = (table: string) => {
    const call: RecordedCall = { table, operation: 'select', filters: [] };
    let recorded = false;
    const settle = () => {
      if (!recorded) calls.push(call);
      recorded = true;
      return { data: null, error: null, count: null, ...state.respond(call) };
    };
    const builder: Record<string, unknown> = {
      select: (columns?: string) => {
        call.columns = columns;
        return builder;
      },
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve().then(settle).then(resolve, reject),
    };
    for (const operation of ['insert', 'update', 'delete'] as const) {
      builder[operation] = (payload?: Record<string, unknown>) => {
        call.operation = operation;
        call.payload = payload;
        return builder;
      };
    }
    for (const method of [
      'eq',
      'neq',
      'or',
      'in',
      'is',
      'not',
      'gt',
      'gte',
      'lt',
      'lte',
      'ilike',
      'order',
      'range',
      'limit',
      'single',
      'maybeSingle',
    ]) {
      builder[method] = (...args: unknown[]) => {
        call.filters.push([method, ...args]);
        return builder;
      };
    }
    return builder;
  };

  const channel = () => {
    const self = { on: () => self, subscribe: () => self, unsubscribe: () => undefined };
    return self;
  };

  return {
    calls,
    rpcCalls,
    /** Answers table calls. Return undefined for "no rows, no error". */
    respond: (responder: Responder) => {
      state.respond = responder;
    },
    respondRpc: (responder: (name: string, args: unknown) => Answer | undefined) => {
      state.rpc = responder;
    },
    reset: () => {
      calls.length = 0;
      rpcCalls.length = 0;
      state.respond = () => undefined;
      state.rpc = () => undefined;
    },
    find: (table: string, operation: RecordedCall['operation']) =>
      calls.filter((call) => call.table === table && call.operation === operation),
    client: {
      from,
      rpc: async (name: string, args: unknown) => {
        rpcCalls.push({ name, args });
        return { data: null, error: null, ...state.rpc(name, args) };
      },
      channel,
      removeChannel: () => undefined,
      functions: { invoke: async () => ({ data: null, error: null }) },
      auth: { getSession: async () => ({ data: { session: null }, error: null }) },
    },
  };
}
