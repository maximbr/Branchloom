"""One tool-free Copilot runtime per guide turn. No persistent model sessions."""
import asyncio
import json
import os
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


async def ask(token, prompt):
    from copilot import CopilotClient, RuntimeConnection

    system, user = prompt['messages']
    with TemporaryDirectory(prefix='branchloom-') as directory:
        runtime = RuntimeConnection.for_spawned_stdio(
            base_directory=directory, working_directory=directory,
            env={'HOME': directory, 'PATH': os.environ['PATH'], 'COPILOT_TELEMETRY_DISABLED': 'true'})
        async with CopilotClient(
            mode='empty', runtime=runtime,
            github={'token': token, 'use_logged_in_user': False},
        ) as client:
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
