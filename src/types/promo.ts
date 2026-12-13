export type ActivityType =
  | 'multi_discount'
  | 'nth_half'
  | 'buy_n_free_1'
  | 'every_k_minus'
  | 'bundle_cap'
  | 'tier_discount'
  | 'nth_fixed';

export interface ItemV2 {
  id: string;
  name: string;
  store: string;
  category: string;
  unit_price: number; // integer yuan
  qty: number;
  subsidy: boolean;
  optional?: boolean;
}

export interface StoreRule {
  store: string;
  free_threshold: number; // integer yuan
  ship_fee: number; // integer yuan
}

export interface Activity {
  id: string;
  type: ActivityType;
  store: string;
  category: string;
  k?: number;
  rate?: string | null;
  n?: number;
  amount?: number;
  rate2?: string | null;
}

export interface StoreCoupon {
  id: string;
  store: string;
  threshold: number; // integer yuan
  discount: number; // integer yuan
  mutex_group: string | null;
}

export interface CrossStoreRule {
  every: number; // integer yuan
  discount: number; // integer yuan
  max_times: number | null;
}

export interface PaymentPromo {
  id: string;
  threshold: number; // integer yuan
  discount: number; // integer yuan
  base_stage: 'before_cross' | 'after_cross';
  mutex_coupon_groups?: string[];
}

export interface ProblemV2 {
  problem_id: string;
  max_checkouts: number;
  items: ItemV2[];
  stores: StoreRule[];
  activities: Activity[];
  coupons: StoreCoupon[];
  cross_store: CrossStoreRule | null;
  payment_promos?: PaymentPromo[];
}

export interface CheckoutPlan {
  items: string[];
  coupons: string[];
}

export interface StoreBreakdown {
  store: string;
  gross_cents: number;
  subsidy_cents: number;
  activity_discount_cents: number;
  coupon_discount_cents: number;
  eligible_cents: number;
  ship_cents: number;
  payable_cents: number;
  applied_activities: string[];
  applied_coupons: string[];
}

export interface CheckoutBreakdown {
  items: string[];
  coupons: string[];
  stores: StoreBreakdown[];
  cross_discount_cents: number;
  payment_discount_cents: number;
  applied_payment_promo: string | null;
  total_cents: number;
}

export interface EvalResultV2 {
  is_valid: boolean;
  total_cents: number;
  checkouts: CheckoutBreakdown[];
  error_code?: string;
  error_msg?: string;
}

export interface SolverResultV2 {
  original_total_cents: number;
  single_checkout_total_cents: number;
  optimal_total_cents: number;
  split_saving_cents: number;
  total_saving_vs_original_cents: number;
  optimal_num_checkouts: number;
  optimal_checkouts: CheckoutPlan[];
  single_checkout_plan: CheckoutPlan[];
  optimal_eval: EvalResultV2;
  single_eval: EvalResultV2;
  solve_time_ms: number;
  exact_verified: boolean;
}

export interface CoudanSuggestion {
  id: string;
  kind: 'optional_bought' | 'optional_skipped' | 'coupon_gap' | 'shipping_gap' | 'cross_store_gap' | 'payment_gap';
  title: string;
  description: string;
  store: string;
  category?: string;
  item_id?: string;
  needed_yuan: number;
  expected_extra_discount_yuan: number;
  net_saving_cents: number; // positive means user saves net money!
  virtual_item?: ItemV2;
  recommended: boolean;
}

export type ProvenanceMode = 'HISTORICAL_REPLAY' | 'CPU_REALTIME' | 'LIVE_INFERENCE_RESERVED';

export interface GroundTruthV2 {
  original_total_cents: number;
  single_checkout_total_cents: number;
  optimal_total_cents: number;
  split_saving_cents: number;
  optimal_num_checkouts: number;
  optimal_checkouts: CheckoutPlan[];
}

export interface BenchmarkProblem {
  problem_id: string;
  split: string;
  combo_signature: string;
  theme: string;
  is_unseen_rule: boolean;
  image_url: string;
  image_size?: [number, number];
  norm_bboxes?: {
    regions?: Record<string, [number, number, number, number]>;
    items?: Record<string, [number, number, number, number]>;
    coupons?: Record<string, [number, number, number, number]>;
    activities?: Record<string, [number, number, number, number]>;
  };
  orig_text_prompt: string;
  problem: ProblemV2;
  ground_truth: GroundTruthV2;
}

export interface VersionSummary {
  n: number;
  strict_opt: number;
  strict_cnt: number;
  mc_strict: number;
  mc_cnt: number;
  mc_note?: string;
  legal_rate: number;
  seen_n: number;
  seen_strict_opt: number;
  seen_strict_cnt: number;
  unseen_n: number;
  unseen_strict_opt: number;
  unseen_strict_cnt: number;
  unseen_mc_strict: number;
  mean_attempts: number;
  mean_tokens: number;
  by_split: Record<
    string,
    { n: number; strict_opt: number; strict_cnt: number; mc_strict: number; mc_cnt: number; legal_rate: number }
  >;
}

export interface RegisteredVersion {
  id: string;
  track: 'text' | 'multimodal';
  name: string;
  short_name: string;
  model_base: string;
  paradigm: string;
  eval_condition: string;
  hardware: string;
  status: string;
  is_default_active: boolean;
  pack_url: string;
  has_traces: boolean;
  summary: VersionSummary;
  is_custom_imported?: boolean;
}

export interface VersionRecord {
  strict_opt: boolean;
  mc_strict: boolean;
  legal_ok: boolean;
  engine_total_cents: number | null;
  py_self_cents: number | null;
  py_matches_last_sim: boolean | null;
  delta_cents: number | null;
  pred_checkouts: CheckoutPlan[] | null;
  attempts_used: number;
  early_stopped: boolean;
  assistant_tokens: number;
  python_calls: number;
  promo_calls: number;
  any_tool_error: boolean;
  revised_after_tool: boolean;
  perc_exact: boolean | null;
  perc_weighted: number | null;
  attribution_2x2: string | null;
  error_code: string | null;
  v25_repair: {
    routed: boolean;
    accepted: boolean;
    source?: string;
    py_cents?: number;
    sim_cents?: number;
    py_matches_last_sim?: boolean;
    program_ids?: string[];
  } | null;
}

export interface VersionPack {
  version_id: string;
  summary: VersionSummary;
  records: Record<string, VersionRecord>;
}

export interface TraceStep {
  idx: number;
  role: 'assistant' | 'tool';
  tokens?: number;
  think?: string;
  has_transcript?: boolean;
  transcript_counts?: { items: number; coupons: number; activities: number } | null;
  tool_name?: string | null;
  tool_input?: string | null;
  answer?: string | null;
  is_error?: boolean;
  output?: string;
}

export interface ProblemTrace {
  steps: TraceStep[];
  latest_transcript?: ProblemV2 | null;
  zoom_bboxes?: number[][] | null;
  v25_programs?: Record<string, { desc: string; code: string }> | null;
}

export interface FeaturedCase {
  id: string;
  problem_id: string;
  ood_problem_id?: string;
  ood_image_url?: string;
  ood_ops?: string[];
  modality: 'screenshot' | 'text';
  badge: string;
  title: string;
  subtitle: string;
  recommended_version: string;
  highlight_tags: string[];
}

export interface RegistryConfig {
  schema_version: string;
  generated_at: string;
  system_name: string;
  active_versions: {
    text: string;
    multimodal: string;
  };
  track_status: Record<
    'text' | 'multimodal',
    {
      label: string;
      baseline_version_id: string;
      headline_accuracy: string;
      status: string;
      notice: string;
    }
  >;
  inference_modes: Record<string, any>;
  versions: RegisteredVersion[];
}
