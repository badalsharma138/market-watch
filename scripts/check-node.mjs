// Runs before `npm run setup`, `dev`, `build`, `start` and `test`.
//
// Vite 8 and Vitest need Node 22.12 or newer. On an older Node they fail
// with an error that does not mention the version (for example
// "node:util does not provide an export named 'styleText'"), so this check
// says plainly what is wrong and how to fix it.
const REQUIRED = [22, 12];

const [major, minor] = process.versions.node.split('.').map(Number);
const supported = major > REQUIRED[0] || (major === REQUIRED[0] && minor >= REQUIRED[1]);

if (!supported) {
  console.error(
    [
      '',
      `  This project needs Node.js ${REQUIRED.join('.')} or newer, but this terminal is running ${process.version}`,
      `  (${process.execPath}).`,
      '',
      '  Install Node 22 and make sure it comes first in your PATH. With Homebrew on macOS:',
      '',
      '    brew install node@22',
      '    export PATH="/opt/homebrew/opt/node@22/bin:$PATH"   # add this line to ~/.zshrc to keep it',
      '',
      '  or with nvm:  nvm install 22 && nvm use 22',
      '',
      '  Then check with `node -v` and run the command again.',
      '',
    ].join('\n'),
  );
  process.exit(1);
}
