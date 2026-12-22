/** 注册 cc mock loader。用法：node --import ./tools/register-cc.mjs --experimental-strip-types <脚本> */
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

register('./cc-loader.mjs', pathToFileURL('./tools/'));
