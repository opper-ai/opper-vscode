/**
 * What Opper requests in this window have cost, from the usage block the
 * gateway streams on the final chunk (requested with
 * `stream_options.include_usage`).
 *
 * Copilot's own context and usage readouts stay at zero for third-party
 * providers (microsoft/vscode#309207), and the provider API has no channel to
 * report usage back, so the Opper status item carries these figures.
 *
 * Free of any `vscode` import so it can be unit-tested under `node --test`.
 */

/** The gateway's usage block. `cost` is Opper's addition to the OpenAI shape. */
export interface CompletionUsage {
	/** Includes cached tokens: they were still part of the context. */
	prompt_tokens?: number;
	completion_tokens?: number;
	total_tokens?: number;
	/** USD for this call, priced by the gateway at cache-aware rates. */
	cost?: number;
	prompt_tokens_details?: { cached_tokens?: number };
}

export interface UsageTotals {
	/** Since this window opened, or since the last reset. */
	requests: number;
	costUsd: number;
	/** The most recent request with a usage block. */
	last?: { cachedTokens: number; costUsd?: number };
}

export const ZERO: UsageTotals = { requests: 0, costUsd: 0 };

function count(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/**
 * Folds one response's usage in. A missing or all-empty block (a cancelled
 * turn, a stream that failed before its last chunk) is not a request.
 */
export function accumulate(totals: UsageTotals, usage: CompletionUsage | undefined): UsageTotals {
	if (!usage) return totals;
	const input = count(usage.prompt_tokens) ?? 0;
	const output = count(usage.completion_tokens) ?? 0;
	const cost = count(usage.cost);
	if (input === 0 && output === 0 && !cost) return totals;
	return {
		requests: totals.requests + 1,
		costUsd: totals.costUsd + (cost ?? 0),
		last: { cachedTokens: count(usage.prompt_tokens_details?.cached_tokens) ?? 0, costUsd: cost },
	};
}

/**
 * Cost at whatever precision keeps it non-zero: a cheap turn costs hundredths
 * of a cent, and `toFixed(2)` would show that as free.
 */
export function formatCost(usd: number): string {
	if (usd === 0) return '$0';
	if (usd < 0.000001) return '<$0.000001';
	if (usd < 0.01) return `$${Number(usd.toPrecision(2))}`;
	return `$${usd.toFixed(2)}`;
}

/** Tooltip lines under the context estimate; empty until a request reports usage. */
export function usageLines(t: UsageTotals): string[] {
	if (!t.last) return [];
	const last: string[] = [];
	if (t.last.cachedTokens > 0) last.push(`${t.last.cachedTokens.toLocaleString('en-US')} tokens from cache`);
	if (t.last.costUsd !== undefined) last.push(`Cost: ${formatCost(t.last.costUsd)}`);
	return [
		...(last.length ? [last.join(' · ')] : []),
		`This window: ${t.requests.toLocaleString('en-US')} ${t.requests === 1 ? 'request' : 'requests'}, ${formatCost(t.costUsd)}`,
	];
}
