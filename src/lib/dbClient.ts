let authListeners: Array<(event: string, session: any) => void> = [];
const realtimeListeners = new Map<string, Array<{ id: string; callback: () => void }>>();
let sseSource: EventSource | null = null;

function triggerAuthChange(event: string, session: any) {
  authListeners.forEach((listener) => {
    try {
      listener(event, session);
    } catch (err) {
      console.error('Error triggering auth listener:', err);
    }
  });
}

function setupRealtimeStream() {
  if (typeof window === 'undefined') return;
  if (sseSource) return;

  try {
    sseSource = new EventSource('/api/db/stream');
    sseSource.onmessage = (event: MessageEvent) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload?.table) {
          const list = realtimeListeners.get(payload.table);
          if (list) {
            list.forEach((item) => {
              try {
                item.callback();
              } catch (err) {
                console.error('Error invoking real-time event handler:', err);
              }
            });
          }
        }
      } catch {}
    };
    sseSource.onerror = () => {
      console.warn('Real-time PostgreSQL stream reconnecting...');
    };
  } catch (err) {
    console.warn('Failed to establish EventSource stream:', err);
  }
}

export interface DbQueryResult<T = any> {
  data: T;
  error: { message: string } | null;
}

class QueryBuilder implements PromiseLike<DbQueryResult> {
  private table: string;
  private action: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private filters: Array<{ field: string; operator: string; value: any }> = [];
  private orderOption: Array<{ column: string; ascending: boolean }> = [];
  private limitVal: number | null = null;
  private singleVal: boolean = false;
  private maybeSingleVal: boolean = false;
  private payloadVal: any = undefined;
  private upsertOpts: any = undefined;

  constructor(table: string) {
    this.table = table;
  }

  select(_fields?: string) {
    return this;
  }

  insert(payload: any) {
    this.action = 'insert';
    this.payloadVal = payload;
    return this;
  }

  update(payload: any) {
    this.action = 'update';
    this.payloadVal = payload;
    return this;
  }

  upsert(payload: any, options?: any) {
    this.action = 'upsert';
    this.payloadVal = payload;
    this.upsertOpts = options;
    return this;
  }

  delete() {
    this.action = 'delete';
    return this;
  }

  eq(field: string, value: any) {
    this.filters.push({ field, operator: 'eq', value });
    return this;
  }

  neq(field: string, value: any) {
    this.filters.push({ field, operator: 'neq', value });
    return this;
  }

  in(field: string, value: any) {
    this.filters.push({ field, operator: 'in', value });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orderOption.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  limit(val: number) {
    this.limitVal = val;
    return this;
  }

  single() {
    this.singleVal = true;
    return this;
  }

  maybeSingle() {
    this.maybeSingleVal = true;
    return this;
  }

  private async execute(): Promise<DbQueryResult> {
    const token = localStorage.getItem('auth_token') || '';
    const res = await fetch('/api/db/query', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token ? `Bearer ${token}` : '',
      },
      body: JSON.stringify({
        table: this.table,
        action: this.action,
        filters: this.filters,
        order: this.orderOption,
        limit: this.limitVal,
        single: this.singleVal,
        maybeSingle: this.maybeSingleVal,
        payload: this.payloadVal,
        upsertOptions: this.upsertOpts,
      }),
    });

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = body?.error?.message || body?.error || 'Database request failed';
      return { data: null, error: { message: errMsg } };
    }
    return { data: body.data, error: body.error || null };
  }

  then<TResult1 = DbQueryResult, TResult2 = never>(
    onfulfilled?: ((value: DbQueryResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export const db = {
  auth: {
    async signInWithPassword({ email, identifier, password }: any) {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: identifier || email, email, password }),
        });

        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body.error || 'اسم المستخدم أو كلمة المرور غير صحيحة');
        }

        localStorage.setItem('auth_token', body.session.access_token);
        localStorage.setItem('auth_session', JSON.stringify(body.session));

        triggerAuthChange('SIGNED_IN', body.session);
        return { data: body, error: null };
      } catch (err: any) {
        return { data: null, error: { message: err.message } };
      }
    },

    async signOut() {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('auth_session');
      triggerAuthChange('SIGNED_OUT', null);
      return { error: null };
    },

    async updateUser(payload: any) {
      try {
        const res = await fetch('/api/auth/update', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localStorage.getItem('auth_token') || ''}`,
          },
          body: JSON.stringify(payload),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'فشل تحديث بيانات المستخدم');

        const sessStr = localStorage.getItem('auth_session');
        if (sessStr && payload.data?.name) {
          const parsed = JSON.parse(sessStr);
          if (parsed.user) {
            parsed.user.user_metadata = {
              ...parsed.user.user_metadata,
              name: payload.data.name,
            };
            localStorage.setItem('auth_session', JSON.stringify(parsed));
            triggerAuthChange('USER_UPDATED', parsed);
          }
        }

        return { data: body, error: null };
      } catch (err: any) {
        return { data: null, error: { message: err.message } };
      }
    },

    onAuthStateChange(callback: (event: string, session: any) => void) {
      authListeners.push(callback);

      const stored = localStorage.getItem('auth_session');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          callback('SIGNED_IN', parsed);
        } catch {
          callback('SIGNED_OUT', null);
        }
      } else {
        callback('SIGNED_OUT', null);
      }

      return {
        data: {
          subscription: {
            unsubscribe: () => {
              authListeners = authListeners.filter((l) => l !== callback);
            },
          },
        },
      };
    },
  },

  from(table: string) {
    return new QueryBuilder(table);
  },

  subscribe(tables: string[], callback: () => void): () => void {
    setupRealtimeStream();
    const entries = tables.map((table) => ({
      table,
      id: `${table}_${Math.random().toString(36).slice(2)}`,
    }));

    for (const entry of entries) {
      const list = realtimeListeners.get(entry.table) || [];
      list.push({ id: entry.id, callback });
      realtimeListeners.set(entry.table, list);
    }

    return () => {
      for (const entry of entries) {
        const list = realtimeListeners.get(entry.table);
        if (list) {
          realtimeListeners.set(
            entry.table,
            list.filter((item) => item.id !== entry.id)
          );
        }
      }
    };
  },
};

export const authAdmin = {
  async createUser({ email, password, options }: any) {
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('auth_token') || ''}`,
        },
        body: JSON.stringify({ email, password, options }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'فشل إنشاء حساب المستخدم');

      return { data: body.data, error: null };
    } catch (err: any) {
      return { data: { user: null }, error: { message: err.message } };
    }
  },
};
