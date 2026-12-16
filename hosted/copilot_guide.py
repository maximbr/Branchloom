"""Isolated Copilot runtimes for account checks and tool-free guide turns. No persistent model sessions."""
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
    result = subprocess.run(
        ['node', str(VERIFY), operation], input=json.dumps(data), capture_output=True,
        text=True, encoding='utf-8', env={'PATH': os.environ['PATH']}, timeout=5)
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


def available(token, login):
    """Check the user's Copilot connection without sending a prompt or opening a chat."""
    async def check():
        async with runtime_client(token) as client:
            status = await client.get_auth_status()
            if not status.is_authenticated:
                raise AccessDenied('GitHub signed you in, but Copilot did not accept this sign-in. Try your Copilot account or run locally.')
            if status.login and status.login.lower() != login.lower():
                raise AccessDenied('GitHub and Copilot returned different accounts. Sign in again with the same account.')
            models = [model for model in await client.list_models() if not model.utility]
            if not models:
                raise AccessDenied('Copilot returned no chat models for this account. Try another Copilot account or run locally.')
            # Never silently route around a policy on the guide’s Auto model.
            allowed = {model.id: not model.policy or model.policy.state.value == 'enabled' for model in models}
            if not allowed.get('auto', any(allowed.values())):
                raise AccessDenied('Copilot has no enabled model for this guide. Try another Copilot account or run locally.')
            return True

    async def run():
        return await asyncio.wait_for(check(), timeout=35)

    try:
        return asyncio.run(run())
    except (AccessDenied, TimeoutError):
        raise
    except Exception as exc:
        status = http_status(exc)
        if status in (401, 403):
            raise AccessDenied('GitHub signed you in, but Copilot denied access to this app. Try another Copilot account or run locally. Repository permissions won’t help.') from None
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
            answer = await session.send_and_wait(user['content'], response_schema=prompt['schema'])
            return answer.data.content


def reply(token, prompt, notes):
    async def run():
        return await asyncio.wait_for(ask(token, prompt), timeout=70)

    raw = asyncio.run(run())
    return verify('reply', {'reply': raw, 'notes': notes})
