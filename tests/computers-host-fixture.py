"""Actual Unified HTTP/AHP/MCP boundary with an explicitly selected device mode.

Run with a matching Unified checkout and its locked Python environment. Everything
uses a TemporaryDirectory. The default device is synthetic. An explicit private
AMPLIFIER_TEST_COMPUTER_CONFIG selects a real caller; its device effects are real.
Conversation runtime remains synthetic and makes no provider calls.
"""
import asyncio
import json
import hashlib
import os
from pathlib import Path
import signal
import sys
import tempfile

backend = Path(sys.argv[1]).resolve(strict=True)
sys.path[:0] = [str(backend), str(backend / 'tests/fixtures')]
from configured_browser import seed_connection, synthetic_discovery
from empty_host_ui_server import Runtime


async def main(home):
    os.environ.update(AMPLIFIER_HOME=str(home / 'shared'),
                      AMPLIFIER_WEB_HOME=str(home / 'app'),
                      AMPLIFIER_SESSION_STATE_HOME=str(home / 'sessions'),
                      AMPLIFIER_UNIFIED_IMPORT_HOME=str(home / 'imports'))
    for key in ('OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GITHUB_TOKEN', 'GH_TOKEN'):
        os.environ.pop(key, None)
    config_path = os.environ.get('AMPLIFIER_TEST_COMPUTER_CONFIG')
    config = None
    if config_path:
        path = Path(config_path).resolve(strict=True)
        if path.stat().st_mode & 0o077:
            raise ValueError('Computer fixture configuration must be private (mode 0600).')
        config = json.loads(path.read_text())
        if not Path(config['command']).is_absolute() or not Path(config['command']).is_file():
            raise ValueError('Computer fixture command must be an existing absolute path.')
        if not isinstance(config.get('args', []), list) or not all(isinstance(arg, str) for arg in config.get('args', [])):
            raise ValueError('Computer fixture arguments must be strings.')
    from aiohttp import web
    from amplifier_web.server import create_app
    seed_connection(home / 'shared')
    workspace = home / 'workspace'
    workspace.mkdir()
    with synthetic_discovery():
        app = await create_app(home / 'app', workspace=workspace, runtime=Runtime(),
                               voice=False, background_updates=False,
                               preload_providers=False, background_work=False)
        app['control_token'] = 'synthetic-computers-fixture'
        service = app['service']
        ids = []
        for name in ('Computer chat A', 'Computer chat B'):
            await service.dispatch('session.create', {'title': name})
            ids.append(service._session()['id'])
        await service.dispatch('session.select', {'id': ids[0]})
        await service.dispatch('view.update', {'patch': {'setupJourney': 'done', 'panel': None}})
        source_files = {name: hashlib.sha256((backend / name).read_bytes()).hexdigest()
                        for name in ('amplifier_web/computers.py', 'amplifier_web/computer_result.py',
                                     'amplifier_web/smart_tools.py', 'amplifier_web/client_views.py',
                                     'amplifier_web/voice_visual.py', 'amplifier_web/computer_visual.py',
                                     'tests/fixtures/reach_mcp_server.py')}
        device = home / 'synthetic-device'
        connection = ({'id': config.get('id', 'qualified-computer'),
                       'name': config.get('name', 'Qualification computer'),
                       'command': config['command'], 'args': config.get('args', [])}
                      if config else {'id': 'fixture-computer', 'name': 'Test computer',
                       'command': sys.executable,
                       'args': [str(backend / 'tests/fixtures/reach_mcp_server.py'), str(device)]})
        connection['integration'] = 'amplifier-reach'
        await service.smart_tools.configure(connection)
        readiness = await service.computers.connect({'deviceId': connection['id']})
        if config and config.get('expectedDeviceId'):
            if readiness.get('device', {}).get('device_id') != config['expectedDeviceId']:
                await service.smart_tools.close()
                raise ValueError('The connected computer did not match the expected device identity.')
        mode = 'real-computer' if config else 'synthetic-device'
        tasks = []

        async def facts(request):
            return web.json_response({'sessions': ids, 'mode': mode, 'connectionId': connection['id'], 'sourceFiles': source_files,
                'computers': {sid: service.computers.project(sid) for sid in ids},
                'started': (device / 'started').exists(),
                'startedTask': (device / 'started').read_text() if (device / 'started').exists() else None,
                'interrupted': (device / 'interrupt').read_text() if (device / 'interrupt').exists() else None,
                'finished': [t.done() for t in tasks]})

        async def fixture_action(request):
            data = await request.json()
            if data['operation'] == 'allow-origin':
                from amplifier_web.deployment import validate_origin
                origin = validate_origin(data['origin'])
                assert origin.startswith('http://127.0.0.1:')
                app['allowed_origins'] = app['allowed_origins'] | {origin}
            elif config:
                raise web.HTTPForbidden(text='Synthetic fixture operations are unavailable for a real computer.')
            elif data['operation'] == 'work':
                assert not any(not t.done() for t in tasks)
                (device / 'interrupt').unlink(missing_ok=True)
                (device / 'started').unlink(missing_ok=True)
                sid = data['sessionId']
                assert sid in ids
                target = service.computers.selections[sid]['target']
                async def run():
                    return await service.smart_tools.command('smartTools.call', {
                        'id': 'fixture-computer', 'sessionId': sid,
                        'name': 'amplifier_reach_call', 'arguments': {
                            'method': 'browser.action', 'params': {'target': target}}},
                        'paired-browser-attempt', 'agent')
                tasks.append(asyncio.create_task(run()))
            elif data['operation'] == 'disconnect':
                await service.smart_tools.disconnect('fixture-computer')
                service._publish_changes()
            elif data['operation'] == 'age-sharing':
                # Advance the recorded grant age only. Do not replace current(),
                # permissions, browser tracks, or any production capture route.
                for visual in service.computer_visual.clients.values():
                    if visual.grant:
                        visual.grant['grantedAt'] = 1
            else:
                raise ValueError('Unknown fixture operation')
            return web.json_response({'ok': True})

        app.router.add_get('/fixture/computers', facts)
        app.router.add_post('/fixture/computers', fixture_action)
        runner = web.AppRunner(app)
        await runner.setup()
        site = web.TCPSite(runner, '127.0.0.1', 0)
        await site.start()
        url = f'http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}'
        app['allowed_origins'] = app['allowed_origins'] | {url}
        print(json.dumps({'url': url, 'sessions': ids, 'mode': mode, 'connectionId': connection['id']}), flush=True)
        stop = asyncio.Event()
        asyncio.get_running_loop().add_signal_handler(signal.SIGTERM, stop.set)
        try:
            await stop.wait()
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            await runner.cleanup()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='amplifier-computers-paired-') as folder:
        asyncio.run(main(Path(folder)))
