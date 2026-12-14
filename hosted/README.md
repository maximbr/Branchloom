# Hosting the AI guide

For the invite-only GitHub integration, see the [Copilot mobile pilot](COPILOT.md). It uses one GitHub account for Copilot and confirmed repository changes and runs on a separate service. The [Render Free pilot](COPILOT.md#render-free-pilot) serves the test interface and API together without changing GitHub Pages.

## Cloudflare Workers AI

Use the Worker build for people on phones and browsers without a built-in model. The site and `POST /api/guide` share one origin. The browser never needs a provider key. The default model is set in [wrangler.toml](wrangler.toml) and must support [structured responses](https://developers.cloudflare.com/workers-ai/features/json-mode/).

The public [Branchloom site](https://www.branchloom.org/) serves the repository root on GitHub Pages. Merging into `main` does not deploy this Worker. Its online guide uses the [browser Prompt API](https://developer.chrome.com/docs/ai/prompt-api). Check device support before choosing this route. A static host cannot run the Worker. Both builds require a guide response to progress online. Local file and companion users can select their own [AI settings](../AGENTS-SETUP.md).

## Build and test

From the repository root with Node 22+ and Python 3.10+ run

```sh
node --test tests/*.test.cjs
python -m unittest
node hosted/build.mjs
```

The build replaces the generated site directory using the same [asset list](../app/assets.json) as the Python companion. It places the public files in `hosted/dist/site`, alongside the Worker and its shared prompt builder in `hosted/dist`. Build again after changing the app, workflow or guide. Tests use simulated model calls. A static preview of this directory alone has no guide endpoint.

## Deploy to a separate review URL

Use a Cloudflare account with [Workers AI](https://developers.cloudflare.com/workers-ai/configuration/bindings/) enabled and a current Wrangler CLI. Check the account, Worker name, rate limit namespace and usage budget first. Inference may incur charges. From the repository root run

```sh
cd hosted
npx wrangler deploy
```

This publishes the configured Worker and assets to Cloudflare. Keep the production domain unchanged until the deployment has been reviewed. The sample uses an [IP-based rate limit](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) of 20 requests per minute per location. This is a public endpoint. Origin and rate checks do not authenticate users or cap spending. Set provider usage alerts and choose access controls appropriate to the audience before opening a public service.

## Review before rollout

- Check Seed and all three Branch operations on a phone. Confirm the guide asks about the intended outcome, preserves corrections and asks for one missing detail at a time.
- Inspect **Peek & Tweak**. Change a preference, send and compare the last prompt. Ensure the contributor sees the provider notice before sending. Requests contain project text and can include names and source links. Avoid private data. The Worker sets no-store responses and does not log prompts in application code. Review the provider's data policies separately.
- Verify that unsupported evidence, a provider failure or a cancelled request leaves a recoverable draft. Try a failure in Test. A failed experiment with an honest observation can still be valuable.
- Confirm that an AI reply alone cannot advance a step or publish to GitHub. The Worker has no GitHub credentials or execution tools. Use the [existing GitHub workflow](../CONTRIBUTING.md#set-up-github) for writes.
