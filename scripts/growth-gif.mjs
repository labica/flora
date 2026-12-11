// Builds docs/images/growth.gif: node scripts/growth-gif.mjs [frames]   (needs Chrome + ffmpeg; FFMPEG env to override)
import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';

const frames = process.argv[2] ?? '36';
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
rmSync('demo/out/gif', { recursive: true, force: true });
execFileSync('node', ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'scripts/growth-frames.ts', frames], { stdio: 'inherit' });
for (const f of readdirSync('demo/out/gif').filter((n) => n.endsWith('.svg'))) {
  execFileSync('node', ['scripts/shot.mjs', `demo/out/gif/${f}`, `demo/out/gif/${f.replace('.svg', '.png')}`], { stdio: 'inherit' });
}
// 12 fps growth, then hold the finished piece for ~2.5s before looping.
const filter = '[0:v]tpad=stop_mode=clone:stop_duration=2.5,split[a][b];[a]palettegen=max_colors=192:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle';
execFileSync(ffmpeg, ['-y', '-framerate', '12', '-i', 'demo/out/gif/%03d.png', '-filter_complex', filter, '-loop', '0', 'docs/images/growth.gif'], { stdio: 'inherit' });
console.log('docs/images/growth.gif');
