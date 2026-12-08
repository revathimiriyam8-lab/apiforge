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
