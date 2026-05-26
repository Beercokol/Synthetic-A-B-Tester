import {
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { spawn, type ChildProcess } from "child_process";
import { createInterface } from "readline";

/* ------------------------------------------------------------------ */
/*  MCP JSON-RPC types                                                */
/* ------------------------------------------------------------------ */

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params?: Record<string, unknown>;
}

interface JsonRpcNotification {
  jsonrpc: "2.0";
  method: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

interface McpToolContent {
  type: "text" | "image" | "resource";
  text?: string;
}

interface McpToolResult {
  content: McpToolContent[];
  isError?: boolean;
}

/* ------------------------------------------------------------------ */
/*  Pending request tracker                                           */
/* ------------------------------------------------------------------ */

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

/* ------------------------------------------------------------------ */
/*  Service                                                           */
/* ------------------------------------------------------------------ */

/**
 * Сервис для взаимодействия с Confluence MCP-сервером через stdio.
 *
 * MCP-сервер запускается как дочерний процесс (npx @mcp-servers/confluence)
 * и общается по stdin/stdout через JSON-RPC 2.0.
 *
 * Конфигурация через .env:
 *   CONFLUENCE_URL       — базовый URL Confluence
 *   CONFLUENCE_EMAIL     — email для Basic-авторизации
 *   CONFLUENCE_TOKEN     — API-токен Confluence
 *   MCP_CONFLUENCE_CMD   — команда запуска MCP-сервера (default: "sh")
 *   MCP_CONFLUENCE_ARG   — аргумент команды (default: запуск через npx)
 */
@Injectable()
export class ConfluenceMcpService implements OnModuleDestroy {
  private readonly logger = new Logger(ConfluenceMcpService.name);

  /* ---- MCP process state ---- */
  private mcpProcess: ChildProcess | null = null;
  private requestId = 0;
  private pending = new Map<number, PendingRequest>();
  private initialized = false;
  private connecting: Promise<void> | null = null;
  private availableTools: string[] = [];

  /* ---- Config ---- */
  private readonly confluenceUrl: string;
  private readonly confluenceEmail: string;
  private readonly confluenceToken: string;
  private readonly mcpCmd: string;
  private readonly mcpArg: string;

  constructor(private readonly configService: ConfigService) {
    // TODO: Добавь CONFLUENCE_URL в .env (например https://confluence.company.team)
    this.confluenceUrl = this.configService.get<string>("CONFLUENCE_URL", "");
    // TODO: Добавь CONFLUENCE_EMAIL в .env
    this.confluenceEmail = this.configService.get<string>(
      "CONFLUENCE_EMAIL",
      "",
    );
    // TODO: Добавь CONFLUENCE_TOKEN в .env
    this.confluenceToken = this.configService.get<string>(
      "CONFLUENCE_TOKEN",
      "",
    );
    this.mcpCmd = this.configService.get<string>("MCP_CONFLUENCE_CMD", "sh");
    this.mcpArg = this.configService.get<string>(
      "MCP_CONFLUENCE_ARG",
      "npx -y @mcp-servers/confluence@latest",
    );
  }

  /* ================================================================ */
  /*  Lifecycle                                                       */
  /* ================================================================ */

  onModuleDestroy(): void {
    this.disconnect();
  }

  /* ================================================================ */
  /*  Public API                                                      */
  /* ================================================================ */

  /** Получить текст Confluence-страницы по её URL */
  async fetchPageText(pageUrl: string): Promise<string> {
    await this.ensureConnected();

    this.logger.log(`Fetching Confluence page: ${pageUrl}`);

    const toolName = this.resolveToolName(
      "confluence_get_page",
      "get_page",
      "getPage",
      "read_page",
    );
    const args = this.buildPageArgs(toolName, pageUrl);

    try {
      const result = await this.callTool(toolName, args);
      const text = this.extractTextFromResult(result);

      if (!text) {
        throw new ServiceUnavailableException(
          "MCP-сервер вернул пустой контент страницы",
        );
      }

      this.logger.log(`Fetched page text (${text.length} chars)`);
      return text;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      this.logger.error(`Failed to fetch page: ${pageUrl}`, error);
      throw new ServiceUnavailableException(
        "Не удалось получить страницу через MCP-сервер Confluence.",
      );
    }
  }

  /** Получить дополнительный контекст по ID тестов из Confluence */
  async fetchAdditionalContext(testIds: string[]): Promise<string[]> {
    if (!testIds.length) return [];

    await this.ensureConnected();

    this.logger.log(`Fetching additional context for ${testIds.length} tests`);

    const results: string[] = [];

    // MCP-серверы обычно не имеют batch-метода, запрашиваем по одному
    for (const id of testIds) {
      try {
        const toolName = this.resolveToolName(
          "confluence_get_page",
          "get_page",
          "getPage",
          "read_page",
        );
        const args = this.buildPageArgs(toolName, id);
        const result = await this.callTool(toolName, args);
        const text = this.extractTextFromResult(result);
        if (text) results.push(text);
      } catch (error) {
        this.logger.warn(`Failed to fetch context for test ${id}: ${error}`);
      }
    }

    return results;
  }

  /* ================================================================ */
  /*  MCP connection management                                       */
  /* ================================================================ */

  /** Ленивое подключение — процесс стартует при первом запросе */
  private async ensureConnected(): Promise<void> {
    if (this.initialized && this.mcpProcess) return;

    if (this.connecting) {
      await this.connecting;
      return;
    }

    this.connecting = this.connect();
    try {
      await this.connecting;
    } finally {
      this.connecting = null;
    }
  }

  private async connect(): Promise<void> {
    this.logger.log("Starting Confluence MCP server...");

    this.mcpProcess = spawn(this.mcpCmd, ["-c", this.mcpArg], {
      env: {
        ...process.env,
        ...(this.confluenceUrl && { CONFLUENCE_URL: this.confluenceUrl }),
        ...(this.confluenceEmail && {
          CONFLUENCE_EMAIL: this.confluenceEmail,
        }),
        ...(this.confluenceToken && {
          CONFLUENCE_TOKEN: this.confluenceToken,
        }),
      },
      stdio: ["pipe", "pipe", "pipe"],
    });

    /* ---- stdout → JSON-RPC responses ---- */
    const rl = createInterface({ input: this.mcpProcess.stdout! });
    rl.on("line", (line: string) => {
      this.handleMessage(line);
    });

    /* ---- stderr → debug logs ---- */
    this.mcpProcess.stderr?.on("data", (data: Buffer) => {
      const msg = data.toString().trim();
      if (msg) this.logger.debug(`MCP stderr: ${msg}`);
    });

    /* ---- process lifecycle ---- */
    this.mcpProcess.on("exit", (code) => {
      this.logger.warn(`MCP process exited with code ${code}`);
      this.initialized = false;
      this.connecting = null;
      this.rejectAllPending(`MCP process exited with code ${code}`);
    });

    this.mcpProcess.on("error", (err) => {
      this.logger.error(`MCP process error: ${err.message}`);
      this.initialized = false;
      this.connecting = null;
      this.rejectAllPending(`MCP process error: ${err.message}`);
    });

    /* ---- MCP protocol: initialize ---- */
    await this.initializeMcp();

    this.initialized = true;
    this.logger.log("Confluence MCP server connected successfully");
  }

  /** MCP handshake: initialize + notifications/initialized */
  private async initializeMcp(): Promise<void> {
    const result = (await this.sendRequest("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: {
        name: "synthetic-ab-tester",
        version: "1.0.0",
      },
    })) as {
      serverInfo?: { name?: string; version?: string };
      capabilities?: Record<string, unknown>;
    };

    this.logger.log(
      `MCP server: ${result?.serverInfo?.name ?? "unknown"} v${result?.serverInfo?.version ?? "?"}`,
    );

    // Обязательное уведомление после initialize
    this.sendNotification("notifications/initialized", {});

    // Список доступных инструментов
    try {
      const toolsResult = (await this.sendRequest("tools/list", {})) as {
        tools?: Array<{ name: string; description?: string }>;
      };
      this.availableTools = (toolsResult?.tools ?? []).map((t) => t.name);
      this.logger.log(
        `MCP tools available: ${this.availableTools.join(", ") || "(none)"}`,
      );
    } catch {
      this.logger.warn(
        "Could not list MCP tools — will try tool names by convention",
      );
    }
  }

  private disconnect(): void {
    if (this.mcpProcess) {
      try {
        this.mcpProcess.kill("SIGTERM");
      } catch {
        // already dead
      }
      this.mcpProcess = null;
    }
    this.initialized = false;
    this.rejectAllPending("MCP client disconnected");
  }

  /* ================================================================ */
  /*  JSON-RPC transport                                              */
  /* ================================================================ */

  private sendRequest(
    method: string,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.mcpProcess?.stdin?.writable) {
        return reject(new Error("MCP process stdin is not writable"));
      }

      const id = ++this.requestId;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP request timeout: ${method} (id=${id})`));
      }, 60_000);

      this.pending.set(id, { resolve, reject, timer });

      const message: JsonRpcRequest = { jsonrpc: "2.0", id, method, params };
      const payload = JSON.stringify(message);

      this.logger.debug(`MCP → ${payload.slice(0, 200)}`);
      this.mcpProcess.stdin.write(payload + "\n");
    });
  }

  private sendNotification(
    method: string,
    params: Record<string, unknown>,
  ): void {
    if (!this.mcpProcess?.stdin?.writable) return;

    const message: JsonRpcNotification = { jsonrpc: "2.0", method, params };
    this.mcpProcess.stdin.write(JSON.stringify(message) + "\n");
  }

  private handleMessage(line: string): void {
    if (!line.trim()) return;

    try {
      const msg = JSON.parse(line) as JsonRpcResponse;

      this.logger.debug(`MCP ← ${line.slice(0, 200)}`);

      if (msg.id != null && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id)!;
        clearTimeout(timer);
        this.pending.delete(msg.id);

        if (msg.error) {
          reject(
            new Error(`MCP error [${msg.error.code}]: ${msg.error.message}`),
          );
        } else {
          resolve(msg.result);
        }
      }
    } catch {
      // Игнорируем не-JSON строки (логи процесса и т.д.)
    }
  }

  private rejectAllPending(reason: string): void {
    for (const [id, { reject, timer }] of this.pending) {
      clearTimeout(timer);
      reject(new Error(reason));
    }
    this.pending.clear();
  }

  /* ================================================================ */
  /*  MCP tool calls                                                  */
  /* ================================================================ */

  private async callTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<McpToolResult> {
    const result = await this.sendRequest("tools/call", {
      name,
      arguments: args,
    });

    // MCP возвращает { content: [...], isError?: boolean }
    return result as McpToolResult;
  }

  /* ================================================================ */
  /*  Helpers                                                         */
  /* ================================================================ */

  /**
   * Выбрать имя инструмента из списка доступных.
   * Если ни одно из имён не найдено — вернуть первое предложенное (convention).
   */
  private resolveToolName(...candidates: string[]): string {
    for (const name of candidates) {
      if (this.availableTools.includes(name)) return name;
    }
    // Fallback — вернуть первое; если не существует, MCP вернёт ошибку
    this.logger.warn(
      `None of [${candidates.join(", ")}] found in tools list. ` +
        `Available: [${this.availableTools.join(", ")}]. ` +
        `Trying "${candidates[0]}" as fallback.`,
    );
    return candidates[0];
  }

  /** Построить аргументы для вызова инструмента в зависимости от его имени */
  private buildPageArgs(
    toolName: string,
    pageUrl: string,
  ): Record<string, unknown> {
    // confluence_get_page ожидает page_id
    if (toolName === "confluence_get_page") {
      const pageId = this.extractPageId(pageUrl);
      return { page_id: pageId ?? pageUrl };
    }

    // Инструменты поиска
    if (
      toolName === "confluence_search_pages" ||
      toolName === "confluence_cql_search" ||
      toolName === "confluence_advanced_search"
    ) {
      return { query: pageUrl };
    }

    if (toolName === "search") {
      return { query: pageUrl };
    }

    // Fallback: извлечь pageId из URL если возможно
    const pageId = this.extractPageId(pageUrl);

    if (pageId) {
      return { pageId, url: pageUrl };
    }

    return { url: pageUrl };
  }

  /** Извлечь pageId из Confluence URL */
  private extractPageId(url: string): string | null {
    try {
      const u = new URL(url);
      const pageId = u.searchParams.get("pageId");
      if (pageId) return pageId;

      // /pages/viewpage.action?pageId=XXX
      // /display/SPACE/Title  →  нет pageId
      const match = u.pathname.match(/\/pages\/.*?(\d+)/);
      if (match) return match[1];
    } catch {
      // not a URL — maybe it's already a pageId
      if (/^\d+$/.test(url.trim())) return url.trim();
    }
    return null;
  }

  /** Извлечь текст из результата MCP-инструмента */
  private extractTextFromResult(result: McpToolResult): string {
    if (!result?.content) return "";

    return result.content
      .filter((c) => c.type === "text" && c.text)
      .map((c) => c.text!)
      .join("\n");
  }
}
