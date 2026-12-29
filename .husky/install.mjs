// Skip Husky install in production and CI environments
if (process.env.NODE_ENV === 'production' || process.env.CI === 'true' || process.env.HUSKY === '0') {
  process.exit(0);
}

const husky = (await import('husky')).default;
const output = husky();
if (output) {
  console.log(output);
}
