import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Columns2,
  LogIn,
  LogOut,
  Moon,
  Plus,
  Rows2,
  Settings,
  Sliders,
  Sun,
  X,
} from 'lucide-react';
import type {
  ApiCollection,
  ApiEnvironment,
  ApiRequestItem,
  ApiSettings,
  AssertionResult,
  AuthUser,
  BackupRecord,
  ExecuteResponsePayload,
  HistoryEntry,
  HttpMethod,
  MockRequestLog,
  MockServerConfig,
  WorkspaceSection,
} from './types/apiforge';
import { api, setAuthToken } from './utils/api';
import { runAssertions } from './utils/assertions';
import {
  buildEnvMap,
  getSecretValues,
  resolveAuth,
  resolveBody,
  resolveKeyValueRows,
  resolveTemplateString,
} from './utils/variables';
import { CurlModal } from './components/CurlModal';
import { DashboardView } from './components/DashboardView';
import { DocsView } from './components/DocsView';
import { EnvironmentModal } from './components/EnvironmentModal';
import { ImportExportView } from './components/ImportExportView';
import { LandingPage } from './components/LandingPage';
import { LoginModal } from './components/LoginModal';
import { MockServerView } from './components/MockServerView';
import { PerformanceView } from './components/PerformanceView';
import { RequestBuilder } from './components/RequestBuilder';
import { ResponseInspector } from './components/ResponseInspector';
import { SettingsView } from './components/SettingsView';
import { Sidebar, methodTextClass } from './components/Sidebar';

interface RequestTabState {
  tabId: string;
  collectionId: string | null;
  request: ApiRequestItem;
  isDirty: boolean;
  isSending: boolean;
  inFlightId: string | null;
  response: ExecuteResponsePayload | null;
  assertions: AssertionResult[];
}

function createBlankRequest(overrides?: Partial<ApiRequestItem>): ApiRequestItem {
  return {
    id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: overrides?.name || 'Untitled Request',
    description: overrides?.description || '',
    folderId: overrides?.folderId ?? null,
    method: overrides?.method || 'GET',
    url: overrides?.url || '{{base_url}}/users',
    params: overrides?.params || [],
    headers: overrides?.headers || [{ id: `h-${Date.now()}`, key: 'Accept', value: 'application/json', enabled: true }],
    auth: overrides?.auth || { type: 'none' },
    body: overrides?.body || { mode: 'none', raw: '', formRows: [] },
    assertions: overrides?.assertions || [
      { id: `a-${Date.now()}`, enabled: true, type: 'status_range', target: 'status', expected: '2xx' },
    ],
    testScript: overrides?.testScript ?? '',
    exampleResponse: overrides?.exampleResponse,
    updatedAt: new Date().toISOString(),
  };
}

const DEFAULT_SETTINGS: ApiSettings = {
  theme: 'dark',
  defaultTimeoutMs: 15000,
  verifyTls: true,
  followRedirects: true,
  maxRedirects: 5,
  maxHistoryEntries: 200,
  storeSensitiveInHistory: false,
  projectDir: 'APIForgeProjects',
};

export default function App() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [section, setSection] = useState<WorkspaceSection>('landing');
  const [collections, setCollections] = useState<ApiCollection[]>([]);
  const [environments, setEnvironments] = useState<ApiEnvironment[]>([]);
  const [activeEnvId, setActiveEnvId] = useState<string | null>(() => localStorage.getItem('apiforge_active_env'));
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [mocks, setMocks] = useState<MockServerConfig[]>([]);
  const [mockLogs, setMockLogs] = useState<MockRequestLog[]>([]);
  const [settings, setSettings] = useState<ApiSettings>(DEFAULT_SETTINGS);
  const [backups, setBackups] = useState<BackupRecord[]>([]);

  // Local authentication state (token held strictly in memory, never in localStorage)
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [hasUsers, setHasUsers] = useState<boolean>(false);
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);
  const [loginModalMode, setLoginModalMode] = useState<'login' | 'register' | undefined>(undefined);
  const [loginPrompt, setLoginPrompt] = useState<string>('');
  const [pendingSection, setPendingSection] = useState<WorkspaceSection | null>(null);

  const [tabs, setTabs] = useState<RequestTabState[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [envModalOpen, setEnvModalOpen] = useState(false);
  const [curlModalOpen, setCurlModalOpen] = useState(false);
  const [toast, setToast] = useState<string>('');

  // Resizable panel layout state
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('apiforge_sidebar_w'));
    return saved >= 200 && saved <= 440 ? saved : 268;
  });
  const [splitOrientation, setSplitOrientation] = useState<'vertical' | 'horizontal'>(() =>
    localStorage.getItem('apiforge_split_dir') === 'horizontal' ? 'horizontal' : 'vertical'
  );
  const [splitRatio, setSplitRatio] = useState<number>(50);
  const workbenchContainerRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? '' : curr)), 2400);
  }, []);

  // Sync theme to document root
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [settings.theme]);

  // Bootstrap from local JSON storage (with recovery of open Workbench tabs from browser LocalStorage)
  const loadWorkspace = useCallback(() => {
    setLoading(true);
    setLoadError('');
    api
      .bootstrap()
      .then((data) => {
        setCollections(data.collections);
        setEnvironments(data.environments);
        setHistory(data.history);
        setMocks(data.mocks);
        setMockLogs(data.mockLogs);
        setSettings(data.settings);
        setBackups(data.backups);

        const storedEnv = localStorage.getItem('apiforge_active_env');
        const resolvedEnvId =
          data.environments.find((e) => e.id === storedEnv)?.id || data.environments[0]?.id || null;
        setActiveEnvId(resolvedEnvId);

        let restoredTabs: RequestTabState[] | null = null;
        try {
          const rawTabs = localStorage.getItem('apiforge_open_tabs_v1');
          if (rawTabs) {
            const parsed = JSON.parse(rawTabs) as Array<{
              tabId: string;
              collectionId: string | null;
              request: ApiRequestItem;
              isDirty: boolean;
            }>;
            if (Array.isArray(parsed) && parsed.length > 0 && parsed.every((t) => t?.tabId && t?.request?.url !== undefined)) {
              restoredTabs = parsed.map((t) => ({
                tabId: t.tabId,
                collectionId: t.collectionId,
                request: t.request,
                isDirty: Boolean(t.isDirty),
                isSending: false,
                inFlightId: null,
                response: null,
                assertions: [],
              }));
            }
          }
        } catch {
          localStorage.removeItem('apiforge_open_tabs_v1');
        }

        if (restoredTabs && restoredTabs.length > 0) {
          const savedActive = localStorage.getItem('apiforge_active_tab_v1');
          setTabs(restoredTabs);
          setActiveTabId(restoredTabs.find((t) => t.tabId === savedActive)?.tabId || restoredTabs[0].tabId);
        } else {
          const firstCol = data.collections[0];
          const firstReq = firstCol?.requests[0];
          const initialTab: RequestTabState = firstReq
            ? {
                tabId: `tab-${firstReq.id}`,
                collectionId: firstCol.id,
                request: structuredClone(firstReq),
                isDirty: false,
                isSending: false,
                inFlightId: null,
                response: null,
                assertions: [],
              }
            : {
                tabId: `tab-init`,
                collectionId: null,
                request: createBlankRequest(),
                isDirty: false,
                isSending: false,
                inFlightId: null,
                response: null,
                assertions: [],
              };
          setTabs([initialTab]);
          setActiveTabId(initialTab.tabId);
        }
        setLoading(false);
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Unable to connect to local APIForge server.');
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    loadWorkspace();
    api
      .authStatus()
      .then((status) => {
        setHasUsers(status.hasUsers);
        if (status.authenticated && status.user) {
          setCurrentUser(status.user);
        }
      })
      .catch(() => {
        // Non-blocking on initial render
      });
  }, [loadWorkspace]);

  const handleOpenLogin = useCallback((mode?: 'login' | 'register', promptLabel?: string) => {
    setLoginModalMode(mode);
    setLoginPrompt(promptLabel || 'Sign in or create a local account to enter APIForge Studio.');
    setLoginModalOpen(true);
  }, []);

  const handleNavigateProtected = useCallback(
    (target: WorkspaceSection, promptLabel: string) => {
      if (target === 'landing') {
        setSection('landing');
        return;
      }
      if (!currentUser) {
        setPendingSection(target);
        setLoginModalMode(undefined);
        setLoginPrompt(promptLabel);
        setLoginModalOpen(true);
        return;
      }
      setSection(target);
    },
    [currentUser]
  );

  const handleAuthenticated = useCallback(
    (user: AuthUser, token: string) => {
      setAuthToken(token);
      setCurrentUser(user);
      setHasUsers(true);
      setLoginModalOpen(false);
      const target = pendingSection || 'workbench';
      setPendingSection(null);
      setSection(target);
      showToast(`Signed in as ${user.name}`);
    },
    [pendingSection, showToast]
  );

  const handleLogout = useCallback(async () => {
    try {
      await api.authLogout();
    } catch {
      // Ignore network errors during logout
    } finally {
      setAuthToken(null);
      setCurrentUser(null);
      setPendingSection(null);
      setSection('landing');
      showToast('Signed out');
    }
  }, [showToast]);

  const landingStats = useMemo(
    () => ({
      collections: collections.length,
      requests: collections.reduce((acc, c) => acc + c.requests.length, 0),
      environments: environments.length,
      mocks: mocks.length,
      history: history.length,
    }),
    [collections, environments, mocks, history]
  );

  // Persist sanitized open tabs in browser LocalStorage (omitting secret auth credentials)
  useEffect(() => {
    if (loading || tabs.length === 0) return;
    try {
      const serializable = tabs.slice(0, 15).map((t) => ({
        tabId: t.tabId,
        collectionId: t.collectionId,
        isDirty: t.isDirty,
        request: {
          ...t.request,
          auth:
            t.request.auth.type === 'none'
              ? t.request.auth
              : {
                  ...t.request.auth,
                  password: '',
                  token: '',
                  apiKeyValue: '',
                  customHeaderValue: '',
                },
        },
      }));
      localStorage.setItem('apiforge_open_tabs_v1', JSON.stringify(serializable));
      if (activeTabId) localStorage.setItem('apiforge_active_tab_v1', activeTabId);
    } catch {
      // Ignore storage quota errors
    }
  }, [tabs, activeTabId, loading]);

  const activeEnv = useMemo(
    () => environments.find((e) => e.id === activeEnvId) || environments[0] || null,
    [environments, activeEnvId]
  );

  const activeTab = useMemo(
    () => tabs.find((t) => t.tabId === activeTabId) || tabs[0] || null,
    [tabs, activeTabId]
  );

  const handleSelectEnv = (id: string) => {
    setActiveEnvId(id);
    localStorage.setItem('apiforge_active_env', id);
  };

  const toggleTheme = async () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    setSettings((s) => ({ ...s, theme: nextTheme }));
    try {
      const updated = await api.saveSettings({ theme: nextTheme });
      setSettings(updated);
    } catch {
      // Keep UI updated
    }
  };

  // Drag resizer for sidebar
  const startSidebarDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(210, Math.min(420, startWidth + (ev.clientX - startX)));
      setSidebarWidth(next);
      localStorage.setItem('apiforge_sidebar_w', String(next));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Drag resizer for Request/Response split
  const startSplitDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const container = workbenchContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();

    const onMove = (ev: MouseEvent) => {
      if (splitOrientation === 'horizontal') {
        const pct = ((ev.clientX - rect.left) / rect.width) * 100;
        setSplitRatio(Math.max(25, Math.min(75, pct)));
      } else {
        const pct = ((ev.clientY - rect.top) / rect.height) * 100;
        setSplitRatio(Math.max(25, Math.min(75, pct)));
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Tab management
  const openRequestInTab = useCallback((collectionId: string | null, req: ApiRequestItem) => {
    setTabs((prev) => {
      const existing = prev.find((t) => t.request.id === req.id && t.collectionId === collectionId);
      if (existing) {
        setActiveTabId(existing.tabId);
        return prev;
      }
      const nextTab: RequestTabState = {
        tabId: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        collectionId,
        request: structuredClone(req),
        isDirty: false,
        isSending: false,
        inFlightId: null,
        response: null,
        assertions: [],
      };
      setActiveTabId(nextTab.tabId);
      return [...prev, nextTab];
    });
    setSection('workbench');
  }, []);

  const openBlankTab = (overrides?: Partial<ApiRequestItem>) => {
    const blank = createBlankRequest(overrides);
    const nextTab: RequestTabState = {
      tabId: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      collectionId: null,
      request: blank,
      isDirty: true,
      isSending: false,
      inFlightId: null,
      response: null,
      assertions: [],
    };
    setTabs((prev) => [...prev, nextTab]);
    setActiveTabId(nextTab.tabId);
    setSection('workbench');
  };

  const closeTab = (tabId: string) => {
    setTabs((prev) => {
      if (prev.length <= 1) {
        const replacement: RequestTabState = {
          tabId: `tab-${Date.now()}`,
          collectionId: null,
          request: createBlankRequest(),
          isDirty: false,
          isSending: false,
          inFlightId: null,
          response: null,
          assertions: [],
        };
        setActiveTabId(replacement.tabId);
        return [replacement];
      }
      const idx = prev.findIndex((t) => t.tabId === tabId);
      const next = prev.filter((t) => t.tabId !== tabId);
      if (tabId === activeTabId) {
        setActiveTabId(next[Math.max(0, idx - 1)].tabId);
      }
      return next;
    });
  };

  const updateActiveRequest = (nextReq: ApiRequestItem) => {
    if (!activeTab) return;
    setTabs((prev) =>
      prev.map((t) => (t.tabId === activeTab.tabId ? { ...t, request: nextReq, isDirty: true } : t))
    );
  };

  // Real HTTP execution
  const handleSendActive = async () => {
    if (!activeTab || activeTab.isSending) return;
    const req = activeTab.request;
    const tabId = activeTab.tabId;
    const envMap = buildEnvMap(activeEnv);
    const resolvedUrl = resolveTemplateString(req.url.trim(), envMap);
    const inFlightId = `exec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    setTabs((prev) =>
      prev.map((t) => (t.tabId === tabId ? { ...t, isSending: true, inFlightId } : t))
    );

    try {
      const result = await api.execute({
        requestId: inFlightId,
        method: req.method,
        url: resolvedUrl,
        rawUrlTemplate: req.url,
        params: resolveKeyValueRows(req.params, envMap),
        headers: resolveKeyValueRows(req.headers, envMap),
        auth: resolveAuth(req.auth, envMap),
        body: resolveBody(req.body, envMap),
        timeoutMs: settings.defaultTimeoutMs,
        followRedirects: settings.followRedirects,
        maxRedirects: settings.maxRedirects,
        verifyTls: settings.verifyTls,
        collectionId: activeTab.collectionId,
        savedRequestId: req.id,
        requestName: req.name,
        secretValues: getSecretValues(activeEnv, req.auth),
      });

      const assertionResults = runAssertions(req.assertions, req.testScript, result.response);
      setHistory(result.history);

      if (result.response.targetType === 'mock') {
        api.listMockLogs().then(setMockLogs).catch(() => {});
      }

      setTabs((prev) =>
        prev.map((t) =>
          t.tabId === tabId
            ? {
                ...t,
                isSending: false,
                inFlightId: null,
                response: result.response,
                assertions: assertionResults,
              }
            : t
        )
      );
    } catch (err) {
      const errorResp: ExecuteResponsePayload = {
        ok: false,
        targetType: resolvedUrl.startsWith('/mock-server/') ? 'mock' : 'external',
        finalUrl: resolvedUrl,
        status: null,
        statusText: 'Execution Error',
        durationMs: 0,
        sizeBytes: 0,
        headers: {},
        contentType: '',
        body: '',
        errorCategory: 'application',
        errorMessage: err instanceof Error ? err.message : 'Failed to reach APIForge backend.',
      };
      setTabs((prev) =>
        prev.map((t) =>
          t.tabId === tabId ? { ...t, isSending: false, inFlightId: null, response: errorResp, assertions: [] } : t
        )
      );
    }
  };

  const handleCancelActive = async () => {
    if (!activeTab?.inFlightId) return;
    try {
      await api.cancelExecution(activeTab.inFlightId);
    } catch {
      // Ignore cancel race
    }
  };

  // Save active request into a collection JSON file
  const handleSaveActiveRequest = async (targetColId?: string) => {
    if (!activeTab) return;
    const colId = targetColId || activeTab.collectionId;
    const col = collections.find((c) => c.id === colId);
    if (!col) return;

    const reqToSave: ApiRequestItem = { ...activeTab.request, updatedAt: new Date().toISOString() };
    const exists = col.requests.some((r) => r.id === reqToSave.id);
    const updatedCol: ApiCollection = {
      ...col,
      requests: exists
        ? col.requests.map((r) => (r.id === reqToSave.id ? reqToSave : r))
        : [...col.requests, reqToSave],
    };

    const saved = await api.saveCollection(updatedCol);
    setCollections((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
    setTabs((prev) =>
      prev.map((t) =>
        t.tabId === activeTab.tabId ? { ...t, collectionId: saved.id, request: reqToSave, isDirty: false } : t
      )
    );
    showToast(`Saved "${reqToSave.name}" to ${saved.name}`);
  };

  const handleSaveExampleResponse = async (bodyText: string) => {
    if (!activeTab) return;
    const nextReq = { ...activeTab.request, exampleResponse: bodyText };
    updateActiveRequest(nextReq);
    if (activeTab.collectionId) {
      const col = collections.find((c) => c.id === activeTab.collectionId);
      if (col) {
        const updatedCol = {
          ...col,
          requests: col.requests.map((r) => (r.id === nextReq.id ? nextReq : r)),
        };
        const saved = await api.saveCollection(updatedCol);
        setCollections((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
        showToast('Saved example response for documentation');
      }
    }
  };

  // Collections sidebar handlers
  const handleCreateCollection = async (name: string) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || `col-${Date.now()}`;
    const saved = await api.createCollection({
      id: collections.some((c) => c.id === slug) ? `${slug}-${Date.now().toString(36)}` : slug,
      name,
      description: 'Local API collection',
      folders: [],
      requests: [],
    });
    setCollections((prev) => [...prev, saved].sort((a, b) => a.name.localeCompare(b.name)));
    showToast(`Created collection "${saved.name}"`);
  };

  const handleDeleteCollection = async (collectionId: string) => {
    await api.deleteCollection(collectionId);
    setCollections((prev) => prev.filter((c) => c.id !== collectionId));
    showToast('Collection deleted');
  };

  const handleCreateFolder = async (collectionId: string, name: string) => {
    const col = collections.find((c) => c.id === collectionId);
    if (!col) return;
    const saved = await api.saveCollection({
      ...col,
      folders: [...col.folders, { id: `folder-${Date.now()}`, name }],
    });
    setCollections((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
  };

  const handleCreateRequestInCollection = async (collectionId: string, folderId: string | null) => {
    const col = collections.find((c) => c.id === collectionId);
    if (!col) return;
    const newReq = createBlankRequest({ name: 'New Endpoint', folderId });
    const saved = await api.saveCollection({ ...col, requests: [...col.requests, newReq] });
    setCollections((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
    openRequestInTab(saved.id, newReq);
  };

  const handleRenameRequest = async (collectionId: string, requestId: string, newName: string) => {
    const col = collections.find((c) => c.id === collectionId);
    if (!col) return;
    const saved = await api.saveCollection({
      ...col,
      requests: col.requests.map((r) => (r.id === requestId ? { ...r, name: newName } : r)),
    });
    setCollections((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
    setTabs((prev) =>
      prev.map((t) => (t.request.id === requestId ? { ...t, request: { ...t.request, name: newName } } : t))
    );
  };

  const handleDuplicateRequest = async (collectionId: string, requestId: string) => {
    const col = collections.find((c) => c.id === collectionId);
    const orig = col?.requests.find((r) => r.id === requestId);
    if (!col || !orig) return;
    const clone: ApiRequestItem = {
      ...structuredClone(orig),
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${orig.name} (Copy)`,
      updatedAt: new Date().toISOString(),
    };
    const saved = await api.saveCollection({ ...col, requests: [...col.requests, clone] });
    setCollections((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
    openRequestInTab(saved.id, clone);
  };

  const handleDeleteRequest = async (collectionId: string, requestId: string) => {
    const col = collections.find((c) => c.id === collectionId);
    if (!col) return;
    const saved = await api.saveCollection({
      ...col,
      requests: col.requests.filter((r) => r.id !== requestId),
    });
    setCollections((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
  };

  const handleMoveRequest = async (
    fromColId: string,
    requestId: string,
    toColId: string,
    toFolderId: string | null
  ) => {
    const fromCol = collections.find((c) => c.id === fromColId);
    const toCol = collections.find((c) => c.id === toColId);
    const req = fromCol?.requests.find((r) => r.id === requestId);
    if (!fromCol || !toCol || !req) return;

    const moved: ApiRequestItem = { ...req, folderId: toFolderId, updatedAt: new Date().toISOString() };
    if (fromColId === toColId) {
      const saved = await api.saveCollection({
        ...fromCol,
        requests: fromCol.requests.map((r) => (r.id === requestId ? moved : r)),
      });
      setCollections((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
    } else {
      const savedFrom = await api.saveCollection({
        ...fromCol,
        requests: fromCol.requests.filter((r) => r.id !== requestId),
      });
      const savedTo = await api.saveCollection({
        ...toCol,
        requests: [...toCol.requests, moved],
      });
      setCollections((prev) =>
        prev.map((c) => (c.id === savedFrom.id ? savedFrom : c.id === savedTo.id ? savedTo : c))
      );
      setTabs((prev) =>
        prev.map((t) => (t.request.id === requestId ? { ...t, collectionId: savedTo.id, request: moved } : t))
      );
    }
    showToast(`Moved "${req.name}" to ${toCol.name}`);
  };

  const handleOpenHistory = (entry: HistoryEntry) => {
    if (entry.collectionId && entry.requestId) {
      const col = collections.find((c) => c.id === entry.collectionId);
      const savedReq = col?.requests.find((r) => r.id === entry.requestId);
      if (col && savedReq) {
        openRequestInTab(col.id, savedReq);
        return;
      }
    }
    openBlankTab({
      name: entry.requestName || `${entry.method} ${entry.url}`,
      method: entry.method,
      url: entry.url,
    });
  };

  const handleClearHistory = async () => {
    await api.clearHistory();
    setHistory([]);
    showToast('Request history cleared');
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F8F7F5] dark:bg-[#25232A] text-sm text-[#625C6D] dark:text-[#C9B8E8]">
        Loading APIForge workspace...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F8F7F5] dark:bg-[#25232A] p-6">
        <div className="max-w-md p-5 rounded-md border border-[#C44D64]/40 bg-white dark:bg-[#2D2A33] space-y-3 text-center">
          <h1 className="text-base font-semibold">Workspace Initialization Error</h1>
          <p className="text-xs text-[#B83B57] dark:text-[#F09BB0] font-mono">{loadError}</p>
          <button
            type="button"
            onClick={loadWorkspace}
            className="px-4 py-1.5 text-xs font-semibold rounded bg-[#7253A6] hover:bg-[#614492] text-white cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (section === 'landing') {
    return (
      <>
        <LandingPage
          theme={settings.theme}
          onToggleTheme={() => void toggleTheme()}
          currentUser={currentUser}
          stats={landingStats}
          onNavigateProtected={handleNavigateProtected}
          onOpenLogin={handleOpenLogin}
          onLogout={() => void handleLogout()}
        />
        <LoginModal
          open={loginModalOpen}
          hasUsers={hasUsers}
          promptLabel={loginPrompt}
          initialMode={loginModalMode}
          onClose={() => {
            setLoginModalOpen(false);
            setPendingSection(null);
          }}
          onAuthenticated={handleAuthenticated}
        />
        {toast && (
          <div className="fixed bottom-4 right-4 z-50 px-3.5 py-2 border border-[#7253A6]/40 bg-[#25232A] text-[#F8F7F5] dark:bg-[#F8F7F5] dark:text-[#25232A] text-xs font-medium shadow-lg">
            {toast}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="w-full h-screen flex flex-col overflow-hidden bg-[#F8F7F5] dark:bg-[#25232A] text-[#25232A] dark:text-[#F8F7F5]">
      {/* Top 3-zone Studio Header — edge-to-edge full width */}
      <header className="w-full h-12 px-4 border-b border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#1F1D24] flex items-center justify-between gap-6 shrink-0">
        {/* Zone 1: Single-line Brand Wordmark (returns to Landing Page) */}
        <button
          type="button"
          onClick={() => setSection('landing')}
          title="Return to APIForge Home"
          className="text-base font-bold tracking-tight text-[#25232A] dark:text-[#F8F7F5] whitespace-nowrap shrink-0 cursor-pointer"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          APIForge
        </button>

        {/* Zone 2: Clean Single-line Navigation */}
        <nav className="flex items-center gap-5 overflow-x-auto text-xs font-medium">
          {(
            [
              ['workbench', 'Workbench'],
              ['dashboard', 'Dashboard'],
              ['mocks', 'Mock Server'],
              ['docs', 'Docs'],
              ['performance', 'Performance'],
              ['import-export', 'Import / Export'],
            ] as Array<[WorkspaceSection, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`py-3.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === id
                  ? 'border-[#7253A6] dark:border-[#C9B8E8] text-[#25232A] dark:text-[#F8F7F5]'
                  : 'border-transparent text-[#625C6D] dark:text-[#A49CB2] hover:text-[#25232A] dark:hover:text-[#F8F7F5]'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Environment Selector + Utilities */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2A2730]">
            <select
              value={activeEnv?.id || ''}
              onChange={(e) => handleSelectEnv(e.target.value)}
              aria-label="Active Environment"
              className="px-2.5 py-1 text-xs font-medium bg-transparent text-[#25232A] dark:text-[#F8F7F5] focus:outline-none cursor-pointer"
            >
              {environments.map((env) => (
                <option key={env.id} value={env.id} className="bg-white dark:bg-[#2A2730]">
                  {env.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setEnvModalOpen(true)}
              className="px-2 py-1 border-l border-[#DDD7E4] dark:border-[#413D4B] text-[#625C6D] dark:text-[#C9B8E8] hover:bg-[#ECE9EF] dark:hover:bg-[#383440] cursor-pointer"
              title="Manage Environments"
            >
              <Sliders className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void toggleTheme()}
            className="p-1.5 rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] text-[#625C6D] dark:text-[#C9B8E8] cursor-pointer"
            title={settings.theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
          >
            {settings.theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setSection('settings')}
            className={`p-1.5 rounded border transition-colors cursor-pointer ${
              section === 'settings'
                ? 'border-[#7253A6] dark:border-[#C9B8E8] bg-[#7253A6]/12 text-[#7253A6] dark:text-[#C9B8E8]'
                : 'border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] text-[#625C6D] dark:text-[#A49CB2]'
            }`}
            title="Settings & Backups"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          {currentUser ? (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] text-[#625C6D] dark:text-[#C9B8E8] cursor-pointer whitespace-nowrap"
              title={`Signed in as ${currentUser.email} — Click to sign out`}
            >
              <span className="hidden lg:inline font-mono text-[11px]">{currentUser.name}</span>
              <LogOut className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleOpenLogin(undefined, 'Sign in to your local APIForge account.')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-[#7253A6] hover:bg-[#614492] text-white cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {section === 'workbench' && (
          <>
            {/* Resizable Left Sidebar */}
            <div style={{ width: `${sidebarWidth}px` }} className="shrink-0 h-full">
              <Sidebar
                collections={collections}
                history={history}
                activeRequestId={activeTab?.request.id || null}
                onOpenRequest={(colId, req) => openRequestInTab(colId, req)}
                onOpenHistory={handleOpenHistory}
                onCreateCollection={(name) => void handleCreateCollection(name)}
                onDeleteCollection={(id) => void handleDeleteCollection(id)}
                onCreateFolder={(colId, name) => void handleCreateFolder(colId, name)}
                onCreateRequest={(colId, folderId) => void handleCreateRequestInCollection(colId, folderId)}
                onRenameRequest={(colId, reqId, newName) => void handleRenameRequest(colId, reqId, newName)}
                onDuplicateRequest={(colId, reqId) => void handleDuplicateRequest(colId, reqId)}
                onDeleteRequest={(colId, reqId) => void handleDeleteRequest(colId, reqId)}
                onMoveRequest={(fCol, reqId, tCol, tFolder) => void handleMoveRequest(fCol, reqId, tCol, tFolder)}
                onClearHistory={() => void handleClearHistory()}
              />
            </div>

            {/* Sidebar Drag Handle */}
            <div
              onMouseDown={startSidebarDrag}
              className="w-1 bg-transparent hover:bg-[#7253A6]/50 dark:hover:bg-[#C9B8E8]/50 cursor-col-resize transition-colors shrink-0"
              title="Drag to resize sidebar"
            />

            {/* Right Workbench (Tabs + Split Request/Response) */}
            <div className="flex-1 flex flex-col min-w-0 h-full">
              {/* Open Request Tabs */}
              <div className="h-9 px-2 border-b border-[#E3DEE9] dark:border-[#383440] bg-[#ECE9EF]/60 dark:bg-[#1F1D24] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1 overflow-x-auto flex-1 min-w-0">
                  {tabs.map((tab) => {
                    const isActive = tab.tabId === activeTab?.tabId;
                    return (
                      <div
                        key={tab.tabId}
                        onClick={() => setActiveTabId(tab.tabId)}
                        className={`group flex items-center gap-2 px-2.5 py-1.5 rounded-t text-xs max-w-[200px] cursor-pointer border-t border-x transition-colors shrink-0 ${
                          isActive
                            ? 'bg-white dark:bg-[#25232A] border-[#DDD7E4] dark:border-[#383440] text-[#25232A] dark:text-[#F8F7F5] font-medium'
                            : 'bg-transparent border-transparent text-[#625C6D] dark:text-[#A49CB2] hover:bg-white/60 dark:hover:bg-[#2A2730]'
                        }`}
                      >
                        <span className={`font-mono text-[10px] font-semibold ${methodTextClass(tab.request.method)}`}>
                          {tab.request.method}
                        </span>
                        <span className="truncate">{tab.request.name}</span>
                        {tab.isDirty && <span className="text-[#B4691E] dark:text-[#E6B472]">*</span>}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            closeTab(tab.tabId);
                          }}
                          className="p-0.5 rounded hover:bg-[#ECE9EF] dark:hover:bg-[#3A3644] text-[#8A8296] cursor-pointer"
                          title="Close tab"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => openBlankTab()}
                    className="p-1.5 rounded hover:bg-white/80 dark:hover:bg-[#2E2B36] text-[#7253A6] dark:text-[#C9B8E8] cursor-pointer shrink-0"
                    title="New Request Tab"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Split Layout Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    const next = splitOrientation === 'vertical' ? 'horizontal' : 'vertical';
                    setSplitOrientation(next);
                    localStorage.setItem('apiforge_split_dir', next);
                  }}
                  className="p-1 rounded hover:bg-white dark:hover:bg-[#33303B] text-[#625C6D] dark:text-[#A49CB2] cursor-pointer shrink-0"
                  title={splitOrientation === 'vertical' ? 'Switch to side-by-side split' : 'Switch to top-bottom split'}
                >
                  {splitOrientation === 'vertical' ? (
                    <Columns2 className="w-3.5 h-3.5" />
                  ) : (
                    <Rows2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {/* Resizable Request / Response Split */}
              {activeTab && (
                <div
                  ref={workbenchContainerRef}
                  className={`flex-1 flex min-h-0 overflow-hidden ${
                    splitOrientation === 'horizontal' ? 'flex-row' : 'flex-col'
                  }`}
                >
                  <div
                    style={
                      splitOrientation === 'horizontal'
                        ? { width: `${splitRatio}%` }
                        : { height: `${splitRatio}%` }
                    }
                    className="min-w-0 min-h-0 overflow-hidden"
                  >
                    <RequestBuilder
                      request={activeTab.request}
                      collectionId={activeTab.collectionId}
                      collections={collections}
                      activeEnv={activeEnv}
                      isSending={activeTab.isSending}
                      isDirty={activeTab.isDirty}
                      onChange={updateActiveRequest}
                      onSend={() => void handleSendActive()}
                      onCancel={() => void handleCancelActive()}
                      onSave={(colId) => void handleSaveActiveRequest(colId)}
                      onOpenCurl={() => setCurlModalOpen(true)}
                    />
                  </div>

                  {/* Split Drag Handle */}
                  <div
                    onMouseDown={startSplitDrag}
                    className={`${
                      splitOrientation === 'horizontal'
                        ? 'w-1.5 cursor-col-resize border-x'
                        : 'h-1.5 cursor-row-resize border-y'
                    } border-[#E3DEE9] dark:border-[#383440] bg-[#ECE9EF]/60 dark:bg-[#1F1D24] hover:bg-[#7253A6]/40 dark:hover:bg-[#C9B8E8]/40 transition-colors shrink-0`}
                    title="Drag to resize request and response panes"
                  />

                  <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
                    <ResponseInspector
                      response={activeTab.response}
                      assertions={activeTab.assertions}
                      isSending={activeTab.isSending}
                      onSaveExampleResponse={(body) => void handleSaveExampleResponse(body)}
                    />
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {section === 'dashboard' && (
          <div className="flex-1 min-w-0">
            <DashboardView
              collections={collections}
              environments={environments}
              activeEnvId={activeEnv?.id || null}
              history={history}
              mocks={mocks}
              onNewRequest={() => openBlankTab()}
              onOpenRequest={(colId, req) => openRequestInTab(colId, req)}
              onOpenHistory={handleOpenHistory}
              onSelectEnv={handleSelectEnv}
              onOpenEnvModal={() => setEnvModalOpen(true)}
              onNavigate={setSection}
            />
          </div>
        )}

        {section === 'mocks' && (
          <div className="flex-1 min-w-0">
            <MockServerView
              mocks={mocks}
              mockLogs={mockLogs}
              onSaveMocks={async (next) => {
                const saved = await api.saveMocks(next);
                setMocks(saved);
              }}
              onRefreshLogs={async () => {
                const logs = await api.listMockLogs();
                setMockLogs(logs);
              }}
              onClearLogs={async (serverId) => {
                await api.clearMockLogs(serverId);
                const logs = await api.listMockLogs();
                setMockLogs(logs);
              }}
              onTestRouteInWorkbench={(method: HttpMethod, mockUrl: string, name: string) => {
                openBlankTab({
                  name,
                  method,
                  url: mockUrl,
                  headers: [{ id: `hm-${Date.now()}`, key: 'Accept', value: 'application/json', enabled: true }],
                });
              }}
            />
          </div>
        )}

        {section === 'docs' && (
          <div className="flex-1 min-w-0">
            <DocsView collections={collections} onOpenRequest={(colId, req) => openRequestInTab(colId, req)} />
          </div>
        )}

        {section === 'performance' && (
          <div className="flex-1 min-w-0">
            <PerformanceView
              collections={collections}
              activeEnv={activeEnv}
              history={history}
              settings={settings}
              onHistoryUpdated={setHistory}
            />
          </div>
        )}

        {section === 'import-export' && (
          <div className="flex-1 min-w-0">
            <ImportExportView
              collections={collections}
              environments={environments}
              history={history}
              onImportCollection={async (col) => {
                const saved = await api.createCollection(col);
                setCollections((prev) => {
                  const others = prev.filter((c) => c.id !== saved.id);
                  return [...others, saved].sort((a, b) => a.name.localeCompare(b.name));
                });
                showToast(`Imported collection "${saved.name}"`);
              }}
              onImportCurl={(partial) => {
                openBlankTab(partial);
                showToast('Imported cURL command into Workbench');
              }}
            />
          </div>
        )}

        {section === 'settings' && (
          <div className="flex-1 min-w-0">
            <SettingsView
              settings={settings}
              backups={backups}
              onSaveSettings={async (partial) => {
                const saved = await api.saveSettings(partial);
                setSettings(saved);
              }}
              onCreateBackup={async () => {
                const rec = await api.createBackup();
                setBackups((prev) => [rec, ...prev]);
              }}
              onRestoreBackup={async (id) => {
                const res = await api.restoreBackup(id);
                setCollections(res.collections);
                setEnvironments(res.environments);
                setMocks(res.mocks);
                setSettings(res.settings);
                showToast('Workspace restored from backup');
              }}
            />
          </div>
        )}
      </div>

      {/* Modals */}
      {envModalOpen && (
        <EnvironmentModal
          environments={environments}
          activeEnvId={activeEnv?.id || null}
          onSelectEnv={(id) => {
            handleSelectEnv(id);
            showToast('Switched active environment');
          }}
          onSaveEnv={async (env) => {
            const saved = await api.saveEnvironment(env);
            setEnvironments((prev) => prev.map((e) => (e.id === saved.id ? saved : e)));
            showToast(`Saved environment "${saved.name}"`);
          }}
          onCreateEnv={async (env) => {
            const saved = await api.createEnvironment(env);
            setEnvironments((prev) => [...prev, saved].sort((a, b) => a.name.localeCompare(b.name)));
            showToast(`Created environment "${saved.name}"`);
          }}
          onDeleteEnv={async (id) => {
            await api.deleteEnvironment(id);
            setEnvironments((prev) => prev.filter((e) => e.id !== id));
          }}
          onClose={() => setEnvModalOpen(false)}
        />
      )}

      {curlModalOpen && activeTab && (
        <CurlModal
          activeRequest={activeTab.request}
          activeEnv={activeEnv}
          onImportRequest={(partial) => {
            openBlankTab(partial);
            showToast('Imported cURL into new tab');
          }}
          onClose={() => setCurlModalOpen(false)}
        />
      )}

      <LoginModal
        open={loginModalOpen}
        hasUsers={hasUsers}
        promptLabel={loginPrompt}
        initialMode={loginModalMode}
        onClose={() => {
          setLoginModalOpen(false);
          setPendingSection(null);
        }}
        onAuthenticated={handleAuthenticated}
      />

      {/* Subtle Floating Toast */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-md border border-[#7253A6]/40 bg-[#25232A] text-[#F8F7F5] dark:bg-[#F8F7F5] dark:text-[#25232A] text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
