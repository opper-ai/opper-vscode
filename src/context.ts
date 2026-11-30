/** Local estimates only; model-specific tokenizers and image accounting vary. */
export function estimateTokens(text: string): number {
	return Math.ceil(Buffer.byteLength(text, 'utf8') / 3);
}
/** Output reserved when the catalog gives no usable cap: a quarter of the window, at most this. */
const MAX_RESERVE = 32768;

export interface ContextLimits {
	input: number;
	output: number;
	/**
	 * Whether `output` comes from the catalog and belongs in the request as
	 * `max_tokens`. False when the catalog names no cap: the gateway and the
	 * provider then apply their own default, which beats a guessed cap that
	 * cuts agent tool calls short.
	 */
	send: boolean;
}

export function contextLimits(context: number | undefined, output: number | undefined): ContextLimits | undefined {
	if (!Number.isSafeInteger(context) || context! <= 1) return undefined;
	const reserve = Math.min(MAX_RESERVE, Math.max(1, Math.floor(context! / 4)));
	if (output === undefined) return { input: context! - reserve, output: reserve, send: false };
	if (!Number.isSafeInteger(output) || output <= 0) return undefined;
	// A cap at or above the window means the reply shares it with the prompt,
	// as many open models are listed. Carve a reserve out of the window rather
	// than hide the model.
	const cap = output < context! ? output : reserve;
	return { input: context! - cap, output: cap, send: true };
}
export function promptEstimate(body: Record<string, unknown>): { tokens: number; hasMedia: boolean } {
	let hasMedia = false;
	const json = JSON.stringify({ messages: body.messages, tools: body.tools, tool_choice: body.tool_choice }, (key, value) => {
		if (key === 'image_url' || key === 'input_audio' || key === 'file') { hasMedia = true; return '[media omitted]'; }
		return value;
	});
	return { tokens: estimateTokens(json), hasMedia };
}
export function contextSummary(model: string, used: number, budget: number, actual: boolean, hasMedia: boolean): string {
	if (hasMedia && !actual) return `${model}\nLast request: ~${used.toLocaleString()} text tokens (media excluded)`;
	return `${model}\nLast request: ${actual ? '' : '~'}${used.toLocaleString()} / ${budget.toLocaleString()} input tokens (${Math.round(100 * used / budget)}%)`;
}
