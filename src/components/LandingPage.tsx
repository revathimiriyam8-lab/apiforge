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
              </div>
              <div className="text-xs text-[#6B6478] dark:text-[#A49DB5] mt-0.5">
                Isolated Mocks
              </div>
            </div>
          </div>
        </div>

        {/* Full-bleed Hero Artwork Column */}
        <div className="lg:col-span-6 relative min-h-[340px] lg:min-h-[540px] bg-[#1F1D24] overflow-hidden">
          {!heroImgFailed ? (
            <img
              src="/src/assets/images/apiforge_hero_studio_1796626449168.jpg"
              alt="APIForge studio editorial composition showing structured HTTP request layers in charcoal, deep violet, lavender, and muted pink"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="w-full h-full object-cover object-center block"
            />
          ) : (
            <div className="w-full h-full flex flex-col justify-center p-10 bg-[#25232A] text-[#F8F7F5]">
              <div className="font-mono text-xs text-[#C9B8E8] mb-3">
                POST /mock-server/demo-commerce/orders
              </div>
              <pre className="font-mono text-xs text-[#DDBBCB] bg-[#1C1A20] p-5 border border-[#3A3644] overflow-x-auto">
{`{
  "engine": "django-python",
  "mockService": "flask-loopback",
  "database": "none",
  "tlsVerify": true
}`}
              </pre>
            </div>
          )}

          {/* Subtle bottom-left architectural caption pinned flush */}
          <button
            type="button"
            onClick={() =>
              onNavigateProtected('dashboard', 'Sign in to inspect workspace telemetry and recent runs.')
            }
            className="absolute bottom-0 left-0 right-0 bg-[#1B1920]/85 backdrop-blur-xs border-t border-[#3E394A] px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#25232A]/95 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-4 min-w-0">
              <span className="font-mono text-xs text-[#C9B8E8] uppercase tracking-wider shrink-0">
                APIForgeProjects/
              </span>
              <span className="text-xs text-[#E4DFEE] truncate">
                {stats.environments} environments · {stats.history} recorded runs · TLS verification enabled by default
              </span>
            </div>
            <span className="text-xs font-medium text-[#DDBBCB] whitespace-nowrap shrink-0 inline-flex items-center gap-1">
              <span>{currentUser ? 'Open Dashboard' : 'Sign In'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      </section>

      {/* Edge-to-Edge Studio Capabilities Grid — zero left/right gaps */}
      <section className="w-full border-b border-[#E3DFEA] dark:border-[#363240]">
        <div className="w-full px-6 sm:px-10 lg:px-14 py-10 border-b border-[#E3DFEA] dark:border-[#363240] flex flex-col md:flex-row md:items-end justify-between gap-4 bg-[#F3F1F6] dark:bg-[#201E25]">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#7253A6] dark:text-[#C9B8E8] mb-2">
              Studio Modules
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
              Every protocol tool in one keyboard-ready surface.
            </h2>
          </div>
          <p className="text-sm text-[#5C556B] dark:text-[#B4ADC4] max-w-md">
            Click any module below to jump straight in. If you are not signed in yet, APIForge will prompt you to sign in or create a local account first.
          </p>
        </div>

        <div className="w-full grid grid-cols-1 lg:grid-cols-12">
          {CAPABILITIES.map((cap, idx) => {
            const Icon = cap.icon;
            return (
              <button
                key={cap.num}
                type="button"
                onClick={() => onNavigateProtected(cap.section, cap.prompt)}
                className={`${cap.colSpan} text-left group p-7 sm:p-10 bg-[#F8F7F5] dark:bg-[#25232A] hover:bg-[#F0ECF6] dark:hover:bg-[#2C2934] border-b border-[#E3DFEA] dark:border-[#363240] ${
                  idx === 0 || idx === 2 || idx === 3
                    ? 'lg:border-r lg:border-[#E3DFEA] lg:dark:border-[#363240]'
                    : ''
                } transition-colors flex flex-col justify-between gap-8 cursor-pointer`}
              >
                <div>
                  <div className="flex items-center justify-between gap-4 mb-6">
                    <span className="font-mono text-sm font-semibold text-[#7253A6] dark:text-[#C9B8E8]">
                      {cap.num}
                    </span>
                    <Icon className="w-5 h-5 text-[#7253A6] dark:text-[#C9B8E8]" />
                  </div>
                  <h3 className="font-display text-xl font-semibold tracking-tight mb-3 group-hover:text-[#7253A6] dark:group-hover:text-[#C9B8E8] transition-colors">
                    {cap.title}
                  </h3>
                  <p className="text-sm text-[#5C556B] dark:text-[#BDB6CC] leading-relaxed">
                    {cap.summary}
                  </p>
                </div>

                <div className="pt-4 border-t border-[#E6E2EE] dark:border-[#353140] flex items-center justify-between gap-4">
                  <span className="font-mono text-xs text-[#6B6478] dark:text-[#9D96AC]">
                    {cap.meta}
                  </span>
                  <span className="text-xs font-medium text-[#7253A6] dark:text-[#C9B8E8] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                    <span>{currentUser ? 'Open Module' : 'Sign In to Open'}</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Edge-to-Edge Security & Local Architecture Strip */}
      <section className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-b border-[#E3DFEA] dark:border-[#363240] bg-[#EFEBF5] dark:bg-[#1E1C23]">
        <button
          type="button"
          onClick={() =>
            onNavigateProtected('settings', 'Sign in to inspect security and TLS defaults.')
          }
          className="text-left p-7 sm:p-9 border-b sm:border-r lg:border-b-0 border-[#DCD6E6] dark:border-[#34303E] hover:bg-[#E7E1F0] dark:hover:bg-[#27242E] transition-colors cursor-pointer"
        >
          <Shield className="w-5 h-5 text-[#7253A6] dark:text-[#C9B8E8] mb-4" />
          <div className="font-display font-semibold text-base mb-1.5">
            TLS & Target Guardrails
          </div>
          <p className="text-xs text-[#595268] dark:text-[#B1AAC0] leading-relaxed">
            Certificate verification stays enabled by default while private-network and metadata IP targets are blocked automatically.
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onNavigateProtected('settings', 'Sign in to manage local JSON snapshots and backups.')
          }
          className="text-left p-7 sm:p-9 border-b lg:border-r lg:border-b-0 border-[#DCD6E6] dark:border-[#34303E] hover:bg-[#E7E1F0] dark:hover:bg-[#27242E] transition-colors cursor-pointer"
        >
          <FileJson className="w-5 h-5 text-[#7253A6] dark:text-[#C9B8E8] mb-4" />
          <div className="font-display font-semibold text-base mb-1.5">
            Plain Local JSON Files
          </div>
          <p className="text-xs text-[#595268] dark:text-[#B1AAC0] leading-relaxed">
            No SQLite, PostgreSQL, or cloud sync required. Collections, environments, history, and backups live under <code className="font-mono">APIForgeProjects/</code>.
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onNavigateProtected('import-export', 'Sign in to import OpenAPI specs or cURL commands.')
          }
          className="text-left p-7 sm:p-9 border-b sm:border-b-0 sm:border-r border-[#DCD6E6] dark:border-[#34303E] hover:bg-[#E7E1F0] dark:hover:bg-[#27242E] transition-colors cursor-pointer"
        >
          <FolderGit2 className="w-5 h-5 text-[#7253A6] dark:text-[#C9B8E8] mb-4" />
          <div className="font-display font-semibold text-base mb-1.5">
            Secret-Safe Exports
          </div>
          <p className="text-xs text-[#595268] dark:text-[#B1AAC0] leading-relaxed">
            Environment secrets are masked in history logs and stripped from exported collections unless you explicitly opt in.
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onNavigateProtected('workbench', 'Sign in to run requests with live variable substitution.')
          }
          className="text-left p-7 sm:p-9 hover:bg-[#E7E1F0] dark:hover:bg-[#27242E] transition-colors cursor-pointer"
        >
          <Zap className="w-5 h-5 text-[#7253A6] dark:text-[#C9B8E8] mb-4" />
          <div className="font-display font-semibold text-base mb-1.5">
            Dual-Service Execution
          </div>
          <p className="text-xs text-[#595268] dark:text-[#B1AAC0] leading-relaxed">
            Django executes validated external HTTP requests while Flask isolates local mock routes on its own loopback service.
          </p>
        </button>
      </section>

      {/* Edge-to-Edge Final Action Band */}
      <section className="w-full px-6 sm:px-10 lg:px-14 py-12 bg-[#25232A] text-[#F8F7F5] border-b border-[#3A3644] flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="font-mono text-xs uppercase tracking-[0.16em] text-[#C9B8E8] mb-2">
            Ready When You Are
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            {currentUser
              ? `Signed in as ${currentUser.name} (${currentUser.email})`
              : 'Sign in with a local workspace account to unlock the full studio.'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {currentUser ? (
            <>
              <button
                type="button"
                onClick={() =>
                  onNavigateProtected('workbench', 'Open the API Request Workbench.')
                }
                className="px-6 py-3 bg-[#7253A6] hover:bg-[#8464BC] text-[#F8F7F5] text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Enter Workbench</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onNavigateProtected('settings', 'Open Studio Settings.')
                }
                className="px-5 py-3 border border-[#494357] hover:bg-[#312D3A] text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sliders className="w-4 h-4 text-[#C9B8E8]" />
                <span>Settings</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  onOpenLogin('login', 'Sign in with your local APIForge account.')
                }
                className="px-6 py-3 bg-[#7253A6] hover:bg-[#8464BC] text-[#F8F7F5] text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-4 h-4" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenLogin('register', 'Create a local account stored on disk in APIForgeProjects.')
                }
                className="px-6 py-3 border border-[#5B526E] hover:bg-[#322E3D] text-[#F8F7F5] text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Create Local Account</span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* Edge-to-Edge Quiet Footer */}
      <footer className="w-full px-6 sm:px-10 lg:px-14 py-6 bg-[#F8F7F5] dark:bg-[#1C1A20] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6B6478] dark:text-[#9D96AC]">
        <div className="flex items-center gap-3">
          <span className="font-display font-semibold text-[#25232A] dark:text-[#F8F7F5]">
            APIForge
          </span>
          <span>·</span>
          <span>Local-first API Development & Testing Studio</span>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <button
            type="button"
            onClick={() => onNavigateProtected('workbench', 'Sign in to open the Workbench.')}
            className="hover:text-[#7253A6] dark:hover:text-[#C9B8E8] transition-colors cursor-pointer"
          >
            Workbench
          </button>
          <button
            type="button"
            onClick={() => onNavigateProtected('mocks', 'Sign in to open Mock Servers.')}
            className="hover:text-[#7253A6] dark:hover:text-[#C9B8E8] transition-colors cursor-pointer"
          >
            Mocks
          </button>
          <button
            type="button"
            onClick={() => onNavigateProtected('docs', 'Sign in to open Documentation.')}
            className="hover:text-[#7253A6] dark:hover:text-[#C9B8E8] transition-colors cursor-pointer"
          >
            Documentation
          </button>
          <button
            type="button"
            onClick={() => onNavigateProtected('performance', 'Sign in to open Benchmarks.')}
            className="hover:text-[#7253A6] dark:hover:text-[#C9B8E8] transition-colors cursor-pointer"
          >
            Benchmarks
          </button>
          <button
            type="button"
            onClick={() => onNavigateProtected('settings', 'Sign in to open Settings.')}
            className="hover:text-[#7253A6] dark:hover:text-[#C9B8E8] transition-colors cursor-pointer"
          >
            Settings
          </button>
        </div>
      </footer>
    </div>
  );
};
