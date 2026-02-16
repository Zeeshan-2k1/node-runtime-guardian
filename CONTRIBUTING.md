# Contributing to Node Runtime Guardian

Thank you for your interest in contributing to Node Runtime Guardian! This document provides guidelines and instructions for contributing to the project.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [File Naming Conventions](#file-naming-conventions)
- [Coding Style](#coding-style)
- [Development Setup](#development-setup)
- [Prettier Configuration](#prettier-configuration)
- [ESLint Configuration](#eslint-configuration)
- [Husky Git Hooks](#husky-git-hooks)
- [Testing](#testing)
- [Commit Messages](#commit-messages)
- [Pull Request Process](#pull-request-process)

## Code of Conduct

Please be respectful and considerate of others when contributing to this project.

## Getting Started

1. Fork the repository
2. Clone your fork: `git clone https://github.com/your-username/node-runtime-guardian.git`
3. Create a branch: `git checkout -b feature/your-feature-name`
4. Make your changes
5. Test your changes
6. Submit a pull request

## File Naming Conventions

### Source Files

- **TypeScript files**: Use `camelCase.ts` for regular files
  - Example: `eventLoopMonitor.ts`, `memoryMonitor.ts`
- **Class files**: Use `PascalCase.ts` when the file contains a single class
  - Example: `Guardian.ts`, `EventLoopMonitor.ts`
- **Type definition files**: Use `camelCase.ts` in the `types/` directory
  - Example: `metrics.ts`, `index.ts`
- **Test files**: Use `*.test.ts` or `*.spec.ts` suffix
  - Example: `EventLoopMonitor.test.ts`, `MemoryMonitor.spec.ts`
- **Index files**: Always use `index.ts` for module exports

### Directory Structure

```
src/
├── core/           # Core monitoring modules (PascalCase for classes)
├── types/          # Type definitions (camelCase)
├── plugins/        # Plugin system (camelCase)
├── worker/         # Worker pool utilities (camelCase)
└── server/         # Server components (camelCase)
```

### File Organization

- One class per file (when using PascalCase)
- Group related functionality in the same directory
- Use `index.ts` files to re-export public APIs

## Coding Style

### TypeScript Best Practices

1. **Use TypeScript strict mode**: Always enable strict mode
2. **Explicit types**: Prefer explicit types over `any`
3. **Interfaces over types**: Use `interface` for object shapes, `type` for unions/intersections
4. **Async/await**: Prefer async/await over Promises
5. **Error handling**: Always handle errors appropriately

### Code Formatting

- Use 2 spaces for indentation
- Use single quotes for strings
- Always use semicolons
- Maximum line length: 80 characters
- Trailing commas in multi-line objects/arrays

### Example

```typescript
import { EventEmitter } from 'events';
import { EventLoopConfig } from '../types';

export class EventLoopMonitor extends EventEmitter {
  private monitor: ReturnType<typeof monitorEventLoopDelay> | null = null;
  private config: Required<EventLoopConfig>;

  constructor(config: EventLoopConfig = {}) {
    super();
    this.config = {
      enabled: config.enabled ?? true,
      thresholdMs: config.thresholdMs ?? 100,
    };
  }

  start(): void {
    // Implementation
  }
}
```

### Naming Conventions

- **Classes**: PascalCase (`EventLoopMonitor`, `Guardian`)
- **Interfaces**: PascalCase (`GuardianConfig`, `RuntimeMetrics`)
- **Functions/Methods**: camelCase (`getMetrics`, `startMonitoring`)
- **Variables**: camelCase (`eventLoopDelay`, `heapUsed`)
- **Constants**: UPPER_SNAKE_CASE (`MAX_HISTORY_SIZE`, `DEFAULT_THRESHOLD`)
- **Private members**: Prefix with underscore (`_internalState`)

## Development Setup

### Prerequisites

- **Node.js**: >= 16.0.0 (LTS version recommended: 18.x or 20.x)
- **npm**: >= 8.0.0 (or yarn >= 1.22.0)

The project uses Node.js built-in modules that require:

- `perf_hooks.monitorEventLoopDelay` (Node.js 11.10.0+)
- `worker_threads` (Node.js 12.0.0+)

### Recommended Node.js Version

For development, we recommend using **Node.js 18.x LTS** or **Node.js 20.x LTS** for the best compatibility and performance. You can use [nvm](https://github.com/nvm-sh/nvm) to manage multiple Node.js versions:

```bash
# Install and use Node.js 20 LTS
nvm install 20
nvm use 20
```

### Installation

```bash
# Install dependencies
npm install

# Build the project
npm run build

# Run tests
npm test
```

### Verify Your Setup

```bash
# Check Node.js version
node --version  # Should be >= 16.0.0

# Check npm version
npm --version  # Should be >= 8.0.0
```

## Prettier Configuration

Prettier is configured to ensure consistent code formatting across the project.

### Configuration File

The Prettier configuration is in `.prettierrc`:

```json
{
  "semi": true,
  "trailingComma": "es5",
  "singleQuote": true,
  "printWidth": 80,
  "tabWidth": 2,
  "useTabs": false,
  "arrowParens": "always",
  "endOfLine": "lf"
}
```

### Usage

```bash
# Format all files
npm run format

# Check formatting without making changes
npm run format:check
```

### Editor Integration

Most editors support Prettier via plugins. Configure your editor to:

- Format on save
- Use the project's `.prettierrc` configuration

## ESLint Configuration

ESLint is configured to enforce code quality and catch potential bugs.

### Configuration File

The ESLint configuration is in `.eslintrc.json`:

- Uses TypeScript parser
- Extends recommended rules for TypeScript and Node.js
- Integrates with Prettier to avoid conflicts

### Usage

```bash
# Lint all files
npm run lint

# Fix auto-fixable issues
npm run lint:fix
```

### Common Rules

- No unused variables (except those prefixed with `_`)
- No `any` types (warnings only)
- Node.js best practices
- TypeScript strict mode compliance

## Husky Git Hooks

Husky is configured to run quality checks before commits and pushes.

### Pre-commit Hook

Runs `lint-staged` which:

- Lints staged TypeScript files with ESLint
- Formats staged files with Prettier
- Only processes files that are staged for commit

**Location**: `.husky/pre-commit`

### Pre-push Hook

Runs the test suite before pushing to ensure all tests pass.

**Location**: `.husky/pre-push`

### Setup

Husky is automatically set up when you run `npm install`.

### Bypassing Hooks (Not Recommended)

If you need to bypass hooks (not recommended):

```bash
# Skip pre-commit hook
git commit --no-verify

# Skip pre-push hook
git push --no-verify
```

## Testing

### Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test:coverage
```

### Writing Tests

- Place test files next to source files or in `tests/` directory
- Use descriptive test names
- Follow AAA pattern (Arrange, Act, Assert)
- Mock external dependencies

### Example Test

```typescript
import { EventLoopMonitor } from '../../src/core/EventLoopMonitor';

describe('EventLoopMonitor', () => {
  let monitor: EventLoopMonitor;

  beforeEach(() => {
    monitor = new EventLoopMonitor({
      enabled: true,
      thresholdMs: 100,
    });
  });

  afterEach(() => {
    monitor.stop();
  });

  test('should start and stop monitoring', () => {
    expect(() => monitor.start()).not.toThrow();
    expect(() => monitor.stop()).not.toThrow();
  });
});
```

## Commit Messages

Follow the [Conventional Commits](https://www.conventionalcommits.org/) specification:

### Format

```
<type>(<scope>): <subject>

<body>

<footer>
```

### Types

- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting, etc.)
- `refactor`: Code refactoring
- `test`: Adding or updating tests
- `chore`: Maintenance tasks

### Examples

```
feat(core): add memory drift detection

Implement memory drift detection in MemoryMonitor to identify
potential memory leaks by comparing RSS and heap growth rates.

Closes #123
```

```
fix(server): handle errors in metrics endpoint

Fix unhandled errors in metrics server that could crash the
application.
```

## Pull Request Process

1. **Update documentation**: If you're adding features, update the README
2. **Add tests**: Ensure new code is covered by tests
3. **Run linters**: Make sure `npm run lint` passes
4. **Run tests**: Ensure all tests pass with `npm test`
5. **Write clear PR description**: Explain what and why
6. **Link issues**: Reference related issues in your PR

### PR Checklist

- [ ] Code follows the project's style guidelines
- [ ] Tests pass locally
- [ ] Documentation is updated (if needed)
- [ ] Commit messages follow the conventional format
- [ ] No console.log or debug code left behind
- [ ] TypeScript compiles without errors

## Questions?

If you have questions about contributing, please open an issue.

Thank you for contributing to Node Runtime Guardian!
