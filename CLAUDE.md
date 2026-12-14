@AGENTS.md

# Claude notes

`AGENTS.md` (imported above) is the shared rulebook for every agent. Follow it. This file only adds Claude Code specifics.

- Commands: `npm ci` (install), `npm run dev` (Vite on 127.0.0.1), `npm run check` (typecheck + tests), `npm run build`.
- You usually cannot push to `main`. Create a branch, push it, and open a PR for the owner to review.
- Say plainly what you verified and what you did not. Never write "should work" in a PR as if it were a test result.
- When you finish, report the PR link, the CI result and any open risks in a few lines.
