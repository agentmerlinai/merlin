/* Canonical Claude Code and Anthropic citations for the factory-default versus
   declared-policy model. Pure string constants with zero imports so homepage
   islands can link sources without pulling the pricing model into the browser
   bundle. Canonical non-.md URLs only. */

const CC_DOCS = 'https://code.claude.com/docs/en';
const PLATFORM_DOCS = 'https://platform.claude.com/docs/en';

export const CC_MODEL_DEFAULT_URL = `${CC_DOCS}/model-config#default-model-setting`;
export const CC_NO_FABLE_DEFAULT_URL = `${CC_DOCS}/model-config#work-with-fable`;
export const CC_SUBAGENT_MODEL_URL = `${CC_DOCS}/sub-agents#choose-a-model`;
export const CC_BUILTIN_SUBAGENT_MODEL_URL = `${CC_DOCS}/sub-agents#built-in-subagents`;
export const CC_COSTS_URL = `${CC_DOCS}/costs`;
export const CC_COSTS_SUBAGENTS_URL = `${CC_DOCS}/costs#delegate-verbose-operations-to-subagents`;
export const CC_TTL_DEFAULTS_URL = `${CC_DOCS}/prompt-caching#which-ttl-each-request-gets`;
export const CC_SUBAGENT_CACHE_URL = `${CC_DOCS}/prompt-caching#subagents-and-the-cache`;
export const CC_PROMPT_CACHING_URL = `${CC_DOCS}/prompt-caching`;
export const PLATFORM_PROMPT_CACHING_URL = `${PLATFORM_DOCS}/build-with-claude/prompt-caching`;
export const CC_TTL_SHIFT_REPORT_URL = 'https://dev.to/whoffagents/claude-prompt-caching-in-2026-the-5-minute-ttl-change-that-s-costing-you-money-4363';
export const TWO_TIER_TTL_REPORT_URL = 'https://claudelab.net/en/articles/api-sdk/claude-api-prompt-cache-5m-1h-two-tier-ttl-design';
export const TTL_COUNTER_REPORT_URL = 'https://dev.to/dan_lab/claude-code-cline-opencode-prompt-caching-2027-5m-vs-1h-ttl-break-even-math-30-second-4cd3';
export const CC_FAST_MODE_URL = `${CC_DOCS}/fast-mode#understand-the-cost-tradeoff`;
export const CC_GATEWAY_HEADERS_URL = `${CC_DOCS}/llm-gateway-protocol#request-headers`;
export const CC_GATEWAY_HINTS_URL = `${CC_DOCS}/llm-gateway-protocol#gateway-hint-headers`;
export const ANTHROPIC_COST_INTELLIGENCE_URL = `${PLATFORM_DOCS}/about-claude/models/optimizing-for-cost-and-intelligence`;
export const ANTHROPIC_BATCH_URL = `${PLATFORM_DOCS}/build-with-claude/batch-processing`;
export const ANTHROPIC_MULTI_AGENT_URL = 'https://www.anthropic.com/engineering/multi-agent-research-system';
export const TRACELAB_URL = 'https://arxiv.org/html/2606.30560v1';
export const BO_SHEN_ROUTING_URL = 'https://dev.to/aplomb2/how-we-cut-ai-coding-costs-from-10k-to-3kmonth-with-task-level-model-routing-53j2';
