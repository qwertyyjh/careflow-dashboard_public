import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
export default defineConfig({root:fileURLToPath(new URL('./web',import.meta.url)),base:'/',build:{outDir:'../dist',emptyOutDir:true},resolve:{alias:{'@rules':fileURLToPath(new URL('../app/fall-demo/room-rules.mjs',import.meta.url))}}});
