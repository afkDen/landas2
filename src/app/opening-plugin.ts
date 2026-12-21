/** Builds opening.ts into index.html as an inline script. The page's policy allows it by hash (scripts/check-csp.mjs). */
import { build, type Plugin } from 'vite';

export function openingScript(): Plugin {
  let code: Promise<string> | null = null;
  const inline = async () => {
    const out = await build({
      configFile: false,
      logLevel: 'error',
      build: { write: false, target: 'es2023', lib: { entry: 'src/app/opening.ts', formats: ['iife'], name: 'opening' } },
    });
    const chunk = (Array.isArray(out) ? out[0]! : (out as { output: { type: string; code?: string }[] })).output.find((o) => o.type === 'chunk');
    return (chunk as { code: string }).code.trim();
  };
  return {
    name: 'landas-opening',
    buildStart() {
      code = null;
    },
    transformIndexHtml: {
      order: 'post',
      handler: async (html, { bundle }) => {
        const script = (await (code ??= inline())).replaceAll('</', '<\\/');
        // The map home's own files, named outside the script so that its hash changes only when its code does.
        const files = Object.values(bundle ?? {}).flatMap((f) => (/^assets\/(home|sprite)-/.test(f.fileName) && !f.fileName.endsWith('.map') ? [`/${f.fileName}`] : []));
        return html.replace('<!--opening-->', () => `<meta name="landas-home" content="${files.join(' ')}" /><script>${script}</script>`);
      },
    },
  };
}
