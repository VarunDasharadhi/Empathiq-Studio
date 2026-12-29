# Handoff: free chat model, privacy page, private History (parked)

Written 29 December 2026. **Parked, not dropped:** Varun said "B: park it" to the orchestrator on 29 December 2026. Nothing here is on `main` or live. Only his word brings it back.

Recheck any state, count or price below before you repeat it. This repo is public, so this file holds names only: no key values, and the open security points are in the worker's final report on the server.

## Where it is
- Branch: `claude/free-model-privacy-ce11fa`, base `main` at bd2a2c8. The last code commit is b437dbd; this file is the commit after it.
- Worker session: `local_92e8dd7d-2710-4b40-99d2-2e53cc709ad6`, "Empathiq: free chat model and privacy page". Context: 424,585 tokens, 42% of 1,000,000, measured with `context_now.py` at 01:09 UTC on 29 December 2026.
- Final report, original brief: `reports/empathiq-final-report.md` and `reports/empathiq-worker-brief.md` in the server's December notes folder.

## What was built
1. **9e00347, chat model.** All six text model calls go through `artifacts/api-server/src/lib/chatModel.ts` to Gemma 4 on Cloudflare Workers AI. Nothing reads `ANTHROPIC_API_KEY`. The unused `POST /api/evi/chat` is gone. New `/privacy.html`, and a notice shown on every tab.
2. **9568370, private History.** No route lists chats. Each chat has a random ID and opens only with it. The browser keeps the IDs of its own last 20 chats (`artifacts/empathiq/src/lib/mySessions.ts`).
3. **b437dbd, wording.** Contact email, no name, run by one person, over 18s only.

## Tests
```bash
cd artifacts/api-server && node ./build.mjs && node --test test/chatModel.test.mjs test/sessions.test.mjs
```
21 tests, all green on 26 December 2026. In a fresh checkout run `pnpm install --frozen-lockfile` first. It ends with an "Ignored build scripts: esbuild" message; the build worked anyway.

## To bring it back
### 1. Varun: a key that cannot bill
1. In Cloudflare, open Accounts, choose Create Account, and make a separate Free account with no card. Do not use an account on the Workers Paid plan: there, use above the free daily amount is billed.
2. In that new account: Workers AI, Use REST API, Create a Workers AI API Token. Copy the token and the Account ID.
3. In Vercel, project `empathiq-studio`, Settings, Environment Variables, add both for Production and Preview:
   - `EMPATHIQ_CHAT_KEY`: the token
   - `EMPATHIQ_CHAT_ACCOUNT_ID`: the Account ID

   `EMPATHIQ_CHAT_MODEL` is optional and only takes models whose name starts with `@cf/`.
4. Redeploy the branch's preview, because new settings only reach new deployments.

### 2. Before the test
- Read the provider's terms again (free amount, no training, what is kept). They were read on 26 December 2026.
- Fill the one marked blank in `artifacts/empathiq/public/privacy.html`: the legal reason for using people's data. It needs a proper legal read, and test 10 in `sessions.test.mjs` expects that blank, so change the test with it.
- Update "Last updated" on the page.
- If `main` has moved, bring it into the branch and run the tests again.

### 3. Varun's phone test
Newest preview address, run in this repo:
```bash
gh api "repos/VarunDasharadhi/Empathiq-Studio/deployments?sha=$(git ls-remote origin refs/heads/claude/free-model-privacy-ce11fa | cut -f1)" --jq '.[0].statuses_url' | xargs gh api --jq '.[0].environment_url'
```
Preview of b437dbd: https://empathiq-studio-py8iafkqv-team-viper.vercel.app

1. Open the preview with `/app` on the end. The notice under the four icons says "over 18s only".
2. Tap Privacy. The page opens in a new tab.
3. Go back, type "I had a long day", tap send. A reply appears, with "Powered by Gemma 4" at the bottom.
4. Tap "Turn camera on". A mood word appears, then a short comment within about ten seconds.
5. Tap the glasses icon and send a message there. It replies.
6. Tap the scroll icon (History). It says "1 chat from this browser". Tap that chat, see your words, tap "Generate mood journal entry".
7. Open the same link in a private tab, tap the scroll icon. It says "No chats from this browser".

### 4. Merge, by the orchestrator, only on Varun's tested yes
A push to `main` goes live by itself through Vercel.
```bash
cd /home/ubuntu/repos/Empathiq-Studio && git status && git fetch origin && git merge --no-ff origin/claude/free-model-privacy-ce11fa
```
```bash
cd /home/ubuntu/repos/Empathiq-Studio && git push origin main
```
Then check the live site: `/privacy.html` opens, `/api/sessions` answers 404, and one chat message gets a reply.

### 5. After it is live, by Varun
Delete `ANTHROPIC_API_KEY` from the project's Vercel settings.

## Open items
- The legal reason on the privacy page is a marked blank.
- Whether a page with an email but no name is enough under UK data protection law: a point for the same legal read. Varun chose no name.
- Voice mode cannot work: Hume closed that service on 13 November 2026. The Voice tab and the front page's voice claims are still there.
- After the camera is turned off, the last mood word keeps going to the model until the page is closed. One line in `WebcamEmotion.tsx`.
- No request limits, so one visitor can use up the free daily amount.
- The front page has a made-up live counter and a "clinical-grade" line in its future plans.

## Not verified
- A real reply from Gemma 4 or a real summary. No key was set, so every test used made-up replies.
- What Cloudflare answers when the daily amount is used up; the code expects status 429.
- History on a real phone, and how often a chat goes missing because Vercel restarted the server or used another copy.
