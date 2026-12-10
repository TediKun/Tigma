import Dexie, { type Table } from 'dexie';
import type { AgentProfile, Artboard, DesignTokens, Project, SavedComponent } from '../types';

export interface AppSettingRecord {
  key: string;
  value: string;
}

class TigmaDatabase extends Dexie {
  projects!: Table<Project, string>;
  agents!: Table<AgentProfile, string>;
  settings!: Table<AppSettingRecord, string>;
  components!: Table<SavedComponent, string>;

  constructor() {
    super('TigmaDB');
    this.version(1).stores({
      projects: 'id, name, updatedAt, createdAt',
      agents: 'id, name, provider, priority, isEnabled',
      settings: 'key',
    });
    this.version(2).stores({
      projects: 'id, name, updatedAt, createdAt',
      agents: 'id, name, provider, priority, isEnabled',
      settings: 'key',
      components: 'id, name, createdAt',
    });
  }
}

export const db = new TigmaDatabase();

export const DEFAULT_DESIGN_TOKENS: DesignTokens = {
  primaryColor: '#2563EB',
  secondaryColor: '#0F172A',
  backgroundColor: '#F8FAFC',
  surfaceColor: '#FFFFFF',
  textColor: '#0F172A',
  fontFamily: 'Plus Jakarta Sans, Inter, sans-serif',
  borderRadius: 'lg',
  styleVibe: 'Clean Modern SaaS',
};

export function createStarterArtboards(): Artboard[] {
  return [
    {
      id: 'artboard-mobile-welcome',
      name: 'Coffee POS — Home (Mobile)',
      x: 120,
      y: 120,
      width: 390,
      height: 844,
      lockedByAgentId: null,
      htmlContent: `
<div data-node-id="el-root" class="min-h-full bg-[#FAF7F2] text-[#1F2937] flex flex-col">
  <header data-node-id="el-header" class="px-5 pt-7 pb-4 flex items-center justify-between">
    <div data-node-id="el-greeting">
      <p data-node-id="el-subtitle" class="text-xs font-medium text-amber-800/70 uppercase tracking-wider">Kopi Nusantara</p>
      <h1 data-node-id="el-title" class="text-xl font-bold text-[#1E1E1E]">Selamat Pagi, Barista</h1>
    </div>
    <button data-node-id="el-avatar" class="w-10 h-10 rounded-full bg-[#6F4E37] text-white font-semibold flex items-center justify-center shadow-sm">
      AR
    </button>
  </header>

  <div data-node-id="el-search-wrap" class="px-5 mb-4">
    <div data-node-id="el-search-box" class="flex items-center gap-2 bg-white border border-amber-900/10 rounded-2xl px-4 py-3 shadow-xs">
      <span data-node-id="el-search-icon" class="text-amber-800/60 text-sm">🔍</span>
      <span data-node-id="el-search-placeholder" class="text-sm text-stone-400">Cari espresso, matcha, pastry...</span>
    </div>
  </div>

  <div data-node-id="el-categories" class="px-5 mb-5 flex gap-2 overflow-hidden">
    <span data-node-id="el-cat-1" class="px-4 py-2 rounded-full bg-[#6F4E37] text-white text-xs font-semibold">Semua</span>
    <span data-node-id="el-cat-2" class="px-4 py-2 rounded-full bg-white text-stone-600 text-xs font-medium border border-stone-200">Espresso</span>
    <span data-node-id="el-cat-3" class="px-4 py-2 rounded-full bg-white text-stone-600 text-xs font-medium border border-stone-200">Non-Kopi</span>
    <span data-node-id="el-cat-4" class="px-4 py-2 rounded-full bg-white text-stone-600 text-xs font-medium border border-stone-200">Pastry</span>
  </div>

  <section data-node-id="el-grid" class="px-5 grid grid-cols-2 gap-3.5 flex-1">
    <article data-node-id="el-card-1" class="bg-white rounded-2xl p-3 shadow-sm border border-stone-100 flex flex-col">
      <div data-node-id="el-card-1-img" class="h-28 rounded-xl bg-gradient-to-br from-amber-800 to-amber-950 flex items-center justify-center text-white text-3xl mb-3">☕</div>
      <h2 data-node-id="el-card-1-title" class="font-semibold text-sm text-stone-900">Aren Oat Latte</h2>
      <p data-node-id="el-card-1-desc" class="text-[11px] text-stone-500 mb-3">Double shot + oat milk</p>
      <div data-node-id="el-card-1-footer" class="mt-auto flex items-center justify-between">
        <span data-node-id="el-card-1-price" class="font-bold text-sm text-[#6F4E37]">Rp 32.000</span>
        <button data-node-id="el-card-1-btn" class="w-7 h-7 rounded-lg bg-[#6F4E37] text-white text-sm font-bold">+</button>
      </div>
    </article>

    <article data-node-id="el-card-2" class="bg-white rounded-2xl p-3 shadow-sm border border-stone-100 flex flex-col">
      <div data-node-id="el-card-2-img" class="h-28 rounded-xl bg-gradient-to-br from-emerald-700 to-emerald-950 flex items-center justify-center text-white text-3xl mb-3">🍵</div>
      <h2 data-node-id="el-card-2-title" class="font-semibold text-sm text-stone-900">Uji Matcha Cloud</h2>
      <p data-node-id="el-card-2-desc" class="text-[11px] text-stone-500 mb-3">Ceremonial grade</p>
      <div data-node-id="el-card-2-footer" class="mt-auto flex items-center justify-between">
        <span data-node-id="el-card-2-price" class="font-bold text-sm text-[#6F4E37]">Rp 36.000</span>
        <button data-node-id="el-card-2-btn" class="w-7 h-7 rounded-lg bg-[#6F4E37] text-white text-sm font-bold">+</button>
      </div>
    </article>

    <article data-node-id="el-card-3" class="bg-white rounded-2xl p-3 shadow-sm border border-stone-100 flex flex-col">
      <div data-node-id="el-card-3-img" class="h-28 rounded-xl bg-gradient-to-br from-orange-500 to-amber-700 flex items-center justify-center text-white text-3xl mb-3">🥐</div>
      <h2 data-node-id="el-card-3-title" class="font-semibold text-sm text-stone-900">Butter Croissant</h2>
      <p data-node-id="el-card-3-desc" class="text-[11px] text-stone-500 mb-3">Fresh baked warm</p>
      <div data-node-id="el-card-3-footer" class="mt-auto flex items-center justify-between">
        <span data-node-id="el-card-3-price" class="font-bold text-sm text-[#6F4E37]">Rp 28.000</span>
        <button data-node-id="el-card-3-btn" class="w-7 h-7 rounded-lg bg-[#6F4E37] text-white text-sm font-bold">+</button>
      </div>
    </article>

    <article data-node-id="el-card-4" class="bg-white rounded-2xl p-3 shadow-sm border border-stone-100 flex flex-col">
      <div data-node-id="el-card-4-img" class="h-28 rounded-xl bg-gradient-to-br from-stone-700 to-stone-900 flex items-center justify-center text-white text-3xl mb-3">🧊</div>
      <h2 data-node-id="el-card-4-title" class="font-semibold text-sm text-stone-900">Cold Brew Citrus</h2>
      <p data-node-id="el-card-4-desc" class="text-[11px] text-stone-500 mb-3">18h steep + yuzu</p>
      <div data-node-id="el-card-4-footer" class="mt-auto flex items-center justify-between">
        <span data-node-id="el-card-4-price" class="font-bold text-sm text-[#6F4E37]">Rp 34.000</span>
        <button data-node-id="el-card-4-btn" class="w-7 h-7 rounded-lg bg-[#6F4E37] text-white text-sm font-bold">+</button>
      </div>
    </article>
  </section>

  <footer data-node-id="el-checkout-bar" class="m-5 p-4 rounded-2xl bg-[#1E1E1E] text-white flex items-center justify-between shadow-lg">
    <div data-node-id="el-cart-info">
      <p data-node-id="el-cart-count" class="text-xs text-stone-400">2 Item di Keranjang</p>
      <p data-node-id="el-cart-total" class="text-base font-bold">Rp 68.000</p>
    </div>
    <button data-node-id="el-checkout-btn" class="px-5 py-2.5 rounded-xl bg-[#6F4E37] text-white text-sm font-semibold">
      Bayar →
    </button>
  </footer>
</div>
      `.trim(),
    },
    {
      id: 'artboard-mobile-login',
      name: 'Coffee POS — Login (Mobile)',
      x: 590,
      y: 120,
      width: 390,
      height: 844,
      lockedByAgentId: null,
      htmlContent: `
<div data-node-id="login-root" class="min-h-full bg-[#FAF7F2] text-[#1F2937] px-6 py-12 flex flex-col justify-between">
  <div data-node-id="login-top" class="space-y-4">
    <div data-node-id="login-logo" class="w-14 h-14 rounded-2xl bg-[#6F4E37] text-white flex items-center justify-center text-2xl shadow-md">☕</div>
    <h1 data-node-id="login-heading" class="text-2xl font-bold text-[#1E1E1E] leading-tight">Masuk ke Kasir Kopi</h1>
    <p data-node-id="login-desc" class="text-sm text-stone-500">Kelola pesanan harian, stok biji kopi, dan laporan shift dalam satu sentuhan.</p>
  </div>

  <form data-node-id="login-form" class="space-y-4 my-8">
    <div data-node-id="login-email-group" class="space-y-1.5">
      <label data-node-id="login-email-label" class="text-xs font-semibold text-stone-700">Email Outlet</label>
      <div data-node-id="login-email-input" class="w-full rounded-xl bg-white border border-stone-200 px-4 py-3 text-sm text-stone-800">barista@kopinusantara.id</div>
    </div>
    <div data-node-id="login-pass-group" class="space-y-1.5">
      <label data-node-id="login-pass-label" class="text-xs font-semibold text-stone-700">PIN / Password</label>
      <div data-node-id="login-pass-input" class="w-full rounded-xl bg-white border border-stone-200 px-4 py-3 text-sm text-stone-800">••••••••</div>
    </div>
    <button data-node-id="login-submit" type="button" class="w-full py-3.5 rounded-xl bg-[#6F4E37] text-white font-semibold text-sm shadow-sm">
      Masuk Shift
    </button>
  </form>

  <p data-node-id="login-footer" class="text-center text-xs text-stone-500">
    Belum punya akun outlet? <span data-node-id="login-register-link" class="text-[#6F4E37] font-semibold">Daftar Sekarang</span>
  </p>
</div>
      `.trim(),
    },
  ];
}

export function createNewProject(name: string, withStarter = false): Project {
  const now = Date.now();
  return {
    id: `proj_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    createdAt: now,
    updatedAt: now,
    designTokens: { ...DEFAULT_DESIGN_TOKENS },
    artboards: withStarter ? createStarterArtboards() : [],
    prototypeLinks: withStarter
      ? [
          {
            id: 'starter-link-1',
            sourceArtboardId: 'artboard-mobile-login',
            sourceNodeId: 'login-submit',
            targetArtboardId: 'artboard-mobile-welcome',
            transition: 'slide',
          },
          {
            id: 'starter-link-2',
            sourceArtboardId: 'artboard-mobile-welcome',
            sourceNodeId: 'el-avatar',
            targetArtboardId: 'artboard-mobile-login',
            transition: 'fade',
          },
        ]
      : [],
  };
}

export async function loadAllProjects(): Promise<Project[]> {
  return db.projects.orderBy('updatedAt').reverse().toArray();
}

export async function saveProjectToDb(project: Project): Promise<void> {
  await db.projects.put(project);
}

export async function deleteProjectFromDb(projectId: string): Promise<void> {
  await db.projects.delete(projectId);
}

export async function getSetting(key: string): Promise<string | undefined> {
  const rec = await db.settings.get(key);
  return rec?.value;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db.settings.put({ key, value });
}

export async function loadAllComponents(): Promise<SavedComponent[]> {
  return db.components.orderBy('createdAt').reverse().toArray();
}

export async function saveComponentToDb(comp: SavedComponent): Promise<void> {
  await db.components.put(comp);
}

export async function deleteComponentFromDb(id: string): Promise<void> {
  await db.components.delete(id);
}
