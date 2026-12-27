import type { providerNames } from './sections.js';

export type Provider = keyof typeof providerNames;
export interface Overview {
  features: {
    drive: boolean;
    cloud: boolean;
    server_uploads: boolean;
    picker?: boolean;
    signed_reads?: boolean;
  };
  drive?: {
    status: string;
    objects: number;
    linked_objects: number;
    bytes: number;
    account: string;
  };
  cloud: {
    state: 'active' | 'none' | 'grace' | 'suspended';
    used: number;
    cloudBytes: number;
    objects: number;
    endsAt: string;
    paidUntil: string;
    graceEndsAt?: string;
  };
  destination: Provider | null;
  available: Provider[];
  needs_choice: boolean;
  problems: number;
  server: { objects: number; bytes: number };
  trash: { days: number };
}
export interface Plan {
  code: string;
  name: string;
  price_idr: number;
  cloud_bytes: number;
}
export interface Order {
  status: string;
  plan_name: string;
  redirect_url?: string;
  amount_idr: number;
  expires_at?: string;
  order_id: string;
  paid_at?: string;
  created_at: string;
  refunded_idr: number;
}
export interface Billing {
  renew: boolean;
  grace_days: number;
  rights: { state: string; plan: string; endsAt: string };
  plans: Plan[];
  orders: Order[];
  upcoming: { plan_name: string; starts_at: string }[];
  enabled: boolean;
  environment: string;
  next_plan?: string;
}
export interface Quote {
  plan: Plan;
  kind: 'new' | 'renewal' | 'upgrade' | 'downgrade';
  starts_at: string;
  ends_at: string;
  bonus_ms: number;
  over_bytes: number;
}
export interface Job {
  id: string;
  status: 'running' | 'paused' | 'cancelled' | 'done';
  total: number;
  done: number;
  failed: number;
  waiting: number;
  old_copies: number;
  problems: { name?: string; message: string }[];
  created_at: string;
  done_bytes: number;
}
export interface FileRow {
  id: string;
  name?: string;
  thumbnail_asset_id?: string;
  provider: Provider;
  bytes: number;
  trashed_at: string;
  returnable?: boolean;
}
export interface View {
  view: 'overview' | 'plan' | 'move' | 'files';
  overview: Overview;
  confirm?: { title: string; text: string; label: string };
  space?: { usage: number; limit?: number };
  billing?: Billing;
  quote?: Quote;
  jobs: Job[];
  albums: { id: string; name: string }[];
  scope: string;
  selected?: string[];
  preview?: {
    items: number;
    bytes: number;
    available: number;
    linked: number;
    fits: boolean;
    allowed: boolean;
  };
  unused: FileRow[];
  trashed: FileRow[];
}
