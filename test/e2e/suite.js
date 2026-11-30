// Runs inside the VS Code extension host. Drives the extension the way Copilot
// does, through the public vscode.lm API, and checks what reached the gateway.
const assert = require('node:assert/strict');
const vscode = require('vscode');

async function collect(response) {
	const parts = [];
	for await (const part of response.stream) parts.push(part);
	return parts;
}

async function requests() {
	return (await fetch(`${process.env.OPPER_E2E_GATEWAY}/__requests`)).json();
}

exports.run = async () => {
	const ext = vscode.extensions.getExtension('opperai.opper-vscode');
	assert.ok(ext, 'extension is installed');
	await ext.activate();

	const commands = await vscode.commands.getCommands(true);
	for (const id of ext.packageJSON.contributes.commands.map((c) => c.command)) {
		assert.ok(commands.includes(id), `command ${id} is registered`);
	}

	let models = [];
	for (let i = 0; i < 20 && models.length < 3; i++) {
		models = await vscode.lm.selectChatModels({ vendor: 'opper' });
		if (models.length < 3) await new Promise((r) => setTimeout(r, 500));
	}
	const byId = Object.fromEntries(models.map((m) => [m.id, m]));
	assert.deepEqual(Object.keys(byId).sort(), ['nocap/model', 'shared/model', 'test-pool'], 'chat models listed, embeddings left out');
	assert.equal(byId['test-pool'].name, 'Test Pool 1');
	assert.equal(byId['shared/model'].maxInputTokens, 262144 - 32768);

	// A tool round trip, as agent mode runs it. Copilot also sends a system
	// prompt (role 3), but VS Code accepts that role only from an extension
	// with the proposed API, so test/messages.test.js covers it instead.
	const pool = byId['test-pool'];
	const tool = { name: 'get_time', description: 'Time in a city', inputSchema: { type: 'object', properties: { city: { type: 'string' } } } };
	const messages = [vscode.LanguageModelChatMessage.User('Time in Tokyo?')];
	const turn1 = await collect(await pool.sendRequest(messages, { tools: [tool] }));
	const calls = turn1.filter((p) => p instanceof vscode.LanguageModelToolCallPart);
	assert.equal(calls.length, 1);
	assert.deepEqual(calls[0].input, { city: 'Tokyo' }, 'fragmented arguments are reassembled');
	messages.push(vscode.LanguageModelChatMessage.Assistant(calls));
	messages.push(vscode.LanguageModelChatMessage.User([new vscode.LanguageModelToolResultPart(calls[0].callId, [new vscode.LanguageModelTextPart('09:41')])]));
	const turn2 = await collect(await pool.sendRequest(messages, { tools: [tool] }));
	assert.equal(turn2.map((p) => p.value).join(''), 'tool said 09:41');

	// A model without a catalog output cap.
	const plain = await collect(await byId['nocap/model'].sendRequest([vscode.LanguageModelChatMessage.User('hi')]));
	assert.equal(plain.map((p) => p.value).join(''), 'hello from the mock');

	const [first, second, third] = await requests();
	assert.deepEqual(first.body.messages.map((m) => m.role), ['user']);
	assert.equal(first.body.max_tokens, 64000);
	assert.equal(first.body.stream_options.include_usage, true);
	assert.match(first.userAgent, new RegExp(`^opper-vscode/${ext.packageJSON.version.replace(/\./g, '\\.')} vscode/${vscode.version.replace(/\./g, '\\.')}$`));
	assert.deepEqual(second.body.messages.map((m) => m.role), ['user', 'assistant', 'tool']);
	assert.equal(second.body.messages[2].tool_call_id, 'call_1');
	assert.equal('max_tokens' in third.body, false, 'no guessed output cap');

	for (const command of ['opper.context', 'opper.resetUsage']) await vscode.commands.executeCommand(command);
	console.log(`e2e suite: ${models.length} models, 3 requests checked on VS Code ${vscode.version}`);
};
