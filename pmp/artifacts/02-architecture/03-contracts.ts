/**
 * CONTRACT STUBS — design only. No implementation.
 * Product code is locked until G2. Paths are illustrative until WP cards.
 */

export type ClientId =
  | "claude-desktop"
  | "cursor"
  | "claude-code"
  | "codex"
  | "vscode"
  | "deepseek-harness"
  | "grok"
  | "chatgpt"
  | "n8n"
  | "other";

export type ClientTier = "auto" | "guided" | "manual" | "unsupported";

export type TerminalState =
  | "connected"
  | "guided"
  | "copied"
  | "not-installed"
  | "failed"
  | "unsupported";

export type ConnectionStage =
  | "detect"
  | "consent"
  | "backup"
  | "write"
  | "reload"
  | "verify"
  | "done";

export type ConnectErrorCode =
  | "session_expired"
  | "session_used"
  | "session_invalid"
  | "client_not_installed"
  | "config_not_found"
  | "config_invalid_json"
  | "config_readonly"
  | "backup_failed"
  | "write_failed"
  | "cli_missing"
  | "reload_failed"
  | "verify_failed"
  | "verify_timeout"
  | "token_scope"
  | "unsupported_client"
  | "consent_cancelled";

/** Server → browser */
export interface CreateSessionRequest {
  clients?: ClientId[];
}

export interface CreateSessionResponse {
  sessionId: string;
  token: string;          // plaintext returned once; browser does not persist it
  expiresAt: string;
  deepLink: string;       // relay://connect?session=...
  manualCode: string;     // fallback when protocol handler is unavailable
}

/** Connector → server; Authorization: Bearer <scoped token> */
export interface SessionLookupResponse {
  sessionId: string;
  expiresAt: string;
  requestedClients: ClientId[];
  capabilities: ClientCapability[];
}

export interface ClientCapability {
  id: ClientId;
  displayName: string;
  tier: ClientTier;
  officialUrl?: string;
  reason?: string; // required for unsupported
}

export interface DetectedClient {
  id: ClientId;
  detected: boolean;
  version?: string;
  location?: string; // path or CLI name, no secrets
  confidence: "high" | "low";
}

export interface ConnectorPlan {
  sessionId: string;
  detected: DetectedClient[];
  selected: ClientId[];
  actions: PlannedAction[];
}

export interface PlannedAction {
  clientId: ClientId;
  kind: "write-config" | "run-cli" | "reload-app" | "manual";
  target: string; // allowlisted path or CLI command, no secrets
}

/** Connector → server */
export interface ReportResultRequest {
  sessionId: string;
  clientId: ClientId;
  state: TerminalState;
  stage: ConnectionStage;
  detail: string;
  errorCode?: ConnectErrorCode;
  verifiedAt?: string;
}

export interface ReportResultResponse {
  accepted: boolean;
}

/** Server-side verifier */
export interface VerifyRequest {
  clientId: ClientId;
  transport: "http";
  url: string; // Relay MCP endpoint, token supplied separately
}

export interface VerifyResponse {
  ok: boolean;
  initialized: boolean;
  toolCount: number;
  errorCode?: ConnectErrorCode;
  detail?: string;
}

/** Client adapter contract; every Auto/Guided adapter implements it. */
export interface ClientAdapter {
  readonly id: ClientId;
  readonly tier: ClientTier;

  detect(): Promise<DetectedClient>;
  plan(input: { sessionToken: string; selected: boolean }): Promise<PlannedAction[]>;
  install(plan: PlannedAction, ctx: AdapterContext): Promise<ReportResultRequest>;
  verify(ctx: AdapterContext): Promise<VerifyResponse>;
  remove(ctx: AdapterContext): Promise<ReportResultRequest>;
}

export interface AdapterContext {
  sessionId: string;
  scopedToken: string;
  dataDir: string;      // connector-owned, local
  backupDir: string;    // connector-owned, local
  fetch: typeof fetch;
  now: () => Date;
}

/** Web state machine; exactly one terminal state per row. */
export interface ClientRowState {
  clientId: ClientId;
  tier: ClientTier;
  state: TerminalState | "idle" | "running";
  detail?: string;
  retryable?: boolean;
}

/** REST surface */
export interface ConnectApi {
  createSession(req: CreateSessionRequest): Promise<CreateSessionResponse>;
  getSession(sessionId: string, token: string): Promise<SessionLookupResponse>;
  reportResult(sessionId: string, token: string, result: ReportResultRequest): Promise<ReportResultResponse>;
  verify(sessionId: string, token: string, req: VerifyRequest): Promise<VerifyResponse>;
}
