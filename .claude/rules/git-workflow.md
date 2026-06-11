# git-workflow — Mandatory AI Rules

## Branch Naming
- Feature: `feat/short-description`
- Bug fix: `fix/issue-description`
- Hotfix: `hotfix/description`
- Never commit directly to `main` or `master`

## Commit Format (Conventional Commits)
```
<type>(<scope>): <short summary>

Types: feat | fix | docs | refactor | test | chore | perf
```
Examples:
- `feat(auth): add JWT refresh token rotation`
- `fix(api): handle null user in profile endpoint`
- `test(users): add edge case for duplicate email`

## Pull Request Rules
- One PR per feature/fix — no batching unrelated changes
- PR description must include: **What**, **Why**, **How to test**
- All CI checks must pass before merge
- Squash merge preferred for feature branches
- Delete branch after merge

## What Claude Must Never Do
- `git push --force` to main/master
- `git reset --hard` without explicit user confirmation
- `git branch -D` without confirmation
- Commit secrets, .env files, or credentials
- Skip pre-commit hooks (`--no-verify`)
