---
name: run-app
description: Run the app locally, in Docker, or as a preview from a cloud session. Use when asked to run, start, spin-up the app, etc.
argument-hint: "[local|docker|preview]"
---

## Steps

1. Pick the directory
   - For a PR, get its branch with `gh pr view <number> --json headRefName`.
   - No branch or PR named: use the current checkout.
   - The branch is already checked out somewhere (`git worktree list`): use that directory.
   - Otherwise: invoke `setup-worktree` with the branch name, then check out the PR or branch in it (`gh pr checkout <number>` or `git switch <branch>`).

2. Pick the mode
   - `local`, `docker`, or `preview` given: use it.
   - In a cloud session (`CLAUDE_CODE_REMOTE` is `true`): `preview`, since the user can't open an app running there.
   - No argument: `local` if ports 8000 and 3000 are both free (`lsof -i :8000 -i :3000` prints nothing); otherwise `docker`.

3. Start it
   - `preview`:
     - Push the branch, since the preview serves what's on GitHub.
     - Start the `preview.yml` workflow on the branch with `~/.claude/skills/shared/github_ops.py start-workflow`, passing `minutes` if the user asked for a length (30 by default, at most 60).
     - Hand the user the run's link, and tell them: the preview's link shows on the run's page once the app is ready, only the email in the `PREVIEW_ALLOWED_EMAIL` secret can open it, and it stops on its own after the minutes set.
     - Code edits don't reach a running preview. After pushing more changes, start the workflow again: it stops the branch's previous preview.
   - `docker`:
     - From that directory, run `make up` and hand the user the app URL it prints.
     - Emailed login codes show in `make logs`.
     - Code edits reload on their own. Rerun `make up` only after a dependency, Dockerfile, or migration change, and hand the user the new URL it prints — the ports change on each run.
   - `local`:
     - From that directory, run `make setup` if `backend/.venv` or `web/node_modules` is missing.
     - Start `make dev-backend` and `make dev-web` as background processes and hand the user `http://localhost:3000`.
     - Emailed login codes show in the backend's output.
     - Code edits reload on their own. After a dependency or migration change, rerun `make setup` and restart the servers.

4. Stop it
   - When the user is done:
     - `preview`: cancel the run with `~/.claude/skills/shared/github_ops.py cancel-run`.
     - `docker`: run `make down`. It keeps the database; `make reset` also wipes it.
     - `local`: stop both background processes. Leave the Postgres container running.
