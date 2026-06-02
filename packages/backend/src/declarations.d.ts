declare module "@lancedb/lancedb" {
  export interface Connection {
    tableNames(): Promise<string[]>;
    openTable(name: string): Promise<Table>;
  }

  export interface Table {
    search(vector: number[]): SearchQuery;
    countRows(): Promise<number>;
  }

  export interface SearchQuery {
    limit(k: number): SearchQuery;
    toArray(): Promise<Record<string, unknown>[]>;
  }

  export function connect(uri: string): Promise<Connection>;
}

declare module "@xenova/transformers" {
  export function pipeline(
    task: string,
    model: string,
    options?: Record<string, unknown>,
  ): Promise<unknown>;
}
