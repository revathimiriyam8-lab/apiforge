export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface KeyValueRow {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  description?: string;
}

export type AuthType = 'none' | 'basic' | 'bearer' | 'apikey' | 'custom';

export interface AuthConfig {
  type: AuthType;
  username?: string;
  password?: string;
  token?: string;
  apiKeyName?: string;
  apiKeyValue?: string;
  apiKeyIn?: 'header' | 'query';
  customHeaderName?: string;
  customHeaderValue?: string;
}

export type BodyMode = 'none' | 'json' | 'raw' | 'urlencoded' | 'multipart';

export interface BodyConfig {
  mode: BodyMode;
  raw: string;
  formRows: KeyValueRow[];
}

export type AssertionType =
  | 'status_equals'
  | 'status_range'
  | 'time_below'
  | 'header_exists'
  | 'header_equals'
  | 'json_exists'
  | 'json_equals'
  | 'json_contains';

export interface AssertionRule {
  id: string;
  enabled: boolean;
  type: AssertionType;
  target: string;
  expected: string;
}

export interface AssertionResult {
  id: string;
  label: string;
  passed: boolean;
  expected: string;
  actual: string;
  source: 'rule' | 'script';
}

export interface ApiRequestItem {
  id: string;
  name: string;
  description?: string;
  folderId?: string | null;
  method: HttpMethod;
  url: string;
  params: KeyValueRow[];
  headers: KeyValueRow[];
  auth: AuthConfig;
  body: BodyConfig;
  assertions: AssertionRule[];
  testScript: string;
  exampleResponse?: string;
  updatedAt: string;
}

export interface CollectionFolder {
  id: string;
  name: string;
  description?: string;
}

export interface ApiCollection {
  id: string;
  name: string;
  description: string;
  baseUrl?: string;
  folders: CollectionFolder[];
  requests: ApiRequestItem[];
  createdAt: string;
  updatedAt: string;
}

export interface EnvironmentVariable {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  secret: boolean;
  description?: string;
}

export interface ApiEnvironment {
  id: string;
  name: string;
  kind: 'development' | 'testing' | 'production' | 'custom';
  baseUrl: string;
  variables: EnvironmentVariable[];
  updatedAt: string;
}

export interface HistoryEntry {
  id: string;
  method: HttpMethod;
  url: string;
  resolvedUrl: string;
  targetType: 'external' | 'mock';
  statusCode: number | null;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  timestamp: string;
  collectionId?: string | null;
  requestId?: string | null;
  requestName?: string;
  errorCategory?: string;
  errorMessage?: string;
}

export interface ExecuteRequestPayload {
  requestId: string;
  method: HttpMethod;
  url: string;
  params: KeyValueRow[];
  headers: KeyValueRow[];
  auth: AuthConfig;
  body: BodyConfig;
  timeoutMs: number;
  followRedirects: boolean;
  maxRedirects: number;
  verifyTls: boolean;
  collectionId?: string | null;
  savedRequestId?: string | null;
  requestName?: string;
  rawUrlTemplate?: string;
  secretValues?: string[];
}

export type ErrorCategory =
  | 'connection'
  | 'timeout'
  | 'tls'
  | 'blocked_target'
  | 'cancelled'
  | 'invalid_request'
  | 'http_error'
  | 'application';

export interface ExecuteResponsePayload {
  ok: boolean;
  targetType: 'external' | 'mock';
  finalUrl: string;
  status: number | null;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  headers: Record<string, string>;
  contentType: string;
  body: string;
  isBase64?: boolean;
  redirected?: boolean;
  redirectCount?: number;
  errorCategory?: ErrorCategory;
  errorMessage?: string;
  tlsWarning?: boolean;
}

export interface MockRoute {
  id: string;
  name: string;
  method: HttpMethod;
  path: string;
  statusCode: number;
  delayMs: number;
  headers: KeyValueRow[];
  body: string;
  matchQueryKey?: string;
  matchQueryValue?: string;
  matchHeaderKey?: string;
  matchHeaderValue?: string;
  enabled: boolean;
}

export interface MockServerConfig {
  id: string;
  name: string;
  description: string;
  running: boolean;
  routes: MockRoute[];
  createdAt: string;
  updatedAt: string;
}

export interface MockRequestLog {
  id: string;
  serverId: string;
  timestamp: string;
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: string;
  matchedRouteId: string | null;
  matchedRouteName: string | null;
  statusCode: number;
  durationMs: number;
}

export interface ApiSettings {
  theme: 'dark' | 'light';
  defaultTimeoutMs: number;
  verifyTls: boolean;
  followRedirects: boolean;
  maxRedirects: number;
  maxHistoryEntries: number;
  storeSensitiveInHistory: boolean;
  projectDir: string;
}

export interface BackupRecord {
  id: string;
  filename: string;
  createdAt: string;
  sizeBytes: number;
  collectionsCount: number;
  environmentsCount: number;
  mocksCount: number;
}

export interface DocPage {
  collectionId: string;
  markdown: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface AuthStatusResponse {
  authenticated: boolean;
  hasUsers: boolean;
  user: AuthUser | null;
}

export type WorkspaceSection =
  | 'landing'
  | 'workbench'
  | 'dashboard'
  | 'mocks'
  | 'docs'
  | 'performance'
  | 'import-export'
  | 'settings';
