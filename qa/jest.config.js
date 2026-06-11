/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: '.',
  testMatch: ['**/tests/**/*.spec.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  testTimeout: 60000,        // file uploads + ZKP pipeline can be slow
  maxWorkers: 1,             // sequential — stateful API (subs, keys) must not race
  bail: false,
  verbose: true,
  clearMocks: true,
  restoreMocks: true,
  reporters: [
    'default',
    ['jest-html-reporter', {
      pageTitle: 'Third-Party API — QA Report',
      outputPath: 'test-report.html',
      includeFailureMsg: true,
      includeConsoleLog: true,
      dateFormat: 'yyyy-mm-dd HH:MM:ss'
    }]
  ]
};
