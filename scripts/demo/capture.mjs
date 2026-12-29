// Runs the built CLI and writes website/demo-data.json. All terminal output in the demo comes from these runs.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCommand, writeDemoData } from './capture-helpers.mjs';

const fromRepo = (file) => fileURLToPath(new URL(`../../${file}`, import.meta.url));

// Only this Node.js and the default Java are on PATH, so that no path from a home folder is shown.
const settings = spawnSync('java', ['-XshowSettings:properties', '-version'], { encoding: 'utf8' }).stderr;
const javaHome = /^\s*java\.home = (.+?)\s*$/m.exec(settings)?.[1];
if (!javaHome) throw new Error('Java is needed for the demo');
const PATH = [path.dirname(process.execPath), path.join(javaHome, 'bin')].join(path.delimiter);

async function tzstale(args, expectedCode) {
  const result = await runCommand(process.execPath, [fromRepo('dist/cli.js'), ...args], {
    cwd: fromRepo('test/fixtures'),
    env: { PATH, Path: PATH, JAVA_HOME: '', TZDIR: fromRepo('no-system-data') },
  });
  if (result.code !== expectedCode) {
    throw new Error(`Expected exit code ${expectedCode} from ${args.join(' ')}, got ${result.code}\n${result.output}`);
  }
  return result;
}

const OLD = 'zoneinfo=zoneinfo-2025c';
const machine = await tzstale([], 1);
const old = await tzstale(['--target', OLD], 1);
const zone = await tzstale(['--zone', 'America/Vancouver', '--zone', 'America/Edmonton'], 0);
const json = await tzstale(['--target', OLD, '--json'], 1);

// Fewer rows, so that the preview card shows the whole report.
const card = ['America/Vancouver', 'America/Winnipeg', 'America/Havana', 'Africa/Casablanca'];
const cardArgs = ['--target', OLD, ...card.flatMap((name) => ['--zone', name])];
const preview = await tzstale(cardArgs, 1);

const command = (text) => ({ type: 'command', text });
const output = (text) => ({ type: 'output', text });
const pause = (ms) => ({ type: 'pause', ms });

// The same text that jq prints for .summary when its output is not coloured.
const summary = `${JSON.stringify(JSON.parse(json.stdout).summary, null, 2)}\n`;

await writeDemoData(fromRepo('website/demo-data.json'), {
  product: 'tzstale',
  tagline: 'Find the runtimes that still use old time zone rules.',
  install: 'npx tzstale',
  url: 'https://tzstale.pages.dev',
  accent: '#f5b14c',
  og: { command: `npx tzstale ${cardArgs.slice(0, 4).join(' ')} ...`, text: preview.output },
  scenes: [
    {
      title: 'Ask every runtime',
      caption: 'One machine, two answers. Java knows that Cuba did not change its clocks. This Node.js does not.',
      hold: 8000,
      steps: [command('npx tzstale'), output(machine.output)],
    },
    {
      title: 'See what old data gets wrong',
      caption: 'Zone files from December 2025 miss six releases of rule changes.',
      hold: 9000,
      steps: [command(`npx tzstale --target ${OLD}`), output(old.output)],
    },
    {
      title: 'Check only your zones',
      caption: 'Name the zones you depend on. The exit code is 0 when they are right.',
      hold: 5500,
      steps: [
        command('npx tzstale --zone America/Vancouver --zone America/Edmonton'),
        output(zone.output),
        pause(800),
        command('echo "exit code $?"'),
        output(`exit code ${zone.code}\n`),
      ],
    },
    {
      title: 'Fail the build',
      caption: 'Scripts can read the JSON report, and stale data exits with code 1.',
      hold: 5000,
      steps: [
        command(`npx tzstale --target ${OLD} --json | jq .summary`),
        output(summary),
        pause(800),
        command(`npx tzstale --target ${OLD} > /dev/null; echo "exit code $?"`),
        output(`exit code ${old.code}\n`),
      ],
    },
  ],
});
