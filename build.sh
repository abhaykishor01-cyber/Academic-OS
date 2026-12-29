set -e
mkdir -p public/licenses
for pkg in lucide katex marked dompurify @fontsource-variable/inter; do cat node_modules/$pkg/LICENSE* > public/licenses/${pkg##*/}.txt; done
cp -r node_modules/katex/dist/{fonts,katex.min.css,katex.min.js,contrib/auto-render.min.js} public/
cp node_modules/{dompurify/dist/purify.min.js,marked/lib/marked.umd.js,lucide/dist/umd/lucide.min.js,@fontsource-variable/inter/files/inter-latin-wght-normal.woff2} public/
node_modules/.bin/tsc
