// The pictures and icons that belong to others, and only those the list shows (others/list.js).
import { readFile } from 'node:fs/promises';
import { files } from '../../others/index.js';
export const getStaticPaths = () => files.map(file => ({ params: { file } }));
export const GET = async ({ params }) => new Response(await readFile(`src/others/${params.file}`), { headers: { 'content-type': params.file.endsWith('.avif') ? 'image/avif' : 'image/png' } });
