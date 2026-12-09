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
