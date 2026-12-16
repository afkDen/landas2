import type * as Renderer from './render';
import { runnerImport, type Plugin } from 'vite';

// Reuse the compiled catalogue and route components. No server, network or second i18n pass.
export function trustPages(): Plugin {
  return {
    name: 'landas-trust-pages',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_, bundle) {
      const shell = bundle['index.html'];
      if (shell?.type !== 'asset') throw new Error('Missing application shell');
      const html = String(shell.source);
      // The server renderer only needs the markup. Link the client bundle's
      // actual stylesheets, including styles split out of the lazy routes.
      const { module } = await runnerImport<typeof Renderer>('./src/trust/render.tsx', {
        plugins: [
          {
            name: 'trust-server-styles',
            enforce: 'pre',
            resolveId(id) {
              if (id.endsWith('.css')) return 'virtual:trust-style';
            },
            load(id) {
              if (id === 'virtual:trust-style') return 'export {}';
            },
          },
        ],
      });
      const styles = new Set<string>();
      for (const part of Object.values(bundle)) {
        if (part.type !== 'chunk' || !part.moduleIds.some((id) => /\/src\/(trust\/|ui\/Turtle\.)/.test(id))) continue;
        for (const name of part.viteMetadata?.importedCss ?? [])
          if (!html.includes('href="/' + name + '"')) styles.add(name);
      }
      const links = [...styles].map((name) => '<link rel="stylesheet" href="/' + name + '">').join('');
      for (const { path, head, body } of module.documents) {
        const source = html
          .replace(/<title>.*?<\/title>/, '')
          .replace(/<meta name="description"[^>]*>/, () => head + links)
          .replace(/<div id="root">[\s\S]*<\/div>/, () => '<div id="root">' + body + '</div>');
        if (!source.includes(body) || !source.includes(head)) throw new Error('Trust page shell changed');
        this.emitFile({ type: 'asset', fileName: path + '.html', source });
      }
    },
  };
}
