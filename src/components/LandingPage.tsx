import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Braces,
  FileJson,
  FolderGit2,
  Lock,
  LogIn,
  LogOut,
  Moon,
  Server,
  Shield,
  Sliders,
  Sun,
  Terminal,
  Zap,
} from 'lucide-react';
import type { AuthUser, WorkspaceSection } from '../types/apiforge';

interface LandingPageProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  currentUser: AuthUser | null;
  stats: {
    collections: number;
    requests: number;
    environments: number;
    mocks: number;
    history: number;
  };
  onNavigateProtected: (section: WorkspaceSection, promptLabel: string) => void;
  onOpenLogin: (mode?: 'login' | 'register', promptLabel?: string) => void;
  onLogout: () => void;
}

interface CapabilityCard {
  num: string;
  title: string;
  summary: string;
  section: WorkspaceSection;
  prompt: string;
  meta: string;
  icon: React.ComponentType<{ className?: string }>;
  colSpan: string;
}

const CAPABILITIES: CapabilityCard[] = [
  {
    num: '01.',
    title: 'HTTP Request Workbench & Live Runner',
    summary:
      'Execute GET, POST, PUT, PATCH, DELETE, HEAD, and OPTIONS calls with query builders, header presets, authentication profiles, in-flight cancellation, and schema validation.',
    section: 'workbench',
    prompt: 'Sign in to open the HTTP Request Workbench.',
    meta: 'Django + HTTPX execution engine',
    icon: Terminal,
    colSpan: 'lg:col-span-7',
  },
  {
    num: '02.',
    title: 'Isolated Flask Mock Server',
    summary:
      'Spin up local loopback mock endpoints with custom status codes, latency simulation, query/header matching, and live traffic inspection completely isolated from production traffic.',
    section: 'mocks',
    prompt: 'Sign in to manage isolated local Mock Servers.',
    meta: 'Loopback Flask service · 127.0.0.1:5055',
    icon: Server,
    colSpan: 'lg:col-span-5',
  },
  {
    num: '03.',
    title: 'JSON Explorer & Assertion Suite',
    summary:
      'Traverse deeply nested response trees, copy JSONPath selectors, run deterministic assertion rules, and inspect sandboxed HTML or raster image responses without leaving the pane.',
    section: 'workbench',
    prompt: 'Sign in to inspect JSON responses and assertions.',
    meta: 'Zero-eval deterministic rules',
    icon: Braces,
    colSpan: 'lg:col-span-4',
  },
  {
    num: '04.',
    title: 'OpenAPI Docs & cURL Import/Export',
    summary:
      'Generate live endpoint reference documentation from collections, import OpenAPI 3.0 YAML/JSON specifications or cURL snippets, and export sanitized bundles without leaking secrets.',
    section: 'docs',
    prompt: 'Sign in to view and edit API Documentation.',
    meta: 'OpenAPI 3.0 · Markdown · cURL',
    icon: BookOpen,
    colSpan: 'lg:col-span-4',
  },
  {
    num: '05.',
    title: 'Latency Benchmarks & History Analytics',
    summary:
      'Track p50/p95 response latency, status code distributions, and payload sizes across local mock endpoints and real external APIs directly from saved workspace history.',
    section: 'performance',
    prompt: 'Sign in to analyze API Performance benchmarks.',
    meta: 'Tabular timing telemetry',
    icon: Activity,
    colSpan: 'lg:col-span-4',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  theme,
  onToggleTheme,
  currentUser,
  stats,
  onNavigateProtected,
  onOpenLogin,
  onLogout,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  return (
    <div className="w-full min-h-screen bg-[#F8F7F5] dark:bg-[#25232A] text-[#25232A] dark:text-[#F8F7F5] flex flex-col overflow-x-hidden">
      {/* Top 3-zone Edge-to-Edge Header — zero side gap */}
      <header className="w-full sticky top-0 z-30 bg-[#F8F7F5]/95 dark:bg-[#25232A]/95 backdrop-blur-xs border-b border-[#E3DFEA] dark:border-[#363240]">
        <div className="w-full px-6 lg:px-10 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-8 h-8 bg-[#7253A6] text-[#F8F7F5] flex items-center justify-center font-mono text-xs font-bold tracking-tight">
              AF
            </div>
            <span className="font-display font-semibold text-base tracking-tight whitespace-nowrap">
              APIForge
            </span>
          </div>

          <nav
            aria-label="Primary studio sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#544D63] dark:text-[#C5BED4]"
          >
            <button
              type="button"
              onClick={() =>
                onNavigateProtected('workbench', 'Sign in to open the API Request Workbench.')
              }
              className="hover:text-[#7253A6] dark:hover:text-[#C9B8E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Workbench
            </button>
            <button
              type="button"
              onClick={() =>
                onNavigateProtected('dashboard', 'Sign in to open the API Dashboard.')
              }
              className="hover:text-[#7253A6] dark:hover:text-[#C9B8E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() =>
                onNavigateProtected('mocks', 'Sign in to configure local Mock Servers.')
              }
              className="hover:text-[#7253A6] dark:hover:text-[#C9B8E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Mock Server
            </button>
            <button
              type="button"
              onClick={() =>
                onNavigateProtected('docs', 'Sign in to inspect OpenAPI Documentation.')
              }
              className="hover:text-[#7253A6] dark:hover:text-[#C9B8E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Docs
            </button>
            <button
              type="button"
              onClick={() =>
                onNavigateProtected('import-export', 'Sign in to import or export collections.')
              }
              className="hover:text-[#7253A6] dark:hover:text-[#C9B8E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Import / Export
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="p-2 border border-[#DCD6E5] dark:border-[#3D3849] hover:bg-[#ECE9EF] dark:hover:bg-[#312D3A] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {currentUser ? (
              <>
                <span className="hidden sm:inline text-xs font-mono text-[#5B546A] dark:text-[#C9B8E8] whitespace-nowrap">
                  {currentUser.name}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onNavigateProtected('workbench', 'Open the API Request Workbench.')
                  }
                  className="px-4 py-2 bg-[#7253A6] hover:bg-[#5E428E] text-[#F8F7F5] text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center gap-2"
                >
                  <span>Open Studio</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="p-2 border border-[#DCD6E5] dark:border-[#3D3849] hover:bg-[#ECE9EF] dark:hover:bg-[#312D3A] transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onOpenLogin(undefined, 'Sign in or create a local account to access APIForge Studio.')
                }
                className="px-4 py-2 bg-[#7253A6] hover:bg-[#5E428E] text-[#F8F7F5] text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center gap-2"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Full-Bleed Edge-to-Edge Hero Split — zero left or right gap */}
      <section className="w-full grid grid-cols-1 lg:grid-cols-12 items-stretch border-b border-[#E3DFEA] dark:border-[#363240]">
        <div className="lg:col-span-6 px-6 sm:px-10 lg:px-14 py-14 lg:py-20 flex flex-col justify-between bg-[#F8F7F5] dark:bg-[#25232A] lg:border-r border-[#E3DFEA] dark:border-[#363240]">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#7253A6] dark:text-[#C9B8E8] mb-5">
              Local-First HTTP Studio · Zero Database
            </p>
            <h1
              className="font-display font-bold tracking-tight text-[#25232A] dark:text-[#F8F7F5] leading-[1.06] mb-6"
              style={{
                fontSize: 'clamp(2.25rem, 4.2vw, 3.85rem)',
                textWrap: 'balance',
              }}
            >
              Build, test, and mock APIs straight from local JSON files.
            </h1>
            <p className="text-base sm:text-lg text-[#554E63] dark:text-[#C6BFD4] leading-relaxed max-w-xl mb-10">
              APIForge pairs a Python Django HTTP runner with an isolated Flask mock server,
              JSONPath explorer, OpenAPI importer, and assertion runner—storing every collection,
              environment, and backup cleanly in versionable local files.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  onNavigateProtected('workbench', 'Sign in to launch the API Request Workbench.')
                }
                className="px-6 py-3.5 bg-[#7253A6] hover:bg-[#5E428E] text-[#F8F7F5] text-sm font-medium inline-flex items-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{currentUser ? 'Launch Request Workbench' : 'Sign In to Open Studio'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() =>
                  onNavigateProtected('mocks', 'Sign in to open the Isolated Flask Mock Server.')
                }
                className="px-6 py-3.5 border border-[#CFC8DC] dark:border-[#423D4E] hover:bg-[#ECE9EF] dark:hover:bg-[#302C39] text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Server className="w-4 h-4 text-[#7253A6] dark:text-[#C9B8E8]" />
                <span>Inspect Mock Server</span>
              </button>
            </div>
          </div>

          <div className="mt-12 pt-6 border-t border-[#E3DFEA] dark:border-[#363240] grid grid-cols-3 gap-4">
            <div>
              <div className="font-mono text-xl sm:text-2xl font-semibold tabular-nums text-[#25232A] dark:text-[#F8F7F5]">
                {stats.collections}
              </div>
              <div className="text-xs text-[#6B6478] dark:text-[#A49DB5] mt-0.5">
                Saved Collections
              </div>
            </div>
            <div>
              <div className="font-mono text-xl sm:text-2xl font-semibold tabular-nums text-[#25232A] dark:text-[#F8F7F5]">
                {stats.requests}
              </div>
              <div className="text-xs text-[#6B6478] dark:text-[#A49DB5] mt-0.5">
                API Endpoints
              </div>
            </div>
            <div>
              <div className="font-mono text-xl sm:text-2xl font-semibold tabular-nums text-[#25232A] dark:text-[#F8F7F5]">
                {stats.mocks}
