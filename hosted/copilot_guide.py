"""Isolated Copilot runtimes for account checks and tool-free guide turns. No persistent model sessions."""
from . import focus
import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

VERIFY = Path(__file__).with_name('verify.mjs')


def verify(operation, data):
    """Use the exact JS checks deployed with the browser and Peek & Tweak."""
    # Windows needs SystemRoot to initialize Node's crypto provider. Keep the
    # verifier isolated from account credentials and other provider settings.
    env = {key: os.environ[key] for key in ('PATH', 'SystemRoot') if key in os.environ}
    result = subprocess.run(
        ['node', str(VERIFY), operation], input=json.dumps(data), capture_output=True,
        text=True, encoding='utf-8', env=env, timeout=5)
    if result.returncode:
        raise ValueError('Check the contribution and guide settings.')
    return json.loads(result.stdout)


class AccessDenied(Exception):
    """Only fixed, user-facing explanations belong here."""


class Busy(Exception):
    pass


def http_status(error):
    # The SDK can put a structured HTTP diagnostic in data or after a message
    # prefix. Never forward its body, headers, message or traceback.
    from copilot import JsonRpcError
    if not isinstance(error, JsonRpcError):
        return None
    detail = error.data
    if not isinstance(detail, dict) or detail.get('kind') != 'http':
        message = error.message[:16384]
        try:
            detail, _ = json.JSONDecoder().raw_decode(message, message.index('{'))
        except (ValueError, RecursionError):
            return None
    if isinstance(detail, dict) and detail.get('kind') == 'http':
        return detail.get('status')


@asynccontextmanager
async def runtime_client(token):
    from copilot import CopilotClient, RuntimeConnection

    # Each call owns an asyncio.run loop. The default handler can dump
    # unobserved SDK futures (including provider response headers) to stderr.
    asyncio.get_running_loop().set_exception_handler(
        lambda *_: logging.warning('Copilot background task failed.'))
    with TemporaryDirectory(prefix='branchloom-') as directory:
        runtime = RuntimeConnection.for_spawned_stdio(
            base_directory=directory, working_directory=directory,
            env={'HOME': directory, 'PATH': os.environ['PATH'], 'COPILOT_TELEMETRY_DISABLED': 'true'})
        async with CopilotClient(
            mode='empty', runtime=runtime,
            github={'token': token, 'use_logged_in_user': False},
        ) as client:
            yield client


def guide_access(catalog):
    """Return the evidence for access to the guide, which always requests model='auto'."""
    models = [model for model in catalog.models if not model.utility]
    if not models and catalog.auto is None:
        raise AccessDenied('GitHub couldn’t confirm AI access for this account. Try again later or work offline.')

    def enabled(model):
        return model.policy is None or model.policy.state.value == 'enabled'

    # Auto metadata must never override an explicit model restriction.
    if (any(m.id == 'auto' and not enabled(m) for m in models)
            or (models and not any(enabled(m) for m in models))):
        raise AccessDenied('This account can’t use GitHub AI with the guide. Check your AI settings, try another account or work offline.')

    auto = catalog.auto
    if auto is not None:
        # We do not set a tier preference. An enabled alternative cannot
        # substitute for a disabled, missing or ambiguous provider default.
        defaults = [t for t in auto.tiers if t.id == auto.default_tier and t.id.strip()]
        if len(defaults) != 1:
            raise AccessDenied('GitHub couldn’t confirm which AI is available to this account. Try again later or work offline.')
        tier = defaults[0]
        if tier.status.enabled is not True or not (tier.type == 'auto' or tier.fusion_tier):
            raise AccessDenied('GitHub AI can’t choose a model for this account. Check your AI settings, try another account or work offline.')
    return 'models' if models else 'auto'


def available(token, login):
    """Verify the signed-in account without sending a prompt or opening a chat."""
    async def check():
        from copilot.rpc import ModelsListRequest

        async with runtime_client(token) as client:
            status = await client.get_auth_status()
            if not status.is_authenticated:
                raise AccessDenied('GitHub signed you in, but GitHub AI did not accept this account. Check your AI access or work offline.')
            if status.login and status.login.lower() != login.lower():
                raise AccessDenied('GitHub sign-in and AI access returned different accounts. Sign in again with the same account.')
            # list_models() drops the separate account-bound Auto metadata.
            return guide_access(await client.rpc.models.list(ModelsListRequest()))

    async def run():
        return await asyncio.wait_for(check(), timeout=35)

    try:
        return asyncio.run(run())
    except (AccessDenied, TimeoutError):
        raise
    except Exception as exc:
        status = http_status(exc)
        if status in (401, 403):
            raise AccessDenied('GitHub signed you in, but denied AI access for this app. Check your AI settings or work offline. Changing project permissions won’t help.') from None
        if status == 429:
            raise Busy from None
        raise RuntimeError('Copilot check failed.') from None


async def ask(token, prompt):
    system, user = prompt['messages']
    async with runtime_client(token) as client:
        async with await client.create_session(
            model='auto', tools={'available_tools': []},
            system_message={'mode': 'append', 'content': system['content']},
        ) as session:
            focus.subscribe(session)
            try:
                answer = await session.send_and_wait(user['content'], response_schema=prompt['schema'])
                return answer.data.content
            finally:
                await focus.recover_usage(session)


def complete(token, prompt):
    async def run():
        return await asyncio.wait_for(ask(token, prompt), timeout=70)

    return asyncio.run(run())


def reply(token, prompt, notes):
    raw = complete(token, prompt)
    return verify('reply', {'reply': raw, 'notes': notes})
