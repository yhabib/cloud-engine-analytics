export interface Site {
  id: string;
  origins: string[];
  isPublic: boolean;
}
export interface SettingsClient {
  listSites(): Promise<Site[]>;
  addSite(id: string, origins: string[]): Promise<void>;
  removeSite(id: string): Promise<void>;
  setSitePublic(id: string, isPublic: boolean): Promise<void>;
  deleteSiteData(id: string): Promise<void>;
  getOwners(): Promise<string[]>;
  addOwner(principal: string): Promise<void>;
  removeOwner(principal: string): Promise<void>;
}
export interface SettingsAuth {
  isAuthenticated(): boolean;
  principal(): string | null;
  identity(): unknown;
  login(): Promise<void>;
  logout(): Promise<void>;
}
export interface SectionContext {
  client: SettingsClient;
  principal: string | null;
  sites(): Site[];
  refreshSites(): Promise<Site[]>;
  onSites(listener: (sites: Site[]) => void): () => void;
  notify(text: string): void;
  restart(): Promise<void>;
}
export interface Section {
  root: HTMLElement;
  mount(root: HTMLElement, ctx: SectionContext): void;
}
export interface NotOwner {
  principal: string | null;
  canisterId: string;
}
export interface ControllerState {
  gate: string;
  retry: boolean;
  signedIn: boolean;
  principal: string | null;
  busy: boolean;
  message: string;
  notOwner: NotOwner | null;
  signIn: boolean;
}
export interface ControllerDeps {
  createClient(args: { canisterId: string; identity: unknown }): SettingsClient;
  createAuth(): Promise<SettingsAuth>;
  canisterId?: string | null;
  sections: Section[];
  render(state: ControllerState): void;
}
export interface Controller {
  start(): Promise<void>;
  restart(): Promise<void>;
  retry(): Promise<void>;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
}
