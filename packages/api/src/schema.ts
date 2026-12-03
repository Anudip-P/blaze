export const BLAZE_API_TYPE = 'blaze.api';
export const BLAZE_API_VERSION = 1;

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface ApiFormFile {
  name: string;
  type: string;
  size: number;
  dataBase64: string;
}

export interface ApiKeyValue {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  fieldType?: 'text' | 'file';
  fileMode?: 'single' | 'multiple';
  files?: ApiFormFile[];
}

export interface ApiAuth {
  type: 'none' | 'bearer' | 'basic' | 'apikey';
  bearerToken?: string;
  basicUser?: string;
  basicPass?: string;
  apiKeyName?: string;
  apiKeyValue?: string;
  apiKeyIn?: 'header' | 'query';
}

export interface SavedApiResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  setCookies: string[];
  body: string;
  sizeBytes: number;
  durationMs: number;
  timestampz: string;
  error?: string;
}

export interface ApiRequestItem {
  id: string;
  name: string;
  collectionId: string | null;
  method: HttpMethod;
  url: string;
  params: ApiKeyValue[];
  headers: ApiKeyValue[];
  auth: ApiAuth;
  bodyType: 'none' | 'json' | 'raw' | 'form' | 'urlencoded';
  bodyText: string;
  formFields: ApiKeyValue[];
  cookies: ApiKeyValue[];
  lastResponse?: SavedApiResponse | null;
  createdAt?: string;
  updatedAt: string;
}

export interface ApiCollection {
  id: string;
  name: string;
  collapsed?: boolean;
}

export interface BlazeApiDocument {
  type: typeof BLAZE_API_TYPE;
  version: number;
  collections: ApiCollection[];
  requests: ApiRequestItem[];
  variables: ApiKeyValue[];
  sessionCookies: ApiKeyValue[];
  activeRequestId: string;
  createdAt?: string;
  updatedAt: string;
}

export type ParseApiResult =
  | { ok: true; doc: BlazeApiDocument }
  | { ok: false; error: string };

export function createNewRequest(name = 'New Request', collectionId: string | null = null): ApiRequestItem {
  const now = new Date().toISOString();
  return {
    id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    collectionId,
    method: 'GET',
    url: 'https://jsonplaceholder.typicode.com/todos/1',
    params: [],
    headers: [{ id: `h_${Date.now()}`, key: 'Accept', value: 'application/json', enabled: true }],
    auth: { type: 'none' },
    bodyType: 'none',
    bodyText: '',
    formFields: [],
    cookies: [],
    lastResponse: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function createEmptyApiDocument(): BlazeApiDocument {
  const now = new Date().toISOString();
  const firstReq = createNewRequest('Get Sample Todo', null);
  return {
    type: BLAZE_API_TYPE,
    version: BLAZE_API_VERSION,
    collections: [],
    requests: [firstReq],
    variables: [{ id: 'v_1', key: 'baseUrl', value: 'https://jsonplaceholder.typicode.com', enabled: true }],
    sessionCookies: [],
    activeRequestId: firstReq.id,
    createdAt: now,
    updatedAt: now,
  };
}

export function parseApiDocument(raw: string): ParseApiResult {
  if (raw.trim() === '') {
    return { ok: true, doc: createEmptyApiDocument() };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<BlazeApiDocument>;
    if (!parsed || typeof parsed !== 'object' || parsed.type !== BLAZE_API_TYPE) {
      return { ok: false, error: 'Invalid Blaze API document (missing type: "blaze.api")' };
    }
    const base = createEmptyApiDocument();
    const requests = Array.isArray(parsed.requests) && parsed.requests.length > 0 ? parsed.requests : base.requests;
    return {
      ok: true,
      doc: {
        type: BLAZE_API_TYPE,
        version: typeof parsed.version === 'number' ? parsed.version : BLAZE_API_VERSION,
        collections: Array.isArray(parsed.collections) ? parsed.collections : [],
        requests,
        variables: Array.isArray(parsed.variables) ? parsed.variables : base.variables,
        sessionCookies: Array.isArray(parsed.sessionCookies) ? parsed.sessionCookies : [],
        activeRequestId:
          typeof parsed.activeRequestId === 'string' && requests.some((r) => r.id === parsed.activeRequestId)
            ? parsed.activeRequestId
            : requests[0]!.id,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON' };
  }
}

export function serializeApiDocument(doc: BlazeApiDocument): string {
  return JSON.stringify({ ...doc, updatedAt: new Date().toISOString() }, null, 2);
}
