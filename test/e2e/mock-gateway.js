// A minimal stand-in for the two gateway endpoints the extension calls.
// Every chat request is recorded; GET /__requests returns them to the suite.
const http = require('node:http');

const MODELS = [
	{
		// A pool with a catalog output cap and a display name.
		id: 'test-pool', object: 'model', created: 0, owned_by: 'opper', context_length: 200000,
		opper: { kind: 'pool', type: 'llm', display_name: 'Test Pool 1', members: ['a/test', 'b/test'], capabilities: ['text', 'tools'], max_output_tokens: 64000 },
	},
	{
		// No output cap in the catalog: the extension must not send max_tokens.
		id: 'nocap/model', object: 'model', created: 0, owned_by: 'nocap', context_length: 128000,
		opper: { kind: 'model', type: 'llm', capabilities: ['text', 'tools'] },
	},
	{
		// Output cap equal to the window: listed, with a carved-out reserve.
		id: 'shared/model', object: 'model', created: 0, owned_by: 'shared', context_length: 262144,
		opper: { kind: 'model', type: 'llm', capabilities: ['text', 'tools'], max_output_tokens: 262144 },
	},
	{
		id: 'embed/model', object: 'model', created: 0, owned_by: 'embed', context_length: 8192,
		opper: { kind: 'model', type: 'embedding', capabilities: ['tools'] },
	},
];

function sse(res, chunks) {
	res.writeHead(200, { 'Content-Type': 'text/event-stream' });
	for (const c of chunks) res.write(`data: ${JSON.stringify(c)}\n\n`);
	res.end('data: [DONE]\n\n');
}

function start() {
	const requests = [];
	const server = http.createServer((req, res) => {
		let raw = '';
		req.on('data', (d) => { raw += d; });
		req.on('end', () => {
			if (req.method === 'GET' && req.url === '/__requests') return res.end(JSON.stringify(requests));
			// Any key: on macOS VS Code loads the login shell's environment, so a
			// developer's own OPPER_API_KEY can replace the test key. It is never
			// recorded or forwarded.
			if (!/^Bearer \S+$/.test(req.headers.authorization ?? '')) {
				res.writeHead(401, { 'Content-Type': 'application/json' });
				return res.end(JSON.stringify({ error: { message: 'bad key' } }));
			}
			if (req.method === 'GET' && req.url.startsWith('/v3/compat/models')) return res.end(JSON.stringify({ object: 'list', data: MODELS }));
			if (req.method === 'GET' && req.url === '/v3/me') return res.end(JSON.stringify({ organization: { name: 'E2E' } }));
			if (req.method === 'POST' && req.url === '/v3/compat/chat/completions') {
				const body = JSON.parse(raw);
				requests.push({ userAgent: req.headers['user-agent'], body });
				const last = body.messages.at(-1);
				if (body.tools && last.role !== 'tool') {
					// First turn of a tool loop: ask for the tool, in two fragments.
					return sse(res, [
						{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: body.tools[0].function.name, arguments: '{"city":' } }] } }] },
						{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '"Tokyo"}' } }] }, finish_reason: 'tool_calls' }] },
						{ choices: [], usage: { prompt_tokens: 1200, completion_tokens: 10, cost: 0.0003 } },
					]);
				}
				const answer = last.role === 'tool' ? `tool said ${last.content}` : 'hello from the mock';
				return sse(res, [
					{ choices: [{ index: 0, delta: { content: answer } }] },
					{ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
					{ choices: [], usage: { prompt_tokens: 1500, completion_tokens: 5, cost: 0.0004, prompt_tokens_details: { cached_tokens: 1000 } } },
				]);
			}
			res.writeHead(404);
			res.end();
		});
	});
	return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
		url: `http://127.0.0.1:${server.address().port}`,
		close: () => server.close(),
	})));
}

module.exports = { start };
