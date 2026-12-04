// Unit specs (test/unit/**/*.spec.ts, Jasmine) in headless Chrome: `npm run test:unit`.
// karma-esbuild bundles each spec with the src/ modules it imports.
// Uses the installed Chrome; CHROME_BIN selects another Chromium-based browser.

module.exports = (config) =>
{
    config.set({
        frameworks: ["jasmine"],
        plugins: ["karma-jasmine", "karma-chrome-launcher", "karma-esbuild"],
        files: [{ pattern: "test/unit/**/*.spec.ts", watched: false }],
        preprocessors: { "test/unit/**/*.spec.ts": ["esbuild"] },
        esbuild: { target: "es2022", sourcemap: "inline" },
        browsers: ["ChromeHeadlessNoSandbox"],
        customLaunchers: {
            // --no-sandbox: CI runners (Linux containers) cannot start Chrome's sandbox
            ChromeHeadlessNoSandbox: { base: "ChromeHeadless", flags: ["--no-sandbox"] },
        },
        reporters: ["progress"],
        singleRun: true,
        client: { jasmine: { random: true } },
    });
};
