// End-to-end: the bundled extension in a real VS Code, against a local mock
// of the Opper gateway. `npm run test:e2e`; CI runs it under xvfb.
//
// VS Code version: OPPER_E2E_VSCODE (default `stable`); CI also runs the
// minimum from package.json `engines`. A locally installed VS Code can be used
// with OPPER_E2E_VSCODE_PATH, which skips the download.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runTests } = require('@vscode/test-electron');
const { start } = require('./mock-gateway');

(async () => {
	const gateway = await start();
	// A short path: VS Code's IPC socket lives in the user data dir and macOS
	// caps socket paths at 104 bytes.
	const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ovsc-'));
	fs.mkdirSync(path.join(userData, 'User'), { recursive: true });
	fs.writeFileSync(path.join(userData, 'User', 'settings.json'), JSON.stringify({ 'opper.baseUrl': gateway.url }));
	try {
		await runTests({
			version: process.env.OPPER_E2E_VSCODE || 'stable',
			vscodeExecutablePath: process.env.OPPER_E2E_VSCODE_PATH || undefined,
			extensionDevelopmentPath: path.resolve(__dirname, '../..'),
			extensionTestsPath: path.resolve(__dirname, 'suite.js'),
			// The key comes from the environment fallback, so no sign-in is needed.
			extensionTestsEnv: { OPPER_API_KEY: 'e2e-test-key', OPPER_E2E_GATEWAY: gateway.url },
			launchArgs: ['--disable-extensions', '--user-data-dir', userData, '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust'],
		});
		console.log('e2e: passed');
	} catch (err) {
		console.error('e2e: failed', err);
		process.exitCode = 1;
	} finally {
		gateway.close();
		fs.rmSync(userData, { recursive: true, force: true });
	}
})();
